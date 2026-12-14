import type { ChatAttachment } from "@/features/chat/services/supabaseMessagingService"
import {
  uploadFileToBunny,
  type UploadProgress,
} from '@/shared/lib/uploadClient'
import { uploadVideoToBunnyStream } from '@/shared/lib/streamUploadClient'

export type { UploadProgress }

export interface UploadFilesOptions {
  onProgress?: (fileId: string, progress: UploadProgress) => void
  signal?: AbortSignal
  threadId?: string
}

export interface FileUploadResult extends ChatAttachment {
  id: string
  name: string
  url: string
  type: 'image' | 'video' | 'file'
  size: number
  mimeType: string
  file?: File
  previewUrl?: string
}

const createId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return Math.random().toString(36).slice(2)
}

const resolveType = (mime: string): ChatAttachment['type'] => {
  if (!mime) return 'file'
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  return 'file'
}

const createPreviewUrl = (file: File): string => {
  if (typeof window === 'undefined') return ''
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return ''
  return URL.createObjectURL(file)
}

export const fileUploadService = {
  async fromFiles(files: FileList | File[]): Promise<FileUploadResult[]> {
    const list = Array.from(files)
    return list.map((file) => {
      const previewUrl = createPreviewUrl(file)
      return {
        id: createId(),
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        type: resolveType(file.type),
        url: previewUrl,
        previewUrl,
        file,
      }
    })
  },

  async uploadFiles(
    results: FileUploadResult[],
    options?: UploadFilesOptions
  ): Promise<FileUploadResult[]> {
    const uploaded: FileUploadResult[] = []

    for (const result of results) {
      if (options?.signal?.aborted) {
        throw new DOMException('Upload cancelled', 'AbortError')
      }

      if (!result.file) {
        uploaded.push(result)
        continue
      }

      // Videos → Bunny Stream (HLS). Images/files stay on Storage.
      // View Once / sealed blobs stay on Storage so the byte proxy can fetch them.
      const uploadFile = result.file
      const sealed = result.sealed
      const uploadedSize = result.size
      const isVideo =
        result.type === 'video' ||
        uploadFile.type.startsWith('video/') ||
        /\.(mp4|mov|webm|m4v|mkv)$/i.test(uploadFile.name)
      const useStream = isVideo && !sealed

      const { publicUrl } = useStream
        ? await uploadVideoToBunnyStream(uploadFile, {
            signal: options?.signal,
            onProgress: options?.onProgress
              ? (progress) => options.onProgress!(result.id, progress)
              : undefined,
            title: uploadFile.name,
          })
        : await uploadFileToBunny(uploadFile, {
            folder: 'chat-media',
            signal: options?.signal,
            onProgress: options?.onProgress
              ? (progress) => options.onProgress!(result.id, progress)
              : undefined,
          })

      uploaded.push({
        ...result,
        url: publicUrl,
        size: uploadedSize,
        sealed,
        file: undefined,
      })
    }

    return uploaded
  },

  revokePreviews(results: FileUploadResult[]): void {
    if (typeof window === 'undefined') return
    if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return
    results.forEach((result) => {
      const blobUrl = result.previewUrl || result.url
      if (blobUrl && blobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(blobUrl)
      }
    })
  },
}
