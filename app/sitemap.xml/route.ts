import { sitemapIndexXml } from '@/lib/seo/sitemap-data'

export const revalidate = 300

export async function GET() {
  const xml = await sitemapIndexXml()
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  })
}
