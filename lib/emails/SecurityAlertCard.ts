/**
 * Security-focused alert panel for login, password, and device emails.
 */
import {
  EMAIL_THEME,
  emailAccentBoxHtml,
  emailBoxBodyHtml,
  emailDetailTableHtml,
  emailStatusCardHtml,
  type EmailBoxVariant,
} from './emailTheme'

export type SecurityAlertCardOptions = {
  title: string
  subtitle?: string
  footer?: string
  variant?: EmailBoxVariant
  /** Optional warning / info box beneath the status card. */
  warnEyebrow?: string
  warnBody?: string
  /** Pre-built detail rows HTML (from emailDetailRowHtml). */
  detailsHtml?: string
}

export function SecurityAlertCard(options: SecurityAlertCardOptions): string {
  const {
    title,
    subtitle,
    footer,
    variant = 'warn',
    warnEyebrow,
    warnBody,
    detailsHtml,
  } = options

  const status = emailStatusCardHtml({ title, subtitle, footer, variant })
  const details = detailsHtml ? emailDetailTableHtml(detailsHtml) : ''
  const warn =
    warnEyebrow || warnBody
      ? emailAccentBoxHtml({
          variant: variant === 'danger' ? 'danger' : 'warn',
          eyebrow: warnEyebrow,
          bodyHtml: emailBoxBodyHtml(warnBody || ''),
        })
      : ''

  return `${status}${details}${warn}`
}

/** Compact inline security notice without a status mark. */
export function SecurityNoticeHtml(options: {
  eyebrow: string
  body: string
  variant?: EmailBoxVariant
}): string {
  return emailAccentBoxHtml({
    variant: options.variant ?? 'warn',
    eyebrow: options.eyebrow,
    bodyHtml: emailBoxBodyHtml(options.body),
  })
}

export { EMAIL_THEME }
