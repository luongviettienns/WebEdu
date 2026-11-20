import type { MetadataRoute } from 'next';
import { getSiteUrl, isSiteIndexingEnabled } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  if (!isSiteIndexingEnabled()) {
    return {
      rules: {
        userAgent: '*',
        disallow: '/',
      },
    };
  }

  const siteOrigin = getSiteUrl().origin;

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
        '/forgot-password',
        '/reset-password',
      ],
    },
    sitemap: `${siteOrigin}/sitemap.xml`,
  };
}
