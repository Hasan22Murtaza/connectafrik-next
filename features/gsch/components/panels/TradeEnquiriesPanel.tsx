'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { apiClient, ApiError } from '@/lib/api-client'
import { useAuth } from '@/contexts/AuthContext'
import EmptyState from '@/features/gsch/components/EmptyState'
import {
  GschDataTable,
  GschRowActions,
  GschTableBody,
  GschTableCell,
  GschTableHead,
  GschTableHeadCell,
  GschTableRow,
} from '@/features/gsch/components/GschDataTable'
import { Check, RotateCcw, XCircle } from '@/shared/icons'
import StatusBadge from '@/features/gsch/components/StatusBadge'
import { GSCH_CARD } from '@/features/gsch/constants/styles'
import type { GschRowActionItem } from '@/features/gsch/components/GschDataTable'
import type { GschPaginated, GschTradeEnquiry } from '@/shared/types/gsch'

export default function TradeEnquiriesPanel() {
  const { user, loading: authLoading } = useAuth()
  const [enquiries, setEnquiries] = useState<GschTradeEnquiry[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiClient.get<GschPaginated<GschTradeEnquiry>>(
        '/api/gsch/trade-enquiries?limit=40'
      )
      setEnquiries(data.data || [])
    } catch (err) {
      setEnquiries([])
      toast.error(err instanceof ApiError ? err.message : 'Failed to load enquiries')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authLoading || !user) return
    load()
  }, [authLoading, user?.id, load])

  async function enquiryAction(
    id: string,
    action: 'respond' | 'withdraw' | 'close',
    response_notes?: string
  ) {
    setBusyId(id)
    try {
      await apiClient.patch(`/api/gsch/trade-enquiries/${id}`, {
        action,
        response_notes,
      })
      toast.success('Enquiry updated')
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Update failed')
    } finally {
      setBusyId(null)
    }
  }

  if (authLoading || loading) {
    return <div className={`${GSCH_CARD} h-40 animate-pulse`} />
  }
  if (!user) return <EmptyState title="Sign in required" />
  if (enquiries.length === 0) {
    return (
      <EmptyState
        title="No trade enquiries yet"
        description="Open a published business profile to send a trade enquiry."
      />
    )
  }

  return (
    <GschDataTable>
      <GschTableHead>
        <GschTableHeadCell>Subject</GschTableHeadCell>
        <GschTableHeadCell>Type</GschTableHeadCell>
        <GschTableHeadCell>Counterpart</GschTableHeadCell>
        <GschTableHeadCell>Status</GschTableHeadCell>
        <GschTableHeadCell align="right">Actions</GschTableHeadCell>
      </GschTableHead>
      <GschTableBody>
        {enquiries.map((enquiry) => {
          const counterpart =
            enquiry.direction === 'sent'
              ? enquiry.to_organization?.name ||
                enquiry.to_business_profile?.display_name
              : enquiry.from_organization?.name
          const busy = busyId === enquiry.id
          const extraItems: GschRowActionItem[] = [
            ...(enquiry.direction === 'received' && enquiry.status === 'open'
              ? [
                  {
                    id: 'respond',
                    label: 'Respond',
                    icon: Check,
                    onClick: () => {
                      const notes =
                        window.prompt('Response notes (optional)') || ''
                      enquiryAction(enquiry.id, 'respond', notes)
                    },
                  },
                ]
              : []),
            ...(enquiry.direction === 'sent' && enquiry.status === 'open'
              ? [
                  {
                    id: 'withdraw',
                    label: 'Withdraw',
                    icon: RotateCcw,
                    onClick: () => enquiryAction(enquiry.id, 'withdraw'),
                  },
                ]
              : []),
            ...(enquiry.status !== 'closed' && enquiry.status !== 'withdrawn'
              ? [
                  {
                    id: 'close',
                    label: 'Close',
                    icon: XCircle,
                    danger: true,
                    onClick: () => enquiryAction(enquiry.id, 'close'),
                  },
                ]
              : []),
          ]
          return (
            <GschTableRow key={enquiry.id}>
              <GschTableCell className="min-w-[160px]">
                <p className="font-semibold text-content">{enquiry.subject}</p>
                {enquiry.direction ? (
                  <p className="mt-0.5 text-xs capitalize text-content-tertiary">
                    {enquiry.direction}
                  </p>
                ) : null}
              </GschTableCell>
              <GschTableCell className="capitalize">
                {enquiry.enquiry_type.replace(/_/g, ' ')}
              </GschTableCell>
              <GschTableCell>{counterpart || '-'}</GschTableCell>
              <GschTableCell>
                <StatusBadge status={enquiry.status} />
              </GschTableCell>
              <GschTableCell align="right">
                {extraItems.length > 0 ? (
                  <GschRowActions busy={busy} extraItems={extraItems} />
                ) : (
                  <span className="text-xs text-content-tertiary">-</span>
                )}
              </GschTableCell>
            </GschTableRow>
          )
        })}
      </GschTableBody>
    </GschDataTable>
  )
}
