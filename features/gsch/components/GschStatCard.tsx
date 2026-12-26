'use client'

import Link from 'next/link'
import type { LucideIcon } from '@/shared/icons'

export default function GschStatCard({
  label,
  value,
  icon: Icon,
  hint,
  href,
}: {
  label: string
  value: React.ReactNode
  icon?: LucideIcon
  hint?: string
  href?: string
}) {
  const cardClass =
    'flex h-full min-w-0 flex-col rounded-2xl border border-border-subtle bg-surface p-3 sm:p-3.5'

  const content = (
    <>
      {Icon ? (
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
        </span>
      ) : null}
      <p className="mt-2 text-[10px] font-medium uppercase leading-snug tracking-wide text-content-tertiary sm:text-[11px]">
        {label}
      </p>
      <p className="mt-auto pt-1 text-xl font-semibold tabular-nums tracking-tight text-content sm:text-2xl">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-content-tertiary">{hint}</p> : null}
    </>
  )

  if (href) {
    return (
      <Link
        href={href}
        className={`${cardClass} transition-colors hover:border-border hover:bg-surface-hover/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30`}
      >
        {content}
      </Link>
    )
  }

  return <div className={cardClass}>{content}</div>
}
