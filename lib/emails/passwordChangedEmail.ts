import {
  emailButtonHtml,
  emailHeadlineHtml,
  emailHelpHtml,
  emailLeadHtml,
  emailSignOffHtml,
} from './emailTheme'
import { SecurityNoticeHtml } from './SecurityAlertCard'
import { getAppBaseUrl } from './utils'
import { getEmailCopy, t } from './content'

export function getPasswordChangedEmailHtml(userName: string): string {
  const copy = getEmailCopy('passwordChanged')
  const vars = { userName }
  const settingsUrl = `${getAppBaseUrl()}/settings`

  return `
    ${emailHeadlineHtml(t(copy.headline, vars, true))}
    ${emailLeadHtml(t(copy.lead, vars, true))}
    ${SecurityNoticeHtml({
      eyebrow: t(copy.eyebrow),
      body: t(copy.boxBody, vars, true),
      variant: 'warn',
    })}
    ${emailButtonHtml(settingsUrl, t(copy.buttonLabel))}
    ${emailHelpHtml()}
    ${emailSignOffHtml(t(copy.signOff))}
  `
}

export function getPasswordChangedEmailText(userName: string): string {
  const copy = getEmailCopy('passwordChanged')
  return t(copy.text, { userName, settingsUrl: `${getAppBaseUrl()}/settings` })
}
