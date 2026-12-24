import type { MetadataRoute } from 'next'
import { legalPaths } from '@/features/legal/registry'
import { getCanonicalUrl, seoPaths } from '@/lib/seo/canonical'
import { getSeoSiteUrl, SITEMAP_CHUNK_SIZE } from '@/lib/seo/config'
import {
  countPublicGroupPosts,
  countPublicGroups,
  countPublicProducts,
  countPublicProfiles,
  countPublicReels,
  countPublicPosts,
  listPublicGroupPostsForSitemap,
  listPublicGroupsForSitemap,
  listPublicProductsForSitemap,
  listPublicProfilesForSitemap,
  listPublicReelsForSitemap,
  listPublicPostsForSitemap,
} from '@/lib/seo/queries'

export type SitemapEntry = MetadataRoute.Sitemap[number]

function chunkCount(total: number): number {
  if (total <= 0) return 0
  return Math.ceil(total / SITEMAP_CHUNK_SIZE)
}

function parseId(id: string): { kind: string; page: number } {
  const clean = id.replace(/\.xml$/i, '')
  if (clean === 'static') return { kind: 'static', page: 0 }
  const [kind, pageRaw] = clean.split('-')
  const page = Number.parseInt(pageRaw ?? '0', 10)
  return { kind: kind || 'static', page: Number.isNaN(page) ? 0 : page }
}

export function staticSitemapEntries(): SitemapEntry[] {
  return [
    {
      url: getCanonicalUrl('/'),
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: getCanonicalUrl(seoPaths.marketplace()),
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.8,
    },
    ...[
      { path: '/our-story', changeFrequency: 'monthly' as const, priority: 0.7 },
      { path: '/feedback', changeFrequency: 'yearly' as const, priority: 0.4 },
    ].map(({ path, changeFrequency, priority }) => ({
      url: getCanonicalUrl(path),
      lastModified: new Date(),
      changeFrequency,
      priority,
    })),
    ...legalPaths().map((path) => ({
      url: getCanonicalUrl(path),
      lastModified: new Date('2026-10-20'),
      changeFrequency: 'yearly' as const,
      priority: 0.4,
    })),
  ]
}

export async function listSitemapIds(): Promise<string[]> {
  try {
    const [posts, groups, groupPosts, reels, profiles, products] = await Promise.all([
      countPublicPosts(),
      countPublicGroups(),
      countPublicGroupPosts(),
      countPublicReels(),
      countPublicProfiles(),
      countPublicProducts(),
    ])

    const ids = ['static']
    for (let i = 0; i < chunkCount(posts); i += 1) ids.push(`posts-${i}`)
    for (let i = 0; i < chunkCount(groups); i += 1) ids.push(`groups-${i}`)
    for (let i = 0; i < chunkCount(groupPosts); i += 1) ids.push(`groupposts-${i}`)
    for (let i = 0; i < chunkCount(reels); i += 1) ids.push(`reels-${i}`)
    for (let i = 0; i < chunkCount(profiles); i += 1) ids.push(`profiles-${i}`)
    for (let i = 0; i < chunkCount(products); i += 1) ids.push(`products-${i}`)
    return ids
  } catch (error) {
    console.error('Failed to enumerate sitemaps:', error)
    return ['static']
  }
}

export async function getSitemapEntries(id: string): Promise<SitemapEntry[]> {
  const { kind, page } = parseId(id)
  const offset = page * SITEMAP_CHUNK_SIZE

  try {
    if (kind === 'static') return staticSitemapEntries()

    if (kind === 'posts') {
      const rows = await listPublicPostsForSitemap(offset, SITEMAP_CHUNK_SIZE)
      return rows.map((row) => ({
        url: getCanonicalUrl(seoPaths.post(row.id)),
        lastModified: new Date(row.updated_at || row.created_at),
        changeFrequency: 'weekly',
        priority: 0.8,
      }))
    }

    if (kind === 'groups') {
      const rows = await listPublicGroupsForSitemap(offset, SITEMAP_CHUNK_SIZE)
      return rows.map((row) => ({
        url: getCanonicalUrl(seoPaths.group(row.id)),
        lastModified: new Date(row.updated_at || row.created_at),
        changeFrequency: 'weekly',
        priority: 0.7,
      }))
    }

    if (kind === 'groupposts') {
      const rows = await listPublicGroupPostsForSitemap(offset, SITEMAP_CHUNK_SIZE)
      return rows.map((row) => ({
        url: getCanonicalUrl(seoPaths.groupPost(row.group_id, row.id)),
        lastModified: new Date(row.updated_at || row.created_at),
        changeFrequency: 'weekly',
        priority: 0.6,
      }))
    }

    if (kind === 'reels') {
      const rows = await listPublicReelsForSitemap(offset, SITEMAP_CHUNK_SIZE)
      return rows.map((row) => ({
        url: getCanonicalUrl(seoPaths.reel(row.id)),
        lastModified: new Date(row.updated_at || row.created_at),
        changeFrequency: 'weekly',
        priority: 0.7,
      }))
    }

    if (kind === 'profiles') {
      const rows = await listPublicProfilesForSitemap(offset, SITEMAP_CHUNK_SIZE)
      return rows.map((row) => ({
        url: getCanonicalUrl(seoPaths.profile(row.id)),
        lastModified: new Date(row.updated_at || row.created_at || Date.now()),
        changeFrequency: 'weekly',
        priority: 0.6,
      }))
    }

    if (kind === 'products') {
      const rows = await listPublicProductsForSitemap(offset, SITEMAP_CHUNK_SIZE)
      return rows.map((row) => ({
        url: getCanonicalUrl(seoPaths.listing(row.id)),
        lastModified: new Date(row.updated_at || row.created_at),
        changeFrequency: 'daily',
        priority: 0.7,
      }))
    }
  } catch (error) {
    console.error(`Failed to build sitemap chunk ${id}:`, error)
  }

  return kind === 'static' ? staticSitemapEntries() : []
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export async function sitemapIndexXml(): Promise<string> {
  const ids = await listSitemapIds()
  const site = getSeoSiteUrl()
  const items = ids
    .map((id) => `  <sitemap><loc>${xmlEscape(`${site}/sitemap/${id}.xml`)}</loc></sitemap>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</sitemapindex>\n`
}

export function sitemapUrlsetXmlFromEntries(entries: SitemapEntry[]): string {
  const urls = entries
    .map((entry) => {
      const lastModified =
        entry.lastModified instanceof Date
          ? entry.lastModified.toISOString()
          : entry.lastModified
            ? new Date(entry.lastModified).toISOString()
            : undefined
      return [
        '  <url>',
        `    <loc>${xmlEscape(entry.url)}</loc>`,
        lastModified ? `    <lastmod>${lastModified}</lastmod>` : '',
        entry.changeFrequency ? `    <changefreq>${entry.changeFrequency}</changefreq>` : '',
        typeof entry.priority === 'number' ? `    <priority>${entry.priority}</priority>` : '',
        '  </url>',
      ]
        .filter(Boolean)
        .join('\n')
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

export async function sitemapUrlsetXml(id: string): Promise<string> {
  const entries = await getSitemapEntries(id)
  return sitemapUrlsetXmlFromEntries(entries)
}
