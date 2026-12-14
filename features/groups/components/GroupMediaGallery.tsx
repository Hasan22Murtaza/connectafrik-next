'use client'

import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { Images, Video, X, Download } from '@/shared/icons'
import StreamVideo from '@/shared/components/ui/StreamVideo'
import {
  downloadCdnFile,
  isDownloadCancelledError,
} from '@/shared/lib/cdnDownload'
import { getStreamThumbnailUrl } from '@/shared/lib/mediaUrl'

interface GroupMediaGalleryProps {
  items: GroupMediaItem[]
  loading: boolean
}

interface GroupMediaItem {
  id: string
  url: string
  type: 'image' | 'video'
  created_at: string
  author?: {
    id: string
    username?: string
    full_name?: string
    avatar_url?: string | null
  } | null
}

const DEFAULT_NO_COVER_IMAGE = '/assets/images/no-cover.svg'

const handleMediaImageError = (event: React.SyntheticEvent<HTMLImageElement>) => {
  if (!event.currentTarget.src.endsWith(DEFAULT_NO_COVER_IMAGE)) {
    event.currentTarget.src = DEFAULT_NO_COVER_IMAGE
  }
}

const GroupMediaGallery: React.FC<GroupMediaGalleryProps> = ({ items, loading }) => {
  const [selectedMedia, setSelectedMedia] = useState<GroupMediaItem | null>(null)
  const [failedVideoIds, setFailedVideoIds] = useState<Set<string>>(() => new Set())

  const handleVideoError = (mediaId: string) => {
    setFailedVideoIds((previous) => {
      if (previous.has(mediaId)) return previous
      return new Set(previous).add(mediaId)
    })
  }

  const handleDownload = async (item: GroupMediaItem, event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    const toastId = toast.loading('Downloading…')
    try {
      await downloadCdnFile(item.url, {
        fileName: item.type === 'video' ? 'group-video.mp4' : 'group-image.jpg',
        onProgress: ({ percent }) => {
          toast.loading(`Downloading… ${percent}%`, { id: toastId })
        },
      })
      toast.success('Download complete', { id: toastId })
    } catch (error) {
      if (isDownloadCancelledError(error)) {
        toast.dismiss(toastId)
        return
      }
      console.error('Group media download failed:', error)
      toast.error('Could not download file', { id: toastId })
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="text-center py-12">
        <Images className="w-16 h-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-gray-900 mb-2">No media yet</h3>
        <p className="text-gray-500">
          Photos and videos shared in group posts will appear here
        </p>
      </div>
    )
  }

  return (
    <>
      <div className="mb-4">
        <h3 className="text-lg font-semibold text-gray-900">
          {items.length} {items.length === 1 ? 'item' : 'items'}
        </h3>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
        {items.map((media) => (
          <div
            key={media.id}
            className="relative group cursor-pointer aspect-square"
            onClick={() => setSelectedMedia(media)}
          >
            {media.type === 'image' ? (
              <img
                src={media.url}
                alt="Group media"
                className="w-full h-full object-cover rounded-lg hover:opacity-90 transition-opacity"
                onError={handleMediaImageError}
              />
            ) : failedVideoIds.has(media.id) ? (
              <img
                src={DEFAULT_NO_COVER_IMAGE}
                alt="Media unavailable"
                className="w-full h-full object-cover rounded-lg"
              />
            ) : (
              <div className="w-full h-full bg-gray-900 rounded-lg flex items-center justify-center relative">
                {getStreamThumbnailUrl(media.url) ? (
                  <img
                    src={getStreamThumbnailUrl(media.url)!}
                    alt=""
                    className="w-full h-full object-cover rounded-lg"
                    onError={() => handleVideoError(media.id)}
                  />
                ) : (
                  <StreamVideo
                    src={media.url}
                    muted
                    surface="preview"
                    preload="metadata"
                    className="w-full h-full object-cover rounded-lg"
                    onError={() => handleVideoError(media.id)}
                  />
                )}
                <div className="absolute inset-0 flex items-center justify-center">
                  <Video className="w-12 h-12 text-white opacity-80" />
                </div>
              </div>
            )}
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100">
              {media.type === 'image' ? (
                <Images className="w-6 h-6 text-white" />
              ) : (
                <Video className="w-6 h-6 text-white" />
              )}
            </div>
          </div>
        ))}
      </div>

      {selectedMedia && (
        <div
          className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4"
          onClick={() => setSelectedMedia(null)}
        >
          <div className="relative max-w-7xl w-full h-full flex items-center justify-center">
            <button
              onClick={() => setSelectedMedia(null)}
              className="absolute top-4 right-4 p-2 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors z-10"
            >
              <X className="w-6 h-6" />
            </button>

            {selectedMedia.type === 'image' ? (
              <img
                src={selectedMedia.url}
                alt="Full size media"
                className="max-w-full max-h-full object-contain"
                onClick={(e) => e.stopPropagation()}
                onError={handleMediaImageError}
              />
            ) : failedVideoIds.has(selectedMedia.id) ? (
              <img
                src={DEFAULT_NO_COVER_IMAGE}
                alt="Media unavailable"
                className="max-w-full max-h-full object-contain"
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <StreamVideo
                src={selectedMedia.url}
                controls
                autoPlay
                surface="detail"
                className="max-w-full max-h-full"
                onClick={(e) => e.stopPropagation()}
                onError={() => handleVideoError(selectedMedia.id)}
              />
            )}

            <div className="absolute bottom-4 left-4 right-4 bg-black/60 text-white p-4 rounded-lg">
              <button
                type="button"
                className="inline-flex items-center gap-2 text-sm text-blue-400 hover:text-blue-300"
                onClick={(e) => void handleDownload(selectedMedia, e)}
              >
                <Download className="w-4 h-4" />
                Download
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default GroupMediaGallery

