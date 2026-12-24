import { getSitemapEntries, sitemapUrlsetXmlFromEntries } from '@/lib/seo/sitemap-data'

export const revalidate = 300

type RouteProps = {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, { params }: RouteProps) {
  const { id } = await params
  const entries = await getSitemapEntries(id)
  const xml = sitemapUrlsetXmlFromEntries(entries)
  if (!entries.length && id.replace(/\.xml$/i, '') !== 'static') {
    return new Response(xml, {
      status: 404,
      headers: { 'Content-Type': 'application/xml; charset=utf-8' },
    })
  }

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  })
}
