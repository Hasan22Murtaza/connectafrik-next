import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Open CribsTalk')

export default function OpenLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
