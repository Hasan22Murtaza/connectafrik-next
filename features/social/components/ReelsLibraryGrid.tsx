'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/contexts/AuthContext'
import { apiClient } from '@/lib/api-client'
import { Reel } from '@/shared/types/reels'
import { ReelCard } from '@/features/social/components/ReelCard'
import { ReelsNav } from '@/features/social/components/ReelsNav'
import { reelsFeedHref } from '@/lib/reels/feedHref'
import { ReelsGridLoadMoreShimmer, ReelsGridShimmer } from '@/shared/components/ui/ShimmerLoaders'
import { SmartInfiniteScroll } from '@/shared/components/ui/SmartInfiniteScroll'

type Mode = 'saved' | 'liked' | 'reposted'

type Props = {
  mode: Mode
}

type ListPayload = {
  data: Reel[]
  hasMore?: boolean
  page?: number
}

const MODE_CONFIG: Record<Mode, { endpoint: string; emptyCopy: string }> = {
  saved: { endpoint: '/api/reels/saved', emptyCopy: 'No saved reels yet.' },
  liked: { endpoint: '/api/reels/liked', emptyCopy: 'No liked reels yet.' },
  reposted: { endpoint: '/api/reels/reposted', emptyCopy: 'No reposted reels yet.' },
}

export function ReelsLibraryGrid({ mode }: Props) {
  const { user } = useAuth()
  const [reels, setReels] = useState<Reel[]>([])
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fetchingRef = useRef(false)
  const pageRef = useRef(0)
  const hasMoreRef = useRef(true)
  const loadingRef = useRef(true)
  const loadingMoreRef = useRef(false)

  const { endpoint, emptyCopy } = MODE_CONFIG[mode]

  pageRef.current = page
  hasMoreRef.current = hasMore
  loadingRef.current = loading
  loadingMoreRef.current = loadingMore

  const loadPage = useCallback(
    async (nextPage: number, replace: boolean) => {
      if (!user?.id || fetchingRef.current) return
      if (!replace) {
        if (!hasMoreRef.current || loadingRef.current || loadingMoreRef.current) return
        if (nextPage !== pageRef.current + 1) return
      }
      fetchingRef.current = true
      try {
        if (replace) {
          setLoading(true)
          loadingRef.current = true
          setError(null)
        } else {
          setLoadingMore(true)
          loadingMoreRef.current = true
        }
        const res = await apiClient.get<ListPayload>(endpoint, { page: nextPage, limit: 20 })
        const chunk = res.data || []
        setReels((prev) => {
          if (replace) return chunk
          const seen = new Set(prev.map((r) => r.id))
          const unique = chunk.filter((r) => !seen.has(r.id))
          return unique.length ? [...prev, ...unique] : prev
        })
        const nextHasMore = Boolean(res.hasMore)
        setHasMore(nextHasMore)
        hasMoreRef.current = nextHasMore
        setPage(nextPage)
        pageRef.current = nextPage
      } catch (err) {
        if (replace) {
          setError(err instanceof Error ? err.message : `Failed to load ${mode} reels`)
        }
      } finally {
        setLoading(false)
        setLoadingMore(false)
        loadingRef.current = false
        loadingMoreRef.current = false
        fetchingRef.current = false
      }
    },
    [endpoint, mode, user?.id]
  )

  const loadMore = useCallback(() => {
    if (!user?.id || fetchingRef.current || loadingRef.current || loadingMoreRef.current) return
    if (!hasMoreRef.current) return
    void loadPage(pageRef.current + 1, false)
  }, [user?.id, loadPage])

  useEffect(() => {
    setReels([])
    setPage(0)
    pageRef.current = 0
    setHasMore(true)
    hasMoreRef.current = true
    if (!user?.id) {
      setLoading(false)
      return
    }
    void loadPage(0, true)
  }, [user?.id, loadPage])

  const gridClass =
    'columns-3 gap-2 sm:columns-4 sm:gap-2.5 lg:columns-5 xl:columns-6 2xl:columns-7 [column-fill:_balance]'

  const feedHref = (id: string) => reelsFeedHref({ start: id, feed: mode })

  return (
    <div className="relative mx-auto w-full max-w-[1600px]  min-h-[calc(100dvh-4.5rem)] bg-surface pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-content lg:pb-10">
      <div className="">
        {!user?.id ? (
          <div className="flex min-h-[50vh] flex-col items-center justify-center px-6 text-center">
            <p className="text-sm text-content-secondary">Sign in to see your {mode} reels.</p>
            <Link href="/signin" className="btn-primary mt-5 inline-flex rounded-full px-8 py-2.5 text-sm font-semibold">
              Log in
            </Link>
          </div>
        ) : error ? (
          <div className="flex min-h-[40vh] flex-col items-center justify-center px-6 text-center">
            <p className="text-sm text-content-secondary">{error}</p>
            <button
              type="button"
              onClick={() => void loadPage(0, true)}
              className="btn-primary mt-4 inline-flex rounded-full text-sm"
            >
              Try again
            </button>
          </div>
        ) : loading && reels.length === 0 ? (
          <ReelsGridShimmer />
        ) : reels.length === 0 ? (
          <div className="flex min-h-[50vh] flex-col items-center justify-center px-6 text-center">
            <p className="text-sm text-content-secondary">{emptyCopy}</p>
            <Link
              href="/reels/foryou"
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-[var(--african-orange)] px-5 py-2.5 text-sm font-semibold text-white"
            >
              Browse reels
            </Link>
          </div>
        ) : (
          <SmartInfiniteScroll
            dataLength={reels.length}
            next={loadMore}
            hasMore={hasMore}
            loadingMore={loadingMore}
            scrollThreshold="720px"
            enabled={Boolean(user?.id) && reels.length > 0}
            prefetchRemaining={6}
            loader={<ReelsGridLoadMoreShimmer />}
          >
            <div className={`px-2.5 pt-2 sm:px-4 lg:px-5 ${gridClass}`}>
              {reels.map((reel, i) => (
                <div key={reel.id} className="mb-2.5 break-inside-avoid sm:mb-3 rounded-lg overflow-hidden ">
                  <ReelCard reel={reel} index={i} href={feedHref(reel.id)} />
                </div>
              ))}
            </div>
          </SmartInfiniteScroll>
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-[46] border-t border-border bg-surface/90 px-2 pb-[calc(0.4rem+env(safe-area-inset-bottom))] pt-1 lg:hidden">        <div className="mx-auto max-w-lg">
          <ReelsNav variant="video-bottom" />
        </div>
      </div>
    </div>
  )
}
