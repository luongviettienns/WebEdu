import type { MetadataRoute } from 'next';
import { getSiteUrl, isSiteIndexingEnabled } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSiteUrl();
  if (!siteUrl || !isSiteIndexingEnabled(undefined, siteUrl)) {
    return [];
  }

  const siteOrigin = siteUrl.origin;

  // Include only canonical, indexable HTTP 200 entry pages (root `/` redirects to `/login`).
  return [
    {
      url: `${siteOrigin}/login`,
      changeFrequency: 'monthly',
      priority: 1,
    },
    {
      url: `${siteOrigin}/register`,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
  ];
}
