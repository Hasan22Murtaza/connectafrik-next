-- CribsTalk chat Realtime publication + RLS hardening + delete RPC auth binding.
-- Safe to re-run: publication uses duplicate_object guard; policies are dropped/recreated by name.

-- ---------------------------------------------------------------------------
-- Helper: thread access mirrors lib/chat/chatThreadAccess.ts
-- participant row AND (if group thread) active group_memberships
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chat_user_can_access_thread(p_thread_id uuid, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p_user_id IS NOT NULL
    AND p_thread_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.chat_participants cp
      WHERE cp.thread_id = p_thread_id
        AND cp.user_id = p_user_id
    )
    AND (
      NOT EXISTS (
        SELECT 1
        FROM public.chat_threads t
        WHERE t.id = p_thread_id
          AND t.group_id IS NOT NULL
      )
      OR EXISTS (
        SELECT 1
        FROM public.chat_threads t
        JOIN public.group_memberships gm
          ON gm.group_id = t.group_id
         AND gm.user_id = p_user_id
         AND gm.status = 'active'
        WHERE t.id = p_thread_id
      )
    );
$$;

REVOKE ALL ON FUNCTION public.chat_user_can_access_thread(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.chat_user_can_access_thread(uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Realtime publication for chat tables (idempotent)
-- ---------------------------------------------------------------------------
DO $pub$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$pub$;

DO $pub$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_threads;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$pub$;

DO $pub$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_participants;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$pub$;

DO $pub$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reads;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$pub$;

-- Peer online/last_seen updates in open 1:1 chats (ChatWindow profiles filter).
DO $pub$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$pub$;

-- ---------------------------------------------------------------------------
-- Enable RLS (no-op if already enabled)
-- ---------------------------------------------------------------------------
ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_message_translations ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- chat_threads policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS chat_threads_select_participant ON public.chat_threads;
CREATE POLICY chat_threads_select_participant
  ON public.chat_threads
  FOR SELECT
  TO authenticated
  USING (public.chat_user_can_access_thread(id, auth.uid()));

DROP POLICY IF EXISTS chat_threads_update_participant ON public.chat_threads;
CREATE POLICY chat_threads_update_participant
  ON public.chat_threads
  FOR UPDATE
  TO authenticated
  USING (public.chat_user_can_access_thread(id, auth.uid()))
  WITH CHECK (public.chat_user_can_access_thread(id, auth.uid()));

-- ---------------------------------------------------------------------------
-- chat_participants policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS chat_participants_select_member ON public.chat_participants;
CREATE POLICY chat_participants_select_member
  ON public.chat_participants
  FOR SELECT
  TO authenticated
  USING (public.chat_user_can_access_thread(thread_id, auth.uid()));

DROP POLICY IF EXISTS chat_participants_update_own ON public.chat_participants;
CREATE POLICY chat_participants_update_own
  ON public.chat_participants
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- chat_messages policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS chat_messages_select_participant ON public.chat_messages;
CREATE POLICY chat_messages_select_participant
  ON public.chat_messages
  FOR SELECT
  TO authenticated
  USING (public.chat_user_can_access_thread(thread_id, auth.uid()));

DROP POLICY IF EXISTS chat_messages_insert_participant ON public.chat_messages;
CREATE POLICY chat_messages_insert_participant
  ON public.chat_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.chat_user_can_access_thread(thread_id, auth.uid())
  );

DROP POLICY IF EXISTS chat_messages_update_participant ON public.chat_messages;
CREATE POLICY chat_messages_update_participant
  ON public.chat_messages
  FOR UPDATE
  TO authenticated
  USING (public.chat_user_can_access_thread(thread_id, auth.uid()))
  WITH CHECK (public.chat_user_can_access_thread(thread_id, auth.uid()));

-- ---------------------------------------------------------------------------
-- message_reads policies (keep privacy SELECT if present; ensure INSERT own)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS message_reads_select_participant ON public.message_reads;
CREATE POLICY message_reads_select_participant
  ON public.message_reads
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.chat_messages m
      WHERE m.id = message_reads.message_id
        AND public.chat_user_can_access_thread(m.thread_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS message_reads_insert_own ON public.message_reads;
CREATE POLICY message_reads_insert_own
  ON public.message_reads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.chat_messages m
      WHERE m.id = message_reads.message_id
        AND public.chat_user_can_access_thread(m.thread_id, auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- Restrict translation cache to thread participants
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "chat_message_translations_select_authenticated" ON public.chat_message_translations;
DROP POLICY IF EXISTS chat_message_translations_select_participant ON public.chat_message_translations;
CREATE POLICY chat_message_translations_select_participant
  ON public.chat_message_translations
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.chat_messages m
      WHERE m.id = chat_message_translations.message_id
        AND public.chat_user_can_access_thread(m.thread_id, auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- Bind SECURITY DEFINER delete RPCs to auth.uid() (service_role still OK)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_message_for_user(
  p_message_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Not allowed to delete messages for another user';
  END IF;

  UPDATE public.chat_messages
  SET deleted_for = CASE
    WHEN deleted_for IS NULL THEN ARRAY[p_user_id]
    WHEN NOT (p_user_id = ANY(deleted_for)) THEN array_append(deleted_for, p_user_id)
    ELSE deleted_for
  END,
  updated_at = now()
  WHERE id = p_message_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_thread_messages_for_user(
  p_thread_id uuid,
  p_user_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Not allowed to clear messages for another user';
  END IF;

  UPDATE public.chat_messages m
  SET deleted_for = CASE
    WHEN m.deleted_for IS NULL THEN ARRAY[p_user_id]
    WHEN NOT (p_user_id = ANY(m.deleted_for)) THEN array_append(m.deleted_for, p_user_id)
    ELSE m.deleted_for
  END,
  updated_at = now()
  WHERE m.thread_id = p_thread_id
    AND coalesce(m.is_deleted, false) = false;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_thread_for_user(
  p_thread_id uuid,
  p_user_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cleared integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Not allowed to delete chat for another user';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.chat_participants
    WHERE thread_id = p_thread_id
      AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Not a participant in this thread';
  END IF;

  v_cleared := public.clear_thread_messages_for_user(p_thread_id, p_user_id);

  UPDATE public.chat_participants
  SET
    deleted_at = now(),
    unread_count = 0,
    archived = false
  WHERE thread_id = p_thread_id
    AND user_id = p_user_id;

  PERFORM public.chat_sync_thread_unread_aggregate(p_thread_id);

  RETURN v_cleared;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_message_for_everyone(
  p_message_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_id uuid;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Not allowed to delete messages for another user';
  END IF;

  SELECT sender_id
  INTO v_sender_id
  FROM public.chat_messages
  WHERE id = p_message_id
  LIMIT 1;

  IF v_sender_id IS NULL THEN
    RAISE EXCEPTION 'Message not found';
  END IF;

  IF v_sender_id <> p_user_id THEN
    RAISE EXCEPTION 'Only the sender can delete this message for everyone';
  END IF;

  UPDATE public.chat_messages
  SET
    is_deleted = true,
    deleted_at = now(),
    updated_at = now()
  WHERE id = p_message_id;
END;
$$;
