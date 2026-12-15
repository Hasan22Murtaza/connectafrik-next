/**
 * Horizontal rule used between email sections.
 */
import { EMAIL_THEME } from './emailTheme'

export function EmailDivider(options?: { margin?: string }): string {
  const margin = options?.margin ?? '24px 0'
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:${margin};">
      <tr>
        <td style="border-top:1px solid ${EMAIL_THEME.border};font-size:0;line-height:0;height:1px;">&nbsp;</td>
      </tr>
    </table>`
}
