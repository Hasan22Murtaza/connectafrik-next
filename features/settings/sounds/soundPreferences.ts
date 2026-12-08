/**
 * Device-local call ringtone + message tone preferences.
 * Stored in localStorage (same pattern as chat themes) — not synced to the account.
 */

import {
  DEFAULT_CALL_RINGTONE_ID,
  DEFAULT_MESSAGE_TONE_ID,
  getToneById,
  isSoundToneId,
  type SoundToneId,
} from './soundCatalog'

export const SOUND_PREFERENCES_STORAGE_KEY = 'cribstalk:sound_preferences'
export const SOUND_PREFERENCES_CHANGED_EVENT = 'cribstalk:sound-preferences-changed'

export type SoundPreferences = {
  callRingtoneId: SoundToneId
  messageToneId: SoundToneId
}

export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = {
  callRingtoneId: DEFAULT_CALL_RINGTONE_ID,
  messageToneId: DEFAULT_MESSAGE_TONE_ID,
}

export function sanitizeSoundPreferences(raw: unknown): SoundPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SOUND_PREFERENCES }
  const obj = raw as Record<string, unknown>
  return {
    callRingtoneId: isSoundToneId(obj.callRingtoneId)
      ? obj.callRingtoneId
      : DEFAULT_CALL_RINGTONE_ID,
    messageToneId: isSoundToneId(obj.messageToneId)
      ? obj.messageToneId
      : DEFAULT_MESSAGE_TONE_ID,
  }
}

export function loadSoundPreferences(): SoundPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_SOUND_PREFERENCES }
  try {
    const raw = window.localStorage.getItem(SOUND_PREFERENCES_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_SOUND_PREFERENCES }
    return sanitizeSoundPreferences(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_SOUND_PREFERENCES }
  }
}

export function saveSoundPreferences(prefs: SoundPreferences): void {
  if (typeof window === 'undefined') return
  const next = sanitizeSoundPreferences(prefs)
  try {
    window.localStorage.setItem(SOUND_PREFERENCES_STORAGE_KEY, JSON.stringify(next))
    window.dispatchEvent(
      new CustomEvent(SOUND_PREFERENCES_CHANGED_EVENT, { detail: next })
    )
  } catch {
    /* private mode / quota */
  }
}

export function getCallRingtoneUrl(): string {
  return getToneById(loadSoundPreferences().callRingtoneId).callUrl
}

export function getMessageToneUrl(): string {
  return getToneById(loadSoundPreferences().messageToneId).messageUrl
}
