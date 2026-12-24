import { getMarketplaceMetadata } from '@/lib/seo'

export const metadata = getMarketplaceMetadata()

export default function MarketplaceLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
