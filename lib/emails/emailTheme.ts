/**
 * CribsTalk 2027 email design tokens + content helpers.
 *
 * Premium minimal: soft neutral canvas, white card, navy type,
 * orange CTAs, editorial spacing. Email-client safe (inline CSS).
 */
import { getEmailAssetBaseUrl, getEmailBrandConfig } from './branding'
import { escapeHtml, getAppBaseUrl } from './utils'
import { getShared } from './content'

export const EMAIL_THEME = {
  /** Legacy gradient reference; CTAs use solid brand. */
  gradient: 'linear-gradient(180deg, #FF8A5C 0%, #FF5A36 100%)',
  brand: '#FF5A36',
  brandDark: '#E04E2E',
  brandSoft: '#FFF4F0',
  navy: '#111827',
  bodyBg: '#EEF0F3',
  cardBg: '#ffffff',
  footerBg: '#FAFBFC',
  heading: '#111827',
  text: '#4B5563',
  textMuted: '#9CA3AF',
  border: '#E5E7EB',
  borderStrong: '#D1D5DB',
  link: '#FF5A36',
  badgeBg: '#FFF1EB',
  badgeText: '#C2410C',
  successBg: '#F0FDF4',
  successAccent: '#16A34A',
  infoBg: '#F8FAFC',
  infoAccent: '#2563EB',
  warnBg: '#FFFBEB',
  warnAccent: '#D97706',
  warnText: '#92400E',
  dangerBg: '#FEF2F2',
  dangerAccent: '#DC2626',
  otpBg: '#0F172A',
  otpText: '#FFFFFF',
  shadowCard: '0 12px 40px rgba(17, 24, 39, 0.07)',
  shadowButton: '0 6px 16px rgba(255, 90, 54, 0.28)',
  radiusCard: '20px',
  radiusInner: '14px',
  radiusButton: '10px',
  radiusPill: '999px',
  fontSans:
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  fontSerif: "Georgia, 'Iowan Old Style', Palatino, 'Palatino Linotype', 'Times New Roman', serif",
  fontMono:
    "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
} as const

/** CribsTalk text wordmark - fallback when an image logo is unavailable. */
export function emailWordmarkHtml(options?: { align?: 'left' | 'center'; size?: number }): string {
  const brand = getEmailBrandConfig()
  const size = options?.size ?? 22
  const href = getEmailAssetBaseUrl() || getAppBaseUrl() || '#'
  return `<a href="${escapeHtml(href)}" style="display:inline-block;font-family:${EMAIL_THEME.fontSans};font-size:${size}px;font-weight:800;letter-spacing:-0.03em;color:${EMAIL_THEME.navy};text-decoration:none;line-height:1.2;">${escapeHtml(brand.productName)}</a>`
}

/** Soft category / status pill used in the header. */
export function emailBadgeHtml(label: string): string {
  if (!label.trim()) return ''
  return `<span style="display:inline-block;background:${EMAIL_THEME.badgeBg};color:${EMAIL_THEME.badgeText};font-family:${EMAIL_THEME.fontSans};font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;line-height:1;padding:8px 12px;border-radius:${EMAIL_THEME.radiusPill};white-space:nowrap;border:1px solid rgba(255,90,54,0.12);">${label}</span>`
}

/** Editorial section headline inside the content card. */
export function emailHeadlineHtml(text: string): string {
  return `<h1 style="margin:0 0 14px;font-family:${EMAIL_THEME.fontSans};font-size:26px;font-weight:700;letter-spacing:-0.025em;line-height:1.25;color:${EMAIL_THEME.heading};text-align:left;">${text}</h1>`
}

/** Lead paragraph under the headline. */
export function emailLeadHtml(text: string): string {
  return `<p style="margin:0 0 28px;font-family:${EMAIL_THEME.fontSans};font-size:15px;line-height:1.7;color:${EMAIL_THEME.text};text-align:left;">${text}</p>`
}

/** Standard body paragraph. */
export function emailParagraphHtml(text: string, align: 'left' | 'center' = 'left'): string {
  return `<p style="margin:0 0 16px;font-family:${EMAIL_THEME.fontSans};font-size:15px;line-height:1.7;color:${EMAIL_THEME.text};text-align:${align};">${text}</p>`
}

