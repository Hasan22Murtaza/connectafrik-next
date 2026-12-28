'use client'

import React from 'react'
import { MessageSquare } from '@/shared/icons'
import { PostCard } from '@/features/social/components/PostCard'
import CommentsSection from '@/features/social/components/CommentsSection'
import { PostCardShimmer } from '@/shared/components/ui/ShimmerLoaders'
import { SmartInfiniteScroll } from '@/shared/components/ui/SmartInfiniteScroll'
import type { PostCategory } from '@/shared/constants/postCategories'

interface PostWithAuthor {
  id: string; content: string
  category: PostCategory
  author_id: string; created_at: string
  likes_count: number; comments_count: number; shares_count: number; views_count: number
  media_urls: string[] | null
  background_id?: string | null
  author: { id: string; username: string; full_name: string; avatar_url: string | null; country: string | null }
  isLiked?: boolean
  comments?: any[] | null
}

const EmptyState = ({ icon: Icon, title, sub }: { icon: React.ElementType; title: string; sub: string }) => (
  <div className="text-center py-14">
    <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-4">
      <Icon className="w-8 h-8 text-gray-400" />
    </div>
    <p className="text-gray-700 font-medium">{title}</p>
    <p className="text-sm text-gray-500 mt-1">{sub}</p>
  </div>
)

interface PostsTabProps {
  posts: PostWithAuthor[]
  isOwnProfile: boolean
  userId?: string
  profileId: string
  showCommentsFor: string | null
  canCommentOnPost: (authorId: string) => boolean
  canFollow: boolean
  onLike: (postId: string) => void
  onComment: (postId: string) => void
  onShare: (postId: string) => void
  onDelete?: (postId: string) => Promise<void>
  onEdit?: (postId: string, updates: { content: string; category: PostCategory; media_urls?: string[]; media_type?: string; tags?: string[]; background_id?: string | null }) => void
  onEmojiReaction: (postId: string, emoji: string) => void
  onCloseComments: () => void
  hasMore?: boolean
  loadingMore?: boolean
  onLoadMore?: () => void
  scrollEnabled?: boolean
}

const PostsTab: React.FC<PostsTabProps> = ({
  posts,
  isOwnProfile,
  userId,
  profileId,
  showCommentsFor,
  canCommentOnPost,
  canFollow,
  onLike,
  onComment,
  onShare,
  onDelete,
  onEdit,
  onEmojiReaction,
  onCloseComments,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  scrollEnabled = true,
}) => {
  if (posts.length === 0) {
    return (
      <div className="border border-border-subtle bg-white sm:rounded-2xl">
        <EmptyState
          icon={MessageSquare}
          title="No posts yet"
          sub={isOwnProfile ? 'Share your first post from the feed.' : "This profile doesn't have any posts yet."}
        />
      </div>
    )
  }

  const list = (
    <div className="space-y-2 sm:space-y-4">
      {posts.map((post) => (
        <React.Fragment key={post.id}>
          <PostCard
            post={post as Parameters<typeof PostCard>[0]['post']}
            onLike={onLike}
            onComment={onComment}
            onShare={onShare}
            onDelete={userId === profileId ? onDelete : undefined}
            onEdit={userId === profileId ? onEdit : undefined}
            onEmojiReaction={onEmojiReaction}
            isPostLiked={post.isLiked}
            canComment={canCommentOnPost(post.author_id)}
            canFollow={canFollow}
          />
          {showCommentsFor === post.id && (
            <CommentsSection
              postId={post.id}
              isOpen
              onClose={onCloseComments}
              canComment={canCommentOnPost(post.author_id)}
              initialComments={post.comments}
              totalCommentsCount={post.comments_count}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  )

  if (!onLoadMore) {
    return list
  }

  return (
    <SmartInfiniteScroll
      dataLength={posts.length}
      next={onLoadMore}
      hasMore={hasMore}
      loadingMore={loadingMore}
      scrollThreshold="1100px"
      enabled={scrollEnabled && posts.length > 0}
      loader={
        <div className="space-y-3" aria-busy="true" aria-live="polite">
          <PostCardShimmer />
          <PostCardShimmer />
        </div>
      }
      endMessage={
        !hasMore && posts.length >= 20 ? (
          <div className="py-6 text-center text-sm text-content-tertiary">
            You&apos;ve reached the end of posts
          </div>
        ) : null
      }
    >
      {list}
    </SmartInfiniteScroll>
  )
}

export default PostsTab
