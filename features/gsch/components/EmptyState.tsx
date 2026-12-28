'use client'

import type { LucideIcon } from '@/shared/icons'
import { Inbox } from '@/shared/icons'

export default function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
}: {
  title: string
  description?: string
  action?: React.ReactNode
  icon?: LucideIcon
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border-subtle bg-surface px-4 py-12 text-center sm:px-8 sm:py-16">
      <div
        className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10"
        aria-hidden
      >
        <Icon className="h-5 w-5 text-primary" strokeWidth={1.75} />
      </div>
      <h3 className="text-base font-semibold tracking-tight text-content">{title}</h3>
      {description ? (
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-content-secondary">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-6 flex justify-center">{action}</div> : null}
    </div>
  )
}
