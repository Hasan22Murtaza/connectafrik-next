'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { apiClient, ApiError } from '@/lib/api-client'
import { useAuth } from '@/contexts/AuthContext'
import BusinessProfileCard from '@/features/gsch/components/BusinessProfileCard'
import CityCard from '@/features/gsch/components/CityCard'
import EmptyState from '@/features/gsch/components/EmptyState'
import GschHubTabs from '@/features/gsch/components/GschHubTabs'
import GschSectionHeader from '@/features/gsch/components/GschSectionHeader'
import GschSkeleton from '@/features/gsch/components/GschSkeleton'
import {
  GSCH_COUNT_BADGE,
  GSCH_LINK_MUTED,
  GSCH_MUTED,
} from '@/features/gsch/constants/styles'
import type {
  GschBusinessProfile,
  GschCity,
  GschPaginated,
  GschSector,
} from '@/shared/types/gsch'

type SectorDetailTab = 'cities' | 'businesses'

export default function SectorDetailPanel({
  slug,
  subSectorSlug,
  hideTitle = false,
}: {
  slug: string
  subSectorSlug?: string
  /** When embedded under a sector dropdown, skip the duplicate heading. */
  hideTitle?: boolean
}) {
  const { user, loading: authLoading } = useAuth()
  const [sector, setSector] = useState<GschSector | null>(null)
  const [cities, setCities] = useState<GschCity[]>([])
  const [businesses, setBusinesses] = useState<GschBusinessProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [tab, setTab] = useState<SectorDetailTab>('cities')

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setNotFound(false)
    try {
      const sectorData = await apiClient.get<GschSector>(
        `/api/gsch/sectors/${encodeURIComponent(slug)}`
      )
      setSector(sectorData)

      const [citiesRes, businessRes] = await Promise.all([
        apiClient.get<GschPaginated<GschCity>>(
          `/api/gsch/cities?sector_id=${sectorData.id}&limit=24`
        ),
        apiClient.get<GschPaginated<GschBusinessProfile>>(
          `/api/gsch/business-profiles?sector_id=${sectorData.id}&limit=24`
        ),
      ])

      setCities(citiesRes?.data || [])
      setBusinesses(businessRes?.data || [])
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true)
        setSector(null)
      } else {
        toast.error(err instanceof ApiError ? err.message : 'Failed to load industry')
      }
    } finally {
      setLoading(false)
    }
  }, [slug, user])

  useEffect(() => {
    if (!authLoading && user) load()
  }, [authLoading, user, load])

  useEffect(() => {
    setTab('cities')
  }, [slug, subSectorSlug])

  if (authLoading || loading) {
    return <GschSkeleton variant="card" count={6} />
  }

  if (notFound || !sector) {
    return (
      <EmptyState
        title="Industry not found"
        description="This industry may have been archived or the link is invalid."
      />
    )
  }

  const activeSub =
    (sector.sub_sectors || []).find((s) => s.slug === subSectorSlug) || null

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="space-y-3">
        {!hideTitle ? (
          <div className="flex items-center gap-2">
            {sector.color ? (
              <span
                className="inline-block h-3 w-3 rounded-full"
                style={{ backgroundColor: sector.color }}
                aria-hidden
              />
            ) : null}
            <h1 className="text-xl font-semibold tracking-tight text-content sm:text-2xl">
              {sector.name}
            </h1>
          </div>
        ) : null}

        {sector.description ? (
          <p className={GSCH_MUTED}>{sector.description}</p>
        ) : null}

        {activeSub ? (
          <p className="text-sm text-content">
            <span className="font-medium">{activeSub.name}</span>
            {activeSub.description ? (
              <span className="text-content-secondary">
                {' '}
                - {activeSub.description}
              </span>
            ) : null}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <span className={GSCH_COUNT_BADGE}>
            {sector.city_count ?? cities.length} cities
          </span>
          <span className={GSCH_COUNT_BADGE}>
            {businesses.length} businesses
          </span>
          {(sector.sub_sectors || []).length > 0 ? (
            <span className={GSCH_COUNT_BADGE}>
              {(sector.sub_sectors || []).length} sub-industries
            </span>
          ) : null}
        </div>
      </div>

      <div data-tour="gsch-tabs">
        <GschHubTabs
          aria-label="Industry content"
          tabs={[
            {
              id: 'cities',
              label: `Cities (${sector.city_count ?? cities.length})`,
            },
            {
              id: 'businesses',
              label: `Businesses (${businesses.length})`,
            },
          ]}
          activeId={tab}
          onChange={(id) => setTab(id as SectorDetailTab)}
        />
      </div>

      {tab === 'cities' ? (
        cities.length > 0 ? (
          <section>
            <GschSectionHeader title="Cities">
              <div className="flex items-center gap-3">
                <Link href="/global-hub/cities" className={GSCH_LINK_MUTED}>
                  Manage
                </Link>
                <Link
                  href={`/global-hub/discover?sector_id=${sector.id}`}
                  className={GSCH_LINK_MUTED}
                >
                  View all
                </Link>
              </div>
            </GschSectionHeader>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {cities.map((city) => (
                <CityCard key={city.id} city={city} />
              ))}
            </div>
          </section>
        ) : (
          <EmptyState
            title="No cities yet"
            description={
              activeSub
                ? `No cities are linked to ${activeSub.name} yet.`
                : 'Cities linked to this industry will appear here.'
            }
            action={
              <Link
                href="/global-hub/cities"
                className="inline-flex items-center rounded-lg bg-content px-3 py-2 text-sm font-medium text-background transition hover:opacity-90"
              >
                Manage cities
              </Link>
            }
          />
        )
      ) : businesses.length > 0 ? (
        <section>
          <GschSectionHeader title="Businesses">
            <Link
              href={`/global-hub/business?sector_id=${sector.id}`}
              className={GSCH_LINK_MUTED}
            >
              View all
            </Link>
          </GschSectionHeader>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {businesses.map((profile) => (
              <BusinessProfileCard key={profile.id} profile={profile} />
            ))}
          </div>
        </section>
      ) : (
        <EmptyState
          title="No businesses yet"
          description={
            activeSub
              ? `No businesses are linked to ${activeSub.name} yet.`
              : 'Businesses linked to this industry will appear here.'
          }
          action={
            <Link
              href={`/global-hub/business?sector_id=${sector.id}`}
              className="inline-flex items-center rounded-lg bg-content px-3 py-2 text-sm font-medium text-background transition hover:opacity-90"
            >
              Browse businesses
            </Link>
          }
        />
      )}
    </div>
  )
}
