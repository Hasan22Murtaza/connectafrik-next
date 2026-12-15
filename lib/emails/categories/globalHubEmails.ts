/**
 * Global Partnership / business communication builders — professional corporate layout.
 */
import { composeEditorial } from '../composeTransactional'
import { getEmailCopy, t } from '../content'
import { escapeHtml } from '../utils'

export type GlobalHubEmailDetails = {
  recipientName: string
  actionUrl: string
  organizationName?: string
  updateTitle?: string
  updateSummary?: string
}

/** @deprecated Prefer GlobalPartnershipEmailDetails */
export type GlobalPartnershipEmailDetails = GlobalHubEmailDetails

function partnershipVars(details: GlobalHubEmailDetails) {
  return {
    recipientName: details.recipientName,
    organizationName: details.organizationName || 'a business partner',
    updateTitle: details.updateTitle || 'Global Partnership update',
    summary:
      details.updateSummary?.trim() ||
      'Open Global Partnership for the full details.',
    url: details.actionUrl,
  }
}

export function getBusinessConnectionEmailHtml(details: GlobalHubEmailDetails): string {
  const copy = getEmailCopy('globalPartnership.connection')
  const vars = partnershipVars(details)
  return composeEditorial({
    headline: t(copy.headline, vars, true),
    lead: t(copy.lead, vars, true),
    cardEyebrow: t(copy.eyebrow),
    cardBody: details.updateSummary?.trim()
      ? escapeHtml(details.updateSummary.trim())
      : t(copy.boxBody, vars, true),
    buttonHref: details.actionUrl,
    buttonLabel: t(copy.buttonLabel),
    signOff: t(copy.signOff),
  })
}

export function getBusinessConnectionEmailText(details: GlobalHubEmailDetails): string {
  return t(getEmailCopy('globalPartnership.connection').text, partnershipVars(details))
}

export function getGlobalHubAnnouncementEmailHtml(details: GlobalHubEmailDetails): string {
  return getGlobalPartnershipAnnouncementEmailHtml(details)
}

export function getGlobalPartnershipAnnouncementEmailHtml(
  details: GlobalHubEmailDetails
): string {
  const copy = getEmailCopy('globalPartnership.announcement')
  const vars = partnershipVars(details)
  return composeEditorial({
    headline: t(copy.headline, vars, true),
    lead: t(copy.lead, vars, true),
    cardEyebrow: t(copy.eyebrow),
    cardBody: details.updateSummary?.trim()
      ? escapeHtml(details.updateSummary.trim())
      : t(copy.boxBody, vars, true),
    buttonHref: details.actionUrl,
    buttonLabel: t(copy.buttonLabel),
    signOff: t(copy.signOff),
  })
}

export function getGlobalHubAnnouncementEmailText(details: GlobalHubEmailDetails): string {
  return getGlobalPartnershipAnnouncementEmailText(details)
}

export function getGlobalPartnershipAnnouncementEmailText(
  details: GlobalHubEmailDetails
): string {
  return t(getEmailCopy('globalPartnership.announcement').text, partnershipVars(details))
}

export function getBusinessProfileApprovalEmailHtml(
  details: GlobalHubEmailDetails & { approved: boolean }
): string {
  const copy = getEmailCopy(
    details.approved
      ? 'globalPartnership.profileApproved'
      : 'globalPartnership.profileNeedsChanges'
  )
  const vars = partnershipVars(details)
  return composeEditorial({
    headline: t(copy.headline, vars, true),
    lead: t(copy.lead, vars, true),
    cardEyebrow: t(copy.eyebrow),
    cardBody: details.updateSummary?.trim()
      ? escapeHtml(details.updateSummary.trim())
      : t(copy.boxBody, vars, true),
    buttonHref: details.actionUrl,
    buttonLabel: t(copy.buttonLabel),
    signOff: t(copy.signOff),
    variant: details.approved ? 'success' : 'warn',
  })
}

export function getBusinessProfileApprovalEmailText(
  details: GlobalHubEmailDetails & { approved: boolean }
): string {
  const copy = getEmailCopy(
    details.approved
      ? 'globalPartnership.profileApproved'
      : 'globalPartnership.profileNeedsChanges'
  )
  return t(copy.text, partnershipVars(details))
}
