import {
  emailButtonHtml,
  emailHeadlineHtml,
  emailHelpHtml,
  emailLeadHtml,
  emailSecondaryLinkHtml,
  emailSignOffHtml,
  supportEmailPlain,
} from './emailTheme'
import { EmailFeatureListCard } from './EmailCard'
import { getAppBaseUrl } from './utils'
import { getEmailCopy, t } from './content'

export function getWelcomeEmailHtml(userName: string): string {
  const copy = getEmailCopy('welcome')
  const vars = { userName }
  const base = getAppBaseUrl()
  const features = copy.features || []

  return `
    ${emailHeadlineHtml(t(copy.headline, vars, true))}
    ${emailLeadHtml(t(copy.lead, vars, true))}
    ${EmailFeatureListCard(
      features.map((feature) => ({
        title: feature.title,
        description: feature.description,
      }))
    )}
    ${emailButtonHtml(`${base}/feed`, t(copy.buttonLabel))}
    ${emailSecondaryLinkHtml(`${base}/profile`, t(copy.secondaryLinkLabel))}
    ${emailHelpHtml()}
    ${emailSignOffHtml(t(copy.signOff))}
  `
}

export function getWelcomeEmailText(userName: string): string {
  const copy = getEmailCopy('welcome')
  const base = getAppBaseUrl()
  const support = supportEmailPlain()
  const helpLine = support
    ? `Questions? Reply to this email or contact us at ${support}.\n`
    : `Help: ${base}/support\n`

  return t(copy.text, {
    userName,
    feedUrl: `${base}/feed`,
    profileUrl: `${base}/profile`,
    helpLine,
  })
}
