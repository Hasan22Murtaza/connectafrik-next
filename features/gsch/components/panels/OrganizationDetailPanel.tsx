'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { apiClient, ApiError } from '@/lib/api-client'
import { useAuth } from '@/contexts/AuthContext'
import EmptyState from '@/features/gsch/components/EmptyState'
import GschDetailHeader, {
  type GschDetailMenuItem,
} from '@/features/gsch/components/GschDetailHeader'
import GschFormModal from '@/features/gsch/components/GschFormModal'
import GschPlaceAutocomplete, {
  type GschPlaceSelection,
} from '@/features/gsch/components/GschPlaceAutocomplete'
import StatusBadge from '@/features/gsch/components/StatusBadge'
import { useConfirmDialog } from '@/shared/components/ui/ConfirmDialog'
import {
  GSCH_CARD,
  GSCH_CHIP,
  GSCH_FIELD,
  GSCH_SECTION_TITLE,
} from '@/features/gsch/constants/styles'
import {
  GSCH_ORG_TYPES,
  GSCH_VERIFICATION_BADGES,
  type GschMembership,
  type GschOrganization,
  type GschOrgType,
} from '@/shared/types/gsch'

type OrgDetail = GschOrganization & {
  my_membership?: GschMembership | null
}

const EMPTY_FORM: {
  name: string
  org_type: GschOrgType
  country: string
  state_province: string
  city: string
  website: string
  official_email: string
  description: string
  areas_of_interest: string
} = {
  name: '',
  org_type: 'municipality',
  country: '',
  state_province: '',
  city: '',
  website: '',
  official_email: '',
  description: '',
  areas_of_interest: '',
}

function canManage(role?: string | null) {
  return role === 'owner' || role === 'admin'
}