/** Full-width solid brand CTA - table-based for Outlook compatibility. */
export function emailButtonHtml(href: string, label: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="button-container" style="margin:32px 0 14px;">
      <tr>
        <td align="center">
          <!--[if mso]>
          <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:50px;v-text-anchor:middle;width:280px;" arcsize="20%" stroke="f" fillcolor="${EMAIL_THEME.brand}">
            <w:anchorlock/>
            <center style="color:#ffffff;font-family:sans-serif;font-size:16px;font-weight:bold;">${label}</center>
          </v:roundrect>
          <![endif]-->
          <!--[if !mso]><!-- -->
          <a href="${href}" class="email-button" style="display:inline-block;min-width:200px;max-width:100%;box-sizing:border-box;background-color:${EMAIL_THEME.brand};color:#ffffff;padding:15px 28px;text-align:center;text-decoration:none;border-radius:${EMAIL_THEME.radiusButton};font-family:${EMAIL_THEME.fontSans};font-weight:700;font-size:15px;line-height:1.2;box-shadow:${EMAIL_THEME.shadowButton};letter-spacing:0.01em;mso-hide:all;">${label}</a>
          <!--<![endif]-->
        </td>
      </tr>
    </table>`
}

/** Optional outline / text secondary action under the primary CTA. */
export function emailSecondaryButtonHtml(href: string, label: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;">
      <tr>
        <td align="center">
          <a href="${href}" style="display:inline-block;box-sizing:border-box;background-color:${EMAIL_THEME.cardBg};color:${EMAIL_THEME.heading};padding:12px 24px;text-align:center;text-decoration:none;border-radius:${EMAIL_THEME.radiusButton};border:1px solid ${EMAIL_THEME.border};font-family:${EMAIL_THEME.fontSans};font-weight:600;font-size:14px;line-height:1.2;">${label}</a>
        </td>
      </tr>
    </table>`
}

/** Muted helper line under a CTA. */
export function emailHintHtml(text: string): string {
  if (!text.trim()) return ''
  return `<p style="text-align:center;margin:0 0 8px;font-family:${EMAIL_THEME.fontSans};font-size:13px;line-height:1.55;color:${EMAIL_THEME.textMuted};">${text}</p>`
}

/** Secondary text link, centered. */
export function emailSecondaryLinkHtml(href: string, label: string): string {
  return `<p style="text-align:center;margin:0 0 8px;"><a href="${href}" style="font-family:${EMAIL_THEME.fontSans};font-size:14px;font-weight:600;color:${EMAIL_THEME.link};text-decoration:none;">${label}</a></p>`
}

export type EmailBoxVariant = 'success' | 'info' | 'warn' | 'danger'

function variantPalette(variant: EmailBoxVariant) {
  return {
    success: { bg: EMAIL_THEME.successBg, accent: EMAIL_THEME.successAccent },
    info: { bg: EMAIL_THEME.cardBg, accent: EMAIL_THEME.infoAccent },
    warn: { bg: EMAIL_THEME.warnBg, accent: EMAIL_THEME.warnAccent },
    danger: { bg: EMAIL_THEME.dangerBg, accent: EMAIL_THEME.dangerAccent },
  }[variant]
}

/** Bordered inner card for previews, summaries, and tips. */
export function emailAccentBoxHtml(options: {
  variant?: EmailBoxVariant
  eyebrow?: string
  bodyHtml: string
}): string {
  const { variant = 'info', eyebrow, bodyHtml } = options
  const palette = variantPalette(variant)

  const eyebrowHtml = eyebrow
    ? `<p style="margin:0 0 8px;font-family:${EMAIL_THEME.fontSans};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${palette.accent};">${eyebrow}</p>`
    : ''

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border:1px solid ${EMAIL_THEME.border};border-radius:${EMAIL_THEME.radiusInner};background:${palette.bg};">
      <tr>
        <td style="padding:20px 22px;">
          ${eyebrowHtml}
          ${bodyHtml}
        </td>
      </tr>
    </table>`
}

/**
 * Featured status card: circular accent, title, subtitle, optional footer.
 */
export function emailStatusCardHtml(options: {
  title: string
  subtitle?: string
  footer?: string
  variant?: EmailBoxVariant
}): string {
  const { title, subtitle, footer, variant = 'success' } = options
  const palette = variantPalette(variant)
  const mark = variant === 'danger' || variant === 'warn' ? '!' : '✓'
  const subtitleHtml = subtitle
    ? `<p style="margin:4px 0 0;font-family:${EMAIL_THEME.fontSans};font-size:13px;line-height:1.45;color:${EMAIL_THEME.textMuted};">${subtitle}</p>`
    : ''
  const footerHtml = footer
    ? `<p style="margin:14px 0 0;padding-top:14px;border-top:1px solid ${EMAIL_THEME.border};font-family:${EMAIL_THEME.fontSans};font-size:13px;line-height:1.55;color:${EMAIL_THEME.text};">${footer}</p>`
    : ''

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;border:1px solid ${EMAIL_THEME.border};border-radius:${EMAIL_THEME.radiusInner};background:${EMAIL_THEME.cardBg};">
      <tr>
        <td style="padding:20px 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td valign="top" width="44" style="width:44px;padding-right:12px;">
                <div style="width:36px;height:36px;border-radius:18px;background:${palette.accent};color:#ffffff;font-family:${EMAIL_THEME.fontSans};font-size:16px;font-weight:700;line-height:36px;text-align:center;">${mark}</div>
              </td>
              <td valign="middle">
                <p style="margin:0;font-family:${EMAIL_THEME.fontSans};font-size:15px;font-weight:700;line-height:1.35;color:${EMAIL_THEME.heading};">${title}</p>
                ${subtitleHtml}
              </td>
            </tr>
          </table>
          ${footerHtml}
        </td>
      </tr>
    </table>`
}

