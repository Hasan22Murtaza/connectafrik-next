/**
 * Messaging & communication email builders.
 * Never include private message body content in email previews.
 */
import { composeCompactMessage } from '../composeTransactional'
import { escapeHtml } from '../utils'

export type MessagingEmailDetails = {
  recipientName: string
  senderName: string
  actionUrl: string
  threadLabel?: string
}

export function getNewMessageNotificationEmailHtml(details: MessagingEmailDetails): string {
  return composeCompactMessage({
    headline: `${escapeHtml(details.senderName)} sent you a message`,
    lead: `Hi ${escapeHtml(details.recipientName)}, you have a new message on CribsTalk.`,
    privacyNote:
      'For your privacy, message content is not shown in this email. Open CribsTalk to read and reply.',
    buttonHref: details.actionUrl,
    buttonLabel: 'Open conversation',
    signOff: 'Stay connected,',
  })
}

export function getUnreadMessageReminderEmailHtml(details: MessagingEmailDetails): string {
  return composeCompactMessage({
    headline: 'You have unread messages',
    lead: `Hi ${escapeHtml(details.recipientName)}, someone is waiting for your reply on CribsTalk.`,
    privacyNote:
      'Message text is kept private. Open the app to catch up when you are ready.',
    buttonHref: details.actionUrl,
    buttonLabel: 'View messages',
    signOff: 'Talk soon,',
  })
}

export function getMissedCallEmailHtml(
  details: MessagingEmailDetails & { callType: 'audio' | 'video' | 'group' }
): string {
  const label =
    details.callType === 'video'
      ? 'missed video call'
      : details.callType === 'group'
        ? 'missed group call'
        : 'missed call'
  return composeCompactMessage({
    headline: `${escapeHtml(details.senderName)} — ${label}`,
    lead: `Hi ${escapeHtml(details.recipientName)}, you missed a call on CribsTalk.`,
    privacyNote: 'Call details stay in your inbox. Open CribsTalk to call back or reply.',
    buttonHref: details.actionUrl,
    buttonLabel: 'Open chat',
    signOff: 'Stay close,',
  })
}
