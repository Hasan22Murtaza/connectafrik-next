'use client'

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import {
  X,
  ChevronLeft,
  ChevronRight,
  Volume2,
  VolumeX,
  Music,
  Send,
  Pause,
  MoreHorizontal,
  Trash2,
  MessageCircle,
  ChevronDown,
  Eye,
  Loader2
} from '@/shared/icons'
import {
  Story,
  StoryReaction,
  StoryReply,
  StoryView,
  recordStoryView,
  deleteStory,
  saveStoryReactions,
  removeStoryReaction,
  getUserStoryReaction,
  parseStoryReactionTypes,
  addStoryReply,
  getStoryReplies,
  getStoryViewers,
  getStoryReactions,
} from '@/features/social/services/storiesService'
import { formatStoryRelativeTime } from './storyRelativeTime'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from 'react-hot-toast'
import { apiClient } from '@/lib/api-client'
import UserAvatar from '@/shared/components/ui/UserAvatar'
import { useFloatingEmojiReactions } from '@/shared/hooks/useFloatingEmojiReactions'
import StoryLinkCard from './StoryLinkCard'
import LinkPreviewCard from '@/shared/components/ui/LinkPreviewCard'
import { prefetchCdnVideo, resolveVideoPreload, retryVideoLoad } from '@/shared/lib/cdnVideo'
import { canPlayHlsNatively, isHlsUrl } from '@/shared/lib/cdnHls'
import { useCdnHlsVideo } from '@/shared/hooks/useCdnHlsVideo'
import { getStreamThumbnailUrl, isBunnyStreamVideoUrl } from '@/shared/lib/mediaUrl'
import {
  extractStoryLink,
  isLightStoryBackground,
  type LinkPreviewData,
  type StoryLinkInfo,
} from './storyLinkUtils'
const STORY_DURATION = {
  IMAGE: 5000,
  VIDEO: 15000,
  LINK: 8000,
} as const
const VIDEO_LOADING_INDICATOR_DELAY = 500

const QUICK_REACTIONS = [
  { type: 'like', emoji: '👍' },
  { type: 'dislike', emoji: '👎' },
  { type: 'love', emoji: '❤️' },
  { type: 'laugh', emoji: '😂' },
  { type: 'sad', emoji: '😢' },
] as const

const parseTextOverlay = (overlay: string | object | null | undefined) => {
  if (!overlay) return null
  try {
    return typeof overlay === 'string' ? JSON.parse(overlay) : overlay
  } catch {
    return null
  }
}

interface StoryViewerProps {
  isOpen: boolean
  onClose: () => void
  stories: Story[]
  initialStoryIndex?: number
}

