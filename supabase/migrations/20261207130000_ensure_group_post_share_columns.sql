ALTER TABLE public.group_posts
  ADD COLUMN IF NOT EXISTS shared_post_id uuid
    REFERENCES public.posts (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shared_group_post_id uuid
    REFERENCES public.group_posts (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS group_posts_shared_post_id_idx
  ON public.group_posts (shared_post_id)
  WHERE shared_post_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS group_posts_shared_group_post_id_idx
  ON public.group_posts (shared_group_post_id)
  WHERE shared_group_post_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';
