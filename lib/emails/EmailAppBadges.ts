/**
 * Premium app download section with official store badges.
 * App Store badge is omitted when NEXT_PUBLIC_IOS_APP_STORE_ID is unset.
 */
import { getEmailBrandConfig } from './branding'
import { EMAIL_THEME } from './emailTheme'
import { escapeHtml } from './utils'

/** Official store badge artwork (hosted by Google / Apple). */
const PLAY_BADGE_SRC =
  'https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png'
const APP_STORE_BADGE_SRC =
  'https://tools.applemediaservices.com/api/badges/download-on-the-app-store/black/en-us?size=250x83'

export function EmailAppBadges(): string {
  const brand = getEmailBrandConfig()
  const cells: string[] = []

  if (brand.playStoreUrl) {
    cells.push(`
      <td align="center" style="padding:4px 8px;" class="app-badge-cell">
        <a href="${escapeHtml(brand.playStoreUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;text-decoration:none;">
          <img src="${PLAY_BADGE_SRC}" alt="Get it on Google Play" width="135" height="40" style="display:block;width:135px;height:40px;border:0;outline:none;" />
        </a>
      </td>`)
  }

  if (brand.appStoreUrl) {
    cells.push(`
      <td align="center" style="padding:4px 8px;" class="app-badge-cell">
        <a href="${escapeHtml(brand.appStoreUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;text-decoration:none;">
          <img src="${APP_STORE_BADGE_SRC}" alt="Download on the App Store" width="120" height="40" style="display:block;width:120px;height:40px;border:0;outline:none;" />
        </a>
      </td>`)
  }

  if (!cells.length) return ''

  return `
    <table role="presentation" cellpadding="0" cellspacing="0" align="center" width="100%" style="margin:0 auto 8px;">
      <tr>
        <td align="center" style="padding:0 0 6px;font-family:${EMAIL_THEME.fontSans};font-size:15px;font-weight:700;color:${EMAIL_THEME.heading};">
          Take CribsTalk Everywhere.
        </td>
      </tr>
      <tr>
        <td align="center" style="padding:0 0 16px;font-family:${EMAIL_THEME.fontSans};font-size:13px;line-height:1.5;color:${EMAIL_THEME.textMuted};">
          Stay connected with your community, wherever life takes you.
        </td>
      </tr>
      <tr>
        <td align="center" style="padding:0 0 24px;">
          <table role="presentation" cellpadding="0" cellspacing="0">
            <tr>
              ${cells.join('')}
            </tr>
          </table>
        </td>
      </tr>
    </table>`
}

/** Alias matching the design-system naming. */
export const AppDownloadSection = EmailAppBadges
