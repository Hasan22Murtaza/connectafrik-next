'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiClient, ApiError } from '@/lib/api-client'
import { GSCH_FIELD, GSCH_LABEL, GSCH_MUTED } from '@/features/gsch/constants/styles'
import type { GschSubSector } from '@/shared/types/gsch'

type Props = {
  sectorId: string | null
  value: string[]
  onChange: (subSectorIds: string[]) => void
  label?: string
  placeholder?: string
  multiple?: boolean
  disabled?: boolean
  className?: string
  emptyMessage?: string
}

export default function SubSectorSelector({
  sectorId,
  value,
  onChange,
  label = 'Sub-industry',
  placeholder = 'Search sub-industries…',
  multiple = true,
  disabled = false,
  className = '',
  emptyMessage = 'Search after selecting an industry',
}: Props) {
  const [items, setItems] = useState<GschSubSector[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    if (!sectorId) {
      setItems([])
      return
    }
    setLoading(true)
    setError(null)
    try {
      const payload = await apiClient.get<{ data: GschSubSector[] }>(
        `/api/gsch/sectors/${sectorId}/sub-sectors`
      )
      setItems(payload?.data || [])
    } catch (err) {
      setItems([])
      setError(err instanceof ApiError ? err.message : 'Failed to load sub-industries')
    } finally {
      setLoading(false)
    }
  }, [sectorId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    setQuery('')
    setOpen(false)
  }, [sectorId])

  // Drop selections that no longer belong to the current sector
  useEffect(() => {
    if (!sectorId) {
      if (value.length) onChange([])
      return
    }
    if (!items.length) return
    const valid = new Set(items.map((i) => i.id))
    const next = value.filter((id) => valid.has(id))
    if (next.length !== value.length) onChange(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only sync when items/sector change
  }, [sectorId, items])

  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
    )
  }, [items, query])

  const selectedSet = useMemo(() => new Set(value), [value])

  function toggle(id: string) {
    if (disabled || !sectorId) return
    if (!multiple) {
      onChange(value.includes(id) ? [] : [id])
      setOpen(false)
      setQuery('')
      return
    }
    if (selectedSet.has(id)) onChange(value.filter((v) => v !== id))
    else onChange([...value, id])
  }

  const inactive = !sectorId

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label ? <label className={GSCH_LABEL}>{label}</label> : null}

      <input
        type="search"
        className={GSCH_FIELD}
        placeholder={
          inactive
            ? emptyMessage
            : loading
              ? 'Loading…'
              : placeholder
        }
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          if (!inactive) setOpen(true)
        }}
        onFocus={() => {
          if (!inactive) setOpen(true)
        }}
        disabled={disabled || inactive || loading}
        aria-label={label || 'Search sub-industries'}
        aria-expanded={open}
        aria-haspopup="listbox"
        autoComplete="off"
      />

      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}

      {value.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {items
            .filter((s) => selectedSet.has(s.id))
            .map((s) => (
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

      {open && !inactive ? (
        <div
          className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-md"
          role="listbox"
          aria-multiselectable={multiple}
        >
          {loading ? (
            <p className={`px-3 py-4 ${GSCH_MUTED}`}>Loading…</p>
          ) : filtered.length === 0 ? (
            <p className={`px-3 py-4 ${GSCH_MUTED}`}>No sub-industries found</p>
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
