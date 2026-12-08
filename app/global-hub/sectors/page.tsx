'use client'

import { Suspense } from 'react'
import GschPageShell from '@/features/gsch/components/GschPageShell'
import GschSkeleton from '@/features/gsch/components/GschSkeleton'
import SectorsPanel from '@/features/gsch/components/panels/SectorsPanel'

export default function GlobalHubSectorsPage() {
  return (
    <GschPageShell
      title="Industry"
      subtitle="Browse collaboration industries and the cities and businesses linked to each one."
    >
      <Suspense fallback={<GschSkeleton variant="card" count={6} />}>
        <SectorsPanel />
      </Suspense>
    </GschPageShell>
  )
}
