import { emailHeadlineHtml, emailLeadHtml, EMAIL_THEME } from './emailTheme'
import { EmailOtpCode } from './EmailOtpCode'
import { EmailTemplate } from './EmailTemplate'
import { getEmailCopy, hasEmailCopy, t } from './content'

export function getOtpEmailHtml(code: string, purpose: string): string {
  const path = hasEmailCopy(`otp.${purpose}`) ? `otp.${purpose}` : 'otp.signup'
  const copy = getEmailCopy(path)

  const content = `
    ${emailHeadlineHtml(t(copy.headline))}
    ${emailLeadHtml(t(copy.codeHint))}
    ${EmailOtpCode({
      code,
      label: 'Verification code',
      expiryNotice: 'Expires in 10 minutes',
    })}
    <p style="font-family:${EMAIL_THEME.fontSans};font-size:13px;color:${EMAIL_THEME.textMuted};margin:0;text-align:left;line-height:1.55;">
      ${t(copy.ignoreHint)}
    </p>`

  return EmailTemplate({
    content,
    subject: t(copy.subject),
    badge: t(copy.badge),
    preheader: t(copy.preheader),
  })
}

export function getOtpEmailText(code: string, purpose: string): string {
  const path = hasEmailCopy(`otp.${purpose}`) ? `otp.${purpose}` : 'otp.signup'
  const copy = getEmailCopy(path)
  return t(copy.text, { headline: t(copy.headline), code })
}
