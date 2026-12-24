import { ReelsShell } from '../ReelsShell'
import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Reels')

export default function ReelsBrowseLayout({ children }: { children: React.ReactNode }) {
  return <ReelsShell>{children}</ReelsShell>
}
