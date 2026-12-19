/**
 * Static CribsTalk platform knowledge for the AI assistant.
 * Keep this accurate: only document features that exist in the product.
 * Update when product routes or capabilities change.
 */

export type KnowledgeSection = {
  id: string
  title: string
  content: string
}

export const CRIBSTALK_KNOWLEDGE: KnowledgeSection[] = [
  {
    id: 'overview',
    title: 'What is CribsTalk',
    content: `
CribsTalk is a social platform for creating, connecting, and discovering.
Main areas in the left navigation: Feed, Reels, Friends, Groups, Messages, Calls,
TradeHub (marketplace), Youth Leadership, Global Partnership (Global Hub), and Saved.
Help and safety:
- Help Center (/help)
- Safety Center (/safety)
- Report (/report)
- Contact (/contact)
- Support email: support@cribstalk.com
`.trim(),
  },
  {
    id: 'getting-started',
    title: 'Getting started',
    content: `
To get started on CribsTalk:
1. Create an account — select Join on the home page, or go to Sign up (/signup).
2. Set up your profile — open your profile from the header/profile menu and add your details.
3. Find people — go to Friends (/friends) to search and send friend requests.
4. Explore the Feed (/feed) — browse posts, or create your first post from the composer.
5. Check privacy settings — visit Privacy (/profile?tab=privacy) to choose who can see your profile, posts, comments, and messages.

Once you're in, the left navigation also covers Reels (/reels), Groups (/groups), Messages (/chat), TradeHub (/marketplace), and more.

Useful links:
- Sign up / Join: /signup
- Friends: /friends
- Feed: /feed
- Privacy settings: /profile?tab=privacy
- Help Center: /help
- Contact: /contact
- Support email: support@cribstalk.com
`.trim(),
  },
  {
    id: 'accounts',
    title: 'Account registration and authentication',
    content: `
- Create an account from Join on the home page, or Sign up (/signup).
- Sign in with your account credentials. Password reset: /forgot-password.
- Close or delete an account: /delete-account.
- Profile and account settings are available from your profile and settings areas.
- Support: support@cribstalk.com or Contact (/contact).
`.trim(),
  },
  {
    id: 'profiles-settings',
    title: 'Profiles and settings',
    content: `
- Open your profile from the header/profile menu to view and edit profile details.
- Privacy controls: /profile?tab=privacy — update who can see your profile, posts, comments, and messages.
- Theme (light/dark) and other preferences are available in settings.
- Notification preferences can be managed from settings / notification areas.
`.trim(),
  },
  {
    id: 'feed-posts',
    title: 'Feed and posts',
    content: `
- Feed is at /feed. Create a post from the create-post composer on the feed.
- When creating or editing a post, choose a category: General, Politics, Culture, Religion, or Social Issues. General is the default.
- Posts can include text and media depending on what the composer supports.
- Interact with posts: like, comment, share, save.
- Edit or delete your own posts from the post menu when available.
- Report a post: open the post menu and choose Report, or use /report.
- Saved posts: /saved.
`.trim(),
  },
  {
    id: 'stories-reels',
    title: 'Stories and reels',
    content: `
- Stories appear in the stories bar on the feed. Create a story from the stories UI (add story).
- View stories by tapping a user's story circle; react or reply where supported.
- Reels are at /reels. Browse For You / Following feeds; explore categories at /reels/explore.
- Create a reel at /reels/create. Reels support title, description, tags, and video upload within product limits.
`.trim(),
  },
  {
    id: 'friends-groups',
    title: 'Friends and groups',
    content: `
- Friends: /friends — find people, send/accept friend requests, manage friendships.
- Groups: /groups — browse, join, or create groups and participate in group posts/discussions.
- Friend and group interactions follow privacy and community rules.
`.trim(),
  },
  {
    id: 'messaging-calls',
    title: 'Messaging and calls',
    content: `
- Messages: /chat — open threads, send text and media, use chat features available in the product.
- Some conversations may use end-to-end encryption (E2EE). The assistant cannot read E2EE message contents unless the user explicitly pastes text they choose to share.
- Calls: /calls — place or receive voice/video calls using the in-app calling experience.
- During active calls, use the call UI; do not rely on the AI assistant for call controls mid-call.
`.trim(),
  },
  {
    id: 'privacy-security',
    title: 'Privacy and security',
    content: `
- Privacy settings: /profile?tab=privacy.
- Safety Center: /safety — reporting, youth safety, parents/guardians resources.
- Report concerns: /report. Emergency safety contact: /emergency-report (CribsTalk is not emergency services).
- Child safety: /child-safety. Youth safety: /youth-safety. Parents: /parents.
- Community standards and terms are on the legal pages (Terms, Privacy Policy, Community Standards).
`.trim(),
  },
  {
    id: 'family',
    title: 'Family Circle and parental controls',
    content: `
- Family Circle (Family & Parental Controls): /family-circle.
- Parents/guardians can connect family accounts, view a Family Dashboard (account status, screen time, friends/communities activity, safety alerts), and manage parental controls where enabled.
- Controls may include contact approval, messaging/calling/groups/marketplace limits, profile visibility, content filters, screen-time limits, and allowed/bedtime windows.
- Family Circle does not let parents read private or end-to-end encrypted message contents.
- Related resources: /parents, /youth-safety, Safety Center (/safety), parent reporting (/parents/report).
- Parental restrictions may limit certain actions; users see product messages when restricted.
`.trim(),
  },
  {
    id: 'youth-leadership',
    title: 'Youth Leadership',
    content: `
- Youth Leadership hub: /youth-leadership.
- Browse programs, apply where applications are open, and manage youth leadership activities in that section.
- Follow on-screen program and application steps inside Youth Leadership.
`.trim(),
  },
  {
    id: 'global-hub',
    title: 'Global Hub (Global Partnership)',
    content: `
- Global Partnership / Global Hub: /global-hub.
- Explore cities, sectors, opportunities, partnerships, and business centre features as available in the hub UI.
- Matching and opportunities pages live under /global-hub (for example opportunities and matching routes).
- Follow the in-hub panels and onboarding tours for step-by-step guidance.
`.trim(),
  },
  {
    id: 'tradehub',
    title: 'TradeHub (marketplace)',
    content: `
- TradeHub is the marketplace at /marketplace.
- Browse and search listings, view product details, and purchase through the marketplace flow.
- Sellers can manage listings and seller tools under marketplace selling areas (for example /marketplace/selling).
- Orders: /my-orders. Report a listing via marketplace report flows or /marketplace/report when available.
- Payments and payouts use the marketplace's configured payment providers (for example Stripe Connect for sellers where enabled).
`.trim(),
  },
  {
    id: 'notifications',
    title: 'Notifications',
    content: `
- In-app notifications are available from the notifications area (/notifications) and header notification UI.
- Push notifications may be enabled in the browser or app when permission is granted.
- Manage notification-related preferences from settings where available.
`.trim(),
  },
  {
    id: 'reporting-moderation',
    title: 'Reporting and moderation',
    content: `
- Report posts, profiles, messages, groups, or listings from the item menu (Report) or /report.
- Appeals: /appeals. Safety reporting portal: /safety/report.
- Emails: support@cribstalk.com, safety@cribstalk.com for safety issues.
- Moderators may remove content or restrict accounts under Community Standards.
`.trim(),
  },
]

/** Flattened knowledge text injected into the system prompt. */
export function getCribsTalkKnowledgeText(): string {
  return CRIBSTALK_KNOWLEDGE.map(
    (section) => `## ${section.title}\n${section.content}`
  ).join('\n\n')
}
