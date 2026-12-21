/// <reference types="google.maps" />

"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Crosshair,
  Info,
  Loader2,
  MapPin,
  X,
} from '@/shared/icons';
import LocationSearch from "@/shared/components/ui/LocationSearch";
import Portal from "@/shared/components/ui/Portal";
import { apiClient } from "@/lib/api-client";
import toast from "react-hot-toast";
import { loadGoogleMaps } from "@/shared/utils/loadGoogleMaps";
import type { ProfileLocationValue } from "@/shared/types/location";
import {
  DEFAULT_MAP_CENTER,
  getLocationDisplayLabel,
  getLocationFilterChipLabel,
  getMarketplaceStaticMapUrlFromCoords,
  hasValidCoordinates,
  MARKETPLACE_RADIUS_OPTIONS,
} from "@/features/marketplace/utils/marketplaceLocation";

const modalFieldClass =
  "w-full px-4  py-3 bg-surface-input border border-transparent rounded-xl text-sm text-content placeholder:text-content-tertiary focus:outline-none focus:bg-surface focus:border-border focus:ring-0 transition-all";

const getZoomForRadius = (radiusKm: number) => {
  if (radiusKm <= 10) return 11;
  if (radiusKm <= 25) return 10;
  if (radiusKm <= 50) return 9;
  if (radiusKm <= 100) return 8;
  if (radiusKm <= 250) return 7;
  return 6;
};

export type MarketplaceLocationPickerProps = {
  location: ProfileLocationValue;
  onLocationChange: (next: ProfileLocationValue) => void;
  radiusKm?: number;
  onRadiusChange?: (km: number) => void;
  /** Preferred when updating location + radius together (avoids stale state overwrites). */
  onFilterApply?: (location: ProfileLocationValue, radiusKm: number) => void;
  showRadius?: boolean;
  triggerVariant?: "chip" | "field";
  disabled?: boolean;
  className?: string;
};

