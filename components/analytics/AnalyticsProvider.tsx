'use client'

import { Suspense } from 'react'
import { AnalyticsRoot } from './AnalyticsRoot'

export function AnalyticsProvider() {
  return (
    <Suspense fallback={null}>
      <AnalyticsRoot />
    </Suspense>
  )
}
