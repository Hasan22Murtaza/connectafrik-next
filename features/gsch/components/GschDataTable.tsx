'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  Bookmark,
  BookmarkX,
  Eye,
  EyeOff,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Send,
  Trash2,
  type LucideIcon,
} from '@/shared/icons'
import Portal from '@/shared/components/ui/Portal'
import {
  GSCH_MENU,
  GSCH_MENU_ICON,
  GSCH_MENU_ICON_DANGER,
  GSCH_MENU_ITEM,
  GSCH_MENU_ITEM_DANGER,
  GSCH_TABLE,
  GSCH_TABLE_CARD,
  GSCH_TABLE_WRAP,
} from '@/features/gsch/constants/styles'

const MENU_WIDTH = 200
const MENU_GAP = 4

export type GschRowActionItem = {
  id: string
  label: string
  icon?: LucideIcon
  onClick: () => void
  disabled?: boolean
  danger?: boolean
}

export function GschDataTable({
  children,
  className = '',
  framed = true,
}: {
  children: React.ReactNode
  className?: string
  /** Wrap table in the shared card chrome (default true). */
  framed?: boolean
}) {
  const table = (
    <div className={`${GSCH_TABLE_WRAP} ${framed ? '' : className}`}>
      <table className={GSCH_TABLE}>{children}</table>
    </div>
  )

  if (!framed) return table

  return <div className={`${GSCH_TABLE_CARD} ${className}`.trim()}>{table}</div>
}

export function GschTableHead({ children }: { children: React.ReactNode }) {
  return (
    <thead>
      <tr className="border-b border-border-subtle bg-surface-secondary/70">{children}</tr>
    </thead>
  )
}

export function GschTableHeadCell({
  children,
  className = '',
  align = 'left',
}: {
  children: React.ReactNode
  className?: string
  align?: 'left' | 'right'
}) {
  return (
    <th
      className={`px-4 py-2 text-xs font-semibold uppercase tracking-wide text-content-secondary sm:py-2.5 ${
        align === 'right' ? 'text-right' : 'text-left'
      } ${className}`}
    >
      {children}
    </th>
  )
}

export function GschTableBody({ children }: { children: React.ReactNode }) {
  return <tbody>{children}</tbody>
}

export function GschTableRow({
  children,
  className = '',
  onClick,
}: {
  children: React.ReactNode
  className?: string
  onClick?: () => void
}) {
  return (
    <tr
      className={`border-b border-border-subtle last:border-b-0 ${
        onClick ? 'cursor-pointer hover:bg-surface-secondary/40' : ''
      } ${className}`}
      onClick={onClick}
    >
      {children}
    </tr>
  )
}

export function GschTableCell({
  children,
  className = '',
  align = 'left',
}: {
  children: React.ReactNode
  className?: string
  align?: 'left' | 'right'
}) {
  return (
    <td
      className={`px-4 py-2.5 align-middle text-sm text-content-secondary sm:py-3 ${
        align === 'right' ? 'text-right' : 'text-left'
      } ${className}`}
    >
      {children}
    </td>
  )
}

