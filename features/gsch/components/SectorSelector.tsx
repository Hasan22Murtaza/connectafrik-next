'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiClient, ApiError } from '@/lib/api-client'
import { GSCH_FIELD, GSCH_LABEL, GSCH_MUTED } from '@/features/gsch/constants/styles'
import type { GschSector, GschSectorSelection } from '@/shared/types/gsch'

type Props = {
  value: string[]
  onChange: (sectorIds: string[]) => void
  label?: string
  placeholder?: string
  multiple?: boolean
  disabled?: boolean
  featuredOnly?: boolean
  className?: string
  /** When true, shows selected sectors as chips with remove */
  showChips?: boolean
  /** Called when the sector catalog finishes loading (for parent name lookups) */
  onSectorsLoaded?: (sectors: GschSector[]) => void
}

export default function SectorSelector({
  value,
  onChange,
  label = 'Industry',
  placeholder = 'Search industries…',
  multiple = true,
  disabled = false,
  featuredOnly = false,
  className = '',
  showChips = true,
  onSectorsLoaded,
}: Props) {
  const [sectors, setSectors] = useState<GschSector[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const onSectorsLoadedRef = useRef(onSectorsLoaded)
  onSectorsLoadedRef.current = onSectorsLoaded

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (featuredOnly) params.set('featured', '1')
      const payload = await apiClient.get<{ data: GschSector[] }>(
        `/api/gsch/sectors?${params.toString()}`
      )
      const next = payload?.data || []
      setSectors(next)
      onSectorsLoadedRef.current?.(next)
    } catch (err) {
      setSectors([])
      setError(err instanceof ApiError ? err.message : 'Failed to load industries')
    } finally {
      setLoading(false)
    }
  }, [featuredOnly])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return sectors
    return sectors.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
    )
  }, [sectors, query])

  const selectedSet = useMemo(() => new Set(value), [value])

  function toggle(id: string) {
    if (disabled) return
    if (!multiple) {
      onChange(value.includes(id) ? [] : [id])
      setOpen(false)
      setQuery('')
      return
    }
    if (selectedSet.has(id)) {
      onChange(value.filter((v) => v !== id))
    } else {
      onChange([...value, id])
    }
  }

  const selectedSectors = sectors.filter((s) => selectedSet.has(s.id))

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label ? <label className={GSCH_LABEL}>{label}</label> : null}

      <input
        type="search"
        className={GSCH_FIELD}
        placeholder={loading ? 'Loading industries…' : placeholder}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        disabled={disabled || loading}
        aria-label={label || 'Search industries'}
        aria-expanded={open}
        aria-haspopup="listbox"
        autoComplete="off"
      />

      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}

      {showChips && selectedSectors.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {selectedSectors.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={disabled}
              onClick={() => toggle(s.id)}
              className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-1 text-xs font-medium text-content"
              title="Remove"
            >
              {s.name}
              <span aria-hidden>×</span>
            </button>
          ))}
        </div>
      ) : null}

      {open ? (
        <div
          className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-md"
          role="listbox"
          aria-multiselectable={multiple}
          aria-label={label || 'Industry'}
        >
          {loading ? (
            <p className={`px-3 py-4 ${GSCH_MUTED}`}>Loading…</p>
          ) : filtered.length === 0 ? (
            <p className={`px-3 py-4 ${GSCH_MUTED}`}>No industries found</p>
          ) : (
            filtered.map((s) => {
              const checked = selectedSet.has(s.id)
              return (
                <button
                  key={s.id}
                  type="button"
                  role="option"
                  aria-selected={checked}
                  disabled={disabled}
                  onClick={() => toggle(s.id)}
                  className={`flex w-full items-center gap-2.5 border-b border-border/60 px-3 py-2 text-left text-sm last:border-b-0 ${
                    checked ? 'bg-primary/5' : 'hover:bg-surface-secondary'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-surface'
                    }`}
                    aria-hidden
                  >
                    {checked ? (
                      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M2.5 6.5 5 9l4.5-6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1 font-medium text-content">{s.name}</span>
                </button>
              )
            })
          )}
        </div>
      ) : null}
    </div>
  )
}

/** Convert selected sector IDs (+ optional sub-sector map) into assignment selections */
export function buildSectorSelections(
  sectorIds: string[],
  subSectorIdsBySector: Record<string, string[]> = {}
): GschSectorSelection[] {
  return sectorIds.map((sector_id) => ({
    sector_id,
    sub_sector_ids: subSectorIdsBySector[sector_id] || [],
  }))
}
