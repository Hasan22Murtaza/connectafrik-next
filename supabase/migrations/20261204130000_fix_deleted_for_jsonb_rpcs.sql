-- chat_messages.deleted_for is jsonb (array of uuid strings), not uuid[].
-- Prior RPCs used ANY()/array_append and failed with:
--   "op ANY/ALL (array) requires array on right side"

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
  SET
    deleted_for = CASE
      WHEN deleted_for IS NULL
        OR deleted_for = 'null'::jsonb
        OR jsonb_typeof(deleted_for) IS DISTINCT FROM 'array'
        THEN to_jsonb(ARRAY[p_user_id::text])
      WHEN deleted_for @> to_jsonb(ARRAY[p_user_id::text])
        THEN deleted_for
      ELSE deleted_for || to_jsonb(p_user_id::text)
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
  SET
    deleted_for = CASE
      WHEN m.deleted_for IS NULL
        OR m.deleted_for = 'null'::jsonb
        OR jsonb_typeof(m.deleted_for) IS DISTINCT FROM 'array'
        THEN to_jsonb(ARRAY[p_user_id::text])
      WHEN m.deleted_for @> to_jsonb(ARRAY[p_user_id::text])
        THEN m.deleted_for
      ELSE m.deleted_for || to_jsonb(p_user_id::text)
    END,
    updated_at = now()
  WHERE m.thread_id = p_thread_id
    AND coalesce(m.is_deleted, false) = false;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
