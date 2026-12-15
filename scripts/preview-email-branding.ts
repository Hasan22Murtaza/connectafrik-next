/**
 * Quick smoke check for the CribsTalk 2027 email branding shell.
 * Run: npx tsx scripts/preview-email-branding.ts
 */
import { writeFileSync } from 'node:fs'
import { renderBrandEmailHtml } from '../shared/services/emailService'
import { getWelcomeEmailHtml } from '../lib/emails/welcomeEmail'
import { getOtpEmailHtml } from '../lib/emails/otpEmail'
import { getPasswordChangedEmailHtml } from '../lib/emails/passwordChangedEmail'
import { getNewLoginAlertEmailHtml } from '../lib/emails/newLoginAlertEmail'
import { getFriendRequestReceivedEmailHtml } from '../lib/emails/friendRequestEmail'
import {
  getYouthApplicationDecisionEmailHtml,
  getYouthApplicationReceivedEmailHtml,
  getYouthMentorshipEmailHtml,
  getYouthWelcomeEmailHtml,
} from '../lib/emails/categories/youthLeadershipEmails'
import {
  getBusinessConnectionEmailHtml,
  getBusinessProfileApprovalEmailHtml,
  getGlobalPartnershipAnnouncementEmailHtml,
} from '../lib/emails/categories/globalHubEmails'
import { getEmailBrandConfig } from '../lib/emails/branding'
import { EMAIL_INVENTORY, listLiveEmails, listReadyEmails } from '../lib/emails/emailInventory'

const brand = getEmailBrandConfig()
console.log('brand:', brand.productName, '|', brand.companyName)
console.log('tagline:', brand.tagline)
console.log('social count:', brand.social.length)
console.log('play:', brand.playStoreUrl)
console.log('appStore:', brand.appStoreUrl || '(hidden - set NEXT_PUBLIC_IOS_APP_STORE_ID)')
console.log('castloom logo:', brand.castloom.logoUrl)
console.log(
  `inventory: ${EMAIL_INVENTORY.length} total · ${listLiveEmails().length} live · ${listReadyEmails().length} ready`
)

const welcome = renderBrandEmailHtml('Welcome to CribsTalk', getWelcomeEmailHtml('Ada'), {
  badge: 'Welcome',
  preheader: 'Your account is ready',
})
const otp = getOtpEmailHtml('482913', 'signup')
const passwordChanged = renderBrandEmailHtml(
  'Your password was changed',
  getPasswordChangedEmailHtml('Ada'),
  { badge: 'Security', preheader: 'Password update confirmation' }
)
const loginAlert = renderBrandEmailHtml(
  'New sign-in to your account',
  getNewLoginAlertEmailHtml({
    userName: 'Ada',
    deviceLabel: 'Chrome on Windows',
    ip: '203.0.113.10',
    timeLabel: new Date().toUTCString(),
  }),
  { badge: 'Security', preheader: 'New sign-in detected' }
)
const friendRequest = renderBrandEmailHtml(
  'Kofi sent you a friend request',
  getFriendRequestReceivedEmailHtml({
    recipientName: 'Ada',
    actorName: 'Kofi Mensah',
    actorUsername: 'kofi',
  }),
  { badge: 'Friends', preheader: 'New friend request' }
)

const youthWelcome = renderBrandEmailHtml(
  'Welcome to Youth Leadership',
  getYouthWelcomeEmailHtml({
    recipientName: 'Ada',
    actionUrl: 'https://example.com/youth-leadership',
    programName: 'Youth Leadership',
  }),
  { badge: 'Youth', preheader: 'Your Youth Leadership journey starts now' }
)
const youthApplication = renderBrandEmailHtml(
  'Application received',
  getYouthApplicationReceivedEmailHtml({
    recipientName: 'Ada',
    actionUrl: 'https://example.com/youth-leadership?tab=applications',
    programName: 'Future Leaders Cohort',
  }),
  { badge: 'Youth', preheader: 'We received your application' }
)
const youthDecision = renderBrandEmailHtml(
  'You’re in',
  getYouthApplicationDecisionEmailHtml({
    recipientName: 'Ada',
    actionUrl: 'https://example.com/youth-leadership/programs/1',
    programName: 'Future Leaders Cohort',
    approved: true,
  }),
  { badge: 'Approved', preheader: 'Your application was approved' }
)
const youthMentorship = renderBrandEmailHtml(
  'Mentorship update',
  getYouthMentorshipEmailHtml({
    recipientName: 'Ada',
    actionUrl: 'https://example.com/youth-leadership/mentorship',
    mentorName: 'Amina Diallo',
  }),
  { badge: 'Mentorship', preheader: 'Your mentor is ready' }
)

