import type { Metadata } from 'next'
import { JsonLd } from '@/components/seo/JsonLd'
import {
  generateJsonLd,
  getNoIndexMetadata,
  getProfileMetadata,
  getProfileSeoData,
  getProfileSeoInput,
  isIndexableProfile,
} from '@/lib/seo'

type LayoutProps = {
  children: React.ReactNode
  params: Promise<{ username: string }>
}

export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { username } = await params
  const profile = await getProfileSeoData(username)
  if (!profile) return getNoIndexMetadata('Profile')
  return getProfileMetadata(profile)
}

export default async function UserProfileLayout({ children, params }: LayoutProps) {
  const { username } = await params
  const profile = await getProfileSeoData(username)
  const jsonLd =
    profile && isIndexableProfile(profile) ? generateJsonLd(getProfileSeoInput(profile)) : null

  return (
    <>
      {jsonLd && <JsonLd data={jsonLd} />}
      {children}
    </>
  )
}
