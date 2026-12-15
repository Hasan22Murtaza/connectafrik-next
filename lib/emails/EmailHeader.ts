import { EMAIL_THEME } from './emailTheme'
import { EmailLogo } from './EmailLogo'

/**
 * Premium email header: CribsTalk logo, product name, and tagline.
 */
export function EmailHeader(_badge?: string): string {
  return `
    <table role="presentation" class="header" width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1px solid ${EMAIL_THEME.border};background:${EMAIL_THEME.cardBg};">
      <tr>
        <td style="padding:32px 40px 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td valign="middle" align="left" style="padding:0;">
                ${EmailLogo({ size: 40 })}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`
}
