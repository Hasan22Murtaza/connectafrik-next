import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Checkout')

export default function MarketplaceCheckoutLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
