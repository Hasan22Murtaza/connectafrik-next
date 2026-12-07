export type SoundToneId = 'classic' | 'calm' | 'bossa' | 'groove' | 'hello'

export type SoundTone = {
  id: SoundToneId
  label: string
  /** Short clip for message alerts and settings preview. */
  messageUrl: string
  /** Looping clip for incoming calls. */
  callUrl: string
}

export const SOUND_TONES: SoundTone[] = [
  {
    id: 'classic',
    label: 'Classic',
    messageUrl: '/assets/sounds/classic.wav',
    callUrl: '/assets/sounds/classic_ringing.wav',
  },
  {
    id: 'calm',
    label: 'Calm',
    messageUrl: '/assets/sounds/calm.wav',
    callUrl: '/assets/sounds/calm_ringing.wav',
  },
  {
    id: 'bossa',
    label: 'Bossa',
    messageUrl: '/assets/sounds/bossa.wav',
    callUrl: '/assets/sounds/bossa_ringing.wav',
  },
  {
    id: 'groove',
    label: 'Groove',
    messageUrl: '/assets/sounds/groove.wav',
    callUrl: '/assets/sounds/groove_ringing.wav',
  },
  {
    id: 'hello',
    label: 'Hello',
    messageUrl: '/assets/sounds/hello.wav',
    callUrl: '/assets/sounds/hello_ringing.wav',
  },
]

export const DEFAULT_CALL_RINGTONE_ID: SoundToneId = 'classic'
export const DEFAULT_MESSAGE_TONE_ID: SoundToneId = 'classic'

export function getToneById(id: string | null | undefined): SoundTone {
  return SOUND_TONES.find((tone) => tone.id === id) ?? SOUND_TONES[0]
}

export function isSoundToneId(value: unknown): value is SoundToneId {
  return typeof value === 'string' && SOUND_TONES.some((tone) => tone.id === value)
}
