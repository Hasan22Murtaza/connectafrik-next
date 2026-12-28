export type YouthNavItem = {
  href: string
  label: string
  /** Extra path prefixes that keep this nav item active (e.g. detail routes). */
  match?: string[]
}

export function isYouthNavActive(pathname: string, item: YouthNavItem) {
  if (item.match?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return true
  }
  if (item.href === '/youth-leadership') {
    return pathname === item.href
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}

export const YOUTH_NAV_ITEMS: YouthNavItem[] = [
  {
    href: '/youth-leadership',
    label: 'Programs',
    match: ['/youth-leadership/programs'],
  },
  {
    href: '/youth-leadership/community',
    label: 'Community',
    match: ['/youth-leadership/projects', '/youth-leadership/events'],
  },
  { href: '/youth-leadership/mentorship', label: 'Mentorship' },
  {
    href: '/youth-leadership/progress',
    label: 'Progress',
    match: ['/youth-leadership/dashboard', '/youth-leadership/achievements'],
  },
  { href: '/youth-leadership/organization', label: 'Organization' },
  { href: '/youth-leadership/guardian', label: 'Guardian' },
]

export const YOUTH_PROGRAMS_TABS = [
  { id: 'discover', label: 'Discover' },
  { id: 'enrolled', label: 'Enrolled' },
  { id: 'applications', label: 'Applications' },
] as const

export const YOUTH_COMMUNITY_TABS = [
  { id: 'projects', label: 'Projects' },
  { id: 'events', label: 'Events' },
] as const

export const YOUTH_PROGRESS_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'achievements', label: 'Achievements' },
] as const

export const YOUTH_MENTORSHIP_TABS = [
  { id: 'mentors', label: 'Find mentors' },
  { id: 'matches', label: 'My matches' },
] as const

export const YOUTH_ORGANIZATION_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'programs', label: 'Programs' },
  { id: 'projects', label: 'Projects' },
  { id: 'applications', label: 'Applications' },
] as const

export const YOUTH_GUARDIAN_TABS = [
  { id: 'applications', label: 'Applications' },
  { id: 'mentorships', label: 'Mentorships' },
] as const

export const YOUTH_PAGE_SHELL =
  'mx-auto w-full max-w-7xl px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8'

export const YOUTH_CARD =
  'rounded-2xl border border-border bg-surface p-4 sm:p-5'

export const YOUTH_CARD_INTERACTIVE =
  'rounded-2xl border border-border bg-surface p-4 transition-colors sm:p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30'

export const YOUTH_SECTION_TITLE =
  'text-base font-semibold tracking-tight text-content sm:text-lg'

export const YOUTH_MUTED = 'text-sm text-content-secondary'

export const YOUTH_CHIP =
  'inline-flex items-center rounded-full bg-surface-secondary px-2.5 py-1 text-xs text-content-secondary'

export const YOUTH_SELECT =
  'rounded-lg border border-border bg-surface px-3 py-2 text-sm text-content outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20'
