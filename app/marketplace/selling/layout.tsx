import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Selling')

export default function MarketplaceSellingLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
