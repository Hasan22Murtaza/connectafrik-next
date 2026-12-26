'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import { apiClient, ApiError } from '@/lib/api-client'
import { useAuth } from '@/contexts/AuthContext'
import EmptyState from '@/features/gsch/components/EmptyState'
import GschSkeleton from '@/features/gsch/components/GschSkeleton'
import SectorDetailPanel from '@/features/gsch/components/panels/SectorDetailPanel'
import { GSCH_FIELD, GSCH_LABEL } from '@/features/gsch/constants/styles'
import type { GschSector, GschSubSector } from '@/shared/types/gsch'

export default function SectorsPanel({
  initialSlug,
}: {
  initialSlug?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const [sectors, setSectors] = useState<GschSector[]>([])
  const [loading, setLoading] = useState(true)
  const didDefault = useRef(false)

  const selectedSlug =
    initialSlug ||
    searchParams?.get('sector') ||
    searchParams?.get('slug') ||
    ''
  const selectedSubSlug = searchParams?.get('sub') || ''

  const loadSectors = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const payload = await apiClient.get<{ data: GschSector[] }>(
        '/api/gsch/sectors?with_sub_sectors=1'
      )
      setSectors(payload?.data || [])
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to load industries')
      setSectors([])
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (!authLoading && user) loadSectors()
  }, [authLoading, user, loadSectors])

  useEffect(() => {
    if (didDefault.current || loading || sectors.length === 0) return
    if (selectedSlug) {
      didDefault.current = true
      return
    }
    if (pathname === '/global-hub/sectors') {
      didDefault.current = true
      router.replace(
        `/global-hub/sectors?sector=${encodeURIComponent(sectors[0].slug)}`
      )
    }
  }, [loading, sectors, selectedSlug, pathname, router])

  const pushSelection = (sectorSlug: string, subSlug = '') => {
    if (!sectorSlug) return

    if (initialSlug) {
      const qs = subSlug ? `?sub=${encodeURIComponent(subSlug)}` : ''
      router.push(`/global-hub/sectors/${encodeURIComponent(sectorSlug)}${qs}`)
      return
    }

    const params = new URLSearchParams()
    params.set('sector', sectorSlug)
    if (subSlug) params.set('sub', subSlug)
    router.push(`/global-hub/sectors?${params.toString()}`)
  }

  if (authLoading || loading) {
    return (
      <div className="space-y-5 sm:space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <GschSkeleton variant="block" className="h-10 w-full" />
          <GschSkeleton variant="block" className="h-10 w-full" />
        </div>
        <GschSkeleton variant="card" count={6} />
      </div>
    )
  }

  if (sectors.length === 0) {
    return (
      <EmptyState
        title="No industries yet"
        description="Industries are managed by platform admins. Once published, they will appear in this dropdown."
      />
    )
  }

  const selected =
    sectors.find((s) => s.slug === selectedSlug) || sectors[0]
  const subSectors: GschSubSector[] = (selected.sub_sectors || []).filter(
    (s) => s.is_active
  )
  const selectedSub =
    subSectors.find((s) => s.slug === selectedSubSlug) || null

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="gsch-sector-select" className={GSCH_LABEL}>
            Industry
          </label>
          <select
            id="gsch-sector-select"
            value={selected.slug}
            onChange={(e) => pushSelection(e.target.value)}
            className={GSCH_FIELD}
            data-tour="gsch-sector-dropdown"
          >
            {sectors.map((sector) => (
              <option key={sector.id} value={sector.slug}>
                {sector.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gsch-sub-sector-select" className={GSCH_LABEL}>
            Sub industry
          </label>
          <select
            id="gsch-sub-sector-select"
            value={selectedSub?.slug || ''}
            onChange={(e) => pushSelection(selected.slug, e.target.value)}
            className={GSCH_FIELD}
            disabled={subSectors.length === 0}
            data-tour="gsch-sub-sector-dropdown"
          >
            <option value="">
              {subSectors.length === 0 ? 'No sub industries' : 'All sub industries'}
            </option>
            {subSectors.map((sub) => (
              <option key={sub.id} value={sub.slug}>
                {sub.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <SectorDetailPanel
        slug={selected.slug}
        subSectorSlug={selectedSub?.slug}
        hideTitle
      />
    </div>
  )
}
