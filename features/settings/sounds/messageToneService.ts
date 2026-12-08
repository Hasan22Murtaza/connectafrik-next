import { getMessageToneUrl } from './soundPreferences'

const MESSAGE_TONE_COOLDOWN_MS = 1200

let messageAudio: HTMLAudioElement | null = null
let previewAudio: HTMLAudioElement | null = null
let lastMessageToneAt = 0

function stopAudio(audio: HTMLAudioElement | null) {
  if (!audio) return
  audio.pause()
  audio.currentTime = 0
}

/** One-shot play for an incoming message (deduped briefly). */
export async function playMessageTone(): Promise<void> {
  if (typeof window === 'undefined') return
  const now = Date.now()
  if (now - lastMessageToneAt < MESSAGE_TONE_COOLDOWN_MS) return
  lastMessageToneAt = now

  stopAudio(messageAudio)
  messageAudio = null

  const audio = new Audio(getMessageToneUrl())
  audio.loop = false
  audio.volume = 0.75
  audio.preload = 'auto'
  messageAudio = audio

  try {
    await audio.play()
  } catch {
    /* autoplay blocked — ignore for message pings */
  }
}

/**
 * Preview a tone in settings. Stops any previous preview.
 * Pass `loop: true` for call ringtone previews.
 */
export async function previewTone(
  url: string,
  options?: { loop?: boolean; volume?: number; onEnded?: () => void }
): Promise<{ stop: () => void }> {
  stopPreviewTone()

  const audio = new Audio(url)
  audio.loop = Boolean(options?.loop)
  audio.volume = options?.volume ?? 0.7
  audio.preload = 'auto'
  previewAudio = audio

  const stop = () => {
    if (previewAudio === audio) {
      stopAudio(audio)
      previewAudio = null
    }
  }

  audio.addEventListener(
    'ended',
    () => {
      stop()
      options?.onEnded?.()
    },
    { once: true }
  )

  try {
    await audio.play()
  } catch {
    stop()
    options?.onEnded?.()
  }

  return { stop }
}

export function stopPreviewTone(): void {
  stopAudio(previewAudio)
  previewAudio = null
}
