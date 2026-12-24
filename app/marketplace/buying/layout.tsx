import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Buying')

export default function MarketplaceBuyingLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
