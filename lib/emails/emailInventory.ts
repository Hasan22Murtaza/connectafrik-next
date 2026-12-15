/**
 * CribsTalk email template inventory (2027 design system).
 * `status: live` = wired through emailService / product triggers.
 * `status: ready` = HTML builders available; wire senders when product triggers exist.
 */

export type EmailInventoryEntry = {
  id: string
  category:
    | 'account'
    | 'social'
    | 'engagement'
    | 'messaging'
    | 'family'
    | 'youth'
    | 'marketplace'
    | 'globalHub'
    | 'security'
    | 'marketing'
    | 'moderation'
  name: string
  module: string
  status: 'live' | 'ready'
  design: string
}

export const EMAIL_INVENTORY: EmailInventoryEntry[] = [
  // Live — account & auth
  { id: 'welcome', category: 'account', name: 'Welcome to CribsTalk', module: 'welcomeEmail.ts', status: 'live', design: 'editorial onboarding' },
  { id: 'verify-email', category: 'account', name: 'Email verification (link)', module: 'signupConfirmationEmail.ts', status: 'live', design: 'minimal auth' },
  { id: 'otp-signup', category: 'account', name: 'OTP — signup', module: 'otpEmail.ts', status: 'live', design: 'focused OTP card' },
  { id: 'otp-login', category: 'account', name: 'OTP — login', module: 'otpEmail.ts', status: 'live', design: 'focused OTP card' },
  { id: 'otp-2fa', category: 'security', name: 'OTP — two-factor', module: 'otpEmail.ts', status: 'live', design: 'focused OTP card' },
  { id: 'otp-recovery', category: 'account', name: 'OTP — password reset', module: 'otpEmail.ts', status: 'live', design: 'focused OTP card' },
  { id: 'password-changed', category: 'security', name: 'Password changed', module: 'passwordChangedEmail.ts', status: 'live', design: 'security panel' },
  { id: 'new-login', category: 'security', name: 'New device login', module: 'newLoginAlertEmail.ts', status: 'live', design: 'security panel' },

  // Ready — account lifecycle
  { id: 'email-updated', category: 'account', name: 'Account email updated', module: 'categories/accountLifecycleEmails.ts', status: 'ready', design: 'minimal auth' },
  { id: 'account-deactivated', category: 'account', name: 'Account deactivation', module: 'categories/accountLifecycleEmails.ts', status: 'ready', design: 'calm informational' },
  { id: 'account-deleted', category: 'account', name: 'Account deletion confirmation', module: 'categories/accountLifecycleEmails.ts', status: 'ready', design: 'security panel' },
  { id: 'suspicious-login', category: 'security', name: 'Suspicious login alert', module: 'categories/accountLifecycleEmails.ts', status: 'ready', design: 'security panel' },

  // Live — social / groups / family
  { id: 'friend-request', category: 'social', name: 'New friend request', module: 'friendRequestEmail.ts', status: 'live', design: 'profile activity card' },
  { id: 'friend-accepted', category: 'social', name: 'Friend request accepted', module: 'friendRequestEmail.ts', status: 'live', design: 'profile activity card' },
  { id: 'group-invite', category: 'social', name: 'Group invitation', module: 'groupInviteEmail.ts', status: 'live', design: 'activity card' },
  { id: 'group-join-request', category: 'social', name: 'Group join request', module: 'groupMembershipEmail.ts', status: 'live', design: 'activity card' },
  { id: 'group-approved', category: 'social', name: 'Group invitation / request approved', module: 'groupMembershipEmail.ts', status: 'live', design: 'activity card' },
  { id: 'group-rejected', category: 'social', name: 'Group request rejected', module: 'groupMembershipEmail.ts', status: 'live', design: 'activity card' },
  { id: 'family-child-16', category: 'family', name: 'Child turned 16+', module: 'familyParentalEmail.ts', status: 'live', design: 'calm family' },
  { id: 'family-verify', category: 'family', name: 'Family connection verification', module: 'familyParentalEmail.ts', status: 'live', design: 'calm family' },

  // Live — feed
  { id: 'post-created-friend', category: 'engagement', name: 'Friend shared a post', module: 'postCreatedEmail.ts', status: 'live', design: 'content preview' },
  { id: 'post-created-author', category: 'engagement', name: 'Your post is live', module: 'postCreatedEmail.ts', status: 'ready', design: 'content preview' },

  // Ready — engagement / messaging / youth / hub
  { id: 'post-liked', category: 'engagement', name: 'Someone liked your post', module: 'categories/engagementEmails.ts', status: 'ready', design: 'content preview' },
  { id: 'post-commented', category: 'engagement', name: 'Someone commented', module: 'categories/engagementEmails.ts', status: 'ready', design: 'content preview' },
  { id: 'weekly-summary', category: 'engagement', name: 'Weekly engagement summary', module: 'categories/engagementEmails.ts', status: 'ready', design: 'editorial summary' },
  { id: 'new-message', category: 'messaging', name: 'New message notification', module: 'categories/messagingEmails.ts', status: 'ready', design: 'compact privacy-safe' },
  { id: 'unread-reminder', category: 'messaging', name: 'Unread message reminder', module: 'categories/messagingEmails.ts', status: 'ready', design: 'compact privacy-safe' },
  { id: 'missed-call', category: 'messaging', name: 'Missed call notification', module: 'categories/messagingEmails.ts', status: 'ready', design: 'compact privacy-safe' },
  { id: 'youth-welcome', category: 'youth', name: 'Youth Leadership welcome', module: 'categories/youthLeadershipEmails.ts', status: 'live', design: 'encouraging editorial' },
  { id: 'youth-application', category: 'youth', name: 'Application received / decision', module: 'categories/youthLeadershipEmails.ts', status: 'live', design: 'encouraging editorial' },
  { id: 'youth-mentorship', category: 'youth', name: 'Mentorship invitation / assigned', module: 'categories/youthLeadershipEmails.ts', status: 'live', design: 'encouraging editorial' },
  { id: 'hub-connection', category: 'globalHub', name: 'Business connection / partnership request', module: 'categories/globalHubEmails.ts', status: 'live', design: 'professional corporate' },
  { id: 'hub-announcement', category: 'globalHub', name: 'Global Partnership announcement', module: 'categories/globalHubEmails.ts', status: 'live', design: 'professional corporate' },
  { id: 'hub-profile', category: 'globalHub', name: 'Business profile approval', module: 'categories/globalHubEmails.ts', status: 'live', design: 'professional corporate' },

  // Live — marketplace / moderation / marketing
  { id: 'order-confirmation', category: 'marketplace', name: 'Order confirmation', module: 'orderConfirmationEmail.ts', status: 'live', design: 'structured listing' },
  { id: 'order-notification', category: 'marketplace', name: 'Seller new order', module: 'orderNotificationEmail.ts', status: 'live', design: 'structured listing' },
  { id: 'order-status', category: 'marketplace', name: 'Order status change', module: 'orderStatusChangeEmail.ts', status: 'live', design: 'structured listing' },
  { id: 'payment-status', category: 'marketplace', name: 'Payment status', module: 'paymentStatusEmail.ts', status: 'live', design: 'structured listing' },
  { id: 'refund', category: 'marketplace', name: 'Refund initiated / completed', module: 'orderRefundEmail.ts', status: 'live', design: 'structured listing' },
  { id: 'seller-payout', category: 'marketplace', name: 'Seller payout', module: 'sellerPayoutEmail.ts', status: 'live', design: 'structured listing' },
  { id: 'review', category: 'marketplace', name: 'Review request / received', module: 'reviewEmail.ts', status: 'live', design: 'structured listing' },
  { id: 'report-received', category: 'moderation', name: 'Report received (admin)', module: 'reportReceivedEmail.ts', status: 'live', design: 'moderation' },
  { id: 'account-suspended', category: 'moderation', name: 'Account suspended', module: 'accountModerationEmail.ts', status: 'live', design: 'security panel' },
  { id: 'account-reactivated', category: 'moderation', name: 'Account reactivated', module: 'accountModerationEmail.ts', status: 'live', design: 'security panel' },
  { id: 'announcement', category: 'marketing', name: 'Platform announcement', module: 'announcementEmail.ts', status: 'live', design: 'marketing (unsubscribe)' },
]

export function listLiveEmails(): EmailInventoryEntry[] {
  return EMAIL_INVENTORY.filter((e) => e.status === 'live')
}

export function listReadyEmails(): EmailInventoryEntry[] {
  return EMAIL_INVENTORY.filter((e) => e.status === 'ready')
}
