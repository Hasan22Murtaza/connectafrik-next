-- CribsTalk chat overflow menu features:
-- mute, favourites, custom lists, scheduled calls, call invitations,
-- ensure lock / disappearing columns exist, expand report reasons for groups.

-- ---------------------------------------------------------------------------
-- Ensure columns used by existing chat lock / disappearing code
-- ---------------------------------------------------------------------------
ALTER TABLE public.chat_participants
  ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pinned_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;

ALTER TABLE public.chat_threads
  ADD COLUMN IF NOT EXISTS disappearing_duration_sec integer;

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE TABLE IF NOT EXISTS public.user_chat_lock (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_chat_lock ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_chat_lock_no_select ON public.user_chat_lock;
DROP POLICY IF EXISTS user_chat_lock_no_insert ON public.user_chat_lock;
DROP POLICY IF EXISTS user_chat_lock_no_update ON public.user_chat_lock;
DROP POLICY IF EXISTS user_chat_lock_no_delete ON public.user_chat_lock;
CREATE POLICY user_chat_lock_no_select ON public.user_chat_lock FOR SELECT USING (false);
CREATE POLICY user_chat_lock_no_insert ON public.user_chat_lock FOR INSERT WITH CHECK (false);
CREATE POLICY user_chat_lock_no_update ON public.user_chat_lock FOR UPDATE USING (false);
CREATE POLICY user_chat_lock_no_delete ON public.user_chat_lock FOR DELETE USING (false);
REVOKE ALL ON public.user_chat_lock FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.user_chat_lock TO service_role;

-- ---------------------------------------------------------------------------
-- Mute + favourites (per-user participant prefs)
-- ---------------------------------------------------------------------------
ALTER TABLE public.chat_participants
  ADD COLUMN IF NOT EXISTS muted_until timestamptz,
  ADD COLUMN IF NOT EXISTS is_favourite boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS favourited_at timestamptz;

COMMENT ON COLUMN public.chat_participants.muted_until IS
  'When set and in the future, suppress chat_message push for this user+thread. far-future = Always.';
COMMENT ON COLUMN public.chat_participants.is_favourite IS
  'User-specific favourite flag; chat remains in the main list.';

CREATE INDEX IF NOT EXISTS idx_chat_participants_muted_until
  ON public.chat_participants (user_id, muted_until)
  WHERE muted_until IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_participants_favourite
  ON public.chat_participants (user_id, favourited_at DESC)
  WHERE is_favourite = true;

-- ---------------------------------------------------------------------------
-- Custom chat lists
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text,
  is_predefined boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chat_lists_name_length CHECK (char_length(trim(name)) BETWEEN 1 AND 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS chat_lists_user_name_unique
  ON public.chat_lists (user_id, lower(trim(name)));

CREATE UNIQUE INDEX IF NOT EXISTS chat_lists_user_slug_unique
  ON public.chat_lists (user_id, slug)
  WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_lists_user_sort
  ON public.chat_lists (user_id, sort_order, created_at);

CREATE TABLE IF NOT EXISTS public.chat_list_members (
  list_id uuid NOT NULL REFERENCES public.chat_lists(id) ON DELETE CASCADE,
  thread_id uuid NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (list_id, thread_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_list_members_user_thread
  ON public.chat_list_members (user_id, thread_id);

ALTER TABLE public.chat_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_list_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_lists_select_own ON public.chat_lists;
DROP POLICY IF EXISTS chat_lists_insert_own ON public.chat_lists;
DROP POLICY IF EXISTS chat_lists_update_own ON public.chat_lists;
DROP POLICY IF EXISTS chat_lists_delete_own ON public.chat_lists;
CREATE POLICY chat_lists_select_own ON public.chat_lists
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY chat_lists_insert_own ON public.chat_lists
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY chat_lists_update_own ON public.chat_lists
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY chat_lists_delete_own ON public.chat_lists
  FOR DELETE TO authenticated USING (user_id = auth.uid() AND is_predefined = false);

DROP POLICY IF EXISTS chat_list_members_select_own ON public.chat_list_members;
DROP POLICY IF EXISTS chat_list_members_insert_own ON public.chat_list_members;
DROP POLICY IF EXISTS chat_list_members_delete_own ON public.chat_list_members;
CREATE POLICY chat_list_members_select_own ON public.chat_list_members
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY chat_list_members_insert_own ON public.chat_list_members
  FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.chat_lists l
      WHERE l.id = list_id AND l.user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1 FROM public.chat_participants p
      WHERE p.thread_id = thread_id AND p.user_id = auth.uid()
        AND p.deleted_at IS NULL
    )
  );
CREATE POLICY chat_list_members_delete_own ON public.chat_list_members
  FOR DELETE TO authenticated USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_lists TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.chat_list_members TO authenticated;
GRANT ALL ON public.chat_lists TO service_role;
GRANT ALL ON public.chat_list_members TO service_role;

-- ---------------------------------------------------------------------------
-- Scheduled calls + invitation links
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scheduled_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  call_type text NOT NULL CHECK (call_type IN ('audio', 'video')),
  title text,
  scheduled_at timestamptz NOT NULL,
  timezone text NOT NULL DEFAULT 'UTC',
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'cancelled', 'completed', 'missed')),
  participant_ids uuid[] NOT NULL DEFAULT '{}',
  reminder_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT scheduled_calls_title_length CHECK (
    title IS NULL OR char_length(title) <= 120
  )
);

