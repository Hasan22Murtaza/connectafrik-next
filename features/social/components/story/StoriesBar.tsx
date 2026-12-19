'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Camera, ChevronLeft, ChevronRight, Play, Plus, Video } from '@/shared/icons'
import { getStoryRecommendations, getUserStories, Story } from '@/features/social/services/storiesService'
import { useAuth } from '@/contexts/AuthContext'
import { useProfile } from '@/shared/hooks/useProfile'
import UserAvatar from '@/shared/components/ui/UserAvatar'
import StreamVideo from '@/shared/components/ui/StreamVideo'
import { getStreamThumbnailUrl } from '@/shared/lib/mediaUrl'
import StoryViewer from './StoryViewer'
import CreateStoryModal from './CreateStoryModal'
import { ListFilter } from 'lucide-react'
import { extractStoryLink } from './storyLinkUtils'
import { useLinkPreview } from '@/shared/hooks/useLinkPreview'
import { isVideoPreview, looksLikeUrl, platformDisplayName } from '@/shared/utils/linkPreview'

const parseTextOverlay = (overlay: string | object | null | undefined) => {
  if (!overlay) return null
  try {
    return typeof overlay === 'string' ? JSON.parse(overlay) : overlay
  } catch {
    return null
  }
}

const isTextStoryLike = (story: Story | null | undefined, textOverlay: any): boolean => {
  if (!story) return false
  if (typeof story.media_url === 'string' && story.media_url.startsWith('gradient:')) return true
  const hasMediaStickerOverlay = Boolean(story.media_url && Array.isArray(textOverlay?.stickers))
  if (Boolean(story.text_overlay) && !hasMediaStickerOverlay && !story.media_url) return true
  if (typeof story.background_gradient === 'string' && story.background_gradient.trim()) return true
  if (Array.isArray(story.background_gradient_colors) && story.background_gradient_colors.length >= 2) return true
  if (!story.media_url && Boolean(textOverlay?.text || story.caption || story.background_color)) return true
  return false
}

const StoryBarLinkPreview: React.FC<{
  text: string
  backgroundColor?: string | null
  textColor?: string | null
}> = ({ text, backgroundColor, textColor }) => {
  const link = extractStoryLink(text)
  const { preview, loading } = useLinkPreview(link?.url ?? null, { enabled: Boolean(link?.url) })
  const [imageFailed, setImageFailed] = useState(false)
  const image = !imageFailed ? preview?.image : null
  const title = preview?.title?.trim() && !looksLikeUrl(preview.title) ? preview.title.trim() : ''
  const label = title || (link ? platformDisplayName({
    platform: preview?.platform,
    siteName: preview?.siteName ?? null,
    domain: preview?.domain || link.domain,
    url: link.url,
  }) : '')
  const residual = link?.residualText || ''

  useEffect(() => {
    setImageFailed(false)
  }, [preview?.image, link?.url])

  if (!link) {
    return text ? (
      <p
        className="noto-color-emoji-regular text-center font-medium text-[10px] sm:text-xs line-clamp-4 sm:line-clamp-5 drop-shadow"
        style={{ color: textColor || '#FFFFFF' }}
      >
        {text}
      </p>
    ) : null
  }

  return (
    <div className="absolute inset-0" style={{ backgroundColor: backgroundColor || '#123b55' }}>
      {image ? (
        <img
          src={image}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
          onError={() => setImageFailed(true)}
        />
      ) : loading ? (
        <div className="absolute inset-0 animate-pulse bg-white/10" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center px-2">
          <span className="rounded-full bg-black/35 px-2 py-1 text-[10px] font-semibold text-white">
            {link.domain}
          </span>
        </div>
      )}
      {image && isVideoPreview(preview) ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-[10px] text-white">▶</span>
        </span>
      ) : null}
      {residual ? (
        <p
          className="noto-color-emoji-regular absolute inset-x-1.5 top-12 line-clamp-3 text-center text-[10px] font-medium drop-shadow sm:text-xs"
          style={{ color: textColor || '#FFFFFF' }}
        >
          {residual}
        </p>
      ) : null}
      <p className="absolute inset-x-1.5 bottom-8 line-clamp-1 text-center text-[9px] font-semibold leading-tight text-white drop-shadow sm:bottom-9 sm:text-[10px]">
        {label}
      </p>
    </div>
  )
}

