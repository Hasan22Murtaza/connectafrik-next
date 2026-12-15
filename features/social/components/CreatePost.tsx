import React, { useState, useRef, useEffect, useCallback } from 'react'
import { MapPin, Send, X, Film, ChevronDown, Save, Loader2, Navigation, ArrowLeft, Search, Ban, Images, Globe, Users, Lock, Smile, UserPlus } from '@/shared/icons'
import { useAuth } from '@/contexts/AuthContext'
import { useProfile } from '@/shared/hooks/useProfile'
import { useFileUpload } from '@/shared/hooks/useFileUpload'
import VideoUploader from '@/shared/components/ui/VideoUploader'
import toast from 'react-hot-toast'
import { CULTURE_SUBCATEGORIES, type CultureSubcategorySlug } from '@/shared/constants/culture'
import { POLITICS_SUBCATEGORIES, type PoliticsSubcategorySlug } from '@/shared/constants/politics'
import { POST_BACKGROUND_PRESETS, getPostBackgroundPreset } from '@/features/social/constants/postBackgrounds'
import { parsePostLocation, serializePostLocation } from '@/features/social/utils/postLocation'
import { sanitizePostFeeling, type PostFeeling } from '@/features/social/utils/postFeeling'
import { feelingSubtitle } from '@/features/social/constants/postFeelings'
import PostFeelingPicker from '@/features/social/components/PostFeelingPicker'
import PostPeopleTagPicker, { type TaggedPerson } from '@/features/social/components/PostPeopleTagPicker'
import ChatRichTextEditor, { type ChatRichTextEditorHandle } from '@/features/chat/richtext/ChatRichTextEditor'
import {
  POST_VISIBILITY_OPTIONS,
  normalizePostVisibility,
  postVisibilityFromProfileDefault,
} from '@/shared/utils/visibilityUtils'
import type { PostVisibility } from '@/shared/types'
import { isBunnyStreamVideoUrl } from '@/shared/lib/mediaUrl'
import { isHlsUrl } from '@/shared/lib/cdnHls'
import { useCdnHlsVideo } from '@/shared/hooks/useCdnHlsVideo'

type MediaType = 'image' | 'video' | 'none'
type Category = 'politics' | 'culture' | 'general'

export interface PostSubmitData {
  /** Only used when editing group_posts (still has title + content). */
  title?: string
  content: string
  category: Category
  media_type: MediaType
  media_urls?: string[]
  tags?: string[]
  location?: string
  /** Text-only feed posts: preset id from `POST_BACKGROUND_PRESETS`, or null to clear */
  background_id?: string | null
  /** Who can see this post: public | friends | only_me */
  visibility?: PostVisibility
  /** Facebook-style feeling: { emoji, label } */
  feeling?: PostFeeling | null
  /** Friend profile ids tagged on the post */
  tagged_user_ids?: string[]
}

export interface EditPostData {
  id: string
  content: string
  category: Category
  /** Legacy group post headline; merged into the single composer when present. */
  title?: string
  media_urls?: string[] | null
  tags?: string[]
  location?: string
  background_id?: string | null
  visibility?: PostVisibility
  feeling?: PostFeeling | null
  tagged_users?: TaggedPerson[]
}

const VISIBILITY_ICONS = {
  public: Globe,
  friends: Users,
  only_me: Lock,
} as const

interface CreatePostProps {
  onSubmit: (postData: PostSubmitData) => void | Promise<void>
  onCancel?: () => void
  defaultCategory?: Category
  culturePageMode?: boolean
  politicsPageMode?: boolean
  /** When true, first line → title, rest → content (group_posts table). */
  groupPostEdit?: boolean
  editData?: EditPostData
}

/** Merge optional headline + body into one composer (feed legacy or group posts). */
const mergeEditContent = (ed?: EditPostData): string => {
  if (!ed) return ''
  const t = ed.title?.trim() ?? ''
  const c = (ed.content ?? '').trim()
  if (t && c) return `${t}\n\n${c}`
  return t || c
}

/** First line → title (max 200), remainder → body for group_posts updates. */
const splitGroupPostBody = (text: string): { title: string; content: string } => {
  const t = text.trim()
  if (!t) return { title: '', content: '' }
  const i = t.indexOf('\n')
  if (i === -1) return { title: '', content: t }
  return {
    title: t.slice(0, i).trim().slice(0, 200),
    content: t.slice(i + 1).trim(),
  }
}

const isExistingVideoUrl = (url: string) => isBunnyStreamVideoUrl(url)
const MAX_FILES = 4
const MAX_IMAGE_SIZE = 10 * 1024 * 1024
const MAX_BACKGROUND_CHARACTERS = 250

const CATEGORIES = [
  { value: 'general' as const, label: 'General', icon: '💬', active: 'bg-surface-secondary border-border-strong text-content' },
  { value: 'politics' as const, label: 'Politics', icon: '🏛️', active: 'bg-red-50 border-red-400 text-red-700' },
  { value: 'culture' as const, label: 'Culture', icon: '🎭', active: 'bg-emerald-50 border-emerald-400 text-emerald-700' },
]

