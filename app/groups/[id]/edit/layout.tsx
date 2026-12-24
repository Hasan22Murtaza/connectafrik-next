import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Edit group')

export default function EditGroupLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
