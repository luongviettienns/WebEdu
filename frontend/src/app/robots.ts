import type { MetadataRoute } from 'next';
import { getSiteUrl, isSiteIndexingEnabled } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/login', '/register'],
      disallow: [
        '/admin/',
        '/teacher/',
        '/student/',
        '/superadmin/',
        '/profile',
        '/api/',
        '/templates/',
      ],
    },
    sitemap: siteUrl && isSiteIndexingEnabled(undefined, siteUrl)
      ? new URL('/sitemap.xml', siteUrl).href
      : undefined,
  };
}
