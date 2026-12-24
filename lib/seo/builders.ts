import { seoPaths } from './canonical'
import { getSeoSiteUrl } from './config'
import { getPageMetadata, displayName, truncatePlainText } from './metadata'
import { pickMediaImage } from './openGraph'
import {
  isIndexableGroup,
  isIndexableGroupPost,
  isIndexablePostContent,
  isIndexableProduct,
  isIndexableProfile,
  isIndexableReel,
  isPublicPostVisibility,
} from './robots-policy'
import type {
  PublicGroupPostSeo,
  PublicGroupSeo,
  PublicProductSeo,
  PublicProfileSeo,
  PublicReelSeo,
  PublicPostSeo,
  SeoInput,
} from './types'
import type { Metadata } from 'next'

function authorPath(username: string | null | undefined): string | undefined {
  if (!username) return undefined
  return `/user/${encodeURIComponent(username)}`
}

function getPostHeadline(post: PublicPostSeo): { title: string; description: string; authorName: string } {
  const authorName = displayName(post.author)
  const snippet = truncatePlainText(post.content)
  const headline = snippet
    ? snippet.length > 55
      ? `${snippet.slice(0, 52).trimEnd()}…`
      : snippet
    : `Post by ${authorName}`
  return {
    title: snippet ? `${headline} | ${authorName}` : headline,
    description: snippet || `Post by ${authorName} on CribsTalk.`,
    authorName,
  }
}

export function getPostMetadata(post: PublicPostSeo): Metadata {
  const { title, description, authorName } = getPostHeadline(post)
  const indexable =
    isPublicPostVisibility(post.visibility ?? post.author?.post_visibility) &&
    isIndexablePostContent(post)
  const image = {
    url: `${getSeoSiteUrl()}${seoPaths.post(post.id)}/opengraph-image`,
    alt: title,
    width: 1200,
    height: 630,
  }
  const tags = (post.tags ?? []).filter(Boolean)
  const input: SeoInput = {
    title,
    description,
    path: seoPaths.post(post.id),
    type: 'article',
    indexable,
    keywords: [...tags, post.category].filter(Boolean) as string[],
    image,
    author: {
      name: authorName,
      url: authorPath(post.author?.username),
      image: post.author?.avatar_url,
    },
    publishedTime: post.created_at,
    modifiedTime: post.updated_at || post.created_at,
    section: post.category || 'general',
    tags,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Post', path: seoPaths.post(post.id) },
    ],
    video:
      post.media_type === 'video' && post.media_urls?.[0]
        ? { url: post.media_urls[0] }
        : undefined,
  }
  return getPageMetadata(input)
}

export function getGroupMetadata(group: PublicGroupSeo): Metadata {
  const indexable = isIndexableGroup(group)
  const description =
    truncatePlainText(group.description) ||
    `${group.name} is a ${group.is_public ? 'public' : 'private'} CribsTalk group${group.category ? ` about ${group.category}` : ''}.`
  const image = group.banner_url
    ? { url: group.banner_url, alt: group.name }
    : group.avatar_url
      ? { url: group.avatar_url, alt: group.name }
      : null
  return getPageMetadata({
    title: group.name,
    description,
    path: seoPaths.group(group.id),
    type: 'group',
    indexable,
    keywords: [...(group.tags ?? []), group.category, group.location].filter(Boolean) as string[],
    image,
    publishedTime: group.created_at,
    modifiedTime: group.updated_at || group.created_at,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: group.name, path: seoPaths.group(group.id) },
    ],
  })
}

export function getGroupPostMetadata(post: PublicGroupPostSeo): Metadata {
  const indexable = isIndexableGroupPost(post)
  const authorName = displayName(post.author)
  const headline = truncatePlainText(post.title, 70) || truncatePlainText(post.content, 70) || 'Group post'
  const description =
    truncatePlainText(post.content) ||
    `${headline} in ${post.group.name} on CribsTalk`
  return getPageMetadata({
    title: `${headline} | ${post.group.name}`,
    description,
    path: seoPaths.groupPost(post.group_id, post.id),
    type: 'groupPost',
    indexable,
    keywords: [post.group.category, post.post_type].filter(Boolean) as string[],
    image: pickMediaImage(post.media_urls) ?? (post.group.banner_url ? { url: post.group.banner_url } : null),
    author: {
      name: authorName,
      url: authorPath(post.author?.username),
    },
    publishedTime: post.created_at,
    modifiedTime: post.updated_at || post.created_at,
    section: post.group.name,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: post.group.name, path: seoPaths.group(post.group_id) },
      { name: headline, path: seoPaths.groupPost(post.group_id, post.id) },
    ],
  })
}

