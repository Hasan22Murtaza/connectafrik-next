'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import NextImage from 'next/image'
import { Crop, ImagePlus, Pencil, Plus, Redo2, Send, Smile, Type, Undo2, Upload, Video, X } from 'lucide-react'
import { createStory, CreateStoryData } from '@/features/social/services/storiesService'
import { useFileUpload } from '@/shared/hooks/useFileUpload'
import { useAuth } from '@/contexts/AuthContext'
import Portal from '@/shared/components/ui/Portal'
import { toast } from 'react-hot-toast'
import PostLinkPreview from '@/features/social/components/PostLinkPreview'
import { extractStoryLink } from '@/features/social/components/story/storyLinkUtils'
import type { StoredLinkPreview } from '@/shared/utils/linkPreview'

type StoryMode = 'media' | 'text'
type EditTool = 'crop' | 'draw' | 'emoji' | 'trim'

interface CreateStoryModalProps {
  isOpen: boolean
  initialMode?: StoryMode
  onClose: () => void
  onUploadStateChange: (state: { progress: number | null } | null) => void
  onUploadFailure: (mode: StoryMode) => void
}

interface MediaFile {
  file: File
  preview: string
  type: 'image' | 'video'
  duration?: number
  imageWidth?: number
  imageHeight?: number
}

interface Point {
  x: number
  y: number
}

interface StorySticker extends Point {
  id: string
  emoji: string
  size: number
}

interface StickerPointer {
  pointerId: number
  stickerId: string
  offsetX: number
  offsetY: number
  startClientX: number
  startClientY: number
  hasMoved: boolean
}

interface ImageEditSnapshot {
  cropZoom: number
  strokes: Point[][]
  emojis: StorySticker[]
}

const MAX_IMAGE_FILE_SIZE = 50 * 1024 * 1024
const MAX_STORY_DURATION_SECONDS = 60
const MAX_CAPTION_LENGTH = 250
const TEXT_BACKGROUNDS = [
  'linear-gradient(145deg, #123b55, #0d7897)',
  'linear-gradient(145deg, #7c2d12, #ea580c)',
  'linear-gradient(145deg, #312e81, #7c3aed)',
  'linear-gradient(145deg, #14532d, #16a34a)',
  'linear-gradient(145deg, #881337, #e11d48)',
]
const STORY_EMOJIS = ['😍', '😂', '🔥', '❤️', '👏', '✨', '🎉', '🙌']

