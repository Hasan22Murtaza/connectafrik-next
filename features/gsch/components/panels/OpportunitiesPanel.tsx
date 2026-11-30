'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { apiClient, ApiError } from '@/lib/api-client'
import { useAuth } from '@/contexts/AuthContext'
import EmptyState from '@/features/gsch/components/EmptyState'
import GschFormModal from '@/features/gsch/components/GschFormModal'
import GschFilterDrawer from '@/features/gsch/components/GschFilterDrawer'
import GschFiltersButton, {
  countActiveFilters,
} from '@/features/gsch/components/GschFiltersButton'
import GschHubTabs from '@/features/gsch/components/GschHubTabs'
import GschSearchBar from '@/features/gsch/components/GschSearchBar'
import GschSectionHeader from '@/features/gsch/components/GschSectionHeader'
import GschSkeleton from '@/features/gsch/components/GschSkeleton'
import {
  GschDataTable,
  GschRowActions,
  GschTableBody,
  GschTableCell,
  GschTableHead,
  GschTableHeadCell,
  GschTableRow,
} from '@/features/gsch/components/GschDataTable'
import StatusBadge from '@/features/gsch/components/StatusBadge'
import GschPlaceAutocomplete from '@/features/gsch/components/GschPlaceAutocomplete'
import { useConfirmDialog } from '@/shared/components/ui/ConfirmDialog'
import {
  GSCH_COUNT_BADGE,
  GSCH_FIELD,
  GSCH_LABEL,
  GSCH_SELECT,
  GSCH_TOOLBAR,
} from '@/features/gsch/constants/styles'
import {
  GSCH_CONTINENTS,
  GSCH_OPPORTUNITY_CATEGORIES,
  type GschCity,
  type GschOpportunity,
  type GschOpportunityCategory,
  type GschOrganization,
  type GschPaginated,
} from '@/shared/types/gsch'

const EMPTY_FORM = {
  organization_id: '',
  city_id: '',
  title: '',
  summary: '',
  description: '',
  category: 'grant' as GschOpportunityCategory,
  country: '',
  continent: '',
  location_label: '',
  application_deadline: '',
  external_url: '',
  contact_email: '',
  tags: '',
  is_published: false,
}

function toDateInput(value: string | null | undefined) {
  if (!value) return ''
  return value.slice(0, 10)
}

