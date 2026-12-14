'use client'

import React, { useEffect, useRef, useState, type ReactNode } from 'react'
import { Search, Smile, Sticker as StickerIcon } from '@/shared/icons'
import { apiClient } from '@/lib/api-client'

interface Sticker {
  id: string
  name: string
  pack: string
  previewUrl: string
  sendUrl: string
}

interface StickerPack {
  slug: string
  name: string
  count: number
  coverUrl: string | null
}

interface MssgsStickerPickerProps {
  open: boolean
  activeTab: 'emoji' | 'stickers'
  onClose: () => void
  onTabChange: (tab: 'emoji' | 'stickers') => void
  onSelect: (url: string) => void
  emojiContent: ReactNode
}

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as JsonRecord
    : null
}

function readString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed || null
}

function readUrl(value: unknown): string | null {
  const candidate = readString(value) || readString(asRecord(value)?.url)
  if (!candidate) return null
  try {
    const url = new URL(candidate)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function readCollection(payload: unknown, key: 'stickers' | 'packs'): unknown[] {
  const root = asRecord(payload)
  if (!root) throw new Error(`Sticker service returned an unexpected ${key} response`)
  if (Array.isArray(root[key])) return root[key]

  const data = root.data
  if (Array.isArray(data)) return data
  const dataRecord = asRecord(data)
  if (dataRecord && Array.isArray(dataRecord[key])) return dataRecord[key]
  const pack = asRecord(root.pack)
  if (pack && Array.isArray(pack[key])) return pack[key]
  throw new Error(`Sticker service returned an unexpected ${key} response`)
}

function normalizeSticker(value: unknown): Sticker | null {
  const sticker = asRecord(value)
  if (!sticker) return null
  const animationUrl = readUrl(sticker.animation) || readUrl(sticker.animation_url)
  const posterUrl = readUrl(sticker.poster) || readUrl(sticker.poster_url)
  const thumbnailUrl = readUrl(sticker.thumbnail) || readUrl(sticker.thumbnail_url)
  const sendUrl = animationUrl || posterUrl
  if (!sendUrl) return null

  const pack = typeof sticker.pack === 'string'
    ? sticker.pack
    : readString(asRecord(sticker.pack)?.slug) || ''
  return {
    id: readString(sticker.id) || sendUrl,
    name: readString(sticker.name) || 'Sticker',
    pack,
    previewUrl: thumbnailUrl || posterUrl || animationUrl || sendUrl,
    sendUrl,
  }
}

function normalizePack(value: unknown): StickerPack | null {
  const pack = asRecord(value)
  const slug = readString(pack?.slug)
  if (!pack || !slug) return null
  const count = Number(pack.count)
  return {
    slug,
    name: readString(pack.name) || slug,
    count: Number.isFinite(count) && count > 0 ? count : 0,
    coverUrl: readUrl(pack.cover) || readUrl(pack.thumbnail) || readUrl(pack.cover_url),
  }
}

async function fetchStickerApi(
  params: { resource: 'stickers' | 'packs'; pack?: string; q?: string },
  signal: AbortSignal
): Promise<unknown> {
  return apiClient.get<unknown>('/api/chat/stickers', params, { signal, bypassCache: true })
}

async function fetchStickers(
  options: { pack?: string; query?: string },
  signal: AbortSignal
): Promise<Sticker[]> {
  const payload = await fetchStickerApi(
    { resource: 'stickers', pack: options.pack, q: options.query },
    signal
  )
  return readCollection(payload, 'stickers')
    .map(normalizeSticker)
    .filter((sticker): sticker is Sticker => Boolean(sticker))
}

async function fetchPacks(signal: AbortSignal): Promise<StickerPack[]> {
  const payload = await fetchStickerApi({ resource: 'packs' }, signal)
  return readCollection(payload, 'packs')
    .map(normalizePack)
    .filter((pack): pack is StickerPack => Boolean(pack))
}

export default function MssgsStickerPicker({
  open,
  activeTab,
  onClose,
  onTabChange,
  onSelect,
  emojiContent,
}: MssgsStickerPickerProps) {
  const [query, setQuery] = useState('')
  const [selectedPack, setSelectedPack] = useState<string | null>(null)
  const [packs, setPacks] = useState<StickerPack[]>([])
  const [stickers, setStickers] = useState<Sticker[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingPacks, setIsLoadingPacks] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [packsError, setPacksError] = useState<string | null>(null)
  const [packsLoaded, setPacksLoaded] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open || activeTab !== 'stickers' || packsLoaded) return
    const controller = new AbortController()
    setIsLoadingPacks(true)
    setPacksError(null)
    fetchPacks(controller.signal)
      .then(setPacks)
      .then(() => setPacksLoaded(true))
      .catch((fetchError: unknown) => {
        if (controller.signal.aborted) return
        setPacksError(fetchError instanceof Error ? fetchError.message : 'Unable to load sticker packs')
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingPacks(false)
      })
    return () => controller.abort()
  }, [open, activeTab, packsLoaded])

  useEffect(() => {
    if (!open || activeTab !== 'stickers') return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setIsLoading(true)
      setError(null)
      try {
        setStickers(
          await fetchStickers(
            { pack: selectedPack || undefined, query: query.trim() || undefined },
            controller.signal
          )
        )
      } catch (fetchError) {
        if (controller.signal.aborted) return
        setError(fetchError instanceof Error ? fetchError.message : 'Unable to load stickers')
        setStickers([])
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }, query.trim() && !selectedPack ? 350 : 0)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [open, activeTab, query, selectedPack])

  useEffect(() => {
    if (!open) return
    if (activeTab === 'stickers') searchInputRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, activeTab, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-label="Emoji and sticker picker"
      className={`absolute bottom-full left-2 z-[90] mb-2 flex max-h-[min(70dvh,520px)] w-[min(400px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_8px_28px_rgba(11,20,26,0.2)] ${
        activeTab === 'emoji' ? 'border-0' : 'border border-border'
      }`}
    >
      {activeTab === 'emoji' ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">{emojiContent}</div>
      ) : (
        <>
      <label className="relative mx-3 mt-3 flex h-10 shrink-0 items-center gap-2 rounded-full border border-border px-3 focus-within:border-primary-500">
        <Search className="h-4 w-4 shrink-0 text-content-tertiary" aria-hidden />
        <input
          ref={searchInputRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setSelectedPack(null)
          }}
          placeholder="Search stickers"
          aria-label="Search stickers"
          className="min-w-0 flex-1 bg-transparent text-sm text-content outline-none placeholder:text-content-tertiary"
        />
      </label>

      <div className="mt-2 flex shrink-0 gap-1.5 overflow-x-auto px-3 pb-2 scrollbar-thin">
        <button
          type="button"
          onClick={() => setSelectedPack(null)}
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${
            selectedPack
              ? 'bg-surface-secondary text-content-secondary'
              : 'bg-primary-100 text-primary-700 dark:bg-primary-500/20 dark:text-primary-300'
          }`}
        >
          All
        </button>
        {packs.map((pack) => (
          <button
            key={pack.slug}
            type="button"
            onClick={() => {
              setQuery('')
              setSelectedPack(pack.slug)
            }}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${
              selectedPack === pack.slug
                ? 'bg-primary-100 text-primary-700 dark:bg-primary-500/20 dark:text-primary-300'
                : 'bg-surface-secondary text-content-secondary'
            }`}
            title={`${pack.name}${pack.count ? ` · ${pack.count}` : ''}`}
          >
            {pack.name}
          </button>
        ))}
        {isLoadingPacks ? <span className="shrink-0 px-2 py-1.5 text-xs text-content-tertiary">Loading packs…</span> : null}
      </div>

      {packsError ? (
        <p className="px-3 pb-2 text-xs text-amber-700 dark:text-amber-300">{packsError}</p>
      ) : null}

      <div className="min-h-28 flex-1 overflow-y-auto border-t border-border p-2">
        {isLoading ? (
          <div className="flex min-h-32 items-center justify-center text-sm text-content-secondary">
            Loading stickers…
          </div>
        ) : error ? (
          <div className="flex min-h-32 items-center justify-center px-4 text-center text-sm text-content-secondary">
            {error}
          </div>
        ) : stickers.length === 0 ? (
          <div className="flex min-h-32 items-center justify-center text-sm text-content-secondary">
            No stickers found
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-1.5">
            {stickers.map((sticker) => (
              <button
                key={sticker.id}
                type="button"
                onClick={() => onSelect(sticker.sendUrl)}
                className="flex aspect-square min-w-0 items-center justify-center overflow-hidden rounded-xl p-1 transition hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500"
                aria-label={`Send ${sticker.name} sticker`}
                title={sticker.name}
              >
                <img
                  src={sticker.previewUrl}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-contain"
                />
              </button>
            ))}
          </div>
        )}
      </div>

        </>
      )}
      <div className="flex shrink-0 justify-center border-t border-border bg-surface-secondary/70 px-3 py-2">
        <div className="flex items-center rounded-full border border-border bg-surface p-0.5 shadow-sm">
          {([
            { id: 'emoji', label: 'Emoji', Icon: Smile },
            { id: 'stickers', label: 'Sticker', Icon: StickerIcon },
          ] as const).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`flex h-9 min-w-[68px] items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                activeTab === id
                  ? 'bg-orange-50 text-orange-500 dark:bg-orange-500/20 dark:text-orange-400'
                  : 'text-content-secondary hover:bg-surface-hover'
              }`}
              aria-pressed={activeTab === id}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