CREATE INDEX IF NOT EXISTS idx_scheduled_calls_thread_at
  ON public.scheduled_calls (thread_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_scheduled_calls_status_at
  ON public.scheduled_calls (status, scheduled_at)
  WHERE status = 'scheduled';

CREATE TABLE IF NOT EXISTS public.call_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  call_type text NOT NULL CHECK (call_type IN ('audio', 'video')),
  token text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  max_uses integer NOT NULL DEFAULT 50,
  use_count integer NOT NULL DEFAULT 0,
  call_session_id uuid,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT call_invitations_token_length CHECK (char_length(token) BETWEEN 16 AND 128)
);

CREATE INDEX IF NOT EXISTS idx_call_invitations_thread
  ON public.call_invitations (thread_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_invitations_token_active
  ON public.call_invitations (token)
  WHERE revoked_at IS NULL;

ALTER TABLE public.scheduled_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_invitations ENABLE ROW LEVEL SECURITY;

-- Service-role mediated; deny direct client mutations for invitations tokens.
DROP POLICY IF EXISTS scheduled_calls_select_participant ON public.scheduled_calls;
CREATE POLICY scheduled_calls_select_participant ON public.scheduled_calls
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.chat_participants p
      WHERE p.thread_id = scheduled_calls.thread_id
        AND p.user_id = auth.uid()
        AND p.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS call_invitations_select_participant ON public.call_invitations;
CREATE POLICY call_invitations_select_participant ON public.call_invitations
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.chat_participants p
      WHERE p.thread_id = call_invitations.thread_id
        AND p.user_id = auth.uid()
        AND p.deleted_at IS NULL
    )
  );

REVOKE ALL ON public.scheduled_calls FROM PUBLIC, anon;
REVOKE ALL ON public.call_invitations FROM PUBLIC, anon;
GRANT SELECT ON public.scheduled_calls TO authenticated;
GRANT SELECT ON public.call_invitations TO authenticated;
GRANT ALL ON public.scheduled_calls TO service_role;
GRANT ALL ON public.call_invitations TO service_role;

-- ---------------------------------------------------------------------------
-- Expand chat report reasons + allow group reports via notes flag
-- (reported_user_id remains required; group reports use an admin / peer id)
-- ---------------------------------------------------------------------------
ALTER TABLE public.chat_user_reports
  DROP CONSTRAINT IF EXISTS chat_user_reports_reason_check;

ALTER TABLE public.chat_user_reports
  ADD CONSTRAINT chat_user_reports_reason_check CHECK (reason IN (
    'sexual_content',
    'violent_or_repulsive',
    'hateful_or_abusive',
    'harmful_or_dangerous',
    'spam_or_misleading',
    'child_abuse',
    'harassment',
    'bullying',
    'inappropriate_content',
    'fake_account',
    'fraud_or_scam',
    'other'
  ));

ALTER TABLE public.chat_user_reports
  ADD COLUMN IF NOT EXISTS is_group_report boolean NOT NULL DEFAULT false;
