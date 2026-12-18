-- CribsTalk AI Assistant: conversations, messages, usage, feedback.
-- Additive only. Users access only their own rows via RLS.
-- Sensitive private chat/E2EE content must never be stored here unless the user
-- explicitly typed/pasted it into the assistant.

CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT,
  last_mode TEXT NOT NULL DEFAULT 'general'
    CHECK (last_mode IN ('general', 'help', 'write', 'summarize')),
  message_count INTEGER NOT NULL DEFAULT 0 CHECK (message_count >= 0),
  last_message_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ai_conversations_title_length CHECK (
    title IS NULL OR char_length(trim(title)) BETWEEN 1 AND 200
  )
);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_updated
  ON public.ai_conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL DEFAULT '',
  mode TEXT CHECK (mode IS NULL OR mode IN ('general', 'help', 'write', 'summarize')),
  status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('pending', 'completed', 'error', 'cancelled')),
  model TEXT,
  error_message TEXT,
  prompt_tokens INTEGER CHECK (prompt_tokens IS NULL OR prompt_tokens >= 0),
  completion_tokens INTEGER CHECK (completion_tokens IS NULL OR completion_tokens >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ai_messages_content_length CHECK (char_length(content) <= 20000),
  CONSTRAINT ai_messages_error_length CHECK (
    error_message IS NULL OR char_length(error_message) <= 2000
  )
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_created
  ON public.ai_messages (conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ai_messages_user_created
  ON public.ai_messages (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE SET NULL,
  message_id UUID REFERENCES public.ai_messages(id) ON DELETE SET NULL,
  request_type TEXT NOT NULL
    CHECK (request_type IN ('general', 'help', 'write', 'summarize')),
  status TEXT NOT NULL
    CHECK (status IN ('started', 'completed', 'error', 'cancelled', 'rate_limited')),
  model TEXT,
  prompt_tokens INTEGER CHECK (prompt_tokens IS NULL OR prompt_tokens >= 0),
  completion_tokens INTEGER CHECK (completion_tokens IS NULL OR completion_tokens >= 0),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ai_usage_error_length CHECK (
    error_message IS NULL OR char_length(error_message) <= 2000
  )
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_created
  ON public.ai_usage_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_type_created
  ON public.ai_usage_events (request_type, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE SET NULL,
  message_id UUID REFERENCES public.ai_messages(id) ON DELETE SET NULL,
  rating TEXT NOT NULL CHECK (rating IN ('up', 'down')),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ai_feedback_comment_length CHECK (
    comment IS NULL OR char_length(trim(comment)) BETWEEN 1 AND 1000
  )
);

CREATE INDEX IF NOT EXISTS idx_ai_feedback_user_created
  ON public.ai_feedback (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_feedback_message
  ON public.ai_feedback (message_id)
  WHERE message_id IS NOT NULL;

-- Keep conversation.updated_at in sync
DROP TRIGGER IF EXISTS trg_ai_conversations_updated_at ON public.ai_conversations;
CREATE TRIGGER trg_ai_conversations_updated_at
  BEFORE UPDATE ON public.ai_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.ai_bump_conversation_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.ai_conversations
  SET
    message_count = message_count + 1,
    last_message_at = NEW.created_at,
    last_mode = COALESCE(NEW.mode, last_mode),
    updated_at = now(),
    title = CASE
      WHEN title IS NULL AND NEW.role = 'user' AND char_length(trim(NEW.content)) > 0
        THEN left(trim(NEW.content), 80)
      ELSE title
    END
  WHERE id = NEW.conversation_id
    AND user_id = NEW.user_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_messages_bump_conversation ON public.ai_messages;
CREATE TRIGGER trg_ai_messages_bump_conversation
  AFTER INSERT ON public.ai_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.ai_bump_conversation_on_message();

-- RLS
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_feedback ENABLE ROW LEVEL SECURITY;

-- Conversations: own rows only
DROP POLICY IF EXISTS ai_conversations_select_own ON public.ai_conversations;
CREATE POLICY ai_conversations_select_own ON public.ai_conversations
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS ai_conversations_insert_own ON public.ai_conversations;
CREATE POLICY ai_conversations_insert_own ON public.ai_conversations
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS ai_conversations_update_own ON public.ai_conversations;
CREATE POLICY ai_conversations_update_own ON public.ai_conversations
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS ai_conversations_delete_own ON public.ai_conversations;
CREATE POLICY ai_conversations_delete_own ON public.ai_conversations
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Messages: own rows only
DROP POLICY IF EXISTS ai_messages_select_own ON public.ai_messages;
CREATE POLICY ai_messages_select_own ON public.ai_messages
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS ai_messages_insert_own ON public.ai_messages;
CREATE POLICY ai_messages_insert_own ON public.ai_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.ai_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS ai_messages_update_own ON public.ai_messages;
CREATE POLICY ai_messages_update_own ON public.ai_messages
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS ai_messages_delete_own ON public.ai_messages;
CREATE POLICY ai_messages_delete_own ON public.ai_messages
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Usage: users can read own; inserts via service role / authenticated own
DROP POLICY IF EXISTS ai_usage_select_own ON public.ai_usage_events;
CREATE POLICY ai_usage_select_own ON public.ai_usage_events
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS ai_usage_insert_own ON public.ai_usage_events;
CREATE POLICY ai_usage_insert_own ON public.ai_usage_events
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- No user updates/deletes on usage (append-only)
DROP POLICY IF EXISTS ai_usage_no_update ON public.ai_usage_events;
CREATE POLICY ai_usage_no_update ON public.ai_usage_events
  FOR UPDATE TO authenticated
  USING (false);

DROP POLICY IF EXISTS ai_usage_no_delete ON public.ai_usage_events;
CREATE POLICY ai_usage_no_delete ON public.ai_usage_events
  FOR DELETE TO authenticated
  USING (false);

-- Feedback: own rows
DROP POLICY IF EXISTS ai_feedback_select_own ON public.ai_feedback;
CREATE POLICY ai_feedback_select_own ON public.ai_feedback
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS ai_feedback_insert_own ON public.ai_feedback;
CREATE POLICY ai_feedback_insert_own ON public.ai_feedback
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS ai_feedback_delete_own ON public.ai_feedback;
CREATE POLICY ai_feedback_delete_own ON public.ai_feedback
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

COMMENT ON TABLE public.ai_conversations IS
  'CribsTalk AI assistant conversation threads (per user).';
COMMENT ON TABLE public.ai_messages IS
  'CribsTalk AI assistant messages. Do not store unrelated private chat/E2EE content.';
COMMENT ON TABLE public.ai_usage_events IS
  'CribsTalk AI request usage and token tracking.';
COMMENT ON TABLE public.ai_feedback IS
  'User thumbs up/down feedback on AI assistant replies.';
