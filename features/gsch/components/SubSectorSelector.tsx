'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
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
  label = 'Sub-sectors',
  placeholder = 'Search sub-sectors…',
  multiple = true,
  disabled = false,
  className = '',
  emptyMessage = 'Select a sector to choose sub-sectors',
}: Props) {
  const [items, setItems] = useState<GschSubSector[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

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
      setError(err instanceof ApiError ? err.message : 'Failed to load sub-sectors')
    } finally {
      setLoading(false)
    }
  }, [sectorId])

  useEffect(() => {
    load()
  }, [load])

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
      return
    }
    if (selectedSet.has(id)) onChange(value.filter((v) => v !== id))
    else onChange([...value, id])
  }

  if (!sectorId) {
    return (
      <div className={className}>
        {label ? <label className={GSCH_LABEL}>{label}</label> : null}
        <p className={GSCH_MUTED}>{emptyMessage}</p>
      </div>
    )
  }

  return (
    <div className={className}>
      {label ? <label className={GSCH_LABEL}>{label}</label> : null}

      <input
        type="search"
        className={`${GSCH_FIELD} mb-2`}
        placeholder={loading ? 'Loading…' : placeholder}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        disabled={disabled || loading}
        aria-label={label || 'Search sub-sectors'}
      />

      {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}

      {value.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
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

      <div
        className="max-h-48 overflow-y-auto rounded-lg border border-border bg-surface"
        role="listbox"
        aria-multiselectable={multiple}
      >
        {loading ? (
          <p className={`px-3 py-4 ${GSCH_MUTED}`}>Loading…</p>
        ) : filtered.length === 0 ? (
          <p className={`px-3 py-4 ${GSCH_MUTED}`}>No sub-sectors found</p>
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
                className={`flex w-full items-center justify-between gap-2 border-b border-border/60 px-3 py-2 text-left text-sm last:border-b-0 ${
                  checked ? 'bg-primary/5' : 'hover:bg-surface-secondary'
                }`}
              >
                <span>
                  <span className="block font-medium text-content">{s.name}</span>
                  {s.description ? (
                    <span className="mt-0.5 line-clamp-1 block text-xs text-content-secondary">
                      {s.description}
                    </span>
                  ) : null}
                </span>
                {checked ? (
                  <span className="text-xs font-medium text-primary">Selected</span>
                ) : null}
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
