'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import {
  UserPlus, UserCheck, MessageCircle, Phone, Video, MoreHorizontal, Edit,
  MapPin, Calendar, Users, Eye, X,
} from '@/shared/icons'
import { useAuth } from '@/contexts/AuthContext'
import { useProductionChat } from '@/contexts/ProductionChatContext'
import { useParentalControls } from '@/features/family/hooks/useParentalControls'
import { followUser, unfollowUser, checkIsFollowing, checkIsMutual } from '@/features/social/services/followService'
import { friendRequestService } from '@/features/social/services/friendRequestService'
import { apiClient } from '@/lib/api-client'
import toast from 'react-hot-toast'
import { formatDistanceToNow } from 'date-fns'
import { UserProfileWithVisibility, MutualFriend, Friend } from '@/shared/types'
import {
  canViewProfile, canComment, canFollow, canSendMessage,
  getVisibleProfileFields, type VisibleProfileFieldsInput,
} from '@/shared/utils/visibilityUtils'
import ShareModal from '@/features/social/components/ShareModal'
import { useMembers } from '@/shared/hooks/useMembers'
import { sendNotification } from '@/shared/services/notificationService'
import { useEmojiReaction } from '@/shared/hooks/useEmojiReaction'
import { getProfileLocationDisplayLine } from '@/shared/types/location'
import PostsTab from './components/PostsTab'
import AboutTab from './components/AboutTab'
import PhotosTab from './components/PhotosTab'
import FriendsTab from './components/FriendsTab'
import FriendsSidebar, { type FriendsSection } from '@/features/social/components/FriendsSidebar'
import { CheckCheckIcon, Fullscreen } from 'lucide-react'

interface PostWithAuthor {
  id: string; content: string
  category: 'politics' | 'culture' | 'general'
  author_id: string; created_at: string
  likes_count: number; comments_count: number; shares_count: number; views_count: number
  media_urls: string[] | null
  background_id?: string | null
  author: { id: string; username: string; full_name: string; avatar_url: string | null; country: string | null }
  isLiked?: boolean
}

type TabId = 'posts' | 'about' | 'photos' | 'friends'
type FriendStatus = 'none' | 'pending_sent' | 'pending_received' | 'friends'
type UserProfileResponse = Omit<UserProfileWithVisibility, 'followers_count'> & {
  followers_count?: number | null
  follower_count?: number | null
  profile_restricted?: boolean
}

/** Profile routes are keyed by the user's profile `id` (UUID). */
const PROFILE_ROUTE_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Route param holds a profile `id` (UUID). It can be over-encoded (`%2520`);
 * decode until stable and normalize a UUID to lowercase for stable lookups.
 */
function normalizeProfileRouteSegment(raw: string): string {
  let s = raw
  for (let i = 0; i < 8; i++) {
    try {
      const next = decodeURIComponent(s)
      if (next === s) break
      s = next
    } catch {
      break
    }
  }
  if (PROFILE_ROUTE_UUID_RE.test(s)) return s.toLowerCase()
  return s
}

const TABS: { id: TabId; label: string }[] = [
  { id: 'posts', label: 'Posts' },
  { id: 'about', label: 'About' },
  { id: 'photos', label: 'Photos' },
  { id: 'friends', label: 'Friends' },
]

const fmt = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

const Spinner = ({ className = 'w-4 h-4' }: { className?: string }) => (
  <div className={`${className} border-2 border-current border-t-transparent rounded-full animate-spin`} />
)

const Avatar = ({ src, name, size = 'md' }: { src?: string | null; name: string; size?: 'sm' | 'md' | 'lg' }) => {
  const sizes = { sm: 'w-7 h-7 text-[10px]', md: 'w-14 h-14 text-lg', lg: 'w-24 h-24 sm:w-32 sm:h-32 lg:w-36 lg:h-36 text-4xl sm:text-5xl' }
  const cls = sizes[size]
  return src ? (
    <img src={src} alt={name} className={`${cls} rounded-full object-cover`} />
  ) : (
    <div className={`${cls} rounded-full bg-gradient-to-br from-gray-200 to-gray-300 flex items-center justify-center`}>
      <span className="font-bold text-content-secondary">{name.charAt(0).toUpperCase()}</span>
    </div>
  )
}

const DetailRow = ({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) => (
  <div className="flex items-center gap-3 text-[15px] text-content">
    <Icon className="w-5 h-5 text-content-tertiary flex-shrink-0" />
    <span>{children}</span>
  </div>
)

const ProfileSkeleton = ({
  onSectionSelect,
}: {
  onSectionSelect: (section: FriendsSection) => void;
}) => (
  <div className="mx-auto flex min-h-screen gap-6 sm:px-0 px-4 pb-20 sm:pb-8">
    <aside className="fixed top-[55px] hidden h-[calc(100dvh-73px)]  shrink-0 self-start overflow-y-auto  bg-background  md:block">
      <FriendsSidebar
        onSectionSelect={onSectionSelect}
      />
    </aside>
    <main className="flex-1 max-w-full py-3 sm:py-6 pr-4 md:ml-64">
      <div >
        <div className="overflow-hidden rounded-2xl bg-surface shadow-card">
          <div className="relative h-32 animate-shimmer sm:h-48 lg:h-56">
            <div className="absolute -bottom-8 left-4 z-10 h-[76px] w-[76px] rounded-2xl border-2 border-white bg-surface-tertiary shadow-card sm:left-5 sm:h-[88px] sm:w-[88px]" />
          </div>
          <div className="flex flex-col gap-4 px-4 pb-4 pt-10 sm:px-5 sm:pt-12 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="h-7 w-40 max-w-full animate-shimmer rounded bg-surface-tertiary sm:h-8 sm:w-56" />
                <div className="h-4 w-24 animate-shimmer rounded bg-surface-tertiary" />
                <div className="h-5 w-24 animate-shimmer rounded-full bg-surface-tertiary" />
                <div className="h-5 w-24 animate-shimmer rounded-full bg-surface-tertiary" />
              </div>
              <div className="h-4 w-full max-w-lg animate-shimmer rounded bg-surface-tertiary" />
              <div className="h-4 w-2/3 max-w-sm animate-shimmer rounded bg-surface-tertiary" />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div className="h-7 w-7 animate-shimmer rounded-full bg-surface-tertiary" />
                <div className="h-4 w-32 animate-shimmer rounded bg-surface-tertiary" />
                <div className="h-4 w-40 animate-shimmer rounded bg-surface-tertiary" />
              </div>
            </div>
            <div className="flex flex-wrap gap-2 md:shrink-0">
              <div className="h-9 w-24 animate-shimmer rounded-md bg-surface-tertiary" />
              <div className="h-9 w-24 animate-shimmer rounded-md bg-surface-tertiary" />
              <div className="h-9 w-24 animate-shimmer rounded-md bg-surface-tertiary" />
            </div>
          </div>
          <div className="flex gap-2 overflow-hidden border-t border-border px-3 sm:px-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="my-3 h-10 w-16 shrink-0 animate-shimmer rounded bg-surface-tertiary sm:w-20" />
            ))}
          </div>
        </div>

        <div className="mt-4 flex w-full flex-col gap-4 lg:flex-row">
          <div className="hidden w-full lg:block lg:w-[300px] lg:shrink-0">
            <div className="space-y-3 rounded-2xl bg-surface p-4 shadow-sm">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-4 animate-shimmer rounded bg-surface-tertiary"
                  style={{ width: `${90 - i * 15}%` }}
                />
              ))}
            </div>
          </div>
          <div className="flex-1 space-y-4">
            <div className="space-y-3 rounded-2xl bg-surface p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 animate-shimmer rounded-full bg-surface-tertiary" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-32 animate-shimmer rounded bg-surface-tertiary" />
                  <div className="h-3 w-20 animate-shimmer rounded bg-surface-tertiary" />
                </div>
              </div>
              <div className="h-20 w-full animate-shimmer rounded bg-surface-tertiary" />
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
)

