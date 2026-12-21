'use client'

import React, { useState, useRef } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { Send, Trash2, Smile, Loader2, Flag } from '@/shared/icons'
import { useGroupPostComments, GroupPostComment } from '@/shared/hooks/useGroupPostComments'
import { useAuth } from '@/contexts/AuthContext'
import { useProfile } from '@/shared/hooks/useProfile'
import UserAvatar from '@/shared/components/ui/UserAvatar'
import TextFieldSelectionToolbar from '@/features/chat/richtext/TextFieldSelectionToolbar'
import ChatRichTextRenderer from '@/features/chat/richtext/ChatRichTextRenderer'
import toast from 'react-hot-toast'

interface GroupPostCommentsSectionProps {
  groupId: string
  groupPostId: string
  isOpen: boolean
  onClose: () => void
}

const flattenReplies = (replies: GroupPostComment[]): GroupPostComment[] =>
  replies.flatMap(reply => [reply, ...flattenReplies(reply.replies || [])])

const resizeCommentField = (field: HTMLTextAreaElement) => {
  field.style.height = 'auto'
  field.style.height = `${field.scrollHeight}px`
}

const GroupPostCommentsSection: React.FC<GroupPostCommentsSectionProps> = ({
  groupId,
  groupPostId,
  isOpen,
  onClose
}) => {
  const { user } = useAuth()
  const { profile } = useProfile()
  const { comments, loading, addComment, toggleLike, deleteComment } = useGroupPostComments(groupId, groupPostId)
  const [newComment, setNewComment] = useState('')
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [replyContent, setReplyContent] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isReplySubmitting, setIsReplySubmitting] = useState(false)
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null)

  const userName = profile?.full_name || profile?.username || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'User'
  const userAvatarUrl = profile?.avatar_url || user?.user_metadata?.avatar_url

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newComment.trim()) return

    setIsSubmitting(true)
    const { error } = await addComment(newComment)
    if (!error) {
      setNewComment('')
      commentInputRef.current?.style.removeProperty('height')
    }
    setIsSubmitting(false)
  }

  const handleCommentKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && newComment.trim()) {
      e.preventDefault()
      handleSubmitComment(e as unknown as React.FormEvent)
    }
  }

  const handleSubmitReply = async (parentId: string) => {
    if (!replyContent.trim()) return

    setIsReplySubmitting(true)
    const { error } = await addComment(replyContent, parentId)
    if (!error) {
      setReplyContent('')
      setReplyingTo(null)
    }
    setIsReplySubmitting(false)
  }

  const handleReplyKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, parentId: string) => {
    if (e.key === 'Enter' && !e.shiftKey && replyContent.trim()) {
      e.preventDefault()
      handleSubmitReply(parentId)
    }
  }

  const handleDelete = async (commentId: string) => {
    await deleteComment(commentId)
  }

  if (!isOpen) return null

  return (
    <div className="w-full border-t border-gray-100 mt-1">
      {/* Comments list */}
      <div className="space-y-1 px-3 pt-2 pb-1">
        {loading ? (
          <div className="py-4 text-center">
            <div className="mx-auto h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-600" />
          </div>
        ) : comments.length === 0 ? (
          <p className="py-3 text-center text-xs text-gray-400">Be the first to comment</p>
        ) : (
          comments.map(comment => (
            <React.Fragment key={comment.id}>
              <FBGroupCommentItem
                comment={comment}
                onLike={toggleLike}
                onReplyToggle={(id) => {
                  setReplyContent('')
                  setReplyingTo(replyingTo === id ? null : id)
                }}
                onDelete={handleDelete}
                replyingTo={replyingTo}
                replyContent={replyContent}
                setReplyContent={setReplyContent}
                onSubmitReply={handleSubmitReply}
                onReplyKeyDown={handleReplyKeyDown}
                isReplySubmitting={isReplySubmitting}
                currentUserId={user?.id}
              />
              {flattenReplies(comment.replies || []).map(reply => (
                <div key={reply.id} className="ml-8">
                  <FBGroupCommentItem
                    comment={reply}
                    onLike={toggleLike}
                    onReplyToggle={(id) => {
                      setReplyContent('')
                      setReplyingTo(replyingTo === id ? null : id)
                    }}
                    onDelete={handleDelete}
                    replyingTo={replyingTo}
                    replyContent={replyContent}
                    setReplyContent={setReplyContent}
                    onSubmitReply={handleSubmitReply}
                    onReplyKeyDown={handleReplyKeyDown}
                    isReplySubmitting={isReplySubmitting}
                    currentUserId={user?.id}
                    depth={1}
                  />
                </div>
              ))}
            </React.Fragment>
          ))
        )}
      </div>

      {/* Comment composer */}
      {user && (
        <div className="flex items-center gap-2 px-3 py-2">
          <UserAvatar
            name={userName}
            imageUrl={userAvatarUrl}
            alt="Your profile"
            className="h-8 w-8 text-xs"
            textClassName="text-xs"
          />
          <form onSubmit={handleSubmitComment} className="relative flex flex-1 items-center">
            <textarea
              ref={commentInputRef}
              rows={1}
              value={newComment}
              onChange={(e) => {
                setNewComment(e.target.value)
                resizeCommentField(e.currentTarget)
              }}
              onKeyDown={handleCommentKeyDown}
              placeholder="Write a comment..."
              className="w-full min-h-9 max-h-28 resize-none rounded-2xl bg-gray-100 py-2 pl-4 pr-12 text-sm text-gray-700 outline-none placeholder:text-gray-400 focus:bg-gray-50 focus:ring-1 focus:ring-gray-200"
              maxLength={1000}
              disabled={isSubmitting}
            />
            <TextFieldSelectionToolbar
              editorRef={commentInputRef}
              onChange={setNewComment}
              disabled={isSubmitting}
            />
            <div className="absolute right-2 flex items-center gap-1">
              {newComment.trim() && (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-content-secondary transition-colors hover:bg-surface-hover hover:text-content disabled:opacity-50"
                  aria-label="Post comment"
                >
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

/* ────────────────────────────────────────────── */
/*  Facebook-style Group Comment Item             */
/* ────────────────────────────────────────────── */

interface FBGroupCommentItemProps {
  comment: GroupPostComment
  onLike: (commentId: string) => void
  onReplyToggle: (commentId: string) => void
  onDelete: (commentId: string) => void
  replyingTo: string | null
  replyContent: string
  setReplyContent: React.Dispatch<React.SetStateAction<string>>
  onSubmitReply: (parentId: string) => void
  onReplyKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>, parentId: string) => void
  isReplySubmitting: boolean
  currentUserId?: string
  depth?: number
}

const FBGroupCommentItem: React.FC<FBGroupCommentItemProps> = ({
  comment,
  onLike,
  onReplyToggle,
  onDelete,
  replyingTo,
  replyContent,
  setReplyContent,
  onSubmitReply,
  onReplyKeyDown,
  isReplySubmitting,
  currentUserId,
  depth = 0
}) => {
  const [showMenu, setShowMenu] = useState(false)
  const replyInputRef = useRef<HTMLTextAreaElement | null>(null)
  const isAuthor = currentUserId === comment.author_id

  const timeAgo = formatDistanceToNow(new Date(comment.created_at), { addSuffix: false })
    .replace('about ', '')
    .replace('less than a minute', '1m')
    .replace(/ minutes?/, 'm')
    .replace(/ hours?/, 'h')
    .replace(/ days?/, 'd')
    .replace(/ months?/, 'mo')
    .replace(/ years?/, 'y')

  return (
    <div className={depth > 0 ? 'mt-2' : 'mt-1'}>
      <div className="flex gap-2">
        {/* Avatar */}
        <div className={`flex shrink-0 items-center justify-center ${depth > 0 ? 'h-7 w-7' : 'h-8 w-8'}`}>
          {comment.author?.avatar_url ? (
            <img
              src={comment.author.avatar_url}
              alt={comment.author.full_name || comment.author.username}
              className={`rounded-full object-cover ${depth > 0 ? 'h-7 w-7' : 'h-8 w-8'}`}
            />
          ) : (
            <div className={`flex items-center justify-center rounded-full bg-gray-300 text-xs font-semibold text-gray-600 ${depth > 0 ? 'h-7 w-7' : 'h-8 w-8'}`}>
              {(comment.author?.full_name || comment.author?.username || 'U').charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Gray bubble */}
          <div className="relative group inline-block max-w-full">
            <div className="px-2 py-1.5 inline-block max-w-full">
              <span className="block text-[13px] font-semibold text-gray-900 leading-[16px]">
                {comment.author?.full_name || comment.author?.username || 'Unknown'}
              </span>
              <ChatRichTextRenderer
                content={comment.content}
                inheritColor
                contentClassName="text-[13px] text-gray-700 leading-snug whitespace-pre-wrap break-words"
              />
            </div>

            {/* Three-dot menu on hover */}
            {isAuthor && (
              <div className="absolute -right-6 top-1 hidden group-hover:block">
                <button
                  onClick={() => setShowMenu(prev => !prev)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-gray-400 hover:bg-gray-200 hover:text-gray-600"
                >
                  <span className="text-sm leading-none">···</span>
                </button>
                {showMenu && (
                  <div className="absolute right-0 top-full mt-1 z-10 w-28 rounded-lg p-1 border border-gray-200 bg-white py-1 shadow-lg">
                    <button
                      onClick={() => { onDelete(comment.id); setShowMenu(false) }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs rounded-md text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Like · Reply · Time row */}
          <div className="flex items-center gap-3 pl-1 mt-0.5 text-xs">
            <button
              onClick={() => onLike(comment.id)}
              className={`font-semibold transition hover:underline ${comment.isLiked ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
            >
              Like
            </button>
            <button
              onClick={() => onReplyToggle(comment.id)}
              className="font-semibold text-gray-500 hover:text-gray-700 hover:underline transition"
            >
              Reply
            </button>
            <span className="text-gray-400">{timeAgo}</span>
            {comment.likes_count > 0 && (
              <span className="text-gray-400 ml-auto">{comment.likes_count} ❤️</span>
            )}
          </div>

          {/* Reply input */}
          {replyingTo === comment.id && (
            <div className="flex items-center gap-2 mt-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gray-200 text-[10px] font-semibold text-gray-500 flex-shrink-0">
                {(currentUserId || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="relative flex flex-1 items-center">
                <textarea
                  ref={replyInputRef}
                  rows={1}
                  value={replyContent}
                  onChange={(e) => {
                    setReplyContent(e.target.value)
                    resizeCommentField(e.currentTarget)
                  }}
                  onKeyDown={(e) => onReplyKeyDown(e, comment.id)}
                  placeholder={`Reply to ${comment.author?.full_name || 'user'}...`}
                  className="w-full min-h-8 max-h-28 resize-none rounded-2xl bg-gray-100 py-1.5 pl-3 pr-10 text-xs text-gray-700 outline-none placeholder:text-gray-400 focus:ring-1 focus:ring-gray-200"
                  maxLength={500}
                  autoFocus
                />
                <TextFieldSelectionToolbar
                  editorRef={replyInputRef}
                  onChange={setReplyContent}
                  disabled={isReplySubmitting}
                />
                <div className="absolute right-1.5 flex items-center">
                  {replyContent.trim() && (
                    <button
                      onClick={() => onSubmitReply(comment.id)}
                      disabled={isReplySubmitting}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-content-secondary transition-colors hover:bg-surface-hover hover:text-content disabled:opacity-50"
                    >
                      {isReplySubmitting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}

export default GroupPostCommentsSection
