/**
 * Shared content composition for category email variations.
 * All outputs are inner HTML fragments for renderBrandEmailHtml / EmailTemplate.
 */
import {
  emailButtonHtml,
  emailHeadlineHtml,
  emailHelpHtml,
  emailLeadHtml,
  emailSecondaryLinkHtml,
  emailSignOffHtml,
} from './emailTheme'
import { EmailCard, EmailCardText } from './EmailCard'
import { NotificationContent } from './NotificationContent'
import { SecurityNoticeHtml } from './SecurityAlertCard'
import { EmailOtpCode } from './EmailOtpCode'
import type { EmailBoxVariant } from './emailTheme'

export type ComposeBase = {
  headline: string
  lead: string
  buttonHref: string
  buttonLabel: string
  secondaryHref?: string
  secondaryLabel?: string
  signOff?: string
}

export function composeMinimalAuth(options: ComposeBase & { notice?: { eyebrow: string; body: string; variant?: EmailBoxVariant } }): string {
  const notice = options.notice
    ? SecurityNoticeHtml({
        eyebrow: options.notice.eyebrow,
        body: options.notice.body,
        variant: options.notice.variant ?? 'info',
      })
    : ''
  return `
    ${emailHeadlineHtml(options.headline)}
    ${emailLeadHtml(options.lead)}
    ${notice}
    ${emailButtonHtml(options.buttonHref, options.buttonLabel)}
    ${options.secondaryHref && options.secondaryLabel ? emailSecondaryLinkHtml(options.secondaryHref, options.secondaryLabel) : ''}
    ${emailHelpHtml()}
    ${options.signOff ? emailSignOffHtml(options.signOff) : ''}`
}

export function composeOtpFocused(options: {
  headline: string
  lead: string
  code: string
  expiryNotice?: string
  ignoreHint: string
}): string {
  return `
    ${emailHeadlineHtml(options.headline)}
    ${emailLeadHtml(options.lead)}
    ${EmailOtpCode({ code: options.code, expiryNotice: options.expiryNotice })}
    ${EmailCard({ bodyHtml: EmailCardText(options.ignoreHint), variant: 'info' })}`
}

export function composeSocialActivity(
  options: ComposeBase & {
    actorName: string
    actorUsername?: string
    profileImageUrl?: string
    messageHtml: string
    previewHtml?: string
  }
): string {
  return `
    ${emailHeadlineHtml(options.headline)}
    ${emailLeadHtml(options.lead)}
    ${NotificationContent({
      actorName: options.actorName,
      actorUsername: options.actorUsername,
      profileImageUrl: options.profileImageUrl,
      messageHtml: options.messageHtml,
      previewHtml: options.previewHtml,
    })}
    ${emailButtonHtml(options.buttonHref, options.buttonLabel)}
    ${emailHelpHtml()}
    ${options.signOff ? emailSignOffHtml(options.signOff) : ''}`
}

export function composeCompactMessage(options: ComposeBase & { privacyNote: string }): string {
  return `
    ${emailHeadlineHtml(options.headline)}
    ${emailLeadHtml(options.lead)}
    ${EmailCard({
      eyebrow: 'Privacy',
      bodyHtml: EmailCardText(options.privacyNote),
      variant: 'info',
    })}
    ${emailButtonHtml(options.buttonHref, options.buttonLabel)}
    ${emailHelpHtml()}
    ${options.signOff ? emailSignOffHtml(options.signOff) : ''}`
}

export function composeEditorial(
  options: ComposeBase & { cardEyebrow?: string; cardBody: string; variant?: EmailBoxVariant }
): string {
  return `
    ${emailHeadlineHtml(options.headline)}
    ${emailLeadHtml(options.lead)}
    ${EmailCard({
      eyebrow: options.cardEyebrow,
      bodyHtml: EmailCardText(options.cardBody),
      variant: options.variant ?? 'info',
    })}
    ${emailButtonHtml(options.buttonHref, options.buttonLabel)}
    ${options.secondaryHref && options.secondaryLabel ? emailSecondaryLinkHtml(options.secondaryHref, options.secondaryLabel) : ''}
    ${emailHelpHtml()}
    ${options.signOff ? emailSignOffHtml(options.signOff) : ''}`
}
