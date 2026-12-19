import type { NextConfig } from 'next'

const bunnyCdnHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_BUNNY_CDN_URL
      ? new URL(process.env.NEXT_PUBLIC_BUNNY_CDN_URL).hostname
      : null
  } catch {
    return null
  }
})()

const bunnyStreamCdnHost = (() => {
  try {
    const raw =
      process.env.NEXT_PUBLIC_BUNNY_STREAM_CDN_URL ||
      'https://vz-7faea0db-ddc.b-cdn.net'
    return new URL(raw).hostname
  } catch {
    return 'vz-7faea0db-ddc.b-cdn.net'
  }
})()

const nextConfig: NextConfig = {
  reactStrictMode: false,

  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.b-cdn.net' },
      ...(bunnyCdnHost
        ? [{ protocol: 'https' as const, hostname: bunnyCdnHost }]
        : []),
      { protocol: 'https', hostname: bunnyStreamCdnHost },
    ],
  },

  async redirects() {
    return [
      { source: '/privacy-policy', destination: '/privacy', permanent: true },
      { source: '/terms-of-service', destination: '/terms', permanent: true },
      { source: '/guidelines', destination: '/community-standards', permanent: true },
      { source: '/support', destination: '/contact', permanent: false },
      { source: '/settings/privacy', destination: '/profile?tab=privacy', permanent: false },
      { source: '/settings/content', destination: '/profile?tab=privacy', permanent: false },
      { source: '/settings/blocking', destination: '/profile?tab=privacy', permanent: false },
      { source: '/culture', destination: '/feed', permanent: true },
      { source: '/politics', destination: '/feed', permanent: true },
      {
        source: '/youth-leadership/applications',
        destination: '/youth-leadership?tab=applications',
        permanent: false,
      },
      {
        source: '/youth-leadership/programs',
        destination: '/youth-leadership?tab=enrolled',
        permanent: false,
      },
      {
        source: '/youth-leadership/projects',
        destination: '/youth-leadership/community?tab=projects',
        permanent: false,
      },
      {
        source: '/youth-leadership/events',
        destination: '/youth-leadership/community?tab=events',
        permanent: false,
      },
      {
        source: '/youth-leadership/dashboard',
        destination: '/youth-leadership/progress',
        permanent: false,
      },
      {
        source: '/youth-leadership/achievements',
        destination: '/youth-leadership/progress?tab=achievements',
        permanent: false,
      },
    ]
  },

  async rewrites() {
    return [
      {
        source: '/.well-known/apple-app-site-association',
        destination: '/api/well-known/apple-app-site-association',
      },
      {
        source: '/.well-known/assetlinks.json',
        destination: '/api/well-known/assetlinks',
      },
    ]
  },

  async headers() {
    return [
      {
        source: '/.well-known/apple-app-site-association',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
      {
        source: '/.well-known/assetlinks.json',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
    ]
  },
}

export default nextConfig