export default function OrganizationDetailPanel({ id }: { id: string }) {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const { confirm, dialog } = useConfirmDialog()
  const [org, setOrg] = useState<OrgDetail | null>(null)
  const [members, setMembers] = useState<GschMembership[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiClient.get<OrgDetail>(`/api/gsch/organizations/${id}`)
      setOrg(data)
    } catch (err) {
      setOrg(null)
      toast.error(err instanceof ApiError ? err.message : 'Failed to load organization')
    } finally {
      setLoading(false)
    }
  }, [id])

  const loadMembers = useCallback(async () => {
    try {
      const data = await apiClient.get<GschMembership[]>(
        `/api/gsch/organizations/${id}/memberships`
      )
      setMembers(Array.isArray(data) ? data : [])
    } catch {
      setMembers([])
    }
  }, [id])

  useEffect(() => {
    if (authLoading || !user) return
    load()
  }, [authLoading, user?.id, load])

  useEffect(() => {
    if (authLoading || !user || !org?.my_role) return
    loadMembers()
  }, [authLoading, user?.id, org?.my_role, loadMembers])

  function openEdit() {
    if (!org) return
    setForm({
      name: org.name || '',
      org_type: org.org_type,
      country: org.country || '',
      state_province: org.state_province || '',
      city: org.city || '',
      website: org.website || '',
      official_email: org.official_email || '',
      description: org.description || '',
      areas_of_interest: (org.areas_of_interest || []).join(', '),
    })
    setShowEdit(true)
  }

  async function saveOrg() {
    if (!form.name.trim() || !form.country.trim()) {
      toast.error('Name and country are required')
      return
    }
    setBusy(true)
    try {
      await apiClient.patch(`/api/gsch/organizations/${id}`, {
        ...form,
        areas_of_interest: form.areas_of_interest
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      })
      toast.success('Organization updated')
      setShowEdit(false)
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update organization')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!org) return
    const ok = await confirm({
      title: 'Delete organization?',
      message: `Delete “${org.name}”? Only owners can delete. This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    })
    if (!ok) return
    setBusy(true)
    try {
      await apiClient.delete(`/api/gsch/organizations/${id}`)
      toast.success('Organization deleted')
      router.push('/global-hub/organization')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Delete failed')
    } finally {
      setBusy(false)
    }
  }

  if (authLoading || loading) {
    return <div className={`${GSCH_CARD} h-48 animate-pulse`} />
  }
  if (!user) return <EmptyState title="Sign in required" />
  if (!org) {
    return (
      <EmptyState
        title="Organization not found"
        action={
          <Link href="/global-hub/organization" className="btn-primary text-sm">
            Back to organizations
          </Link>
        }
      />
    )
  }

  const location = [org.city, org.state_province, org.country].filter(Boolean).join(', ')
  const orgTypeLabel =
    GSCH_ORG_TYPES.find((t) => t.value === org.org_type)?.label ||
    org.org_type.replace(/_/g, ' ')
  const badgeLabel = org.verification_badge
    ? GSCH_VERIFICATION_BADGES.find((b) => b.value === org.verification_badge)?.label
    : null
  const manageable = canManage(org.my_role)
  const isOwner = org.my_role === 'owner'
  const needsVerification = [
    'draft',
    'rejected',
    'additional_info_required',
  ].includes(org.verification_status)

  const menuItems: GschDetailMenuItem[] = [
    manageable
      ? { id: 'edit', label: 'Edit organization', onClick: openEdit }
      : null,
    needsVerification && org.my_role
      ? {
          id: 'verify',
          label: 'Submit verification',
          href: '/global-hub/verification',
        }
      : null,
    org.website
      ? {
          id: 'website',
          label: 'Open website',
          href: org.website,
          external: true,
        }
      : null,
    org.my_role
      ? {
          id: 'cities',
          label: 'Manage cities',
          href: '/global-hub/cities',
        }
      : null,
    isOwner
      ? {
          id: 'delete',
          label: 'Delete organization',
          onClick: () => {
            void handleDelete()
          },
          disabled: busy,
        }
      : null,
  ].filter((item): item is GschDetailMenuItem => Boolean(item))

  return (
    <div className="space-y-6">
      {dialog}

      <GschDetailHeader
        backHref="/global-hub/organization"
        backLabel="Back to organizations"
        title={org.name}
        badges={
          <>
            <StatusBadge status={org.verification_status} />
            {org.subscription_tier ? (
              <StatusBadge status={org.subscription_tier} />
            ) : null}
            {org.my_role ? <StatusBadge status={org.my_role} /> : null}
          </>
        }
        subtitle={<span className="capitalize">{orgTypeLabel}</span>}
        meta={location || undefined}
        menuItems={menuItems}
      >
        {org.description ? (
          <section>
            <h3 className={GSCH_SECTION_TITLE}>About</h3>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-content-secondary">
              {org.description}
            </p>
          </section>
        ) : null}

        <section className={org.description ? 'border-t border-border/60 pt-6' : undefined}>
          <h3 className={GSCH_SECTION_TITLE}>Contact & details</h3>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-content-tertiary">
                Website
              </dt>
              <dd className="mt-1.5 text-content">
                {org.website ? (
                  <a
                    href={org.website}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary transition hover:text-primary/80"
                  >
                    {org.website.replace(/^https?:\/\//, '')}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-content-tertiary">
                Official email
              </dt>
              <dd className="mt-1.5 text-content">
                {org.official_email ? (
                  <a
                    href={`mailto:${org.official_email}`}
                    className="text-primary transition hover:text-primary/80"
                  >
                    {org.official_email}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-content-tertiary">
                Location
              </dt>
              <dd className="mt-1.5 text-content">{location || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-content-tertiary">
                Verification badge
              </dt>
              <dd className="mt-1.5 text-content">{badgeLabel || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-content-tertiary">
                Verified at
              </dt>
              <dd className="mt-1.5 text-content">
                {org.verified_at
                  ? new Date(org.verified_at).toLocaleDateString()
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-content-tertiary">
                Created
              </dt>
              <dd className="mt-1.5 text-content">
                {new Date(org.created_at).toLocaleDateString()}
              </dd>
            </div>
          </dl>

          {org.rejection_reason ? (
            <p className="mt-4 rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-700 dark:text-red-300">
              Rejection reason: {org.rejection_reason}
            </p>
          ) : null}
          {org.additional_info_notes ? (
            <p className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
              Additional info requested: {org.additional_info_notes}
            </p>
          ) : null}
        </section>

        {(org.areas_of_interest || []).length > 0 ? (
          <section className="border-t border-border/60 pt-6">
            <h3 className={GSCH_SECTION_TITLE}>Areas of interest</h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {org.areas_of_interest.map((area) => (
                <span key={area} className={GSCH_CHIP}>
                  {area}
                </span>
              ))}
            </div>
          </section>
        ) : null}
      </GschDetailHeader>

      {org.my_role ? (
        <section className={GSCH_CARD}>
          <h3 className={GSCH_SECTION_TITLE}>Team</h3>
          {members.length === 0 ? (
            <p className="mt-2 text-sm text-content-tertiary">No members listed yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border/70">
              {members.map((member) => {
                const name =
                  member.profile?.full_name ||
                  member.profile?.username ||
                  `Member ${member.user_id.slice(0, 8)}`
                return (
                  <li
                    key={member.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-content">{name}</p>
                      {member.profile?.username ? (
                        <p className="text-xs text-content-tertiary">
                          @{member.profile.username}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge status={member.role} />
                      <StatusBadge status={member.status} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ) : null}

      <GschFormModal
        open={showEdit}
        title="Edit organization"
        onClose={() => setShowEdit(false)}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary text-sm"
              disabled={busy}
              onClick={() => setShowEdit(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary text-sm"
              disabled={busy}
              onClick={saveOrg}
            >
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="gsch-org-detail-name" className="mb-1 block text-sm font-medium text-content">
              Name
            </label>
            <input
              id="gsch-org-detail-name"
              className={GSCH_FIELD}
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </div>
          <div>
            <label htmlFor="gsch-org-detail-type" className="mb-1 block text-sm font-medium text-content">
              Organization type
            </label>
            <select
              id="gsch-org-detail-type"
              className={GSCH_FIELD}
              value={form.org_type}
              onChange={(e) =>
                setForm((f) => ({ ...f, org_type: e.target.value as GschOrgType }))
              }
            >
              {GSCH_ORG_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <GschPlaceAutocomplete
              id="gsch-org-detail-city"
              label="City"
              value={form.city}
              onChange={(city) => setForm((f) => ({ ...f, city }))}
              onPlaceSelect={(place: GschPlaceSelection) =>
                setForm((f) => ({
                  ...f,
                  city: place.name || f.city,
                  country: place.country || f.country,
                  state_province: place.state || f.state_province,
                }))
              }
              placeholder="Search for a city…"
              disabled={busy}
            />
          </div>
          <div>
            <label htmlFor="gsch-org-detail-country" className="mb-1 block text-sm font-medium text-content">
              Country
            </label>
            <input
              id="gsch-org-detail-country"
              className={`${GSCH_FIELD} disabled:cursor-not-allowed disabled:bg-surface-secondary disabled:opacity-80`}
              value={form.country}
              disabled
              readOnly
              placeholder="Filled from city"
              required
            />
          </div>
          <div>
            <label htmlFor="gsch-org-detail-state" className="mb-1 block text-sm font-medium text-content">
              State / province
            </label>
            <input
              id="gsch-org-detail-state"
              className={`${GSCH_FIELD} disabled:cursor-not-allowed disabled:bg-surface-secondary disabled:opacity-80`}
              value={form.state_province}
              disabled
              readOnly
              placeholder="Filled from city"
            />
          </div>
          <div>
            <label htmlFor="gsch-org-detail-website" className="mb-1 block text-sm font-medium text-content">
              Website
            </label>
            <input
              id="gsch-org-detail-website"
              className={GSCH_FIELD}
              value={form.website}
              onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
            />
          </div>
          <div>
            <label htmlFor="gsch-org-detail-email" className="mb-1 block text-sm font-medium text-content">
              Official email
            </label>
            <input
              id="gsch-org-detail-email"
              type="email"
              className={GSCH_FIELD}
              value={form.official_email}
              onChange={(e) => setForm((f) => ({ ...f, official_email: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="gsch-org-detail-desc" className="mb-1 block text-sm font-medium text-content">
              Description
            </label>
            <textarea
              id="gsch-org-detail-desc"
              className={`${GSCH_FIELD} min-h-[88px]`}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="gsch-org-detail-interests" className="mb-1 block text-sm font-medium text-content">
              Areas of interest (comma-separated)
            </label>
            <input
              id="gsch-org-detail-interests"
              className={GSCH_FIELD}
              value={form.areas_of_interest}
              onChange={(e) => setForm((f) => ({ ...f, areas_of_interest: e.target.value }))}
              placeholder="education, tourism, climate"
            />
          </div>
        </div>
      </GschFormModal>
    </div>
  )
}
