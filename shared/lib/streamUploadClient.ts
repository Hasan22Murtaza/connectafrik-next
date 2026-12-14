import * as tus from 'tus-js-client'
import { supabase } from '@/lib/supabase'
import type { UploadProgress } from '@/shared/lib/uploadClient'
import { isUploadCancelledError } from '@/shared/lib/uploadClient'

export interface StreamUploadOptions {
  onProgress?: (progress: UploadProgress) => void
  signal?: AbortSignal
  /** Resume an unfinished Stream video id when available. */
  resumeVideoId?: string
  title?: string
}

export interface StreamUploadResponse {
  publicUrl: string
  playlistUrl: string
  thumbnailUrl: string
  mp4Url: string
  videoId: string
  libraryId: string
}

type StreamAuthorizePayload = {
  videoId: string
  libraryId: string
  expirationTime: number
  signature: string
  tusEndpoint: string
  playlistUrl: string
  thumbnailUrl: string
  mp4Url: string
  publicUrl: string
}

async function getAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) {
    throw new Error('You must be logged in to upload videos')
  }
  return data.session.access_token
}

function resumeStorageKey(file: File): string {
  return `bunny-stream:${file.name}:${file.size}:${file.lastModified}`
}

/**
 * Upload a video to Bunny Stream via TUS (resumable, chunked).
 * Returns the HLS playlist URL to store in the DB (same shape as CDN publicUrl).
 */
export async function uploadVideoToBunnyStream(
  file: File,
  options: StreamUploadOptions = {}
): Promise<StreamUploadResponse> {
  if (!file.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name)) {
    throw new Error('Only video files can be uploaded to Bunny Stream')
  }

  const token = await getAccessToken()
  const savedVideoId =
    options.resumeVideoId ||
    (typeof localStorage !== 'undefined'
      ? localStorage.getItem(resumeStorageKey(file)) || undefined
      : undefined)

  const authorizeResponse = await fetch('/api/upload/stream/authorize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      filename: options.title || file.name || 'video',
      contentType: file.type || 'video/mp4',
      videoId: savedVideoId,
      size: file.size,
    }),
    signal: options.signal,
  })

  const payload = await authorizeResponse.json().catch(() => ({}))
  if (!authorizeResponse.ok || payload?.success === false) {
    throw new Error(payload?.message || `Stream authorize failed (HTTP ${authorizeResponse.status})`)
  }

  const auth = (payload?.data ?? payload) as StreamAuthorizePayload
  if (!auth?.videoId || !auth?.signature || !auth?.tusEndpoint) {
    throw new Error('Stream authorization did not return upload credentials')
  }

  try {
    localStorage.setItem(resumeStorageKey(file), auth.videoId)
  } catch {
    /* private mode / SSR */
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      fn()
    }

    const upload = new tus.Upload(file, {
      endpoint: auth.tusEndpoint,
      retryDelays: [0, 1000, 3000, 5000, 10000, 20000],
      chunkSize: 5 * 1024 * 1024,
      headers: {
        AuthorizationSignature: auth.signature,
        AuthorizationExpire: String(auth.expirationTime),
        VideoId: auth.videoId,
        LibraryId: String(auth.libraryId),
      },
      metadata: {
        filename: file.name || 'video',
        filetype: file.type || 'video/mp4',
        title: options.title || file.name || 'video',
      },
      onError(error) {
        finish(() => reject(error instanceof Error ? error : new Error(String(error))))
      },
      onProgress(bytesUploaded, bytesTotal) {
        if (!options.onProgress || !bytesTotal) return
        options.onProgress({
          loaded: bytesUploaded,
          total: bytesTotal,
          percent: Math.round((bytesUploaded / bytesTotal) * 100),
        })
      },
      onSuccess() {
        finish(() => resolve())
      },
      onShouldRetry(error, _retryAttempt, _options) {
        const status = error.originalResponse?.getStatus?.()
        if (status && status >= 400 && status < 500 && status !== 409 && status !== 423) {
          return false
        }
        return true
      },
    })

    const abort = () => {
      try {
        upload.abort(true)
      } catch {
        /* ignore */
      }
      finish(() => reject(new Error('Upload cancelled')))
    }

    if (options.signal) {
      if (options.signal.aborted) {
        abort()
        return
      }
      options.signal.addEventListener('abort', abort, { once: true })
    }

    void upload.findPreviousUploads().then((previous) => {
      if (previous.length > 0 && savedVideoId && auth.videoId === savedVideoId) {
        upload.resumeFromPreviousUpload(previous[0])
      }
      upload.start()
    }).catch(() => {
      upload.start()
    })
  })

  try {
    localStorage.removeItem(resumeStorageKey(file))
  } catch {
    /* ignore */
  }

  return {
    publicUrl: auth.publicUrl || auth.playlistUrl,
    playlistUrl: auth.playlistUrl,
    thumbnailUrl: auth.thumbnailUrl,
    mp4Url: auth.mp4Url,
    videoId: auth.videoId,
    libraryId: String(auth.libraryId),
  }
}

export { isUploadCancelledError }
