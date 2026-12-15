/**
 * Preference / unsubscribe links for transactional and marketing footers.
 */
import { getEmailAssetBaseUrl, getEmailBrandConfig } from './branding'
import { EMAIL_THEME } from './emailTheme'
import { escapeHtml, getAppBaseUrl } from './utils'

export type EmailPreferencesOptions = {
  variant?: 'transactional' | 'marketing'
}

export function EmailPreferences(options: EmailPreferencesOptions = {}): string {
  const variant = options.variant ?? 'transactional'
  const brand = getEmailBrandConfig()
  const prefsUrl = `${getAppBaseUrl() || getEmailAssetBaseUrl()}${brand.notificationPrefsPath}`

  if (variant === 'marketing') {
    return `<p style="font-family:${EMAIL_THEME.fontSans};font-size:12px;color:${EMAIL_THEME.textMuted};margin:14px 0 0;line-height:1.55;">
      <a href="${escapeHtml(prefsUrl)}" style="color:${EMAIL_THEME.link};text-decoration:underline;">Unsubscribe</a>
      &nbsp;·&nbsp;
      <a href="${escapeHtml(prefsUrl)}" style="color:${EMAIL_THEME.link};text-decoration:underline;">Manage email preferences</a>
    </p>`
  }

  return `<p style="font-family:${EMAIL_THEME.fontSans};font-size:12px;color:${EMAIL_THEME.textMuted};margin:14px 0 0;line-height:1.55;">
    <a href="${escapeHtml(prefsUrl)}" style="color:${EMAIL_THEME.link};text-decoration:underline;">Manage notification preferences</a>
  </p>`
}