export default function OpportunitiesPanel() {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const { confirm, dialog } = useConfirmDialog()
  const [items, setItems] = useState<GschOpportunity[]>([])
  const [orgs, setOrgs] = useState<GschOrganization[]>([])
  const [cities, setCities] = useState<GschCity[]>([])
  const [loading, setLoading] = useState(true)
  const [mine, setMine] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [publishingId, setPublishingId] = useState<string | null>(null)
  const [filters, setFilters] = useState({
    q: '',
    category: '',
    country: '',
    continent: '',
  })
  const [applied, setApplied] = useState(filters)
  const [form, setForm] = useState(EMPTY_FORM)

  const activeFilterCount = countActiveFilters(applied)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      params.set('limit', '30')
      if (mine) params.set('mine', '1')
      if (applied.q) params.set('q', applied.q)
      if (applied.category) params.set('category', applied.category)
      if (applied.country) params.set('country', applied.country)
      if (applied.continent) params.set('continent', applied.continent)

      const data = await apiClient.get<GschPaginated<GschOpportunity>>(
        `/api/gsch/opportunities?${params.toString()}`
      )
      setItems(data.data || [])
    } catch (err) {
      setItems([])
      toast.error(err instanceof ApiError ? err.message : 'Failed to load opportunities')
    } finally {
      setLoading(false)
    }
  }, [mine, applied])

  const loadMeta = useCallback(async () => {
    try {
      const [orgRes, cityRes] = await Promise.all([
        apiClient.get<GschOrganization[]>('/api/gsch/organizations?mine=1'),
        apiClient.get<GschPaginated<GschCity>>('/api/gsch/cities?mine=1&limit=50'),
      ])
      setOrgs(orgRes || [])
      setCities(cityRes.data || [])
      setForm((f) => ({
        ...f,
        organization_id: f.organization_id || orgRes?.[0]?.id || '',
      }))
    } catch {
      /* optional */
    }
  }, [])

  useEffect(() => {
    if (authLoading || !user) return
    load()
    loadMeta()
  }, [authLoading, user?.id, load, loadMeta])

  function openCreate() {
    setEditingId(null)
    setForm({
      ...EMPTY_FORM,
      organization_id: orgs[0]?.id || '',
    })
    setShowForm(true)
  }

  function openEdit(opportunity: GschOpportunity) {
    setEditingId(opportunity.id)
    setForm({
      organization_id: opportunity.organization_id || orgs[0]?.id || '',
      city_id: opportunity.city_id || '',
      title: opportunity.title || '',
      summary: opportunity.summary || '',
      description: opportunity.description || '',
      category: opportunity.category,
      country: opportunity.country || '',
      continent: opportunity.continent || '',
      location_label: opportunity.location_label || '',
      application_deadline: toDateInput(opportunity.application_deadline),
      external_url: opportunity.external_url || '',
      contact_email: opportunity.contact_email || '',
      tags: (opportunity.tags || []).join(', '),
      is_published: opportunity.is_published,
    })
    setShowForm(true)
  }

  async function saveOpportunity(e: React.FormEvent) {
    e.preventDefault()
    if (!form.organization_id || !form.title.trim()) {
      toast.error('Organization and title are required')
      return
    }
    setSubmitting(true)
    const payload = {
      ...form,
      city_id: form.city_id || null,
      application_deadline: form.application_deadline || null,
      tags: form.tags,
    }
    try {
      if (editingId) {
        await apiClient.patch(`/api/gsch/opportunities/${editingId}`, payload)
        toast.success('Opportunity updated')
      } else {
        await apiClient.post('/api/gsch/opportunities', payload)
        toast.success('Opportunity created')
        setMine(true)
      }
      setShowForm(false)
      setEditingId(null)
      setForm({
        ...EMPTY_FORM,
        organization_id: orgs[0]?.id || '',
      })
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Save failed')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(opportunity: GschOpportunity) {
    const ok = await confirm({
      title: 'Delete opportunity?',
      message: `Delete “${opportunity.title}”? This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    })
    if (!ok) return
    setDeletingId(opportunity.id)
    try {
      await apiClient.delete(`/api/gsch/opportunities/${opportunity.id}`)
      toast.success('Opportunity deleted')
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Delete failed')
    } finally {
      setDeletingId(null)
    }
  }

  async function togglePublish(opportunity: GschOpportunity) {
    setPublishingId(opportunity.id)
    try {
      const updated = await apiClient.patch<GschOpportunity>(
        `/api/gsch/opportunities/${opportunity.id}`,
        { is_published: !opportunity.is_published }
      )
      toast.success(updated.is_published ? 'Published' : 'Unpublished')
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Update failed')
    } finally {
      setPublishingId(null)
    }
  }

  function applyFilters() {
    setApplied(filters)
    setFiltersOpen(false)
  }

  function resetFilters() {
    const empty = {
      q: '',
      category: '',
      country: '',
      continent: '',
    }
    setFilters(empty)
    setApplied(empty)
    setFiltersOpen(false)
  }

  function submitSearch() {
    setApplied((current) => ({ ...current, q: filters.q.trim() }))
  }

  if (authLoading) {
    return <GschSkeleton variant="table" />
  }
  if (!user) return <EmptyState title="Sign in required" />

  return (
    <div className="space-y-6">
      {dialog}
      <GschSectionHeader
        title={mine ? 'Your posts' : 'Discover opportunities'}
        badge={
          <span className={GSCH_COUNT_BADGE}>
            {loading ? '…' : items.length}
          </span>
        }
        description={
          mine
            ? 'Manage draft and published listings from your organizations.'
            : 'Grants, conferences, trade missions, and programs from verified partners.'
        }
      >
        {orgs.length > 0 ? (
          <button
            type="button"
            className="btn-primary text-sm"
            data-tour="gsch-primary-cta"
            onClick={openCreate}
          >
            Post opportunity
          </button>
        ) : (
          <span data-tour="gsch-primary-cta" />
        )}
      </GschSectionHeader>

      <div className={GSCH_TOOLBAR} data-tour="gsch-filters">
        <GschSearchBar
          className="w-full sm:max-w-md"
          value={filters.q}
          onChange={(q) => setFilters((f) => ({ ...f, q }))}
          onSubmit={submitSearch}
          placeholder="Search opportunities…"
        />
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <div data-tour="gsch-tabs">
            <GschHubTabs
              tabs={[
                { id: 'discover', label: 'Discover' },
                { id: 'mine', label: 'My posts' },
              ]}
              activeId={mine ? 'mine' : 'discover'}
              onChange={(id) => setMine(id === 'mine')}
              aria-label="Opportunity views"
            />
          </div>
          <GschFiltersButton
            activeCount={activeFilterCount}
            onClick={() => setFiltersOpen(true)}
          />
        </div>
      </div>

      <GschFilterDrawer
        open={filtersOpen}
        title="Filter opportunities"
        description="Narrow opportunities by category and location."
        onClose={() => setFiltersOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary text-sm" onClick={resetFilters}>
              Reset
            </button>
            <button type="button" className="btn-primary text-sm" onClick={applyFilters}>
              Apply filters
            </button>
          </>
        }
      >
        <div>
          <label className={GSCH_LABEL} htmlFor="gsch-opp-q">
            Search
          </label>
          <input
            id="gsch-opp-q"
            className={GSCH_FIELD}
            placeholder="Search opportunities…"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
        </div>
        <div>
          <label className={GSCH_LABEL} htmlFor="gsch-opp-category">
            Category
          </label>
          <select
            id="gsch-opp-category"
            className={`${GSCH_SELECT} w-full`}
            value={filters.category}
            onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
          >
            <option value="">All categories</option>
            {GSCH_OPPORTUNITY_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={GSCH_LABEL} htmlFor="gsch-opp-country">
            Country
          </label>
          <input
            id="gsch-opp-country"
            className={GSCH_FIELD}
            placeholder="Country"
            value={filters.country}
            onChange={(e) => setFilters((f) => ({ ...f, country: e.target.value }))}
          />
        </div>
        <div>
          <label className={GSCH_LABEL} htmlFor="gsch-opp-continent">
            Continent
          </label>
          <select
            id="gsch-opp-continent"
            className={`${GSCH_SELECT} w-full`}
            value={filters.continent}
            onChange={(e) => setFilters((f) => ({ ...f, continent: e.target.value }))}
          >
            <option value="">All continents</option>
            {GSCH_CONTINENTS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </GschFilterDrawer>

            <GschFormModal
        open={showForm}
        title={editingId ? 'Edit opportunity' : 'Create opportunity'}
        onClose={() => {
          setShowForm(false)
          setEditingId(null)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary text-sm"
              disabled={submitting}
              onClick={() => {
                setShowForm(false)
                setEditingId(null)
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="gsch-opportunity-form"
              className="btn-primary text-sm"
              disabled={submitting}
            >
              {submitting ? 'Saving…' : editingId ? 'Save changes' : 'Create'}
            </button>
          </>
        }
      >
        <form id="gsch-opportunity-form" onSubmit={saveOpportunity} className="space-y-3">
          <select
            className={`${GSCH_SELECT} w-full`}
            value={form.organization_id}
            onChange={(e) =>
              setForm((f) => ({ ...f, organization_id: e.target.value }))
            }
            required
            disabled={Boolean(editingId)}
          >
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <select
            className={`${GSCH_SELECT} w-full`}
            value={form.city_id}
            onChange={(e) => setForm((f) => ({ ...f, city_id: e.target.value }))}
          >
            <option value="">City (optional)</option>
            {cities
              .filter((c) => c.organization_id === form.organization_id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
          <select
            className={`${GSCH_SELECT} w-full`}
            value={form.category}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                category: e.target.value as GschOpportunityCategory,
              }))
            }
          >
            {GSCH_OPPORTUNITY_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <input
            className={GSCH_FIELD}
            placeholder="Title"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            required
          />
          <input
            className={GSCH_FIELD}
            placeholder="Summary"
            value={form.summary}
            onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
          />
          <textarea
            className={GSCH_FIELD}
            rows={3}
            placeholder="Description"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
          <GschPlaceAutocomplete
            label="Location"
            value={form.location_label}
            onChange={(location_label) => setForm((f) => ({ ...f, location_label }))}
            onPlaceSelect={(place) =>
              setForm((f) => ({
                ...f,
                location_label: place.formattedAddress || place.name || f.location_label,
                country: place.country || f.country,
                continent: place.continent || f.continent,
              }))
            }
            placeholder="Search city or place…"
            types="(cities)"
            disabled={submitting}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              className={`${GSCH_FIELD} disabled:cursor-not-allowed disabled:bg-surface-secondary disabled:opacity-80`}
              placeholder="Filled from location"
              value={form.country}
              disabled
              readOnly
            />
            <select
              className={`${GSCH_SELECT} disabled:cursor-not-allowed disabled:bg-surface-secondary disabled:opacity-80`}
              value={form.continent}
              disabled
            >
              <option value="">Continent</option>
              {GSCH_CONTINENTS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <input
            className={GSCH_FIELD}
            type="date"
            value={form.application_deadline}
            onChange={(e) =>
              setForm((f) => ({ ...f, application_deadline: e.target.value }))
            }
          />
          <input
            className={GSCH_FIELD}
            placeholder="External URL"
            value={form.external_url}
            onChange={(e) => setForm((f) => ({ ...f, external_url: e.target.value }))}
          />
          <input
            className={GSCH_FIELD}
            placeholder="Contact email"
            value={form.contact_email}
            onChange={(e) =>
              setForm((f) => ({ ...f, contact_email: e.target.value }))
            }
          />
          <input
            className={GSCH_FIELD}
            placeholder="Tags (comma-separated)"
            value={form.tags}
            onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
          />
          <label className="flex items-center gap-2 text-sm text-content-secondary">
            <input
              type="checkbox"
              checked={form.is_published}
              onChange={(e) =>
                setForm((f) => ({ ...f, is_published: e.target.checked }))
              }
            />
            Publish immediately
          </label>
        </form>
      </GschFormModal>

      {loading ? (
        <GschSkeleton variant="table" count={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title={mine ? 'No opportunities from your orgs' : 'No published opportunities'}
          description={
            mine
              ? 'Post a grant, conference, trade mission, or sister-city call — drafts stay private until you publish.'
              : 'Try different search terms or filters, or ask a partner organization to publish a listing.'
          }
        />
      ) : (
        <GschDataTable>
          <GschTableHead>
            <GschTableHeadCell>Title</GschTableHeadCell>
            <GschTableHeadCell>Category</GschTableHeadCell>
            <GschTableHeadCell>Location</GschTableHeadCell>
            <GschTableHeadCell>Status</GschTableHeadCell>
            <GschTableHeadCell align="right">Actions</GschTableHeadCell>
          </GschTableHead>
          <GschTableBody>
            {items.map((item) => {
              const location =
                [item.country, item.continent].filter(Boolean).join(' · ') || '—'
              const categoryLabel =
                GSCH_OPPORTUNITY_CATEGORIES.find((c) => c.value === item.category)
                  ?.label || item.category.replace(/_/g, ' ')
              return (
                <GschTableRow
                  key={item.id}
                  onClick={() => router.push(`/global-hub/opportunities/${item.id}`)}
                >
                  <GschTableCell className="min-w-[180px]">
                    <p className="font-semibold text-content">{item.title}</p>
                    <p className="mt-0.5 text-xs text-content-tertiary">
                      {item.organization?.name || '—'}
                    </p>
                  </GschTableCell>
                  <GschTableCell className="capitalize">{categoryLabel}</GschTableCell>
                  <GschTableCell>{location}</GschTableCell>
                  <GschTableCell>
                    {mine ? (
                      <StatusBadge
                        status={item.is_published ? 'published' : 'draft'}
                      />
                    ) : (
                      <StatusBadge status="published" />
                    )}
                  </GschTableCell>
                  <GschTableCell align="right">
                    <GschRowActions
                      onView={() => router.push(`/global-hub/opportunities/${item.id}`)}
                      onPublish={() => togglePublish(item)}
                      publishLabel={item.is_published ? 'Unpublish' : 'Publish'}
                      publishing={publishingId === item.id}
                      onEdit={() => openEdit(item)}
                      onDelete={() => handleDelete(item)}
                      deleting={deletingId === item.id}
                    />
                  </GschTableCell>
                </GschTableRow>
              )
            })}
          </GschTableBody>
        </GschDataTable>
      )}
    </div>
  )
}
