/**
 * Resolve a display cover for Global Partnership city cards.
 * Prefer stored cover_image_url, then a curated landmark photo by city name,
 * then a hybrid static map when coordinates exist.
 */

const GOOGLE_MAPS_API_KEY =
  typeof process !== 'undefined'
    ? process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || ''
    : ''

const px = (id: number) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=960`
const unsplash = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=960&q=80`

/** Famous / recognizable city location photos keyed by normalized city name. */
const CITY_LANDMARK_IMAGES: Record<string, string> = {
  // Screenshot cities
  charlotte: px(13107825),
  'new york': unsplash('photo-1496442226666-8d4d0e62e6e9'),
  'new york city': unsplash('photo-1496442226666-8d4d0e62e6e9'),
  nyc: unsplash('photo-1496442226666-8d4d0e62e6e9'),
  kigali: px(31466702),

  // Seed African cities
  accra: unsplash('photo-1605649487212-47bdab064df7'),
  lagos: px(1822608),
  nairobi: px(2901209),
  'cape town': unsplash('photo-1580060839134-75a5edca2e99'),
  dakar: unsplash('photo-1547471080-7cc2caa01a7e'),
  'addis ababa': unsplash('photo-1523805009345-7448845a9e53'),
  casablanca: px(4388164),
  kampala: unsplash('photo-1523805009345-7448845a9e53'),
  'dar es salaam': unsplash('photo-1547471080-7cc2caa01a7e'),
  abidjan: unsplash('photo-1547471080-7cc2caa01a7e'),
  lusaka: unsplash('photo-1523805009345-7448845a9e53'),
  johannesburg: unsplash('photo-1577948000111-9c970dfe3743'),
  cairo: px(71241),

  // Other common partnership cities
  'los angeles': unsplash('photo-1534190760961-74e8c1c5c3da'),
  chicago: unsplash('photo-1494522855154-9297ac14b55f'),
  toronto: unsplash('photo-1517935706615-2717063c2225'),
  london: unsplash('photo-1513635269975-59663e0ac1ad'),
  paris: unsplash('photo-1502602898657-3e91760cbb34'),
  dubai: unsplash('photo-1512453979798-5ea266f8880c'),
  singapore: unsplash('photo-1525625412136-4ad7805b60f4'),
  tokyo: unsplash('photo-1540959733332-eab4deabeeaf'),
  berlin: unsplash('photo-1560969184-10fe8719e047'),
  sydney: unsplash('photo-1506973035872-a4ec16b8e8d9'),
}

function normalizeCityName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
}

function landmarkForName(name: string | null | undefined): string | null {
  if (!name) return null
  return CITY_LANDMARK_IMAGES[normalizeCityName(name)] || null
}

function staticMapCover(lat: number, lng: number, width = 960, height = 480): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (GOOGLE_MAPS_API_KEY) {
    return (
      `https://maps.googleapis.com/maps/api/staticmap` +
      `?center=${lat},${lng}&zoom=12&size=${width}x${height}&scale=2` +
      `&maptype=hybrid&key=${GOOGLE_MAPS_API_KEY}`
    )
  }
  return (
    `https://staticmap.openstreetmap.de/staticmap.php` +
    `?center=${lat},${lng}&zoom=12&size=${width}x${height}&maptype=mapnik`
  )
}

export type CityCoverSource = {
  cover_image_url?: string | null
  name?: string | null
  latitude?: number | null
  longitude?: number | null
}

/** Returns a photo/map URL for the city card, or null to show the MapPin placeholder. */
export function resolveCityCoverImage(city: CityCoverSource): string | null {
  if (city.cover_image_url?.trim()) return city.cover_image_url.trim()

  const landmark = landmarkForName(city.name)
  if (landmark) return landmark

  if (city.latitude != null && city.longitude != null) {
    return staticMapCover(city.latitude, city.longitude)
  }

  return null
}
