import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Family Circle')

export default function FamilyCircleLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
