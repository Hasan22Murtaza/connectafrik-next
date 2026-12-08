'use client'

import GschPageShell from '@/features/gsch/components/GschPageShell'
import InvestmentMarketplacePanel from '@/features/gsch/components/panels/InvestmentMarketplacePanel'

export default function GlobalHubInvestmentPage() {
  return (
    <GschPageShell
      title="Investment marketplace"
    >
      <InvestmentMarketplacePanel />
    </GschPageShell>
  )
}
