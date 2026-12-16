/**
 * Company product strip: CribsTalk and CastLooms as separate products
 * under Allora Digital Group.
 */
import { emailLogoAbsoluteUrl, getEmailAssetBaseUrl, getEmailBrandConfig } from './branding'
import { EMAIL_THEME } from './emailTheme'
import { escapeHtml } from './utils'

function productColumn(options: {
  name: string
  description: string
  href: string
  linkLabel: string
  logoUrl?: string
}): string {
  const logo = options.logoUrl
    ? `<img src="${escapeHtml(options.logoUrl)}" width="32" height="32" alt="${escapeHtml(options.name)}" style="display:block;width:32px;height:32px;border:0;border-radius:8px;margin:0 0 12px;" />`
    : ''

  return `
    <td class="product-col" valign="top" width="50%" style="width:50%;padding:6px 8px;vertical-align:top;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${EMAIL_THEME.border};border-radius:${EMAIL_THEME.radiusInner};background:${EMAIL_THEME.cardBg};">
        <tr>
          <td style="padding:18px 16px;">
            ${logo}
            <p style="margin:0 0 6px;font-family:${EMAIL_THEME.fontSans};font-size:15px;font-weight:700;color:${EMAIL_THEME.heading};">${escapeHtml(options.name)}</p>
            <p style="margin:0 0 12px;font-family:${EMAIL_THEME.fontSans};font-size:12px;line-height:1.55;color:${EMAIL_THEME.text};">${escapeHtml(options.description)}</p>
            <a href="${escapeHtml(options.href)}" style="font-family:${EMAIL_THEME.fontSans};font-size:12px;font-weight:700;color:${EMAIL_THEME.brand};text-decoration:none;">${escapeHtml(options.linkLabel)} →</a>
          </td>
        </tr>
      </table>
    </td>`
}

export function EmailProductEcosystem(): string {
  const brand = getEmailBrandConfig()
  const cribsTalkUrl = getEmailAssetBaseUrl()

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr>
        <td align="center" style="padding:0 0 14px;font-family:${EMAIL_THEME.fontSans};font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${EMAIL_THEME.textMuted};">
          From ${escapeHtml(brand.companyShortName)}
        </td>
      </tr>
      <tr>
        <td>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="product-row">
            <tr>
              ${productColumn({
                name: brand.productName,
                description: brand.productDescription,
                href: cribsTalkUrl,
                linkLabel: 'Visit CribsTalk',
                logoUrl: emailLogoAbsoluteUrl(),
              })}
              ${productColumn({
                name: brand.castloom.name,
                description: brand.castloom.description,
                href: brand.castloom.url,
                linkLabel: `Visit ${brand.castloom.name}`,
                logoUrl: brand.castloom.logoUrl,
              })}
            </tr>
          </table>
        </td>
      </tr>
    </table>`
}

/** Alias matching the design-system naming. */
export const CompanyBrandSection = EmailProductEcosystem
