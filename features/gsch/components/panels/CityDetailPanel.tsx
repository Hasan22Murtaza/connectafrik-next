'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { ArrowLeft, MapPin, Users } from '@/shared/icons'
import { apiClient, ApiError } from '@/lib/api-client'
import { useAuth } from '@/contexts/AuthContext'
import EmptyState from '@/features/gsch/components/EmptyState'
import StatusBadge from '@/features/gsch/components/StatusBadge'
import { GSCH_CARD, GSCH_CHIP, GSCH_SECTION_TITLE } from '@/features/gsch/constants/styles'
import { resolveCityCoverImage } from '@/features/gsch/utils/cityCoverImage'
import type { GschCity } from '@/shared/types/gsch'

type CityDetail = GschCity & { can_manage?: boolean }

function BackToCities() {
  return (
    <Link
      href="/global-hub/cities"
      className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-sm text-content-secondary transition hover:bg-surface hover:text-content"
    >
      <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
      Back to cities
    </Link>
  )
}

export default function CityDetailPanel({ cityId }: { cityId: string }) {
  const { user, loading: authLoading } = useAuth()
  const [city, setCity] = useState<CityDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [coverFailed, setCoverFailed] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setCoverFailed(false)
    try {
      const data = await apiClient.get<CityDetail>(`/api/gsch/cities/${cityId}`)
      setCity(data)
    } catch (err) {
      setCity(null)
      toast.error(err instanceof ApiError ? err.message : 'Failed to load city')
    } finally {
      setLoading(false)
    }
  }, [cityId])

  useEffect(() => {
    if (authLoading || !user) return
    load()
  }, [authLoading, user?.id, load])

  if (authLoading || loading) {
    return (
      <div className="space-y-4">
        <BackToCities />
        <div className={`${GSCH_CARD} h-64 animate-pulse`} />
        <div className={`${GSCH_CARD} h-48 animate-pulse`} />
      </div>
    )
  }

  if (!user) return <EmptyState title="Sign in required" />
  if (!city) {
    return (
      <div className="space-y-4">
        <BackToCities />
        <EmptyState title="City not found" />
      </div>
    )
  }

  const location = [city.state_province, city.country, city.continent]
    .filter(Boolean)
    .join(' · ')
  const coverUrl = coverFailed ? null : resolveCityCoverImage(city)
  const hasFacts = Boolean(city.mayor_name || city.official_website || city.organization)
  const hasDevelopment = Boolean(
    city.economic_info ||
      city.investment_opportunities ||
      city.climate_objectives ||
      city.renewable_energy_initiatives
  )
  const sisterCities = city.existing_sister_cities || []
  const interestChips = [
    ...(city.major_industries || []),
    ...(city.collaboration_interests || []),
    ...(city.interests || []).map((item) => item.interest_label),
  ]

  return (
    <div className="space-y-4">
      <BackToCities />

      <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt=""
            className="h-40 w-full object-cover sm:h-56 lg:h-64"
            onError={() => setCoverFailed(true)}
          />
        ) : (
          <div className="flex h-36 items-center justify-center bg-primary/10 sm:h-48">
            <MapPin className="h-10 w-10 text-primary" aria-hidden />
          </div>
        )}

        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-words text-xl font-semibold tracking-tight text-content sm:text-2xl">
              {city.name}
            </h2>
            <StatusBadge status={city.is_published ? 'published' : 'draft'} />
          </div>
          <div className="space-y-1.5">
            <p className="flex items-center gap-1 text-sm leading-relaxed text-content-secondary">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden />
              {location}
            </p>
            {city.population != null ? (
              <p className="flex items-center gap-1 text-sm text-content-tertiary">
                <Users className="h-4 w-4" aria-hidden />
                {city.population.toLocaleString()} residents
              </p>
            ) : null}
          </div>
          {city.description ? (
            <div className="border-t border-border-subtle pt-4">
              <h3 className={GSCH_SECTION_TITLE}>About</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-content-secondary">
                {city.description}
              </p>
            </div>
          ) : null}
        </div>
      </section>

      <section className={`${GSCH_CARD} space-y-5`}>
        <div className="grid gap-5 md:grid-cols-2 md:gap-8">
          <div>
            <h3 className={GSCH_SECTION_TITLE}>Key facts</h3>
            {hasFacts ? (
              <dl className="mt-4 space-y-3 text-sm">
                {city.mayor_name ? (
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-content-tertiary">
                      Mayor / leader
                    </dt>
                    <dd className="mt-1 text-content">{city.mayor_name}</dd>
                  </div>
                ) : null}
                {city.official_website ? (
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-content-tertiary">
                      Website
                    </dt>
                    <dd className="mt-1">
                      <a
                        href={city.official_website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        {city.official_website}
                      </a>
                    </dd>
                  </div>
                ) : null}
                {city.organization ? (
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-content-tertiary">
                      Organization
                    </dt>
                    <dd className="mt-1 text-content">{city.organization.name}</dd>
                  </div>
                ) : null}
              </dl>
            ) : (
              <p className="mt-3 text-sm text-content-tertiary">No key facts listed yet.</p>
            )}
          </div>

          <div>
            <h3 className={GSCH_SECTION_TITLE}>Industries & interests</h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {interestChips.length > 0 ? (
                interestChips.map((label, index) => (
                  <span key={`${label}-${index}`} className={GSCH_CHIP}>
                    {label}
                  </span>
                ))
              ) : (
                <p className="text-sm text-content-tertiary">No interests listed yet.</p>
              )}
            </div>
          </div>
        </div>

        {hasDevelopment ? (
          <div className="border-t border-border-subtle pt-5">
            <h3 className={GSCH_SECTION_TITLE}>Development & climate</h3>
            <div className="mt-3 space-y-3 text-sm text-content-secondary">
              {city.economic_info ? <p>{city.economic_info}</p> : null}
              {city.investment_opportunities ? (
                <p>
                  <span className="font-medium text-content">Investment: </span>
                  {city.investment_opportunities}
                </p>
              ) : null}
              {city.climate_objectives ? (
                <p>
                  <span className="font-medium text-content">Climate: </span>
                  {city.climate_objectives}
                </p>
              ) : null}
              {city.renewable_energy_initiatives ? (
                <p>
                  <span className="font-medium text-content">Renewables: </span>
                  {city.renewable_energy_initiatives}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        {sisterCities.length > 0 ? (
          <div className="border-t border-border-subtle pt-5">
            <h3 className={GSCH_SECTION_TITLE}>Existing sister cities</h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {sisterCities.map((name) => (
                <span key={name} className={GSCH_CHIP}>
                  {name}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  )
}
