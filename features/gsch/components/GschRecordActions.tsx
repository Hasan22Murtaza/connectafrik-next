'use client'

/** Compact action row for inbound requests / applications / submissions. */
export default function GschRecordActions({
  children,
}: {
  children: React.ReactNode
}) {
  if (!children) return null
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
      {children}
    </div>
  )
}

export function isOpenRecordStatus(status: string) {
  return ['submitted', 'pending', 'under_review', 'open'].includes(status)
}
