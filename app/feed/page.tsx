'use client'

import React, { useCallback, useMemo, useState } from 'react'
import { Globe, TrendingUp, Users } from '@/shared/icons'
import { useAuth } from '@/contexts/AuthContext'
import { useProfile } from '@/shared/hooks/useProfile'
import { usePosts } from '@/shared/hooks/usePosts'
import FeedLayout from '@/shared/components/layout/FeedLayout'
import Advertisement from '@/shared/components/ui/Advertisement'
import { StoriesBar } from '@/features/social/components/story'
import CreatePost from '@/features/social/components/CreatePost'
import { PostCard } from '@/features/social/components/PostCard'
import { PeopleYouMayKnow } from '@/features/social/components/PeopleYouMayKnow'
import { FeedReelsStrip } from '@/features/social/components/FeedReelsStrip'
import ShareModal from '@/features/social/components/ShareModal'
import { updateEngagementReward } from '@/features/social/services/fairnessRankingService'
import { trackEvent } from '@/features/social/services/engagementTracking'
import toast from 'react-hot-toast'
import { useEmojiReaction } from '@/shared/hooks/useEmojiReaction'
import { getResolvedFeedInlineIndices } from '@/lib/social/feedInlinePlacement'
import { FeedVideoAutoplayProvider } from '@/features/social/context/FeedVideoAutoplayContext'
import { PostCardShimmer } from '@/shared/components/ui/ShimmerLoaders'
import { SmartInfiniteScroll } from '@/shared/components/ui/SmartInfiniteScroll'

const FEED_CATEGORIES = [
  { id: 'all' as const, label: 'All Posts', icon: Globe },
  { id: 'politics' as const, label: 'Politics', icon: TrendingUp },
  { id: 'culture' as const, label: 'Culture', icon: Users },
]

type CategoryFilter = typeof FEED_CATEGORIES[number]['id'] | 'general'

