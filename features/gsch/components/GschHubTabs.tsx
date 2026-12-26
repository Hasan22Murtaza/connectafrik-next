'use client'

export type GschHubTab = {
  id: string
  label: string
}

export default function GschHubTabs({
  tabs,
  activeId,
  onChange,
  'aria-label': ariaLabel = 'Section views',
}: {
  tabs: GschHubTab[]
  activeId: string
  onChange: (id: string) => void
  'aria-label'?: string
}) {
  return (
    <div
      className="inline-flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-border-subtle bg-surface p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="tablist"
      aria-label={ariaLabel}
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
                ? 'whitespace-nowrap rounded-lg bg-surface-secondary px-3.5 py-1.5 text-sm font-semibold text-content'
                : 'whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm font-medium text-content-secondary transition hover:bg-surface-secondary/70 hover:text-content'
            }
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
