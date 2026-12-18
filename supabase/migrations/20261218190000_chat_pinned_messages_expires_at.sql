-- Optional expiry for pinned messages (24h / 7d / always).

ALTER TABLE public.chat_pinned_messages
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_chat_pinned_messages_expires_at
  ON public.chat_pinned_messages (expires_at)
  WHERE expires_at IS NOT NULL;

COMMENT ON COLUMN public.chat_pinned_messages.expires_at IS
  'When set, the pin is removed after this time. NULL = Always.';
