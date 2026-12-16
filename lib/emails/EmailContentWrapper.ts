import { EMAIL_THEME } from './emailTheme'

/** Inner content area of the card — generous editorial padding. */
export function EmailContentWrapper(content: string): string {
  return `
    <div class="content" style="padding:32px 40px 28px;background:${EMAIL_THEME.cardBg};">
      ${content}
    </div>`
}
