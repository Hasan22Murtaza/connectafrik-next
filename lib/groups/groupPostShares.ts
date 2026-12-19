import type { SupabaseClient } from '@supabase/supabase-js'

export interface SharedSocialPost {
  id: string
  author_id: string
  content: string
  tags: string[] | null
  media_urls: string[] | null
  media_type: string | null
  category: string
  location: string | null
  feeling: { emoji: string; label: string } | null
  background_id: string | null
  link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  created_at: string
  author?: SharedPostAuthor | null
}

export interface SharedGroupPost {
  id: string
  group_id: string
  author_id: string
  title: string
  content: string
  post_type: 'discussion' | 'goal_update' | 'announcement' | 'event' | 'resource'
  media_urls: string[] | null
  background_id: string | null
  link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  created_at: string
  shared_post_id: string | null
  author?: SharedPostAuthor | null
  shared_post?: SharedSocialPost | null
}

export interface SharedPostAuthor {
  id: string
  username: string
  full_name: string
  avatar_url: string | null
  country: string | null
}

interface ShareReference {
  shared_post_id?: string | null
  shared_group_post_id?: string | null
}

export async function attachGroupPostShares<T extends ShareReference>(
  supabase: SupabaseClient,
  posts: T[],
): Promise<
  Array<
    T & {
      shared_post: SharedSocialPost | null
      shared_group_post: SharedGroupPost | null
    }
  >
> {
  const sharedGroupPostIds = [
    ...new Set(
      posts
        .map((post) => post.shared_group_post_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ]
  let sharedGroupPosts: SharedGroupPost[] = []

  if (sharedGroupPostIds.length > 0) {
    const { data, error } = await supabase
      .from('group_posts')
      .select(
        'id, group_id, author_id, title, content, post_type, media_urls, background_id, created_at, shared_post_id',
      )
      .in('id', sharedGroupPostIds)
      .eq('is_deleted', false)

    if (error) throw error
    sharedGroupPosts = data || []
  }

  const sharedPostIds = [
    ...new Set(
      [
        ...posts.map((post) => post.shared_post_id),
        ...sharedGroupPosts.map((post) => post.shared_post_id),
      ].filter((id): id is string => Boolean(id)),
    ),
  ]
  let sharedPosts: SharedSocialPost[] = []

  if (sharedPostIds.length > 0) {
    const { data, error } = await supabase
      .from('posts')
      .select(
        'id, author_id, content, tags, media_urls, media_type, category, location, feeling, background_id, created_at',
      )
      .in('id', sharedPostIds)
      .eq('is_deleted', false)

    if (error) throw error
    sharedPosts = data || []
  }

  const sourceAuthorIds = [
    ...new Set([
      ...sharedGroupPosts.map((post) => post.author_id),
      ...sharedPosts.map((post) => post.author_id),
    ]),
  ]
  let profiles: SharedPostAuthor[] = []
  if (sourceAuthorIds.length > 0) {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, full_name, avatar_url, country')
      .in('id', sourceAuthorIds)

    if (error) throw error
    profiles = data || []
  }

  const profileMap = new Map(profiles.map((profile) => [profile.id, profile]))
  const sharedPostsMap = new Map(
    sharedPosts.map((post) => [
      post.id,
      { ...post, author: profileMap.get(post.author_id) ?? null },
    ]),
  )
  const sharedGroupPostsMap = new Map(
    sharedGroupPosts.map((post) => [
      post.id,
      {
        ...post,
        author: profileMap.get(post.author_id) ?? null,
        shared_post: post.shared_post_id
          ? sharedPostsMap.get(post.shared_post_id) ?? null
          : null,
      },
    ]),
  )

  return posts.map((post) => ({
    ...post,
    shared_post: post.shared_post_id
      ? sharedPostsMap.get(post.shared_post_id) ?? null
      : null,
    shared_group_post: post.shared_group_post_id
      ? sharedGroupPostsMap.get(post.shared_group_post_id) ?? null
      : null,
  }))
}
