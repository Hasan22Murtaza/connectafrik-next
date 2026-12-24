import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { apiClient, ApiError } from '@/lib/api-client'
import type { PostVisibility, ProfileVisibilityLevel } from '@/shared/types'
import type { PostCategory } from '@/shared/constants/postCategories'
import { useRealtimePosts } from '@/shared/hooks/useRealtime'
import { trackEvent } from '@/lib/analytics/events'

const PAGE_SIZE = 10

export interface Post {
  id: string
  content: string
  category: PostCategory
  author_id: string
  author: {
    id: string
    username: string
    full_name: string
    avatar_url: string | null
    country: string | null
    creator_type?: string
    location?: string
    post_visibility?: ProfileVisibilityLevel
    allow_comments?: ProfileVisibilityLevel
    allow_follows?: ProfileVisibilityLevel
  }
  media_urls: string[] | null
  media_type?: string | null
  tags?: string[] | null
  location?: string | null
  /** Who can see this post: public | friends | only_me */
  visibility?: PostVisibility
  /** Preset id for text-only decorative backgrounds */
  background_id?: string | null
  link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  feeling?: { emoji: string; label: string } | null
  tagged_users?: Array<{
    id: string
    username: string
    full_name: string
    avatar_url: string | null
  }>
  likes_count: number
  comments_count: number
  shares_count: number
  views_count: number
  language?: string
  created_at: string
  isLiked?: boolean
  is_saved?: boolean
  /** Current user has already shared this post */
  isShare?: boolean
  canComment?: boolean
  canFollow?: boolean
  repost_of_id?: string | null
  reposted_post?: {
    id: string
    content: string
    category: PostCategory
    media_urls: string[] | null
    media_type?: string | null
    background_id?: string | null
    location?: string | null
    created_at: string
    author: {
      id: string
      username: string
      full_name: string
      avatar_url: string | null
      country: string | null
    } | null
  } | null
  is_reposted?: boolean
}

interface PostsListResponse {
  data: Post[]
  page: number
  pageSize: number
  hasMore: boolean
}

interface SinglePostResponse {
  data: Post
}

interface ReactionResponse {
  action: 'added' | 'updated' | 'removed'
  reaction_type: string
}

interface ShareResponse {
  success: boolean
  error?: string
  shares_count?: number
}

const appendUniqueById = <T extends { id: string }>(prev: T[], next: T[]): T[] => {
  if (!next.length) return prev
  const seen = new Set(prev.map((p) => p.id))
  const unique = next.filter((p) => !seen.has(p.id))
  return unique.length ? [...prev, ...unique] : prev
}

