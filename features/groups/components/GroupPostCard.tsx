'use client'

import React, { useState, useEffect } from 'react'
import { MoreHorizontal, Trash2, Edit, EyeOff, Eye, Ban, Flag, CheckCircle, Bookmark, BookmarkX, Folder } from '@/shared/icons'
import { formatDistanceToNow } from 'date-fns'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { GroupPost } from '@/shared/hooks/useGroupPosts'
import type { SharedGroupPost, SharedPost } from '@/shared/hooks/useGroupPosts'
import GroupPostCommentsSection from '@/features/groups/components/GroupPostCommentsSection'
import { useGroupPostReactions, GroupReactionGroup, GroupPostReactionsData } from '@/shared/hooks/useGroupPostReactions'
import PostEngagement from '@/shared/components/PostEngagement'
import CreatePost, { type PostSubmitData } from '@/features/social/components/CreatePost'
import ChatRichTextRenderer from '@/features/chat/richtext/ChatRichTextRenderer'
import { getPostBackgroundPreset } from '@/features/social/constants/postBackgrounds'
import { canModerateGroupContent, type GroupPostModerationAction } from '@/lib/groups/roles'
import { POST_REPORT_REASON_OPTIONS, type PostReportReason } from '@/lib/reports/types'
import { apiClient } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import UserAvatar from '@/shared/components/ui/UserAvatar'
import toast from 'react-hot-toast'
import { isBunnyStreamVideoUrl, isImageMediaUrl, isVideoMediaUrl } from '@/shared/lib/mediaUrl'
import CdnVideoPlayer from '@/shared/components/ui/CdnVideoPlayer'
import PostLinkPreview from '@/features/social/components/PostLinkPreview'
import { displayTextForPreview, resolvePreviewUrl } from '@/shared/utils/linkPreview'
import SaveToCollectionDialog from '@/features/social/components/SaveToCollectionDialog'

function GroupSharedVideo({ src }: { src: string }) {
  return (
    <CdnVideoPlayer
      src={src}
      controls
      surface="detail"
      preload="metadata"
      className="max-h-[480px] w-full"
      style={{ maxHeight: 480, aspectRatio: '16 / 9' }}
    />
  )
}

interface GroupPostCardProps {
  post: GroupPost
  embedded?: boolean
  onLike: () => void | boolean | Promise<void | boolean>
  onComment: () => void
  onShare: () => void
  onDelete?: () => void
  onEdit?: (data: PostSubmitData) => void
  onView?: () => void
  onEmojiReaction?: (postId: string, emoji: string) => void | boolean | Promise<void | boolean>
  isPostLiked?: boolean
  showCommentsFor?: boolean
  onToggleComments?: () => void
  prefetchedReactions?: GroupPostReactionsData
  prefetchedReactionGroups?: GroupReactionGroup[]
  prefetchedTotalReactionCount?: number
  viewerRole?: string
  onModerate?: (action: GroupPostModerationAction) => void | Promise<void>
  onSaveStateChange?: (postId: string, saved: boolean) => void
  savedChipLabel?: string
  savedCollectionName?: string | null
  onSavedCollectionAdded?: (postId: string, collectionId: string, collectionName: string | null) => void
  onSavedCollectionCreated?: (collection: { id: string; name: string; items_count?: number }) => void
}

const POST_TYPE_LABELS = {
  discussion: 'Discussion',
  goal_update: 'Goal Update',
  announcement: 'Announcement',
  event: 'Event',
  resource: 'Resource'
}

const POST_TYPE_COLORS = {
  discussion: 'bg-blue-100 text-blue-700',
  goal_update: 'bg-green-100 text-green-700',
  announcement: 'bg-yellow-100 text-yellow-700',
  event: 'bg-purple-100 text-purple-700',
  resource: 'bg-orange-100 text-orange-700'
}

const DEFAULT_NO_COVER_IMAGE = '/assets/images/no-cover.svg'

const handleMediaImageError = (event: React.SyntheticEvent<HTMLImageElement>) => {
  if (!event.currentTarget.src.endsWith(DEFAULT_NO_COVER_IMAGE)) {
    event.currentTarget.src = DEFAULT_NO_COVER_IMAGE
  }
}

