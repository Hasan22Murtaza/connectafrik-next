import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Disputes')

export default function MarketplaceDisputesLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
