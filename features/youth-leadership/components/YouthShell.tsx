'use client'

import YouthHubTabs, { type YouthHubTab } from './YouthHubTabs'
import { YOUTH_PAGE_SHELL } from '@/features/youth-leadership/constants/nav'

export default function YouthShell({
  children,
  title,
  subtitle,
  actions,
  tabs,
  activeTab,
  onTabChange,
}: {
  children: React.ReactNode
  title?: React.ReactNode
  subtitle?: React.ReactNode
  actions?: React.ReactNode
  showSafetyBadge?: boolean
  tabs?: YouthHubTab[]
  activeTab?: string
  onTabChange?: (id: string) => void
}) {
  return (
    <div className={YOUTH_PAGE_SHELL} data-tour="youth-page">
      <div className="mb-5 space-y-5 sm:mb-7" data-tour="youth-page-header">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              {title ? (
                <h1 className="text-2xl font-semibold tracking-tight text-content sm:text-3xl">
                  {title}
                </h1>
              ) : null}
            </div>
            {subtitle ? (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-content-secondary sm:text-base">
                {subtitle}
              </p>
            ) : null}
          </div>

          {actions ? (
            <div
              className="flex flex-wrap items-center gap-2 sm:shrink-0"
              data-tour="youth-primary-cta"
            >
              {actions}
            </div>
          ) : null}
        </div>

        {tabs && activeTab && onTabChange ? (
          <div data-tour="youth-tabs">
            <YouthHubTabs tabs={tabs} activeId={activeTab} onChange={onTabChange} />
          </div>
        ) : null}
      </div>

      <div data-tour="youth-results">{children}</div>
    </div>
  )
}
