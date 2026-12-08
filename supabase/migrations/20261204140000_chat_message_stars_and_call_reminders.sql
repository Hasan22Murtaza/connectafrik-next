-- Per-user message stars + scheduled-call reminder cron.

CREATE TABLE IF NOT EXISTS public.chat_message_stars (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.chat_messages(id) ON DELETE CASCADE,
  thread_id uuid NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, message_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_message_stars_thread_user
  ON public.chat_message_stars (thread_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_message_stars_user_created
  ON public.chat_message_stars (user_id, created_at DESC);

ALTER TABLE public.chat_message_stars ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_message_stars_select_own ON public.chat_message_stars;
DROP POLICY IF EXISTS chat_message_stars_insert_own ON public.chat_message_stars;
DROP POLICY IF EXISTS chat_message_stars_delete_own ON public.chat_message_stars;

CREATE POLICY chat_message_stars_select_own ON public.chat_message_stars
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY chat_message_stars_insert_own ON public.chat_message_stars
  FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.chat_participants p
      WHERE p.thread_id = chat_message_stars.thread_id
        AND p.user_id = auth.uid()
        AND p.deleted_at IS NULL
    )
    AND EXISTS (
      SELECT 1 FROM public.chat_messages m
      WHERE m.id = chat_message_stars.message_id
        AND m.thread_id = chat_message_stars.thread_id
        AND m.is_deleted = false
    )
  );

CREATE POLICY chat_message_stars_delete_own ON public.chat_message_stars
  FOR DELETE TO authenticated USING (user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.chat_message_stars TO authenticated;
GRANT ALL ON public.chat_message_stars TO service_role;

COMMENT ON TABLE public.chat_message_stars IS
  'User-specific starred chat messages. Stars are private to the starring user.';

-- Reminder lookup: scheduled soon, not yet reminded.
CREATE INDEX IF NOT EXISTS idx_scheduled_calls_reminder_due
  ON public.scheduled_calls (scheduled_at)
  WHERE status = 'scheduled' AND reminder_sent_at IS NULL;

-- Invoke reminder worker every 5 minutes (reuses marketplace HTTP cron helper when present).
DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     AND EXISTS (
       SELECT 1 FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'invoke_marketplace_http_cron'
     ) THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'chat-scheduled-call-reminders';

    PERFORM cron.schedule(
      'chat-scheduled-call-reminders',
      '*/5 * * * *',
      $$SELECT public.invoke_marketplace_http_cron('/api/chat/cron/scheduled-call-reminders')$$
    );
  END IF;
END
$cron$;