interface StoryCardProps {
  story: Story
  onClick: () => void
  hasUnseenStory?: boolean
}

const PLACEHOLDER_NAMES = new Set(['Unknown', 'Unknown User'])

const storyAuthorName = (story: { user_name?: string | null; username?: string | null }) => {
  const name = story.user_name?.trim()
  if (name && !PLACEHOLDER_NAMES.has(name)) return name
  return story.username?.trim() || name || 'Unknown'
}

const StoryCard: React.FC<StoryCardProps> = React.memo(({ story, onClick, hasUnseenStory = true }) => {
  const displayName = storyAuthorName(story)
  const displayAvatar = story.profile_picture_url || story.user_avatar || ''
  const textOverlay = parseTextOverlay(story.text_overlay)
  const isTextStory = isTextStoryLike(story, textOverlay)
  const storyText = (textOverlay?.text || story.caption || '').trim()
  const storyTextColor = story.text_color || textOverlay?.color || '#FFFFFF'
  const isVideo = story.media_type === 'video' && !isTextStory
  const videoThumbnail = story.thumbnail_url
    || (typeof textOverlay?.thumbnailUrl === 'string' ? textOverlay.thumbnailUrl : null)
    || getStreamThumbnailUrl(story.media_url)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [thumbnailFailedFor, setThumbnailFailedFor] = useState<string | null>(null)
  const [videoFailedFor, setVideoFailedFor] = useState<string | null>(null)
  const previewKey = `${story.id}:${story.media_url || ''}`
  const thumbnailFailed = thumbnailFailedFor === previewKey
  const videoFailed = videoFailedFor === previewKey

  const handleMouseEnter = useCallback(() => {
    if (isVideo && videoRef.current) {
      videoRef.current.play().catch(() => { })
    }
  }, [isVideo])

  const handleMouseLeave = useCallback(() => {
    if (isVideo && videoRef.current) {
      videoRef.current.pause()
      videoRef.current.currentTime = 0.5
    }
  }, [isVideo])

  return (
    <button
      onClick={onClick}
      className="flex-shrink-0 w-[90px] sm:w-[112px] group"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="relative w-[90px] sm:w-[112px] h-[170px] sm:h-[180px] rounded-[22px] overflow-hidden shadow-md hover:shadow-lg transition-shadow cursor-pointer">
        {isTextStory ? (
          extractStoryLink(storyText) ? (
            <StoryBarLinkPreview
              text={storyText}
              backgroundColor={story.background_color}
              textColor={storyTextColor}
            />
          ) : (
            <div
              className="absolute inset-0 flex items-center justify-center p-2 sm:p-3"
              style={{ backgroundColor: story.background_color || '#2563eb' }}
            >
              {storyText && (
                <p
                  className="noto-color-emoji-regular text-center font-medium text-[10px] sm:text-xs line-clamp-4 sm:line-clamp-5 drop-shadow"
                  style={{ color: storyTextColor }}
                >
                  {storyText}
                </p>
              )}
            </div>
          )
        ) : isVideo && story.media_url ? (
          videoThumbnail && !thumbnailFailed ? (
            <img
              src={videoThumbnail}
              alt=""
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
              onError={() => setThumbnailFailedFor(previewKey)}
            />
          ) : videoFailed ? (
            <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950">
              <Play className="h-8 w-8 text-white/70" />
            </div>
          ) : (
            <StreamVideo
              ref={videoRef}
              src={story.media_url}
              muted
              loop
              surface="preview"
              preload="metadata"
              onLoadedData={(e) => {
                const video = e.currentTarget
                video.currentTime = 0.5
              }}
              onError={() => setVideoFailedFor(previewKey)}
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          )
        ) : story.media_url ? (
          thumbnailFailed ? (
            <div className="absolute inset-0 bg-gradient-to-br from-slate-700 to-slate-950" />
          ) : (
            <img
              src={story.media_url}
              alt=""
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
              onError={() => setThumbnailFailedFor(previewKey)}
            />
          )
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-gray-400 to-gray-600" />
        )}

        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/60" />

        {story.media_type === 'video' && !isTextStory && (
          <div className="absolute top-1.5 sm:top-2 right-1.5 sm:right-2 z-10">
            <div className="w-5 h-5 sm:w-6 sm:h-6 bg-black/50 rounded-full flex items-center justify-center backdrop-blur-sm">
              <Play className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-white fill-white" />
            </div>
          </div>
        )}

        <div className="absolute top-2 sm:top-3 left-2 sm:left-3 z-10">
          <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full p-[2px] sm:p-[2.5px] ${hasUnseenStory ? 'bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600' : 'bg-gray-400'}`}>
            <div className="w-full h-full rounded-full bg-surface p-[1.5px] sm:p-[2px]">
              {displayAvatar ? (
                <img src={displayAvatar} alt={displayName} className="w-full h-full rounded-full object-cover" loading="lazy" />
              ) : (
                <div className="w-full h-full rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                  <span className="text-white font-bold text-xs sm:text-sm">{displayName.charAt(0).toUpperCase()}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {story.music_url && (
          <div className="absolute top-2 sm:top-3 right-2 sm:right-3 z-10">
            <div className="w-5 h-5 sm:w-6 sm:h-6 bg-purple-500/80 rounded-full flex items-center justify-center backdrop-blur-sm animate-pulse">
              <span className="text-white text-[10px] sm:text-xs">♪</span>
            </div>
          </div>
        )}

        <div className="absolute bottom-2 sm:bottom-3 left-1.5 sm:left-2 right-1.5 sm:right-2 z-10">
          <p className="text-white text-[10px] sm:text-xs font-semibold truncate drop-shadow-lg">{displayName}</p>
        </div>
      </div>
    </button>
  )
})

StoryCard.displayName = 'StoryCard'

interface CreateStoryCardProps {
  userStories: Story[]
  profile: any
  user: any
  uploadStatus: { progress: number | null } | null
  onCreate: () => void
  onView: () => void
  onTextCreate: () => void
}

const StoryUploadProgressRing: React.FC<{ progress: number | null }> = ({ progress }) => (
  <svg
    viewBox="0 0 44 44"
    role="img"
    aria-label={progress === null ? 'Uploading story' : `Uploading story: ${Math.round(progress)} percent`}
    className={`pointer-events-none absolute -inset-1 h-[calc(100%+8px)] w-[calc(100%+8px)] ${progress === null ? 'animate-spin' : ''}`}
  >
    <circle cx="22" cy="22" r="19" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="3" />
    <circle
      cx="22"
      cy="22"
      r="19"
      fill="none"
      stroke="#ff6900"
      strokeWidth="3"
      strokeLinecap="round"
      strokeDasharray={progress === null ? '28 100' : `${(2 * Math.PI * 19).toFixed(2)}`}
      strokeDashoffset={progress === null ? 0 : (2 * Math.PI * 19 * (1 - progress / 100)).toFixed(2)}
      transform="rotate(-90 22 22)"
      style={{ transition: 'stroke-dashoffset 300ms ease-out' }}
    />
  </svg>
)

const StoryUploadPercentage: React.FC<{ progress: number | null }> = ({ progress }) => (
  progress === null ? null : (
    <span className="absolute inset-0 flex items-center justify-center">
      <span className="rounded-full bg-black/70 px-1 py-0.5 text-[8px] font-bold leading-none text-white shadow">
        {Math.round(progress)}%
      </span>
    </span>
  )
)

const CreateStoryCard: React.FC<CreateStoryCardProps> = React.memo(({ userStories, profile, user, uploadStatus, onView, onCreate, onTextCreate }) => {
  const hasStories = userStories.length > 0
  const latestStory = userStories[0]
  const avatarUrl = profile?.avatar_url || user?.user_metadata?.avatar_url
  const userName = profile?.full_name || user?.user_metadata?.full_name || 'You'
  const latestStoryTextOverlay = parseTextOverlay(latestStory?.text_overlay)
  const isTextStory = isTextStoryLike(latestStory, latestStoryTextOverlay)
  const latestStoryText = (latestStoryTextOverlay?.text || latestStory?.caption || '').trim()
  const latestStoryTextColor = latestStory?.text_color || latestStoryTextOverlay?.color || '#FFFFFF'
  const isVideo = latestStory?.media_type === 'video' && !isTextStory
  const videoThumbnail = latestStory?.thumbnail_url
    || (typeof latestStoryTextOverlay?.thumbnailUrl === 'string' ? latestStoryTextOverlay.thumbnailUrl : null)
    || getStreamThumbnailUrl(latestStory?.media_url)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [thumbnailFailedFor, setThumbnailFailedFor] = useState<string | null>(null)
  const [videoFailedFor, setVideoFailedFor] = useState<string | null>(null)
  const previewKey = `${latestStory?.id || ''}:${latestStory?.media_url || ''}`
  const thumbnailFailed = thumbnailFailedFor === previewKey
  const videoFailed = videoFailedFor === previewKey

  const handleMouseEnter = useCallback(() => {
    if (isVideo && videoRef.current) {
      videoRef.current.play().catch(() => { })
    }
  }, [isVideo])

  const handleMouseLeave = useCallback(() => {
    if (isVideo && videoRef.current) {
      videoRef.current.pause()
      videoRef.current.currentTime = 0.5
    }
  }, [isVideo])

  if (hasStories) {
    return (
      <div
        className="flex-shrink-0 w-[90px] sm:w-[112px]"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <div className="relative w-[90px] sm:w-[112px] h-[160px] sm:h-[180px] rounded-[22px] overflow-hidden  hover:shadow-lg transition-shadow">
          <button onClick={onView} className="absolute inset-0 cursor-pointer">
            {isTextStory ? (
              extractStoryLink(latestStoryText) ? (
                <StoryBarLinkPreview
                  text={latestStoryText}
                  backgroundColor={latestStory.background_color}
                  textColor={latestStoryTextColor}
                />
              ) : (
                <div
                  className="relative flex h-full w-full items-center justify-center p-2"
                  style={{ backgroundColor: latestStory.background_color || '#2563eb' }}
                >
                  {latestStoryText && (
                    <p
                      className="noto-color-emoji-regular line-clamp-5 text-center text-[10px] font-medium drop-shadow sm:text-xs"
                      style={{ color: latestStoryTextColor }}
                    >
                      {latestStoryText}
                    </p>
                  )}
                </div>
              )
            ) : isVideo && latestStory.media_url ? (
              videoThumbnail && !thumbnailFailed ? (
                <img
                  src={videoThumbnail}
                  alt=""
                  className="w-full h-full object-cover"
                  loading="lazy"
                  onError={() => setThumbnailFailedFor(previewKey)}
                />
              ) : videoFailed ? (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950">
                  <Play className="h-8 w-8 text-white/70" />
                </div>
              ) : (
                <StreamVideo
                  ref={videoRef}
                  src={latestStory.media_url}
                  muted
                  loop
                  surface="preview"
                  preload="metadata"
                  onLoadedData={(e) => {
                    const video = e.currentTarget
                    video.currentTime = 0.5
                  }}
                  onError={() => setVideoFailedFor(previewKey)}
                  className="w-full h-full object-cover"
                />
              )
            ) : latestStory.media_url ? (
              thumbnailFailed ? (
                <div className="h-full w-full bg-gradient-to-br from-slate-700 to-slate-950" />
              ) : (
                <img
                  src={latestStory.media_url}
                  alt=""
                  className="w-full h-full object-cover"
                  loading="lazy"
                  onError={() => setThumbnailFailedFor(previewKey)}
                />
              )
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-primary-400 to-primary-600" />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/60" />
          </button>

          <div className="absolute top-2 sm:top-3 left-2 sm:left-3 z-10 pointer-events-none">
            <div className="relative w-8 h-8 sm:w-10 sm:h-10">
              <div className="w-full h-full rounded-full p-[2px] sm:p-[2.5px] bg-primary-500">
                <div className="w-full h-full rounded-full bg-surface p-[1.5px] sm:p-[2px]">
                  <UserAvatar name={userName} imageUrl={avatarUrl} alt="Your profile" className="h-full w-full text-xs sm:text-sm" />
                </div>
              </div>
              {uploadStatus && (
                <>
                  <StoryUploadProgressRing progress={uploadStatus.progress} />
                  <StoryUploadPercentage progress={uploadStatus.progress} />
                </>
              )}
            </div>
          </div>

          {!uploadStatus && (
            <button
              type="button"
              onClick={onCreate}
              className="absolute top-1.5 sm:top-2 right-1.5 sm:right-2 z-20 w-6 h-6 sm:w-7 sm:h-7 bg-primary-500 hover:bg-primary-600 rounded-full flex items-center justify-center border-2 border-white shadow-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
            </button>
          )}

          <div className="absolute bottom-2 sm:bottom-3 left-1.5 sm:left-2 right-1.5 sm:right-2 z-10 pointer-events-none">
            <p className="text-white text-[10px] sm:text-xs font-semibold truncate drop-shadow-lg">
              {uploadStatus ? 'Uploading story...' : 'Your story'}
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-shrink-0 w-[116px] sm:w-[128px]">
      <div className="relative h-[170px] sm:h-[180px] rounded-[22px] overflow-hidden bg-surface border border-border-subtle shadow-sm">
        <button type="button" onClick={hasStories ? onView : undefined} className="absolute inset-x-0 top-0 h-[136px] sm:h-[148px] text-left">
          <div className="absolute inset-x-0 top-0 h-[96px] sm:h-[108px]" />
          <div className="absolute top-3 sm:top-4 left-1/2 -translate-x-1/2">
            <div className="relative w-[54px] h-[54px] sm:w-[60px] sm:h-[60px] rounded-full p-[3px] bg-white shadow-sm">
              <UserAvatar name={userName} imageUrl={avatarUrl} className="h-full w-full text-lg" />
              {uploadStatus && (
                <>
                  <StoryUploadProgressRing progress={uploadStatus.progress} />
                  <StoryUploadPercentage progress={uploadStatus.progress} />
                </>
              )}
            </div>
          </div>
          {!uploadStatus && (
            <div className="absolute top-[48px] right-7 w-6 h-6 rounded-full bg-[#ff6900] border-2 border-white flex items-center justify-center shadow-sm">
              <Plus className="w-3.5 h-3.5 text-white" />
            </div>
          )}
          <p className="absolute top-[85px]  inset-x-0 text-center text-[12px] sm:text-[13px] font-semibold text-content">
            {uploadStatus ? 'Uploading story...' : hasStories ? 'Your story' : '+ Add Story'}
          </p>
        </button>

        <div className="absolute bottom-2.5 left-2.5 right-2.5 h-9 rounded-full bg-surface-secondary flex items-center justify-around ">
          <button type="button" aria-label="Add photo story" title="Add photo story" onClick={onCreate} disabled={Boolean(uploadStatus)} className="rounded-full p-1.5 text-content-secondary transition-colors hover:bg-surface-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-50">
            <Camera className="w-[17px] h-[17px]" />
          </button>
          <button type="button" aria-label="Add video story" title="Add video story" onClick={onCreate} disabled={Boolean(uploadStatus)} className="rounded-full p-1.5 text-content-secondary transition-colors hover:bg-surface-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-50">
            <Video className="w-[17px] h-[17px]" />
          </button>
          <button type="button" aria-label="Write text story" title="Write text story" onClick={onTextCreate} disabled={Boolean(uploadStatus)} className="rounded-full p-1.5 text-content-secondary transition-colors hover:bg-surface-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-50">
            <ListFilter className="w-[17px] h-[17px]" />
          </button>
        </div>

      </div>
    </div>
  )
})
CreateStoryCard.displayName = 'CreateStoryCard'
const LoadingSkeleton: React.FC = React.memo(() => (
  <div className="bg-surface rounded-xl ">
    <div className="flex gap-1.5 sm:gap-2 overflow-hidden">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex-shrink-0 w-[90px] sm:w-[112px] h-[160px] sm:h-[180px] bg-surface-tertiary rounded-xl animate-shimmer" />
      ))}
    </div>
  </div>
))

LoadingSkeleton.displayName = 'LoadingSkeleton'

const StoriesBar: React.FC = () => {
  const { user } = useAuth()
  const { profile } = useProfile()
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const hasLoadedOnce = useRef(false)

  const [stories, setStories] = useState<Story[]>([])
  const [userOwnStories, setUserOwnStories] = useState<Story[]>([])
  const [storiesByUser, setStoriesByUser] = useState<Record<string, Story[]>>({})
  const [loading, setLoading] = useState(true)
  const [isViewerOpen, setIsViewerOpen] = useState(false)
  const [createStoryMode, setCreateStoryMode] = useState<'media' | 'text' | null>(null)
  const [storyUploadStatus, setStoryUploadStatus] = useState<{ progress: number | null } | null>(null)
  const closeCreateStory = useCallback(() => setCreateStoryMode(null), [])
  const handleUploadStateChange = useCallback((status: { progress: number | null } | null) => {
    setStoryUploadStatus(status)
  }, [])
  const handleUploadFailure = useCallback((mode: 'media' | 'text') => {
    setStoryUploadStatus(null)
    setCreateStoryMode(mode)
  }, [])
  const [selectedStoryIndex, setSelectedStoryIndex] = useState(0)
  const [viewerStories, setViewerStories] = useState<Story[]>([])
  const [showLeftArrow, setShowLeftArrow] = useState(false)
  const [showRightArrow, setShowRightArrow] = useState(false)
  const checkScrollPosition = useCallback(() => {
    const container = scrollContainerRef.current
    if (!container) return
    setShowLeftArrow(container.scrollLeft > 20)
    setShowRightArrow(container.scrollLeft < container.scrollWidth - container.clientWidth - 20)
  }, [])

  useEffect(() => {
    checkScrollPosition()
    const container = scrollContainerRef.current
    container?.addEventListener('scroll', checkScrollPosition)
    window.addEventListener('resize', checkScrollPosition)
    return () => {
      container?.removeEventListener('scroll', checkScrollPosition)
      window.removeEventListener('resize', checkScrollPosition)
    }
  }, [checkScrollPosition, stories])

  const scroll = useCallback((direction: 'left' | 'right') => {
    scrollContainerRef.current?.scrollBy({ left: direction === 'left' ? -240 : 240, behavior: 'smooth' })
  }, [])

  const normalizeStory = useCallback((story: any): Story => ({
    ...story,
    id: story?.id || story?.story_id || '',
    user_id: story?.user_id || '',
    user_name: story?.user_name || 'Unknown User',
    user_avatar: story?.profile_picture_url || story?.user_avatar || '',
    username: story?.username || '',
    profile_picture_url: story?.profile_picture_url || story?.user_avatar || '',
    background_color: story?.background_color || '#2563eb',
    background_gradient: story?.background_gradient || null,
    background_gradient_colors: Array.isArray(story?.background_gradient_colors)
      ? story.background_gradient_colors
      : null,
    view_count: story?.view_count || 0,
    has_viewed: Boolean(story?.has_viewed),
  }), [])

  // Process raw data into state (reusable helper)
  const processStoryData = useCallback((storyRecommendations: Story[], ownStories: Story[]) => {
    const normalizedRecommendations = storyRecommendations
      .map(normalizeStory)
      .filter((story) => Boolean(story.id && story.user_id))

    const groupedStories = normalizedRecommendations.reduce<Record<string, Story[]>>((acc, story) => {
      if (!acc[story.user_id]) acc[story.user_id] = []
      acc[story.user_id].push(story)
      return acc
    }, {})

    Object.keys(groupedStories).forEach((userId) => {
      groupedStories[userId].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
    })

    const latestStoryByUser = new Map<string, Story>()
    normalizedRecommendations.forEach(story => {
      const existing = latestStoryByUser.get(story.user_id)
      if (!existing || new Date(story.created_at) > new Date(existing.created_at)) {
        latestStoryByUser.set(story.user_id, story)
      }
    })

    setStoriesByUser(groupedStories)
    setStories(Array.from(latestStoryByUser.values()))
    setUserOwnStories((current) => {
      return ownStories.map((story) => normalizeStory({
        ...story,
        user_name: story.user_name || profile?.full_name || user?.user_metadata?.full_name || 'You',
        user_avatar: story.user_avatar || profile?.avatar_url || user?.user_metadata?.avatar_url || '',
        has_viewed: true,
      }))
    })
  }, [normalizeStory, profile?.full_name, profile?.avatar_url, user?.user_metadata?.full_name, user?.user_metadata?.avatar_url])

  // Initial load - shows skeleton only the first time
  const loadStories = useCallback(async () => {
    if (!user?.id) return

    try {
      if (!hasLoadedOnce.current) setLoading(true)

      const [storyRecommendations, ownStories] = await Promise.all([
        getStoryRecommendations(user.id),
        getUserStories(user.id)
      ])

      processStoryData(storyRecommendations, ownStories)
      hasLoadedOnce.current = true
    } catch (error) {
      console.error('Error loading stories:', error)
    } finally {
      setLoading(false)
    }
  }, [user?.id, processStoryData])

  // Silent background refresh - no skeleton, no flash
  const refreshStories = useCallback(async () => {
    if (!user?.id) return
    try {
      const [storyRecommendations, ownStories] = await Promise.all([
        getStoryRecommendations(user.id),
        getUserStories(user.id)
      ])
      processStoryData(storyRecommendations, ownStories)
    } catch (error) {
      console.error('Error refreshing stories:', error)
    }
  }, [user?.id, processStoryData])

  useEffect(() => {
    loadStories()
  }, [loadStories])

  // Listen for new story created from the create page - push optimistically
  useEffect(() => {
    const handleStoryCreated = (e: CustomEvent<Story>) => {
      const newStory = e.detail
      if (!newStory) return

      // Prepend to user's own stories immediately (no DB call)
      setUserOwnStories(prev => {
        const exists = prev.some(s => s.id === newStory.id)
        if (exists) return prev
        return [{
          ...newStory,
          user_name: newStory.user_name || profile?.full_name || user?.user_metadata?.full_name || 'You',
          user_avatar: newStory.user_avatar || profile?.avatar_url || user?.user_metadata?.avatar_url || '',
          has_viewed: true
        }, ...prev]
      })

      // Scroll the bar to the start to show the new story
      setTimeout(() => {
        scrollContainerRef.current?.scrollTo({ left: 0, behavior: 'smooth' })
      }, 100)

      // Sync with DB in background after a short delay
      setTimeout(() => refreshStories(), 2000)
    }

    window.addEventListener('story-created', handleStoryCreated as EventListener)
    return () => window.removeEventListener('story-created', handleStoryCreated as EventListener)
  }, [profile?.full_name, profile?.avatar_url, user?.user_metadata?.full_name, user?.user_metadata?.avatar_url, refreshStories])

  useEffect(() => {
    const handleStoryDeleted = (event: CustomEvent<string>) => {
      const deletedStoryId = event.detail
      if (!deletedStoryId) return

      setUserOwnStories((current) => current.filter((story) => story.id !== deletedStoryId))
      setStories((current) => current.filter((story) => story.id !== deletedStoryId))
      setViewerStories((current) => current.filter((story) => story.id !== deletedStoryId))
      setStoriesByUser((current) => {
        const updated: typeof current = {}
        Object.entries(current).forEach(([userId, userStories]) => {
          const remaining = userStories.filter((story) => story.id !== deletedStoryId)
          if (remaining.length) updated[userId] = remaining
        })
        return updated
      })
      void refreshStories()
    }

    window.addEventListener('story-deleted', handleStoryDeleted as EventListener)
    return () => window.removeEventListener('story-deleted', handleStoryDeleted as EventListener)
  }, [refreshStories])

  const handleCreateStory = useCallback(() => setCreateStoryMode('media'), [])

  const handleViewStory = useCallback((storyIndex: number) => {
    const selectedStory = stories[storyIndex]
    if (!selectedStory) return

    const userStories = (storiesByUser[selectedStory.user_id] || [selectedStory]).filter((story) => Boolean(story.id))
    if (userStories.length === 0) return
    setViewerStories(userStories)
    setSelectedStoryIndex(0)
    setIsViewerOpen(true)
  }, [stories, storiesByUser])

  const handleViewOwnStories = useCallback(() => {
    if (!user || userOwnStories.length === 0) return
    setViewerStories(userOwnStories)
    setSelectedStoryIndex(0)
    setIsViewerOpen(true)
  }, [user, userOwnStories])

  // On viewer close: mark viewed stories locally, then silent refresh in background
  const handleViewerClose = useCallback(() => {
    setIsViewerOpen(false)

    // Mark the viewed stories as seen locally (instant, no DB call)
    if (viewerStories.length > 0) {
      const viewedIds = new Set(viewerStories.map(s => s.id))
      setStories(prev => prev.map(s =>
        viewedIds.has(s.id) ? { ...s, has_viewed: true } : s
      ))
    }

    // Silent background sync (no skeleton flash)
    refreshStories()
  }, [viewerStories, refreshStories])

  const storyCards = useMemo(() =>
    stories.map((story, index) => (
      <div key={story.id} className="animate-fade-in-card">
        <StoryCard
          story={story}
          onClick={() => handleViewStory(index)}
          hasUnseenStory={!story.has_viewed}
        />
      </div>
    )), [stories, handleViewStory]
  )

  if (loading) return <LoadingSkeleton />

  return (
    <>
      <div className="relative">
        {showLeftArrow && (
          <button
            onClick={() => scroll('left')}
            className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 w-10 h-10 bg-surface rounded-full shadow-lg items-center justify-center hover:bg-surface-secondary transition-colors border border-border"
          >
            <ChevronLeft className="w-6 h-6 text-content-secondary" />
          </button>
        )}

        {showRightArrow && (
          <button
            onClick={() => scroll('right')}
            className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 w-10 h-10 bg-surface rounded-full shadow-lg items-center justify-center hover:bg-surface-secondary transition-colors border border-border"
          >
            <ChevronRight className="w-6 h-6 text-content-secondary" />
          </button>
        )}

        <div ref={scrollContainerRef} className="flex gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide scroll-smooth -mx-1 px-1">
          <CreateStoryCard
            userStories={userOwnStories}
            profile={profile}
            user={user}
            uploadStatus={storyUploadStatus}
            onView={handleViewOwnStories}
            onCreate={handleCreateStory}
            onTextCreate={() => setCreateStoryMode('text')}
          />
          {storyCards}
          {stories.length === 0 && (
            <div className="flex-shrink-0 w-[90px] sm:w-[112px] h-[160px] sm:h-[180px] bg-surface-secondary rounded-xl flex items-center justify-center border border-dashed border-border">
              <p className="text-content-tertiary text-[10px] sm:text-xs text-center px-2">No stories<br />to show</p>
            </div>
          )}
        </div>
      </div>

      <StoryViewer
        isOpen={isViewerOpen}
        onClose={handleViewerClose}
        stories={viewerStories}
        initialStoryIndex={selectedStoryIndex}
      />
      <CreateStoryModal
        isOpen={createStoryMode !== null}
        initialMode={createStoryMode ?? 'media'}
        onClose={closeCreateStory}
        onUploadStateChange={handleUploadStateChange}
        onUploadFailure={handleUploadFailure}
      />
    </>
  )
}

export default StoriesBar
