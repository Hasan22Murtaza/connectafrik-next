/**
 * Social / activity notification card with optional avatar and context.
 */
import { EMAIL_THEME } from './emailTheme'
import { escapeHtml } from './utils'

export type NotificationContentOptions = {
  /** Display name of the actor. */
  actorName: string
  /** Optional @username. */
  actorUsername?: string
  /** Absolute URL to profile image. */
  profileImageUrl?: string
  /** Short activity line (already escaped or safe HTML). */
  messageHtml: string
  /** Optional preview / quote block. */
  previewHtml?: string
}

function avatarHtml(name: string, imageUrl?: string): string {
  if (imageUrl?.trim()) {
    return `<img src="${escapeHtml(imageUrl.trim())}" width="48" height="48" alt="" style="display:block;width:48px;height:48px;border-radius:24px;border:0;object-fit:cover;" />`
  }
  const initial = (name.trim().charAt(0) || '?').toUpperCase()
  return `<div style="width:48px;height:48px;border-radius:24px;background:${EMAIL_THEME.brandSoft};color:${EMAIL_THEME.brand};font-family:${EMAIL_THEME.fontSans};font-size:18px;font-weight:700;line-height:48px;text-align:center;">${escapeHtml(initial)}</div>`
}

export function NotificationContent(options: NotificationContentOptions): string {
  const { actorName, actorUsername, profileImageUrl, messageHtml, previewHtml } = options
  const username = actorUsername?.trim()
    ? `<p style="margin:2px 0 0;font-family:${EMAIL_THEME.fontSans};font-size:13px;color:${EMAIL_THEME.textMuted};">@${escapeHtml(actorUsername.trim().replace(/^@/, ''))}</p>`
    : ''
  const preview = previewHtml?.trim()
    ? `<div style="margin:14px 0 0;padding:14px 16px;border-left:3px solid ${EMAIL_THEME.brand};background:${EMAIL_THEME.infoBg};border-radius:0 10px 10px 0;">
        <p style="margin:0;font-family:${EMAIL_THEME.fontSans};font-size:14px;line-height:1.55;color:${EMAIL_THEME.text};">${previewHtml}</p>
      </div>`
    : ''

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border:1px solid ${EMAIL_THEME.border};border-radius:${EMAIL_THEME.radiusInner};background:${EMAIL_THEME.cardBg};">
      <tr>
        <td style="padding:20px 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td valign="top" width="60" style="width:60px;padding-right:14px;">
                ${avatarHtml(actorName, profileImageUrl)}
              </td>
              <td valign="middle">
                <p style="margin:0;font-family:${EMAIL_THEME.fontSans};font-size:15px;font-weight:700;color:${EMAIL_THEME.heading};">${escapeHtml(actorName)}</p>
                ${username}
                <p style="margin:8px 0 0;font-family:${EMAIL_THEME.fontSans};font-size:14px;line-height:1.55;color:${EMAIL_THEME.text};">${messageHtml}</p>
              </td>
            </tr>
          </table>
          ${preview}
        </td>
      </tr>
    </table>`
}