const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 B'
  const k = 1024
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${units[i]}`
}

const getMediaBucket = (file: File): 'post-images' | 'post-videos' | 'post-audio' => {
  if (file.type.startsWith('image/')) return 'post-images'
  if (file.type.startsWith('video/')) return 'post-videos'
  if (file.type.startsWith('audio/')) return 'post-audio'
  return 'post-images'
}

interface SelectedLocation {
  name: string
  address: string
  lat: number
  lng: number
  types: string[]
}

interface PlaceSuggestion {
  placeId: string
  name: string
  address: string
  lat?: number
  lng?: number
  types: string[]
}

const selectedLocationFromEdit = (raw?: string): SelectedLocation | null => {
  const parsed = parsePostLocation(raw)
  if (!parsed) return null
  return {
    name: parsed.display_name,
    address: parsed.map_title ?? '',
    lat: parsed.latitude ?? 0,
    lng: parsed.longitude ?? 0,
    types: [],
  }
}

const getPlaceTypeIcon = (types: string[]): string => {
  if (types.some(t => ['store', 'shopping_mall', 'clothing_store', 'shoe_store', 'jewelry_store', 'hardware_store', 'convenience_store', 'department_store', 'supermarket'].includes(t))) return '🛍️'
  if (types.some(t => ['restaurant', 'food', 'cafe', 'bakery', 'bar', 'meal_delivery', 'meal_takeaway'].includes(t))) return '🍽️'
  if (types.some(t => ['lodging', 'hotel'].includes(t))) return '🏨'
  if (types.some(t => ['hospital', 'doctor', 'pharmacy', 'health', 'dentist', 'physiotherapist'].includes(t))) return '🏥'
  if (types.some(t => ['school', 'university', 'library', 'book_store'].includes(t))) return '🎓'
  if (types.some(t => ['park', 'natural_feature', 'campground'].includes(t))) return '🌳'
  if (types.some(t => ['gym', 'stadium', 'bowling_alley'].includes(t))) return '🏟️'
  if (types.some(t => ['church', 'mosque', 'hindu_temple', 'synagogue', 'place_of_worship'].includes(t))) return '🕌'
  if (types.some(t => ['airport', 'bus_station', 'train_station', 'transit_station', 'subway_station'].includes(t))) return '✈️'
  if (types.some(t => ['gas_station', 'car_dealer', 'car_rental', 'car_repair', 'car_wash'].includes(t))) return '⛽'
  if (types.some(t => ['bank', 'atm', 'finance'].includes(t))) return '🏦'
  if (types.some(t => ['movie_theater', 'amusement_park', 'night_club', 'casino'].includes(t))) return '🎬'
  return '📍'
}

const GOOGLE_MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || ''

function StreamAwareVideoPreview({ src }: { src: string }) {
  const videoRef = React.useRef<HTMLVideoElement>(null)
  useCdnHlsVideo(videoRef, src, { autoPlay: false })
  return (
    <video
      ref={videoRef}
      src={isHlsUrl(src) ? undefined : src}
      controls
      playsInline
      className="w-full max-h-56 object-contain"
    />
  )
}

const CreatePost: React.FC<CreatePostProps> = ({
  onSubmit,
  onCancel,
  defaultCategory,
  culturePageMode,
  politicsPageMode,
  groupPostEdit,
  editData,
}) => {
  const { user } = useAuth()
  const { profile } = useProfile()
  const { uploadMultipleFiles, uploading } = useFileUpload()

  const isEditMode = !!editData
  const firstName = profile?.full_name?.split(' ')[0] || 'there'

  const [content, setContent] = useState(() => mergeEditContent(editData))
  const [category, setCategory] = useState<Category>(
    editData?.category ?? (culturePageMode ? 'culture' : politicsPageMode ? 'politics' : (defaultCategory ?? 'general'))
  )
  const [cultureSubcategory, setCultureSubcategory] = useState<CultureSubcategorySlug | ''>(
    (editData?.category === 'culture' && editData?.tags?.[0] || '') as CultureSubcategorySlug | ''
  )
  const [politicsSubcategory, setPoliticsSubcategory] = useState<PoliticsSubcategorySlug | ''>(
    (editData?.category === 'politics' && editData?.tags?.[0] || '') as PoliticsSubcategorySlug | ''
  )
  const [mediaFiles, setMediaFiles] = useState<File[]>([])
  const [existingMediaUrls, setExistingMediaUrls] = useState<string[]>(editData?.media_urls ?? [])
  const [videoUrl, setVideoUrl] = useState('')
  const [videoKey, setVideoKey] = useState('')
  const [showVideoUploader, setShowVideoUploader] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [showSubcategories, setShowSubcategories] = useState(false)
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation | null>(
    selectedLocationFromEdit(editData?.location)
  )
  const [showLocationModal, setShowLocationModal] = useState(false)
  const [locationQuery, setLocationQuery] = useState('')
  const [searchResults, setSearchResults] = useState<PlaceSuggestion[]>([])
  const [suggestedPlaces, setSuggestedPlaces] = useState<PlaceSuggestion[]>([])
  const [loadingPlaces, setLoadingPlaces] = useState(false)
  const [loadingNearby, setLoadingNearby] = useState(false)
  const [mapsLoaded, setMapsLoaded] = useState(false)
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [selectedBackgroundId, setSelectedBackgroundId] = useState<string | null>(() => {
    const urls = editData?.media_urls
    if (urls && urls.length > 0) return null
    return editData?.background_id ?? null
  })
  const backgroundBeforeCharacterLimitRef = useRef<string | null>(null)
  const [showBackgroundModal, setShowBackgroundModal] = useState(false)
  const [visibility, setVisibility] = useState<PostVisibility>(() =>
    normalizePostVisibility(
      editData?.visibility,
      postVisibilityFromProfileDefault(profile?.post_visibility)
    )
  )
  const [showVisibilityMenu, setShowVisibilityMenu] = useState(false)
  const [selectedFeeling, setSelectedFeeling] = useState<PostFeeling | null>(() =>
    sanitizePostFeeling(editData?.feeling)
  )
  const [taggedPeople, setTaggedPeople] = useState<TaggedPerson[]>(() =>
    Array.isArray(editData?.tagged_users) ? editData!.tagged_users! : []
  )
  const [showFeelingModal, setShowFeelingModal] = useState(false)
  const [showPeopleTagModal, setShowPeopleTagModal] = useState(false)

  const contentRef = useRef<ChatRichTextEditorHandle>(null)
  const locationInputRef = useRef<HTMLInputElement>(null)
  const autocompleteServiceRef = useRef<any>(null)
  const placesServiceRef = useRef<any>(null)
  const placesAttrRef = useRef<HTMLDivElement>(null)
  const locationSearchTimeout = useRef<ReturnType<typeof setTimeout>>(undefined)

  const existingImageUrls = existingMediaUrls.filter((u) => !isExistingVideoUrl(u))
  const existingVideoUrls = existingMediaUrls.filter((u) => isExistingVideoUrl(u))
  const totalMediaCount = mediaFiles.length + existingImageUrls.length
  const hasMedia = totalMediaCount > 0 || !!videoUrl || existingVideoUrls.length > 0
  const hasLocation = !!selectedLocation
  const hasFeeling = !!selectedFeeling
  const effectiveCategory = culturePageMode ? 'culture' : politicsPageMode ? 'politics' : category
  /** Text-only posts need 10+ chars; photo/video, check-in, or feeling can omit caption. */
  const isFormValid =
    (hasMedia || hasLocation || hasFeeling || content.trim().length >= 10) && !isSubmitting && !uploading
  const hasActiveVideo = videoUrl !== '' || existingVideoUrls.length > 0
  const selectedBgPreset = selectedBackgroundId ? getPostBackgroundPreset(selectedBackgroundId) : null
  const selectedVisibility =
    POST_VISIBILITY_OPTIONS.find((o) => o.value === visibility) ?? POST_VISIBILITY_OPTIONS[0]
  const VisibilityIcon = VISIBILITY_ICONS[visibility] ?? Globe
  /** Full-screen Facebook-style shell when parent passes onCancel (feed, edit, culture, politics). */
  const useModalShell = typeof onCancel === 'function'

  const visibilityPicker = !groupPostEdit ? (
    <div className="relative mt-1.5">
      <button
        type="button"
        onClick={() => setShowVisibilityMenu((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-content-secondary transition-colors hover:bg-surface-hover"
        aria-haspopup="listbox"
        aria-expanded={showVisibilityMenu}
      >
        <VisibilityIcon className="h-3.5 w-3.5" />
        {selectedVisibility.label}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showVisibilityMenu ? 'rotate-180' : ''}`} />
      </button>
      {showVisibilityMenu && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="Close visibility menu"
            onClick={() => setShowVisibilityMenu(false)}
          />
          <div
            role="listbox"
            className="absolute right-0 top-full z-50 mt-1 min-w-[8rem] overflow-hidden rounded-xl border border-border bg-surface shadow-lg"
          >
            {POST_VISIBILITY_OPTIONS.map((option) => {
              const Icon = VISIBILITY_ICONS[option.value]
              const active = visibility === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    setVisibility(option.value)
                    setShowVisibilityMenu(false)
                  }}
                  className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover ${active ? 'bg-surface-secondary/80' : ''
                    }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-orange-600' : 'text-content-tertiary'}`} />
                  <span className={`text-sm font-medium ${active ? 'text-orange-700' : 'text-content'}`}>
                    {option.label}
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  ) : null

  useEffect(() => {
    if (hasMedia) setSelectedBackgroundId(null)
  }, [hasMedia])

  const handleContentChange = (nextContent: string) => {
    setContent(nextContent)

    if (nextContent.length > MAX_BACKGROUND_CHARACTERS) {
      if (selectedBackgroundId) {
        backgroundBeforeCharacterLimitRef.current = selectedBackgroundId
        setSelectedBackgroundId(null)
      }
      return
    }

    if (!selectedBackgroundId && backgroundBeforeCharacterLimitRef.current && !hasMedia) {
      setSelectedBackgroundId(backgroundBeforeCharacterLimitRef.current)
      backgroundBeforeCharacterLimitRef.current = null
    }
  }

  const handleBackgroundSelection = (backgroundId: string | null) => {
    if (backgroundId === null) {
      backgroundBeforeCharacterLimitRef.current = null
      setSelectedBackgroundId(null)
      setShowBackgroundModal(false)
      return
    }

    if (content.length > MAX_BACKGROUND_CHARACTERS) {
      toast.error(`Backgrounds are limited to ${MAX_BACKGROUND_CHARACTERS} characters`)
      return
    }

    backgroundBeforeCharacterLimitRef.current = null
    setSelectedBackgroundId(backgroundId)
    setShowBackgroundModal(false)
  }

  useEffect(() => {
    if (isEditMode) return
    if (!profile?.post_visibility) return
    setVisibility(postVisibilityFromProfileDefault(profile.post_visibility))
  }, [isEditMode, profile?.post_visibility])

  useEffect(() => {
    if (!showVisibilityMenu) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowVisibilityMenu(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showVisibilityMenu])

  useEffect(() => {
    if (!useModalShell) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [useModalShell])

  useEffect(() => {
    if (!useModalShell || !onCancel) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (showLocationModal || showBackgroundModal) return
      if (!isSubmitting && !uploading) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [useModalShell, onCancel, showLocationModal, showBackgroundModal, isSubmitting, uploading])

  useEffect(() => { contentRef.current?.focus() }, [])

  // Load Google Maps Places script when location modal opens
  useEffect(() => {
    if (!showLocationModal) return
    const win = window as any
    if (win.google?.maps?.places) { setMapsLoaded(true); return }
    const existing = document.querySelector('script[src*="maps.googleapis.com/maps/api/js"]')
    if (existing) {
      const check = setInterval(() => { if ((window as any).google?.maps?.places) { setMapsLoaded(true); clearInterval(check) } }, 100)
      return () => clearInterval(check)
    }
    if (!GOOGLE_MAPS_API_KEY) return
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&libraries=places`
    script.async = true
    script.defer = true
    script.onload = () => setMapsLoaded(true)
    document.head.appendChild(script)
  }, [showLocationModal])

  // Initialize PlacesService once maps loaded
  useEffect(() => {
    if (!mapsLoaded || placesServiceRef.current) return
    const win = window as any
    if (placesAttrRef.current) {
      placesServiceRef.current = new win.google.maps.places.PlacesService(placesAttrRef.current)
    }
  }, [mapsLoaded])

  // Get user coordinates when modal opens
  useEffect(() => {
    if (!showLocationModal || userCoords) return
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => { },
      { enableHighAccuracy: false, timeout: 8000 }
    )
  }, [showLocationModal, userCoords])

  // Fetch nearby "Suggested" places
  useEffect(() => {
    if (!showLocationModal || !mapsLoaded || !userCoords || !placesServiceRef.current || suggestedPlaces.length > 0) return
    setLoadingNearby(true)
    const win = window as any
    placesServiceRef.current.nearbySearch(
      {
        location: new win.google.maps.LatLng(userCoords.lat, userCoords.lng),
        rankBy: win.google.maps.places.RankBy.DISTANCE,
        type: 'point_of_interest',
      },
      (results: any[] | null, status: string) => {
        setLoadingNearby(false)
        if (status === 'OK' && results) {
          setSuggestedPlaces(results.slice(0, 15).map((r: any) => ({
            placeId: r.place_id,
            name: r.name,
            address: r.vicinity || '',
            lat: r.geometry?.location?.lat(),
            lng: r.geometry?.location?.lng(),
            types: r.types || [],
          })))
        }
      }
    )
  }, [showLocationModal, mapsLoaded, userCoords, suggestedPlaces.length])

  // Focus location input when modal opens
  useEffect(() => {
    if (showLocationModal) setTimeout(() => locationInputRef.current?.focus(), 200)
  }, [showLocationModal])

  // Search locations with debounce
  useEffect(() => {
    if (!locationQuery.trim()) { setSearchResults([]); setLoadingPlaces(false); return }
    if (!mapsLoaded) return
    setLoadingPlaces(true)
    if (locationSearchTimeout.current) clearTimeout(locationSearchTimeout.current)
    locationSearchTimeout.current = setTimeout(() => {
      const win = window as any
      if (!autocompleteServiceRef.current) {
        autocompleteServiceRef.current = new win.google.maps.places.AutocompleteService()
      }
      const opts: any = { input: locationQuery, types: ['establishment', 'geocode'] }
      if (userCoords) {
        opts.location = new win.google.maps.LatLng(userCoords.lat, userCoords.lng)
        opts.radius = 50000
      }
      autocompleteServiceRef.current.getPlacePredictions(opts,
        (predictions: any[] | null, status: string) => {
          setLoadingPlaces(false)
          if (status === 'OK' && predictions) {
            setSearchResults(predictions.map((p: any) => ({
              placeId: p.place_id,
              name: p.structured_formatting?.main_text || p.description,
              address: p.structured_formatting?.secondary_text || '',
              types: p.types || [],
            })))
          } else {
            setSearchResults([])
          }
        }
      )
    }, 300)
    return () => { if (locationSearchTimeout.current) clearTimeout(locationSearchTimeout.current) }
  }, [locationQuery, mapsLoaded, userCoords])

  // Get place details (lat/lng) for a place_id
  const getPlaceDetails = useCallback((placeId: string): Promise<{ lat: number; lng: number; name: string; address: string; types: string[] }> => {
    return new Promise((resolve, reject) => {
      if (!placesServiceRef.current) { reject('No PlacesService'); return }
      placesServiceRef.current.getDetails(
        { placeId, fields: ['geometry', 'name', 'formatted_address', 'types'] },
        (result: any, status: string) => {
          if (status === 'OK' && result?.geometry?.location) {
            resolve({
              lat: result.geometry.location.lat(),
              lng: result.geometry.location.lng(),
              name: result.name || '',
              address: result.formatted_address || '',
              types: result.types || [],
            })
          } else { reject('Failed to get place details') }
        }
      )
    })
  }, [])

  // Select a place (from search or suggestions)
  const handleSelectPlace = useCallback(async (place: PlaceSuggestion) => {
    try {
      if (place.lat && place.lng) {
        setSelectedLocation({ name: place.name, address: place.address, lat: place.lat, lng: place.lng, types: place.types })
      } else {
        const details = await getPlaceDetails(place.placeId)
        setSelectedLocation({
          name: place.name || details.name,
          address: place.address || details.address,
          lat: details.lat,
          lng: details.lng,
          types: details.types,
        })
      }
    } catch {
      setSelectedLocation({ name: place.name, address: place.address, lat: 0, lng: 0, types: place.types })
    }
    setShowLocationModal(false)
    setLocationQuery('')
    setSearchResults([])
  }, [getPlaceDetails])

  const clearLocation = () => setSelectedLocation(null)

  const useCurrentLocation = () => {
    if (!navigator.geolocation) { toast.error('Geolocation is not supported'); return }
    setLoadingPlaces(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        const win = window as any
        if (win.google?.maps?.Geocoder) {
          const geocoder = new win.google.maps.Geocoder()
          geocoder.geocode({ location: { lat: latitude, lng: longitude } }, (results: any[], status: string) => {
            setLoadingPlaces(false)
            if (status === 'OK' && results?.[0]) {
              const components = results[0].address_components || []
              const locality = components.find((c: any) => c.types.includes('locality'))?.long_name
              const area = components.find((c: any) => c.types.includes('administrative_area_level_1'))?.long_name
              const country = components.find((c: any) => c.types.includes('country'))?.long_name
              const name = [locality, area, country].filter(Boolean).join(', ')
              setSelectedLocation({
                name: name || results[0].formatted_address,
                address: results[0].formatted_address || '',
                lat: latitude,
                lng: longitude,
                types: ['current_location'],
              })
              setShowLocationModal(false)
              setLocationQuery('')
            }
          })
        } else { setLoadingPlaces(false) }
      },
      () => { setLoadingPlaces(false); toast.error('Unable to get your location') },
      { enableHighAccuracy: false, timeout: 10000 }
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = content.trim()
    if (!hasMedia && !hasLocation && !hasFeeling && !trimmed) return
    if (!hasMedia && !hasLocation && !hasFeeling && trimmed.length < 10) {
      return toast.error('Your post must be at least 10 characters long')
    }
    if (effectiveCategory === 'culture' && !cultureSubcategory) return toast.error('Please select a cultural category')
    if (effectiveCategory === 'politics' && !politicsSubcategory) return toast.error('Please select a political topic')

    setIsSubmitting(true)
    let media_urls = [...existingMediaUrls]

    try {
      if (videoUrl) media_urls.push(videoUrl)

      if (mediaFiles.length > 0) {
        setUploadProgress('Uploading media...')
        const results = await uploadMultipleFiles(mediaFiles, { bucket: getMediaBucket(mediaFiles[0]), compress: true })
        const failed = results.filter((r) => r.error)
        if (failed.length > 0) throw new Error(`Failed to upload ${failed.length} file(s)`)
        media_urls = [...media_urls, ...results.filter((r) => r.url).map((r) => r.url!)]
      }

      setUploadProgress(isEditMode ? 'Saving...' : 'Creating post...')

      const media_type: MediaType =
        videoUrl || existingVideoUrls.length > 0 || mediaFiles.some((f) => f.type.startsWith('video/'))
          ? 'video'
          : mediaFiles.length > 0 || existingImageUrls.length > 0
            ? 'image'
            : 'none'

      const tags =
        effectiveCategory === 'culture' && cultureSubcategory ? [cultureSubcategory]
          : effectiveCategory === 'politics' && politicsSubcategory ? [politicsSubcategory]
            : undefined

      const text = trimmed
      const payload: PostSubmitData = {
        category: effectiveCategory,
        media_type,
        media_urls: media_urls.length > 0 ? media_urls : undefined,
        tags,
        location: selectedLocation
          ? serializePostLocation({
            name: selectedLocation.name,
            address: selectedLocation.address,
            lat: selectedLocation.lat,
            lng: selectedLocation.lng,
          })
          : undefined,
        ...(groupPostEdit
          ? (() => {
            const split = splitGroupPostBody(text)
            return { title: split.title, content: split.content }
          })()
          : { content: text, visibility }),
        background_id: media_type === 'none' ? selectedBackgroundId : null,
        feeling: selectedFeeling,
        tagged_user_ids: taggedPeople.map((p) => p.id),
      }

      await onSubmit(payload)

      if (!isEditMode) {
        setContent('')
        setCategory(culturePageMode ? 'culture' : politicsPageMode ? 'politics' : 'general')
        setCultureSubcategory('')
        setPoliticsSubcategory('')
        setMediaFiles([])
        setExistingMediaUrls([])
        setVideoUrl('')
        setVideoKey('')
        setShowVideoUploader(false)
        setUploadProgress('')
        setSelectedLocation(null)
        setShowLocationModal(false)
        setSelectedBackgroundId(null)
        setShowBackgroundModal(false)
        setSelectedFeeling(null)
        setTaggedPeople([])
        setShowFeelingModal(false)
        setShowPeopleTagModal(false)
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to save post')
    } finally {
      setIsSubmitting(false)
      setUploadProgress('')
    }
  }

  const handleMediaUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    const oversizedImage = files.find((f) => !f.type.startsWith('video/') && f.size > MAX_IMAGE_SIZE)
    if (oversizedImage) {
      return toast.error(`File exceeds the 10MB limit (${Math.round(oversizedImage.size / 1024 / 1024)}MB)`)
    }
    setMediaFiles((prev) => [...prev, ...files].slice(0, MAX_FILES - existingImageUrls.length))
  }

  const removeMedia = (i: number) => setMediaFiles((prev) => prev.filter((_, idx) => idx !== i))
  const removeExistingMedia = (url: string) => setExistingMediaUrls((prev) => prev.filter((u) => u !== url))
  const clearVideo = () => { setVideoUrl(''); setVideoKey('') }

  if (!user) {
    return (
      <div className="rounded-xl  border border-border px-6 py-8 text-center">
        <p className="text-content-secondary text-sm">Please sign in to create a post.</p>
      </div>
    )
  }

  return (
    <>
      {useModalShell && (
        <button
          type="button"
          className="fixed inset-0 z-[10050] bg-black/60 backdrop-blur-[1px] transition-opacity sm:bg-black/50"
          aria-label="Close dialog"
          onClick={() => {
            if (!isSubmitting && !uploading) onCancel?.()
          }}
        />
      )}

      <div
        className={
          useModalShell
            ? 'fixed bottom-0 left-0 right-0 z-[10051] flex min-h-0 max-h-[92dvh] flex-col overflow-hidden rounded-xl  bg-surface shadow-[0_-8px_40px_rgba(0,0,0,0.18)] sm:bottom-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:max-h-[min(88vh,720px)] sm:w-full sm:max-w-[650px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:shadow-2xl'
            : 'relative overflow-visible rounded-xl border border-border-subtle bg-surface shadow-sm'
        }
        {...(useModalShell ? { 'data-edit-modal': '' } : {})}
        role={useModalShell ? 'dialog' : undefined}
        aria-modal={useModalShell ? true : undefined}
        aria-labelledby={useModalShell ? 'create-post-dialog-title' : undefined}
        onClick={useModalShell ? (e) => e.stopPropagation() : undefined}
      >
        {useModalShell ? (
          <>
            <div className="relative flex shrink-0 px-4 py-3 border-b border-gray-200 ">
              <h2 id="create-post-dialog-title" className=" text-lg font-semibold text-content">
                {isEditMode ? 'Edit post' : 'Create post'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (!isSubmitting && !uploading) onCancel?.()
                }}
                disabled={isSubmitting || uploading}
                className="absolute right-2 top-1/2 -translate-y-1/2  p-2 text-content transition-colors  hover:text-gray-500 disabled:opacity-50"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex shrink-0 items-start gap-3 border-b border-border-subtle px-4 py-3">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-gray-100" />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br bg-primary-600 ring-2 ring-gray-100">
                  <span className="text-sm font-semibold text-white">{profile?.full_name?.charAt(0).toUpperCase() || 'U'}</span>
                </div>
              )}
              <div className="flex flex-1 items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-baseline text-[15px] font-semibold leading-tight text-content">
                    <span className="shrink-0">{profile?.full_name || 'User'}</span>
                    {selectedLocation && (
                      <>
                        <span className="shrink-0 font-normal text-content-secondary">&nbsp;·&nbsp;</span>
                        <span
                          className="min-w-0 truncate font-medium text-[var(--african-orange)]"
                          title={selectedLocation.name}
                        >
                          {selectedLocation.name}
                        </span>
                      </>
                    )}
                  </p>
                  <p className="shrink-0 text-xs text-secondary">@{profile?.username}</p>
                </div>
                {visibilityPicker}

              </div>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-3 px-3 pt-3 pb-2 sm:px-4 sm:pt-4">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="w-10 h-10 rounded-full object-cover ring-2 ring-gray-100 shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-gradient-to-br bg-primary-600 flex items-center justify-center shrink-0 ring-2 ring-gray-100">
                <span className="text-white font-semibold text-sm">{profile?.full_name?.charAt(0).toUpperCase() || 'U'}</span>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-content text-sm sm:text-base leading-tight">
                {profile?.full_name || 'User'}
                {selectedLocation && (
                  <>
                    <span className="font-normal text-content-secondary"> is at </span>
                    <span className="font-semibold text-content">{selectedLocation.name}</span>
                  </>
                )}
              </p>
              {visibilityPicker ?? (
                <p className="text-xs text-content-tertiary leading-tight mt-0.5">{isEditMode ? 'Editing post' : 'Share with the community'}</p>
              )}
            </div>
          </div>
        )}

        <form noValidate onSubmit={handleSubmit} className={useModalShell ? 'flex min-h-0 flex-1 flex-col' : undefined}>
          <div className={useModalShell ? 'flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain' : undefined}>
            {!culturePageMode && !politicsPageMode && (
              <div className="px-3 sm:px-4 py-2">
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map(({ value, label, icon, active }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setCategory(value)
                        if (value !== 'culture') setCultureSubcategory('')
                        if (value !== 'politics') setPoliticsSubcategory('')
                        setShowSubcategories(value === 'culture' || value === 'politics')
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium border transition-all duration-200 ${category === value ? active : 'border-border text-content-secondary hover:bg-surface-hover hover:border-gray-300'
                        }`}
                    >
                      <span className="text-sm">{icon}</span>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(culturePageMode || category === 'culture') && (
              <SubcategoryPicker
                label="Cultural category"
                items={CULTURE_SUBCATEGORIES}
                selected={cultureSubcategory}
                onSelect={(slug) => { setCultureSubcategory(slug as CultureSubcategorySlug); setShowSubcategories(false) }}
                show={showSubcategories}
                onToggle={() => setShowSubcategories(!showSubcategories)}
                activeStyle="border-emerald-400 bg-emerald-50 text-emerald-700"
                badgeStyle="bg-emerald-100 text-emerald-700"
              />
            )}

            {(politicsPageMode || category === 'politics') && (
              <SubcategoryPicker
                label="Political topic"
                items={POLITICS_SUBCATEGORIES}
                selected={politicsSubcategory}
                onSelect={(slug) => { setPoliticsSubcategory(slug as PoliticsSubcategorySlug); setShowSubcategories(false) }}
                show={showSubcategories}
                onToggle={() => setShowSubcategories(!showSubcategories)}
                activeStyle="border-red-400 bg-red-50 text-red-700"
                badgeStyle="bg-red-100 text-red-700"
              />
            )}

            <div className="px-3 sm:px-4">
              <div
                className={`rounded-xl transition-all ${selectedBgPreset ? 'px-3 py-3 sm:px-4 sm:py-4 ring-1 ring-black/10' : ''}`}
                style={selectedBgPreset ? { background: selectedBgPreset.css } : undefined}
              >
                <ChatRichTextEditor
                  ref={contentRef}
                  value={content}
                  onChange={handleContentChange}
                  placeholder={`What's on your mind, ${firstName}?`}
                  className="w-full"
                  containerClassName="relative min-w-0 flex-1"
                  editorClassName={`!max-h-none w-full text-sm sm:text-base leading-relaxed ${selectedBgPreset
                      ? selectedBgPreset.textClass
                      : 'text-content'
                    }`}
                  placeholderClassName={selectedBgPreset?.placeholderClass ?? ''}
                  maxLength={2000}
                  minRows={hasMedia ? 1 : 3}
                  showToolbar
                />
              </div>

              <div className="mt-2 flex min-h-[2.25rem] items-end justify-between gap-2">
                <div className="flex shrink-0 items-center gap-2">
                  {!hasMedia && (
                    <button
                      type="button"
                      title="Text backgrounds"
                      onClick={() => setShowBackgroundModal(true)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-gradient-to-br from-pink-500 via-amber-300 to-cyan-400 shadow-sm transition-transform active:scale-95"
                    >
                      <span className="font-serif text-sm font-bold leading-none text-white drop-shadow-sm">Aa</span>
                    </button>
                  )}
                </div>
                <div
                  className={`mb-0.5 flex-1 text-right text-[10px] tabular-nums ${content.length > 1900
                      ? 'text-red-400'
                      : !selectedBgPreset
                        ? 'text-content-tertiary'
                        : selectedBgPreset.textClass.includes('text-content')
                          ? 'text-content-secondary'
                          : 'text-white/70'
                    }`}
                >
                  {content.length}/2000
                </div>
              </div>

              {showBackgroundModal && (
                <div
                  className="fixed inset-0 z-[10200] flex flex-col bg-surface"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="choose-bg-title"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowBackgroundModal(false)}
                      className="p-1 -ml-1 rounded-full text-content-secondary hover:bg-surface-hover transition-colors"
                      aria-label="Back"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <h2 id="choose-bg-title" className="font-bold text-base sm:text-lg text-content flex-1 text-center pr-8">
                      Choose background
                    </h2>
                  </div>
                  <div className="flex-1 overflow-y-auto px-4 py-4">
                    <p className="text-xs font-semibold text-content-secondary uppercase tracking-wide mb-3">Decorative</p>
                    <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
                      <button
                        type="button"
                        title="No background"
                        onClick={() => handleBackgroundSelection(null)}
                        className={`flex aspect-square items-center justify-center rounded-xl border-2 bg-surface transition-transform active:scale-95 ${selectedBackgroundId === null ? 'border-[var(--african-orange)] ring-2 ring-orange-200' : 'border-border'
                          }`}
                      >
                        <Ban className="h-6 w-6 text-content-tertiary" />
                      </button>
                      {POST_BACKGROUND_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          title={p.label}
                          onClick={() => handleBackgroundSelection(p.id)}
                          className={`aspect-square rounded-xl border-2 transition-transform active:scale-95 ${selectedBackgroundId === p.id ? 'border-[var(--african-orange)] ring-2 ring-orange-200' : 'border-border-subtle'
                            }`}
                          style={{ background: p.css }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {existingImageUrls.length > 0 && (
              <MediaGrid>
                {existingImageUrls.map((url) => (
                  <MediaTile key={url} aspect={existingImageUrls.length === 1 ? 'video' : 'square'}>
                    <img src={url} alt="" className="w-full h-full object-cover" />
                    <RemoveButton onClick={() => removeExistingMedia(url)} />
                  </MediaTile>
                ))}
              </MediaGrid>
            )}

            {existingVideoUrls.map((url) => (
              <div key={url} className="px-3 sm:px-4 mt-1">
                <div className="relative rounded-lg overflow-hidden">
                  <StreamAwareVideoPreview src={url} />
                  <RemovePill onClick={() => removeExistingMedia(url)} />
                </div>
              </div>
            ))}

            {mediaFiles.length > 0 && (
              <MediaGrid>
                {mediaFiles.map((file, i) => (
                  <MediaTile
                    key={i}
                    aspect={mediaFiles.length === 1 ? 'video' : mediaFiles.length === 3 && i === 0 ? 'row-span' : 'square'}
                  >
                    {file.type.startsWith('image/') ? (
                      <img src={URL.createObjectURL(file)} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gray-900/80">
                        <Film className="w-8 h-8 text-white/70" />
                        <span className="text-[10px] text-white/60 mt-1">{formatFileSize(file.size)}</span>
                      </div>
                    )}
                    <RemoveButton onClick={() => removeMedia(i)} />
                    <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/50 to-transparent px-2 py-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <p className="text-[10px] text-white truncate">{file.name}</p>
                    </div>
                  </MediaTile>
                ))}
              </MediaGrid>
            )}

            {totalMediaCount >= MAX_FILES && (
              <p className="text-[10px] text-content-tertiary text-center mt-1">Maximum {MAX_FILES} files</p>
            )}

            {showVideoUploader && (
              <div className="px-3 sm:px-4 mt-2">
                <div className="rounded-lg border border-border  p-2.5">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-semibold text-content uppercase tracking-wide">Upload Video</h4>
                    <button type="button" onClick={() => setShowVideoUploader(false)} className="p-1 rounded-full hover:bg-surface-hover text-content-tertiary hover:text-content-secondary transition-colors">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <VideoUploader
                    onUploadComplete={(url, key) => { setVideoUrl(url); setVideoKey(key); setShowVideoUploader(false); toast.success('Video uploaded!') }}
                    onUploadError={(err) => toast.error(err)}
                  />
                </div>
              </div>
            )}

            {videoUrl && !showVideoUploader && (
              <div className="px-3 sm:px-4 mt-2">
                <div className="relative rounded-lg overflow-hidden">
                  <StreamAwareVideoPreview src={videoUrl} />
                  <RemovePill onClick={clearVideo} />
                </div>
              </div>
            )}

            {/* Location Map Preview (Facebook-style) */}
            {selectedLocation && (
              <div className="px-3 sm:px-4 mt-2">
                {/* Map Image */}
                {selectedLocation.lat !== 0 && selectedLocation.lng !== 0 && GOOGLE_MAPS_API_KEY && (
                  <div className="relative rounded-lg overflow-hidden border border-border">
                    <img
                      src={`https://maps.googleapis.com/maps/api/staticmap?center=${selectedLocation.lat},${selectedLocation.lng}&zoom=15&size=600x200&scale=2&markers=color:red%7C${selectedLocation.lat},${selectedLocation.lng}&key=${GOOGLE_MAPS_API_KEY}`}
                      alt="Location map"
                      className="w-full h-[140px] sm:h-[180px] object-cover"
                    />
                    <button
                      type="button"
                      onClick={clearLocation}
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-surface/90 shadow-sm flex items-center justify-center text-content-secondary hover:bg-surface hover:text-red-500 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
                {/* Place Info Card */}
                <div className="flex items-center gap-3 mt-2 mb-1">
                  <div className="w-10 h-10 rounded-lg bg-surface-secondary flex items-center justify-center shrink-0 text-lg">
                    {getPlaceTypeIcon(selectedLocation.types)}
                  </div>
                  <div className="min-w-0 flex-1">
                    {selectedLocation.address && (
                      <p className="text-[10px] text-content-tertiary uppercase font-semibold tracking-wider leading-tight truncate">
                        {selectedLocation.types.find(t => ['restaurant', 'cafe', 'store', 'shopping_mall', 'lodging', 'hospital', 'school', 'park', 'gym'].includes(t))?.replace(/_/g, ' ') || 'Location'}
                      </p>
                    )}
                    <p className="text-sm font-semibold text-content truncate">{selectedLocation.name}</p>
                  </div>
                  {/* Remove if no map shown */}
                  {(selectedLocation.lat === 0 || !GOOGLE_MAPS_API_KEY) && (
                    <button type="button" onClick={clearLocation} className="p-1.5 rounded-full text-content-tertiary hover:text-red-500 hover:bg-surface-hover transition-colors shrink-0">
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {(selectedFeeling || taggedPeople.length > 0) && (
              <div className="px-3 sm:px-4 mt-2 flex flex-wrap gap-2">
                {selectedFeeling ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">
                    <span aria-hidden>{selectedFeeling.emoji}</span>
                    {feelingSubtitle(selectedFeeling.label, selectedFeeling.emoji)}
                    <button
                      type="button"
                      onClick={() => setSelectedFeeling(null)}
                      className="ml-0.5 rounded-full p-0.5 text-amber-700/70 hover:bg-amber-100 hover:text-amber-900"
                      aria-label="Remove feeling"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ) : null}
                {taggedPeople.map((person) => (
                  <span
                    key={person.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800"
                  >
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                    {person.full_name || person.username}
                    <button
                      type="button"
                      onClick={() => setTaggedPeople((prev) => prev.filter((p) => p.id !== person.id))}
                      className="ml-0.5 rounded-full p-0.5 text-blue-700/70 hover:bg-blue-100 hover:text-blue-900"
                      aria-label={`Remove ${person.full_name || person.username}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

          </div>

          <div className='flex items-baseline gap-2 justify-between w-full border-t border-border-subtle my-2 px-2.5  pt-1'>
            <div className="flex  items-center justify-end gap-1.5 sm:gap-2">
              <label
                className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-surface-hover ${totalMediaCount >= MAX_FILES ? 'cursor-not-allowed opacity-40' : ''
                  }`}
                title="Photo"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-green-100">
                  <Images className="h-[18px] w-[18px] text-green-600" strokeWidth={2} />
                </span>
                <input type="file" accept="image/*" multiple onChange={handleMediaUpload} className="hidden" disabled={totalMediaCount >= MAX_FILES || uploading || isSubmitting} />
              </label>
              <button
                type="button"
                title="Video"
                disabled={hasActiveVideo || uploading || isSubmitting}
                onClick={() => setShowVideoUploader((v) => !v)}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-hover disabled:opacity-40 ${hasActiveVideo ? 'ring-2 ring-red-200' : ''
                  }`}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-100">
                  <Film className="h-[18px] w-[18px] text-violet-600" strokeWidth={2} />
                </span>
              </button>
              <button
                type="button"
                title="Tag people"
                disabled={uploading || isSubmitting || !!groupPostEdit}
                onClick={() => setShowPeopleTagModal(true)}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-hover disabled:opacity-40 ${taggedPeople.length > 0 ? 'ring-2 ring-blue-200' : ''
                  }`}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100">
                  <UserPlus className="h-[18px] w-[18px] text-blue-600" strokeWidth={2} />
                </span>
              </button>
              <button
                type="button"
                title="Feeling"
                disabled={uploading || isSubmitting || !!groupPostEdit}
                onClick={() => setShowFeelingModal(true)}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-hover disabled:opacity-40 ${selectedFeeling ? 'ring-2 ring-amber-200' : ''
                  }`}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100">
                  <Smile className="h-[18px] w-[18px] text-amber-600" strokeWidth={2} />
                </span>
              </button>
              <button
                type="button"
                title="Check in"
                disabled={uploading || isSubmitting}
                onClick={() => setShowLocationModal(true)}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-hover disabled:opacity-40 ${selectedLocation ? 'ring-2 ring-orange-200' : ''
                  }`}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-red-100">
                  <MapPin className="h-[18px] w-[18px] text-red-500" strokeWidth={2} />
                </span>
              </button>
            </div>
            {useModalShell ? (
              <div className="shrink-0">
                <button
                  type="submit"
                  disabled={!isFormValid}
                  className={`w-full rounded-lg py-2.5 px-4 text-sm font-semibold transition-all duration-200 ${isFormValid
                      ? 'bg-[var(--african-orange)] text-white hover:bg-[var(--african-orange-dark)] shadow-sm'
                      : 'cursor-not-allowed bg-surface-secondary text-content-tertiary'
                    }`}
                >
                  {uploading || isSubmitting ? (
                    <span className="inline-flex items-center justify-center gap-2">
                      <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      {uploading ? 'Uploading…' : isEditMode ? 'Saving…' : 'Posting…'}
                    </span>
                  ) : (
                    isEditMode ? 'Save' : 'Post'
                  )}
                </button>
              </div>
            ) : (

              <div className="flex justify-end px-3 pb-3 pt-2 sm:px-4">
                <button
                  type="submit"
                  disabled={!isFormValid}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-sm font-semibold transition-all duration-200 ${isFormValid
                      ? 'bg-[var(--african-orange)] text-white hover:bg-[var(--african-orange-dark)] shadow-sm hover:shadow'
                      : 'cursor-not-allowed bg-surface-secondary text-content-tertiary'
                    }`}
                >
                  {uploading || isSubmitting ? (
                    <>
                      <div className="h-3.5 w-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      <span>{uploading ? 'Uploading' : isEditMode ? 'Saving' : 'Posting'}</span>
                    </>
                  ) : (
                    <>
                      {isEditMode ? <Save className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                      <span>{isEditMode ? 'Save' : 'Post'}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

        </form>

        {(uploadProgress || isSubmitting) && (
          <div className={`absolute inset-0 z-20 flex flex-col items-center justify-center bg-surface/75 backdrop-blur-sm ${useModalShell ? 'rounded-t-[20px] sm:rounded-xl' : 'rounded-xl'}`}>
            <div className="h-10 w-10 rounded-full border-[3px] border-border border-t-[var(--african-orange)] animate-spin" />
            <span className="text-sm font-medium text-content mt-3">{uploadProgress || (isEditMode ? 'Saving...' : 'Creating post...')}</span>
          </div>
        )}

        {/* Hidden attribution div for PlacesService */}
        <div ref={placesAttrRef} className="hidden" />

        {/* Full-Screen Location Search Modal (Facebook-style) */}
        {showLocationModal && (
          <div className="fixed inset-0 z-[10200] flex flex-col bg-surface" onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
              <button
                type="button"
                onClick={() => { setShowLocationModal(false); setLocationQuery(''); setSearchResults([]) }}
                className="p-1 -ml-1 rounded-full text-content-secondary hover:bg-surface-hover transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="font-bold text-base sm:text-lg text-content">Search for location</h2>
            </div>

            {/* Search Bar */}
            <div className="px-4 py-3 border-b border-border-subtle shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-content-tertiary" />
                <input
                  ref={locationInputRef}
                  type="text"
                  placeholder="Where are you?"
                  value={locationQuery}
                  onChange={(e) => setLocationQuery(e.target.value)}
                  className="w-full pl-9 pr-10 py-2.5 text-sm rounded-full border border-border  focus:outline-none focus:ring-2 focus:ring-orange-200 focus:border-orange-300 focus:bg-surface placeholder-gray-400 transition-all"
                />
                {loadingPlaces && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-content-tertiary animate-spin" />}
                {locationQuery && !loadingPlaces && (
                  <button
                    type="button"
                    onClick={() => { setLocationQuery(''); setSearchResults([]) }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-content-tertiary hover:text-content-secondary"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto">
              {/* Use Current Location */}
              {mapsLoaded && (
                <button
                  type="button"
                  onClick={useCurrentLocation}
                  disabled={loadingPlaces}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-surface-hover transition-colors border-b border-border-subtle"
                >
                  <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
                    <Navigation className="w-5 h-5 text-blue-500" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-content">Use current location</p>
                    <p className="text-xs text-content-tertiary">Detect your location automatically</p>
                  </div>
                </button>
              )}

              {/* Search Results */}
              {locationQuery.trim() && searchResults.length > 0 && (
                <div>
                  <div className="px-4 pt-3 pb-1">
                    <h3 className="text-xs font-semibold text-content-secondary uppercase tracking-wider">Results</h3>
                  </div>
                  {searchResults.map((place) => (
                    <button
                      key={place.placeId}
                      type="button"
                      onClick={() => handleSelectPlace(place)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-surface-hover transition-colors"
                    >
                      <div className="w-10 h-10 rounded-full bg-surface-secondary flex items-center justify-center shrink-0 text-lg">
                        {getPlaceTypeIcon(place.types)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-content truncate">{place.name}</p>
                        {place.address && <p className="text-xs text-content-tertiary truncate">{place.address}</p>}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* No results */}
              {locationQuery.trim() && !loadingPlaces && searchResults.length === 0 && mapsLoaded && (
                <div className="flex flex-col items-center justify-center py-12 text-content-tertiary">
                  <MapPin className="w-8 h-8 mb-2 opacity-40" />
                  <p className="text-sm">No places found</p>
                </div>
              )}

              {/* Suggested Nearby Places */}
              {!locationQuery.trim() && (
                <div>
                  <div className="px-4 pt-3 pb-1">
                    <h3 className="text-xs font-semibold text-content-secondary uppercase tracking-wider">Suggested</h3>
                  </div>
                  {loadingNearby && (
                    <div className="flex items-center gap-3 px-4 py-6">
                      <Loader2 className="w-5 h-5 text-content-tertiary animate-spin" />
                      <p className="text-sm text-content-tertiary">Finding nearby places...</p>
                    </div>
                  )}
                  {!loadingNearby && suggestedPlaces.length === 0 && !mapsLoaded && (
                    <div className="flex items-center gap-3 px-4 py-6">
                      <Loader2 className="w-5 h-5 text-content-tertiary animate-spin" />
                      <p className="text-sm text-content-tertiary">Loading maps...</p>
                    </div>
                  )}
                  {!loadingNearby && suggestedPlaces.length === 0 && mapsLoaded && (
                    <div className="px-4 py-6 text-center">
                      <p className="text-sm text-content-tertiary">Search for a location above</p>
                      <p className="text-xs text-content-tertiary mt-1">Allow location access for nearby suggestions</p>
                    </div>
                  )}
                  {suggestedPlaces.map((place) => (
                    <button
                      key={place.placeId}
                      type="button"
                      onClick={() => handleSelectPlace(place)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-surface-hover transition-colors"
                    >
                      <div className="w-10 h-10 rounded-full bg-surface-secondary flex items-center justify-center shrink-0 text-lg">
                        {getPlaceTypeIcon(place.types)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-content truncate">{place.name}</p>
                        {place.address && <p className="text-xs text-content-tertiary truncate">{place.address}</p>}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Loading Maps */}
              {!mapsLoaded && locationQuery.trim() && (
                <div className="flex items-center justify-center gap-2 py-8">
                  <Loader2 className="w-5 h-5 text-content-tertiary animate-spin" />
                  <span className="text-sm text-content-tertiary">Loading maps...</span>
                </div>
              )}
            </div>
          </div>
        )}

        {showFeelingModal && (
          <PostFeelingPicker
            initial={selectedFeeling}
            onClose={() => setShowFeelingModal(false)}
            onDone={(feeling) => {
              setSelectedFeeling(feeling)
              setShowFeelingModal(false)
            }}
          />
        )}

        {showPeopleTagModal && (
          <PostPeopleTagPicker
            initial={taggedPeople}
            onClose={() => setShowPeopleTagModal(false)}
            onDone={(people) => {
              setTaggedPeople(people)
              setShowPeopleTagModal(false)
            }}
          />
        )}
      </div>
    </>
  )
}

export default CreatePost

function SubcategoryPicker({
  label, items, selected, onSelect, show, onToggle, activeStyle, badgeStyle,
}: {
  label: string
  items: readonly { slug: string; name: string; icon: string }[]
  selected: string
  onSelect: (slug: string) => void
  show: boolean
  onToggle: () => void
  activeStyle: string
  badgeStyle: string
}) {
  const selectedItem = items.find((c) => c.slug === selected)

  return (
    <div className="px-3 sm:px-4 pb-2">
      <button type="button" onClick={onToggle} className="inline-flex items-center gap-1 text-xs font-medium text-content-secondary hover:text-content mb-2 transition-colors">
        <span>{label}</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${show ? 'rotate-180' : ''}`} />
        {selectedItem && <span className={`ml-1 px-1.5 py-0.5 rounded text-xs ${badgeStyle}`}>{selectedItem.name}</span>}
      </button>
      {show && (
        <div className="flex flex-wrap gap-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
          {items.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => onSelect(cat.slug)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-all duration-150 ${selected === cat.slug ? activeStyle : 'border-border text-content-secondary hover:bg-surface-hover'
                }`}
            >
              <span>{cat.icon}</span>
              {cat.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function MediaGrid({ children }: { children: React.ReactNode }) {
  const count = React.Children.count(children)
  return (
    <div className="px-3 sm:px-4 mt-1">
      <div className={`grid gap-1 rounded-lg overflow-hidden ${count === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {children}
      </div>
    </div>
  )
}

function MediaTile({ children, aspect }: { children: React.ReactNode; aspect: 'video' | 'square' | 'row-span' }) {
  const cls =
    aspect === 'video' ? 'aspect-video'
      : aspect === 'row-span' ? 'row-span-2 aspect-square'
        : 'aspect-square'
  return <div className={`relative group bg-surface-secondary ${cls}`}>{children}</div>
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity duration-150 hover:bg-red-600"
    >
      <X className="w-3.5 h-3.5" />
    </button>
  )
}

function RemovePill({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="absolute top-2 right-2 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-sm text-white text-xs font-medium hover:bg-red-600 transition-colors"
    >
      Remove
    </button>
  )
}
