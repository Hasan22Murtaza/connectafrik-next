import type { Metadata } from 'next'
import PostDetailClient from './PostDetailClient'
import { Breadcrumbs } from '@/components/seo/Breadcrumbs'
import { JsonLd } from '@/components/seo/JsonLd'
import {
  generateJsonLd,
  getNoIndexMetadata,
  getPostMetadata,
  getPostSeoData,
  getPostSeoInput,
  isPublicPostVisibility,
} from '@/lib/seo'

export const revalidate = 300

type PageProps = {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params
  const post = await getPostSeoData(id)
  if (!post) return getNoIndexMetadata('Post')
  return getPostMetadata(post)
}

export default async function PostPage({ params }: PageProps) {
  const { id } = await params
  const post = await getPostSeoData(id)
  const seo = post ? getPostSeoInput(post) : null
  const jsonLd =
    seo && post && isPublicPostVisibility(post.visibility ?? post.author?.post_visibility)
      ? generateJsonLd(seo)
      : null

  return (
    <>
      {jsonLd && <JsonLd data={jsonLd} />}
      {seo && (
        <div className="sr-only">
          {seo.breadcrumbs && <Breadcrumbs items={seo.breadcrumbs} />}
          <h1>{seo.title}</h1>
          {seo.description ? <p>{seo.description}</p> : null}
        </div>
      )}
      <PostDetailClient />
    </>
  )
}
