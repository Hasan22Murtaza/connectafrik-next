'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  Briefcase,
  Building2,
  Calendar,
  ChartLine,
  FileText,
  Globe,
  Landmark,
  LayoutDashboard,
  Link2,
  MapPin,
  Search,
  ShieldCheck,
  Target,
  TrendingUp,
} from '@/shared/icons'
import {
  GSCH_NAV_GROUPS,
  isGschNavActive,
  type GschNavItem,
} from '@/features/gsch/constants/nav'

function gschNavTourKey(href: string) {
  if (href === '/global-hub') return 'home'
  if (href.startsWith('/global-hub/sectors')) return 'sectors'
  return href.replace('/global-hub/', '').split('/')[0] || 'home'
}

const ICONS: Record<string, typeof Globe> = {
  '/global-hub': LayoutDashboard,
  '/global-hub/discover': Search,
  '/global-hub/sectors': Globe,
  '/global-hub/organization': Building2,
  '/global-hub/verification': ShieldCheck,
  '/global-hub/cities': MapPin,
  '/global-hub/matching': Target,
  '/global-hub/partnerships': Link2,
  '/global-hub/agreements': FileText,
  '/global-hub/events': Calendar,
  '/global-hub/opportunities': Briefcase,
  '/global-hub/investment': TrendingUp,
  '/global-hub/business': Landmark,
  '/global-hub/analytics': ChartLine,
  '/chat': Globe,
}

function NavLink({
  item,
  pathname,
  search,
}: {
  item: GschNavItem
  pathname: string
  search: string
}) {
  const active = isGschNavActive(pathname, item, search)
  const basePath = item.href.split('?')[0]
  const Icon = ICONS[basePath] ?? Globe

  return (
    <Link
      href={item.href}
      data-tour={`gsch-nav-${gschNavTourKey(basePath)}`}
      aria-current={active ? 'page' : undefined}
      className={`group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors duration-200 ${
        active
          ? 'bg-surface-secondary font-medium text-content'
          : 'text-content-secondary hover:bg-surface-secondary hover:text-content'
      }`}
    >
      <span className="flex h-4 w-4 shrink-0 items-center justify-center">
        <Icon
          className={`h-4 w-4 shrink-0 transition-colors ${
            active
              ? 'text-content'
              : 'text-content-secondary group-hover:text-content'
          }`}
          strokeWidth={1.75}
        />
      </span>
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.comingSoon ? (
        <span className="shrink-0 rounded-md border border-border/70 bg-surface-secondary px-1.5 py-0.5 text-[10px] font-medium text-content-tertiary">
          Soon
        </span>
      ) : null}
    </Link>
  )
}

export function GschSidebar() {
  const pathname = usePathname() || ''
  const searchParams = useSearchParams()
  const search = searchParams?.toString() ? `?${searchParams.toString()}` : ''

  return (
    <aside className="h-full w-full min-w-0 shrink-0 overflow-x-hidden px-3 py-4 md:w-56 lg:w-60">
      <div className="mb-4 px-2.5">
        <h2 className="text-[15px] font-semibold leading-tight tracking-tight text-content">
          Global Partnership
        </h2>
      </div>

      <nav className="space-y-5" aria-label="Global Sister Cities sections">
        {GSCH_NAV_GROUPS.map((group) => (
          <div key={group.id}>
            <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-content-tertiary">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={`${item.href}-${item.label}`}
                  item={item}
                  pathname={pathname}
                  search={search}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  )
}
