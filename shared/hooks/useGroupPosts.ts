import { useState, useEffect, useCallback, useRef } from 'react'
import { apiClient } from '@/lib/api-client'
import { useAuth } from '@/contexts/AuthContext'
import toast from 'react-hot-toast'
import { GroupReactionGroup } from '@/shared/hooks/useGroupPostReactions'
import type { GroupPostModerationAction } from '@/lib/groups/roles'

const PAGE_SIZE = 10

const normalizeGroupPost = (p: GroupPost, fallbackAuthorId?: string): GroupPost => ({
  ...p,
  author: p.author ?? {
    id: p.author_id || fallbackAuthorId || 'unknown',
    username: 'Unknown',
    full_name: 'Unknown User',
    avatar_url: null,
    country: null,
  },
  isLiked: p.isLiked ?? false,
  shares_count: p.shares_count ?? 0,
  reactions: p.reactions ?? [],
  reactions_total_count: p.reactions_total_count ?? 0,
})

const appendUniqueById = <T extends { id: string }>(prev: T[], next: T[]): T[] => {
  if (!next.length) return prev
  const seen = new Set(prev.map((p) => p.id))
  const unique = next.filter((p) => !seen.has(p.id))
  return unique.length ? [...prev, ...unique] : prev
}

export interface GroupPost {
  id: string
  group_id: string
  author_id: string
  title: string
  content: string
  post_type: 'discussion' | 'goal_update' | 'announcement' | 'event' | 'resource'
  media_urls: string[] | null
  media_type?: string | null
  is_saved?: boolean
  shared_post_id?: string | null
  shared_group_post_id?: string | null
  shared_post?: SharedPost | null
  shared_group_post?: SharedGroupPost | null
  background_id?: string | null
  link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  likes_count: number
  comments_count: number
  shares_count: number
  is_pinned: boolean
  is_deleted: boolean
  moderation_status?: 'pending' | 'approved' | 'rejected'
  is_hidden?: boolean
  is_restricted?: boolean
  created_at: string
  updated_at: string
  author?: {
    id: string
    username: string
    full_name: string
    avatar_url: string | null
    country: string | null
  }
  isLiked?: boolean
  reactions?: GroupReactionGroup[]
  reactions_total_count?: number
}

export interface SharedPost {
  id: string
  author_id: string
  content: string
  tags?: string[] | null
  media_urls: string[] | null
  media_type?: string | null
  category?: string | null
  location?: string | null
  feeling?: { emoji: string; label: string } | null
  background_id?: string | null
  link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  created_at: string
  author?: {
    id: string
    username: string
    full_name: string
    avatar_url: string | null
    country?: string | null
  } | null
}

export interface SharedGroupPost {
  id: string
  group_id: string
  author_id: string
  title: string
  content: string
  post_type: GroupPost['post_type']
  media_urls: string[] | null
  background_id?: string | null
  link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  created_at: string
  author?: GroupPost['author']
  shared_post?: SharedPost | null
}

