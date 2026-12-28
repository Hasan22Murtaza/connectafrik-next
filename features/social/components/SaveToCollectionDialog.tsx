'use client'

import React, { useCallback, useEffect, useState } from 'react'
import Portal from '@/shared/components/ui/Portal'
import { apiClient, ApiError } from '@/lib/api-client'
import { Bookmark, Check, Folder, Loader2, Plus, X } from '@/shared/icons'
import toast from 'react-hot-toast'

export type SavedCollectionOption = {
  id: string
  name: string
  items_count?: number
}

type SaveToCollectionDialogProps = {
  open: boolean
  saving?: boolean
  mode?: 'save' | 'add'
  onClose: () => void
  onConfirm: (collectionId: string | null) => void | Promise<void>
  onCollectionCreated?: (collection: SavedCollectionOption) => void
}

export default function SaveToCollectionDialog({
  open,
  saving = false,
  mode = 'save',
  onClose,
  onConfirm,
  onCollectionCreated,
}: SaveToCollectionDialogProps) {
  const [collections, setCollections] = useState<SavedCollectionOption[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [creatingBusy, setCreatingBusy] = useState(false)

  const loadCollections = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiClient.get<{ collections: SavedCollectionOption[] }>('/api/saved/collections')
      setCollections(res.collections || [])
    } catch {
      toast.error('Could not load collections')
      setCollections([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setSelectedId(null)
    setCreating(false)
    setNewName('')
    void loadCollections()
  }, [open, loadCollections])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  const handleCreate = async () => {
    const name = newName.trim()
    if (!name) {
      toast.error('Enter a collection name')
      return
    }
    setCreatingBusy(true)
    try {
      const res = await apiClient.post<{ collection: SavedCollectionOption }>('/api/saved/collections', { name })
      setCollections((prev) => [res.collection, ...prev])
      setSelectedId(res.collection.id)
      setCreating(false)
      setNewName('')
      onCollectionCreated?.(res.collection)
      toast.success('Collection created')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not create collection')
    } finally {
      setCreatingBusy(false)
    }
  }

  if (!open) return null

  return (
    <Portal>
      <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
        <button type="button" className="absolute inset-0 cursor-default" aria-label="Close save dialog" onClick={onClose} />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-to-collection-title"
          className="relative z-10 w-full max-w-md rounded-t-2xl border border-border-subtle bg-surface p-5 shadow-lg sm:rounded-2xl"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 id="save-to-collection-title" className="text-lg font-semibold text-content">
                {mode === 'add' ? 'Add collection' : 'Save post'}
              </h2>
              <p className="mt-1 text-sm text-content-secondary">
                {mode === 'add'
                  ? 'Choose a collection for this saved post.'
                  : 'Choose a collection, or save it without one.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-content-secondary transition-colors hover:bg-surface-secondary"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
            {mode === 'save' ? (
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors ${
                  selectedId === null
                    ? 'border-primary bg-primary/10'
                    : 'border-border-subtle hover:bg-surface-secondary'
                }`}
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-secondary">
                  <Bookmark className="h-4 w-4 text-primary" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-content">All saved</span>
                  <span className="block text-xs text-content-secondary">Save without a collection</span>
                </span>
                {selectedId === null ? <Check className="h-4 w-4 text-primary" /> : null}
              </button>
            ) : null}

            {loading ? (
              <div className="flex items-center justify-center py-6 text-content-secondary">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : (
              collections.map((collection) => {
                const active = selectedId === collection.id
                return (
                  <button
                    key={collection.id}
                    type="button"
                    onClick={() => setSelectedId(collection.id)}
                    className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors ${
                      active ? 'border-primary bg-primary/10' : 'border-border-subtle hover:bg-surface-secondary'
                    }`}
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-secondary">
                      <Folder className="h-4 w-4 text-content-secondary" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-content">{collection.name}</span>
                      <span className="block text-xs text-content-secondary">
                        {collection.items_count ?? 0} saved
                      </span>
                    </span>
                    {active ? <Check className="h-4 w-4 text-primary" /> : null}
                  </button>
                )
              })
            )}
          </div>

          {creating ? (
            <div className="mt-3 flex gap-2">
              <input
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="Collection name"
                maxLength={80}
                className="min-w-0 flex-1 rounded-xl border border-border bg-surface-input px-3 py-2 text-sm text-content outline-none focus:border-primary"
                autoFocus
              />
              <button
                type="button"
                className="btn-primary px-3 py-2 text-sm"
                disabled={creatingBusy}
                onClick={() => void handleCreate()}
              >
                {creatingBusy ? 'Creating…' : 'Create'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border px-3 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-surface-secondary"
            >
              <Plus className="h-4 w-4" />
              Create collection
            </button>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn-secondary px-4 py-2 text-sm" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary px-4 py-2 text-sm"
              disabled={saving || (mode === 'add' && !selectedId)}
              onClick={() => void onConfirm(selectedId)}
            >
              {saving ? (mode === 'add' ? 'Adding…' : 'Saving…') : mode === 'add' ? 'Add' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  )
}
