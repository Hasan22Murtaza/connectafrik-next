import type { MetadataRoute } from 'next'
import { getSeoSiteUrl } from '@/lib/seo/config'

export default function robots(): MetadataRoute.Robots {
  const sitemap = `${getSeoSiteUrl()}/sitemap.xml`
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/post/', '/groups/', '/reels/', '/user/', '/marketplace', '/marketplace/'],
        disallow: [
          '/api/',
          '/admin',
          '/admin/',
          '/signin',
          '/signup',
          '/forgot-password',
          '/reset-password',
          '/verify-otp',
          '/create-password',
          '/confirm-signup',
          '/account-activated',
          '/auth/',
          '/feed',
          '/friends',
          '/saved',
          '/profile',
          '/settings',
          '/messages',
          '/chat',
          '/chat/',
          '/notifications',
          '/call/',
          '/stories/',
          '/my-orders',
          '/family-circle',
          '/global-hub',
          '/youth-leadership',
          '/api-docs',
          '/open',
          '/marketplace/selling',
          '/marketplace/buying',
          '/marketplace/disputes',
          '/marketplace/*/checkout',
          '/groups/create',
          '/groups/*/edit',
          '/reels/foryou',
          '/reels/explore',
          '/reels/following',
          '/reels/my-videos',
          '/reels/create',
        ],
      },
    ],
    sitemap,
  }
}
