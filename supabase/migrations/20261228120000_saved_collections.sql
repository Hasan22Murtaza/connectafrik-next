-- Saved collections for bookmarked feed posts and group posts.

CREATE TABLE IF NOT EXISTS public.saved_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT saved_collections_name_len CHECK (char_length(btrim(name)) BETWEEN 1 AND 80)
);

CREATE UNIQUE INDEX IF NOT EXISTS saved_collections_user_name_uidx
  ON public.saved_collections (user_id, lower(btrim(name)));

CREATE INDEX IF NOT EXISTS saved_collections_user_id_created_at_idx
  ON public.saved_collections (user_id, created_at DESC);

ALTER TABLE public.saved_collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "saved_collections_select_own" ON public.saved_collections;
CREATE POLICY "saved_collections_select_own" ON public.saved_collections
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_collections_insert_own" ON public.saved_collections;
CREATE POLICY "saved_collections_insert_own" ON public.saved_collections
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_collections_update_own" ON public.saved_collections;
CREATE POLICY "saved_collections_update_own" ON public.saved_collections
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_collections_delete_own" ON public.saved_collections;
CREATE POLICY "saved_collections_delete_own" ON public.saved_collections
  FOR DELETE USING (auth.uid() = user_id);

ALTER TABLE public.post_saves
  ADD COLUMN IF NOT EXISTS collection_id uuid REFERENCES public.saved_collections (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS post_saves_user_collection_idx
  ON public.post_saves (user_id, collection_id);

CREATE TABLE IF NOT EXISTS public.group_post_saves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  group_post_id uuid NOT NULL REFERENCES public.group_posts (id) ON DELETE CASCADE,
  collection_id uuid REFERENCES public.saved_collections (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, group_post_id)
);

CREATE INDEX IF NOT EXISTS group_post_saves_user_id_created_at_idx
  ON public.group_post_saves (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS group_post_saves_user_collection_idx
  ON public.group_post_saves (user_id, collection_id);

ALTER TABLE public.group_post_saves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "group_post_saves_select_own" ON public.group_post_saves;
CREATE POLICY "group_post_saves_select_own" ON public.group_post_saves
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "group_post_saves_insert_own" ON public.group_post_saves;
CREATE POLICY "group_post_saves_insert_own" ON public.group_post_saves
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "group_post_saves_delete_own" ON public.group_post_saves;
CREATE POLICY "group_post_saves_delete_own" ON public.group_post_saves
  FOR DELETE USING (auth.uid() = user_id);

ALTER TABLE public.group_posts
  ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT 'none';

ALTER TABLE public.group_posts
  DROP CONSTRAINT IF EXISTS group_posts_media_type_check;

ALTER TABLE public.group_posts
  ADD CONSTRAINT group_posts_media_type_check
  CHECK (media_type IN ('none', 'image', 'video', 'link'));

UPDATE public.posts
SET media_type = 'link'
WHERE (media_type IS NULL OR media_type = 'none')
  AND (media_urls IS NULL OR cardinality(media_urls) = 0)
  AND content ~* '(https?://|www\.)';

UPDATE public.group_posts
SET media_type = CASE
  WHEN media_urls IS NOT NULL AND cardinality(media_urls) > 0 AND EXISTS (
    SELECT 1 FROM unnest(media_urls) AS url
    WHERE url ~* '\.(mp4|webm|mov|m3u8)(\?|$)' OR url ILIKE '%playlist.m3u8%'
  ) THEN 'video'
  WHEN media_urls IS NOT NULL AND cardinality(media_urls) > 0 THEN 'image'
  WHEN concat_ws(' ', title, content) ~* '(https?://|www\.)' THEN 'link'
  ELSE 'none'
END;