const formatVideoTime = (seconds: number) => {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, '0')}`
}

const extractVideoFilmstrip = async (source: string, duration: number, count = 10) => {
  const video = document.createElement('video')
  video.preload = 'auto'
  video.muted = true
  video.src = source

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve()
    video.onerror = () => reject(new Error('Could not create video thumbnails'))
  })

  const canvas = document.createElement('canvas')
  canvas.width = 100
  canvas.height = 64
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not create video thumbnails')

  const frames: string[] = []
  try {
    for (let index = 0; index < count; index += 1) {
      const time = Math.max(0, Math.min(duration - 0.05, ((index + 0.5) / count) * duration))
      await new Promise<void>((resolve, reject) => {
        if (Math.abs(video.currentTime - time) < 0.001) {
          resolve()
          return
        }
        video.onseeked = () => resolve()
        video.onerror = () => reject(new Error('Could not seek video thumbnail'))
        video.currentTime = time
      })
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      frames.push(canvas.toDataURL('image/jpeg', 0.65))
    }
  } finally {
    video.pause()
    video.removeAttribute('src')
    video.load()
  }
  return frames
}

const extractVideoThumbnail = async (source: string, time: number): Promise<string> => {
  const video = document.createElement('video')
  video.preload = 'auto'
  video.muted = true
  video.src = source

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve()
    video.onerror = () => reject(new Error('Could not create video thumbnail'))
  })

  try {
    const seekTime = Math.min(Math.max(time, 0.05), video.duration - 0.05)
    await new Promise<void>((resolve, reject) => {
      video.onseeked = () => resolve()
      video.onerror = () => reject(new Error('Could not seek video thumbnail'))
      video.currentTime = seekTime
    })

    const scale = Math.min(1, 320 / Math.max(video.videoWidth, video.videoHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not create video thumbnail')
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.6)
  } finally {
    video.pause()
    video.removeAttribute('src')
    video.load()
  }
}

const getVideoDuration = (file: File) => new Promise<number>((resolve, reject) => {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.preload = 'metadata'
  video.onloadedmetadata = () => {
    URL.revokeObjectURL(url)
    resolve(video.duration)
  }
  video.onerror = () => {
    URL.revokeObjectURL(url)
    reject(new Error('Could not read this video file'))
  }
  video.src = url
})

interface CropRegion {
  left: number
  top: number
  width: number
  height: number
}

const getCenteredCrop = (
  width: number,
  height: number,
  aspectRatio: number,
  zoom: number,
): CropRegion => {
  const imageRatio = width / height
  const baseWidth = imageRatio > aspectRatio ? height * aspectRatio : width
  const baseHeight = imageRatio > aspectRatio ? height : width / aspectRatio
  const cropWidth = baseWidth / zoom
  const cropHeight = baseHeight / zoom
  return {
    left: (width - cropWidth) / 2,
    top: (height - cropHeight) / 2,
    width: cropWidth,
    height: cropHeight,
  }
}

const mapPreviewPointToOutput = (point: Point, previewCrop: CropRegion, outputCrop: CropRegion): Point => ({
  x: (previewCrop.left + point.x * previewCrop.width - outputCrop.left) / outputCrop.width,
  y: (previewCrop.top + point.y * previewCrop.height - outputCrop.top) / outputCrop.height,
})

const loadImage = async (source: string): Promise<HTMLImageElement> => {
  const image = new Image()
  image.src = source
  await image.decode()
  return image
}

const renderEditedImage = async (
  image: HTMLImageElement,
  zoom: number,
  strokes: Point[][],
  emojis: StorySticker[],
  previewAspectRatio: number,
  previewWidth: number,
): Promise<File> => {
  const previewCrop = getCenteredCrop(image.naturalWidth, image.naturalHeight, previewAspectRatio, zoom)
  const imageAspectRatio = image.naturalWidth / image.naturalHeight
  const outputCrop = getCenteredCrop(image.naturalWidth, image.naturalHeight, imageAspectRatio, zoom)
  const width = Math.max(1, Math.round(outputCrop.width))
  const height = Math.max(1, Math.round(outputCrop.height))
  const safePreviewWidth = Math.max(1, previewWidth)
  const previewHeight = safePreviewWidth / previewAspectRatio
  const scaleX = width / safePreviewWidth
  const scaleY = height / previewHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not prepare the edited image')

  await document.fonts.ready
  context.drawImage(
    image,
    outputCrop.left,
    outputCrop.top,
    outputCrop.width,
    outputCrop.height,
    0,
    0,
    width,
    height,
  )

  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.strokeStyle = '#ff5a1f'
  context.lineWidth = 9 * scaleX
  for (const stroke of strokes) {
    context.beginPath()
    stroke.forEach((point, index) => {
      const outputPoint = mapPreviewPointToOutput(point, previewCrop, outputCrop)
      const x = outputPoint.x * width
      const y = outputPoint.y * height
      if (index === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    })
    if (stroke.length) context.stroke()
  }

  context.textAlign = 'center'
  context.textBaseline = 'middle'
  for (const sticker of emojis) {
    const outputPoint = mapPreviewPointToOutput(sticker, previewCrop, outputCrop)
    const fontSize = Math.max(20, safePreviewWidth * sticker.size) * scaleX
    context.font = `${fontSize}px "Noto Color Emoji", sans-serif`
    context.shadowColor = 'rgba(0, 0, 0, 0.45)'
    context.shadowBlur = 2 * scaleX
    context.shadowOffsetY = scaleY
    context.fillText(sticker.emoji, outputPoint.x * width, outputPoint.y * height)
  }
  context.shadowColor = 'transparent'
  context.shadowBlur = 0
  context.shadowOffsetY = 0

  const mimeType = 'image/png'
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mimeType, 0.92))
  if (!blob) throw new Error('Could not export the edited image')
  return new File([blob], 'story-edited.png', { type: mimeType })
}

const trimVideoFile = async (source: string, start: number, end: number): Promise<File> => {
  if (typeof MediaRecorder === 'undefined') throw new Error('Video trimming is not supported in this browser')
  const video = document.createElement('video')
  video.src = source
  video.preload = 'auto'
  video.playsInline = true
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve()
    video.onerror = () => reject(new Error('Could not load this video for trimming'))
  })

  const captureVideo = video as HTMLVideoElement & { captureStream?: () => MediaStream }
  if (typeof captureVideo.captureStream !== 'function') {
    throw new Error('Video trimming is not supported in this browser')
  }
  const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find((type) => MediaRecorder.isTypeSupported(type))
  const stream = captureVideo.captureStream()
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  const chunks: BlobPart[] = []

  return new Promise<File>((resolve, reject) => {
    let hasStarted = false
    const stopTracks = () => stream.getTracks().forEach((track) => track.stop())
    const startRecording = () => {
      if (hasStarted) return
      hasStarted = true
      recorder.start(100)
      video.play().catch(() => {
        stopTracks()
        reject(new Error('Could not play this video for trimming'))
      })
    }

    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data)
    }
    recorder.onerror = () => {
      stopTracks()
      reject(new Error('Could not trim this video'))
    }
    recorder.onstop = () => {
      stopTracks()
      const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' })
      if (!blob.size) {
        reject(new Error('The trimmed video is empty'))
        return
      }
      resolve(new File([blob], 'story-trimmed.webm', { type: blob.type }))
    }
    video.ontimeupdate = () => {
      if (video.currentTime >= end) {
        video.pause()
        if (recorder.state === 'recording') recorder.stop()
      }
    }
    video.onended = () => {
      if (recorder.state === 'recording') recorder.stop()
    }
    video.onseeked = startRecording
    video.currentTime = start
    if (start === 0) startRecording()
  })
}

export default function CreateStoryModal({
  isOpen,
  initialMode = 'media',
  onClose,
  onUploadStateChange,
  onUploadFailure,
}: CreateStoryModalProps) {
  const { user } = useAuth()
  const { uploadMultipleFiles } = useFileUpload()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const drawPointerRef = useRef<number | null>(null)
  const stickerPointerRef = useRef<StickerPointer | null>(null)
  const trimPointerRef = useRef<{ pointerId: number; handle: 'start' | 'end' } | null>(null)
  const previewContainerRef = useRef<HTMLDivElement>(null)
  const previewFrameRef = useRef<HTMLDivElement>(null)
  const [previewContainerSize, setPreviewContainerSize] = useState({ width: 0, height: 0 })
  const [mode, setMode] = useState<StoryMode>(initialMode)
  const [media, setMedia] = useState<MediaFile | null>(null)
  const [caption, setCaption] = useState('')
  const storyLinkPreviewRef = useRef<StoredLinkPreview | null>(null)
  const [showCaptionEmojiPicker, setShowCaptionEmojiPicker] = useState(false)
  const [text, setText] = useState('')
  const [background, setBackground] = useState(TEXT_BACKGROUNDS[0])
  const [activeTool, setActiveTool] = useState<EditTool | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isValidating, setIsValidating] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [cropZoom, setCropZoom] = useState(1)
  const [videoDuration, setVideoDuration] = useState(0)
  const [trimStart, setTrimStart] = useState(0)
  const [trimEnd, setTrimEnd] = useState(0)
  const [videoThumbnails, setVideoThumbnails] = useState<string[]>([])
  const [strokes, setStrokes] = useState<Point[][]>([])
  const [emojis, setEmojis] = useState<StorySticker[]>([])
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null)
  const [undoStack, setUndoStack] = useState<ImageEditSnapshot[]>([])
  const [redoStack, setRedoStack] = useState<ImageEditSnapshot[]>([])
  const isSubmittingRef = useRef(isSubmitting)
  const preserveDraftOnCloseRef = useRef(false)

  isSubmittingRef.current = isSubmitting

  const resetDraft = useCallback(() => {
    setMedia(null)
    setCaption('')
    setShowCaptionEmojiPicker(false)
    setText('')
    setActiveTool(null)
    setStrokes([])
    setEmojis([])
    setSelectedStickerId(null)
    setCropZoom(1)
    setVideoDuration(0)
    setTrimStart(0)
    setTrimEnd(0)
    setVideoThumbnails([])
    setUndoStack([])
    setRedoStack([])
  }, [])

  useEffect(() => {
    if (!isOpen || media?.type !== 'image') return
    const container = previewContainerRef.current
    if (!container) return

    const updateSize = () => {
      const bounds = container.getBoundingClientRect()
      setPreviewContainerSize((current) => (
        current.width === bounds.width && current.height === bounds.height
          ? current
          : { width: bounds.width, height: bounds.height }
      ))
    }

    const observer = new ResizeObserver(updateSize)
    observer.observe(container)
    updateSize()
    return () => observer.disconnect()
  }, [isOpen, media?.type])

  useEffect(() => {
    if (!isOpen) {
      if (!preserveDraftOnCloseRef.current) resetDraft()
      return
    }
    setMode(initialMode)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmittingRef.current) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [initialMode, isOpen, onClose, resetDraft])

  useEffect(() => () => {
    if (media) URL.revokeObjectURL(media.preview)
  }, [media])

  useEffect(() => {
    if (!media || media.type !== 'video' || !videoDuration) {
      setVideoThumbnails([])
      return
    }

    let cancelled = false
    extractVideoFilmstrip(media.preview, videoDuration)
      .then((frames) => {
        if (!cancelled) {
          setVideoThumbnails(frames)
        }
      })
      .catch((error: unknown) => {
        console.error('Unable to build video trim thumbnails:', error)
        if (!cancelled) {
          setVideoThumbnails([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [media, videoDuration])

  const selectFiles = useCallback(async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      toast.error('Please select an image or video')
      return
    }
    if (file.type.startsWith('image/') && file.size > MAX_IMAGE_FILE_SIZE) {
      toast.error('File size must be less than 50MB')
      return
    }

    const type = file.type.startsWith('video/') ? 'video' : 'image'
    setIsValidating(true)
    try {
      let duration: number | undefined
      if (type === 'video') {
        try {
          duration = await getVideoDuration(file)
        } catch {
          toast('Video preview or trimming may be unavailable, but the original can still be shared')
        }
      }
      if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0)) duration = undefined
      const preview = URL.createObjectURL(file)
      try {
        const image = type === 'image' ? await loadImage(preview) : null
        setMedia({
          file,
          preview,
          type,
          duration,
          ...(image ? { imageWidth: image.naturalWidth, imageHeight: image.naturalHeight } : {}),
        })
      } catch (error) {
        URL.revokeObjectURL(preview)
        throw error
      }
      setMode('media')
      setVideoDuration(duration ?? 0)
      setTrimStart(0)
      setTrimEnd(Math.min(duration ?? 0, MAX_STORY_DURATION_SECONDS))
      setCropZoom(1)
      setStrokes([])
      setEmojis([])
      setSelectedStickerId(null)
      setUndoStack([])
      setRedoStack([])
      setActiveTool(type === 'video' && (duration ?? 0) > MAX_STORY_DURATION_SECONDS ? 'trim' : null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read this media file')
    } finally {
      setIsValidating(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }, [])

  const closeModal = useCallback(() => {
    if (isSubmittingRef.current) return
    preserveDraftOnCloseRef.current = false
    onClose()
  }, [onClose])

  const currentImageEdit = useCallback((): ImageEditSnapshot => ({
    cropZoom,
    strokes,
    emojis,
  }), [cropZoom, emojis, strokes])

  const pushImageEdit = useCallback(() => {
    setUndoStack((history) => [...history, currentImageEdit()])
    setRedoStack([])
  }, [currentImageEdit])

  const undoImageEdit = useCallback(() => {
    const previous = undoStack[undoStack.length - 1]
    if (!previous) return
    setRedoStack([...redoStack, currentImageEdit()])
    setUndoStack(undoStack.slice(0, -1))
    setCropZoom(previous.cropZoom)
    setStrokes(previous.strokes)
    setEmojis(previous.emojis)
  }, [currentImageEdit, redoStack, undoStack])

  const redoImageEdit = useCallback(() => {
    const next = redoStack[redoStack.length - 1]
    if (!next) return
    setUndoStack([...undoStack, currentImageEdit()])
    setRedoStack(redoStack.slice(0, -1))
    setCropZoom(next.cropZoom)
    setStrokes(next.strokes)
    setEmojis(next.emojis)
  }, [currentImageEdit, redoStack, undoStack])

  const addMarkerPoint = useCallback((event: React.PointerEvent<SVGSVGElement>, startNewStroke = false) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const point = {
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
    }
    if (startNewStroke) {
      pushImageEdit()
      setStrokes((current) => [...current, [point]])
    }
    else setStrokes((current) => {
      if (!current.length) return current
      const next = [...current]
      next[next.length - 1] = [...next[next.length - 1], point]
      return next
    })
  }, [pushImageEdit])

  const moveStickerToPointer = useCallback((event: React.PointerEvent<HTMLSpanElement>) => {
    const pointer = stickerPointerRef.current
    if (!pointer || pointer.pointerId !== event.pointerId) return
    const frame = previewFrameRef.current
    if (!frame) return
    const bounds = frame.getBoundingClientRect()
    if (!pointer.hasMoved) {
      const distance = Math.hypot(event.clientX - pointer.startClientX, event.clientY - pointer.startClientY)
      if (distance < 2) return
      pointer.hasMoved = true
      pushImageEdit()
    }

    const pointerX = (event.clientX - bounds.left) / bounds.width
    const pointerY = (event.clientY - bounds.top) / bounds.height
    setEmojis((current) => current.map((sticker) => {
      if (sticker.id !== pointer.stickerId) return sticker
      const verticalStickerMargin = sticker.size * bounds.width / bounds.height * 0.6
      return {
        ...sticker,
        x: Math.max(sticker.size / 2, Math.min(1 - sticker.size / 2, pointerX - pointer.offsetX)),
        y: Math.max(
          verticalStickerMargin,
          Math.min(1 - verticalStickerMargin, pointerY - pointer.offsetY),
        ),
      }
    }))
  }, [pushImageEdit])

  const updateTrimFromPointer = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const duration = videoDuration
    const trimHandle = trimPointerRef.current?.handle
    if (!duration || !trimHandle) return

    const bounds = event.currentTarget.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width))
    const time = ratio * duration
    if (trimHandle === 'start') {
      const start = Math.min(time, Math.max(0, duration - 0.2))
      setTrimStart(start)
      setTrimEnd((end) => Math.min(duration, Math.max(end, start + 0.2), start + MAX_STORY_DURATION_SECONDS))
    } else {
      setTrimEnd(Math.min(Math.max(time, trimStart + 0.2), duration, trimStart + MAX_STORY_DURATION_SECONDS))
    }
  }, [trimStart, videoDuration])

  const publishMediaStory = useCallback(async () => {
    if (!user) {
      toast.error('Please sign in to create a story')
      return
    }
    if (!media || isSubmittingRef.current) return

    isSubmittingRef.current = true
    setIsSubmitting(true)
    preserveDraftOnCloseRef.current = true
    onUploadStateChange({ progress: null })
    onClose()
    try {
      let fileToUpload = media.file
      if (media.type === 'image') {
        const previewBounds = previewFrameRef.current?.getBoundingClientRect()
        const image = await loadImage(media.preview)
        fileToUpload = await renderEditedImage(
          image,
          cropZoom,
          strokes,
          emojis,
          image.naturalWidth / image.naturalHeight,
          previewBounds?.width ?? image.naturalWidth,
        )
      }
      if (media.type === 'video' && (trimStart > 0 || trimEnd < videoDuration)) {
        try {
          fileToUpload = await trimVideoFile(media.preview, trimStart, trimEnd)
        } catch (error) {
          if (!(error instanceof Error) || error.message !== 'Video trimming is not supported in this browser') throw error
          toast('This browser cannot trim videos; the original video will be shared')
        }
      }
      if (media.type === 'image' && fileToUpload.size > MAX_IMAGE_FILE_SIZE) {
        throw new Error('Edited image must be less than 50MB')
      }

      let videoThumbnail: string | undefined
      if (media.type === 'video' && videoDuration > 0) {
        try {
          videoThumbnail = await extractVideoThumbnail(media.preview, (trimStart + trimEnd) / 2)
        } catch (error) {
          console.warn('Unable to prepare a story thumbnail:', error)
        }
      }

      const bucket = media.type === 'video' ? 'post-videos' : 'post-images'
      if (media.type === 'video' && !fileToUpload.type.startsWith('video/')) {
        throw new Error('The selected video format is not supported')
      }
      const uploads = await uploadMultipleFiles([fileToUpload], {
        bucket,
        ...(media.type === 'image' ? { maxSize: MAX_IMAGE_FILE_SIZE } : {}),
        compress: media.type === 'image',
        onProgress: ({ percent }) => onUploadStateChange({ progress: percent }),
        ...(media.type === 'video' ? { allowedTypes: [fileToUpload.type] } : {}),
      })
      if (!uploads.length || !uploads[0]?.url) {
        throw new Error(uploads[0]?.error || 'Failed to upload media')
      }

      const storyData: CreateStoryData = {
        media_url: uploads[0].url,
        media_type: media.type,
        ...(media.type === 'image'
          ? {
              text_overlay: JSON.stringify({
                editsBaked: true,
                captionBaked: false,
              }),
            }
          : {}),
        ...(videoThumbnail ? { text_overlay: JSON.stringify({ thumbnailUrl: videoThumbnail }) } : {}),
        ...(caption.trim() ? { caption: caption.trim() } : {}),
        link_preview: storyLinkPreviewRef.current,
      }
      const createdStory = await createStory(storyData)
      window.dispatchEvent(new CustomEvent('story-created', { detail: createdStory }))
      toast.success('Story created successfully')
      onUploadStateChange(null)
      preserveDraftOnCloseRef.current = false
      resetDraft()
    } catch (error) {
      console.error('Error uploading story:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to create story')
      onUploadFailure('media')
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }, [caption, cropZoom, emojis, media, onClose, onUploadFailure, onUploadStateChange, resetDraft, strokes, trimEnd, trimStart, uploadMultipleFiles, user, videoDuration])

  const publishTextStory = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const storyText = text.trim()
    if (!storyText || isSubmittingRef.current) return
    if (!user) {
      toast.error('Please sign in to create a story')
      return
    }

    isSubmittingRef.current = true
    setIsSubmitting(true)
    preserveDraftOnCloseRef.current = true
    onUploadStateChange({ progress: null })
    onClose()
    try {
      const createdStory = await createStory({
        caption: storyText,
        text: storyText,
        media_type: 'text',
        background_color: '#123b55',
        background_gradient: background,
        text_color: '#FFFFFF',
        text_overlay: JSON.stringify({
          text: storyText,
          fontSize: 24,
          color: '#FFFFFF',
          backgroundColor: 'transparent',
          x: 50,
          y: 50,
        }),
        link_preview: storyLinkPreviewRef.current,
      })
      window.dispatchEvent(new CustomEvent('story-created', { detail: createdStory }))
      toast.success('Story created successfully')
      onUploadStateChange(null)
      preserveDraftOnCloseRef.current = false
      resetDraft()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create story')
      onUploadFailure('text')
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }, [background, onClose, onUploadFailure, onUploadStateChange, resetDraft, text, user])

  const imageAspectRatio = media?.imageWidth && media.imageHeight
    ? media.imageWidth / media.imageHeight
    : 1
  const maxPreviewWidth = previewContainerSize.width || 320
  const maxPreviewHeight = previewContainerSize.height || 480
  const previewFrameWidth = Math.min(maxPreviewWidth, maxPreviewHeight * imageAspectRatio)
  const previewFrameHeight = previewFrameWidth / imageAspectRatio

  if (!isOpen) return null

  const toolButtonClass = (tool: EditTool) => `flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition ${
    activeTool === tool
      ? 'bg-orange-100 text-orange-500 dark:bg-orange-500/20 dark:text-orange-300'
      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10'
  }`

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[10000] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeModal()
        }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-story-title"
          className="my-auto flex max-h-[min(820px,calc(100dvh-24px))] w-full max-w-[470px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900 sm:rounded-3xl"
        >
          <header className="flex shrink-0 items-center gap-3 border-b border-slate-100 px-4 py-3 dark:border-white/10 sm:px-5">
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close create story"
              disabled={isSubmitting}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 disabled:opacity-50 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <h2 id="create-story-title" className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {mode === 'text' ? 'Create text story' : media ? 'Share a moment' : 'Create story'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {mode === 'text' ? 'Style · write · share' : media ? 'Edit · caption · share' : 'Select a photo or video'}
              </p>
            </div>
            {mode === 'text' && (
              <button
                type="button"
                onClick={() => setMode('media')}
                className="shrink-0 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
              >
                Media story
              </button>
            )}
            {media && mode === 'media' && (
              <button
                type="button"
                onClick={publishMediaStory}
                disabled={isSubmitting}
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-orange-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? 'Sharing...' : 'Share'}
                {!isSubmitting && <Send className="h-3.5 w-3.5" />}
              </button>
            )}
          </header>

          {!media && mode === 'media' ? (
            <div className="flex min-h-[370px] flex-1 flex-col p-4 sm:p-5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(event) => {
                  event.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setIsDragging(false)
                  void selectFiles(event.dataTransfer.files)
                }}
                disabled={isValidating}
                className={`flex min-h-[300px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed px-5 text-center transition ${
                  isDragging
                    ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10'
                    : 'border-slate-300 bg-slate-50  hover:bg-orange-50/50 dark:border-white/20 dark:bg-slate-800/60 '
                }`}
              >
                <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-orange-100 text-orange-500 dark:bg-orange-500/15 dark:text-orange-300">
                  {isValidating ? <span className="h-6 w-6 animate-spin rounded-full border-2 border-orange-200 border-t-orange-500" /> : <ImagePlus className="h-6 w-6" />}
                </span>
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {isValidating ? 'Checking your media...' : 'Drag and drop photos or videos here'}
                </span>
                <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Photos up to 50 MB · Videos up to 60 seconds</span>
                <span className="mt-5 inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-700">
                  <Upload className="h-4 w-4" />
                  Select from device
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={(event) => void selectFiles(event.currentTarget.files)}
                  className="sr-only"
                  tabIndex={-1}
                />
              </button>
              <button
                type="button"
                onClick={() => setMode('text')}
                className="mt-3 flex items-center justify-center gap-2 rounded-xl py-3 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
              >
                <Type className="h-4 w-4 text-orange-600" />
                Create a text story
              </button>
            </div>
          ) : mode === 'text' ? (
            <form onSubmit={publishTextStory} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-slate-50 p-4 dark:bg-slate-950/40">
                <div
                  className="flex min-h-[min(48dvh,420px)] w-full flex-1 flex-col items-center justify-center gap-3 rounded-xl px-6 py-8 text-center text-xl font-semibold text-white shadow-xl"
                  style={{ background }}
                >
                  <p className="max-h-full break-words whitespace-pre-wrap">
                    {extractStoryLink(text)?.residualText || text || 'Share a thought with your friends...'}
                  </p>
                  <PostLinkPreview
                    text={text}
                    variant="story"
                    debounceMs={400}
                    dismissible
                    allowPrimarySelect
                    className="w-full max-w-sm text-left"
                    onStateChange={(state) => {
                      storyLinkPreviewRef.current = state
                    }}
                  />
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {TEXT_BACKGROUNDS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label="Choose story background"
                      aria-pressed={background === color}
                      onClick={() => setBackground(color)}
                      style={{ background: color }}
                      className={`h-7 w-7 rounded-full border border-white shadow-sm transition hover:scale-110 ${background === color ? 'ring-2 ring-orange-500 ring-offset-2 dark:ring-offset-slate-900' : ''}`}
                    />
                  ))}
                </div>
              </div>
              <div className="flex shrink-0 items-end gap-2 border-t border-slate-100 p-3 dark:border-white/10">
                <label htmlFor="create-story-text" className="sr-only">Your thought</label>
                <textarea
                  id="create-story-text"
                  value={text}
                  onChange={(event) => setText(event.target.value.slice(0, MAX_CAPTION_LENGTH))}
                  maxLength={MAX_CAPTION_LENGTH}
                  placeholder="Write a thought..."
                  className="h-11 min-h-11 flex-1 resize-none rounded-full border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-orange-400 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="submit"
                  aria-label="Share text story"
                  disabled={!text.trim() || isSubmitting}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-600 text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          ) : (
            <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
              <div className=" inset-x-2 top-2 z-30 flex items-center justify-center gap-1  border border-slate-200/80 bg-white/90 px-2 py-1.5  border-b  backdrop-blur dark:border-white/10 dark:bg-slate-900/90">
                {media?.type === 'image' ? (
                  <>
                    <button type="button" onClick={() => setActiveTool(activeTool === 'crop' ? null : 'crop')} className={toolButtonClass('crop')}>
                      <Crop className="h-4 w-4" /> Crop
                    </button>
                    <button type="button" onClick={() => setActiveTool(activeTool === 'draw' ? null : 'draw')} className={toolButtonClass('draw')}>
                      <Pencil className="h-4 w-4" /> Marker
                    </button>
                    <button type="button" onClick={() => setActiveTool(activeTool === 'emoji' ? null : 'emoji')} className={toolButtonClass('emoji')}>
                      <Smile className="h-4 w-4" /> Emoji
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => setActiveTool(activeTool === 'trim' ? null : 'trim')} className={toolButtonClass('trim')}>
                      <Video className="h-4 w-4" /> Trim video
                    </button>
                    <button type="button" onClick={() => fileInputRef.current?.click()} className={toolButtonClass('crop')}>
                      <ImagePlus className="h-4 w-4" /> Change
                    </button>
                  </>
                )}
                {media?.type === 'image' && (
                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={undoImageEdit}
                      disabled={!undoStack.length}
                      aria-label="Undo image edit"
                      title="Undo"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      <Undo2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={redoImageEdit}
                      disabled={!redoStack.length}
                      aria-label="Redo image edit"
                      title="Redo"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
                    >
                      <Redo2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {activeTool === 'crop' && media?.type === 'image' && (
                <div className="absolute inset-x-3 top-14 z-30 flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white/95 px-4 py-2 shadow-lg backdrop-blur dark:border-white/10 dark:bg-slate-900/95">
                  <Crop className="h-4 w-4 text-slate-500" />
                  <input
                    aria-label="Crop image zoom"
                    type="range"
                    min="1"
                    max="3"
                    step="0.05"
                    value={cropZoom}
                    onPointerDown={pushImageEdit}
                    onKeyDown={(event) => {
                      if (event.key.startsWith('Arrow')) pushImageEdit()
                    }}
                    onChange={(event) => setCropZoom(Number(event.target.value))}
                    className="h-1 flex-1 accent-orange-600"
                  />
                  <span className="w-10 text-right text-[11px] text-slate-500">{cropZoom.toFixed(1)}×</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (cropZoom !== 1) pushImageEdit()
                      setCropZoom(1)
                    }}
                    className="text-[11px] font-medium text-orange-500 dark:text-orange-300"
                  >
                    Reset
                  </button>
                </div>
              )}

              {activeTool === 'emoji' && media?.type === 'image' && (
                <div className="absolute inset-x-2 top-14 z-30 rounded-lg border border-slate-200/80 bg-white/95 p-1 shadow-lg backdrop-blur dark:border-white/10 dark:bg-slate-900/95">
                  <div className="flex items-center justify-center gap-0.5">
                    {STORY_EMOJIS.map((emoji, index) => (
                      <button
                        key={`${emoji}-${index}`}
                        type="button"
                        aria-label={`Add ${emoji} emoji`}
                        onClick={() => {
                          const sticker = {
                            id: `${Date.now()}-${index}-${emojis.length}`,
                            emoji,
                            x: 0.5 + (emojis.length % 3 - 1) * 0.14,
                            y: 0.5 + Math.floor(emojis.length / 3) * 0.1,
                            size: 0.12,
                          }
                          pushImageEdit()
                          setEmojis((current) => [...current, sticker])
                          setSelectedStickerId(sticker.id)
                        }}
                        className="noto-color-emoji-regular rounded-md px-1.5 py-0.5 text-base leading-none transition hover:bg-slate-100 dark:hover:bg-white/10"
                      >
                        {emoji}
                      </button>
                    ))}
                    {emojis.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (emojis.length) pushImageEdit()
                          setEmojis([])
                          setSelectedStickerId(null)
                        }}
                        className="ml-1 rounded-md px-1.5 py-1 text-[10px] font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {selectedStickerId && emojis.some((sticker) => sticker.id === selectedStickerId) && (
                    <div className="mt-1 flex items-center gap-2 border-t border-slate-100 px-1 pt-1 dark:border-white/10">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">Size</span>
                      <input
                        aria-label="Emoji size"
                        type="range"
                        min="0.06"
                        max="0.3"
                        step="0.01"
                        value={emojis.find((sticker) => sticker.id === selectedStickerId)?.size ?? 0.12}
                        onPointerDown={pushImageEdit}
                        onChange={(event) => {
                          const size = Number(event.target.value)
                          setEmojis((current) => current.map((sticker) => (
                            sticker.id === selectedStickerId ? { ...sticker, size } : sticker
                          )))
                        }}
                        className="h-1 flex-1 accent-orange-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!emojis.some((item) => item.id === selectedStickerId)) return
                          pushImageEdit()
                          setEmojis((current) => current.filter((item) => item.id !== selectedStickerId))
                          setSelectedStickerId(null)
                        }}
                        className="rounded px-1.5 py-0.5 text-[10px] font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTool === 'trim' && media?.type === 'video' && (
                <div className="absolute inset-x-3 top-14 z-30 space-y-2 rounded-xl border border-slate-200/80 bg-white/95 px-4 py-2.5 shadow-lg backdrop-blur dark:border-white/10 dark:bg-slate-900/95">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    <span>Trim video · Up to 60 seconds</span>
                    <span>{formatVideoTime(trimStart)} – {formatVideoTime(trimEnd)} · {media.file.size ? `${(media.file.size / (1024 * 1024)).toFixed(1)} MB` : ''}</span>
                  </div>
                  <div
                    className="relative flex h-12 touch-none select-none overflow-hidden rounded-md border border-slate-300 bg-slate-200 dark:border-white/20 dark:bg-slate-700"
                    onPointerDown={(event) => {
                      if (!videoDuration) return
                      const bounds = event.currentTarget.getBoundingClientRect()
                      const time = ((event.clientX - bounds.left) / bounds.width) * videoDuration
                      const handle = Math.abs(time - trimStart) <= Math.abs(time - trimEnd) ? 'start' : 'end'
                      trimPointerRef.current = { pointerId: event.pointerId, handle }
                      event.currentTarget.setPointerCapture(event.pointerId)
                      updateTrimFromPointer(event)
                    }}
                    onPointerMove={(event) => {
                      if (trimPointerRef.current?.pointerId === event.pointerId) updateTrimFromPointer(event)
                    }}
                    onPointerUp={(event) => {
                      if (trimPointerRef.current?.pointerId === event.pointerId) trimPointerRef.current = null
                    }}
                    onPointerCancel={() => {
                      trimPointerRef.current = null
                    }}
                    aria-label="Video trim timeline"
                    role="slider"
                    aria-valuemin={0}
                    aria-valuemax={videoDuration}
                    aria-valuenow={trimStart}
                    aria-valuetext={`${formatVideoTime(trimStart)} to ${formatVideoTime(trimEnd)}`}
                  >
                    <div className="absolute inset-0 flex">
                      {videoThumbnails.length ? videoThumbnails.map((thumbnail, index) => (
                        <div
                          key={index}
                          className="h-full flex-1 bg-cover bg-center"
                          style={{ backgroundImage: `url("${thumbnail}")` }}
                        />
                      )) : (
                        <div className="h-full w-full bg-gradient-to-r from-slate-500 via-slate-400 to-slate-500 dark:from-slate-700 dark:via-slate-600 dark:to-slate-700" />
                      )}
                    </div>
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 bg-black/55"
                      style={{ width: `${videoDuration ? (trimStart / videoDuration) * 100 : 0}%` }}
                    />
                    <div
                      className="pointer-events-none absolute inset-y-0 right-0 bg-black/55"
                      style={{ width: `${videoDuration ? ((videoDuration - trimEnd) / videoDuration) * 100 : 0}%` }}
                    />
                    <div
                      className="pointer-events-none absolute inset-y-0 border-y-2 border-white"
                      style={{
                        left: `${videoDuration ? (trimStart / videoDuration) * 100 : 0}%`,
                        width: `${videoDuration ? ((trimEnd - trimStart) / videoDuration) * 100 : 100}%`,
                      }}
                    >
                      <span className="absolute -left-px inset-y-0 w-2 rounded-sm bg-white shadow-md" />
                      <span className="absolute -right-px inset-y-0 w-2 rounded-sm bg-white shadow-md" />
                    </div>
                  </div>
                  <div className="flex justify-between text-[9px] text-slate-500 dark:text-slate-400">
                    <span>{formatVideoTime(trimStart)}</span>
                    <span>Selected {Math.max(0, trimEnd - trimStart).toFixed(1)}s / 60s</span>
                    <span>{formatVideoTime(videoDuration)}</span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {videoDuration ? `Full video ${videoDuration.toFixed(1)}s · Only the selected clip will be uploaded.` : 'Duration unavailable; original video will be uploaded.'}
                  </p>
                </div>
              )}

              <div className="flex min-h-[min(50dvh,480px)] flex-1 items-center justify-center bg-slate-50 p-3 dark:bg-slate-950/40">
                <div
                  ref={previewContainerRef}
                  className="relative h-[min(50dvh,480px)] w-full overflow-hidden rounded-xl bg-slate-900 shadow-xl"
                >
                  {media?.type === 'image' ? (
                    <div
                      ref={previewFrameRef}
                      className="absolute left-1/2 top-1/2 overflow-hidden"
                      style={{
                        width: `${previewFrameWidth}px`,
                        height: `${previewFrameHeight}px`,
                        transform: 'translate(-50%, -50%)',
                      }}
                    >
                      <NextImage
                        src={media.preview}
                        alt="Story preview"
                        fill
                        unoptimized
                        className="absolute inset-0 h-full w-full object-contain transition-transform"
                        style={{ transform: `scale(${cropZoom})` }}
                      />
                      <svg
                        viewBox="0 0 1000 1000"
                        preserveAspectRatio="none"
                        className={`absolute inset-0 h-full w-full touch-none ${activeTool === 'draw' ? 'cursor-crosshair' : 'pointer-events-none'}`}
                        onPointerDown={(event) => {
                          if (activeTool !== 'draw') return
                          drawPointerRef.current = event.pointerId
                          event.currentTarget.setPointerCapture(event.pointerId)
                          addMarkerPoint(event, true)
                        }}
                        onPointerMove={(event) => {
                          if (drawPointerRef.current === event.pointerId) addMarkerPoint(event)
                        }}
                        onPointerUp={(event) => {
                          if (drawPointerRef.current === event.pointerId) drawPointerRef.current = null
                        }}
                        onPointerCancel={() => {
                          drawPointerRef.current = null
                        }}
                      >
                        {strokes.map((stroke, index) => (
                          <polyline
                            key={index}
                            points={stroke.map((point) => `${point.x * 1000},${point.y * 1000}`).join(' ')}
                            fill="none"
                            stroke="#ff5a1f"
                            strokeWidth="9"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                      </svg>
                      {emojis.map((point) => (
                        <span
                          key={point.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`Move ${point.emoji} sticker`}
                          onPointerDown={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            setSelectedStickerId(point.id)
                            const bounds = previewFrameRef.current?.getBoundingClientRect()
                            if (!bounds) return
                            const pointerX = (event.clientX - bounds.left) / bounds.width
                            const pointerY = (event.clientY - bounds.top) / bounds.height
                            stickerPointerRef.current = {
                              pointerId: event.pointerId,
                              stickerId: point.id,
                              offsetX: pointerX - point.x,
                              offsetY: pointerY - point.y,
                              startClientX: event.clientX,
                              startClientY: event.clientY,
                              hasMoved: false,
                            }
                            event.currentTarget.setPointerCapture(event.pointerId)
                          }}
                          onPointerMove={(event) => {
                            if (stickerPointerRef.current?.pointerId === event.pointerId) {
                              moveStickerToPointer(event)
                            }
                          }}
                          onPointerUp={(event) => {
                            if (stickerPointerRef.current?.pointerId === event.pointerId) stickerPointerRef.current = null
                          }}
                          onPointerCancel={() => {
                            stickerPointerRef.current = null
                          }}
                          onClick={(event) => {
                            event.stopPropagation()
                            setSelectedStickerId(point.id)
                          }}
                          className={`noto-color-emoji-regular absolute z-10 -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab select-none drop-shadow active:cursor-grabbing ${
                            selectedStickerId === point.id ? 'rounded-md ring-2 ring-orange-400 ring-offset-2 ring-offset-black/20' : ''
                          }`}
                          style={{
                            left: `${point.x * 100}%`,
                            top: `${point.y * 100}%`,
                            fontSize: `${Math.max(20, (previewFrameRef.current?.clientWidth ?? previewFrameWidth) * point.size)}px`,
                          }}
                        >
                          {point.emoji}
                        </span>
                      ))}
                      {caption && (
                        <div className="absolute inset-x-3 bottom-4 z-20 flex flex-col gap-2">
                          <p className="pointer-events-none rounded-lg bg-black/40 px-2.5 py-2 text-center text-xs font-medium text-white backdrop-blur-sm">
                            {extractStoryLink(caption)?.residualText || caption}
                          </p>
                          <PostLinkPreview
                            text={caption}
                            variant="story"
                            debounceMs={400}
                            dismissible
                            allowPrimarySelect
                            onStateChange={(state) => {
                              storyLinkPreviewRef.current = state
                            }}
                          />
                        </div>
                      )}
                      {activeTool === 'draw' && (
                        <span className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-black/45 px-3 py-1 text-[10px] font-medium text-white">
                          Draw on your story
                        </span>
                      )}
                    </div>
                  ) : media ? (
                    <video
                      src={media.preview}
                      autoPlay
                      muted
                      loop
                      playsInline
                      onLoadedMetadata={(event) => {
                        const duration = event.currentTarget.duration
                        if (!Number.isFinite(duration) || duration <= 0) return
                        setVideoDuration(duration)
                        setTrimEnd((currentEnd) => Math.min(
                          duration,
                          MAX_STORY_DURATION_SECONDS,
                          currentEnd || MAX_STORY_DURATION_SECONDS,
                        ))
                        if (duration > MAX_STORY_DURATION_SECONDS) setActiveTool('trim')
                      }}
                      onTimeUpdate={(event) => {
                        if (videoDuration > 0 && trimEnd > trimStart && event.currentTarget.currentTime < trimStart) {
                          event.currentTarget.currentTime = trimStart
                        } else if (videoDuration > 0 && trimEnd > trimStart && event.currentTarget.currentTime >= trimEnd) {
                          event.currentTarget.currentTime = trimStart
                        }
                      }}
                      className="absolute inset-0 h-full w-full object-contain"
                    />
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-end gap-2 border-t border-slate-100 p-3 dark:border-white/10">
                <label htmlFor="create-story-caption" className="sr-only">Write a caption</label>
                <div className="relative min-w-0 flex-1">
                  <button
                    type="button"
                    aria-label="Add emoji to caption"
                    aria-expanded={showCaptionEmojiPicker}
                    onClick={() => setShowCaptionEmojiPicker((open) => !open)}
                    className="absolute left-1.5 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-200 hover:text-orange-500 dark:text-slate-300 dark:hover:bg-white/10"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  <input
                    id="create-story-caption"
                    type="text"
                    value={caption}
                    onChange={(event) => setCaption(event.target.value.slice(0, MAX_CAPTION_LENGTH))}
                    maxLength={MAX_CAPTION_LENGTH}
                    placeholder="Write a caption..."
                    className="h-10 w-full rounded-full border border-slate-200 bg-slate-50 py-0 pl-10 pr-4 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-orange-400 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                  />
                  {showCaptionEmojiPicker && (
                    <div className="absolute bottom-full left-0 z-40 mb-2 flex w-[min(280px,calc(100vw-64px))] flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-slate-900">
                      {STORY_EMOJIS.map((emoji, index) => (
                        <button
                          key={`${emoji}-${index}`}
                          type="button"
                          aria-label={`Add ${emoji} to caption`}
                          onClick={() => {
                            setCaption((current) => `${current}${emoji}`.slice(0, MAX_CAPTION_LENGTH))
                            setShowCaptionEmojiPicker(false)
                          }}
                          className="noto-color-emoji-regular rounded-lg px-2 py-1 text-lg transition hover:bg-slate-100 dark:hover:bg-white/10"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={(event) => void selectFiles(event.currentTarget.files)}
                  className="sr-only"
                  tabIndex={-1}
                />
              </div>
              <div className="flex shrink-0 items-center justify-between px-4 pb-2 text-[10px] text-slate-400">
                <button
                  type="button"
                  onClick={() => setMode('text')}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 font-medium text-slate-600 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-600 dark:border-white/10 dark:text-slate-300 dark:hover:bg-orange-500/10 dark:hover:text-orange-300"
                >
                  <Type className="h-3 w-3" /> Text story
                </button>
                <span>{caption.length}/{MAX_CAPTION_LENGTH}</span>
              </div>
            </div>
          )}
        </section>
      </div>
    </Portal>
  )
}
