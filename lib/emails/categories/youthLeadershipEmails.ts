/**
 * Youth Leadership program email builders — encouraging editorial layout.
 */
import { composeEditorial } from '../composeTransactional'
import { getEmailCopy, t } from '../content'

export type YouthProgramEmailDetails = {
  recipientName: string
  actionUrl: string
  programName?: string
  mentorName?: string
  eventDate?: string
  /** `request` = mentor inbox; default = participant mentorship update */
  mentorshipVariant?: 'request' | 'update'
}

function programVars(details: YouthProgramEmailDetails) {
  return {
    recipientName: details.recipientName,
    programName: details.programName || 'Youth Leadership',
    mentorName: details.mentorName || 'your mentor',
    url: details.actionUrl,
  }
}

export function getYouthWelcomeEmailHtml(details: YouthProgramEmailDetails): string {
  const copy = getEmailCopy('youth.welcome')
  const vars = programVars(details)
  return composeEditorial({
    headline: t(copy.headline, vars, true),
    lead: t(copy.lead, vars, true),
    cardEyebrow: t(copy.eyebrow),
    cardBody: t(copy.boxBody, vars, true),
    buttonHref: details.actionUrl,
    buttonLabel: t(copy.buttonLabel),
    signOff: t(copy.signOff),
    variant: 'success',
  })
}

export function getYouthWelcomeEmailText(details: YouthProgramEmailDetails): string {
  return t(getEmailCopy('youth.welcome').text, programVars(details))
}

export function getYouthApplicationReceivedEmailHtml(details: YouthProgramEmailDetails): string {
  const copy = getEmailCopy('youth.applicationReceived')
  const vars = programVars(details)
  return composeEditorial({
    headline: t(copy.headline, vars, true),
    lead: t(copy.lead, vars, true),
    cardEyebrow: t(copy.eyebrow),
    cardBody: t(copy.boxBody, vars, true),
    buttonHref: details.actionUrl,
    buttonLabel: t(copy.buttonLabel),
    signOff: t(copy.signOff),
  })
}

export function getYouthApplicationReceivedEmailText(details: YouthProgramEmailDetails): string {
  return t(getEmailCopy('youth.applicationReceived').text, programVars(details))
}

export function getYouthApplicationDecisionEmailHtml(
  details: YouthProgramEmailDetails & { approved: boolean }
): string {
  const copy = getEmailCopy(
    details.approved ? 'youth.applicationApproved' : 'youth.applicationRejected'
  )
  const vars = programVars(details)
  return composeEditorial({
    headline: t(copy.headline, vars, true),
    lead: t(copy.lead, vars, true),
    cardEyebrow: t(copy.eyebrow),
    cardBody: t(copy.boxBody, vars, true),
    buttonHref: details.actionUrl,
    buttonLabel: t(copy.buttonLabel),
    signOff: t(copy.signOff),
    variant: details.approved ? 'success' : 'info',
  })
}

export function getYouthApplicationDecisionEmailText(
  details: YouthProgramEmailDetails & { approved: boolean }
): string {
  const copy = getEmailCopy(
    details.approved ? 'youth.applicationApproved' : 'youth.applicationRejected'
  )
  return t(copy.text, programVars(details))
}

function mentorshipCopyPath(details: YouthProgramEmailDetails) {
  return details.mentorshipVariant === 'request'
    ? 'youth.mentorshipRequest'
    : 'youth.mentorship'
}

export function getYouthMentorshipEmailHtml(details: YouthProgramEmailDetails): string {
  const copy = getEmailCopy(mentorshipCopyPath(details))
  const vars = programVars(details)
  const eyebrow = details.eventDate
    ? `Session · ${details.eventDate}`
    : t(copy.eyebrow)
  return composeEditorial({
    headline: t(copy.headline, vars, true),
    lead: t(copy.lead, vars, true),
    cardEyebrow: eyebrow,
    cardBody: t(copy.boxBody, vars, true),
    buttonHref: details.actionUrl,
    buttonLabel: t(copy.buttonLabel),
    signOff: t(copy.signOff),
    variant: details.mentorshipVariant === 'request' ? 'info' : 'success',
  })
}

export function getYouthMentorshipEmailText(details: YouthProgramEmailDetails): string {
  return t(getEmailCopy(mentorshipCopyPath(details)).text, programVars(details))
}
