'use client'

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import InfiniteScroll from 'react-infinite-scroll-component'

export type SmartInfiniteScrollProps = {
  /** Total accumulated items currently rendered */
  dataLength: number
  /** Fetch / append the next page (must be duplicate-safe) */
  next: () => void
  hasMore: boolean
  /** True while a pagination request is in flight */
  loadingMore: boolean
  children: ReactNode
  /**
   * CribsTalk shimmer shown only when the user has caught up with loaded
   * content while the next page is still loading. Never use the package default.
   */
  loader: ReactNode
  endMessage?: ReactNode
  /**
   * Nested scroll container id or element (reels, modals, etc.).
   * Omit for window / document scrolling.
   */
  scrollableTarget?: HTMLElement | string | null
  /**
   * How early to request the next page.
   * - Pixel string (recommended): `"1100px"` ≈ 3–4 post cards before the end
   * - Full-viewport reels: `"2400px"` ≈ 3 slides ahead
   * @default "1100px"
   */
  scrollThreshold?: number | string
  className?: string
  style?: CSSProperties
  height?: number | string
  /** Disable observers (inactive tabs, unauthenticated, empty lists) */
  enabled?: boolean
  /**
   * Snap / vertical feeds (reels): also prefetch when this many items remain
   * before the end of the loaded list.
   */
  activeIndex?: number
  /** @default 3 */
  prefetchRemaining?: number
  inverse?: boolean
}

/**
 * Application-wide infinite scroll built on `react-infinite-scroll-component`.
 *
 * - Prefetches in the background via an early `scrollThreshold`
 * - Shows shimmer only when the user reaches the end before data arrives
 * - Never replaces the existing list with a full-page loader
 */
export function SmartInfiniteScroll({
  dataLength,
  next,
  hasMore,
  loadingMore,
  children,
  loader,
  endMessage,
  scrollableTarget,
  scrollThreshold = '1100px',
  className,
  style,
  height,
  enabled = true,
  activeIndex,
  prefetchRemaining = 3,
  inverse = false,
}: SmartInfiniteScrollProps) {
  const endSentinelRef = useRef<HTMLDivElement | null>(null)
  const [endVisible, setEndVisible] = useState(false)

  const nextRef = useRef(next)
  const loadingMoreRef = useRef(loadingMore)
  const hasMoreRef = useRef(hasMore)
  const enabledRef = useRef(enabled)
  const dataLengthRef = useRef(dataLength)
  const prefetchRemainingRef = useRef(prefetchRemaining)
  const activeIndexRef = useRef(activeIndex)

  nextRef.current = next
  loadingMoreRef.current = loadingMore
  hasMoreRef.current = hasMore
  enabledRef.current = enabled
  dataLengthRef.current = dataLength
  prefetchRemainingRef.current = prefetchRemaining
  activeIndexRef.current = activeIndex

  const tryLoadMore = useCallback(() => {
    if (!enabledRef.current) return
    if (!hasMoreRef.current) return
    if (loadingMoreRef.current) return
    if (dataLengthRef.current <= 0) return
    nextRef.current()
  }, [])

  // Index-based prefetch for snap feeds (reels) — package threshold alone is not enough
  // when each item is a full viewport.
  useEffect(() => {
    if (!enabled || typeof activeIndex !== 'number') return
    if (!hasMore || loadingMore || dataLength <= 0) return

    const remaining = dataLength - 1 - activeIndex
    if (remaining <= prefetchRemaining) {
      tryLoadMore()
    }
  }, [
    enabled,
    activeIndex,
    dataLength,
    hasMore,
    loadingMore,
    prefetchRemaining,
    tryLoadMore,
  ])

  // End-of-list visibility → drives catch-up shimmer (not background prefetch).
  useEffect(() => {
    if (!enabled) {
      setEndVisible(false)
      return
    }

    const sentinel = endSentinelRef.current
    if (!sentinel) return

    const resolveRoot = (): Element | null => {
      if (!scrollableTarget) return null
      if (scrollableTarget instanceof HTMLElement) return scrollableTarget
      if (typeof scrollableTarget === 'string' && typeof document !== 'undefined') {
        return document.getElementById(scrollableTarget)
      }
      return null
    }

    const root = resolveRoot()
    const io = new IntersectionObserver(
      (entries) => {
        setEndVisible(entries.some((e) => e.isIntersecting))
      },
      {
        root,
        rootMargin: '0px 0px 120px 0px',
        threshold: 0,
      }
    )

    io.observe(sentinel)
    return () => io.disconnect()
  }, [enabled, dataLength, hasMore, scrollableTarget])

  useEffect(() => {
    if (!loadingMore && !hasMore) setEndVisible(false)
  }, [loadingMore, hasMore])

  const indexCaughtUp =
    typeof activeIndex === 'number' &&
    dataLength > 0 &&
    activeIndex >= Math.max(0, dataLength - 1)

  const showEndShimmer =
    Boolean(enabled) &&
    Boolean(loadingMore) &&
    Boolean(hasMore) &&
    (endVisible || indexCaughtUp)

  // Keep the package wrapper mounted whenever we have items so tab toggles /
  // temporary `enabled={false}` do not remount list children (and break video/state).
  if (!enabled && dataLength <= 0) {
    return <>{children}</>
  }

  return (
    <InfiniteScroll
      dataLength={dataLength}
      next={tryLoadMore}
      hasMore={enabled && hasMore}
      // Package shows this whenever `next` fires; pass shimmer only when caught up
      // so background pagination stays silent.
      loader={showEndShimmer ? loader : null}
      endMessage={enabled ? endMessage : null}
      scrollThreshold={scrollThreshold}
      scrollableTarget={scrollableTarget}
      hasChildren
      height={height}
      inverse={inverse}
      className={className}
      style={{ overflow: height ? undefined : 'visible', ...style }}
    >
      {children}
      <div ref={endSentinelRef} className="h-px w-full shrink-0" aria-hidden />
    </InfiniteScroll>
  )
}

export default SmartInfiniteScroll
