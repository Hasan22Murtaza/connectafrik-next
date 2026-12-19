-- Shared pinned messages per chat thread (visible to all participants).
-- IDs only — never store message plaintext/ciphertext (E2EE-safe).

CREATE TABLE IF NOT EXISTS public.chat_pinned_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.chat_messages(id) ON DELETE CASCADE,
  pinned_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pinned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chat_pinned_messages_thread_message_unique UNIQUE (thread_id, message_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_pinned_messages_thread_pinned_at
  ON public.chat_pinned_messages (thread_id, pinned_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_pinned_messages_message
  ON public.chat_pinned_messages (message_id);

ALTER TABLE public.chat_pinned_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_pinned_messages_select_participant ON public.chat_pinned_messages;
CREATE POLICY chat_pinned_messages_select_participant ON public.chat_pinned_messages
  FOR SELECT TO authenticated
  USING (public.chat_user_can_access_thread(thread_id, auth.uid()));

-- Mutations go through service-role API routes (permission + system messages).
REVOKE ALL ON public.chat_pinned_messages FROM PUBLIC, anon;
GRANT SELECT ON public.chat_pinned_messages TO authenticated;
GRANT ALL ON public.chat_pinned_messages TO service_role;

COMMENT ON TABLE public.chat_pinned_messages IS
  'Thread-shared pinned chat messages. Stores IDs only; join chat_messages at read time.';

-- Realtime for live pin/unpin sync across devices.
DO $pub$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_pinned_messages;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$pub$;

-- Allow pin/unpin system rows in chat_messages.
ALTER TABLE public.chat_messages DROP CONSTRAINT IF EXISTS chat_messages_message_type_check;

ALTER TABLE public.chat_messages
  ADD CONSTRAINT chat_messages_message_type_check CHECK (
    message_type IN (
      'text',
      'image',
      'video',
      'audio',
      'voice',
      'file',
      'document',
      'location',
      'emergency',
      'post-share',
      'call_notification',
      'hand_raised',
      'reaction',
      'screen_share_started',
      'screen_share_stopped',
      'group_member_joined',
      'group_member_left',
      'initiated',
      'ringing',
      'active',
      'declined',
      'ended',
      'missed',
      'failed',
      'accepted_on_another_device',
      'marketplace_inquiry',
      'marketplace_system',
      'disappearing_messages',
      'scheduled_call',
      'message_pinned'
    )
  )
  NOT VALID;
