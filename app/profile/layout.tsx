import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Profile')

export default function ProfileLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