export function GschRowActions({
  onEdit,
  onDelete,
  onView,
  onSave,
  onPublish,
  onEnquire,
  editLabel = 'Edit',
  deleteLabel = 'Delete',
  viewLabel = 'View',
  saveLabel = 'Save',
  publishLabel = 'Publish',
  enquireLabel = 'Send trade enquiry',
  deleting = false,
  saving = false,
  publishing = false,
  busy = false,
  extraItems = [],
}: {
  onEdit?: () => void
  onDelete?: () => void
  onView?: () => void
  onSave?: () => void
  onPublish?: () => void
  onEnquire?: () => void
  editLabel?: string
  deleteLabel?: string
  viewLabel?: string
  saveLabel?: string
  publishLabel?: string
  enquireLabel?: string
  deleting?: boolean
  saving?: boolean
  publishing?: boolean
  busy?: boolean
  extraItems?: GschRowActionItem[]
}) {
  const menuId = useId()
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const hasActions = Boolean(
    onView || onEdit || onDelete || onSave || onPublish || onEnquire || extraItems.length
  )
  const SaveIcon = saveLabel === 'Unsave' ? BookmarkX : Bookmark
  const PublishIcon = publishLabel === 'Unpublish' ? EyeOff : Megaphone

  useLayoutEffect(() => {
    if (!menuOpen) {
      setMenuPos(null)
      return
    }

    function updatePosition() {
      const trigger = triggerRef.current
      const menu = menuRef.current
      if (!trigger) return

      const rect = trigger.getBoundingClientRect()
      const menuHeight = menu?.offsetHeight ?? 120
      const menuWidth = menu?.offsetWidth ?? MENU_WIDTH
      const spaceBelow = window.innerHeight - rect.bottom - MENU_GAP
      const openUp = spaceBelow < menuHeight && rect.top > spaceBelow
      const top = openUp
        ? Math.max(MENU_GAP, rect.top - menuHeight - MENU_GAP)
        : Math.min(rect.bottom + MENU_GAP, window.innerHeight - menuHeight - MENU_GAP)
      const left = Math.min(
        Math.max(MENU_GAP, rect.right - menuWidth),
        window.innerWidth - menuWidth - MENU_GAP
      )
      setMenuPos({ top, left })
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [menuOpen])

  useEffect(() => {
    if (!menuOpen) return

    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node
      if (triggerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setMenuOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  if (!hasActions) return null

  return (
    <div className="relative inline-flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-content-secondary transition hover:bg-surface-secondary hover:text-content disabled:opacity-50"
        aria-label="Actions"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        aria-controls={menuId}
        disabled={deleting || saving || publishing || busy}
        onClick={(e) => {
          e.stopPropagation()
          setMenuOpen((open) => !open)
        }}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {menuOpen ? (
        <Portal>
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            className={`fixed z-[10060] ${GSCH_MENU}`}
            style={{
              top: menuPos?.top ?? -9999,
              left: menuPos?.left ?? -9999,
              visibility: menuPos ? 'visible' : 'hidden',
            }}
          >
            {onView ? (
              <button
                type="button"
                role="menuitem"
                className={GSCH_MENU_ITEM}
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuOpen(false)
                  onView()
                }}
              >
                <Eye className={GSCH_MENU_ICON} />
                {viewLabel}
              </button>
            ) : null}
            {onSave ? (
              <button
                type="button"
                role="menuitem"
                disabled={saving}
                className={GSCH_MENU_ITEM}
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuOpen(false)
                  onSave()
                }}
              >
                <SaveIcon className={GSCH_MENU_ICON} />
                {saving ? '…' : saveLabel}
              </button>
            ) : null}
            {onPublish ? (
              <button
                type="button"
                role="menuitem"
                disabled={publishing}
                className={GSCH_MENU_ITEM}
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuOpen(false)
                  onPublish()
                }}
              >
                <PublishIcon className={GSCH_MENU_ICON} />
                {publishing ? '…' : publishLabel}
              </button>
            ) : null}
            {onEnquire ? (
              <button
                type="button"
                role="menuitem"
                className={GSCH_MENU_ITEM}
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuOpen(false)
                  onEnquire()
                }}
              >
                <Send className={GSCH_MENU_ICON} />
                {enquireLabel}
              </button>
            ) : null}
            {onEdit ? (
              <button
                type="button"
                role="menuitem"
                className={GSCH_MENU_ITEM}
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuOpen(false)
                  onEdit()
                }}
              >
                <Pencil className={GSCH_MENU_ICON} />
                {editLabel}
              </button>
            ) : null}
            {onDelete ? (
              <button
                type="button"
                role="menuitem"
                disabled={deleting}
                className={GSCH_MENU_ITEM_DANGER}
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuOpen(false)
                  onDelete()
                }}
              >
                <Trash2 className={GSCH_MENU_ICON_DANGER} />
                {deleting ? '…' : deleteLabel}
              </button>
            ) : null}
            {extraItems.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled || busy}
                  className={item.danger ? GSCH_MENU_ITEM_DANGER : GSCH_MENU_ITEM}
                  onClick={(e) => {
                    e.stopPropagation()
                    setMenuOpen(false)
                    item.onClick()
                  }}
                >
                  {Icon ? (
                    <Icon
                      className={
                        item.danger ? GSCH_MENU_ICON_DANGER : GSCH_MENU_ICON
                      }
                    />
                  ) : null}
                  {item.label}
                </button>
              )
            })}
          </div>
        </Portal>
      ) : null}
    </div>
  )
}