export const useGroupPosts = (groupId: string) => {
  const { user } = useAuth()
  const [posts, setPosts] = useState<GroupPost[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(true)

  const pageRef = useRef(0)
  const inFlightRef = useRef(false)
  const requestIdRef = useRef(0)
  const hasMoreRef = useRef(true)
  const loadingRef = useRef(true)
  const loadingMoreRef = useRef(false)

  hasMoreRef.current = hasMore
  loadingRef.current = loading
  loadingMoreRef.current = loadingMore

  const fetchGroupPostsPage = useCallback(async (
    pageNum: number,
    append: boolean,
    opts?: { silent?: boolean }
  ) => {
    if (!groupId) return

    if (append) {
      if (inFlightRef.current || loadingRef.current || loadingMoreRef.current) return
      if (!hasMoreRef.current) return
      if (pageNum !== pageRef.current + 1) return
    }

    const requestId = ++requestIdRef.current
    inFlightRef.current = true
    const silent = Boolean(opts?.silent)

    try {
      if (append) {
        setLoadingMore(true)
        loadingMoreRef.current = true
      } else if (!silent) {
        setLoading(true)
        loadingRef.current = true
        setError(null)
      }

      const res = await apiClient.get<{ data: GroupPost[]; hasMore?: boolean }>(
        `/api/groups/${groupId}/posts`,
        { page: pageNum, limit: PAGE_SIZE }
      )

      if (requestId !== requestIdRef.current) return

      const pagePosts = (res.data || []).map((p) => normalizeGroupPost(p))
      const nextHasMore = Boolean(res.hasMore)

      if (append) {
        setPosts((prev) => appendUniqueById(prev, pagePosts))
      } else {
        setPosts(pagePosts)
      }

      setHasMore(nextHasMore)
      hasMoreRef.current = nextHasMore
      pageRef.current = pageNum
    } catch (err: any) {
      if (requestId !== requestIdRef.current) return
      console.error('Error fetching group posts:', err)
      if (!append && !silent) {
        setError(err.message)
        setPosts([])
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
        setLoadingMore(false)
        loadingRef.current = false
        loadingMoreRef.current = false
        inFlightRef.current = false
      }
    }
  }, [groupId])

  const fetchGroupPosts = useCallback(async (opts?: { silent?: boolean }) => {
    pageRef.current = 0
    setHasMore(true)
    hasMoreRef.current = true
    inFlightRef.current = false
    await fetchGroupPostsPage(0, false, { silent: opts?.silent })
  }, [fetchGroupPostsPage])

  useEffect(() => {
    if (!groupId) {
      setPosts([])
      setLoading(false)
      setLoadingMore(false)
      setHasMore(false)
      return
    }
    pageRef.current = 0
    setHasMore(true)
    hasMoreRef.current = true
    inFlightRef.current = false
    void fetchGroupPostsPage(0, false)
  }, [groupId, user?.id, fetchGroupPostsPage])

  const loadMore = useCallback(() => {
    if (!groupId) return
    if (loadingRef.current || loadingMoreRef.current || inFlightRef.current) return
    if (!hasMoreRef.current) return
    void fetchGroupPostsPage(pageRef.current + 1, true)
  }, [groupId, fetchGroupPostsPage])


  const createGroupPost = async (postData: {
    title: string
    content: string
    post_type?: 'discussion' | 'goal_update' | 'announcement' | 'event' | 'resource'
    media_urls?: string[]
    media_type?: string
    background_id?: string | null
    link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  }) => {
    if (!user) throw new Error('Must be logged in to create a post')

    try {
      const res = await apiClient.post<{ data: GroupPost }>(`/api/groups/${groupId}/posts`, {
        title: postData.title,
        content: postData.content,
        post_type: postData.post_type || 'discussion',
        media_urls: postData.media_urls || [],
        media_type: postData.media_type,
        background_id: postData.background_id ?? null,
        link_preview: postData.link_preview ?? null,
      })

      const newPost: GroupPost = {
        ...res.data,
        author: res.data.author ?? {
          id: user.id,
          username: 'Unknown',
          full_name: 'Unknown User',
          avatar_url: null,
          country: null
        },
        isLiked: false,
        shares_count: res.data.shares_count ?? 0
      }

      setPosts(prev => [newPost, ...prev])
      if (newPost.moderation_status === 'pending') {
        toast.success('Post submitted for approval')
      } else {
        toast.success('Post created successfully!')
      }
      return newPost
    } catch (err: any) {
      console.error('Error creating group post:', err)
      toast.error(err.message || 'Failed to create post')
      throw err
    }
  }

  const toggleLike = async (postId: string) => {
    if (!user) {
      toast.error('You must be logged in to react to posts')
      return
    }

    const currentPost = posts.find(p => p.id === postId)
    const wasLiked = currentPost?.isLiked ?? false
    const prevCount = currentPost?.likes_count ?? 0

    setPosts(prev =>
      prev.map(post =>
        post.id === postId
          ? {
              ...post,
              likes_count: wasLiked ? Math.max(0, post.likes_count - 1) : post.likes_count + 1,
              isLiked: !wasLiked
            }
          : post
      )
    )

    try {
      const res = await apiClient.post<{ action: 'added' | 'updated' | 'removed'; reaction_type: string }>(
        `/api/groups/${groupId}/posts/${postId}/reactions`,
        { reaction_type: 'like' }
      )

      setPosts(prev =>
        prev.map(post =>
          post.id === postId
            ? {
                ...post,
                isLiked: res.action === 'removed' ? false : true,
                likes_count:
                  res.action === 'added'
                    ? post.likes_count + 1
                    : res.action === 'removed'
                    ? Math.max(0, post.likes_count - 1)
                    : post.likes_count,
              }
            : post
        )
      )

      window.dispatchEvent(new CustomEvent('group-reaction-updated', { detail: { postId } }))
    } catch (err: any) {
      setPosts(prev =>
        prev.map(post =>
          post.id === postId ? { ...post, isLiked: wasLiked, likes_count: prevCount } : post
        )
      )
      console.error('Error toggling reaction:', err)
      toast.error('Failed to update reaction')
    }
  }

  const recordShare = async (
    postId: string,
    options?: { share_type?: string; platform?: string }
  ) => {
    if (!user) return

    setPosts(prev =>
      prev.map(post =>
        post.id === postId
          ? { ...post, shares_count: (post.shares_count || 0) + 1 }
          : post
      )
    )

    try {
      await apiClient.post(`/api/groups/${groupId}/posts/${postId}/share`, {
        share_type: options?.share_type ?? 'internal',
        platform: options?.platform ?? null,
      })
    } catch (err: any) {
      setPosts(prev =>
        prev.map(post =>
          post.id === postId
            ? { ...post, shares_count: Math.max(0, (post.shares_count || 1) - 1) }
            : post
        )
      )
      console.error('Error recording share:', err)
    }
  }

  const deletePost = async (postId: string) => {
    if (!user) return

    try {
      await apiClient.delete(`/api/groups/${groupId}/posts/${postId}`)

      setPosts(prev => prev.filter(post => post.id !== postId))
      toast.success('Post deleted successfully')
    } catch (err: any) {
      console.error('Error deleting post:', err)
      toast.error(err.message || 'Failed to delete post')
      throw err
    }
  }

  const updatePost = async (
    postId: string,
    updates: { title?: string; content?: string; media_urls?: string[]; background_id?: string | null; link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null }
  ) => {
    if (!user) return

    try {
      const res = await apiClient.patch<{ data: any }>(`/api/groups/${groupId}/posts/${postId}`, updates)

      setPosts(prev =>
        prev.map(post => (post.id === postId ? { ...post, ...res.data } : post))
      )

      toast.success('Post updated successfully')
    } catch (err: any) {
      console.error('Error updating post:', err)
      toast.error(err.message || 'Failed to update post')
      throw err
    }
  }

  const moderatePost = async (postId: string, action: GroupPostModerationAction) => {
    if (!user) return

    try {
      const res = await apiClient.patch<{ data: GroupPost; action: GroupPostModerationAction }>(
        `/api/groups/${groupId}/posts/${postId}/moderate`,
        { action }
      )
      const updated = res.data
      setPosts((prev) => {
        if (action === 'reject') {
          return prev.filter((post) => post.id !== postId)
        }
        return prev.map((post) => (post.id === postId ? { ...post, ...updated } : post))
      })
      const messages: Record<GroupPostModerationAction, string> = {
        hide: 'Post hidden',
        unhide: 'Post is visible again',
        restrict: 'Post restricted',
        unrestrict: 'Post unrestricted',
        approve: 'Post approved',
        reject: 'Post rejected',
      }
      toast.success(messages[action])
    } catch (err: any) {
      console.error('Error moderating group post:', err)
      toast.error(err.message || 'Failed to moderate post')
      throw err
    }
  }

  return {
    posts,
    loading,
    loadingMore,
    error,
    hasMore,
    loadMore,
    createGroupPost,
    toggleLike,
    recordShare,
    deletePost,
    updatePost,
    moderatePost,
    refetch: fetchGroupPosts,
  }
}
