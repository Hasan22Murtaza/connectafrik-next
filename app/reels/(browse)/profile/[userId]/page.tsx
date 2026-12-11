'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Copy,
  Grid2X2,
  LoaderCircle,
  MapPin,
  Repeat2,
  Share2,
  UserPlus,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '@/contexts/AuthContext'
import { ReelCard } from '@/features/social/components/ReelCard'
import { followUser, unfollowUser, checkIsFollowing } from '@/features/social/services/followService'
import { apiClient } from '@/lib/api-client'
import { getProfileLocationDisplayLine } from '@/shared/types/location'
import { Reel } from '@/shared/types/reels'
import { UserProfileWithVisibility } from '@/shared/types'
import { useReels } from '@/shared/hooks/useReels'
import { SmartInfiniteScroll } from '@/shared/components/ui/SmartInfiniteScroll'
import {
  ReelsGridLoadMoreShimmer,
  ReelsGridShimmer,
} from '@/shared/components/ui/ShimmerLoaders'

type ProfileTab = 'reels' | 'reposted'
type RepostedResponse = { data: Reel[]; hasMore?: boolean }
type CreatorProfile = UserProfileWithVisibility & { follower_count?: number | null }

const REPOST_PAGE_SIZE = 20

export default function ReelsCreatorProfilePage() {
  const params = useParams<{ userId: string }>()
  const userId = typeof params.userId === 'string' ? params.userId : ''
  const router = useRouter()
  const { user } = useAuth()

  const [profile, setProfile] = useState<CreatorProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [isFollowing, setIsFollowing] = useState(false)
  const [followLoading, setFollowLoading] = useState(false)
  const [followersCount, setFollowersCount] = useState(0)
  const [followingCount, setFollowingCount] = useState(0)
  const [activeTab, setActiveTab] = useState<ProfileTab>('reels')

  const [repostedReels, setRepostedReels] = useState<Reel[]>([])
  const [repostedLoading, setRepostedLoading] = useState(false)
  const [repostedLoadingMore, setRepostedLoadingMore] = useState(false)
  const [repostedError, setRepostedError] = useState<string | null>(null)
  const [repostedHasMore, setRepostedHasMore] = useState(false)
  const [repostedPage, setRepostedPage] = useState(0)
  const [repostedLoaded, setRepostedLoaded] = useState(false)
  const repostRequestIdRef = useRef(0)
  const repostLoadingRef = useRef(false)

  const reelFilters = useMemo(() => ({ author_id: userId }), [userId])
  const reelsEnabled = Boolean(userId && !profileLoading && !profileError && !profile?.profile_restricted)
  const {
    reels,
    loading: reelsLoading,
    loadingMore: reelsLoadingMore,
    error: reelsError,
    hasMore: reelsHasMore,
    total: reelsTotal,
    loadMore: loadMoreReels,
    refresh: refreshReels,
  } = useReels(reelFilters, { field: 'created_at', order: 'desc' }, { enabled: reelsEnabled })

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    setProfileLoading(true)
    setProfileError(null)
    setProfile(null)
    setIsFollowing(false)

    apiClient
      .get<{ data: CreatorProfile }>(`/api/users/${encodeURIComponent(userId)}`)
      .then(({ data }) => {
        if (cancelled) return
        if (!data) throw new Error('Creator profile not found')
        setProfile(data)
        setFollowersCount(data.follower_count ?? data.followers_count ?? 0)
        setFollowingCount(data.following_count ?? 0)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setProfileError(error instanceof Error ? error.message : 'Could not load creator profile')
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [userId])

  useEffect(() => {
    if (!user?.id || !profile || profile.id === user.id) {
      setIsFollowing(false)
      return
    }
    let cancelled = false
    checkIsFollowing(user.id, profile.id).then((following) => {
      if (!cancelled) setIsFollowing(following)
    })
    return () => {
      cancelled = true
    }
  }, [profile, user?.id])

  useEffect(() => {
    repostRequestIdRef.current += 1
    repostLoadingRef.current = false
    setRepostedReels([])
    setRepostedLoading(false)
    setRepostedLoadingMore(false)
    setRepostedError(null)
    setRepostedHasMore(false)
    setRepostedPage(0)
    setRepostedLoaded(false)
  }, [userId])

  const loadRepostedPage = useCallback(
    async (page: number, append: boolean) => {
      if (!userId || repostLoadingRef.current) return
      repostLoadingRef.current = true
      const requestId = ++repostRequestIdRef.current
      setRepostedError(null)
      if (append) setRepostedLoadingMore(true)
      else setRepostedLoading(true)

      try {
        const response = await apiClient.get<RepostedResponse>(
          '/api/reels/reposted',
          { user_id: userId, page, limit: REPOST_PAGE_SIZE }
        )
        if (requestId !== repostRequestIdRef.current) return
        const nextReels = response.data ?? []
        setRepostedReels((current) => (append ? [...current, ...nextReels] : nextReels))
        setRepostedHasMore(Boolean(response.hasMore))
        setRepostedPage(page)
        setRepostedLoaded(true)
      } catch (error: unknown) {
        if (requestId !== repostRequestIdRef.current) return
        setRepostedError(error instanceof Error ? error.message : 'Could not load reposted reels')
        setRepostedLoaded(true)
      } finally {
        if (requestId === repostRequestIdRef.current) {
          repostLoadingRef.current = false
          setRepostedLoading(false)
          setRepostedLoadingMore(false)
        }
      }
    },
    [userId]
  )

  useEffect(() => {
    if (activeTab === 'reposted' && !repostedLoaded && !repostedLoading && profile && !profile.profile_restricted) {
      void loadRepostedPage(0, false)
    }
  }, [activeTab, loadRepostedPage, profile, repostedLoaded, repostedLoading])

  const loadMoreReposts = useCallback(() => {
    if (repostedHasMore && !repostedLoadingMore) {
      void loadRepostedPage(repostedPage + 1, true)
    }
  }, [loadRepostedPage, repostedHasMore, repostedLoadingMore, repostedPage])

  const location = profile ? getProfileLocationDisplayLine(profile) : ''
  const isOwnProfile = Boolean(profile && user?.id === profile.id)
  const displayedReels = activeTab === 'reels' ? reels : repostedReels
  const displayedLoading = activeTab === 'reels' ? reelsLoading : repostedLoading
  const displayedError = activeTab === 'reels' ? reelsError : repostedError
  const displayedHasMore = activeTab === 'reels' ? reelsHasMore : repostedHasMore
  const displayedLoadingMore = activeTab === 'reels' ? reelsLoadingMore : repostedLoadingMore

  const handleFollow = useCallback(async () => {
    if (!user) {
      toast.error('Please sign in to tap in')
      return
    }
    if (!profile || profile.id === user.id || followLoading) return

    setFollowLoading(true)
    try {
      const succeeded = isFollowing
        ? await unfollowUser(user.id, profile.id)
        : await followUser(user.id, profile.id)
      if (!succeeded) {
        toast.error(isFollowing ? 'Could not untap in' : 'Could not tap in')
        return
      }
      setIsFollowing(!isFollowing)
      setFollowersCount((count) => Math.max(0, count + (isFollowing ? -1 : 1)))
      toast.success(isFollowing ? 'Untapped' : 'Tapped in')
    } finally {
      setFollowLoading(false)
    }
  }, [followLoading, isFollowing, profile, user])

  const profileUrl = () =>
    typeof window === 'undefined' ? `/reels/profile/${userId}` : `${window.location.origin}/reels/profile/${userId}`

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl())
      toast.success('Profile link copied')
    } catch {
      toast.error('Could not copy profile link')
    }
  }

  const handleShare = async () => {
    try {
      const url = profileUrl()
      if (navigator.share) {
        await navigator.share({ title: `@${profile?.username ?? 'creator'}`, url })
      } else {
        await navigator.clipboard.writeText(url)
        toast.success('Profile link copied')
      }
    } catch (error: unknown) {
      if (error instanceof Error && error.name !== 'AbortError') {
        toast.error('Could not share profile')
      }
    }
  }

  if (profileLoading) {
    return (
      <div className="min-h-[calc(100dvh-4.5rem)] bg-surface px-4 py-8 text-content">
        <div className="mx-auto max-w-5xl">
          <div className="mb-5 h-12 animate-pulse rounded-xl bg-surface-secondary" />
          <div className="mb-5 h-52 animate-pulse rounded-2xl bg-surface-secondary" />
          <ReelsGridShimmer />
        </div>
      </div>
    )
  }

  if (profileError || !profile || profile.profile_restricted) {
    return (
      <div className="flex min-h-[calc(100dvh-4.5rem)] flex-col items-center justify-center bg-surface px-6 text-center text-content">
        <p className="text-lg font-semibold">Creator profile unavailable</p>
        <p className="mt-2 text-sm text-content-secondary">
          {profileError || 'This profile is not available to you.'}
        </p>
        <button
          type="button"
          onClick={() => router.back()}
          className="btn-primary mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2 text-sm font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          Go back
        </button>
      </div>
    )
  }

  const tabHasError = Boolean(displayedError)
  return (
    <div className="min-h-[calc(100dvh-4.5rem)] bg-surface pb-8 text-content">
      <div className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 justify-between sm:gap-4">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Go back"
            className="rounded-full p-2 text-content-secondary transition hover:bg-surface-hover hover:text-content"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Share profile"
            className="rounded-full p-2 text-content-secondary transition hover:bg-surface-hover hover:text-content"
          >
            <Share2 className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            aria-label="Copy profile link"
            className="rounded-full p-2 text-content-secondary transition hover:bg-surface-hover hover:text-content"
          >
            <Copy className="h-5 w-5" />
          </button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-5xl px-4 pt-5">
        <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <div className="flex shrink-0 items-center gap-4 sm:block">
              {profile.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- profile avatar is a remote URL
                <img
                  src={profile.avatar_url}
                  alt={`${profile.full_name}'s profile`}
                  className="h-20 w-20 rounded-full border border-border object-cover sm:h-28 sm:w-28"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary-600 text-2xl font-bold text-white sm:h-28 sm:w-28 sm:text-3xl">
                  {(profile.full_name || profile.username).charAt(0).toUpperCase()}
                </div>
              )}
              <div className="sm:hidden">
                <h1 className="text-lg font-bold">{profile.full_name || profile.username}</h1>
                <p className="text-sm text-content-secondary">@{profile.username}</p>
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="hidden sm:block">
                <h1 className="text-xl font-bold sm:text-2xl">{profile.full_name || profile.username}</h1>
                <p className="mt-0.5 text-sm text-content-secondary">@{profile.username}</p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
                <div>
                  <span className="font-bold tabular-nums">{reelsTotal.toLocaleString()}</span>
                  <span className="ml-1.5 text-sm text-content-secondary">Reels</span>
                </div>
                <div>
                  <span className="font-bold tabular-nums">{followingCount.toLocaleString()}</span>
                  <span className="ml-1.5 text-sm text-content-secondary">Tapping In</span>
                </div>
                <div>
                  <span className="font-bold tabular-nums">{followersCount.toLocaleString()}</span>
                  <span className="ml-1.5 text-sm text-content-secondary">Tapped In</span>
                </div>
              </div>
              {profile.bio && <p className="mt-4  text-sm leading-relaxed">{profile.bio}</p>}
              {location && (
                <p className="mt-3 flex items-center gap-1.5 text-sm text-content-secondary">
                  <MapPin className="h-4 w-4 shrink-0" />
                  <span>{location}</span>
                </p>
              )}
            </div>

            {!isOwnProfile && (
              <button
                type="button"
                onClick={() => void handleFollow()}
                disabled={followLoading}
                className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold transition disabled:opacity-60 ${
                  isFollowing
                    ? 'border border-border bg-surface-secondary text-content hover:bg-surface-hover'
                    : 'bg-primary-600 text-white hover:bg-primary-700'
                }`}
              >
                {followLoading ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                {isFollowing ? 'Untap In' : 'Tap In'}
              </button>
            )}
          </div>
        </section>

        <div className="mt-5 border-b border-border">
          <div className="flex gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('reels')}
              className={`inline-flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-semibold transition ${
                activeTab === 'reels'
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-content-secondary hover:text-content'
              }`}
            >
              <Grid2X2 className="h-4 w-4" />
              Reels
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reposted')}
              className={`inline-flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-semibold transition ${
                activeTab === 'reposted'
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-content-secondary hover:text-content'
              }`}
            >
              <Repeat2 className="h-4 w-4" />
              Reposted
            </button>
          </div>
        </div>

        {reelsEnabled && !tabHasError && displayedLoading && displayedReels.length === 0 ? (
          <div className="pt-4">
            <ReelsGridShimmer />
          </div>
        ) : tabHasError ? (
          <div className="flex min-h-48 flex-col items-center justify-center text-center">
            <p className="text-sm text-content-secondary">{displayedError}</p>
            {activeTab === 'reels' ? (
              <button
                type="button"
                onClick={refreshReels}
                className="btn-primary mt-4 rounded-full px-5 py-2 text-sm font-semibold"
              >
                Try again
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void loadRepostedPage(0, false)}
                className="btn-primary mt-4 rounded-full px-5 py-2 text-sm font-semibold"
              >
                Try again
              </button>
            )}
          </div>
        ) : displayedReels.length === 0 && !displayedLoading ? (
          <div className="flex min-h-56 flex-col items-center justify-center text-center">
            <div className="mb-3 rounded-full bg-surface-secondary p-4 text-content-tertiary">
              {activeTab === 'reels' ? <Grid2X2 className="h-7 w-7" /> : <Repeat2 className="h-7 w-7" />}
            </div>
            <p className="font-semibold">{activeTab === 'reels' ? 'No reels yet' : 'No reposts yet'}</p>
            <p className="mt-1 text-sm text-content-secondary">
              {activeTab === 'reels'
                ? 'Reels shared by this creator will appear here.'
                : 'Reels this creator reposts will appear here.'}
            </p>
          </div>
        ) : (
          <SmartInfiniteScroll
            dataLength={displayedReels.length}
            next={activeTab === 'reels' ? loadMoreReels : loadMoreReposts}
            hasMore={displayedHasMore}
            loadingMore={displayedLoadingMore}
            scrollThreshold="720px"
            enabled={displayedReels.length > 0}
            loader={<ReelsGridLoadMoreShimmer />}
          >
            <div className="columns-3 gap-2 pt-4 sm:columns-4 sm:gap-2.5 lg:columns-5 xl:columns-6 2xl:columns-7 [column-fill:_balance]">
              {displayedReels.map((reel, index) => (
                <div key={reel.id} className="mb-2.5 break-inside-avoid overflow-hidden rounded-lg sm:mb-3">
                  <ReelCard
                    reel={reel}
                    index={index}
                    href={
                      activeTab === 'reels'
                        ? `/reels/profile/${userId}/feed?start=${encodeURIComponent(reel.id)}&index=${index}`
                        : `/reels/${reel.id}`
                    }
                    className="rounded-lg"
                  />
                </div>
              ))}
            </div>
          </SmartInfiniteScroll>
        )}
        {activeTab === 'reels' && reelsLoadingMore && reels.length === 0 ? (
          <div className="sr-only" aria-live="polite">
            Loading reels
          </div>
        ) : null}
      </main>
    </div>
  )
}