const StoryViewer: React.FC<StoryViewerProps> = ({
  isOpen,
  onClose,
  stories,
  initialStoryIndex = 0
}) => {
  const { user } = useAuth()

  const [currentIndex, setCurrentIndex] = useState(initialStoryIndex)
  const [progress, setProgress] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [isVideoPlaying, setIsVideoPlaying] = useState(false)
  const [isVideoLoading, setIsVideoLoading] = useState(false)
  const [showVideoLoader, setShowVideoLoader] = useState(false)
  const [showMenu, setShowMenu] = useState(false)
  const [activeReactions, setActiveReactions] = useState<string[]>([])
  const [replyText, setReplyText] = useState('')
  const [replies, setReplies] = useState<StoryReply[]>([])
  const [replyCount, setReplyCount] = useState(0)
  const [isSendingReply, setIsSendingReply] = useState(false)
  const [storyFooterHeight, setStoryFooterHeight] = useState(0)
  const [repliesLoadedFor, setRepliesLoadedFor] = useState<string | null>(null)
  const [activeSheet, setActiveSheet] = useState<'replies' | 'viewers' | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [viewCount, setViewCount] = useState(0)
  const [storyViewers, setStoryViewers] = useState<StoryView[]>([])
  const [storyReactions, setStoryReactions] = useState<StoryReaction[]>([])
  const [isLoadingReactions, setIsLoadingReactions] = useState(false)
  const [reactionsError, setReactionsError] = useState<string | null>(null)
  const [isLoadingViewers, setIsLoadingViewers] = useState(false)
  const [viewersError, setViewersError] = useState<string | null>(null)
  const [repliesSheetHeight, setRepliesSheetHeight] = useState(0)
  const [linkPreview, setLinkPreview] = useState<LinkPreviewData | null>(null)
  const [linkPreviewLoading, setLinkPreviewLoading] = useState(false)
  /** Bumps every minute so "Just now" → "5m ago" etc. while the viewer is open */
  const [, setRelativeTimeTick] = useState(0)
  const showReplies = activeSheet === 'replies'
  const showViewers = activeSheet === 'viewers'

  const videoRef = useRef<HTMLVideoElement>(null)
  const videoRetryRef = useRef(0)
  const audioRef = useRef<HTMLAudioElement>(null)
  const storyReactionContainerRef = useRef<HTMLDivElement>(null)
  const storyFooterRef = useRef<HTMLDivElement>(null)
  const repliesSheetRef = useRef<HTMLDivElement>(null)
  const floatingReactions = useFloatingEmojiReactions(storyReactionContainerRef)
  const progressIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const storyDuration = useRef<number>(STORY_DURATION.IMAGE)
  const repliesEndRef = useRef<HTMLDivElement>(null)
  const isSendingReplyRef = useRef(false)
  const activeReactionsRef = useRef<string[]>([])
  const reactionLoadedForRef = useRef<string | null>(null)
  const reactionSaveChainRef = useRef(Promise.resolve())
  const progressStartedAtRef = useRef<number>(0)
  const progressAtPauseRef = useRef<number>(0)
  const progressRef = useRef(0)
  const wasPausedBeforeSheetRef = useRef(false)

  useEffect(() => {
    if (!isOpen || stories.length === 0) return
    setCurrentIndex(Math.min(Math.max(0, initialStoryIndex), stories.length - 1))
  }, [isOpen, initialStoryIndex])

  useEffect(() => {
    if (!isOpen || currentIndex < stories.length) return
    setCurrentIndex(Math.max(0, stories.length - 1))
  }, [currentIndex, isOpen, stories.length])

  const currentStory = stories[currentIndex]
  const isOwnStory = currentStory?.user_id === user?.id
  const textOverlay = useMemo(() => parseTextOverlay(currentStory?.text_overlay), [currentStory?.text_overlay])
  const storyText = (textOverlay?.text || currentStory?.caption || '').trim()
  const hasMediaStickerOverlay = Boolean(
    currentStory?.media_url && Array.isArray(textOverlay?.stickers)
  )
  const isTextStory =
    currentStory?.media_type === 'text' ||
    currentStory?.media_url?.startsWith('gradient:') ||
    (!!currentStory?.text_overlay && !hasMediaStickerOverlay && !currentStory?.media_url)

  const storyLink: StoryLinkInfo | null = useMemo(
    () =>
      extractStoryLink(storyText, currentStory?.link_preview) ||
      extractStoryLink(currentStory?.caption, currentStory?.link_preview),
    [storyText, currentStory?.caption, currentStory?.link_preview]
  )

  const isLinkStory = Boolean(storyLink && (isTextStory || !currentStory?.media_url))

  const goToNext = useCallback(() => {
    if (currentIndex < stories.length - 1) {
      setCurrentIndex(prev => prev + 1)
    } else {
      onClose()
    }
  }, [currentIndex, stories.length, onClose])

  useEffect(() => {
    videoRetryRef.current = 0
    const next = stories[currentIndex + 1]
    if (
      next?.media_type === 'video' &&
      next.media_url &&
      isBunnyStreamVideoUrl(next.media_url)
    ) {
      prefetchCdnVideo(next.media_url)
    }
  }, [stories, currentIndex])

  const currentStreamUrl =
    currentStory?.media_type === 'video' &&
    currentStory.media_url
      ? currentStory.media_url
      : null
  const storyThumbnail = currentStory?.thumbnail_url
    || (typeof textOverlay?.thumbnailUrl === 'string' ? textOverlay.thumbnailUrl : null)
    || getStreamThumbnailUrl(currentStreamUrl)

  useCdnHlsVideo(videoRef, currentStreamUrl, {
    autoPlay: true,
    enabled: isOpen,
    networkRetryLimit: 36,
  })

  const goToPrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1)
    }
  }, [currentIndex])

  const togglePause = useCallback(() => setIsPaused(p => !p), [])
  const toggleMute = useCallback(() => setIsMuted(m => !m), [])
  const handleStoryPlaybackClick = useCallback(() => {
    if (currentStory?.media_type === 'video' && !isVideoPlaying) {
      const video = videoRef.current
      setIsPaused(false)
      if (video) {
        video.muted = true
        void video.play().catch((error: unknown) => {
          console.warn('Story video playback could not start:', error)
        })
      }
      return
    }
    togglePause()
  }, [currentStory?.media_type, isVideoPlaying, togglePause])

  const openStoryLink = useCallback((url: string) => {
    setIsPaused(true)
    window.open(url, '_blank', 'noopener,noreferrer')
  }, [])

  useEffect(() => {
    if (!isOpen) return
    const id = window.setInterval(() => setRelativeTimeTick((n) => n + 1), 60_000)
    return () => window.clearInterval(id)
  }, [isOpen])

  useEffect(() => {
    if (isOpen && currentStory?.created_at) setRelativeTimeTick((n) => n + 1)
  }, [isOpen, currentStory?.id, currentStory?.created_at])

  useEffect(() => {
    if (!isOpen || !currentStory) return

    let active = true
    setProgress(0)
    progressRef.current = 0
    progressAtPauseRef.current = 0
    setIsVideoPlaying(false)
    setIsVideoLoading(currentStory.media_type === 'video' && Boolean(currentStory.media_url))
    setShowVideoLoader(false)
    setIsPaused(false)
    setShowMenu(false)
    setReplyText('')
    setActiveSheet(null)
    setStoryViewers([])
    setStoryReactions([])
    setReactionsError(null)
    setViewCount(0)
    setViewersError(null)
    setReplies([])
    setReplyCount(currentStory.reply_count || 0)
    setRepliesLoadedFor(null)
    const initialReactions = currentStory.user_reactions?.length
      ? currentStory.user_reactions
      : parseStoryReactionTypes(currentStory.user_reaction)
    activeReactionsRef.current = initialReactions
    setActiveReactions(initialReactions)
    reactionLoadedForRef.current = initialReactions.length > 0 ? currentStory.id : null
    setLinkPreview(null)
    setLinkPreviewLoading(false)

    if (user && currentStory.user_id !== user.id) {
      recordStoryView(currentStory.id, user.id)
        .catch(console.error)
      void getUserStoryReaction(currentStory.id, user.id)
        .then((reaction) => {
          if (!active) return
          if (reactionLoadedForRef.current === currentStory.id) return
          const types = reaction?.reaction_types?.length
            ? reaction.reaction_types
            : parseStoryReactionTypes(reaction?.reaction_type)
          activeReactionsRef.current = types
          setActiveReactions(types)
          reactionLoadedForRef.current = currentStory.id
        })
        .catch((error) => {
          console.error('Error loading story reaction:', error)
        })
    }

    if (user && currentStory.user_id === user.id) {
      setIsLoadingViewers(true)
      getStoryViewers(currentStory.id)
        .then((viewers) => {
          if (!active) return
          setStoryViewers(viewers)
          setViewCount(viewers.length)
        })
        .catch((error: unknown) => {
          if (!active) return
          console.error('Error loading story viewers:', error)
          setViewersError('Could not load viewers. Please try again.')
        })
        .finally(() => {
          if (active) setIsLoadingViewers(false)
        })
    } else {
      setIsLoadingViewers(false)
    }

    if (storyLink) {
      storyDuration.current = STORY_DURATION.LINK
    } else {
      storyDuration.current = currentStory.media_type === 'video' ? STORY_DURATION.VIDEO : STORY_DURATION.IMAGE
    }

    if (currentStory.media_type === 'video') {
      setIsMuted(false)
    } else if (currentStory.music_url) {
      setIsMuted(false)
    }
    return () => {
      active = false
    }
  }, [isOpen, currentStory, user, storyLink])

  useEffect(() => {
    if (!isOpen || !isVideoLoading || isPaused) {
      setShowVideoLoader(false)
      return
    }

    const timeout = window.setTimeout(
      () => setShowVideoLoader(true),
      VIDEO_LOADING_INDICATOR_DELAY
    )
    return () => window.clearTimeout(timeout)
  }, [isOpen, currentStory?.id, isPaused, isVideoLoading])

  useEffect(() => {
    if (!isOpen || !storyLink?.url) {
      setLinkPreview(null)
      setLinkPreviewLoading(false)
      return
    }

    const stored = currentStory?.link_preview
    if (stored?.data && stored.url === storyLink.url) {
      setLinkPreview(stored.data)
      setLinkPreviewLoading(false)
      return
    }

    let cancelled = false
    setLinkPreviewLoading(true)

    apiClient
      .get<LinkPreviewData>('/api/link-preview', { url: storyLink.url }, { bypassCache: false })
      .then((data) => {
        if (!cancelled) setLinkPreview(data)
      })
      .catch(() => {
        if (!cancelled) setLinkPreview(null)
      })
      .finally(() => {
        if (!cancelled) setLinkPreviewLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [isOpen, storyLink?.url, currentStory?.link_preview])

  useEffect(() => {
    const videoNeedsPlayback = currentStory?.media_type === 'video' && Boolean(currentStory.media_url)
    if (!isOpen || !currentStory || isPaused || (videoNeedsPlayback && !isVideoPlaying)) {
      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current)
      if (isPaused || videoNeedsPlayback) {
        progressAtPauseRef.current = progressRef.current
      }
      return
    }

    const resumeFrom = progressAtPauseRef.current
    progressStartedAtRef.current = Date.now() - (resumeFrom / 100) * storyDuration.current

    progressIntervalRef.current = setInterval(() => {
      const duration = storyDuration.current
      const elapsed = Date.now() - progressStartedAtRef.current
      const newProgress = Math.min((elapsed / duration) * 100, 100)
      progressRef.current = newProgress
      setProgress(newProgress)
      if (newProgress >= 100) {
        progressAtPauseRef.current = 0
        progressRef.current = 0
        goToNext()
      }
    }, 50)

    return () => {
      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current)
    }
  }, [isOpen, currentStory, isPaused, isVideoPlaying, currentIndex, goToNext])

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      const actions: Record<string, () => void> = {
        ArrowLeft: goToPrev,
        ArrowRight: goToNext,
        ' ': () => { e.preventDefault(); togglePause() },
        Escape: onClose,
        m: toggleMute
      }
      actions[e.key]?.()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, goToPrev, goToNext, togglePause, onClose, toggleMute])

  useEffect(() => {
    const syncMedia = async (ref: HTMLVideoElement | HTMLAudioElement | null) => {
      if (!ref) return
      ref.muted = isMuted
      if (isPaused) {
        ref.pause()
      } else {
        try {
          await ref.play()
        } catch {
          if (!isMuted) {
            ref.muted = true
            setIsMuted(true)
            ref.play().catch(() => {})
          }
        }
      }
    }
    syncMedia(videoRef.current)
    syncMedia(audioRef.current)
  }, [currentStory?.id, currentStreamUrl, isMuted, isOpen, isPaused])

  useEffect(() => {
    if (showReplies) {
      setIsPaused(true)
      setTimeout(() => repliesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100)
    }
  }, [showReplies, replies.length])

  useEffect(() => {
    if (!showReplies) return

    const sheet = repliesSheetRef.current
    if (!sheet) return

    const updateHeight = () => setRepliesSheetHeight(sheet.getBoundingClientRect().height)
    updateHeight()
    const observer = new ResizeObserver(updateHeight)
    observer.observe(sheet)
    return () => observer.disconnect()
  }, [showReplies, replies.length, isOwnStory])

  useEffect(() => {
    if (!isOpen) return

    const footer = storyFooterRef.current
    if (!footer) return

    const observer = new ResizeObserver(() => {
      const height = footer.getBoundingClientRect().height
      setStoryFooterHeight((current) => current === height ? current : height)
    })
    observer.observe(footer)
    return () => observer.disconnect()
  }, [isOpen, currentStory?.id, replyCount, replies.length, isOwnStory])

  const loadRepliesIfNeeded = useCallback(async () => {
    if (!currentStory || repliesLoadedFor === currentStory.id) return
    try {
      const fetchedReplies = await getStoryReplies(currentStory.id)
      setReplies(fetchedReplies)
      setReplyCount(fetchedReplies.length)
      setRepliesLoadedFor(currentStory.id)
    } catch (error) {
      console.error('Error loading story replies:', error)
    }
  }, [currentStory, repliesLoadedFor])

  const loadStoryReactions = useCallback(async () => {
    if (!currentStory || !isOwnStory) return
    setIsLoadingReactions(true)
    setReactionsError(null)
    try {
      setStoryReactions(await getStoryReactions(currentStory.id))
    } catch (error) {
      console.error('Error loading story reactions:', error)
      setReactionsError('Could not load reactions. Please try again.')
    } finally {
      setIsLoadingReactions(false)
    }
  }, [currentStory, isOwnStory])

  const ensureReactionStateLoaded = useCallback(async () => {
    if (!user || !currentStory) return activeReactionsRef.current
    if (reactionLoadedForRef.current === currentStory.id) return activeReactionsRef.current
    try {
      const reaction = await getUserStoryReaction(currentStory.id, user.id)
      const types = reaction?.reaction_types?.length
        ? reaction.reaction_types
        : parseStoryReactionTypes(reaction?.reaction_type)
      activeReactionsRef.current = types
      setActiveReactions(types)
      reactionLoadedForRef.current = currentStory.id
      return types
    } catch (error) {
      console.error('Error loading story reaction:', error)
      return activeReactionsRef.current
    }
  }, [user, currentStory])

  const handleQuickReaction = async (reactionType: string, button: HTMLElement) => {
    if (!user || !currentStory) return
    const reaction = QUICK_REACTIONS.find((item) => item.type === reactionType)
    if (reaction) floatingReactions.triggerReaction(reaction.emoji, button)

    reactionSaveChainRef.current = reactionSaveChainRef.current
      .catch(() => undefined)
      .then(async () => {
        const previous = [...activeReactionsRef.current]
        try {
          const current = await ensureReactionStateLoaded()
          const next = current.includes(reactionType)
            ? current.filter((type) => type !== reactionType)
            : [...current, reactionType]
          activeReactionsRef.current = next
          setActiveReactions(next)
          reactionLoadedForRef.current = currentStory.id

          if (next.length === 0) {
            await removeStoryReaction(currentStory.id, user.id)
          } else {
            await saveStoryReactions(currentStory.id, user.id, next)
          }
        } catch (error) {
          console.error('Error toggling reaction:', error)
          activeReactionsRef.current = previous
          setActiveReactions(previous)
        }
      })

    await reactionSaveChainRef.current
  }

  const handleSendReply = async () => {
    const content = replyText.trim()
    if (!user || !currentStory || !content || isSendingReplyRef.current) return

    isSendingReplyRef.current = true
    setIsSendingReply(true)
    try {
      const reply = await addStoryReply(currentStory.id, user.id, content)
      setReplies(prev => [...prev, reply])
      setRepliesLoadedFor(currentStory.id)
      setReplyCount(prev => prev + 1)
      setReplyText('')
      toast.success('Reply sent!')
    } catch (error) {
      console.error('Error sending reply:', error)
      toast.error('Failed to send reply')
    } finally {
      isSendingReplyRef.current = false
      setIsSendingReply(false)
    }
  }

  const handleDelete = async () => {
    if (!currentStory || !isOwnStory) return
    setIsDeleting(true)
    try {
      await deleteStory(currentStory.id)
      window.dispatchEvent(new CustomEvent('story-deleted', { detail: currentStory.id }))
      toast.success('Story deleted')
      if (stories.length === 1) {
        onClose()
      } else {
        setCurrentIndex((index) => (index >= stories.length - 1 ? index - 1 : index))
      }
    } catch (error) {
      console.error('Error deleting story:', error)
      toast.error('Failed to delete story')
    } finally {
      setIsDeleting(false)
      setShowMenu(false)
    }
  }

  const stopPropagation = (e: React.MouseEvent) => e.stopPropagation()

  const toggleRepliesSheet = useCallback(() => {
    if (showReplies) {
      setActiveSheet(null)
      setIsPaused(wasPausedBeforeSheetRef.current)
      return
    }

    if (!showViewers) wasPausedBeforeSheetRef.current = isPaused
    setActiveSheet('replies')
    setIsPaused(true)
    loadRepliesIfNeeded()
  }, [isPaused, loadRepliesIfNeeded, showReplies, showViewers])

  const openViewersSheet = useCallback(() => {
    if (!showReplies && !showViewers) wasPausedBeforeSheetRef.current = isPaused
    setActiveSheet('viewers')
    setIsPaused(true)
    void loadStoryReactions()
  }, [isPaused, loadStoryReactions, showReplies, showViewers])

  const closeViewersSheet = useCallback(() => {
    setActiveSheet(null)
    setIsPaused(wasPausedBeforeSheetRef.current)
  }, [])

  if (!isOpen || !currentStory) return null

  const visibleReplyCount = repliesLoadedFor === currentStory.id ? replies.length : replyCount
  const displayText = storyLink ? storyLink.residualText : storyText
  const firstName = (currentStory.user_name || 'User').split(' ')[0]
  const viewedUserIds = new Set(storyViewers.map((viewer) => viewer.viewer_id))
  const storyActivity = [
    ...storyViewers.map((viewer) => ({
      id: viewer.id,
      userId: viewer.viewer_id,
      name: viewer.viewer_name || 'Unknown',
      avatar: viewer.viewer_avatar || '',
      viewedAt: viewer.viewed_at,
      reaction: storyReactions.find((item) => item.user_id === viewer.viewer_id),
    })),
    ...storyReactions
      .filter((reaction) => !viewedUserIds.has(reaction.user_id))
      .map((reaction) => ({
        id: `reaction-${reaction.id}`,
        userId: reaction.user_id,
        name: reaction.user_name || 'Unknown',
        avatar: reaction.user_avatar || '',
        viewedAt: null,
        reaction,
      })),
  ]
  const storyCanvasColor =
    currentStory.background_color ||
    (isLinkStory || isTextStory ? '#FFFFFF' : '#000000')
  const lightCanvas = (isLinkStory || isTextStory) && isLightStoryBackground(storyCanvasColor)
  // Text/link stories use the solid color the user picked - do not overlay auto gradients
  const canvasBgStyle =
    isLinkStory || isTextStory
      ? { backgroundColor: storyCanvasColor }
      : undefined
  const chromeText = lightCanvas ? 'text-neutral-900' : 'text-white'
  const chromeMuted = lightCanvas ? 'text-neutral-900/55' : 'text-white/70'
  const chromeBarTrack = lightCanvas ? 'bg-black/20' : 'bg-white/30'
  const chromeBarFill = lightCanvas ? 'bg-neutral-900' : 'bg-white'
  const chromeBtn = lightCanvas
    ? 'bg-black/10 hover:bg-black/15 text-neutral-900'
    : 'bg-white/20 hover:bg-white/30 text-white'
  const chromeRing = lightCanvas ? 'ring-black/20' : 'ring-white/50'

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 p-3"
    >
      {currentIndex > 0 && (
        <button
          onClick={goToPrev}
          className="hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-50 w-12 h-12 rounded-full bg-black/35 hover:bg-black/50 items-center justify-center text-white transition-colors"
        >
          <ChevronLeft className="w-8 h-8" />
        </button>
      )}

      {currentIndex < stories.length - 1 && (
        <button
          onClick={goToNext}
          className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-50 w-12 h-12 rounded-full bg-black/35 hover:bg-black/50 items-center justify-center text-white transition-colors"
        >
          <ChevronRight className="w-8 h-8" />
        </button>
      )}

      <div
        className="relative aspect-[9/16] w-[min(600px,calc(100vw-24px),54dvh)] overflow-hidden rounded-2xl bg-black shadow-2xl"
        style={{ containerType: 'inline-size' }}
      >
        <div className="h-full w-full" style={{ backgroundColor: storyCanvasColor }}>
          <div
            ref={storyReactionContainerRef}
            className="relative h-full w-full overflow-hidden"
            onClick={handleStoryPlaybackClick}
          >
            {isLinkStory && storyLink ? (
              <div
                className="absolute inset-0 flex flex-col items-center justify-center px-5 sm:px-8"
                style={canvasBgStyle}
              >
                {storyLink.residualText ? (
                  <p
                    className="noto-color-emoji-regular mb-4 max-w-[85%] px-2 text-center text-lg font-semibold leading-relaxed sm:text-xl"
                    style={{
                      color: currentStory.text_color || textOverlay?.color || (lightCanvas ? '#111827' : '#FFFFFF'),
                    }}
                  >
                    {storyLink.residualText}
                  </p>
                ) : null}
                <StoryLinkCard
                  url={storyLink.url}
                  domain={storyLink.domain}
                  fallbackTitle={storyLink.residualText}
                  fallbackAuthor={currentStory.user_name}
                  preview={linkPreview}
                  loading={linkPreviewLoading}
                  onOpen={() => openStoryLink(storyLink.url)}
                />
              </div>
            ) : isTextStory ? (
              <div
                className="absolute inset-0 flex items-center justify-center"
                style={canvasBgStyle}
              >
                {displayText && (
                  <div
                    className="noto-color-emoji-regular max-w-[85%] px-4 py-3 rounded-lg"
                    style={{
                      fontSize: `${textOverlay?.fontSize || 24}px`,
                      fontFamily: textOverlay?.fontFamily || 'ui-sans-serif, system-ui, sans-serif',
                      color: currentStory.text_color || textOverlay?.color || (lightCanvas ? '#111827' : '#FFFFFF'),
                      backgroundColor: textOverlay?.backgroundColor || 'transparent',
                      textAlign: textOverlay?.align || 'center',
                      fontWeight: textOverlay?.isBold ? 'bold' : 'normal'
                    }}
                  >
                    {displayText}
                  </div>
                )}
              </div>
            ) : currentStory.media_type === 'video' && currentStreamUrl ? (
              <>
                <video
                  ref={videoRef}
                  src={isHlsUrl(currentStreamUrl) ? undefined : currentStreamUrl}
                  poster={storyThumbnail || undefined}
                  className="absolute inset-0 w-full h-full object-contain"
                  autoPlay
                  loop
                  muted={isMuted}
                  playsInline
                  preload={resolveVideoPreload('story', { isActive: true })}
                  onLoadedMetadata={(event) => {
                    const duration = event.currentTarget.duration
                    if (!Number.isFinite(duration) || duration <= 0) return
                    const durationMs = Math.min(duration, 60) * 1000
                    storyDuration.current = durationMs
                    progressStartedAtRef.current = Date.now() - (progressRef.current / 100) * durationMs
                  }}
                  onCanPlay={(event) => {
                    const video = event.currentTarget
                    if (isPaused || !video.paused) return
                    void video.play().catch((error: unknown) => {
                      console.warn('Story video playback could not start:', error)
                    })
                  }}
                  onPlaying={() => {
                    videoRetryRef.current = 0
                    setIsVideoPlaying(true)
                    setIsVideoLoading(false)
                    setShowVideoLoader(false)
                  }}
                  onWaiting={() => {
                    setIsVideoPlaying(false)
                    setIsVideoLoading(true)
                  }}
                  onStalled={() => {
                    setIsVideoPlaying(false)
                    setIsVideoLoading(true)
                  }}
                  onPause={() => setIsVideoPlaying(false)}
                  onError={() => {
                    setIsVideoPlaying(false)
                    setIsVideoLoading(true)
                    const video = videoRef.current
                    if (
                      !video ||
                      (isHlsUrl(currentStreamUrl) && !canPlayHlsNatively(video)) ||
                      videoRetryRef.current >= 12
                    ) return
                    videoRetryRef.current += 1
                    void retryVideoLoad(video, {
                      maxAttempts: 1,
                      baseDelayMs: Math.min(videoRetryRef.current * 1000, 5000),
                    })
                  }}
                />
                {showVideoLoader && !isPaused && (
                  <div
                    role="status"
                    aria-label="Preparing video"
                    className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                  >
                    <div className="flex items-center gap-2 rounded-full bg-black/60 px-4 py-2 text-sm font-medium text-white shadow-lg backdrop-blur-sm">
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      <span>Preparing video...</span>
                    </div>
                  </div>
                )}
              </>
            ) : currentStory.media_type === 'video' ? (
              <div className="absolute inset-0 flex items-center justify-center bg-black text-sm text-white/70">
                Video unavailable
              </div>
            ) : (
              <img
                src={currentStory.media_url ?? undefined}
                alt="Story"
                className="absolute inset-0 w-full h-full object-contain"
              />
            )}

            {!isTextStory && hasMediaStickerOverlay && (
              <div className="pointer-events-none absolute inset-0 z-10">
                {textOverlay.stickers.map((sticker: { emoji?: string; x?: number; y?: number; size?: number }, index: number) => {
                  if (typeof sticker.emoji !== 'string') return null
                  const x = Math.max(0, Math.min(1, Number(sticker.x) || 0))
                  const y = Math.max(0, Math.min(1, Number(sticker.y) || 0))
                  const size = Math.max(0.06, Math.min(0.3, Number(sticker.size) || 0.12))
                  return (
                    <span
                      key={`${sticker.emoji}-${index}`}
                      className="noto-color-emoji-regular absolute -translate-x-1/2 -translate-y-1/2 drop-shadow"
                      style={{
                        left: `${x * 100}%`,
                        top: `${y * 100}%`,
                        fontSize: `clamp(20px, ${size * 100}cqw, 150px)`,
                      }}
                    >
                      {sticker.emoji}
                    </span>
                  )
                })}
              </div>
            )}

            <div
              className={`absolute inset-0 pointer-events-none ${
                isLinkStory || isTextStory
                  ? lightCanvas
                    ? 'bg-gradient-to-b from-black/[0.06] via-transparent to-black/[0.08]'
                    : 'bg-gradient-to-b from-black/20 via-transparent to-black/30'
                  : 'bg-gradient-to-b from-black/40 via-transparent to-black/60'
              }`}
            />

            {floatingReactions.layer}

            <div className="absolute top-2 md:top-3 left-2 md:left-3 right-2 md:right-3 z-20 flex gap-0.5 md:gap-1">
              {stories.map((_, idx) => (
                <div key={idx} className={`relative flex-1 h-[2px] md:h-0.5 rounded-full overflow-hidden ${chromeBarTrack}`}>
                  <div
                    className={`h-full rounded-full transition-all duration-100 ${chromeBarFill}`}
                    style={{ width: idx < currentIndex ? '100%' : idx === currentIndex ? `${progress}%` : '0%' }}
                  />
                </div>
              ))}
            </div>

            <div className="absolute top-5 md:top-8 left-2 md:left-3 right-2 md:right-3 z-20 flex items-center justify-between">
              <div className="flex items-center gap-2 md:gap-3">
                <UserAvatar
                  name={currentStory.user_name}
                  imageUrl={currentStory.user_avatar}
                  className={`h-8 w-8 md:h-10 md:w-10 text-xs md:text-sm ring-2 ${chromeRing}`}
                />
                <div>
                  <p className={`${chromeText} font-semibold text-xs md:text-sm drop-shadow-sm`}>{currentStory.user_name}</p>
                  <p className={`${chromeMuted} text-[10px] md:text-xs`}>{formatStoryRelativeTime(currentStory.created_at)}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 md:gap-2">
                {isPaused && (
                  <div className={`w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center ${chromeBtn}`}>
                    <Pause className="w-3.5 h-3.5 md:w-4 md:h-4" />
                  </div>
                )}

                {currentStory.media_type === 'video' && (
                  <button
                    onClick={(e) => { stopPropagation(e); toggleMute() }}
                    className={`w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center transition-colors ${chromeBtn}`}
                  >
                    {isMuted ? <VolumeX className="w-3.5 h-3.5 md:w-4 md:h-4" /> : <Volume2 className="w-3.5 h-3.5 md:w-4 md:h-4" />}
                  </button>
                )}

                {isOwnStory && (
                  <div className="relative">
                    <button
                      onClick={(e) => { stopPropagation(e); setShowMenu(!showMenu) }}
                      className={`w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center transition-colors ${chromeBtn}`}
                    >
                      <MoreHorizontal className="w-3.5 h-3.5 md:w-4 md:h-4" />
                    </button>
                    {showMenu && (
                      <div className="absolute top-10 right-0 bg-gray-800 rounded-lg shadow-xl overflow-hidden min-w-[150px]">
                        <button
                          onClick={(e) => { stopPropagation(e); handleDelete() }}
                          disabled={isDeleting}
                          className="w-full px-4 py-3 text-left text-red-400 hover:bg-gray-700 flex items-center gap-2 text-sm"
                        >
                          <Trash2 className="w-4 h-4" />
                          {isDeleting ? 'Deleting...' : 'Delete Story'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

              </div>
            </div>

            {(storyLink ? storyLink.residualText : currentStory.caption) && !textOverlay?.captionBaked && !isTextStory && !isLinkStory && (
              <div
                className="absolute left-2 right-2 z-20 rounded-lg  bg-black/25 px-3 py-1 shadow-lg backdrop-blur-xl transition-[bottom] duration-300 md:left-3 md:right-3"
                style={{
                  bottom: showReplies && repliesSheetHeight > 0
                    ? `${Math.max(repliesSheetHeight, storyFooterHeight) + (storyLink ? 108 : 12)}px`
                    : `max(10%, ${storyFooterHeight + (storyLink ? 108 : 12)}px)`,
                }}
              >
                <p className="line-clamp-3 text-xs text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] md:text-sm">
                  {storyLink ? storyLink.residualText : currentStory.caption}
                </p>
              </div>
            )}

            {!isLinkStory && storyLink && (
              <div className="absolute bottom-28 left-0 right-0 z-20 flex justify-center px-3">
                <LinkPreviewCard
                  url={storyLink.url}
                  preview={linkPreview}
                  loading={linkPreviewLoading}
                  variant="story"
                  className="w-full max-w-[min(360px,92vw)]"
                />
              </div>
            )}

            {currentStory.music_url && !isLinkStory && (
              <div className="absolute bottom-28 left-2 md:left-3 right-2 md:right-3 z-20">
                <div className="flex items-center gap-2 bg-black/30 backdrop-blur-sm rounded-full px-2.5 md:px-3 py-1.5 md:py-2">
                  <div className="w-5 h-5 md:w-6 md:h-6 rounded-full bg-white/20 flex items-center justify-center animate-spin-slow">
                    <Music className="w-2.5 h-2.5 md:w-3 md:h-3 text-white" />
                  </div>
                  <p className="text-white text-[10px] md:text-xs font-medium truncate flex-1">
                    {currentStory.music_title} {currentStory.music_artist && `• ${currentStory.music_artist}`}
                  </p>
                </div>
                <audio ref={audioRef} src={currentStory.music_url} loop autoPlay muted={isMuted} />
              </div>
            )}

            <div ref={storyFooterRef} className="absolute bottom-3 md:bottom-4 left-3 md:left-4 right-3 md:right-4 z-20 pb-safe">
              {!isOwnStory ? (
                <div className="space-y-2.5">
                  <div className="flex h-10 items-center justify-center gap-5">
                    {QUICK_REACTIONS.map((reaction) => {
                      const selected = activeReactions.includes(reaction.type)
                      return (
                        <button
                          key={reaction.type}
                          type="button"
                          onClick={(e) => {
                            stopPropagation(e)
                            void handleQuickReaction(reaction.type, e.currentTarget)
                          }}
                          aria-pressed={selected}
                          className={`noto-color-emoji-regular flex h-10 w-8 items-center justify-center text-[22px] leading-none transition-transform ${
                            selected
                              ? 'scale-110 drop-shadow-[0_0_8px_rgba(255,255,255,0.45)]'
                              : 'opacity-90 hover:scale-110'
                          }`}
                          aria-label={`React with ${reaction.emoji}`}
                        >
                          {reaction.emoji}
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex-1 relative">
                      <input
                        type="text"
                        value={replyText}
                        aria-label={`Reply to ${firstName}`}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') handleSendReply() }}
                        onClick={stopPropagation}
                        onFocus={() => setIsPaused(true)}
                        onBlur={() => { if (!showReplies) setIsPaused(false) }}
                        placeholder={`Reply to ${firstName}...`}
                        className="noto-color-emoji-regular w-full bg-black/45 border border-white/10 rounded-full px-4 py-2.5 text-white text-sm placeholder:text-white/45 focus:outline-none focus:border-white/25 transition-colors"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label="Send reply"
                      onClick={(e) => { stopPropagation(e); handleSendReply() }}
                      disabled={!replyText.trim() || isSendingReply}
                      className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center transition-all ${
                        replyText.trim() && !isSendingReply
                          ? 'bg-primary-500 text-white hover:bg-primary-600 shadow-lg shadow-primary-500/30'
                          : 'bg-primary-500/40 text-white/50'
                      }`}
                    >
                      {isSendingReply
                        ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                        : <Send className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    aria-label={`View story viewers: ${viewCount} ${viewCount === 1 ? 'view' : 'views'}`}
                    aria-expanded={showViewers}
                    aria-controls="story-viewers-sheet"
                    onClick={(event) => {
                      stopPropagation(event)
                      if (showViewers) closeViewersSheet()
                      else openViewersSheet()
                    }}
                    className="flex items-center gap-2 rounded-full bg-black/40 px-3 py-2 text-white/90 transition-colors hover:bg-black/55"
                  >
                    <Eye className="h-4 w-4" />
                    <span className="text-sm font-semibold">
                      {viewCount} {viewCount === 1 ? 'view' : 'views'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { stopPropagation(e); toggleRepliesSheet() }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-all bg-black/40 hover:bg-black/50 text-white/80 ${
                      visibleReplyCount === 0 ? 'text-white/50' : ''
                    }`}
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span className="text-xs font-medium">
                      {visibleReplyCount > 0
                        ? `${visibleReplyCount} ${visibleReplyCount === 1 ? 'Reply' : 'Replies'}`
                        : 'View replies'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div
              className={`absolute inset-x-0 bottom-0 z-40 transition-transform duration-300 ease-out ${
                showReplies ? 'translate-y-0' : 'translate-y-full'
              }`}
              style={{ display: showReplies ? 'block' : 'none' }}
              onClick={stopPropagation}
            >
              <div id="story-replies-sheet" ref={repliesSheetRef} className="rounded-t-2xl border-t border-white/10 bg-black shadow-2xl backdrop-blur-xl md:rounded-t-3xl"
                style={{ maxHeight: '65%', height: 'auto' }}
              >
                <div className="flex justify-center pt-2.5 pb-1">
                  <div className="w-10 h-1 rounded-full bg-white/30" />
                </div>

                <div className="flex items-center justify-between px-4 pb-3 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="w-5 h-5 text-white/80" />
                    <h3 className="text-white font-semibold text-sm md:text-base">
                      Replies
                    </h3>
                    <span className="bg-white/15 text-white/80 text-[10px] md:text-xs font-medium px-2 py-0.5 rounded-full">
                      {visibleReplyCount}
                    </span>
                  </div>
                  <button
                    onClick={(e) => { stopPropagation(e); toggleRepliesSheet() }}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
                  >
                    <ChevronDown className="w-5 h-5" />
                  </button>
                </div>

                <div className="overflow-y-auto px-4 py-3 space-y-3" style={{ maxHeight: isOwnStory ? 'calc(65vh - 80px)' : 'calc(65vh - 140px)' }}>
                  {replies.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 text-white/40">
                      <MessageCircle className="w-10 h-10 mb-2" />
                      <p className="text-sm">No replies yet</p>
                    </div>
                  ) : (
                    replies.map((reply) => (
                      <div key={reply.id} className="flex items-start gap-2.5 group">
                        <UserAvatar
                          name={reply.author_name}
                          imageUrl={reply.author_avatar}
                          className="h-8 w-8 md:h-9 md:w-9 text-xs md:text-sm ring-1 ring-white/10"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="bg-white/10 rounded-2xl rounded-tl-md px-3.5 py-2.5">
                            <p className="text-white text-xs md:text-sm font-semibold leading-tight">{reply.author_name}</p>
                            <p className="noto-color-emoji-regular text-white/90 text-xs md:text-sm mt-0.5 break-words">{reply.content}</p>
                          </div>
                          <p className="text-white/40 text-[10px] md:text-xs mt-1 ml-2">
                            {reply.created_at ? formatStoryRelativeTime(reply.created_at) : ''}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={repliesEndRef} />
                </div>

                {!isOwnStory && (
                  <div className="px-4 py-3 border-t border-white/10">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={replyText}
                        aria-label={`Reply to ${firstName}`}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') handleSendReply() }}
                        onClick={stopPropagation}
                        placeholder={`Reply to ${firstName}...`}
                        className="noto-color-emoji-regular flex-1 bg-white/10 border border-white/20 rounded-full px-3 md:px-4 py-2 md:py-2.5 text-white text-xs md:text-sm placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-primary-500/50"
                      />
                      <button
                        type="button"
                        aria-label="Send reply"
                        onClick={(e) => { stopPropagation(e); handleSendReply() }}
                        disabled={!replyText.trim() || isSendingReply}
                        className={`w-9 h-9 md:w-10 md:h-10 rounded-full flex items-center justify-center transition-colors ${
                          replyText.trim() && !isSendingReply
                            ? 'bg-primary-500 text-white hover:bg-primary-600'
                            : 'bg-white/10 text-white/30'
                        }`}
                      >
                        {isSendingReply
                          ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                          : <Send className="w-4 h-4 md:h-5 md:w-5" />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div
              id="story-viewers-sheet"
              aria-hidden={!showViewers}
              className={`absolute inset-x-0 bottom-0 z-[45] transition-transform duration-300 ease-out ${
                showViewers ? 'translate-y-0' : 'translate-y-full'
              }`}
              style={{ display: showViewers ? 'block' : 'none' }}
              onClick={stopPropagation}
            >
              <div className="max-h-[65%] rounded-t-2xl border-t border-white/10 bg-black shadow-2xl backdrop-blur-xl md:rounded-t-3xl">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Eye className="h-5 w-5 text-white/80" />
                    <h3 className="whitespace-nowrap text-sm font-semibold text-white md:text-base">Viewers</h3>
                    <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium text-white/80 md:text-xs">
                      {viewCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Close viewers list"
                    onClick={closeViewersSheet}
                    tabIndex={showViewers ? 0 : -1}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                  >
                    <ChevronDown className="h-5 w-5" />
                  </button>
                </div>

                <div className="max-h-[calc(65dvh-120px)] overflow-y-auto px-4 py-3">
                  {storyActivity.length === 0 && isLoadingViewers ? (
                    <p className="py-6 text-center text-sm text-white/60">Loading viewers...</p>
                  ) : storyActivity.length === 0 && isLoadingReactions ? (
                    <p role="status" className="py-6 text-center text-sm text-white/60">Loading reactions...</p>
                  ) : storyActivity.length === 0 && viewersError ? (
                    <p role="alert" className="py-6 text-center text-sm text-rose-300">{viewersError}</p>
                  ) : storyActivity.length === 0 && reactionsError ? (
                    <p role="alert" className="py-6 text-center text-sm text-rose-300">{reactionsError}</p>
                  ) : storyActivity.length === 0 ? (
                    <p className="py-6 text-center text-sm text-white/60">No one has viewed this story yet.</p>
                  ) : (
                    <ul className="space-y-3">
                      {storyActivity.map((activity) => {
                        const reactionTypes = activity.reaction
                          ? (activity.reaction.reaction_types?.length
                              ? activity.reaction.reaction_types
                              : parseStoryReactionTypes(activity.reaction.reaction_type))
                          : []
                        const reactionEmojis = reactionTypes.map(
                          (type) => QUICK_REACTIONS.find((item) => item.type === type)?.emoji || type,
                        )
                        return (
                        <li key={activity.id} className="flex items-center gap-3">
                          <UserAvatar
                            name={activity.name}
                            imageUrl={activity.avatar}
                            className="h-10 w-10 shrink-0 text-xs ring-1 ring-white/15"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-white">
                              {activity.name}
                            </p>
                            <p className="text-xs text-white/50">
                              {activity.viewedAt && `Viewed ${formatStoryRelativeTime(activity.viewedAt)}`}
                            </p>
                          </div>
                          {reactionEmojis.length > 0 && (
                            <span
                              className="noto-color-emoji-regular flex h-9 min-w-9 shrink-0 items-center justify-center gap-0.5 rounded-full bg-white/10 px-2 text-lg"
                              aria-label={`${activity.name} reacted with ${reactionEmojis.join(' ')}`}
                              title={reactionTypes.join(', ')}
                            >
                              {reactionEmojis.join('')}
                            </span>
                          )}
                        </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            <div className="absolute inset-x-0 top-0 bottom-36 z-10 flex">
              <div className="w-1/3 h-full cursor-pointer" onClick={(e) => { stopPropagation(e); goToPrev() }} />
              <div className="w-1/3 h-full" />
              <div className="w-1/3 h-full cursor-pointer" onClick={(e) => { stopPropagation(e); goToNext() }} />
            </div>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close story"
        className="absolute right-4 top-4 z-50 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  )
}

export default StoryViewer
