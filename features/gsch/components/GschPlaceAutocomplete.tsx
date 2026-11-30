'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Loader2, MapPin } from '@/shared/icons'
import { apiClient } from '@/lib/api-client'
import { continentFromCountry } from '@/lib/gsch/continentFromCountry'
import { GSCH_FIELD, GSCH_LABEL } from '@/features/gsch/constants/styles'
import type { ProfileLocationValue } from '@/shared/types/location'

type Prediction = { label: string; placeId: string }

export type GschPlaceSelection = {
  /** Primary place label (city name or location label). */
  name: string
  country: string
  countryCode: string
  continent: string
  state: string
  formattedAddress: string
  latitude: number | null
  longitude: number | null
}

export type GschPlaceAutocompleteProps = {
  id?: string
  label?: string
  value: string
  onChange: (value: string) => void
  onPlaceSelect: (place: GschPlaceSelection) => void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  /** Google Places Autocomplete `types` filter, e.g. `(cities)`. */
  types?: string
  className?: string
  hint?: string
}

function toSelection(details: ProfileLocationValue, fallbackLabel: string): GschPlaceSelection {
  const name =
    details.city?.trim() ||
    fallbackLabel.split(',')[0]?.trim() ||
    details.formattedAddress?.trim() ||
    ''
  const country = details.country?.trim() || ''
  const countryCode = details.countryCode?.trim() || ''
  return {
    name,
    country,
    countryCode,
    continent: continentFromCountry(countryCode, country),
    state: details.state?.trim() || '',
    formattedAddress: details.formattedAddress?.trim() || fallbackLabel,
    latitude:
      details.latitude != null && Number.isFinite(Number(details.latitude))
        ? Number(details.latitude)
        : null,
    longitude:
      details.longitude != null && Number.isFinite(Number(details.longitude))
        ? Number(details.longitude)
        : null,
  }
}

/**
 * Google Places-powered search field for Global Hub forms.
 * Selecting a suggestion returns structured city/country/state/continent/coords.
 */
export default function GschPlaceAutocomplete({
  id,
  label = 'Search location',
  value,
  onChange,
  onPlaceSelect,
  placeholder = 'Start typing a city…',
  disabled = false,
  required = false,
  types = '(cities)',
  className = '',
  hint = '',
}: GschPlaceAutocompleteProps) {
  const autoId = useId()
  const inputId = id || `${autoId}-place`
  const sessionTokenRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`
  )
  const wrapRef = useRef<HTMLDivElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [suggestions, setSuggestions] = useState<Prediction[]>([])

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  const runSearch = useCallback(
    async (q: string) => {
      if (q.trim().length < 2) {
        setSuggestions([])
        return
      }
      setLoading(true)
      try {
        const params: Record<string, string> = {
          q: q.trim(),
          sessionToken: sessionTokenRef.current,
        }
        if (types) params.types = types
        const res = await apiClient.get<{ results: Prediction[] }>(
          '/api/location-search',
          params
        )
        setSuggestions(Array.isArray(res.results) ? res.results : [])
      } catch {
        setSuggestions([])
      } finally {
        setLoading(false)
      }
    },
    [types]
  )

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (value.trim().length < 2) {
      setSuggestions([])
      return
    }
    debounceRef.current = setTimeout(() => {
      void runSearch(value)
    }, 300)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [value, runSearch])

  const pick = async (p: Prediction) => {
    setLoading(true)
    setOpen(false)
    try {
      const res = await apiClient.get<{ details: ProfileLocationValue }>(
        '/api/location-search',
        {
          placeId: p.placeId,
          sessionToken: sessionTokenRef.current,
        }
      )
      if (res.details) {
        const selection = toSelection(res.details, p.label)
        onChange(selection.name)
        onPlaceSelect(selection)
      } else {
        onChange(p.label.split(',')[0]?.trim() || p.label)
      }
      sessionTokenRef.current =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`
    } catch {
      onChange(p.label.split(',')[0]?.trim() || p.label)
    } finally {
      setLoading(false)
      setSuggestions([])
    }
  }

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      {label ? (
        <label htmlFor={inputId} className={GSCH_LABEL}>
          {label}
          {required ? <span className="ml-0.5 text-red-500">*</span> : null}
        </label>
      ) : null}
      <div className="relative">
        <MapPin
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-tertiary"
          aria-hidden
        />
        <input
          id={inputId}
          type="search"
          autoComplete="off"
          disabled={disabled}
          required={required}
          value={value}
          placeholder={placeholder}
          className={`${GSCH_FIELD} !pl-10`}
          onChange={(e) => {
            onChange(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
        />
        {loading ? (
          <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-content-tertiary" />
        ) : null}
        {open && suggestions.length > 0 ? (
          <ul
            className="absolute z-50 mt-1 max-h-52 w-full overflow-auto rounded-lg border border-border bg-surface text-sm shadow-lg"
            role="listbox"
          >
            {suggestions.map((s, i) => (
              <li key={`${s.placeId}-${i}`}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left hover:bg-surface-secondary focus:bg-surface-secondary focus:outline-none"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void pick(s)}
                >
                  <span className="line-clamp-2 text-content">{s.label}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {hint ? (
        <p className="mt-1 text-xs text-content-tertiary">{hint}</p>
      ) : null}
    </div>
  )
}
