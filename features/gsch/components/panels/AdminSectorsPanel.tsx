'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { apiClient, ApiError } from '@/lib/api-client'
import { useAuth } from '@/contexts/AuthContext'
import { slugifySectorLabel } from '@/lib/gsch/sectors'
import EmptyState from '@/features/gsch/components/EmptyState'
import GschFormModal from '@/features/gsch/components/GschFormModal'
import {
  GschDataTable,
  GschRowActions,
  GschTableBody,
  GschTableCell,
  GschTableHead,
  GschTableHeadCell,
  GschTableRow,
} from '@/features/gsch/components/GschDataTable'
import {
  GSCH_FIELD,
  GSCH_LABEL,
  GSCH_MUTED,
  GSCH_TOOLBAR,
} from '@/features/gsch/constants/styles'
import { useConfirmDialog } from '@/shared/components/ui/ConfirmDialog'
import type { GschSector, GschSubSector } from '@/shared/types/gsch'

const emptySectorForm = {
  name: '',
  slug: '',
  description: '',
  display_order: 0,
  is_featured: false,
  is_active: true,
}

const emptySubForm = {
  name: '',
  slug: '',
  description: '',
  display_order: 0,
  is_active: true,
}

function ActiveToggle({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
  label?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label || (checked ? 'Active' : 'Inactive')}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
        checked ? 'bg-primary-600' : 'bg-gray-300'
      } disabled:cursor-not-allowed disabled:opacity-60`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  )
}

export default function AdminSectorsPanel() {
  const { user, loading: authLoading } = useAuth()
  const { confirm, dialog } = useConfirmDialog()
  const [sectors, setSectors] = useState<GschSector[]>([])
  const [loading, setLoading] = useState(true)
  const [forbidden, setForbidden] = useState(false)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  const [sectorModalOpen, setSectorModalOpen] = useState(false)
  const [form, setForm] = useState(emptySectorForm)
  const [editingId, setEditingId] = useState<string | null>(null)

  const [subModalOpen, setSubModalOpen] = useState(false)
  const [activeSector, setActiveSector] = useState<GschSector | null>(null)
  const [subSectors, setSubSectors] = useState<GschSubSector[]>([])
  const [subQ, setSubQ] = useState('')
  const [subForm, setSubForm] = useState(emptySubForm)
  const [editingSubId, setEditingSubId] = useState<string | null>(null)
  const [togglingSubId, setTogglingSubId] = useState<string | null>(null)

  const loadSectors = useCallback(async () => {
    setLoading(true)
    setForbidden(false)
    try {
      const params = new URLSearchParams({
        with_counts: '1',
        include_inactive: '1',
      })
      if (q.trim()) params.set('q', q.trim())
      const payload = await apiClient.get<{ data: GschSector[] }>(
        `/api/gsch/sectors?${params.toString()}`
      )
      setSectors(payload?.data || [])
    } catch (err) {
      setSectors([])
      if (err instanceof ApiError && err.status === 403) setForbidden(true)
      else toast.error(err instanceof ApiError ? err.message : 'Failed to load industries')
    } finally {
      setLoading(false)
    }
  }, [q])

  useEffect(() => {
    if (authLoading || !user) return
    loadSectors()
  }, [authLoading, user?.id, loadSectors])

  function closeSectorModal() {
    setSectorModalOpen(false)
    setEditingId(null)
    setForm(emptySectorForm)
  }

  function openAdd() {
    setForm(emptySectorForm)
    setEditingId(null)
    setSectorModalOpen(true)
  }

  function openEdit(sector: GschSector) {
    setEditingId(sector.id)
    setForm({
      name: sector.name,
      slug: sector.slug,
      description: sector.description || '',
      display_order: sector.display_order ?? 0,
      is_featured: sector.is_featured,
      is_active: sector.is_active,
    })
    setSectorModalOpen(true)
  }

  async function saveSector() {
    if (!form.name.trim()) {
      toast.error('Industry name is required')
      return
    }
    setBusy(true)
    try {
      const payload = {
        name: form.name.trim(),
        slug: (form.slug.trim() || slugifySectorLabel(form.name)).trim(),
        description: form.description.trim() || null,
        display_order: form.display_order,
        is_featured: form.is_featured,
        is_active: form.is_active,
      }
      if (editingId) {
        await apiClient.patch(`/api/gsch/sectors/${editingId}`, payload)
        toast.success('Industry updated')
      } else {
        await apiClient.post('/api/gsch/sectors', payload)
        toast.success('Industry created')
      }
      closeSectorModal()
      await loadSectors()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  async function seedDefaults() {
    setBusy(true)
    try {
      const result = await apiClient.post<{
        sectors: number
        createdSectors: number
        updatedSectors: number
        createdSubs: number
        updatedSubs: number
      }>('/api/gsch/admin/sectors/seed')
      toast.success(
        `Seeded ${result.sectors} industries (${result.createdSectors} new, ${result.updatedSectors} updated)`
      )
      await loadSectors()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Seed failed')
    } finally {
      setBusy(false)
    }
  }

  async function toggleSectorActive(sector: GschSector, next: boolean) {
    setTogglingId(sector.id)
    try {
      await apiClient.patch(`/api/gsch/sectors/${sector.id}`, { is_active: next })
      setSectors((list) =>
        list.map((s) => (s.id === sector.id ? { ...s, is_active: next } : s))
      )
      toast.success(next ? 'Industry activated' : 'Industry deactivated')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update status')
    } finally {
      setTogglingId(null)
    }
  }

  async function deleteSector(sector: GschSector) {
    const ok = await confirm({
      title: 'Delete industry?',
      message: `Permanently delete “${sector.name}”? This cannot be undone if the industry has no assignments.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    })
    if (!ok) return

    setBusy(true)
    try {
      await apiClient.delete(`/api/gsch/sectors/${sector.id}?hard=1`)
      toast.success('Industry deleted')
      await loadSectors()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const soft = await confirm({
          title: 'Archive instead?',
          message:
            'This industry has assignments and cannot be permanently deleted. Deactivate (archive) it instead?',
          confirmLabel: 'Deactivate',
          variant: 'danger',
        })
        if (soft) {
          try {
            await apiClient.delete(`/api/gsch/sectors/${sector.id}`)
            toast.success('Industry deactivated')
            await loadSectors()
          } catch (softErr) {
            toast.error(
              softErr instanceof ApiError ? softErr.message : 'Failed to deactivate'
            )
          }
        }
      } else {
        toast.error(err instanceof ApiError ? err.message : 'Delete failed')
      }
    } finally {
      setBusy(false)
    }
  }

  async function openSubSectors(sector: GschSector) {
    setActiveSector(sector)
    setSubForm(emptySubForm)
    setEditingSubId(null)
    setSubQ('')
    setSubModalOpen(true)
    await loadSubSectors(sector.id)
  }

  function closeSubModal() {
    setSubModalOpen(false)
    setActiveSector(null)
    setSubSectors([])
    setSubForm(emptySubForm)
    setEditingSubId(null)
    setSubQ('')
  }

  async function loadSubSectors(sectorId: string, search = subQ) {
    try {
      const params = new URLSearchParams({ include_inactive: '1' })
      if (search.trim()) params.set('q', search.trim())
      const payload = await apiClient.get<{ data: GschSubSector[] }>(
        `/api/gsch/sectors/${sectorId}/sub-sectors?${params.toString()}`
      )
      setSubSectors(payload?.data || [])
    } catch (err) {
      setSubSectors([])
      toast.error(err instanceof ApiError ? err.message : 'Failed to load sub-industries')
    }
  }

  async function saveSubSector() {
    if (!activeSector) return
    if (!subForm.name.trim()) {
      toast.error('Sub-industry name is required')
      return
    }
    setBusy(true)
    try {
      const payload = {
        name: subForm.name.trim(),
        slug: (subForm.slug.trim() || slugifySectorLabel(subForm.name)).trim(),
        description: subForm.description.trim() || null,
        display_order: subForm.display_order,
        is_active: subForm.is_active,
      }
      if (editingSubId) {
        await apiClient.patch(`/api/gsch/sub-sectors/${editingSubId}`, payload)
        toast.success('Sub-industry updated')
      } else {
        await apiClient.post(
          `/api/gsch/sectors/${activeSector.id}/sub-sectors`,
          payload
        )
        toast.success('Sub-industry created')
      }
      setSubForm(emptySubForm)
      setEditingSubId(null)
      await loadSubSectors(activeSector.id)
      await loadSectors()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  function startEditSub(ss: GschSubSector) {
    setEditingSubId(ss.id)
    setSubForm({
      name: ss.name,
      slug: ss.slug,
      description: ss.description || '',
      display_order: ss.display_order ?? 0,
      is_active: ss.is_active,
    })
  }

  async function toggleSubActive(ss: GschSubSector, next: boolean) {
    if (!activeSector) return
    setTogglingSubId(ss.id)
    try {
      await apiClient.patch(`/api/gsch/sub-sectors/${ss.id}`, { is_active: next })
      setSubSectors((list) =>
        list.map((row) => (row.id === ss.id ? { ...row, is_active: next } : row))
      )
      toast.success(next ? 'Sub-industry activated' : 'Sub-industry deactivated')
      await loadSectors()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update status')
    } finally {
      setTogglingSubId(null)
    }
  }

  async function deleteSub(ss: GschSubSector) {
    if (!activeSector) return
    const ok = await confirm({
      title: 'Delete sub-industry?',
      message: `Permanently delete “${ss.name}”?`,
      confirmLabel: 'Delete',
      variant: 'danger',
    })
    if (!ok) return

    setBusy(true)
    try {
      await apiClient.delete(`/api/gsch/sub-sectors/${ss.id}?hard=1`)
      toast.success('Sub-industry deleted')
      if (editingSubId === ss.id) {
        setEditingSubId(null)
        setSubForm(emptySubForm)
      }
      await loadSubSectors(activeSector.id)
      await loadSectors()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const soft = await confirm({
          title: 'Deactivate instead?',
          message:
            'This sub-industry has assignments and cannot be permanently deleted. Deactivate it instead?',
          confirmLabel: 'Deactivate',
          variant: 'danger',
        })
        if (soft) {
          try {
            await apiClient.delete(`/api/gsch/sub-sectors/${ss.id}`)
            toast.success('Sub-industry deactivated')
            await loadSubSectors(activeSector.id)
            await loadSectors()
          } catch (softErr) {
            toast.error(
              softErr instanceof ApiError ? softErr.message : 'Failed to deactivate'
            )
          }
        }
      } else {
        toast.error(err instanceof ApiError ? err.message : 'Delete failed')
      }
    } finally {
      setBusy(false)
    }
  }

  if (forbidden) {
    return (
      <EmptyState
        title="Admin access required"
        description="Only platform administrators can manage Global Hub industries."
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className={GSCH_TOOLBAR}>
        <input
          className={`${GSCH_FIELD} max-w-sm`}
          placeholder="Search industries…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button
          type="button"
          onClick={openAdd}
          className="rounded-lg bg-primary-600 px-3.5 py-2 text-sm font-medium text-white"
        >
          Add Industry
        </button>
      </div>

      {loading ? (
        <p className={GSCH_MUTED}>Loading industries…</p>
      ) : sectors.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            title="No industries yet"
            description="Seed the 14 core industries or add one manually."
          />
          <button
            type="button"
            disabled={busy}
            onClick={seedDefaults}
            className="rounded-lg bg-primary-600 px-3.5 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {busy ? 'Seeding…' : 'Seed core industries'}
          </button>
        </div>
      ) : (
        <GschDataTable>
          <GschTableHead>
            <GschTableHeadCell>Industry</GschTableHeadCell>
            <GschTableHeadCell>Sub-industries</GschTableHeadCell>
            <GschTableHeadCell>Cities</GschTableHeadCell>
            <GschTableHeadCell>Orgs</GschTableHeadCell>
            <GschTableHeadCell>Opps</GschTableHeadCell>
            <GschTableHeadCell>Status</GschTableHeadCell>
            <GschTableHeadCell>Created</GschTableHeadCell>
            <GschTableHeadCell>Actions</GschTableHeadCell>
          </GschTableHead>
          <GschTableBody>
            {sectors.map((s) => (
              <GschTableRow key={s.id}>
                <GschTableCell>
                  <div>
                    <button
                      type="button"
                      className="text-left font-medium text-content transition hover:text-primary"
                      onClick={() => openSubSectors(s)}
                    >
                      {s.name}
                    </button>
                    <p className={`line-clamp-1 ${GSCH_MUTED}`}>
                      {s.description || s.slug}
                    </p>
                  </div>
                </GschTableCell>
                <GschTableCell>{s.sub_sector_count ?? 0}</GschTableCell>
                <GschTableCell>{s.city_count ?? 0}</GschTableCell>
                <GschTableCell>{s.organization_count ?? 0}</GschTableCell>
                <GschTableCell>{s.opportunity_count ?? 0}</GschTableCell>
                <GschTableCell>
                  <ActiveToggle
                    checked={s.is_active}
                    disabled={togglingId === s.id || busy}
                    onChange={(next) => toggleSectorActive(s, next)}
                    label={`${s.name} status`}
                  />
                </GschTableCell>
                <GschTableCell>
                  {s.created_at
                    ? new Date(s.created_at).toLocaleDateString()
                    : '—'}
                </GschTableCell>
                <GschTableCell>
                  <GschRowActions
                    onEdit={() => openEdit(s)}
                    onDelete={() => deleteSector(s)}
                    deleting={busy}
                  />
                </GschTableCell>
              </GschTableRow>
            ))}
          </GschTableBody>
        </GschDataTable>
      )}

      <GschFormModal
        open={sectorModalOpen}
        title={editingId ? 'Edit Industry' : 'Add Industry'}
        onClose={closeSectorModal}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary text-sm"
              disabled={busy}
              onClick={closeSectorModal}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary text-sm"
              disabled={busy}
              onClick={saveSector}
            >
              {busy ? 'Saving…' : 'Save industry'}
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={GSCH_LABEL}>Industry name</label>
            <input
              className={GSCH_FIELD}
              value={form.name}
              onChange={(e) => {
                const name = e.target.value
                setForm((f) => ({
                  ...f,
                  name,
                  slug: f.slug && editingId ? f.slug : slugifySectorLabel(name),
                }))
              }}
            />
          </div>
          <div>
            <label className={GSCH_LABEL}>Unique slug</label>
            <input
              className={GSCH_FIELD}
              value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
            />
          </div>
          <div>
            <label className={GSCH_LABEL}>Display order</label>
            <input
              type="number"
              className={GSCH_FIELD}
              value={form.display_order}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  display_order: Number(e.target.value) || 0,
                }))
              }
            />
          </div>
          <div className="sm:col-span-2">
            <label className={GSCH_LABEL}>Description</label>
            <textarea
              className={`${GSCH_FIELD} min-h-[80px]`}
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-content">
            <input
              type="checkbox"
              checked={form.is_featured}
              onChange={(e) =>
                setForm((f) => ({ ...f, is_featured: e.target.checked }))
              }
            />
            Featured industry
          </label>
          <div className="flex items-center justify-between gap-3 sm:justify-start sm:gap-3">
            <span className="text-sm text-content">
              {form.is_active ? 'Active' : 'Inactive'}
            </span>
            <ActiveToggle
              checked={form.is_active}
              onChange={(next) => setForm((f) => ({ ...f, is_active: next }))}
              label="Industry active status"
            />
          </div>
        </div>
      </GschFormModal>

      <GschFormModal
        open={subModalOpen && !!activeSector}
        title={activeSector ? `Sub-industries · ${activeSector.name}` : 'Sub-industries'}
        description="Add, edit, or remove nested categories for this industry."
        size="xl"
        onClose={closeSubModal}
        footer={
          <button
            type="button"
            className="btn-secondary text-sm"
            onClick={closeSubModal}
          >
            Close
          </button>
        }
      >
        {activeSector ? (
          <div className="space-y-5">
            <div className="space-y-3 rounded-xl border border-border p-4">
              <h4 className="text-sm font-semibold text-content">
                {editingSubId ? 'Edit sub-industry' : 'Add sub-industry'}
              </h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className={GSCH_LABEL}>Name</label>
                  <input
                    className={GSCH_FIELD}
                    value={subForm.name}
                    onChange={(e) => {
                      const name = e.target.value
                      setSubForm((f) => ({
                        ...f,
                        name,
                        slug:
                          f.slug && editingSubId
                            ? f.slug
                            : slugifySectorLabel(name),
                      }))
                    }}
                  />
                </div>
                <div>
                  <label className={GSCH_LABEL}>Slug</label>
                  <input
                    className={GSCH_FIELD}
                    value={subForm.slug}
                    onChange={(e) =>
                      setSubForm((f) => ({ ...f, slug: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className={GSCH_LABEL}>Display order</label>
                  <input
                    type="number"
                    className={GSCH_FIELD}
                    value={subForm.display_order}
                    onChange={(e) =>
                      setSubForm((f) => ({
                        ...f,
                        display_order: Number(e.target.value) || 0,
                      }))
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={GSCH_LABEL}>Description</label>
                  <input
                    className={GSCH_FIELD}
                    value={subForm.description}
                    onChange={(e) =>
                      setSubForm((f) => ({ ...f, description: e.target.value }))
                    }
                  />
                </div>
                <div className="flex items-center gap-3 sm:col-span-2">
                  <span className="text-sm text-content">
                    {subForm.is_active ? 'Active' : 'Inactive'}
                  </span>
                  <ActiveToggle
                    checked={subForm.is_active}
                    onChange={(next) =>
                      setSubForm((f) => ({ ...f, is_active: next }))
                    }
                    label="Sub-industry active status"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveSubSector}
                  className="rounded-lg bg-primary-600 px-3.5 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  {busy
                    ? 'Saving…'
                    : editingSubId
                      ? 'Update sub-industry'
                      : 'Add sub-industry'}
                </button>
                {editingSubId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSubId(null)
                      setSubForm(emptySubForm)
                    }}
                    className="rounded-lg px-3.5 py-2 text-sm font-medium text-content ring-1 ring-border"
                  >
                    Cancel edit
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${GSCH_FIELD} max-w-sm`}
                placeholder="Search sub-industries…"
                value={subQ}
                onChange={(e) => setSubQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    loadSubSectors(activeSector.id, subQ)
                  }
                }}
              />
              <button
                type="button"
                className="rounded-lg px-3 py-2 text-sm font-medium text-content ring-1 ring-border"
                onClick={() => loadSubSectors(activeSector.id, subQ)}
              >
                Search
              </button>
            </div>

            {subSectors.length === 0 ? (
              <EmptyState
                title="No sub-industries"
                description="Add the first sub-industry for this industry."
              />
            ) : (
              <GschDataTable>
                <GschTableHead>
                  <GschTableHeadCell>Name</GschTableHeadCell>
                  <GschTableHeadCell>Order</GschTableHeadCell>
                  <GschTableHeadCell>Status</GschTableHeadCell>
                  <GschTableHeadCell>Actions</GschTableHeadCell>
                </GschTableHead>
                <GschTableBody>
                  {subSectors.map((ss) => (
                    <GschTableRow key={ss.id}>
                      <GschTableCell>
                        <p className="font-medium text-content">{ss.name}</p>
                        <p className={GSCH_MUTED}>{ss.description || ss.slug}</p>
                      </GschTableCell>
                      <GschTableCell>{ss.display_order}</GschTableCell>
                      <GschTableCell>
                        <div className="flex items-center gap-2">
                          <ActiveToggle
                            checked={ss.is_active}
                            disabled={togglingSubId === ss.id || busy}
                            onChange={(next) => toggleSubActive(ss, next)}
                            label={`${ss.name} status`}
                          />
                          <span className={`text-xs ${GSCH_MUTED}`}>
                            {ss.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                      </GschTableCell>
                      <GschTableCell>
                        <div className="flex flex-col items-start gap-1">
                          <button
                            type="button"
                            className="text-xs font-medium text-primary"
                            onClick={() => startEditSub(ss)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="text-xs font-medium text-red-600"
                            disabled={busy}
                            onClick={() => deleteSub(ss)}
                          >
                            Delete
                          </button>
                        </div>
                      </GschTableCell>
                    </GschTableRow>
                  ))}
                </GschTableBody>
              </GschDataTable>
            )}
          </div>
        ) : null}
      </GschFormModal>

      {dialog}
    </div>
  )
}
