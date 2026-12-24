import { getNoIndexMetadata } from '@/lib/seo'

export const metadata = getNoIndexMetadata('Settings')

export default function SettingsLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return children
}
