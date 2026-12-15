import { EmailAppBadges } from './EmailAppBadges'
import { EmailPreferences } from './EmailPreferences'
import { EmailProductEcosystem } from './EmailProductEcosystem'
import { EmailSocialLinks } from './EmailSocialLinks'
import { getEmailAssetBaseUrl, getEmailBrandConfig } from './branding'
import { EMAIL_THEME } from './emailTheme'
import { escapeHtml, getAppBaseUrl } from './utils'
import { getShared, interpolate } from './content'

export type EmailFooterOptions = {
  /** Marketing emails show unsubscribe / manage preferences. */
  variant?: 'transactional' | 'marketing'
}

/**
 * Premium company footer: social, app download, product ecosystem, legal.
 */
export function EmailFooter(options: EmailFooterOptions = {}): string {
  const variant = options.variant ?? 'transactional'
  const brand = getEmailBrandConfig()
  const shared = getShared()
  const year = new Date().getFullYear()
  const assetBase = getEmailAssetBaseUrl()
  const appBase = getAppBaseUrl() || assetBase

  const privacyUrl = `${appBase}${brand.privacyPath}`
  const termsUrl = `${appBase}${brand.termsPath}`
  const helpUrl = `${appBase}${brand.helpPath}`
  const supportMailto = `mailto:${brand.supportEmail}`

  const copyright =
    shared.copyrightCompany
      ? interpolate(shared.copyrightCompany, { year, companyName: brand.companyName })
      : `© ${year} ${brand.companyName}. All rights reserved.`

  return `
    <div class="footer" style="background:${EMAIL_THEME.footerBg};padding:32px 36px 40px;text-align:center;border-top:1px solid ${EMAIL_THEME.border};">
      ${EmailSocialLinks()}
      ${EmailAppBadges()}
      ${EmailProductEcosystem()}

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
        <tr>
          <td style="border-top:1px solid ${EMAIL_THEME.border};font-size:0;line-height:0;height:1px;">&nbsp;</td>
        </tr>
      </table>

      <p style="font-family:${EMAIL_THEME.fontSans};font-size:12px;color:${EMAIL_THEME.text};margin:0;line-height:1.55;">
        <a href="${escapeHtml(brand.companyWebsite)}" style="color:${EMAIL_THEME.heading};font-weight:600;text-decoration:none;">${escapeHtml(brand.companyName)}</a>
      </p>
      <p style="font-family:${EMAIL_THEME.fontSans};font-size:12px;color:${EMAIL_THEME.textMuted};margin:6px 0 0;line-height:1.5;">
        <a href="${escapeHtml(brand.companyAboutUrl)}" style="color:${EMAIL_THEME.text};text-decoration:none;">Company</a>
        &nbsp;·&nbsp;
        <a href="${escapeHtml(brand.castloom.url)}" style="color:${EMAIL_THEME.text};text-decoration:none;">${escapeHtml(brand.castloom.name)}</a>
        &nbsp;·&nbsp;
        <a href="${escapeHtml(helpUrl)}" style="color:${EMAIL_THEME.text};text-decoration:none;">Help</a>
      </p>

      <p style="font-family:${EMAIL_THEME.fontSans};font-size:12px;color:${EMAIL_THEME.textMuted};margin:14px 0 0;line-height:1.55;">
        <a href="${escapeHtml(supportMailto)}" style="color:${EMAIL_THEME.link};text-decoration:underline;">${escapeHtml(brand.supportEmail)}</a>
        &nbsp;·&nbsp;
        <a href="${escapeHtml(privacyUrl)}" style="color:${EMAIL_THEME.link};text-decoration:underline;">Privacy Policy</a>
        &nbsp;·&nbsp;
        <a href="${escapeHtml(termsUrl)}" style="color:${EMAIL_THEME.link};text-decoration:underline;">Terms and Conditions</a>
      </p>

      ${EmailPreferences({ variant })}

      <p style="font-family:${EMAIL_THEME.fontSans};font-size:12px;color:${EMAIL_THEME.textMuted};margin:16px 0 0;line-height:1.5;">${escapeHtml(copyright)}</p>
      <p style="font-family:${EMAIL_THEME.fontSans};font-size:11px;color:${EMAIL_THEME.textMuted};margin:8px 0 0;line-height:1.5;max-width:440px;margin-left:auto;margin-right:auto;">
        You’re receiving this email because you have an account or activity associated with CribsTalk.
      </p>
    </div>`
}