export function emailBoxBodyHtml(text: string): string {
  return `<p style="margin:0;font-family:${EMAIL_THEME.fontSans};font-size:14px;line-height:1.65;color:${EMAIL_THEME.text};">${text}</p>`
}

/** A single label/value row for summary tables. */
export function emailDetailRowHtml(label: string, value: string, emphasize = false): string {
  const valueStyle = emphasize
    ? `font-size:15px;font-weight:700;color:${EMAIL_THEME.heading};`
    : `font-size:14px;font-weight:600;color:${EMAIL_THEME.heading};`
  return `
    <tr>
      <td style="padding:8px 0;font-family:${EMAIL_THEME.fontSans};font-size:14px;color:${EMAIL_THEME.text};">${label}</td>
      <td align="right" style="padding:8px 0;font-family:${EMAIL_THEME.fontSans};${valueStyle}">${value}</td>
    </tr>`
}

/** Wrap detail rows in a bordered summary card. */
export function emailDetailTableHtml(rowsHtml: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border:1px solid ${EMAIL_THEME.border};border-radius:${EMAIL_THEME.radiusInner};background:${EMAIL_THEME.infoBg};">
      <tr>
        <td style="padding:18px 20px;">
          <table width="100%" cellpadding="0" cellspacing="0">${rowsHtml}</table>
        </td>
      </tr>
    </table>`
}

/** Sign-off line, e.g. "Glad you're here." + The CribsTalk team. */
export function emailSignOffHtml(lead: string): string {
  const team = getShared().teamName
  return `
    <p style="margin:32px 0 0;font-family:${EMAIL_THEME.fontSans};font-size:15px;line-height:1.55;color:${EMAIL_THEME.heading};text-align:left;">
      ${lead}<br />
      <span style="color:${EMAIL_THEME.heading};font-weight:700;">${team}</span>
    </p>`
}

/** Centered support / help-center line used under CTAs. */
export function emailHelpHtml(options?: { extraHref?: string; extraLabel?: string }): string {
  const shared = getShared()
  const supportPlain = supportEmailPlain()
  const base = getAppBaseUrl()
  const extra =
    options?.extraHref && options?.extraLabel
      ? ` ${shared.or} <a href="${escapeHtml(options.extraHref)}" style="color:${EMAIL_THEME.link};text-decoration:underline;">${escapeHtml(options.extraLabel)}</a>`
      : ''

  if (supportPlain) {
    return `<p style="margin:18px 0 0;font-family:${EMAIL_THEME.fontSans};font-size:13px;line-height:1.55;color:${EMAIL_THEME.textMuted};text-align:center;">
      ${shared.questionsEmailPrefix}
      <a href="mailto:${escapeHtml(supportPlain)}" style="color:${EMAIL_THEME.link};text-decoration:underline;">${escapeHtml(supportPlain)}</a>${extra}.
    </p>`
  }

  return `<p style="margin:18px 0 0;font-family:${EMAIL_THEME.fontSans};font-size:13px;line-height:1.55;color:${EMAIL_THEME.textMuted};text-align:center;">
    ${shared.questionsVisitPrefix} <a href="${base}/support" style="color:${EMAIL_THEME.link};text-decoration:underline;">${shared.helpCenterLabel}</a>${extra}.
  </p>`
}

/** Escaped support address for HTML (falls back to branded support@cribstalk.com). */
export function supportEmailHtml(): string {
  return escapeHtml(supportEmailPlain())
}

export function supportEmailPlain(): string {
  return getEmailBrandConfig().supportEmail
}
