-- Allow adding an already saved post to a collection.

GRANT UPDATE ON public.post_saves TO authenticated;
GRANT UPDATE ON public.group_post_saves TO authenticated;

DROP POLICY IF EXISTS "post_saves_update_own" ON public.post_saves;
CREATE POLICY "post_saves_update_own" ON public.post_saves
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "group_post_saves_update_own" ON public.group_post_saves;
CREATE POLICY "group_post_saves_update_own" ON public.group_post_saves
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