export function getReelMetadata(reel: PublicReelSeo): Metadata {
  const indexable = isIndexableReel(reel)
  const authorName = displayName(reel.author)
  const title = truncatePlainText(reel.title, 70) || `Reel by ${authorName}`
  const description =
    truncatePlainText(reel.description) ||
    `${title} - a CribsTalk reel by ${authorName}`
  return getPageMetadata({
    title,
    description,
    path: seoPaths.reel(reel.id),
    type: 'reel',
    indexable,
    keywords: [...(reel.tags ?? []), reel.category].filter(Boolean) as string[],
    image: reel.thumbnail_url ? { url: reel.thumbnail_url, alt: title } : null,
    author: {
      name: authorName,
      url: authorPath(reel.author?.username),
    },
    publishedTime: reel.created_at,
    modifiedTime: reel.updated_at || reel.created_at,
    section: reel.category || undefined,
    tags: reel.tags ?? undefined,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: title, path: seoPaths.reel(reel.id) },
    ],
    video: reel.video_url
      ? {
          url: reel.video_url,
          durationSeconds: reel.duration ?? undefined,
          thumbnailUrl: reel.thumbnail_url ?? undefined,
        }
      : undefined,
  })
}

export function getPostSeoInput(post: PublicPostSeo): SeoInput {
  const { title, description, authorName } = getPostHeadline(post)
  return {
    title,
    description,
    path: seoPaths.post(post.id),
    type: 'article',
    indexable:
      isPublicPostVisibility(post.visibility ?? post.author?.post_visibility) &&
      isIndexablePostContent(post),
    image: pickMediaImage(post.media_urls, post.media_type),
    author: { name: authorName, url: authorPath(post.author?.username) },
    publishedTime: post.created_at,
    modifiedTime: post.updated_at || post.created_at,
    section: post.category || 'general',
    tags: (post.tags ?? []).filter(Boolean),
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Post', path: seoPaths.post(post.id) },
    ],
    video:
      post.media_type === 'video' && post.media_urls?.[0]
        ? { url: post.media_urls[0] }
        : undefined,
  }
}

export function getGroupSeoInput(group: PublicGroupSeo): SeoInput {
  return {
    title: group.name,
    description: truncatePlainText(group.description) || group.name,
    path: seoPaths.group(group.id),
    type: 'group',
    indexable: isIndexableGroup(group),
    image: group.banner_url
      ? { url: group.banner_url }
      : group.avatar_url
        ? { url: group.avatar_url }
        : null,
    publishedTime: group.created_at,
    modifiedTime: group.updated_at || group.created_at,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: group.name, path: seoPaths.group(group.id) },
    ],
  }
}

export function getGroupPostSeoInput(post: PublicGroupPostSeo): SeoInput {
  const headline = truncatePlainText(post.title, 70) || truncatePlainText(post.content, 70) || 'Group post'
  return {
    title: `${headline} | ${post.group.name}`,
    description: truncatePlainText(post.content) || headline,
    path: seoPaths.groupPost(post.group_id, post.id),
    type: 'groupPost',
    indexable: isIndexableGroupPost(post),
    image: pickMediaImage(post.media_urls) ?? (post.group.banner_url ? { url: post.group.banner_url } : null),
    author: { name: displayName(post.author), url: authorPath(post.author?.username) },
    publishedTime: post.created_at,
    modifiedTime: post.updated_at || post.created_at,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: post.group.name, path: seoPaths.group(post.group_id) },
      { name: headline, path: seoPaths.groupPost(post.group_id, post.id) },
    ],
  }
}

