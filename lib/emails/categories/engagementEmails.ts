/**
 * Feed & content engagement email builders — preview-friendly layouts.
 * Do not invent checkout/payment messaging here.
 */
import { composeSocialActivity, composeEditorial } from '../composeTransactional'
import { escapeHtml } from '../utils'

export type EngagementEmailDetails = {
  recipientName: string
  actorName: string
  actorUsername?: string
  profileImageUrl?: string
  actionUrl: string
  postPreview?: string
}

export function getPostLikedEmailHtml(details: EngagementEmailDetails): string {
  return composeSocialActivity({
    headline: `${escapeHtml(details.actorName)} liked your post`,
    lead: `Hi ${escapeHtml(details.recipientName)}, someone engaged with your content on CribsTalk.`,
    actorName: details.actorName,
    actorUsername: details.actorUsername,
    profileImageUrl: details.profileImageUrl,
    messageHtml: 'liked your post',
    previewHtml: details.postPreview ? escapeHtml(details.postPreview) : undefined,
    buttonHref: details.actionUrl,
    buttonLabel: 'View post',
    signOff: 'Keep creating,',
  })
}

export function getPostCommentedEmailHtml(details: EngagementEmailDetails): string {
  return composeSocialActivity({
    headline: `${escapeHtml(details.actorName)} commented on your post`,
    lead: `Hi ${escapeHtml(details.recipientName)}, there’s a new comment waiting for you.`,
    actorName: details.actorName,
    actorUsername: details.actorUsername,
    profileImageUrl: details.profileImageUrl,
    messageHtml: 'left a comment on your post',
    previewHtml: details.postPreview ? escapeHtml(details.postPreview) : undefined,
    buttonHref: details.actionUrl,
    buttonLabel: 'View comment',
    signOff: 'Join the conversation,',
  })
}

export function getWeeklyEngagementSummaryEmailHtml(options: {
  recipientName: string
  actionUrl: string
  summaryHtml: string
}): string {
  return composeEditorial({
    headline: 'Your week on CribsTalk',
    lead: `Hi ${escapeHtml(options.recipientName)}, here’s a quiet look at how your community engaged with you.`,
    cardEyebrow: 'This week',
    cardBody: options.summaryHtml,
    buttonHref: options.actionUrl,
    buttonLabel: 'Open your feed',
    signOff: 'See you soon,',
  })
}
