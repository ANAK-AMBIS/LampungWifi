import { imageHosts } from './src/lib/images.js'

const allowedImageHosts = imageHosts(process.env.NEXT_IMAGE_REMOTE_HOSTS)

/** @type {import('next').NextConfig} */
const nextConfig = {
  compress: true,
  poweredByHeader: false,
  // Dibaca browser untuk memutuskan foto mana yang boleh ditampilkan.
  env: { NEXT_PUBLIC_IMAGE_HOSTS: allowedImageHosts.join(',') },
  images: {
    remotePatterns: allowedImageHosts.map((hostname) => ({
      protocol: 'https',
      hostname,
    })),
    formats: ['image/avif', 'image/webp'],
    localPatterns: [],
    maximumResponseBody: 5_000_000,
    maximumDiskCacheSize: 500_000_000,
  },
  experimental: {
    optimizePackageImports: ['zod'],
  },
  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Cache-Control',
            // Isinya bisa berbeda per pengguna (mis. /api/auth/me)
            value: 'private, no-store',
          },
        ],
      },
      {
        source: '/sitemap.xml',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, s-maxage=3600, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/robots.txt',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, s-maxage=3600, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, s-maxage=86400, stale-while-revalidate=86400',
          },
        ],
      },
      {
        // Security hardening — applied to page routes (not /api which has helmet)
        source: '/((?!api/).*)',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
        ],
      },
    ];
  },
}

export default nextConfig
