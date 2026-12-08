'use client'

import { useParams } from 'next/navigation'
import GschPageShell from '@/features/gsch/components/GschPageShell'
import OrganizationDetailPanel from '@/features/gsch/components/panels/OrganizationDetailPanel'

export default function GlobalHubOrganizationDetailPage() {
  const params = useParams()
  const id = String(params?.id || '')

  return (
    <GschPageShell>
      {id ? <OrganizationDetailPanel id={id} /> : null}
    </GschPageShell>
  )
}