const FeedPage: React.FC = () => {
  const { user, loading: authLoading } = useAuth()
  const { profile } = useProfile()
  const [searchTerm, setSearchTerm] = useState('')
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('all')
  const [shareModalState, setShareModalState] = useState<{ open: boolean; postId: string | null }>({ open: false, postId: null })
  const [isComposerOpen, setIsComposerOpen] = useState(false)

  const { posts, loading, loadingMore, hasMore, loadMore, createPost, toggleLike, deletePost, updatePost, updatePostLikesCount, repostPost } = usePosts(activeCategory)
  const handleEmojiReaction = useEmojiReaction({ onLikesCountChange: updatePostLikesCount, trackEngagement: true })

  // Posts are already sorted by created_at DESC from the database
  const filteredPosts = useMemo(() => {
    if (!searchTerm.trim()) return posts
    const term = searchTerm.toLowerCase()
    return posts.filter((post) =>
      post.content.toLowerCase().includes(term) ||
      post.author?.full_name?.toLowerCase().includes(term) ||
      post.author?.username?.toLowerCase().includes(term)
    )
  }, [posts, searchTerm])

  /** Seeded placement for PYMK + Reels strips (different pseudo-random gaps, no overlap). */
  const feedInlineSeed = useMemo(
    () => `${user?.id ?? 'guest'}|${activeCategory}|${searchTerm.trim() || '_'}|feed-inline-v1`,
    [user?.id, activeCategory, searchTerm]
  )

  const { pymkAfterIndex, reelsAfterIndex } = useMemo(
    () =>
      getResolvedFeedInlineIndices(filteredPosts.length, feedInlineSeed, {
        pymk: Boolean(user),
      }),
    [filteredPosts.length, feedInlineSeed, user]
  )

  const handleCreatePost = useCallback(async (postData: {
    content: string
    category: 'politics' | 'culture' | 'general'
    media_type: 'image' | 'video' | 'none'
    media_urls?: string[]
    location?: string
  }) => {
    const { error } = await createPost(postData)
    if (error) {
      toast.error(error)
    } else {
      toast.success('Post created successfully!')
      setIsComposerOpen(false)
    }
  }, [createPost])

  const handleToggleLike = useCallback(async (postId: string) => {
    const post = posts.find(p => p.id === postId)
    const succeeded = await toggleLike(postId)
    if (!succeeded) return false

    if (post?.author_id) {
      updateEngagementReward(post.author_id, 'like')
    }

    // Track engagement event
    if (user?.id) {
      trackEvent.like(user.id, postId)
    }
    return true
  }, [posts, toggleLike, user?.id])
 

  const handleComment = useCallback((postId: string) => {
    const post = posts.find(p => p.id === postId)
    if (post?.author_id) {
      updateEngagementReward(post.author_id, 'comment')
    }
    if (user?.id) {
      trackEvent.comment(user.id, postId)
    }
  }, [posts, user?.id])

  const handleRepost = useCallback(
    async (postId: string) => {
      const result = await repostPost(postId)
      if (!result.success) {
        throw new Error(result.error || 'Failed to repost')
      }
    },
    [repostPost]
  )

  const handleShare = useCallback((postId: string) => {
    const post = posts.find(p => p.id === postId)
    if (post?.author_id) {
      updateEngagementReward(post.author_id, 'share')
    }
    setShareModalState({ open: true, postId })

    if (user?.id) {
      trackEvent.share(user.id, postId)
    }
  }, [posts, user?.id])

  const handleDelete = useCallback(async (postId: string) => {
    try {
      const result = await deletePost(postId)
      if (result.success) {
        toast.success('Post deleted successfully')
      } else {
        toast.error(result.error || 'Failed to delete post')
      }
    } catch (error: any) {
      console.error('Error deleting post:', error)
      toast.error('Failed to delete post')
    }
  }, [deletePost])

  const handleEdit = useCallback((postId: string, updates: {
    content: string
    category: 'politics' | 'culture' | 'general'
    media_urls?: string[]
    media_type?: string
    tags?: string[]
    background_id?: string | null
    feeling?: { emoji: string; label: string } | null
    tagged_users?: Array<{ id: string; username: string; full_name: string; avatar_url: string | null }>
  }) => {
    updatePost(postId, updates)
  }, [updatePost])




  const activeSharePost = useMemo(() => (
    shareModalState.postId ? posts.find((post) => post.id === shareModalState.postId) : null
  ), [posts, shareModalState.postId])

  const shareUrl = useMemo(() => {
    if (!shareModalState.postId) return ''
    if (typeof window === 'undefined') return `/post/${shareModalState.postId}`
    return `${process.env.NEXT_PUBLIC_APP_URL}/post/${shareModalState.postId}`
  }, [shareModalState.postId])

  const renderPosts = () => {
    if (loading) {
      return (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="animate-pulse rounded-2xl border border-gray-200  p-4">
              <div className="flex items-center space-x-3">
                <div className="h-10 w-10 rounded-full bg-gray-200" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/3 rounded bg-gray-200" />
                  <div className="h-3 w-1/2 rounded bg-gray-200" />
                </div>
              </div>
              <div className="mt-4 space-y-2">
                <div className="h-3 w-full rounded bg-gray-200" />
                <div className="h-3 w-5/6 rounded bg-gray-200" />
                <div className="h-3 w-4/6 rounded bg-gray-200" />
              </div>
            </div>
          ))}
        </div>
      )
    }

    if (!filteredPosts.length) {
      return (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center text-gray-600">
          No posts yet. Start the conversation by sharing your first post!
        </div>
      )
    }

    return (
      <SmartInfiniteScroll
        dataLength={filteredPosts.length}
        next={loadMore}
        hasMore={hasMore}
        loadingMore={loadingMore}
        scrollThreshold="1100px"
        enabled={!loading && filteredPosts.length > 0}
        loader={
          <div className="space-y-2" aria-busy="true" aria-live="polite">
            <PostCardShimmer />
            <PostCardShimmer />
          </div>
        }
        endMessage={
          filteredPosts.length >= 10 ? (
            <div className="py-6 text-center text-sm text-gray-400">
              You&apos;ve reached the end of the feed
            </div>
          ) : null
        }
      >
        <div className="space-y-2 ">
          {filteredPosts.map((post, index) => (
            <React.Fragment key={post.id}>
              <PostCard
                post={post}
                onLike={handleToggleLike}
                onComment={handleComment}
                onShare={handleShare}
                onRepost={handleRepost}
                onDelete={handleDelete}
                onEdit={handleEdit}
                onEmojiReaction={handleEmojiReaction}
                isPostLiked={post.isLiked}
                canComment={post.canComment}
                canFollow={post.canFollow}
                feedVideoAutoplay
              />
              {user && pymkAfterIndex !== null && index === pymkAfterIndex ? (
                <div className="pt-1">
                  <PeopleYouMayKnow />
                </div>
              ) : null}
              {reelsAfterIndex !== null && index === reelsAfterIndex ? (
                <div className="pt-1">
                  <FeedReelsStrip />
                </div>
              ) : null}
            </React.Fragment>
          ))}
        </div>
      </SmartInfiniteScroll>
    )
  }

  return (
    <div className="mx-auto min-h-screen w-full min-w-0 max-w-screen-2xl">

      <FeedLayout>
        <div className="w-full min-w-0 space-y-4">
          <Advertisement type="banner" placement="feed-top" className="rounded-2xl" />

          <section>
            {authLoading ? (
              <div className="flex w-full items-center gap-3 rounded-2xl border border-border-subtle bg-surface p-3">
                <span className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-surface-tertiary" />
                <div className="h-10 min-w-0 flex-1 animate-pulse rounded-full bg-surface-input" />
              </div>
            ) : !user ? (
              <div className="rounded-2xl border border-dashed border-border bg-surface-secondary px-4 py-5 text-center text-sm text-content-secondary sm:py-6">
                Sign in to share your thoughts with the community.
              </div>
            ) : isComposerOpen ? (
              <CreatePost
                onSubmit={handleCreatePost}
                onCancel={() => setIsComposerOpen(false)}
              />
            ) : (
              <button
                type="button"
                onClick={() => setIsComposerOpen(true)}
                className="flex min-h-[68px] w-full items-center gap-3 rounded-2xl border border-border-subtle bg-surface p-3 text-left transition-colors hover:border-border hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-500)] focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={profile.full_name} className="h-11 w-11 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-600 text-sm font-semibold text-white">
                    {profile?.full_name?.charAt(0).toUpperCase() || 'U'}
                  </span>
                )}
                <div className="min-w-0 flex-1 rounded-full bg-surface-input px-4 py-3">
                  <p className="truncate text-sm text-content-secondary sm:text-base">What&apos;s on your mind, {profile?.full_name?.split(' ')[0] || 'there'}?</p>
                </div>
              </button>
            )}
          </section>

          <StoriesBar />

          <section className="rounded-2xl border border-border-subtle bg-surface p-3 sm:p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-tight text-content sm:text-base">Browse by category</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {FEED_CATEGORIES.map(({ id, label, icon: Icon }) => {
                const isActive = activeCategory === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveCategory(id)}
                    className={`flex min-h-10 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-500)] focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                      isActive
                        ? 'border-[var(--primary-200)] bg-primary-50 text-primary-600'
                        : 'border-border text-content-secondary hover:border-border-strong hover:bg-surface-hover hover:text-content'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                )
              })}
            </div>
          </section>

          <FeedVideoAutoplayProvider>
            {renderPosts()}
          </FeedVideoAutoplayProvider>
        </div>
      </FeedLayout>
      {activeSharePost && (
        <ShareModal
          isOpen={shareModalState.open}
          onClose={() => setShareModalState({ open: false, postId: null })}
          postUrl={shareUrl}
          postId={activeSharePost.id}
        />
      )}

    </div>
  )
}

export default FeedPage
