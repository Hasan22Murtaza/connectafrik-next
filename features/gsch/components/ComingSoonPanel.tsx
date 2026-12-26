'use client'

import Link from 'next/link'
import { Sparkles } from '@/shared/icons'
import { GSCH_CARD } from '@/features/gsch/constants/styles'

const LABELS: Record<string, string> = {
  'opportunity-map': 'Opportunity Map',
  'partner-matching': 'Partner Matching',
  investment: 'Investment',
  business: 'Business',
  'partnership-builder': 'Partnership Builder',
  events: 'Events',
  analytics: 'Analytics',
}

export default function ComingSoonPanel({ module }: { module?: string | null }) {
  const label = (module && LABELS[module]) || 'This module'

  return (
    <div className={`${GSCH_CARD} mx-auto max-w-xl py-10 text-center sm:py-12`}>
      <div
        className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10"
        aria-hidden
      >
        <Sparkles className="h-6 w-6 text-primary" strokeWidth={1.75} />
      </div>
      <h2 className="text-lg font-semibold tracking-tight text-content">{label} is coming soon</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-content-secondary">
        All Phase 1–5 Global Partnership modules are live. Try Agreements, Events, or Analytics
        from the sidebar.
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
        <Link href="/global-hub" className="btn-primary w-full text-sm sm:w-auto">
          Back to Home
        </Link>
        <Link href="/global-hub/agreements" className="btn-secondary w-full text-sm sm:w-auto">
          Agreements
        </Link>
        <Link href="/global-hub/events" className="btn-secondary w-full text-sm sm:w-auto">
          Events
        </Link>
        <Link href="/global-hub/analytics" className="btn-secondary w-full text-sm sm:w-auto">
          Analytics
        </Link>
      </div>
    </div>
  )
}
