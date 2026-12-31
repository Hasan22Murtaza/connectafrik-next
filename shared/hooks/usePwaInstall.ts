'use client'

import { useCallback, useEffect, useSyncExternalStore } from 'react'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type InstallOutcome = 'accepted' | 'dismissed' | 'ios' | 'unavailable'

type PwaSnapshot = {
  prompt: BeforeInstallPromptEvent | null
  installed: boolean
  iosGuide: boolean
}

const SERVER_SNAPSHOT: PwaSnapshot = {
  prompt: null,
  installed: false,
  iosGuide: false,
}

let cachedPrompt: BeforeInstallPromptEvent | null = null
let installedFromEvent = false
const listeners = new Set<() => void>()
let snapshot: PwaSnapshot = SERVER_SNAPSHOT

function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const iOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isWebkit = /WebKit/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)
  return iOS && isWebkit
}

function readSnapshot(): PwaSnapshot {
  const installed = installedFromEvent || isStandaloneDisplay()
  return {
    prompt: cachedPrompt,
    installed,
    iosGuide: !installed && isIosSafari(),
  }
}

function emit() {
  const next = readSnapshot()
  if (
    snapshot.prompt === next.prompt &&
    snapshot.installed === next.installed &&
    snapshot.iosGuide === next.iosGuide
  ) {
    return
  }
  snapshot = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  emit()
  return () => {
    listeners.delete(listener)
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    cachedPrompt = event as BeforeInstallPromptEvent
    emit()
  })

  window.addEventListener('appinstalled', () => {
    cachedPrompt = null
    installedFromEvent = true
    emit()
  })
}

export function usePwaInstall() {
  const { prompt, installed, iosGuide } = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => SERVER_SNAPSHOT
  )

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const isProduction =
      !window.location.hostname.includes('localhost') &&
      !window.location.hostname.includes('127.0.0.1')
    const swPath = isProduction ? '/sw-enhanced.js' : '/sw.js'
    void navigator.serviceWorker.register(swPath, { scope: '/' }).catch(() => undefined)
  }, [])

  const install = useCallback(async (): Promise<InstallOutcome> => {
    if (!prompt) {
      return iosGuide ? 'ios' : 'unavailable'
    }

    await prompt.prompt()
    const { outcome } = await prompt.userChoice
    cachedPrompt = null
    if (outcome === 'accepted') {
      installedFromEvent = true
    }
    emit()
    return outcome
  }, [prompt, iosGuide])

  return {
    canInstall: !installed,
    isIosGuide: iosGuide && !prompt,
    installed,
    install,
  }
}
