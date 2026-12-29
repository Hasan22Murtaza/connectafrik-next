import type { MetadataRoute } from 'next'
import { legalPaths } from '@/features/legal/registry'
import { getCanonicalUrl, seoPaths } from '@/lib/seo/canonical'
import { SITEMAP_CHUNK_SIZE } from '@/lib/seo/config'
import {
  countPublicGroupPosts,
  countPublicGroups,
  countPublicReels,
  countPublicPosts,
  listPublicGroupPostsForSitemap,
  listPublicGroupsForSitemap,
  listPublicReelsForSitemap,
  listPublicPostsForSitemap,
} from '@/lib/seo/queries'

type SitemapId = string

function chunkCount(total: number): number {
  if (total <= 0) return 0
  return Math.ceil(total / SITEMAP_CHUNK_SIZE)
}

function parseId(id: SitemapId): { kind: string; page: number } {
  if (id === 'static') return { kind: 'static', page: 0 }
  const [kind, pageRaw] = id.split('-')
  const page = Number.parseInt(pageRaw ?? '0', 10)
  return { kind: kind || 'static', page: Number.isNaN(page) ? 0 : page }
}

function staticEntries(): MetadataRoute.Sitemap {
  return [
    {
      url: getCanonicalUrl('/'),
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
    ...[
      { path: '/our-story', changeFrequency: 'monthly' as const, priority: 0.7 },
      { path: '/feedback', changeFrequency: 'yearly' as const, priority: 0.4 },
      { path: '/get-the-app', changeFrequency: 'monthly' as const, priority: 0.6 },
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

export async function generateSitemaps(): Promise<{ id: SitemapId }[]> {
  try {
    const [posts, groups, groupPosts, reels] = await Promise.all([
      countPublicPosts(),
      countPublicGroups(),
      countPublicGroupPosts(),
      countPublicReels(),
    ])

    const ids: { id: SitemapId }[] = [{ id: 'static' }]
    for (let i = 0; i < chunkCount(posts); i += 1) ids.push({ id: `posts-${i}` })
    for (let i = 0; i < chunkCount(groups); i += 1) ids.push({ id: `groups-${i}` })
    for (let i = 0; i < chunkCount(groupPosts); i += 1) ids.push({ id: `groupposts-${i}` })
    for (let i = 0; i < chunkCount(reels); i += 1) ids.push({ id: `reels-${i}` })
    return ids
  } catch (error) {
    console.error('Failed to enumerate sitemaps:', error)
    return [{ id: 'static' }]
  }
}

export default async function sitemap({
  id,
}: {
  id: SitemapId
}): Promise<MetadataRoute.Sitemap> {
  const { kind, page } = parseId(String(id))
  const offset = page * SITEMAP_CHUNK_SIZE

  try {
    if (kind === 'static') return staticEntries()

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
  } catch (error) {
    console.error(`Failed to build sitemap chunk ${id}:`, error)
  }

  return kind === 'static' ? staticEntries() : []
}
