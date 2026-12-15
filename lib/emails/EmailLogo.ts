/**
 * Official CribsTalk logo mark for email headers.
 */
import { emailLogoAbsoluteUrl, getEmailAssetBaseUrl, getEmailBrandConfig } from './branding'
import { EMAIL_THEME } from './emailTheme'
import { escapeHtml } from './utils'

export function EmailLogo(options?: { size?: number }): string {
  const brand = getEmailBrandConfig()
  const size = options?.size ?? 40
  const logoUrl = emailLogoAbsoluteUrl()
  const homeUrl = getEmailAssetBaseUrl() || '#'

  return `
    <a href="${escapeHtml(homeUrl)}" style="text-decoration:none;color:${EMAIL_THEME.navy};">
      <table role="presentation" cellpadding="0" cellspacing="0">
        <tr>
          <td valign="middle" style="padding:0 12px 0 0;">
            <img src="${escapeHtml(logoUrl)}" width="${size}" height="${size}" alt="${escapeHtml(brand.logoAlt)}" style="display:block;width:${size}px;height:${size}px;border:0;border-radius:10px;" />
          </td>
          <td valign="middle" style="padding:0;">
            <p style="margin:0;font-family:${EMAIL_THEME.fontSans};font-size:19px;font-weight:800;letter-spacing:-0.03em;color:${EMAIL_THEME.navy};line-height:1.15;">${escapeHtml(brand.productName)}</p>
            <p style="margin:4px 0 0;font-family:${EMAIL_THEME.fontSans};font-size:12px;font-weight:500;color:${EMAIL_THEME.textMuted};line-height:1.3;">${escapeHtml(brand.tagline)}</p>
          </td>
        </tr>
      </table>
    </a>`
}
