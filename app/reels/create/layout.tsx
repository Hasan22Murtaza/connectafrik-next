import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Create reel')

export default function CreateReelLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
