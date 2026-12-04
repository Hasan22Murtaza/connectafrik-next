'use client'

import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { apiClient } from '@/lib/api-client'
import type { ChatListRow } from '@/lib/chat/chatLists'
import { Check, List, X } from '@/shared/icons'

interface ChatListsModalProps {
  isOpen: boolean
  threadId: string
  onClose: () => void
}

export function ChatListsModal({ isOpen, threadId, onClose }: ChatListsModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [lists, setLists] = useState<ChatListRow[]>([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiClient.get<{ data: ChatListRow[] }>(
        `/api/chat/lists?threadId=${encodeURIComponent(threadId)}`
      )
      setLists(res.data || [])
    } catch {
      toast.error('Could not load lists')
    } finally {
      setLoading(false)
    }
  }, [threadId])

  useEffect(() => {
    if (!isOpen) return
    setNewName('')
    setCreating(false)
    void load()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.focus()
    })
    return () => {
      window.cancelAnimationFrame(frame)
      document.body.style.overflow = prev
    }
  }, [isOpen, load])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyId) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, busyId, onClose])

  if (!isOpen) return null

  const toggleMembership = async (list: ChatListRow) => {
    if (busyId) return
    setBusyId(list.id)
    const add = !list.includes_thread
    try {
      await apiClient.post(`/api/chat/lists/${list.id}/members`, {
        thread_id: threadId,
        add,
      })
      setLists((prev) =>
        prev.map((l) =>
          l.id === list.id
            ? {
                ...l,
                includes_thread: add,
                member_count: Math.max(0, (l.member_count || 0) + (add ? 1 : -1)),
              }
            : l
        )
      )
      toast.success(add ? `Added to ${list.name}` : `Removed from ${list.name}`)
    } catch {
      toast.error('Could not update list')
    } finally {
      setBusyId(null)
    }
  }

  const createList = async () => {
    const name = newName.trim()
    if (!name || busyId) return
    setBusyId('create')
    try {
      const res = await apiClient.post<{ data: ChatListRow }>('/api/chat/lists', { name })
      const created = res.data
      await apiClient.post(`/api/chat/lists/${created.id}/members`, {
        thread_id: threadId,
        add: true,
      })
      setLists((prev) => [
        ...prev,
        { ...created, member_count: 1, includes_thread: true },
      ])
      setNewName('')
      setCreating(false)
      toast.success(`Created ${created.name}`)
    } catch (e: unknown) {
      const msg =
        e && typeof e === 'object' && 'message' in e
          ? String((e as { message: string }).message)
          : 'Could not create list'
      toast.error(msg)
    } finally {
      setBusyId(null)
    }
  }

  const deleteList = async (list: ChatListRow) => {
    if (list.is_predefined || busyId) return
    setBusyId(list.id)
    try {
      await apiClient.delete(`/api/chat/lists/${list.id}`)
      setLists((prev) => prev.filter((l) => l.id !== list.id))
      toast.success('List deleted')
    } catch {
      toast.error('Could not delete list')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        e.stopPropagation()
        if (!busyId && e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[85vh] w-full max-w-[22rem] flex-col overflow-hidden rounded-t-2xl bg-surface shadow-[0_8px_28px_rgba(11,20,26,0.18)] outline-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 px-4 pb-2 pt-4">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-500 dark:bg-orange-500/15">
            <List className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id={titleId} className="text-[17px] font-semibold leading-tight text-content">
              Organize in list
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(busyId)}
            className="rounded-full p-1.5 text-content-tertiary transition-colors hover:bg-surface-hover hover:text-content disabled:opacity-40"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="px-4 pb-4 text-[13px] leading-relaxed text-content-secondary">
          Organize this chat into private lists only you can see.
        </p>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
          {loading ? (
            <p className="py-10 text-center text-sm text-content-tertiary">Loading…</p>
          ) : lists.length === 0 ? (
            <p className="py-10 text-center text-sm text-content-tertiary">
              No lists yet. Create one below.
            </p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-surface">
              {lists.map((list, index) => (
                <div
                  key={list.id}
                  className={`flex items-center gap-1 ${
                    index > 0 ? 'border-t border-border' : ''
                  }`}
                >
                  <button
                    type="button"
                    disabled={busyId === list.id}
                    onClick={() => void toggleMembership(list)}
                    className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-3.5 text-left text-[15px] text-content transition-colors hover:bg-surface-hover disabled:opacity-60"
                  >
                    <span className="min-w-0 truncate">
                      {list.name}
                      {list.is_predefined ? (
                        <span className="ml-1.5 text-[11px] text-content-tertiary">preset</span>
                      ) : null}
                    </span>
                    {list.includes_thread ? (
                      <Check className="h-5 w-5 shrink-0 text-content" aria-hidden />
                    ) : (
                      <span className="h-5 w-5 shrink-0" aria-hidden />
                    )}
                  </button>
                  {!list.is_predefined ? (
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() => void deleteList(list)}
                      className="mr-2 shrink-0 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-content-tertiary transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-500/10"
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-border px-4 py-3">
          {creating ? (
            <div className="flex gap-2">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="List name"
                maxLength={64}
                className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-content outline-none placeholder:text-content-tertiary focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void createList()
                  }
                }}
              />
              <button
                type="button"
                disabled={!newName.trim() || Boolean(busyId)}
                onClick={() => void createList()}
                className="inline-flex shrink-0 items-center justify-center rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Add
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border px-4 py-2.5 text-[15px] font-medium text-content-secondary transition hover:bg-surface-hover hover:text-content"
            >
              Create list
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
