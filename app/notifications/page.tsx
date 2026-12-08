'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { Bell, Check, X, Filter, CheckCheck } from '@/shared/icons'
import { Notification, NotificationType } from '@/shared/types/notifications'
import {
  FRIEND_REQUEST_NOTIFICATION_HREF,
  getNotificationPayload,
  getNotificationTypeSource,
  normalizeNotificationType,
  stripLeadingEmoji,
} from '@/shared/utils/notificationRecord'
import { formatDistanceToNow } from 'date-fns'
import toast from 'react-hot-toast'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { apiClient } from '@/lib/api-client'
import { useRouter } from 'next/navigation'
import { useProductionChat } from '@/contexts/ProductionChatContext'
import { SmartInfiniteScroll } from '@/shared/components/ui/SmartInfiniteScroll'

type FilterType = 'all' | 'unread' | NotificationType

const NotificationsPage: React.FC = () => {
  const PAGE_SIZE = 20
  const { user } = useAuth()
  const router = useRouter()
  const { startChatWithMembers, openThread } = useProductionChat()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [filter, setFilter] = useState<FilterType>('all')
  const [stats, setStats] = useState({ total: 0, unread: 0 })
  const pageRef = useRef(0)
  const inFlightRef = useRef(false)
  const hasMoreRef = useRef(false)
  const loadingRef = useRef(false)
  const loadingMoreRef = useRef(false)

  hasMoreRef.current = hasMore
  loadingRef.current = loading
  loadingMoreRef.current = loadingMore
  pageRef.current = page

  const fetchNotifications = useCallback(async (targetPage = 0, append = false) => {
    if (!user) return

    if (append) {
      if (inFlightRef.current || loadingRef.current || loadingMoreRef.current) return
      if (!hasMoreRef.current) return
      if (targetPage !== pageRef.current + 1) return
    }

    inFlightRef.current = true

    try {
      if (append) {
        setLoadingMore(true)
        loadingMoreRef.current = true
      } else {
        setLoading(true)
        loadingRef.current = true
      }
      const includeRead = filter !== 'unread'
      const res = await apiClient.get<{ data: any[]; page: number; pageSize: number; hasMore: boolean }>(
        '/api/notifications',
        {
          page: targetPage,
          limit: PAGE_SIZE,
          ...(includeRead ? { include_read: true } : {}),
        }
      )
      const data = res?.data ?? []

      const transformedNotifications: Notification[] = data.map((record: any) => {
        const payload = getNotificationPayload(record)
        const canonicalType = normalizeNotificationType(getNotificationTypeSource(record, payload))
        return {
          id: record.id,
          user_id: record.user_id,
          type: canonicalType,
          title: payload.title || record.title || getDefaultTitle(canonicalType),
          message: payload.message || record.message || payload.body || getDefaultMessage(canonicalType, payload),
          data: (payload.data || payload) as Notification['data'],
          is_read: record.is_read || false,
          created_at: record.created_at,
          updated_at: record.updated_at || record.created_at,
        }
      })

      setNotifications((prev) => {
        if (!append) return transformedNotifications
        const existingIds = new Set(prev.map((n) => n.id))
        const uniqueNew = transformedNotifications.filter((n) => !existingIds.has(n.id))
        return [...prev, ...uniqueNew]
      })
      setPage(targetPage)
      pageRef.current = targetPage
      const nextHasMore =
        typeof res?.hasMore === 'boolean' ? res.hasMore : transformedNotifications.length === PAGE_SIZE
      setHasMore(nextHasMore)
      hasMoreRef.current = nextHasMore
    } catch (error) {
      console.error('Error fetching notifications:', error)
      if (!append) {
        toast.error('Failed to load notifications')
      }
    } finally {
      setLoading(false)
      setLoadingMore(false)
      loadingRef.current = false
      loadingMoreRef.current = false
      inFlightRef.current = false
    }
  }, [user?.id, filter])

  const loadMore = useCallback(() => {
    if (!user || filter !== 'all') return
    if (loadingRef.current || loadingMoreRef.current || inFlightRef.current) return
    if (!hasMoreRef.current) return
    void fetchNotifications(pageRef.current + 1, true)
  }, [user?.id, filter, fetchNotifications])

  // Helper function to get default title based on notification type
  const getDefaultTitle = (type: string): string => {
    const titleMap: Record<string, string> = {
      post_like: 'New Like',
      post_comment: 'New Comment',
      post_create: 'New Post',
      post_share: 'Post Shared',
      comment_reply: 'New Reply',
      comment_like: 'Comment Liked',
      reel_like: 'Reel Liked',
      reel_comment: 'Reel Comment',
      reel_create: 'New Reel',
      reel_share: 'Reel Shared',
      follow: 'New Follower',
      mention: 'You were mentioned',
      friend_request: 'Friend Request',
      friend_request_accepted: 'Friend Request Accepted',
      group_join_request: 'Group Join Request',
      group_join_approved: 'Join Request Approved',
      group_join_rejected: 'Join Request Declined',
      group_invite: 'Group Invitation',
      chat_message: 'New Message',
      birthday: 'Birthday Reminder',
      system: 'System Notification',
      ringing: 'Incoming call',
      initiated: 'Incoming call',
      active: 'Call accepted',
      ended: 'Call ended',
      declined: 'Call declined',
      missed: 'Missed Call',
      failed: 'Call failed',
    }
    return titleMap[type] || 'New Notification'
  }

  // Helper function to get default message based on notification type
  const getDefaultMessage = (type: string, payload: any): string => {
    const actorName = payload?.actor_name || payload?.sender_name || payload?.username || 'Someone'
    const messageMap: Record<string, string> = {
      post_like: `${actorName} liked your post`,
      post_comment: `${actorName} commented on your post`,
      post_create: `${actorName} created a new post`,
      post_share: `${actorName} shared your post`,
      comment_reply: `${actorName} replied to your comment`,
      comment_like: `${actorName} liked your comment`,
      reel_like: `${actorName} liked your reel`,
      reel_comment: `${actorName} commented on your reel`,
      reel_create: `${actorName} created a new reel`,
      reel_share: `${actorName} shared your reel`,
      follow: `${actorName} started following you`,
      mention: `${actorName} mentioned you`,
      friend_request: `${actorName} sent you a friend request.`,
      friend_request_accepted: `${actorName} accepted your friend request`,
      group_join_request: `${actorName} requested to join ${payload?.group_name || 'your group'}.`,
      group_join_approved: `Your request to join ${payload?.group_name || 'the group'} was approved.`,
      group_join_rejected: `Your request to join ${payload?.group_name || 'the group'} was declined.`,
      group_invite: `${actorName} invited you to join ${payload?.group_name || 'a group'}.`,
      chat_message: `${actorName} sent you a message`,
      birthday: `It's ${actorName}'s birthday today!`,
      system: payload?.message || 'You have a new notification',
      ringing: `${actorName} is calling you`,
      initiated: `${actorName} is calling you`,
      active: `${actorName} accepted your call`,
      ended: `Call ended`,
      declined: `Call declined`,
      missed: `You missed a call from ${actorName}`,
      failed: `Call failed`,
    }
    return messageMap[type] || 'You have a new notification'
  }

  const markAsRead = async (id: string) => {
    if (!user) return

    try {
      await apiClient.patch(`/api/notifications/${id}/read`, {})

      setNotifications(prev =>
        prev.map(n => (n.id === id ? { ...n, is_read: true } : n))
      )
      
      setStats(prev => ({ ...prev, unread: Math.max(0, prev.unread - 1) }))
    } catch (error) {
      console.error('Error marking notification as read:', error)
      toast.error('Failed to mark notification as read')
    }
  }

  // Navigate based on notification type (mirrors dropdown behavior)
  const handleNotificationClick = async (notification: Notification) => {
    if (!notification.is_read) {
      await markAsRead(notification.id)
    }

    const data = notification.data || {}
    const fallbackUrl = data.url as string | undefined

    try {
      switch (notification.type) {
        case 'chat_message': {
          const threadId = data.thread_id || data.chat_thread_id
          const actorId = data.sender_id || data.actor_id || data.user_id
          const actorName = data.sender_name || data.actor_name || data.username || 'User'
          const actorAvatar = data.actor_avatar || data.avatar_url || ''

          if (threadId) {
            openThread(threadId)
          } else if (actorId) {
            await startChatWithMembers(
              [{ id: actorId, name: actorName, avatarUrl: actorAvatar }],
              { participant_ids: [actorId], type: 'direct', openInDock: true }
            )
          }
          break
        }

        // Post interactions
        case 'post_like':
        case 'post_comment':
        case 'post_share':
        case 'post_create':
        case 'post_reaction':
        case 'post_comment_like':
        case 'like': {
          const postId = data.post_id || data.content_id
          if (postId) {
            router.push(`/post/${postId}`)
          } else if (fallbackUrl) {
            router.push(fallbackUrl)
          } else {
            router.push('/feed')
          }
          break
        }

        // Reel interactions
        case 'reel_like':
        case 'reel_comment':
        case 'reel_share':
        case 'reel_create':
        case 'reel_comment_like': {
          const reelId = data.reel_id || data.content_id
          if (reelId) {
            router.push(`/reels/${reelId}`)
          } else if (fallbackUrl) {
            router.push(fallbackUrl)
          } else {
            router.push('/reels')
          }
          break
        }

        case 'follow':
        case 'unfollow': {
          const followerId = data.follower_id || data.actor_id || data.user_id
          if (fallbackUrl) {
            router.push(fallbackUrl)
          } else if (followerId) {
            router.push(`/user/${followerId}`)
          } else {
            router.push('/feed')
          }
          break
        }

        case 'mention': {
          const postId = data.post_id || data.content_id
          const commentId = data.comment_id
          if (postId) {
            router.push(`/post/${postId}${commentId ? `?comment=${commentId}` : ''}`)
          } else if (fallbackUrl) {
            router.push(fallbackUrl)
          } else {
            router.push('/feed')
          }
          break
        }

        case 'friend_request': {
          router.push(FRIEND_REQUEST_NOTIFICATION_HREF)
          break
        }

        case 'friend_request_declined': {
          router.push(fallbackUrl || '/friends')
          break
        }

        case 'friend_request_accepted':
        case 'friend_request_confirmed': {
          const actorId = data.sender_id || data.actor_id || data.user_id
          if (fallbackUrl) {
            router.push(fallbackUrl)
          } else if (actorId) {
            router.push(`/user/${actorId}`)
          }
          break
        }

        case 'group_join_request': {
          const groupId = data.group_id
          router.push(fallbackUrl || (groupId ? `/groups/${groupId}?tab=requests` : '/groups'))
          break
        }

        case 'group_join_approved':
        case 'group_join_rejected':
        case 'group_invite': {
          const groupId = data.group_id
          router.push(fallbackUrl || (groupId ? `/groups/${groupId}` : '/groups'))
          break
        }

        case 'birthday': {
          const actorId = data.actor_id || data.user_id || data.birthday_user_id
          const actorName = data.actor_name || data.username || data.name || data.follower_name || 'Friend'
          const actorAvatar = data.actor_avatar || data.avatar_url || ''

          if (actorId) {
            await startChatWithMembers(
              [{ id: actorId, name: actorName, avatarUrl: actorAvatar }],
              { participant_ids: [actorId], type: 'direct', openInDock: true }
            )
          }
          break
        }

        case 'call':
          case 'missed':
          case 'ringing':
          case 'initiated':
          case 'active':
          case 'ended':
          case 'declined':
          case 'failed': {
          const threadId = data.thread_id || data.chat_thread_id
          const actorId = data.caller_id || data.sender_id || data.actor_id || data.user_id
          const actorName = data.caller_name || data.sender_name || data.actor_name || 'User'
          const actorAvatar = data.actor_avatar || data.avatar_url || ''

          if (threadId) {
            openThread(threadId)
          } else if (actorId) {
            await startChatWithMembers(
              [{ id: actorId, name: actorName, avatarUrl: actorAvatar }],
              { participant_ids: [actorId], type: 'direct', openInDock: true }
            )
          }
          break
        }

        
        case 'new_order': {
          const productId = data.product_id
          if (productId) {
            router.push(`/marketplace/${productId}`)
          } else {
            router.push('/marketplace/selling')
          }
          break
        }

        default: {
          if (fallbackUrl) router.push(fallbackUrl)
          break
        }
      }
    } catch (error) {
      console.error('Error handling notification click:', error)
      if (fallbackUrl) router.push(fallbackUrl)
    }
  }

  const markAllAsRead = async () => {
    if (!user) return

    try {
      const unreadNotifications = notifications.filter(n => !n.is_read)
      if (unreadNotifications.length === 0) {
        toast.success('All notifications are already read')
        return
      }

      await apiClient.patch('/api/notifications/read-all', {})

      setNotifications(prev =>
        prev.map(n => ({ ...n, is_read: true }))
      )
      
      setStats(prev => ({ ...prev, unread: 0 }))
      toast.success('All notifications marked as read')
    } catch (error) {
      console.error('Error marking all notifications as read:', error)
      toast.error('Failed to mark all notifications as read')
    }
  }

  // Filter notifications based on selected filter
  const filteredNotifications = notifications.filter(notification => {
    if (filter === 'all') return true
    if (filter === 'unread') return !notification.is_read
    return notification.type === filter
  })

  // Fetch notifications on mount and when user changes
  useEffect(() => {
    if (user) {
      fetchNotifications(0, false)

      // Subscribe to real-time notifications
      const channel = supabase
        .channel('notifications-page-changes')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            fetchNotifications(0, false)
          }
        )
        .subscribe()

      return () => {
        supabase.removeChannel(channel)
      }
    }
  }, [user?.id, fetchNotifications])

  useEffect(() => {
    const unreadCount = notifications.filter((n) => !n.is_read).length
    setStats((prev) => ({ ...prev, total: notifications.length, unread: unreadCount }))
  }, [notifications])

  if (!user) {
    return (
      <div className="min-h-screen  flex items-center justify-center">
        <div className="text-center">
          <p className="text-content-secondary">Please sign in to view your notifications</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen ">
      <div className="max-w-4xl mx-auto px-2 sm:px-4 py-3 sm:py-8">
        {/* Header card */}
        <div className="bg-surface rounded-xl sm:rounded-lg shadow-sm border border-border p-3 sm:p-6 mb-3 sm:mb-6">
          <div className="flex items-center justify-between gap-3 mb-3 sm:mb-4">
            <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
              <Bell className="w-5 h-5 sm:w-8 sm:h-8 text-primary-600 flex-shrink-0" />
              <div className="min-w-0">
                <h1 className="text-lg sm:text-2xl font-bold text-content">Notifications</h1>
                <p className="text-xs sm:text-sm text-content-secondary">
                  {stats.total} total &bull; {stats.unread} unread
                </p>
              </div>
            </div>
            {stats.unread > 0 && (
              <button
                onClick={markAllAsRead}
                className="flex items-center justify-center space-x-1.5 sm:space-x-2 px-3 sm:px-4 py-2 bg-primary-600 text-white text-xs sm:text-sm rounded-lg hover:bg-orange-600 active:bg-orange-700 transition-colors whitespace-nowrap flex-shrink-0"
              >
                <CheckCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span className="hidden sm:inline">Mark all as read</span>
                <span className="sm:hidden">Read all</span>
              </button>
            )}
          </div>

          {/* Filter pills - horizontally scrollable on mobile */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-3 sm:-mx-6 px-3 sm:px-6 scrollbar-hide">
            {[
              { key: 'all', label: 'All' },
              { key: 'unread', label: `Unread (${stats.unread})` },
              { key: 'post_like', label: 'Likes' },
              { key: 'post_comment', label: 'Comments' },
              { key: 'follow', label: 'Follows' },
            ].map((item) => (
              <button
                key={item.key}
                onClick={() => setFilter(item.key as FilterType)}
                className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-full sm:rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors active:scale-95 ${
                  filter === item.key
                    ? 'bg-orange-100 text-orange-700'
                    : 'bg-surface-secondary text-content hover:bg-surface-hover active:bg-surface-tertiary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Notification list */}
        <div className="space-y-2 sm:space-y-4">
          {loading ? (
            <div className="bg-surface rounded-xl sm:rounded-lg shadow-sm border border-border p-8 sm:p-12 text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#FF6900] mx-auto mb-4"></div>
              <p className="text-sm sm:text-base text-content-secondary">Loading notifications...</p>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="bg-surface rounded-xl sm:rounded-lg shadow-sm border border-border p-8 sm:p-12 text-center">
              <Bell className="w-10 h-10 sm:w-12 sm:h-12 text-content-tertiary mx-auto mb-3" />
              <p className="text-content-secondary font-medium text-base sm:text-lg mb-1 sm:mb-2">No notifications</p>
              <p className="text-xs sm:text-sm text-content-tertiary">
                {filter === 'unread'
                  ? "You\u2019re all caught up! No unread notifications."
                  : filter !== 'all'
                  ? `No ${filter} notifications found.`
                  : "You don\u2019t have any notifications yet."}
              </p>
            </div>
          ) : (
            <SmartInfiniteScroll
              dataLength={filteredNotifications.length}
              next={loadMore}
              hasMore={filter === 'all' && hasMore}
              loadingMore={loadingMore}
              scrollThreshold="800px"
              enabled={filter === 'all' && filteredNotifications.length > 0}
              loader={
                <div className="space-y-2" aria-busy="true" aria-live="polite">
                  {Array.from({ length: 2 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-border bg-surface p-3 sm:rounded-lg sm:p-4"
                    >
                      <div className="flex items-start space-x-3 sm:space-x-4">
                        <div className="h-8 w-8 shrink-0 animate-shimmer rounded-full sm:h-10 sm:w-10" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="h-4 w-1/3 animate-shimmer rounded" />
                          <div className="h-3 w-full animate-shimmer rounded" />
                          <div className="h-3 w-2/3 animate-shimmer rounded" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              }
              endMessage={
                filter === 'all' && notifications.length >= PAGE_SIZE ? (
                  <div className="py-4 text-center text-sm text-content-tertiary">
                    You&apos;ve reached the end of notifications
                  </div>
                ) : null
              }
            >
              {filteredNotifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`bg-surface rounded-xl sm:rounded-lg shadow-sm border ${
                    !notification.is_read ? 'border-orange-200 bg-orange-50' : 'border-border'
                  } p-3 sm:p-4 hover:shadow-md active: transition-all cursor-pointer`}
                  onClick={() => handleNotificationClick(notification)}
                >
                  <div className="flex items-start space-x-3 sm:space-x-4">
                    <div className="flex-shrink-0 mt-0.5">
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full  flex items-center justify-center">
                        <Bell className="w-4 h-4 sm:w-5 sm:h-5 text-primary-600" aria-hidden />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <h3 className="text-sm sm:text-base font-semibold text-content truncate">
                              {stripLeadingEmoji(notification.title)}
                            </h3>
                            {!notification.is_read && (
                              <span className="w-2 h-2 bg-primary-600 rounded-full flex-shrink-0"></span>
                            )}
                          </div>
                          <p className="text-xs sm:text-sm text-content-secondary mb-1 line-clamp-2 leading-relaxed">
                            {notification.message}
                          </p>
                          <p className="text-[11px] sm:text-xs text-content-tertiary">
                            {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                          </p>
                        </div>
                        <div className="flex items-center flex-shrink-0 ml-1">
                          {!notification.is_read && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                markAsRead(notification.id)
                              }}
                              className="rounded-full p-2 text-content-tertiary transition-colors hover:bg-surface-hover hover:text-content active:bg-surface-secondary"
                              title="Mark as read"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

            </SmartInfiniteScroll>
          )}
        </div>
      </div>
    </div>
  )
}

export default NotificationsPage

