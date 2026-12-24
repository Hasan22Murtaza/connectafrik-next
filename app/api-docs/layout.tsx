import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('API docs')

export default function ApiDocsLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
