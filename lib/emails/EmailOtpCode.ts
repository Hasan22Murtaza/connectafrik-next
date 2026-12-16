/**
 * Prominent verification-code block for OTP / 2FA emails.
 */
import { EMAIL_THEME } from './emailTheme'
import { escapeHtml } from './utils'

export type EmailOtpCodeOptions = {
  code: string
  /** e.g. "Expires in 10 minutes" */
  expiryNotice?: string
  label?: string
}

export function EmailOtpCode(options: EmailOtpCodeOptions): string {
  const { code, expiryNotice, label = 'Verification code' } = options
  const expiry = expiryNotice?.trim()
    ? `<p style="margin:14px 0 0;font-family:${EMAIL_THEME.fontSans};font-size:13px;line-height:1.5;color:${EMAIL_THEME.textMuted};">${escapeHtml(expiryNotice.trim())}</p>`
    : ''

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 28px;">
      <tr>
        <td align="center" style="padding:28px 20px;border-radius:${EMAIL_THEME.radiusInner};background:${EMAIL_THEME.otpBg};">
          <p style="margin:0 0 14px;font-family:${EMAIL_THEME.fontSans};font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.55);">${escapeHtml(label)}</p>
          <span style="display:inline-block;letter-spacing:0.35em;padding-left:0.35em;font-size:34px;font-weight:700;color:${EMAIL_THEME.otpText};font-family:${EMAIL_THEME.fontMono};line-height:1.2;">${escapeHtml(code)}</span>
          ${expiry}
        </td>
      </tr>
    </table>`
}