const UserProfilePage: React.FC = () => {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const rawSegment = params?.username as string | undefined
  const userIdQuery =
    (searchParams.get('user_id')?.trim() || searchParams.get('userId')?.trim()) ?? ''

  /** Profile UUID for `/api/users/:id/...`. Query `user_id` / `userId` wins when it is a valid UUID. */
  const profileIdentifier = useMemo(() => {
    if (userIdQuery && PROFILE_ROUTE_UUID_RE.test(userIdQuery)) return userIdQuery.toLowerCase()
    if (rawSegment) return normalizeProfileRouteSegment(rawSegment)
    return ''
  }, [rawSegment, userIdQuery])

  const identifierApiPath = useMemo(
    () => (profileIdentifier ? encodeURIComponent(profileIdentifier) : ''),
    [profileIdentifier]
  )
  const { user } = useAuth()
  const { startChatWithMembers, startCall } = useProductionChat()
  const parental = useParentalControls()
  const { members } = useMembers(false)

  const [profile, setProfile] = useState<UserProfileWithVisibility | null>(null)
  const [posts, setPosts] = useState<PostWithAuthor[]>([])
  const [sidebarPhotos, setSidebarPhotos] = useState<{ url: string; postId: string }[]>([])
  const [tabPhotos, setTabPhotos] = useState<{ url: string; postId: string }[]>([])
  const [aboutForTab, setAboutForTab] = useState<UserProfileWithVisibility | null>(null)
  const [mutualFriends, setMutualFriends] = useState<MutualFriend[]>([])
  const [mutualFriendsCount, setMutualFriendsCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [postsTabLoading, setPostsTabLoading] = useState(false)
  const [postsLoadingMore, setPostsLoadingMore] = useState(false)
  const [postsHasMore, setPostsHasMore] = useState(true)
  const postsPageRef = useRef(0)
  const postsInFlightRef = useRef(false)
  const postsHasMoreRef = useRef(true)
  const postsLoadingRef = useRef(false)
  const postsLoadingMoreRef = useRef(false)
  const [photosTabLoading, setPhotosTabLoading] = useState(false)
  const [friendsTabLoading, setFriendsTabLoading] = useState(false)
  const [postsTabFetched, setPostsTabFetched] = useState(false)
  const [photosTabFetched, setPhotosTabFetched] = useState(false)
  const [friendsTabFetched, setFriendsTabFetched] = useState(false)
  const [aboutTabFetched, setAboutTabFetched] = useState(false)
  const [isFollowing, setIsFollowing] = useState(false)
  const [isMutual, setIsMutual] = useState(false)
  const [followLoading, setFollowLoading] = useState(false)
  const [showCommentsFor, setShowCommentsFor] = useState<string | null>(null)
  const [shareModalState, setShareModalState] = useState<{ open: boolean; postId: string | null }>({ open: false, postId: null })
  const [activeTab, setActiveTab] = useState<TabId>('posts')
  const [bioExpanded, setBioExpanded] = useState(false)
  const [userFriends, setUserFriends] = useState<Friend[]>([])
  const [friendshipStatus, setFriendshipStatus] = useState<FriendStatus>('none')
  const [friendRequestId, setFriendRequestId] = useState<string | null>(null)
  const [friendLoading, setFriendLoading] = useState(false)
  const [bannerViewerOpen, setBannerViewerOpen] = useState(false)

  const profileLivesInLine = useMemo(() => {
    if (!profile) return ''
    return getProfileLocationDisplayLine(profile)
  }, [profile])

  useEffect(() => {
    const handleOutsidePointerDown = (event: PointerEvent) => {
      document
        .querySelectorAll<HTMLDetailsElement>('details[data-contact-dropdown][open]')
        .forEach((dropdown) => {
          if (!dropdown.contains(event.target as Node)) dropdown.removeAttribute('open')
        })
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown)
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown)
  }, [])

  useEffect(() => { if (profileIdentifier) fetchUserProfile() }, [profileIdentifier])
  useEffect(() => { if (profile && user && user.id !== profile.id) checkFollowStatus() }, [profile?.id, user?.id])

  useEffect(() => {
    if (!bannerViewerOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBannerViewerOpen(false)
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [bannerViewerOpen])

  const loadFriendshipStatus = useCallback(async (ownerId: string) => {
    if (!user?.id || user.id === ownerId) {
      setFriendshipStatus('none')
      setFriendRequestId(null)
      return
    }
    try {
      const statusRes = await apiClient.get<{ status: string; request_id: string | null }>(
        `/api/friends/status/${ownerId}`
      )
      const status = (statusRes.status as FriendStatus) || 'none'
      setFriendshipStatus(status)
      setFriendRequestId(statusRes.request_id ?? null)
    } catch (error) {
      console.error('Error loading friendship status:', error)
    }
  }, [user?.id])

  useEffect(() => {
    if (profile?.id && user?.id && user.id !== profile.id) {
      void loadFriendshipStatus(profile.id)
    }
  }, [profile?.id, user?.id, loadFriendshipStatus])

  useEffect(() => {
    if (!profileIdentifier || !profile) return
    setPosts([])
    setSidebarPhotos([])
    setTabPhotos([])
    setAboutForTab(null)
    setUserFriends([])
    setMutualFriends([])
    setMutualFriendsCount(0)
    setFriendshipStatus('none')
    setFriendRequestId(null)
    setPostsTabFetched(false)
    setPostsHasMore(true)
    setPostsLoadingMore(false)
    postsPageRef.current = 0
    postsHasMoreRef.current = true
    postsInFlightRef.current = false
    postsLoadingRef.current = false
    postsLoadingMoreRef.current = false
    setPhotosTabFetched(false)
    setFriendsTabFetched(false)
    setAboutTabFetched(false)
    setBioExpanded(false)
  }, [profileIdentifier, profile?.id])

  useEffect(() => {
    if (!profileIdentifier || !profile) return
    const viewerId = user?.id ?? null
    const ownerId = profile.id
    const isOwn = viewerId === ownerId
    const pv = profile.profile_visibility || 'public'
    if (!isOwn && !canViewProfile(viewerId, ownerId, pv, isMutual)) return

    let cancelled = false
      ; (async () => {
        try {
          const res = await apiClient.get<{ data: { url: string; postId: string }[] }>(
            `/api/users/${identifierApiPath}/photos`,
            { limit: 9, postLimit: 80 }
          )
          if (!cancelled) setSidebarPhotos(res.data || [])
        } catch {
          if (!cancelled) setSidebarPhotos([])
        }
      })()
    return () => { cancelled = true }
  }, [profileIdentifier, profile?.id, user?.id, isMutual, identifierApiPath])

  useEffect(() => {
    if (!profileIdentifier || !profile) return
    const viewerId = user?.id ?? null
    const ownerId = profile.id
    const isOwn = viewerId === ownerId
    const pv = profile.profile_visibility || 'public'
    if (!isOwn && !canViewProfile(viewerId, ownerId, pv, isMutual)) return

    if (activeTab === 'posts') {
      if (postsTabFetched) return
      let cancelled = false
        ; (async () => {
          setPostsTabLoading(true)
          postsLoadingRef.current = true
          postsInFlightRef.current = true
          try {
            const postsRes = await apiClient.get<{ data: PostWithAuthor[]; hasMore?: boolean }>(
              `/api/users/${identifierApiPath}/posts`,
              { page: 0, limit: 20 }
            )
            if (cancelled) return
            const rows = postsRes.data || []
            const withAuthor = rows.map((p) => ({
              ...p,
              author: p.author || {
                id: ownerId,
                username: profile.username,
                full_name: profile.full_name,
                avatar_url: profile.avatar_url,
                country: profile.country,
              },
            }))
            setPosts(withAuthor)
            const nextHasMore = Boolean(postsRes.hasMore)
            setPostsHasMore(nextHasMore)
            postsHasMoreRef.current = nextHasMore
            postsPageRef.current = 0
            setPostsTabFetched(true)
          } catch (e) {
            console.error(e)
            if (!cancelled) {
              setPosts([])
              setPostsHasMore(false)
              postsHasMoreRef.current = false
              setPostsTabFetched(true)
            }
          } finally {
            if (!cancelled) {
              setPostsTabLoading(false)
              postsLoadingRef.current = false
              postsInFlightRef.current = false
            }
          }
        })()
      return () => { cancelled = true }
    }

    if (activeTab === 'photos') {
      if (photosTabFetched) return
      let cancelled = false
        ; (async () => {
          setPhotosTabLoading(true)
          try {
            const res = await apiClient.get<{ data: { url: string; postId: string }[] }>(
              `/api/users/${identifierApiPath}/photos`,
              { limit: 500, postLimit: 200 }
            )
            if (!cancelled) {
              setTabPhotos(res.data || [])
              setPhotosTabFetched(true)
            }
          } catch (e) {
            console.error(e)
            if (!cancelled) {
              setTabPhotos([])
              setPhotosTabFetched(true)
            }
          } finally {
            if (!cancelled) setPhotosTabLoading(false)
          }
        })()
      return () => { cancelled = true }
    }

    if (activeTab === 'friends') {
      if (friendsTabFetched) return
      let cancelled = false
        ; (async () => {
          setFriendsTabLoading(true)
          try {
            const friendsRes = await apiClient.get<{ data: Friend[] }>(
              `/api/users/${identifierApiPath}/friends`
            )
            if (!cancelled) {
              setUserFriends(friendsRes.data || [])
              setFriendsTabFetched(true)
            }
          } catch (e) {
            console.error(e)
            if (!cancelled) {
              setUserFriends([])
              setFriendsTabFetched(true)
            }
          } finally {
            if (!cancelled) setFriendsTabLoading(false)
          }
        })()
      return () => { cancelled = true }
    }

    if (activeTab === 'about') {
      if (aboutTabFetched) return
      let cancelled = false
        ; (async () => {
          try {
            const res = await apiClient.get<{ data: UserProfileWithVisibility }>(
              `/api/users/${identifierApiPath}/about`
            )
            if (!cancelled) {
              setAboutForTab(res.data)
              setAboutTabFetched(true)
            }
          } catch (e) {
            console.error(e)
            if (!cancelled) setAboutTabFetched(true)
          }
        })()
      return () => { cancelled = true }
    }
  }, [activeTab, profileIdentifier, identifierApiPath, profile, user?.id, isMutual, postsTabFetched, photosTabFetched, friendsTabFetched, aboutTabFetched])

  const fetchUserProfile = async () => {
    try {
      setLoading(true)
      const profileRes = await apiClient.get<{ data: UserProfileResponse }>(`/api/users/${identifierApiPath}`)
      const profileData = profileRes.data
      if (!profileData) throw new Error('Not found')
      setProfile({
        ...profileData,
        followers_count: profileData.followers_count ?? profileData.follower_count ?? 0,
      })

      if (profileData.profile_restricted) {
        setLoading(false)
        return
      }

      const viewerId = user?.id ?? null
      const ownerId = profileData.id
      const isOwn = viewerId === ownerId
      const mutual = !isOwn && viewerId ? await checkIsMutual(viewerId, ownerId) : false
      setIsMutual(mutual)

      const pv = profileData.profile_visibility || 'public'
      if (!isOwn && !canViewProfile(viewerId, ownerId, pv, mutual)) {
        setLoading(false)
        return
      }

      if (user && !isOwn) {
        await checkFollowStatus()
        await loadFriendshipStatus(ownerId)
      }
    } catch (error: any) {
      console.error('Error fetching profile:', error)
      toast.error('User not found'); router.push('/feed')
    } finally { setLoading(false) }
  }

  useEffect(() => {
    if (!profile || !user || user.id === profile.id) {
      setMutualFriends([])
      setMutualFriendsCount(0)
      return
    }

    const profileVisibility = profile.profile_visibility || 'public'
    if (!canViewProfile(user.id, profile.id, profileVisibility, isMutual)) return

    let cancelled = false
    ;(async () => {
      try {
        const res = await apiClient.get<{ count: number; data: MutualFriend[] }>(
          `/api/friends/mutual/${profile.id}`,
          { limit: 50 }
        )
        if (!cancelled) {
          setMutualFriendsCount(res.count || 0)
          setMutualFriends(res.data || [])
        }
      } catch (error) {
        console.error('Mutual friends error:', error)
        if (!cancelled) {
          setMutualFriends([])
          setMutualFriendsCount(0)
        }
      }
    })()

    return () => { cancelled = true }
  }, [profile?.id, profile?.profile_visibility, user?.id, isMutual])

  const checkFollowStatus = async () => {
    if (!user || !profile) return
    try { setIsFollowing(await checkIsFollowing(user.id, profile.id)) } catch (e) { console.error(e) }
  }

  const handleFollow = async () => {
    if (!user || !profile) return
    setFollowLoading(true)
    try {
      if (isFollowing) {
        if (await unfollowUser(user.id, profile.id)) {
          setIsFollowing(false)
          setProfile((p) => p ? { ...p, followers_count: p.followers_count - 1 } : null)
          toast.success(`Untapped from ${profile.full_name}`)
        } else toast.error('Failed to untap')
      } else {
        if (await followUser(user.id, profile.id)) {
          setIsFollowing(true)
          setProfile((p) => p ? { ...p, followers_count: p.followers_count + 1 } : null)
          toast.success(`Tapped in to ${profile.full_name}`)
        } else {
          if (await checkIsFollowing(user.id, profile.id)) { setIsFollowing(true); toast.success('Already tapped in!') }
          else toast.error('Failed to tap in')
        }
      }
    } catch (e: any) { toast.error(e.message || 'Something went wrong') }
    finally { setFollowLoading(false) }
  }

  const handleFriendRequest = async () => {
    if (!profile || !user) return
    setFriendLoading(true)
    try {
      if (friendshipStatus === 'none') {
        const r = await friendRequestService.sendFriendRequest(profile.id)
        if (r.success) {
          setFriendshipStatus('pending_sent')
          const statusRes = await apiClient.get<{ status: string; request_id: string | null }>(`/api/friends/status/${profile.id}`)
          if (statusRes.request_id) setFriendRequestId(statusRes.request_id)
          toast.success(`Friend request sent to ${profile.full_name}`)
        } else if (r.error === 'Already friends') { setFriendshipStatus('friends'); toast.success('You are already friends!') }
        else if (r.error === 'Friend request already sent') { setFriendshipStatus('pending_sent'); toast.success('Friend request already sent') }
        else toast.error(r.error || 'Failed to send friend request')
      } else if (friendshipStatus === 'pending_sent' && friendRequestId) {
        const r = await friendRequestService.cancelFriendRequest(friendRequestId)
        if (r.success) { setFriendshipStatus('none'); setFriendRequestId(null); toast.success('Friend request cancelled') }
        else toast.error(r.error || 'Failed to cancel request')
      } else if (friendshipStatus === 'pending_received' && friendRequestId) {
        const r = await friendRequestService.acceptFriendRequest(friendRequestId)
        if (r.success) { setFriendshipStatus('friends'); setFriendRequestId(null); toast.success(`You and ${profile.full_name} are now friends!`) }
        else toast.error(r.error || 'Failed to accept request')
      } else if (friendshipStatus === 'friends') {
        const r = await friendRequestService.removeFriend(profile.id)
        if (r.success) { setFriendshipStatus('none'); toast.success(`Removed ${profile.full_name} from friends`) }
        else toast.error(r.error || 'Failed to remove friend')
      }
    } catch { toast.error('Something went wrong') }
    finally { setFriendLoading(false) }
  }

  const handleStartChat = async () => {
    if (!profile || !user) return
    if (
      parental.controlsActive &&
      !parental.canSendText &&
      !parental.canSendImage &&
      !parental.canSendVideo &&
      !parental.canSendAudio &&
      !parental.canSendDocuments &&
      !parental.canSendEmergency
    ) {
      toast.error('Messaging is restricted by your parent.')
      return
    }
    try {
      const tid = await startChatWithMembers(
        [{ id: profile.id, name: profile.full_name, avatarUrl: profile.avatar_url || undefined }],
        { participant_ids: [profile.id], openInDock: false }
      )
      if (tid) {
        router.push(`/chat/${encodeURIComponent(tid)}`)
        toast.success(`Chat opened with ${profile.full_name}`)
      }
    } catch {
      toast.error('Failed to start chat')
    }
  }

  const handleCall = async (isVideoCall = false) => {
    if (!profile || !user) return
    const allowed = isVideoCall ? parental.canVideoCall : parental.canAudioCall
    if (!allowed) {
      toast.error(
        isVideoCall
          ? 'Video calls are restricted by your parent.'
          : 'Audio calls are restricted by your parent.'
      )
      return
    }
    try {
      const tid = await startChatWithMembers([{ id: profile.id, name: profile.full_name, avatarUrl: profile.avatar_url || undefined }], { participant_ids: [profile.id], openInDock: true })
      if (tid) { await startCall(tid, isVideoCall ? 'video' : 'audio', profile.id, profile.full_name, profile.avatar_url || undefined); toast.success(`${isVideoCall ? 'Video' : 'Audio'} call started`) }
      else toast.error('Failed to create chat thread')
    } catch {
      /* startCall shows toast */
    }
  }

  const updatePost = useCallback((id: string, fn: (p: PostWithAuthor) => PostWithAuthor) => {
    setPosts((prev) => prev.map((p) => (p.id === id ? fn(p) : p)))
  }, [])

  const handleUserLikesCountChange = useCallback((postId: string, delta: number) => {
    updatePost(postId, (p) => ({ ...p, likes_count: Math.max(0, (p.likes_count || 0) + delta) }))
  }, [updatePost])
  const handleEmojiReaction = useEmojiReaction({ onLikesCountChange: handleUserLikesCountChange })

  const loadMorePosts = useCallback(async () => {
    if (!profile || !identifierApiPath) return
    if (postsInFlightRef.current || postsLoadingRef.current || postsLoadingMoreRef.current) return
    if (!postsHasMoreRef.current) return

    const nextPage = postsPageRef.current + 1
    postsInFlightRef.current = true
    postsLoadingMoreRef.current = true
    setPostsLoadingMore(true)

    try {
      const postsRes = await apiClient.get<{ data: PostWithAuthor[]; hasMore?: boolean }>(
        `/api/users/${identifierApiPath}/posts`,
        { page: nextPage, limit: 20 }
      )
      const rows = postsRes.data || []
      const withAuthor = rows.map((p) => ({
        ...p,
        author: p.author || {
          id: profile.id,
          username: profile.username,
          full_name: profile.full_name,
          avatar_url: profile.avatar_url,
          country: profile.country,
        },
      }))
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id))
        const unique = withAuthor.filter((p) => !seen.has(p.id))
        return unique.length ? [...prev, ...unique] : prev
      })
      const nextHasMore = Boolean(postsRes.hasMore)
      setPostsHasMore(nextHasMore)
      postsHasMoreRef.current = nextHasMore
      postsPageRef.current = nextPage
    } catch (e) {
      console.error(e)
    } finally {
      setPostsLoadingMore(false)
      postsLoadingMoreRef.current = false
      postsInFlightRef.current = false
    }
  }, [profile, identifierApiPath])

  const handleLike = useCallback(async (postId: string) => {
    if (!user) { toast.error('Please sign in to like posts'); return }
    const post = posts.find((p) => p.id === postId)
    if (!post) return
    const wasLiked = post.isLiked
    updatePost(postId, (p) => ({ ...p, isLiked: !wasLiked, likes_count: wasLiked ? Math.max(0, p.likes_count - 1) : p.likes_count + 1 }))
    try {
      const res = await apiClient.post<{ action: 'added' | 'updated' | 'removed'; reaction_type: string }>(
        `/api/posts/${postId}/reaction`,
        { reaction_type: 'like' }
      )
      updatePost(postId, (p) => ({
        ...p,
        isLiked: res.action === 'removed' ? false : true,
        likes_count:
          res.action === 'added'
            ? p.likes_count + 1
            : res.action === 'removed'
              ? Math.max(0, p.likes_count - 1)
              : p.likes_count,
      }))
    } catch {
      updatePost(postId, (p) => ({ ...p, isLiked: wasLiked, likes_count: wasLiked ? p.likes_count + 1 : Math.max(0, p.likes_count - 1) }))
      toast.error('Failed to update like')
    }
  }, [user, posts, updatePost])

  const handleComment = useCallback((id: string) => setShowCommentsFor((p) => (p === id ? null : id)), [])
  const handleShare = useCallback((id: string) => setShareModalState({ open: true, postId: id }), [])

  const handleDelete = useCallback(async (postId: string) => {
    if (!user || !profile || profile.id !== user.id) return
    try {
      await apiClient.delete(`/api/posts/${postId}`)
      setPosts((p) => p.filter((x) => x.id !== postId))
      setSidebarPhotos((prev) => prev.filter((x) => x.postId !== postId))
      setTabPhotos((prev) => prev.filter((x) => x.postId !== postId))
      toast.success('Post deleted')
    }
    catch { toast.error('Failed to delete post') }
  }, [user, profile])

  const handleEdit = useCallback(async (postId: string, updates: { content: string; category: 'politics' | 'culture' | 'general'; media_urls?: string[]; media_type?: string; tags?: string[]; background_id?: string | null }) => {
    // PostCard already saves to DB; just update local state
    updatePost(postId, (p: any) => ({ ...p, ...updates }))
  }, [updatePost])

  const navigateToFriendsSection = useCallback((section: FriendsSection) => {
    router.push(section === 'home' ? '/friends' : `/friends?tab=${section}`)
  }, [router])

  const handleSendToMembers = useCallback(async (memberIds: string[], message: string) => {
    if (!memberIds.length) { toast.success('No members selected'); return }
    const name = user?.user_metadata?.full_name || user?.email || 'Someone'
    const pid = shareModalState.postId
    const results = await Promise.allSettled(
      memberIds.map((mid) => sendNotification({ user_id: mid, title: 'Post Shared With You', body: message ? `${name} shared a post with you: "${message}"` : `${name} shared a post with you`, notification_type: 'post_share', data: { type: 'post_share', post_id: pid || '', sender_id: user?.id || '', sender_name: name, message, url: `/post/${pid}` } }))
    )
    const ok = results.filter((r) => r.status === 'fulfilled' && (r as PromiseFulfilledResult<any>).value.success).length
    ok > 0 ? toast.success(`Shared with ${ok} member${ok === 1 ? '' : 's'}`) : toast.error('Failed to send notifications')
  }, [user, shareModalState.postId])


  if (loading) {
    return (
      <ProfileSkeleton
        onSectionSelect={navigateToFriendsSection}
      />
    )
  }

  if (!profile) return (
    <div className="min-h-screen  flex items-center justify-center p-4">
      <div className="bg-surface rounded-2xl shadow-card p-8 max-w-md text-center">
        <div className="w-20 h-20 rounded-full bg-surface-secondary flex items-center justify-center mx-auto mb-5">
          <Users className="w-10 h-10 text-content-tertiary" />
        </div>
        <h1 className="text-2xl font-semibold text-content mb-2">User not found</h1>
        <p className="text-content-secondary mb-6">The user you&apos;re looking for doesn&apos;t exist or may have been removed.</p>
        <button onClick={() => router.push('/feed')} className="h-10 px-6 bg-[#F97316] text-white text-sm font-semibold rounded-lg hover:bg-[#ea580c] transition">Back to Feed</button>
      </div>
    </div>
  )

  const isOwnProfile = user && user.id === profile.id
  const viewerId = user?.id ?? null
  const perms = profile.permissions
  const canView =
    Boolean(isOwnProfile) ||
    (perms ? Boolean(perms.can_view) : !profile.profile_restricted && canViewProfile(viewerId, profile.id, profile.profile_visibility || 'public', isMutual))
  const showFollowBtn = perms ? Boolean(perms.can_follow) : canFollow(viewerId, profile.id, profile.allow_follows || 'everyone', isMutual)
  const showMessageBtn =
    (perms ? Boolean(perms.can_message) : canSendMessage(viewerId, profile.id, profile.allow_direct_messages || 'everyone', isMutual)) &&
    (!parental.controlsActive ||
      parental.canSendText ||
      parental.canSendImage ||
      parental.canSendVideo ||
      parental.canSendAudio ||
      parental.canSendDocuments ||
      parental.canSendEmergency)
  const showCallBtn =
    (perms ? Boolean(perms.can_call) : Boolean(isMutual)) &&
    (parental.canAudioCall || parental.canVideoCall)
  const showFriendRequestBtn = friendshipStatus !== 'none' || (perms ? Boolean(perms.can_friend_request) : true)
  const visibleFields = getVisibleProfileFields(profile as VisibleProfileFieldsInput, Boolean(isOwnProfile), Boolean(isMutual), Boolean(perms?.can_view === false))
  const canCommentOnPost = (authorId: string) => isOwnProfile || canComment(viewerId, authorId, profile.allow_comments ?? 'everyone', isMutual)

  if (!canView) return (
    <div className="min-h-screen  flex items-center justify-center p-4">
      <div className="bg-surface rounded-2xl shadow-card  p-8 max-w-md text-center">
        <div className="w-20 h-20 rounded-full bg-surface-tertiary flex items-center justify-center mx-auto mb-6">
          <span className="text-4xl font-bold text-content-tertiary">{profile.full_name?.charAt(0)?.toUpperCase() ?? '?'}</span>
        </div>
        <h1 className="text-xl font-semibold text-content mb-2">This content isn&apos;t available</h1>
        <p className="text-content-secondary mb-6">This person only shares content with a small group of people, or the link may be broken.</p>
        <button onClick={() => router.push('/feed')} className="px-5 py-2.5 bg-[#F97316] text-white rounded-full font-semibold hover:bg-[#ea580c] transition">Go to Feed</button>
      </div>
    </div>
  )

  const friendBtnConfig: Record<FriendStatus, { label: string; icon: React.ElementType; cls: string }> = {
    friends: { label: 'Friends', icon: UserCheck, cls: 'bg-green-100 text-green-500 hover:bg-green-200' },
    pending_sent: { label: 'Request Sent', icon: UserCheck, cls: 'bg-surface-secondary text-content-secondary hover:bg-surface-hover' },
    pending_received: { label: 'Accept Request', icon: UserPlus, cls: 'bg-[#F97316] text-white hover:bg-[#ea580c]' },
    none: { label: 'Link Up', icon: UserPlus, cls: 'bg-surface-secondary text-content hover:bg-surface-hover' },
  }
  const fb = friendBtnConfig[friendshipStatus]

  const btnBase = 'inline-flex items-center justify-center gap-2 h-9 px-4 rounded-md text-sm font-semibold transition-colors'
  const btnGray = `${btnBase} bg-surface-secondary text-content hover:bg-surface-hover`

  return (
    <div className="mx-auto flex min-h-screen gap-6 px-4 pb-20 sm:pb-8">
      {/* Left Sidebar */}
      <aside className="fixed top-[55px]  hidden h-[calc(100dvh-73px)]  shrink-0 self-start overflow-y-auto  bg-background  py-4 md:block">
        <FriendsSidebar
          onSectionSelect={navigateToFriendsSection}
        />
      </aside>

      <main className="flex-1 max-w-full py-3 sm:py-6 pr-4 md:ml-64">
        <div>
          <div className="overflow-hidden rounded-2xl bg-surface shadow-card">
            <div className="relative h-34 bg-gradient-to-br from-orange-200 via-amber-100 to-sky-100 sm:h-48 lg:h-56">
              <div className="absolute inset-0 overflow-hidden">
                <img
                  src={profile.banner_image || "/assets/images/no-cover.svg"}
                  alt=""
                  onError={(event) => {
                    if (event.currentTarget.src.endsWith("/assets/images/no-cover.svg")) return;
                    event.currentTarget.src = "/assets/images/no-cover.svg";
                  }}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/10 to-transparent" />
              </div>
              <button
                type="button"
                onClick={() => setBannerViewerOpen(true)}
                aria-label="View cover photo"
                title="View cover photo"
                className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-gray-400 shadow-sm backdrop-blur-sm transition hover:bg-black/65 focus:outline-none focus:ring-2 focus:ring-gray-400"
              >
                <Fullscreen className="h-5 w-5" aria-hidden="true" />
              </button>
              <div className="absolute -bottom-8 left-4 z-10 h-[76px] w-[76px] overflow-hidden rounded-2xl border-2 border-white bg-surface shadow-card sm:left-5 sm:h-[88px] sm:w-[88px]">
                {profile.avatar_url ? (
                  <img src={profile.avatar_url} alt={profile.full_name}
                   className="h-full w-full object-cover" 
                   onError={(event) => {
                    event.currentTarget.src = "/assets/images/profile-dp.svg";
                  }}
                   />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-primary-100 text-xl font-semibold text-primary-600">
                    {profile.full_name?.charAt(0).toUpperCase() }
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 md:shrink-0 md:justify-end p-2 sm:p-4 float-end">
              {isOwnProfile ? (
                <button
                  onClick={() => router.push('/profile')}
                  aria-label="Edit profile"
                  title="Edit profile"
                  className={`${btnGray} w-9 px-0 sm:w-auto sm:px-4`}
                >
                  <Edit className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">Edit Profile</span>
                </button>
              ) : (
                <>
                {showFollowBtn && (
                    <button
                      onClick={handleFollow}
                      disabled={followLoading}
                      aria-label={isFollowing ? 'Tapped in' : 'Tap in'}
                      title={isFollowing ? 'UnTap in' : 'Tap in'}
                      className={`${btnBase} w-9 px-0 sm:w-auto sm:px-4 disabled:opacity-50 ${isFollowing ? 'bg-surface-secondary text-content hover:bg-surface-hover' : 'bg-[#F97316] text-white hover:bg-[#ea580c]'}`}
                    >
                      {followLoading ? <Spinner /> : isFollowing ? <UserCheck className="h-4 w-4 shrink-0" /> : <UserPlus className="h-4 w-4 shrink-0" />}
                      <span className="hidden sm:inline">{isFollowing ? 'UnTap In' : 'Tap In'}</span>
                    </button>
                  )}
                  {showFriendRequestBtn && (
                    <button
                      onClick={handleFriendRequest}
                      disabled={friendLoading}
                      aria-label={fb.label}
                      title={fb.label}
                      className={`${btnBase} w-9 px-0 sm:w-auto sm:px-4 disabled:opacity-50 ${fb.cls}`}
                    >
                      {friendLoading ? <Spinner /> : <fb.icon className="h-4 w-4 shrink-0" />}
                      <span className="hidden sm:inline">{fb.label}</span>
                    </button>
                  )}
                  {(showMessageBtn || showCallBtn) && (
                    <details data-contact-dropdown className="group relative">
                      <summary
                        aria-label="Contact options"
                        className={`${btnGray} w-9 cursor-pointer list-none px-0 sm:w-auto sm:px-4 [&::-webkit-details-marker]:hidden`}
                      >
                        <MoreHorizontal className="h-4 w-4 shrink-0" />
                      </summary>
                      <div
                        aria-label="Contact options"
                        className="absolute right-0 z-30 mt-2 w-40 rounded-lg border border-border bg-surface-elevated p-1.5 shadow-dropdown"
                      >
                        {showMessageBtn && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.currentTarget.closest('details')?.removeAttribute('open')
                              void handleStartChat()
                            }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-content transition-colors hover:bg-surface-hover"
                          >
                            <MessageCircle className="h-4 w-4 shrink-0" />
                            Message
                          </button>
                        )}
                        {showCallBtn && parental.canAudioCall && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.currentTarget.closest('details')?.removeAttribute('open')
                              void handleCall(false)
                            }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-content transition-colors hover:bg-surface-hover"
                          >
                            <Phone className="h-4 w-4 shrink-0" />
                            Audio call
                          </button>
                        )}
                        {showCallBtn && parental.canVideoCall && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.currentTarget.closest('details')?.removeAttribute('open')
                              void handleCall(true)
                            }}
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-content transition-colors hover:bg-surface-hover"
                          >
                            <Video className="h-4 w-4 shrink-0" />
                            Video call
                          </button>
                        )}
                      </div>
                    </details>
                  )}
                  
                </>
              )}
            </div>

            <div className=" px-4 pb-4 pt-10 sm:px-5 sm:pt-12 ">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h1 className="max-w-full break-words text-[22px] font-semibold leading-tight text-content sm:text-[28px] lg:text-[32px]">{profile.full_name}</h1>
                  {profile.is_verified && (
                    <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-orange-500 text-[9px] font-bold text-white" aria-label="Verified">
                      <CheckCheckIcon />
                    </span>
                  )}
                  <span className="break-all text-sm text-content-secondary sm:text-base">@{profile.username}</span>
                  <div className="flex gap-2 items-center  w-full">
                    <div className="inline-block rounded-xl border border-orange-500 bg-primary-50 px-2 py-1 text-xs text-orange-500 shrink-0">
                      <span className="font-medium">{fmt(profile.following_count)}</span> Tapping In
                    </div>
                    <div className="inline-block rounded-xl border border-green-500 bg-green-50 px-2 py-1 text-xs text-green-500 shrink-0">
                      <span className="font-medium">{fmt(profile.followers_count)}</span> Tapped In
                    </div>
                  </div>
                </div>

                {profile.bio && (
                  <div className="mt-1 max-w-2xl">
                    <p className="break-words text-sm text-content-secondary">
                      {bioExpanded || profile.bio.length <= 120
                        ? profile.bio
                        : `${profile.bio.slice(0, 220).trimEnd()}...`}{' '}
                    {profile.bio.length > 120 && (
                      <button
                        type="button"
                        onClick={() => setBioExpanded((expanded) => !expanded)}
                        className="whitespace-nowrap text-sm font-medium text-primary-600 underline-offset-2 transition-colors hover:text-primary-700 hover:underline focus:outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-primary-500"
                      >
                        {bioExpanded ? 'Read less' : 'Read more'}
                      </button>
                    )}
                    </p>
                  </div>
                )}



                {user && user.id !== profile.id && visibleFields.followersList && mutualFriendsCount > 0 && (
                  <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
                    <div className="flex shrink-0 -space-x-1.5">
                      {mutualFriends.slice(0, 3).map((f) => (
                        <div key={f.user_id} className="h-6 w-6 overflow-hidden rounded-full border-2 border-white sm:h-7 sm:w-7">
                          <img
                            src={f.avatar_url || "/assets/images/profile-dp.svg"}
                            alt={f.full_name}
                            onError={(event) => {
                              if (event.currentTarget.src.endsWith("/assets/images/profile-dp.svg")) return;
                              event.currentTarget.src = "/assets/images/profile-dp.svg";
                            }}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ))}
                    </div>
                    <span className="min-w-0 break-words text-sm font-medium text-content">
                      {mutualFriendsCount} mutual {mutualFriendsCount === 1 ? 'friend' : 'friends'}
                    </span>
                  </div>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-content-secondary">
                  {visibleFields.country && profile.country && <span>{profile.country}</span>}
                  {visibleFields.location && profileLivesInLine && (
                    <span>Lives in {profileLivesInLine}</span>
                  )}
                  {(visibleFields.country && profile.country || visibleFields.location && profileLivesInLine) && (
                    <span aria-hidden="true">·</span>
                  )}
                  <span suppressHydrationWarning>
                    Joined {formatDistanceToNow(new Date(profile.created_at), { addSuffix: true })}
                  </span>
                </div>
              </div>
            </div>
            <hr className="border-border" />

            <div className="flex items-center px-1 sm:px-4">
              <div className="flex flex-1 items-center overflow-x-auto scrollbar-hide">
                {TABS.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`shrink-0 whitespace-nowrap border-b-[3px] px-3 py-3 text-[13px] font-semibold transition-colors sm:px-4 sm:text-[15px] ${activeTab === tab.id ? 'text-content border-content' : 'text-content-secondary border-transparent hover:text-content rounded-t-md'
                      }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-3 sm:mt-4 w-full flex flex-col lg:flex-row gap-0 sm:gap-4">

            <div className={`w-full lg:w-[300px] flex-shrink-0 space-y-2 sm:space-y-4 lg:sticky lg:top-20 lg:self-start ${activeTab === 'posts' ? 'hidden lg:block' : activeTab === 'about' || activeTab === 'photos' || activeTab === 'friends' ? 'hidden lg:block' : ''}`}>
              <div className="bg-surface sm:rounded-2xl shadow-card p-4">
                <h2 className="text-base sm:text-lg font-semibold text-content mb-3">Personal details</h2>
                {profile.bio && (
                  <div className="mt-1 max-w-2xl">
                    <p className="break-words text-sm text-content-secondary">
                      {bioExpanded || profile.bio.length <= 120
                        ? profile.bio
                        : `${profile.bio.slice(0, 120).trimEnd()}...`}{' '}
                    {profile.bio.length > 120 && (
                      <button
                        type="button"
                        onClick={() => setBioExpanded((expanded) => !expanded)}
                        className="whitespace-nowrap text-sm font-medium text-primary-600 underline-offset-2 transition-colors hover:text-primary-700 hover:underline focus:outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-primary-500"
                      >
                        {bioExpanded ? 'Read less' : 'Read more'}
                      </button>
                    )}
                    </p>
                  </div>
                )}

                <div className="space-y-2.5 pt-2">
                  {visibleFields.country && profile.country && <DetailRow icon={MapPin}>From <span className="font-semibold">{profile.country}</span></DetailRow>}
                  {visibleFields.location && profileLivesInLine ? (
                    <DetailRow icon={MapPin}>
                      Lives in <span className="font-semibold">{profileLivesInLine}</span>
                    </DetailRow>
                  ) : null}
                  <DetailRow icon={Calendar}><span suppressHydrationWarning>Joined {formatDistanceToNow(new Date(profile.created_at), { addSuffix: true })}</span></DetailRow>
                  <DetailRow icon={Users}><span className="font-semibold">{profile.posts_count}</span> posts</DetailRow>
                </div>
                <button onClick={() => setActiveTab('about')} className="w-full mt-3 py-2 text-sm font-semibold text-content bg-surface-secondary hover:bg-surface-hover rounded-md transition">See more details</button>
              </div>

              {user && user.id !== profile.id && visibleFields.followersList && mutualFriendsCount > 0 && (
                <div className="bg-surface sm:rounded-2xl shadow-card p-4">
                  <h2 className="text-base sm:text-lg font-semibold text-content">Friends</h2>
                  <div className="grid grid-cols-3 gap-2 pt-2">
                    {mutualFriends.slice(0, 6).map((f) => (
                      <button key={f.user_id} onClick={() => router.push(`/user/${f.user_id}`)} className="text-left group focus:outline-none">
                        <div className="aspect-square rounded-lg overflow-hidden bg-surface-secondary">
                          <img
                            src={f.avatar_url || "/assets/images/profile-dp.svg"}
                            alt={f.full_name}
                            onError={(event) => {
                              if (event.currentTarget.src.endsWith("/assets/images/profile-dp.svg")) return;
                              event.currentTarget.src = "/assets/images/profile-dp.svg";
                            }}
                            className="h-full w-full object-cover transition group-hover:brightness-95"
                          />
                        </div>
                        <p className="text-[12px] sm:text-[13px] font-medium text-content truncate mt-1 group-hover:underline">{f.full_name}</p>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('friends')}
                    className="mt-3 w-full text-center text-sm font-medium text-[#F97316] hover:underline"
                  >
                    See all friends
                  </button>
                </div>
              )}

              {sidebarPhotos.length > 0 && (
                <div className="bg-surface sm:rounded-2xl shadow-card p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-base sm:text-lg font-semibold text-content">Photos</h2>
                    <button onClick={() => setActiveTab('photos')} className="text-sm text-[#F97316] hover:underline font-medium">See all</button>
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg overflow-hidden">
                    {sidebarPhotos.slice(0, 9).map((p, i) => (
                      <div key={`sp-${p.postId}-${i}`} className="aspect-square bg-surface-secondary cursor-pointer hover:brightness-90 transition overflow-hidden" onClick={() => setActiveTab('photos')}>
                        <img src={p.url} alt="" className="w-full h-full object-cover" loading="lazy" />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0">
              {activeTab === 'posts' && (
                postsTabLoading && !postsTabFetched ? (
                  <div className="bg-surface sm:rounded-2xl shadow-card py-20 flex justify-center">
                    <Spinner className="w-8 h-8 text-[#F97316]" />
                  </div>
                ) : (
                  <PostsTab
                    posts={posts}
                    isOwnProfile={Boolean(isOwnProfile)}
                    userId={user?.id}
                    profileId={profile.id}
                    showCommentsFor={showCommentsFor}
                    canCommentOnPost={canCommentOnPost}
                    canFollow={showFollowBtn}
                    onLike={handleLike}
                    onComment={handleComment}
                    onShare={handleShare}
                    onDelete={handleDelete}
                    onEdit={handleEdit}
                    onEmojiReaction={handleEmojiReaction}
                    onCloseComments={() => setShowCommentsFor(null)}
                    hasMore={postsHasMore}
                    loadingMore={postsLoadingMore}
                    onLoadMore={loadMorePosts}
                    scrollEnabled={activeTab === 'posts' && postsTabFetched}
                  />
                )
              )}

              {activeTab === 'about' && (
                <AboutTab profile={(aboutForTab ?? profile)!} visibleFields={visibleFields} />
              )}

              {activeTab === 'photos' && (
                photosTabLoading && !photosTabFetched ? (
                  <div className="bg-surface sm:rounded-2xl shadow-card py-20 flex justify-center">
                    <Spinner className="w-8 h-8 text-[#F97316]" />
                  </div>
                ) : (
                  <PhotosTab photos={tabPhotos} isOwnProfile={Boolean(isOwnProfile)} />
                )
              )}

              {activeTab === 'friends' && (
                friendsTabLoading && !friendsTabFetched ? (
                  <div className="bg-surface sm:rounded-2xl shadow-card py-20 flex justify-center">
                    <Spinner className="w-8 h-8 text-[#F97316]" />
                  </div>
                ) : (
                  <FriendsTab
                    friends={userFriends}
                    mutualFriends={mutualFriends}
                    isOwnProfile={Boolean(isOwnProfile)}
                  />
                )
              )}
            </div>
          </div>
        </div>
      </main>

      {shareModalState.open && shareModalState.postId && (
        <ShareModal
          isOpen={shareModalState.open}
          onClose={() => setShareModalState({ open: false, postId: null })}
          postUrl={typeof window !== 'undefined' ? `${window.location.origin}/post/${shareModalState.postId}` : ''}
          postId={shareModalState.postId}
          members={members.map((m) => ({ id: m.id, name: m.name, avatar_url: m.avatar_url }))}
          onSendToMembers={handleSendToMembers}
        />
      )}

      {bannerViewerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cover photo viewer"
          onClick={() => setBannerViewerOpen(false)}
        >
          <button
            type="button"
            onClick={() => setBannerViewerOpen(false)}
            aria-label="Close cover photo viewer"
            className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full text-white transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white"
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
          <img
            src={profile.banner_image || "/assets/images/no-cover.svg"}
            alt={`${profile.full_name}'s cover photo`}
            onError={(event) => {
              if (event.currentTarget.src.endsWith("/assets/images/no-cover.svg")) return;
              event.currentTarget.src = "/assets/images/no-cover.svg";
            }}
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </div>
  )
}

export default UserProfilePage
