/**
 * Configurable social icon row. Platforms without a configured URL are omitted.
 */
import { getEmailBrandConfig, type SocialLink } from './branding'
import { EMAIL_THEME } from './emailTheme'
import { escapeHtml } from './utils'

function socialIconCell(link: SocialLink): string {
  return `
    <td align="center" style="padding:0 5px;">
      <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(link.label)}" title="${escapeHtml(link.label)}" style="text-decoration:none;">
        <span style="display:inline-block;width:38px;height:38px;border-radius:19px;background:${link.color};color:#ffffff;font-family:${EMAIL_THEME.fontSans};font-size:12px;font-weight:700;line-height:38px;text-align:center;">${escapeHtml(link.mark)}</span>
      </a>
    </td>`
}

/** Returns empty string when no social profiles are configured. */
export function EmailSocialLinks(): string {
  const { social } = getEmailBrandConfig()
  if (!social.length) return ''

  return `
    <table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto 24px;">
      <tr>
        <td align="center" style="padding:0 0 12px;font-family:${EMAIL_THEME.fontSans};font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${EMAIL_THEME.textMuted};">
          Follow CribsTalk
        </td>
      </tr>
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0">
            <tr>
              ${social.map(socialIconCell).join('')}
            </tr>
          </table>
        </td>
      </tr>
    </table>`
}