type SharedPostContent = SharedPost | SharedGroupPost

const isSharedGroupPost = (post: SharedPostContent): post is SharedGroupPost =>
  'group_id' in post

const GroupSharedPostPreview: React.FC<{
  post: SharedPostContent | null
}> = ({ post }) => {
  if (!post) {
    return (
      <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">
        This post isn’t available.
      </div>
    )
  }

  const nestedPost = isSharedGroupPost(post) ? post.shared_post : null
  const content = nestedPost ?? post
  const isGroupPost = isSharedGroupPost(content)
  const authorName =
    content.author?.full_name?.trim() ||
    content.author?.username?.trim() ||
    'Unknown'
  const mediaUrls = content.media_urls ?? []
  const backgroundPreset =
    mediaUrls.length === 0 && !resolvePreviewUrl(content.content, content.link_preview)
      ? getPostBackgroundPreset(content.background_id)
      : null
  const socialPost = isGroupPost ? null : content
  const displayContent = displayTextForPreview(content.content, content.link_preview)
  return (
    <article className="mt-3 overflow-hidden rounded-lg border border-gray-200 bg-white">
      <div className="flex items-center gap-2.5 px-3 pt-3">
        <UserAvatar
          name={authorName}
          imageUrl={content.author?.avatar_url}
          className="h-8 w-8 text-xs"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-gray-900">{authorName}</p>
          <p className="text-xs text-gray-500">Original post</p>
        </div>
      </div>

      <div className="px-3 py-2">
        {isGroupPost && content.title && (
          <h4 className="mb-1 font-semibold text-gray-900">{content.title}</h4>
        )}
        {socialPost?.feeling && (
          <p className="mb-1 text-xs text-gray-500">
            {socialPost.feeling.emoji} {socialPost.feeling.label}
          </p>
        )}
        {socialPost?.location && (
          <p className="mb-1 text-xs text-gray-500">
            Location: {socialPost.location}
          </p>
        )}
        {displayContent.trim() && (
          <div
            className={backgroundPreset ? 'rounded-lg p-4 text-center' : undefined}
            style={backgroundPreset ? { background: backgroundPreset.css } : undefined}
          >
            <ChatRichTextRenderer
              content={displayContent}
              inheritColor
              contentClassName={`whitespace-pre-wrap break-words text-sm ${
                backgroundPreset
                  ? `${backgroundPreset.textClass} font-semibold`
                  : 'text-gray-700'
              }`}
            />
          </div>
        )}
        <PostLinkPreview text={content.content} stored={content.link_preview} className="mt-2" />
        {socialPost?.tags && socialPost.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {socialPost.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
        {mediaUrls.length > 0 && (
          <div className={`mt-2 grid gap-1.5 ${mediaUrls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {mediaUrls.map((url, index) => {
              const isVideo = isBunnyStreamVideoUrl(url)
              if (isVideoMediaUrl(url) && !isVideo) return null
              return isVideo ? (
                <GroupSharedVideo
                  key={`${url}-${index}`}
                  src={url}
                />
              ) : (
                <img
                  key={`${url}-${index}`}
                  src={url}
                  alt={`Shared post media ${index + 1}`}
                  loading="lazy"
                  className="max-h-[480px] w-full rounded-md object-contain"
                  onError={handleMediaImageError}
                />
              )
            })}
          </div>
        )}
      </div>

    </article>
  )
}


const GroupPostCard: React.FC<GroupPostCardProps> = ({
  post,
  embedded = false,
  onLike,
  onComment,
  onShare,
  onDelete,
  onEdit,
  onView,
  onEmojiReaction,
  isPostLiked = false,
  showCommentsFor = false,
  onToggleComments,
  prefetchedReactions,
  prefetchedReactionGroups,
  prefetchedTotalReactionCount,
  viewerRole,
  onModerate,
  onSaveStateChange,
  savedChipLabel,
  savedCollectionName,
  onSavedCollectionAdded,
  onSavedCollectionCreated,
}) => {
  const { user } = useAuth()
  const router = useRouter()
  const authorId = post.author?.id || post.author_id
  const canOpenAuthorProfile = Boolean(authorId && authorId !== 'unknown')
  const [showMenu, setShowMenu] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [showReportModal, setShowReportModal] = useState(false)
  const [reportReason, setReportReason] = useState<PostReportReason>('spam_or_misleading')
  const [isReporting, setIsReporting] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [commentsCount, setCommentsCount] = useState(post.comments_count)
  const [postSaved, setPostSaved] = useState(Boolean(post.is_saved))
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [showAddCollectionDialog, setShowAddCollectionDialog] = useState(false)
  const [savingPost, setSavingPost] = useState(false)
  const [collectionName, setCollectionName] = useState<string | null>(savedCollectionName ?? null)
  const postOptionsMenuId = React.useId()
  const menuRef = React.useRef<HTMLDivElement>(null)

  useEffect(() => {
    setCommentsCount(post.comments_count)
  }, [post.id, post.comments_count])

  useEffect(() => {
    setPostSaved(Boolean(post.is_saved))
  }, [post.id, post.is_saved])

  useEffect(() => {
    setCollectionName(savedCollectionName ?? null)
  }, [post.id, savedCollectionName])

  useEffect(() => {
    const channel = supabase
      .channel(`group-post-comments-count:${post.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'group_posts',
          filter: `id=eq.${post.id}`,
        },
        (payload) => {
          if (typeof payload.new.comments_count === 'number') {
            setCommentsCount(payload.new.comments_count)
          }
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [post.id])

  // Fetch reactions with user data
  const {
    reactions
  } = useGroupPostReactions(post.group_id, post.id, {
    enabled: !prefetchedReactions && !prefetchedReactionGroups,
    initialReactions: prefetchedReactions,
  })

  const isAuthor = user?.id === post.author_id

  const openAuthorProfile = () => {
    if (canOpenAuthorProfile) {
      router.push(`/user/${encodeURIComponent(authorId)}`)
    }
  }

  const isSharedPost = Boolean(post.shared_post_id || post.shared_group_post_id)
  const shareContentPrefix = 'Shared post\n\n'
  const shareCaption = !isSharedPost
    ? post.content
    : post.content === 'Shared post'
      ? ''
      : post.content.startsWith(shareContentPrefix)
        ? post.content.slice(shareContentPrefix.length)
        : post.content
  const displayShareCaption = displayTextForPreview(shareCaption, post.link_preview)
  const displayPostContent = displayTextForPreview(post.content, post.link_preview)

  const hasMedia = !!(post.media_urls && post.media_urls.length > 0)
  // Decorative text backgrounds only render on text-only posts (same as feed).
  const backgroundPreset =
    !hasMedia && !resolvePreviewUrl(`${post.title || ''} ${post.content || ''}`, post.link_preview) ? getPostBackgroundPreset(post.background_id) : null

  const handleSaveEdit = async (postData: PostSubmitData) => {
    if (!onEdit) return
    try {
      await onEdit(postData)
      setIsEditing(false)
    } catch {
      // Parent (e.g. updatePost) already surfaces error toast
    }
  }

  const handleCancelEdit = () => {
    setIsEditing(false)
  }

  const handleDeleteClick = () => {
    setShowDeleteConfirm(true)
    setShowMenu(false)
  }

  const handleDeleteConfirm = () => {
    onDelete?.()
    setShowDeleteConfirm(false)
  }

  const handleDeleteCancel = () => {
    setShowDeleteConfirm(false)
  }

  const handleEditClick = () => {
    setIsEditing(true)
    setShowMenu(false)
  }

  const canModerate = canModerateGroupContent(viewerRole)
  const isPending = post.moderation_status === 'pending'
  const isRejected = post.moderation_status === 'rejected'
  const engagementLocked = Boolean(post.is_restricted || isPending || isRejected)
  const canReport = Boolean(user && !isAuthor)
  const canSave = Boolean(user && !isAuthor)
  const showMenuButton = Boolean((isAuthor && (onEdit || onDelete)) || (canModerate && onModerate) || canReport || canSave)

  const persistGroupPostSave = async (collectionId?: string | null) => {
    if (!user) {
      toast.error('Please sign in to continue')
      return
    }
    if (isAuthor) {
      toast.success('This is your post')
      return
    }
    try {
      setSavingPost(true)
      const { saved } = await apiClient.post<{ saved: boolean }>(
        `/api/groups/${post.group_id}/posts/${post.id}/save`,
        collectionId ? { collection_id: collectionId } : undefined
      )
      setPostSaved(saved)
      onSaveStateChange?.(post.id, saved)
      toast.success(saved ? 'Post saved' : 'Removed from saved')
    } catch {
      toast.error('Could not update saved posts')
    } finally {
      setSavingPost(false)
    }
  }

  const canAddCollection = Boolean(postSaved && savedChipLabel && !collectionName)

  const openAddCollection = () => {
    if (!user) {
      toast.error('Please sign in to continue')
      return
    }
    setShowMenu(false)
    setShowAddCollectionDialog(true)
  }

  const addPostToCollection = async (collectionId: string | null) => {
    if (!collectionId) {
      toast.error('Choose a collection')
      return false
    }
    try {
      setSavingPost(true)
      const res = await apiClient.patch<{ saved: boolean; collection_id: string | null }>(
        `/api/groups/${post.group_id}/posts/${post.id}/save`,
        { collection_id: collectionId }
      )
      if (res.collection_id !== collectionId) {
        toast.error('Could not add post to collection')
        return false
      }
      onSavedCollectionAdded?.(post.id, collectionId, null)
      toast.success('Added to collection')
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add post to collection')
      return false
    } finally {
      setSavingPost(false)
    }
  }

  const handleModerate = async (action: GroupPostModerationAction) => {
    setShowMenu(false)
    await onModerate?.(action)
  }

  const handleReportSubmit = async () => {
    if (!user) return
    setIsReporting(true)
    try {
      await apiClient.post(`/api/groups/${post.group_id}/posts/${post.id}/report`, {
        reason: reportReason,
      })
      toast.success('Complaint submitted')
      setShowReportModal(false)
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Failed to report post')
    } finally {
      setIsReporting(false)
    }
  }

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowMenu(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  // Get all reaction groups sorted by count
  const getReactionGroups = () => {
    if (prefetchedReactionGroups) {
      return [...prefetchedReactionGroups].sort((a, b) => b.count - a.count)
    }

    const groups: GroupReactionGroup[] = []
    Object.keys(reactions).forEach((key) => {
      if (key !== 'totalCount') {
        const reaction = reactions[key]
        if (reaction && typeof reaction === 'object' && 'count' in reaction && reaction.count > 0) {
          groups.push(reaction as GroupReactionGroup)
        }
      }
    })
    return groups.sort((a, b) => b.count - a.count)
  }

  return (
    <div className={`${embedded ? 'bg-surface' : 'rounded-2xl border border-border-subtle bg-surface'} p-4`}>
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-start gap-3 flex-1">
          {/* Avatar */}
          <button
            type="button"
            onClick={openAuthorProfile}
            disabled={!canOpenAuthorProfile}
            aria-label={`View ${post.author?.full_name || post.author?.username || 'author'}'s profile`}
            className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center flex-shrink-0 cursor-pointer hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 disabled:cursor-default"
          >
            {post.author?.avatar_url ? (
              <img
                src={post.author.avatar_url}
                alt={post.author.full_name || post.author.username}
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              <span className="text-gray-500 font-semibold">
                {(post.author?.full_name || post.author?.username || 'U')[0].toUpperCase()}
              </span>
            )}
          </button>

          {/* Author Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="font-semibold text-gray-900 !no-underline">
                <button
                  type="button"
                  onClick={openAuthorProfile}
                  disabled={!canOpenAuthorProfile}
                  className="cursor-pointer text-left hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 disabled:cursor-default"
                >
                  {post.author?.full_name || post.author?.username || 'Unknown'}
                </button>
              </h4>
              {post.is_pinned && (
                <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded">Pinned</span>
              )}
              {isPending && (
                <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded">Pending approval</span>
              )}
              {isRejected && (
                <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded">Rejected</span>
              )}
              {post.is_hidden && (
                <span className="text-xs bg-gray-200 text-gray-700 px-2 py-0.5 rounded">Hidden</span>
              )}
              {post.is_restricted && (
                <span className="text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded">Restricted</span>
              )}
              <span className={`text-xs px-2 py-0.5 rounded ${POST_TYPE_COLORS[post.post_type]}`}>
                {post.shared_post_id || post.shared_group_post_id
                  ? 'Shared post'
                  : POST_TYPE_LABELS[post.post_type]}
              </span>
            </div>
            <p className="text-sm text-gray-500">
              {post.shared_post_id || post.shared_group_post_id
                ? 'shared a post · '
                : ''}
              {formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-start gap-1.5">
          {savedChipLabel ? (
            <div className="mt-0.5 flex max-w-[min(100%,14rem)] flex-wrap items-center justify-end gap-1.5 sm:max-w-none">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                <Bookmark className="h-3.5 w-3.5" />
                {savedChipLabel}
              </span>
              {collectionName ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-1 text-xs font-medium text-content-secondary">
                  <Folder className="h-3.5 w-3.5" />
                  {collectionName}
                </span>
              ) : null}
            </div>
          ) : null}
        {/* Menu */}
        {showMenuButton && (
          <div className="relative flex-shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setShowMenu(!showMenu)}
              className="rounded-full p-2 transition-colors duration-200 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-1"
              aria-label="Post options"
              aria-expanded={showMenu}
              aria-haspopup="menu"
              aria-controls={postOptionsMenuId}
            >
              <MoreHorizontal className="h-5 w-5 text-gray-600" aria-hidden />
            </button>
            {showMenu && (
              <ul
                id={postOptionsMenuId}
                role="menu"
                aria-label="Post actions"
                className="absolute right-0 top-full z-50 mt-1 m-0 w-[min(100vw-2rem,12rem)] list-none rounded-lg border border-border-subtle bg-surface p-1"
              >
                {isAuthor && onEdit && (
                  <li role="none" className="list-none">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleEditClick}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-gray-100 focus:outline-none focus-visible:bg-gray-100"
                    >
                      <Edit
                        className="mt-0.5 h-5 w-5 shrink-0 text-gray-600"
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="block text-sm text-gray-900">
                          Edit post
                        </span>
                      </span>
                    </button>
                  </li>
                )}
                {canModerate && onModerate && isPending && (
                  <li role="none" className="list-none">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleModerate('approve')}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-gray-100"
                    >
                      <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-green-600" aria-hidden />
                      <span className="block text-sm text-gray-900">Approve post</span>
                    </button>
                  </li>
                )}
                {canModerate && onModerate && isPending && (
                  <li role="none" className="list-none">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleModerate('reject')}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-red-50"
                    >
                      <Ban className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden />
                      <span className="block text-sm font-semibold text-red-600">Reject post</span>
                    </button>
                  </li>
                )}
                {canModerate && onModerate && !isAuthor && (
                  <>
                    <li role="none" className="list-none border-t border-gray-100">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleModerate(post.is_hidden ? 'unhide' : 'hide')}
                        className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-gray-100"
                      >
                        {post.is_hidden ? (
                          <Eye className="mt-0.5 h-5 w-5 shrink-0 text-gray-600" aria-hidden />
                        ) : (
                          <EyeOff className="mt-0.5 h-5 w-5 shrink-0 text-gray-600" aria-hidden />
                        )}
                        <span className="block text-sm text-gray-900">
                          {post.is_hidden ? 'Unhide post' : 'Hide post'}
                        </span>
                      </button>
                    </li>
                    <li role="none" className="list-none">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleModerate(post.is_restricted ? 'unrestrict' : 'restrict')}
                        className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-gray-100"
                      >
                        <Ban className="mt-0.5 h-5 w-5 shrink-0 text-gray-600" aria-hidden />
                        <span className="block text-sm text-gray-900">
                          {post.is_restricted ? 'Unrestrict post' : 'Restrict post'}
                        </span>
                      </button>
                    </li>
                  </>
                )}
                {canSave && (
                  <li role="none" className="list-none">
                    {postSaved ? (
                      <>
                        {canAddCollection ? (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={openAddCollection}
                            className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-gray-100"
                          >
                            <Folder className="mt-0.5 h-5 w-5 shrink-0 text-gray-600" aria-hidden />
                            <span className="whitespace-nowrap text-sm text-gray-900">Add collection</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowMenu(false)
                            void persistGroupPostSave()
                          }}
                          className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-gray-100"
                        >
                          <BookmarkX className="mt-0.5 h-5 w-5 shrink-0 text-gray-600" aria-hidden />
                          <span className="block text-sm text-gray-900">Unsave post</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowMenu(false)
                          setShowSaveDialog(true)
                        }}
                        className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-gray-100"
                      >
                        <Bookmark className="mt-0.5 h-5 w-5 shrink-0 text-gray-600" aria-hidden />
                        <span className="block text-sm text-gray-900">Save post</span>
                      </button>
                    )}
                  </li>
                )}
                {canReport && (
                  <li role="none" className={`list-none ${isAuthor && onEdit ? 'border-t border-gray-100' : ''}`}>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMenu(false)
                        setShowReportModal(true)
                      }}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-gray-100"
                    >
                      <Flag className="mt-0.5 h-5 w-5 shrink-0 text-gray-600" aria-hidden />
                      <span className="block text-sm text-gray-900">Report post</span>
                    </button>
                  </li>
                )}
                {isAuthor && onDelete && (
                  <li
                    role="none"
                    className="list-none border-t border-gray-100"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleDeleteClick}
                      className="flex w-full items-start gap-3 px-3 py-1.5 rounded-md text-left transition-colors hover:bg-red-50 focus:outline-none focus-visible:bg-red-50"
                    >
                      <Trash2
                        className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-red-600">
                          Delete post
                        </span>
                      </span>
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
        </div>
      </div>

      {/* Content */}
      <>
        {post.shared_post_id || post.shared_group_post_id ? (
          <>
            {displayShareCaption.trim() && (
              <ChatRichTextRenderer
                content={displayShareCaption}
                inheritColor
                contentClassName="mb-2 whitespace-pre-wrap break-words text-gray-700"
              />
            )}
            {shareCaption.trim() ? <PostLinkPreview text={shareCaption} stored={post.link_preview} className="mb-3" /> : null}
            <GroupSharedPostPreview
              post={post.shared_post ?? post.shared_group_post ?? null}
            />
          </>
        ) : backgroundPreset && (displayPostContent.trim() || post.title) ? (
          <div
            className="mb-4 flex min-h-[220px] flex-col items-center justify-center rounded-xl p-6 sm:p-8 text-center"
            style={{ background: backgroundPreset.css }}
          >
            {post.title && (
              <h3 className={`mb-2 text-xl font-bold sm:text-2xl ${backgroundPreset.textClass}`}>
                {post.title}
              </h3>
            )}
            {displayPostContent.trim() ? (
              <ChatRichTextRenderer
                content={displayPostContent}
                inheritColor
                contentClassName={`whitespace-pre-wrap break-words text-lg font-semibold leading-relaxed sm:text-xl ${backgroundPreset.textClass}`}
              />
            ) : null}
          </div>
        ) : (
          <>
            <h3 className="font-semibold text-gray-900 mb-2">{post.title}</h3>
            {displayPostContent.trim() ? (
              <ChatRichTextRenderer
                content={displayPostContent}
                inheritColor
                contentClassName="text-gray-700 whitespace-pre-wrap mb-4"
              />
            ) : null}
          </>
        )}
        {!(post.shared_post_id || post.shared_group_post_id) ? (
          <PostLinkPreview text={`${post.title || ''} ${post.content || ''}`} stored={post.link_preview} className="mb-4" />
        ) : null}

        {/* Media - videos from Bunny Stream (HLS), images from Storage */}
        {post.media_urls && post.media_urls.length > 0 && (
          <div className={`grid gap-2 mb-4 ${
            post.media_urls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
          }`}>
            {post.media_urls.map((url, index) => {
              if (isBunnyStreamVideoUrl(url)) {
                return <GroupSharedVideo key={index} src={url} />
              }
              if (isVideoMediaUrl(url)) return null
              if (!isImageMediaUrl(url) && !url) return null
              return (
                <img
                  key={index}
                  src={url}
                  alt={`Post media ${index + 1}`}
                  className="w-full max-h-[60vh] rounded-lg object-contain"
                  onError={handleMediaImageError}
                />
              )
            })}
          </div>
        )}
      </>

      {/* Engagement Stats & Actions */}
      {/*
        For activity feed posts, reactions are prefetched from /api/groups/activity
        in post-like shape (reactions + reactions_total_count), so no extra call.
      */}
      {!engagementLocked && (
      <PostEngagement
        reactionGroups={getReactionGroups()}
        totalReactionCount={prefetchedReactionGroups ? (prefetchedTotalReactionCount ?? 0) : reactions.totalCount}
        commentsCount={commentsCount}
        sharesCount={post.shares_count ?? 0}
        onLike={(emoji) => onEmojiReaction
          ? onEmojiReaction(post.id, emoji || '👍')
          : onLike()}
        onComment={() => onToggleComments ? onToggleComments() : onComment()}
        onShare={onShare}
        onUserClick={(userId) => router.push(`/user/${userId}`)}
        postId={post.id}
        reactionsEndpoint={`/api/groups/${post.group_id}/posts/${post.id}/reactions`}
      />
      )}
      {engagementLocked && (
        <p className="mt-2 text-sm text-gray-500">
          {isPending
            ? 'This post is waiting for approval.'
            : isRejected
              ? 'This post was not approved.'
              : 'Engagement on this post is restricted.'}
        </p>
      )}

      {/* Delete Confirmation Dialog */}
      {/* Edit - same CreatePost modal as home feed */}
      {isEditing && (
        <CreatePost
          groupPostEdit
          editData={{
            id: post.id,
            title: post.title,
            content: post.content,
            category: 'general',
            media_urls: post.media_urls ?? [],
            location: undefined,
            background_id: post.background_id ?? null,
            link_preview: post.link_preview ?? null,
          }}
          onSubmit={handleSaveEdit}
          onCancel={handleCancelEdit}
          defaultCategory="general"
        />
      )}

      <SaveToCollectionDialog
        open={showSaveDialog}
        saving={savingPost}
        onClose={() => setShowSaveDialog(false)}
        onConfirm={async (collectionId) => {
          await persistGroupPostSave(collectionId)
          setShowSaveDialog(false)
        }}
      />

      <SaveToCollectionDialog
        open={showAddCollectionDialog}
        saving={savingPost}
        mode="add"
        onClose={() => setShowAddCollectionDialog(false)}
        onCollectionCreated={onSavedCollectionCreated}
        onConfirm={async (collectionId) => {
          const added = await addPostToCollection(collectionId)
          if (added) setShowAddCollectionDialog(false)
        }}
      />

      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">
              Delete Group Post
            </h3>
            <p className="text-gray-600 mb-6">
              Are you sure you want to delete this post? This action cannot be undone.
            </p>
            <div className="flex space-x-3 justify-end">
              <button
                onClick={handleDeleteCancel}
                className="px-4 py-2 text-gray-600 hover:text-gray-800 transition-colors duration-200"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirm}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors duration-200"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {showReportModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Report post</h3>
            <p className="text-sm text-gray-600 mb-4">
              Co-admins and admins will review this complaint.
            </p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value as PostReportReason)}
              className="w-full mb-4 rounded-lg border border-gray-200 px-3 py-2 text-sm"
            >
              {POST_REPORT_REASON_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-4 py-2 text-gray-600 hover:text-gray-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReportSubmit}
                disabled={isReporting}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                {isReporting ? 'Submitting...' : 'Submit complaint'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Comments Section */}
      {showCommentsFor && !engagementLocked && (
        <GroupPostCommentsSection
          groupId={post.group_id}
          groupPostId={post.id}
          isOpen={true}
          onClose={() => onToggleComments?.()}
        />
      )}
    </div>
  )
}

export default GroupPostCard
