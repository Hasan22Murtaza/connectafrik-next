'use client'

export type YouthHubTab = {
  id: string
  label: string
}

export default function YouthHubTabs({
  tabs,
  activeId,
  onChange,
}: {
  tabs: YouthHubTab[]
  activeId: string
  onChange: (id: string) => void
}) {
  return (
    <div
      className="flex flex-wrap gap-1.5 border-b border-border pb-2 sm:gap-2"
      role="tablist"
      aria-label="Section views"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={
              active
                ? 'rounded-lg bg-surface-secondary px-3.5 py-2 text-sm font-semibold text-content'
                : 'rounded-lg px-3.5 py-2 text-sm font-medium text-content-secondary transition-colors hover:bg-surface-secondary/70 hover:text-content'
            }
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
