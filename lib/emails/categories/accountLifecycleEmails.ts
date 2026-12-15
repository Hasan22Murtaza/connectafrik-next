/**
 * Additional account / authentication lifecycle builders.
 * Complements live welcome, OTP, password-changed, and login-alert templates.
 */
import { composeMinimalAuth, composeEditorial } from '../composeTransactional'
import { escapeHtml } from '../utils'

export function getAccountEmailUpdatedHtml(options: {
  recipientName: string
  newEmail: string
  actionUrl: string
}): string {
  return composeMinimalAuth({
    headline: 'Account email updated',
    lead: `Hi ${escapeHtml(options.recipientName)}, the email on your CribsTalk account was changed to ${escapeHtml(options.newEmail)}.`,
    notice: {
      eyebrow: 'Didn’t make this change?',
      body: 'If this wasn’t you, secure your account immediately and contact support.',
      variant: 'warn',
    },
    buttonHref: options.actionUrl,
    buttonLabel: 'Review account security',
    signOff: 'Stay safe,',
  })
}

export function getAccountDeactivationEmailHtml(options: {
  recipientName: string
  actionUrl: string
}): string {
  return composeEditorial({
    headline: 'Account deactivated',
    lead: `Hi ${escapeHtml(options.recipientName)}, your CribsTalk account has been deactivated.`,
    cardEyebrow: 'What this means',
    cardBody:
      'You won’t receive most notifications while the account is inactive. You can reactivate from settings if this was temporary.',
    buttonHref: options.actionUrl,
    buttonLabel: 'Account settings',
    signOff: 'We’re here if you need us,',
    variant: 'info',
  })
}

export function getAccountDeletionConfirmationEmailHtml(options: {
  recipientName: string
  actionUrl: string
}): string {
  return composeEditorial({
    headline: 'Account deletion confirmed',
    lead: `Hi ${escapeHtml(options.recipientName)}, we’ve confirmed the deletion request for your CribsTalk account.`,
    cardEyebrow: 'Important',
    cardBody:
      'Once deletion completes, your profile and associated content are removed according to our retention policy.',
    buttonHref: options.actionUrl,
    buttonLabel: 'Learn more',
    signOff: 'Thank you for being part of CribsTalk,',
    variant: 'warn',
  })
}

export function getSuspiciousLoginAlertEmailHtml(options: {
  recipientName: string
  deviceLabel: string
  actionUrl: string
}): string {
  return composeMinimalAuth({
    headline: 'Suspicious sign-in attempt',
    lead: `Hi ${escapeHtml(options.recipientName)}, we blocked or flagged unusual activity on your account (${escapeHtml(options.deviceLabel)}).`,
    notice: {
      eyebrow: 'Recommended',
      body: 'Change your password, review active sessions, and enable two-factor authentication if you haven’t already.',
      variant: 'danger',
    },
    buttonHref: options.actionUrl,
    buttonLabel: 'Secure my account',
    signOff: 'Stay safe,',
  })
}
