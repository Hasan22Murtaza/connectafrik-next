/// <reference types="google.maps" />

'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Crosshair, Info, Loader2, MapPin, X } from '@/shared/icons'
import LocationSearch from '@/shared/components/ui/LocationSearch'
import Portal from '@/shared/components/ui/Portal'
import { apiClient } from '@/lib/api-client'
import toast from 'react-hot-toast'
import { loadGoogleMaps } from '@/shared/utils/loadGoogleMaps'
import {
  emptyProfileLocation,
  type ProfileLocationValue,
} from '@/shared/types/location'
import { settingsInputClass, settingsLabelClass } from './SettingsPrimitives'

const DEFAULT_MAP_CENTER = { lat: 7.9465, lng: -1.0232 }

const modalFieldClass =
  'w-full rounded-xl border border-border bg-transparent px-4 py-3 text-sm text-content placeholder:text-content-tertiary transition-all hover:bg-transparent focus:border-primary focus:bg-transparent focus:outline-none focus:ring-0'

type SettingsLocationPickerProps = {
  value: ProfileLocationValue
  onChange: (next: ProfileLocationValue) => void
  label?: string
  disabled?: boolean
}

function displayLocation(value: ProfileLocationValue): string {
  const formatted = value.formattedAddress.trim()
  if (formatted) return formatted
  return [value.city, value.state, value.country].map((part) => part.trim()).filter(Boolean).join(', ')
}

function composeManualLocation(location: ProfileLocationValue): ProfileLocationValue {
  const country = location.country.trim()
  const state = location.state.trim()
  const city = location.city.trim()
  const formatted =
    location.formattedAddress.trim() || [city, state, country].filter(Boolean).join(', ')
  return {
    ...location,
    country,
    state,
    city,
    formattedAddress: formatted,
    address: location.address.trim() || formatted,
  }
}

function hasValidCoordinates(location: ProfileLocationValue): boolean {
  return (
    typeof location.latitude === 'number' &&
    Number.isFinite(location.latitude) &&
    typeof location.longitude === 'number' &&
    Number.isFinite(location.longitude)
  )
}

type Prediction = { label: string; placeId: string }

