import { EmailContentWrapper } from './EmailContentWrapper'
import { EmailFooter, type EmailFooterOptions } from './EmailFooter'
import { EmailHeader } from './EmailHeader'
import { EMAIL_THEME } from './emailTheme'
import { escapeHtml } from './utils'

export type EmailTemplateOptions = {
  content: string
  subject: string
  /**
   * @deprecated Gradient banner title. Kept so existing callers compile;
   * the header now shows the branded logo + tagline instead.
   */
  headerTitle?: string
  /**
   * @deprecated Unused visually. Kept so existing callers compile.
   */
  headerSubtitle?: string
  /** Inbox preview line (hidden in body); improves open rates when set. */
  preheader?: string
  /**
   * @deprecated Category pills are no longer shown in the header.
   * Kept so existing callers compile.
   */
  badge?: string
  /** Marketing emails get an unsubscribe link in the footer. */
  variant?: EmailFooterOptions['variant']
}

/**
 * Standard CribsTalk 2027 email shell — soft canvas, white card,
 * branded header, and full company footer (social, apps, CastLooms, legal).
 */
export function EmailTemplate(options: EmailTemplateOptions): string {
  const { content, subject, preheader, variant = 'transactional' } = options

  const trimmedPreheader = preheader?.trim() ?? ''
  const pre = trimmedPreheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${EMAIL_THEME.bodyBg};opacity:0;">
         ${escapeHtml(trimmedPreheader)}&#847;&zwnj;&nbsp;
       </div>`
    : ''

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>${escapeHtml(subject)}</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: ${EMAIL_THEME.fontSans};
      line-height: 1.6;
      color: ${EMAIL_THEME.text};
      background-color: ${EMAIL_THEME.bodyBg};
      padding: 28px 16px;
      -webkit-font-smoothing: antialiased;
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    table {
      border-collapse: collapse;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    img {
      -ms-interpolation-mode: bicubic;
      border: 0;
      outline: none;
      text-decoration: none;
    }
    .email-wrapper {
      max-width: 600px;
      margin: 0 auto;
      background-color: ${EMAIL_THEME.cardBg};
      border-radius: ${EMAIL_THEME.radiusCard};
      overflow: hidden;
      box-shadow: ${EMAIL_THEME.shadowCard};
      border: 1px solid rgba(17, 24, 39, 0.04);
    }
    .email-button:hover {
      background-color: ${EMAIL_THEME.brandDark} !important;
    }
    a {
      color: ${EMAIL_THEME.link};
    }
    @media only screen and (max-width: 600px) {
      .header {
        padding: 24px 20px 16px !important;
      }
      .content {
        padding: 24px 20px 24px !important;
      }
      .footer {
        padding: 28px 18px 32px !important;
      }
      .email-button {
        padding: 14px 20px !important;
        font-size: 15px !important;
        min-width: 0 !important;
        width: 100% !important;
      }
      .product-col {
        display: block !important;
        width: 100% !important;
        padding: 6px 0 !important;
      }
      .product-row {
        width: 100% !important;
      }
      .app-badge-cell {
        display: block !important;
        padding: 6px 0 !important;
        text-align: center !important;
      }
    }
    @media (prefers-color-scheme: dark) {
      body {
        background-color: #0B0F14 !important;
      }
      .email-wrapper {
        background-color: #151A21 !important;
        border-color: #252B34 !important;
      }
      .header, .content {
        background-color: #151A21 !important;
      }
      .footer {
        background-color: #10151B !important;
        border-top-color: #252B34 !important;
      }
    }
  </style>
</head>
<body>
  ${pre}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${EMAIL_THEME.bodyBg};">
    <tr>
      <td align="center" style="padding:28px 16px;">
        <div class="email-wrapper">
          ${EmailHeader()}
          ${EmailContentWrapper(content)}
          ${EmailFooter({ variant })}
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`
}
