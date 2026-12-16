/**
 * Bordered content cards used across notification and transactional emails.
 */
import { EMAIL_THEME, emailAccentBoxHtml, emailBoxBodyHtml, type EmailBoxVariant } from './emailTheme'

export type EmailCardOptions = {
  variant?: EmailBoxVariant
  eyebrow?: string
  bodyHtml: string
}

/** Generic bordered card with optional eyebrow. */
export function EmailCard(options: EmailCardOptions): string {
  return emailAccentBoxHtml(options)
}

/** Simple text body inside a card. */
export function EmailCardText(text: string): string {
  return emailBoxBodyHtml(text)
}

/** Stacked feature / tip list card (welcome-style). */
export function EmailFeatureListCard(
  items: Array<{ title: string; description: string }>
): string {
  if (!items.length) return ''

  const rows = items
    .map((item, index) => {
      const border =
        index === items.length - 1 ? '' : `border-bottom:1px solid ${EMAIL_THEME.border};`
      return `
        <tr>
          <td style="padding:18px 0;${border}">
            <p style="margin:0;font-family:${EMAIL_THEME.fontSans};font-size:15px;font-weight:700;color:${EMAIL_THEME.heading};">${item.title}</p>
            <p style="margin:6px 0 0;font-family:${EMAIL_THEME.fontSans};font-size:14px;line-height:1.55;color:${EMAIL_THEME.text};">${item.description}</p>
          </td>
        </tr>`
    })
    .join('')

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 8px;border:1px solid ${EMAIL_THEME.border};border-radius:${EMAIL_THEME.radiusInner};background:${EMAIL_THEME.cardBg};">
      <tr>
        <td style="padding:6px 22px 2px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${rows}
          </table>
        </td>
      </tr>
    </table>`
}