export const usePosts = (category?: string) => {
  const { user } = useAuth()
  const [posts, setPosts] = useState<Post[]>([])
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

  const handleRealtimePostUpdate = useCallback((updatedPost: { id?: string; shares_count?: number }) => {
    const sharesCount = updatedPost.shares_count
    if (!updatedPost.id || typeof sharesCount !== 'number') return

    setPosts((prev) => prev.map((post) =>
      post.id === updatedPost.id
        ? { ...post, shares_count: sharesCount }
        : post
    ))
  }, [])
  const ignoreRealtimeNewPost = useCallback(() => {}, [])

  useRealtimePosts(ignoreRealtimeNewPost, handleRealtimePostUpdate)

  hasMoreRef.current = hasMore
  loadingRef.current = loading
  loadingMoreRef.current = loadingMore

  const fetchPosts = useCallback(async (pageNum: number = 0, append: boolean = false) => {
    if (append) {
      if (inFlightRef.current || loadingRef.current || loadingMoreRef.current) return
      if (!hasMoreRef.current) return
      if (pageNum !== pageRef.current + 1) return
    }

    const requestId = ++requestIdRef.current
    inFlightRef.current = true

    try {
      if (append) {
        setLoadingMore(true)
        loadingMoreRef.current = true
      } else {
        setLoading(true)
        loadingRef.current = true
        setError(null)
      }

      const params: Record<string, string | number | boolean | undefined> = {
        page: pageNum,
        limit: PAGE_SIZE,
      }

      if (category && category !== 'all') {
        params.category = category
      }

      const response = await apiClient.get<PostsListResponse>('/api/posts', params)

      // Ignore obsolete responses (category change / rapid refetch)
      if (requestId !== requestIdRef.current) return

      const pageData = response.data ?? []

      if (append) {
        setPosts((prev) => appendUniqueById(prev, pageData))
      } else {
        setPosts(pageData)
      }

      const nextHasMore = Boolean(response.hasMore)
      setHasMore(nextHasMore)
      hasMoreRef.current = nextHasMore
      pageRef.current = pageNum
    } catch (error: any) {
      if (requestId !== requestIdRef.current) return
      // Keep existing content on pagination failure; allow retry
      if (!append) {
        setError(error.message)
      } else {
        console.error('Error loading more posts:', error.message)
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
  }, [category, user?.id])

  useEffect(() => {
    pageRef.current = 0
    setHasMore(true)
    hasMoreRef.current = true
    inFlightRef.current = false
    fetchPosts(0, false)
  }, [fetchPosts])

  const loadMore = useCallback(() => {
    if (loadingRef.current || loadingMoreRef.current || inFlightRef.current) return
    if (!hasMoreRef.current) return
    fetchPosts(pageRef.current + 1, true)
  }, [fetchPosts])

  const createPost = async (postData: {
    content: string
    category: PostCategory
    media_type: 'image' | 'video' | 'none'
    media_urls?: string[]
    tags?: string[]
    location?: string
    background_id?: string | null
    visibility?: PostVisibility
    feeling?: { emoji: string; label: string } | null
    tagged_user_ids?: string[]
    link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  }) => {
    try {
      if (!user) throw new Error('User not authenticated')

      const response = await apiClient.post<SinglePostResponse>('/api/posts', postData)
      trackEvent('create_post', { content_type: postData.media_type || 'none' })

      if (!category || category === 'all' || response.data.category === category) {
        setPosts(prev => [{ ...response.data, isLiked: false }, ...prev])
      }

      return { error: null }
    } catch (error: any) {
      return { error: error.message }
    }
  }

  const toggleLike = async (postId: string) => {
    try {
      if (!user) throw new Error('User not authenticated')

      const post = posts.find(p => p.id === postId)
      if (!post) return false

      // Optimistic update
      const wasLiked = post.isLiked
      setPosts(prev => prev.map(p =>
        p.id === postId
          ? { ...p, isLiked: !wasLiked, likes_count: wasLiked ? p.likes_count - 1 : p.likes_count + 1 }
          : p
      ))

      const response = await apiClient.post<ReactionResponse>(
        `/api/posts/${postId}/reaction`,
        { reaction_type: 'like' }
      )

      window.dispatchEvent(new CustomEvent('reaction-updated', {
        detail: {
          postId,
          action: response.action,
          reactionType: response.reaction_type,
        },
      }))

      // Reconcile with server state
      setPosts(prev => prev.map(p =>
        p.id === postId
          ? {
              ...p,
              isLiked: response.action === 'removed' ? false : true,
              likes_count:
                response.action === 'added'
                  ? p.likes_count + 1
                  : response.action === 'removed'
                  ? Math.max(0, p.likes_count - 1)
                  : p.likes_count
            }
          : p
      ))
      return true
    } catch (error: any) {
      // Revert optimistic update on failure
      const post = posts.find(p => p.id === postId)
      if (post) {
        setPosts(prev => prev.map(p =>
          p.id === postId
            ? { ...p, isLiked: post.isLiked, likes_count: post.likes_count }
            : p
        ))
      }
      console.error('Error toggling like:', error.message)
      return false
    }
  }

  const sharePost = async (postId: string) => {
    try {
      const response = await apiClient.post<ShareResponse>(`/api/posts/${postId}/share`)
      if (response.success) {
        trackEvent('share_post', { content_type: 'post', item_id: postId })
        setPosts(prev => prev.map(p =>
          p.id === postId
            ? {
                ...p,
                shares_count: response.shares_count ?? p.shares_count + 1,
                isShare: true,
              }
            : p
        ))
      }
      return response
    } catch (error) {
      console.error('Error sharing post:', error)
      return { success: false, error: error instanceof Error ? error.message : 'Failed to share post' }
    }
  }

  const repostPost = async (postId: string) => {
    try {
      const { repost } = await apiClient.post<{ repost: Post }>(`/api/posts/${postId}/repost`)
      setPosts(prev => [
        repost,
        ...prev
          .filter(p => p.id !== repost.id)
          .map(p =>
            p.id === postId
              ? { ...p, is_reposted: true, shares_count: (p.shares_count || 0) + 1 }
              : p
          ),
      ])
      return { success: true, repost }
    } catch (error) {
      console.error('Error reposting:', error)
      if (error instanceof ApiError) throw error
      return { success: false, error: error instanceof Error ? error.message : 'Failed to repost' }
    }
  }

  const deletePost = async (postId: string) => {
    try {
      if (!user) throw new Error('User not authenticated')

      const post = posts.find(p => p.id === postId)
      if (!post) throw new Error('Post not found')

      if (post.author.id !== user.id) {
        throw new Error('You can only delete your own posts')
      }

      await apiClient.delete(`/api/posts/${postId}`)

      setPosts(prev => prev.filter(p => p.id !== postId))

      return { success: true }
    } catch (error: any) {
      console.error('Error deleting post:', error)
      return { success: false, error: error.message }
    }
  }

  const updatePost = (postId: string, updates: string | {
    content?: string
    category?: PostCategory
    media_urls?: string[]
    media_type?: string
    tags?: string[]
    location?: string
    background_id?: string | null
    visibility?: PostVisibility
    feeling?: { emoji: string; label: string } | null
    tagged_users?: Array<{ id: string; username: string; full_name: string; avatar_url: string | null }>
    link_preview?: import('@/shared/utils/linkPreview').StoredLinkPreview | null
  }) => {
    setPosts(prev => prev.map(p => {
      if (p.id !== postId) return p
      if (typeof updates === 'string') {
        return { ...p, content: updates, updated_at: new Date().toISOString() }
      }
      return { ...p, ...updates, updated_at: new Date().toISOString() } as typeof p
    }))
  }

  const updatePostLikesCount = (postId: string, delta: number) => {
    setPosts(prev => prev.map(p =>
      p.id === postId
        ? { ...p, likes_count: Math.max(0, (p.likes_count || 0) + delta) }
        : p
    ))
  }

  return {
    posts,
    loading,
    loadingMore,
    error,
    hasMore,
    loadMore,
    createPost,
    toggleLike,
    sharePost,
    repostPost,
    deletePost,
    updatePost,
    updatePostLikesCount,
    refetch: () => { pageRef.current = 0; setHasMore(true); fetchPosts(0, false) }
  }
}
