import { GschShell } from '@/features/gsch/components/GschShell'
import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Global Hub')

export default function GlobalHubLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="relative min-h-screen bg-background">
      <GschShell>{children}</GschShell>
    </div>
  )
}
