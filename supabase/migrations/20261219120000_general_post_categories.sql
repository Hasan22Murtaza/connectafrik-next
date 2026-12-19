-- =============================================================================
-- CribsTalk: fold Culture/Politics modules into General post categories
-- Data-preserving. Does not delete posts, comments, reactions, media, or authors.
--
-- Live audit (2026-12-19):
--   posts.category already stores general | politics | culture
--   416 general, 68 politics, 61 culture (545 total)
--   No dedicated culture/politics category tables, subcategories tables, or RPCs
--   Culture/Politics subcategories were stored in posts.tags
--
-- Reverse (if needed, before new religion/social_issues posts exist):
--   ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_category_check;
--   ALTER TABLE public.posts
--     ADD CONSTRAINT posts_category_check
--     CHECK (category IN ('general', 'politics', 'culture'));
-- =============================================================================

-- Normalize unexpected/legacy category values without dropping rows.
UPDATE public.posts
SET category = lower(trim(category))
WHERE category IS NOT NULL
  AND category <> lower(trim(category));

UPDATE public.posts
SET category = 'general'
WHERE category IS NULL
   OR btrim(category) = '';

-- Existing Culture and Politics posts already use those category values.
-- Keep them as-is so they remain Culture / Politics inside the General feed.
UPDATE public.posts
SET category = 'culture'
WHERE lower(category) IN ('culture', 'cultural');

UPDATE public.posts
SET category = 'politics'
WHERE lower(category) IN ('politics', 'political');

UPDATE public.posts
SET category = 'social_issues'
WHERE lower(replace(category, '-', '_')) IN ('social_issues', 'social issues', 'socialissues');

-- Drop category CHECK constraints only (keep PK/FK/UNIQUE).
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'posts'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%category%'
  LOOP
    EXECUTE format('ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.posts
  DROP CONSTRAINT IF EXISTS posts_category_check;

-- Any remaining unknown category is preserved as general rather than deleted.
UPDATE public.posts
SET category = 'general'
WHERE category NOT IN ('general', 'politics', 'culture', 'religion', 'social_issues');

ALTER TABLE public.posts
  ALTER COLUMN category SET DEFAULT 'general';

ALTER TABLE public.posts
  ADD CONSTRAINT posts_category_check
  CHECK (category IN ('general', 'politics', 'culture', 'religion', 'social_issues'));

CREATE INDEX IF NOT EXISTS idx_posts_category
  ON public.posts (category);

COMMENT ON COLUMN public.posts.category IS
  'General post category: general | politics | culture | religion | social_issues';