function RegionSuggestField({
  id,
  label,
  value,
  placeholder,
  searchSuffix,
  types = '(regions)',
  disabled,
  onChange,
  onPick,
}: {
  id: string
  label: string
  value: string
  placeholder: string
  searchSuffix?: string
  types?: string
  disabled?: boolean
  onChange: (value: string) => void
  onPick: (prediction: Prediction) => void
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sessionTokenRef = useRef('')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [suggestions, setSuggestions] = useState<Prediction[]>([])
  const query = value.trim()
  const visibleSuggestions = query.length >= 2 ? suggestions : []

  useEffect(() => {
    const onDoc = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (query.length < 2) return
    debounceRef.current = setTimeout(() => {
      if (!sessionTokenRef.current) {
        sessionTokenRef.current =
          typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `tok-${Date.now()}`
      }
      const q = searchSuffix?.trim() ? `${query}, ${searchSuffix.trim()}` : query
      setLoading(true)
      void apiClient
        .get<{ results: Prediction[] }>('/api/location-search', {
          q,
          types,
          sessionToken: sessionTokenRef.current,
        })
        .then((res) => setSuggestions(Array.isArray(res.results) ? res.results : []))
        .catch(() => setSuggestions([]))
        .finally(() => setLoading(false))
    }, 250)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [query, searchSuffix, types])

  return (
    <div ref={wrapRef} className="relative z-20">
      <label className="mb-1 block text-xs font-medium text-content-secondary" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          autoComplete="off"
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onChange={(event) => {
            onChange(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          className={modalFieldClass}
        />
        {loading ? (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-content-tertiary" />
        ) : null}
      </div>
      {open && visibleSuggestions.length > 0 ? (
        <ul
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-36 overflow-auto rounded-xl border border-border bg-surface py-1 shadow-lg"
          role="listbox"
        >
          {visibleSuggestions.map((suggestion) => (
            <li key={suggestion.placeId}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm text-content hover:bg-surface-hover"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onPick(suggestion)
                  setOpen(false)
                  setSuggestions([])
                  sessionTokenRef.current =
                    typeof crypto !== 'undefined' && crypto.randomUUID
                      ? crypto.randomUUID()
                      : `tok-${Date.now()}`
                }}
              >
                {suggestion.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

export function SettingsLocationPicker({
  value,
  onChange,
  label = 'Location',
  disabled = false,
}: SettingsLocationPickerProps) {
  const [open, setOpen] = useState(false)
  const [draftLocation, setDraftLocation] = useState(value)
  const [previewCoords, setPreviewCoords] = useState(DEFAULT_MAP_CENTER)
  const [locating, setLocating] = useState(false)
  const [mapsReady, setMapsReady] = useState(false)
  const [mapsUnavailable, setMapsUnavailable] = useState(false)
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const markerRef = useRef<google.maps.Marker | null>(null)
  const shown = displayLocation(value)

  const mapCoords = useMemo(() => {
    if (hasValidCoordinates(draftLocation)) {
      return {
        lat: draftLocation.latitude!,
        lng: draftLocation.longitude!,
      }
    }
    return previewCoords
  }, [draftLocation, previewCoords])

  const mapCoordsRef = useRef(mapCoords)

  useEffect(() => {
    mapCoordsRef.current = mapCoords
  }, [mapCoords])

  useEffect(() => {
    if (!open) return

    let cancelled = false
    loadGoogleMaps('places')
      .then((maps) => {
        if (cancelled) return
        if (maps) setMapsReady(true)
        else setMapsUnavailable(true)
      })
      .catch(() => {
        if (!cancelled) setMapsUnavailable(true)
      })

    return () => {
      cancelled = true
    }
  }, [open])

  const resolveLocationFromCoords = useCallback(async (lat: number, lng: number) => {
    setPreviewCoords({ lat, lng })
    setDraftLocation((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
      formattedAddress: prev.formattedAddress || 'Selected location',
    }))

    try {
      const res = await apiClient.get<{ details: ProfileLocationValue }>('/api/location-search', {
        lat,
        lng,
      })
      if (res.details) {
        setDraftLocation(res.details)
        return
      }
    } catch {
      // Keep the pin even if reverse geocoding fails.
    }

    setDraftLocation((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
      formattedAddress: prev.formattedAddress || 'Current location',
    }))
  }, [])

  useEffect(() => {
    if (!open || !mapsReady || !mapContainerRef.current || !window.google?.maps) return

    const maps = window.google.maps
    const center = mapCoordsRef.current
    const map = new maps.Map(mapContainerRef.current, {
      center,
      zoom: 12,
      minZoom: 2,
      maxZoom: 20,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      panControl: false,
      zoomControl: false,
      gestureHandling: 'greedy',
    })
    const marker = new maps.Marker({
      position: center,
      map,
    })

    const updateLocation = (position: google.maps.LatLng | null) => {
      if (!position) return
      marker.setPosition(position)
      void resolveLocationFromCoords(position.lat(), position.lng())
    }

    const mapClickListener = map.addListener('click', (event: google.maps.MapMouseEvent) => {
      updateLocation(event.latLng ?? null)
    })

    mapRef.current = map
    markerRef.current = marker

    return () => {
      mapClickListener.remove()
      marker.setMap(null)
      if (mapRef.current === map) mapRef.current = null
      if (markerRef.current === marker) markerRef.current = null
    }
  }, [open, mapsReady, resolveLocationFromCoords])

  useEffect(() => {
    const map = mapRef.current
    const marker = markerRef.current
    if (!map || !marker) return
    map.setCenter(mapCoords)
    marker.setPosition(mapCoords)
  }, [mapCoords])

  const handleLocateMe = useCallback(() => {
    if (!navigator.geolocation) {
      toast.error('Location is not supported by this browser')
      return
    }

    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void resolveLocationFromCoords(position.coords.latitude, position.coords.longitude).finally(
          () => setLocating(false)
        )
      },
      (error) => {
        setLocating(false)
        toast.error(
          error.code === error.PERMISSION_DENIED
            ? 'Allow location access to use your current location'
            : 'Could not get your current location'
        )
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  }, [resolveLocationFromCoords])

  const openPicker = () => {
    if (disabled) return
    setDraftLocation(value)
    setPreviewCoords(
      hasValidCoordinates(value)
        ? { lat: value.latitude!, lng: value.longitude! }
        : DEFAULT_MAP_CENTER
    )
    setOpen(true)

    if (!hasValidCoordinates(value) && value.formattedAddress.trim().length >= 2) {
      void apiClient
        .get<{ results: { label: string; placeId: string }[] }>('/api/location-search', {
          q: value.formattedAddress.trim(),
        })
        .then(async (res) => {
          const first = res.results?.[0]
          if (!first) return
          const details = await apiClient.get<{ details: ProfileLocationValue }>('/api/location-search', {
            placeId: first.placeId,
          })
          if (details.details && hasValidCoordinates(details.details)) {
            setDraftLocation((prev) => ({
              ...prev,
              ...details.details,
              formattedAddress: prev.formattedAddress || details.details.formattedAddress,
            }))
          }
        })
        .catch(() => undefined)
    }
  }

  const updateDraftField = (field: 'country' | 'city', nextValue: string) => {
    setDraftLocation((prev) => {
      const next = { ...prev, [field]: nextValue }
      const composed = [next.city, next.country].map((part) => part.trim()).filter(Boolean).join(', ')
      return {
        ...next,
        formattedAddress: composed,
      }
    })
  }

  const pickRegion = async (prediction: Prediction, kind: 'country' | 'city') => {
    const fallback = kind === 'city' ? prediction.label.split(',')[0] || prediction.label : prediction.label
    try {
      const res = await apiClient.get<{ details: ProfileLocationValue }>('/api/location-search', {
        placeId: prediction.placeId,
      })
      const details = res.details
      if (!details) {
        updateDraftField(kind, fallback)
        return
      }
      setDraftLocation((prev) => {
        const country = kind === 'country' ? details.country || prediction.label : details.country || prev.country
        const city =
          kind === 'city'
            ? details.city || fallback
            : prev.city
        const next = {
          ...prev,
          country,
          city,
          state: details.state || prev.state,
        }
        const composed = [next.city, next.country].map((part) => part.trim()).filter(Boolean).join(', ')
        return {
          ...next,
          formattedAddress: composed,
        }
      })
    } catch {
      updateDraftField(kind, fallback)
    }
  }

  const applyChanges = () => {
    const composed = composeManualLocation(
      hasValidCoordinates(draftLocation)
        ? draftLocation
        : {
            ...draftLocation,
            latitude: null,
            longitude: null,
          }
    )
    onChange(
      composed.formattedAddress.trim() || composed.city.trim() || composed.state.trim() || composed.country.trim()
        ? composed
        : emptyProfileLocation()
    )
    setOpen(false)
  }

  return (
    <div>
      <label className={settingsLabelClass}>{label}</label>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-tertiary" />
        <button
          type="button"
          disabled={disabled}
          onClick={openPicker}
          className={`${settingsInputClass} flex items-center bg-surface pl-10 pr-10 text-left hover:bg-surface`}
        >
          <span className={`min-w-0 flex-1 truncate ${shown ? 'text-content' : 'text-content-tertiary'}`}>
            {shown || 'Add country, city, or current location'}
          </span>
        </button>
        {shown ? (
          <button
            type="button"
            onClick={() => onChange(emptyProfileLocation())}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-content-tertiary hover:bg-surface-hover hover:text-content"
            aria-label="Clear location"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {open ? (
        <Portal>
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-location-modal-title"
          >
            <button
              type="button"
              className="absolute inset-0 bg-black/50"
              aria-label="Close location dialog"
              onClick={() => setOpen(false)}
            />

            <div className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface sm:max-w-lg sm:rounded-2xl">
              <div className="relative flex shrink-0 items-center justify-between px-4 py-4">
                <div>
                  <h2 id="settings-location-modal-title" className="text-base font-bold text-content">
                    Add location
                  </h2>
                  <p className="text-sm text-content-secondary">
                    Add country, city, or use your current location.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-2 text-content-secondary transition-colors hover:bg-surface-hover"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                <div className="relative z-20 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <RegionSuggestField
                    id="settings-location-country"
                    label="Country"
                    value={draftLocation.country}
                    placeholder="Enter country"
                    disabled={locating}
                    onChange={(next) => updateDraftField('country', next)}
                    onPick={(prediction) => void pickRegion(prediction, 'country')}
                  />
                  <RegionSuggestField
                    id="settings-location-city"
                    label="City"
                    value={draftLocation.city}
                    placeholder="Enter city"
                    searchSuffix={draftLocation.country}
                    types="(cities)"
                    disabled={locating}
                    onChange={(next) => updateDraftField('city', next)}
                    onPick={(prediction) => void pickRegion(prediction, 'city')}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleLocateMe}
                  disabled={locating}
                  className="flex w-full items-center gap-3 rounded-xl border border-border bg-transparent px-4 py-3 text-left transition-colors hover:bg-transparent disabled:opacity-60"
                >
                  {locating ? (
                    <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
                  ) : (
                    <Crosshair className="h-5 w-5 shrink-0 text-primary" />
                  )}
                  <span>
                    <span className="block text-sm font-semibold text-content">Current location</span>
                    <span className="block text-xs text-content-secondary">
                      Use your device location to fill country and city.
                    </span>
                  </span>
                </button>

                <LocationSearch
                  value={draftLocation}
                  onChange={setDraftLocation}
                  label="Location"
                  fieldClassName={`${modalFieldClass} pl-10`}
                />

                <div className="relative aspect-[16/9] overflow-hidden rounded-xl border border-border bg-surface-secondary">
                  {mapsReady && !mapsUnavailable ? (
                    <div
                      ref={mapContainerRef}
                      className="absolute inset-0"
                      role="application"
                      aria-label="Interactive location map. Click to choose a location and drag to pan."
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-content-secondary">
                      {mapsUnavailable ? 'Interactive map unavailable' : 'Loading map…'}
                    </div>
                  )}
                  {locating ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-surface/40">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    </div>
                  ) : null}
                  <div className="absolute right-3 top-3 z-10">
                    <button
                      type="button"
                      onClick={handleLocateMe}
                      disabled={locating}
                      className="rounded-lg border border-border bg-surface p-2 text-content-secondary transition-colors hover:bg-surface-hover disabled:opacity-60"
                      aria-label="Locate me"
                      title="Use current location"
                    >
                      {locating ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Crosshair className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <div className="absolute bottom-2 right-2 z-10 rounded-full bg-surface/90 p-1.5">
                    <Info className="h-3.5 w-3.5 text-content-tertiary" />
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 justify-end gap-2 border-t border-border-subtle bg-surface px-4 py-4">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm font-semibold text-content transition-colors hover:bg-transparent"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={applyChanges}
                  className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </Portal>
      ) : null}
    </div>
  )
}
