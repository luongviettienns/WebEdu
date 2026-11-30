import type { NextConfig } from "next";

const backendOrigin = (process.env.BACKEND_ORIGIN || 'http://127.0.0.1:3001').replace(/\/+$/, '');
const isHttpsProduction =
  process.env.NODE_ENV === 'production' &&
  (process.env.NEXT_PUBLIC_SITE_URL || '').trim().toLowerCase().startsWith('https://');
const NOINDEX_HEADER = { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' };

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    proxyClientMaxBodySize: '64mb',
    inlineCss: true,
  },
  async headers() {
    const baseSecurityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      // Word-only uploads eliminate PDF iframes, allowing strict DENY clickjacking protection.
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ...(isHttpsProduction
        ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
        : []),
    ];

    return [
      { source: '/:path*', headers: baseSecurityHeaders },
      { source: '/images/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }] },
      { source: '/api/:path*', headers: [NOINDEX_HEADER] },
      { source: '/templates/:path*', headers: [NOINDEX_HEADER] },
      { source: '/forgot-password', headers: [NOINDEX_HEADER] },
      {
        source: '/reset-password',
        headers: [NOINDEX_HEADER, { key: 'Referrer-Policy', value: 'no-referrer' }],
      },
    ];
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${backendOrigin}/api/v1/:path*` }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
