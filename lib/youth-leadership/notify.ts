import { createNotification } from '@/lib/notifications/createNotification'
import { createServiceClient } from '@/lib/supabase-server'
import { lookupNotificationEmailRecipient } from '@/lib/emails/recipients'
import { getAppBaseUrl } from '@/lib/emails/utils'
import type { NotificationType } from '@/shared/types/notifications'
import {
  sendYouthApplicationDecisionEmail,
  sendYouthApplicationReceivedEmail,
  sendYouthMentorshipEmail,
} from '@/shared/services/emailService'

function absoluteActionUrl(href?: unknown): string {
  const path =
    typeof href === 'string' && href.trim() ? href.trim() : '/youth-leadership'
  if (/^https?:\/\//i.test(path)) return path
  const base = getAppBaseUrl()
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

async function maybeSendYouthEmail(input: {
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
    const programName =
      typeof input.data?.program_name === 'string' && input.data.program_name.trim()
        ? input.data.program_name.trim()
        : undefined
    const mentorName =
      typeof input.data?.mentor_name === 'string' && input.data.mentor_name.trim()
        ? input.data.mentor_name.trim()
        : undefined
    const status =
      typeof input.data?.status === 'string' ? input.data.status : undefined

    const base = {
      recipientName: recipient.name,
      actionUrl,
      programName,
      mentorName,
    }

    switch (input.type) {
      case 'youth_program_accepted':
        await sendYouthApplicationDecisionEmail(recipient.email, {
          ...base,
          approved: true,
        })
        break
      case 'youth_application_status':
        if (status === 'submitted') {
          await sendYouthApplicationReceivedEmail(recipient.email, base)
        } else if (status === 'rejected') {
          await sendYouthApplicationDecisionEmail(recipient.email, {
            ...base,
            approved: false,
          })
        }
        break
      case 'youth_mentorship_request':
        await sendYouthMentorshipEmail(recipient.email, {
          ...base,
          mentorshipVariant: 'request',
        })
        break
      case 'youth_mentorship_accepted':
        await sendYouthMentorshipEmail(recipient.email, {
          ...base,
          mentorshipVariant: 'update',
        })
        break
      default:
        break
    }
  } catch (error) {
    console.error('Youth Leadership email send failed:', error)
  }
}

export async function notifyYouthUser(input: {
  user_id: string
  type: NotificationType
  title: string
  message: string
  data?: Record<string, unknown>
}) {
  const notificationId = await createNotification({
    user_id: input.user_id,
    type: input.type,
    title: input.title,
    message: input.message,
    data: {
      ...(input.data || {}),
      href: typeof input.data?.href === 'string' ? input.data.href : '/youth-leadership',
    },
  })

  void maybeSendYouthEmail(input)
  return notificationId
}
