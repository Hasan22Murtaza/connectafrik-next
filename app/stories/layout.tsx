import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Stories')

export default function StoriesLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