const hubConnection = renderBrandEmailHtml(
  'New business connection',
  getBusinessConnectionEmailHtml({
    recipientName: 'Ada',
    actionUrl: 'https://example.com/global-hub/partnerships',
    organizationName: 'Accra Trade Alliance',
    updateSummary: 'They proposed an economic partnership focused on SME trade.',
  }),
  { badge: 'Partnership', preheader: 'New Global Partnership connection' }
)
const hubAnnouncement = renderBrandEmailHtml(
  'Agreement workflow update',
  getGlobalPartnershipAnnouncementEmailHtml({
    recipientName: 'Ada',
    actionUrl: 'https://example.com/global-hub',
    updateTitle: 'Agreement workflow update',
    updateSummary: '“Sister City MoU” received action: approved.',
  }),
  { badge: 'Partnership', preheader: 'Global Partnership update' }
)
const hubProfile = renderBrandEmailHtml(
  'Business profile approved',
  getBusinessProfileApprovalEmailHtml({
    recipientName: 'Ada',
    actionUrl: 'https://example.com/global-hub/organization',
    approved: true,
  }),
  { badge: 'Approved', preheader: 'Your organization is verified' }
)

writeFileSync('tmp-email-welcome.html', welcome)
writeFileSync('tmp-email-otp.html', otp)
writeFileSync('tmp-email-password.html', passwordChanged)
writeFileSync('tmp-email-login.html', loginAlert)
writeFileSync('tmp-email-friend.html', friendRequest)
writeFileSync('tmp-email-youth-welcome.html', youthWelcome)
writeFileSync('tmp-email-youth-application.html', youthApplication)
writeFileSync('tmp-email-youth-decision.html', youthDecision)
writeFileSync('tmp-email-youth-mentorship.html', youthMentorship)
writeFileSync('tmp-email-hub-connection.html', hubConnection)
writeFileSync('tmp-email-hub-announcement.html', hubAnnouncement)
writeFileSync('tmp-email-hub-profile.html', hubProfile)

const checks = {
  CastLooms: welcome.includes('CastLooms'),
  CastLoomsLogo: welcome.includes('apple-touch-icon.png'),
  Allora: welcome.includes('Allora Digital Group'),
  PlayStore: welcome.includes('play.google.com'),
  AppDownloadHeadline: welcome.includes('Take CribsTalk Everywhere'),
  Privacy: welcome.includes('/privacy'),
  Terms: welcome.includes('/terms'),
  Tagline: welcome.includes('Where Every Voice Finds a Home'),
  Logo: welcome.includes('/assets/icons/icon-96x96.png'),
  OtpCompany: otp.includes('Allora Digital Group LLC'),
  OtpCode: otp.includes('482913'),
  OtpExpiry: otp.includes('Expires in 10 minutes'),
  TradeHub: welcome.includes('TradeHub'),
  YouthProgram: youthApplication.includes('Future Leaders Cohort'),
  YouthApproved: youthDecision.includes('You’re in') || youthDecision.includes('You&rsquo;re in') || youthDecision.includes("You're in"),
  Mentorship: youthMentorship.includes('Amina Diallo'),
  GlobalPartnership: hubConnection.includes('Global Partnership'),
  HubOrg: hubConnection.includes('Accra Trade Alliance'),
  HubVerified: hubProfile.includes('approved') || hubProfile.includes('Approved'),
}

console.log('checks:', checks)
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
if (failed.length) {
  console.error('FAILED:', failed.join(', '))
  process.exitCode = 1
} else {
  console.log('all checks passed')
}
console.log(
  'wrote tmp-email-welcome.html, tmp-email-otp.html, tmp-email-password.html, tmp-email-login.html, tmp-email-friend.html, tmp-email-youth-*.html, tmp-email-hub-*.html'
)
