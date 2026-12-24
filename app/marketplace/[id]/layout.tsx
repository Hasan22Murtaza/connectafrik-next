import type { Metadata } from 'next'
import { JsonLd } from '@/components/seo/JsonLd'
import {
  generateJsonLd,
  getNoIndexMetadata,
  getProductMetadata,
  getProductSeoData,
  getProductSeoInput,
  isIndexableProduct,
} from '@/lib/seo'

type LayoutProps = {
  children: React.ReactNode
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { id } = await params
  const product = await getProductSeoData(id)
  if (!product) return getNoIndexMetadata('TradeHub listing')
  return getProductMetadata(product)
}

export default async function MarketplaceListingLayout({ children, params }: LayoutProps) {
  const { id } = await params
  const product = await getProductSeoData(id)
  const jsonLd =
    product && isIndexableProduct(product) ? generateJsonLd(getProductSeoInput(product)) : null

  return (
    <>
      {jsonLd && <JsonLd data={jsonLd} />}
      {children}
    </>
  )
}
