import type { SupabaseClient } from '@supabase/supabase-js'
import { createNotification } from '@/lib/notifications/createNotification'
import { createServiceClient } from '@/lib/supabase-server'
import { lookupNotificationEmailRecipient } from '@/lib/emails/recipients'
import { getAppBaseUrl } from '@/lib/emails/utils'
import type { NotificationType } from '@/shared/types/notifications'
import {
  sendGlobalPartnershipAnnouncementEmail,
  sendGlobalPartnershipConnectionEmail,
  sendGlobalPartnershipProfileEmail,
} from '@/shared/services/emailService'

const CONNECTION_TYPES = new Set<NotificationType>([
  'gsch_trade_enquiry',
  'gsch_project_interest',
  'gsch_project_info_request',
  'gsch_partnership_request',
])

function absoluteActionUrl(href?: unknown): string {
  const path = typeof href === 'string' && href.trim() ? href.trim() : '/global-hub'
  if (/^https?:\/\//i.test(path)) return path
  const base = getAppBaseUrl()
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

async function maybeSendGschEmail(input: {
  user_id: string
  type: NotificationType
  title: string
  message: string
  data?: Record<string, unknown>
}) {
  try {
    const serviceClient = createServiceClient()
    const recipient = await lookupNotificationEmailRecipient(
      serviceClient,
      input.user_id,
      input.type
    )
    if (!recipient) return

    const actionUrl = absoluteActionUrl(input.data?.href)
    const organizationName =
      typeof input.data?.organization_name === 'string' &&
      input.data.organization_name.trim()
        ? input.data.organization_name.trim()
        : undefined
    const updateSummary = input.message?.trim() || undefined
    const details = {
      recipientName: recipient.name,
      actionUrl,
      organizationName,
      updateTitle: input.title,
      updateSummary,
    }

    if (input.type === 'gsch_verification_status') {
      const status =
        typeof input.data?.status === 'string' ? input.data.status : undefined
      const approved = status === 'verified' || status === 'approved'
      await sendGlobalPartnershipProfileEmail(recipient.email, {
        ...details,
        approved,
      })
      return
    }

    if (CONNECTION_TYPES.has(input.type)) {
      await sendGlobalPartnershipConnectionEmail(recipient.email, details)
      return
    }

    if (String(input.type).startsWith('gsch_')) {
      await sendGlobalPartnershipAnnouncementEmail(recipient.email, details)
    }
  } catch (error) {
    console.error('Global Partnership email send failed:', error)
  }
}

async function notifyGschUser(input: {
  user_id: string
  type: NotificationType
  title: string
  message: string
  data?: Record<string, unknown>
}) {
  await createNotification({
    user_id: input.user_id,
    type: input.type,
    title: input.title,
    message: input.message,
    data: {
      ...(input.data || {}),
      href: typeof input.data?.href === 'string' ? input.data.href : '/global-hub',
    },
  }).catch(() => null)

  void maybeSendGschEmail(input)
}

/** Notify active owner/admin members of an organization (best-effort). */
export async function notifyGschOrgOwners(
  supabase: SupabaseClient,
  organizationId: string,
  input: {
    type: NotificationType
    title: string
    message: string
    data?: Record<string, unknown>
    excludeUserId?: string
  }
) {
  const { data: members } = await supabase
    .from('gsch_memberships')
    .select('user_id, role')
    .eq('organization_id', organizationId)
    .eq('status', 'active')
    .in('role', ['owner', 'admin', 'representative'])

  const recipients = (members || [])
    .map((m) => m.user_id)
    .filter((id) => id && id !== input.excludeUserId)

  await Promise.all(
    recipients.map((userId) =>
      notifyGschUser({
        user_id: userId,
        type: input.type,
        title: input.title,
        message: input.message,
        data: input.data,
      })
    )
  )
}
