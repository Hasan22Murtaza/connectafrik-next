export type GschNavItem = {
  href: string
  label: string
  match?: string[]
  comingSoon?: boolean
  external?: boolean
}

export type GschNavGroup = {
  id: string
  label: string
  items: GschNavItem[]
}

export function isGschNavActive(
  pathname: string,
  item: GschNavItem,
  search = ''
) {
  if (item.external) return false
  if (item.comingSoon) {
    if (!pathname.startsWith('/global-hub/coming-soon')) return false
    const module = new URL(item.href, 'http://local').searchParams.get('m')
    return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('m') ===
      module
  }
  if (item.match?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return true
  }
  if (item.href === '/global-hub') {
    return pathname === item.href
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}

export const GSCH_NAV_GROUPS: GschNavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { href: '/global-hub', label: 'Dashboard' },
      { href: '/global-hub/discover', label: 'Discover' },
    ],
  },
  {
    id: 'organization',
    label: 'Organization',
    items: [
      { href: '/global-hub/organization', label: 'Organization' },
      { href: '/global-hub/verification', label: 'Verification' },
      {
        href: '/global-hub/cities',
        label: 'Cities',
        match: ['/global-hub/cities'],
      },
    ],
  },
  {
    id: 'collaboration',
    label: 'Collaboration',
    items: [
      {
        href: '/global-hub/matching',
        label: 'Matching',
        match: ['/global-hub/matching'],
      },
      {
        href: '/global-hub/partnerships',
        label: 'Partnerships',
        match: ['/global-hub/partnerships'],
      },
      {
        href: '/global-hub/agreements',
        label: 'Agreements',
        match: ['/global-hub/agreements'],
      },
      {
        href: '/global-hub/events',
        label: 'Events',
        match: ['/global-hub/events'],
      },
    ],
  },
  {
    id: 'marketplace',
    label: 'Marketplace',
    items: [
      {
        href: '/global-hub/opportunities',
        label: 'Opportunities',
        match: ['/global-hub/opportunities'],
      },
      {
        href: '/global-hub/investment',
        label: 'Investment',
        match: ['/global-hub/investment'],
      },
      {
        href: '/global-hub/business',
        label: 'Business',
        match: ['/global-hub/business'],
      },
    ],
  },
  {
    id: 'sectors',
    label: 'Industry',
    items: [
      {
        href: '/global-hub/sectors',
        label: 'Industry',
        match: ['/global-hub/sectors'],
      },
    ],
  },
]

/** Flat list derived from groups — keeps existing consumers working. */
export const GSCH_NAV_ITEMS: GschNavItem[] = GSCH_NAV_GROUPS.flatMap(
  (group) => group.items
)

export const GSCH_PHASE1_NAV = GSCH_NAV_ITEMS.filter(
  (item) => !item.comingSoon || item.external
)

export const GSCH_LIVE_NAV = GSCH_NAV_ITEMS.filter((item) => !item.comingSoon)