export function getReelSeoInput(reel: PublicReelSeo): SeoInput {
  const title = truncatePlainText(reel.title, 70) || `Reel by ${displayName(reel.author)}`
  return {
    title,
    description: truncatePlainText(reel.description) || title,
    path: seoPaths.reel(reel.id),
    type: 'reel',
    indexable: isIndexableReel(reel),
    image: reel.thumbnail_url ? { url: reel.thumbnail_url, alt: title } : null,
    author: { name: displayName(reel.author), url: authorPath(reel.author?.username) },
    publishedTime: reel.created_at,
    modifiedTime: reel.updated_at || reel.created_at,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: title, path: seoPaths.reel(reel.id) },
    ],
    video: reel.video_url
      ? {
          url: reel.video_url,
          durationSeconds: reel.duration ?? undefined,
          thumbnailUrl: reel.thumbnail_url ?? undefined,
        }
      : undefined,
  }
}

export function getMarketplaceMetadata(): Metadata {
  return getPageMetadata({
    title: 'TradeHub',
    description:
      'Browse public TradeHub listings on CribsTalk. Discover items for sale from people and communities around the world.',
    path: seoPaths.marketplace(),
    type: 'marketplace',
    indexable: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'TradeHub', path: seoPaths.marketplace() },
    ],
  })
}

export function getProfileMetadata(profile: PublicProfileSeo): Metadata {
  const name = displayName(profile)
  const handle = profile.username?.trim()
  const indexable = isIndexableProfile(profile)
  const bio = truncatePlainText(profile.bio)
  const location =
    profile.show_location !== false && profile.country?.trim()
      ? profile.country.trim()
      : null
  const description =
    bio ||
    `${name}${handle ? ` (@${handle})` : ''} on CribsTalk${location ? ` · ${location}` : ''}.`
  const image = profile.banner_image
    ? { url: profile.banner_image, alt: `${name} on CribsTalk` }
    : profile.avatar_url
      ? { url: profile.avatar_url, alt: `${name} on CribsTalk` }
      : null

  return getPageMetadata({
    title: handle ? `${name} (@${handle})` : name,
    description,
    path: seoPaths.profile(profile.id),
    type: 'profile',
    indexable,
    image,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name, path: seoPaths.profile(profile.id) },
    ],
  })
}

export function getProductMetadata(product: PublicProductSeo): Metadata {
  const indexable = isIndexableProduct(product)
  const title = truncatePlainText(product.title, 70) || 'TradeHub listing'
  const price =
    product.price != null && product.currency
      ? `${product.currency} ${product.price}`
      : null
  const description =
    truncatePlainText(product.description) ||
    `${title}${price ? ` · ${price}` : ''} on CribsTalk TradeHub.`
  const imageUrl = product.images?.find(Boolean)

  return getPageMetadata({
    title,
    description,
    path: seoPaths.listing(product.id),
    type: 'product',
    indexable,
    keywords: [product.category, product.condition, product.country].filter(Boolean) as string[],
    image: imageUrl ? { url: imageUrl, alt: title } : null,
    publishedTime: product.created_at,
    modifiedTime: product.updated_at || product.created_at,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'TradeHub', path: seoPaths.marketplace() },
      { name: title, path: seoPaths.listing(product.id) },
    ],
  })
}

export function getProfileSeoInput(profile: PublicProfileSeo): SeoInput {
  const name = displayName(profile)
  const handle = profile.username?.trim()
  return {
    title: handle ? `${name} (@${handle})` : name,
    description: truncatePlainText(profile.bio) || `${name} on CribsTalk`,
    path: seoPaths.profile(profile.id),
    type: 'profile',
    indexable: isIndexableProfile(profile),
    image: profile.avatar_url ? { url: profile.avatar_url, alt: name } : null,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name, path: seoPaths.profile(profile.id) },
    ],
  }
}

export function getProductSeoInput(product: PublicProductSeo): SeoInput {
  const title = truncatePlainText(product.title, 70) || 'TradeHub listing'
  return {
    title,
    description: truncatePlainText(product.description) || title,
    path: seoPaths.listing(product.id),
    type: 'product',
    indexable: isIndexableProduct(product),
    image: product.images?.[0] ? { url: product.images[0], alt: title } : null,
    offer: {
      price: product.price,
      currency: product.currency,
      available: product.is_available !== false,
    },
    publishedTime: product.created_at,
    modifiedTime: product.updated_at || product.created_at,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'TradeHub', path: seoPaths.marketplace() },
      { name: title, path: seoPaths.listing(product.id) },
    ],
  }
}