const MarketplaceLocationPicker: React.FC<MarketplaceLocationPickerProps> = ({
  location,
  onLocationChange,
  radiusKm = 500,
  onRadiusChange,
  onFilterApply,
  showRadius = true,
  triggerVariant = "chip",
  disabled = false,
  className = "",
}) => {
  const [open, setOpen] = useState(false);
  const [draftLocation, setDraftLocation] = useState(location);
  const [draftRadius, setDraftRadius] = useState(radiusKm);
  const [previewCoords, setPreviewCoords] = useState(DEFAULT_MAP_CENTER);
  const [locating, setLocating] = useState(false);
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsUnavailable, setMapsUnavailable] = useState(false);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const radiusCircleRef = useRef<google.maps.Circle | null>(null);
  const radiusId = useId();

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    loadGoogleMaps("places")
      .then((maps) => {
        if (cancelled) return;
        if (maps) {
          setMapsReady(true);
        } else {
          setMapsUnavailable(true);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error("Failed to load Google Maps:", error);
        setMapsUnavailable(true);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const chipLabel = getLocationFilterChipLabel(location, radiusKm, showRadius);
  const fieldLabel = getLocationDisplayLabel(location);

  const mapCoords = useMemo(() => {
    if (hasValidCoordinates(draftLocation)) {
      return {
        lat: draftLocation.latitude!,
        lng: draftLocation.longitude!,
      };
    }
    return previewCoords;
  }, [draftLocation, previewCoords]);

  const mapRadiusKm = showRadius ? draftRadius : 50;
  const mapCoordsRef = useRef(mapCoords);
  const mapRadiusKmRef = useRef(mapRadiusKm);
  const mapUrl = getMarketplaceStaticMapUrlFromCoords(
    mapCoords.lat,
    mapCoords.lng,
    {
      radiusKm: mapRadiusKm,
      showRadiusCircle: true,
    }
  );

  const resolveLocationFromCoords = useCallback(
    async (lat: number, lng: number, updateDraft = true) => {
      setPreviewCoords({ lat, lng });
      if (!updateDraft) return;

      setDraftLocation((prev) => ({
        ...prev,
        latitude: lat,
        longitude: lng,
        formattedAddress: prev.formattedAddress || "Selected location",
      }));

      try {
        const res = await apiClient.get<{ details: ProfileLocationValue }>(
          "/api/location-search",
          { lat, lng }
        );
        if (res.details) {
          setDraftLocation(res.details);
          return;
        }
      } catch {
        // fall through to coords-only draft
      }

      setDraftLocation((prev) => ({
        ...prev,
        latitude: lat,
        longitude: lng,
        formattedAddress: prev.formattedAddress || "Current location",
      }));
    },
    []
  );

  useEffect(() => {
    mapCoordsRef.current = mapCoords;
    mapRadiusKmRef.current = mapRadiusKm;
  }, [mapCoords, mapRadiusKm]);

  useEffect(() => {
    if (!open || !mapsReady || !mapContainerRef.current || !window.google?.maps) {
      return;
    }

    const maps = window.google.maps;
    const center = mapCoordsRef.current;
    const radius = mapRadiusKmRef.current;
    const map = new maps.Map(mapContainerRef.current, {
      center,
      zoom: getZoomForRadius(radius),
      minZoom: 2,
      maxZoom: 20,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      panControl: false,
      zoomControl: false,
      gestureHandling: "greedy",
    });
    const marker = new maps.Marker({
      position: center,
      map,
    });
    const radiusCircle = new maps.Circle({
      map,
      center,
      radius: radius * 1000,
      fillColor: "#F1F2F6",
      fillOpacity: 0.45,
      strokeColor: "#F97316",
      strokeOpacity: 0.65,
      strokeWeight: 1,
      clickable: false,
    });

    const updateLocation = (position: google.maps.LatLng | null) => {
      if (!position) return;
      const lat = position.lat();
      const lng = position.lng();
      marker.setPosition(position);
      radiusCircle.setCenter(position);
      void resolveLocationFromCoords(lat, lng);
    };

    const mapClickListener = map.addListener("click", (event: google.maps.MapMouseEvent) => {
      updateLocation(event.latLng ?? null);
    });

    mapRef.current = map;
    markerRef.current = marker;
    radiusCircleRef.current = radiusCircle;

    return () => {
      mapClickListener.remove();
      marker.setMap(null);
      radiusCircle.setMap(null);
      if (mapRef.current === map) mapRef.current = null;
      if (markerRef.current === marker) markerRef.current = null;
      if (radiusCircleRef.current === radiusCircle) radiusCircleRef.current = null;
    };
  }, [open, mapsReady, resolveLocationFromCoords]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    const radiusCircle = radiusCircleRef.current;
    if (!map || !marker || !radiusCircle) return;

    map.setCenter(mapCoords);
    marker.setPosition(mapCoords);
    radiusCircle.setCenter(mapCoords);
  }, [mapCoords]);

  useEffect(() => {
    const radiusCircle = radiusCircleRef.current;
    if (radiusCircle) {
      radiusCircle.setRadius(mapRadiusKm * 1000);
      const map = mapRef.current;
      if (map) map.setZoom(getZoomForRadius(mapRadiusKm));
    }
  }, [mapRadiusKm]);

  const handleLocateMe = useCallback(
    () => {
      if (!navigator.geolocation) {
        toast.error("Location is not supported by this browser");
        return;
      }

      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          void resolveLocationFromCoords(
            position.coords.latitude,
            position.coords.longitude
          ).finally(() => setLocating(false));
        },
        (error) => {
          setLocating(false);
          toast.error(
            error.code === error.PERMISSION_DENIED
              ? "Allow location access to use your current location"
              : "Could not get your current location"
          );
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    },
    [resolveLocationFromCoords]
  );

  const openPicker = () => {
    setDraftLocation(location);
    setDraftRadius(radiusKm);
    setPreviewCoords(
      hasValidCoordinates(location)
        ? { lat: location.latitude!, lng: location.longitude! }
        : DEFAULT_MAP_CENTER
    );
    setOpen(true);
  };

  const applyChanges = () => {
    // Only keep coordinates the user actually selected - never invent a default pin.
    const nextLocation = hasValidCoordinates(draftLocation)
      ? draftLocation
      : {
          ...draftLocation,
          latitude: null,
          longitude: null,
        };

    if (onFilterApply) {
      onFilterApply(nextLocation, draftRadius);
    } else {
      onLocationChange(nextLocation);
      if (showRadius && onRadiusChange) {
        onRadiusChange(draftRadius);
      }
    }
    setOpen(false);
  };

  return (
    <>
      {triggerVariant === "chip" ? (
        <button
          type="button"
          onClick={() => !disabled && openPicker()}
          disabled={disabled}
          className={`inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:text-orange-500 transition-colors disabled:opacity-50 ${className}`}
        >
          <MapPin className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[200px] sm:max-w-none">{chipLabel}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => !disabled && openPicker()}
          disabled={disabled}
          className={`w-full rounded-lg border border-border bg-surface-input px-4 py-3 text-left text-sm text-content transition-colors hover:bg-surface-hover focus:border-orange-500 focus:outline-none focus:ring-0 disabled:opacity-50 ${className}`}
        >
          <div className="flex items-center gap-3">
            <MapPin className="w-4 h-4 text-primary-600 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">
                {fieldLabel || "Search by city, neighborhood or ZIP code"}
              </p>
            </div>
            <ChevronDown className="w-4 h-4 text-content-tertiary shrink-0" />
          </div>
        </button>
      )}

      {open && (
        <Portal>
          <div
            className="fixed inset-0 z-[10200] flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="marketplace-location-modal-title"
          >
            <div
              className="absolute inset-0 bg-black/50"
              onClick={() => setOpen(false)}
            />

            <div className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface sm:max-w-lg sm:rounded-2xl">
              <div className="flex items-center justify-between px-4 py-4 shrink-0 bg-transparent relative">
               <div>
                <h2
                  id="marketplace-location-modal-title"
                  className="text-base font-bold text-content"
                >
                  Change location
                </h2>
                <p className="text-sm text-content-secondary text-center">
                  Search by city, neighborhood or ZIP code.
                </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full text-content-secondary hover:bg-surface-hover transition-colors"
                  aria-label="Close"
                >
                  <X className="w-5 h-5 " />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 px-4 py-4 space-y-4">
                

                <div className="relative">
                  <LocationSearch
                    value={draftLocation}
                    onChange={setDraftLocation}
                    label="Location"
                    fieldClassName={`${modalFieldClass} pl-10`}
                  />
                </div>

                {showRadius && (
                  <div>
                    <label
                      htmlFor={radiusId}
                      className="block text-[11px] text-content-secondary mb-1 px-1"
                    >
                      Radius
                    </label>
                    <div className="relative">
                      <select
                        id={radiusId}
                        value={draftRadius}
                        onChange={(e) => setDraftRadius(Number(e.target.value))}
                        className={`${modalFieldClass} appearance-none pr-10 cursor-pointer`}
                      >
                        {MARKETPLACE_RADIUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-content-tertiary pointer-events-none" />
                    </div>
                  </div>
                )}

                <div className="relative aspect-[16/9] overflow-hidden rounded-xl border border-border bg-[#F1F2F6]">
                  {mapsReady && !mapsUnavailable ? (
                    <div
                      ref={mapContainerRef}
                      className="absolute inset-0"
                      role="application"
                      aria-label="Interactive location map. Click to choose a location and drag to pan."
                    />
                  ) : (
                    <img
                      src={mapUrl}
                      alt="Map preview of selected area"
                      className="h-full w-full object-cover"
                    />
                  )}
                  {locating && (
                    <div className="absolute inset-0 bg-surface/40 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
                    </div>
                  )}
                  <div className="absolute right-3 top-3 z-10 flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={handleLocateMe}
                      disabled={locating}
                      className="rounded-lg border border-border bg-surface p-2 text-content-secondary transition-colors hover:bg-surface-hover disabled:opacity-60"
                      aria-label="Locate me"
                      title="Locate me"
                    >
                      {locating ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Crosshair className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {!showRadius && (
                    <div className="absolute bottom-2 left-2 z-10 rounded-md bg-surface/90 px-2 py-1 text-[11px] font-medium text-content-secondary">
                      50 km range
                    </div>
                  )}
                  {mapsUnavailable && (
                    <div className={`absolute ${showRadius ? "bottom-2" : "bottom-9"} left-2 z-10 rounded-md bg-surface/90 px-2 py-1 text-[11px] text-content-secondary`}>
                      Interactive map unavailable
                    </div>
                  )}
                  <div className="absolute bottom-2 right-2 z-10 p-1.5 bg-surface/90 rounded-full">
                    <Info className="w-3.5 h-3.5 text-content-tertiary" />
                  </div>
                </div>
              </div>

              <div className="shrink-0 border-t border-border bg-[#F1F2F6] px-4 py-4">
                <button
                  type="button"
                  onClick={applyChanges}
                  className="w-full py-3 rounded-xl bg-primary-600 text-white font-semibold text-sm hover:bg-primary-700 transition-colors"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </>
  );
};

export default MarketplaceLocationPicker;
