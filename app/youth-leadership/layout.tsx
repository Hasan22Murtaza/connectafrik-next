import { YouthLeadershipShell } from '@/features/youth-leadership/components/YouthLeadershipShell'
import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Youth Leadership')

export default function YouthLeadershipLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="relative min-h-screen bg-background">
      <YouthLeadershipShell>{children}</YouthLeadershipShell>
    </div>
  )
}
