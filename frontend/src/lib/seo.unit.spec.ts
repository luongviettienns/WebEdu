import { expect, test } from '@playwright/test';
import robots from '../app/robots';
import sitemap from '../app/sitemap';
import {
  buildOrganizationJsonLd,
  getPublicRobots,
  getSiteUrl,
  INDEXABLE_ROBOTS,
  isSiteIndexingEnabled,
  NOINDEX_ROBOTS,
  resolveDocumentTitle,
} from './seo';

test.describe('SEO Technical Foundation helpers', () => {
  test('getSiteUrl normalizes public HTTPS origins and rejects invalid or local values', () => {
    expect(getSiteUrl('https://tdhanngu.edu.vn/subpath/?q=1')?.origin).toBe(
      'https://tdhanngu.edu.vn',
    );
    for (const value of [
      'http://website.example', 'https://localhost:3005/', 'https://127.0.0.1',
      'https://[::1]', 'https://user@website.example', 'not-a-valid-url', '',
    ]) {
      expect(getSiteUrl(value)).toBeUndefined();
    }
  });

  test('isSiteIndexingEnabled and getPublicRobots respect NEXT_PUBLIC_ALLOW_INDEXING', () => {
    const siteUrl = getSiteUrl('https://tdhanngu.edu.vn');
    expect(isSiteIndexingEnabled('', siteUrl)).toBe(false);
    expect(isSiteIndexingEnabled('yes', siteUrl)).toBe(false);
    expect(isSiteIndexingEnabled(' TRUE ', siteUrl)).toBe(true);
  });

  test('resolveDocumentTitle preserves per-route titles while applying dynamic centerName', () => {
    expect(resolveDocumentTitle('/login', 'Trung Tâm QA Đồng Bộ')).toBe(
      'Đăng nhập | Trung Tâm QA Đồng Bộ',
    );
    expect(resolveDocumentTitle('/student/results/', 'Trung Tâm QA Đồng Bộ')).toBe(
      'Kết quả học tập | Trung Tâm QA Đồng Bộ',
    );
    expect(resolveDocumentTitle('/admin/classes/cls-123', 'Trung Tâm TD Hán Ngữ')).toBe(
      'Chi tiết lớp học | Trung Tâm TD Hán Ngữ',
    );
    expect(resolveDocumentTitle('/student/assignments/asg-99', 'Trung Tâm TD Hán Ngữ')).toBe(
      'Làm bài tập | Trung Tâm TD Hán Ngữ',
    );
    expect(resolveDocumentTitle('/unknown-path', 'Trung Tâm QA Đồng Bộ')).toBe(
      'Trung Tâm QA Đồng Bộ — Hệ Thống Quản Trị Học Tập',
    );
  });

  test('buildOrganizationJsonLd emits valid escaped JSON-LD pointing to canonical /login', () => {
    const raw = buildOrganizationJsonLd('https://tdhanngu.edu.vn');
    expect(raw).not.toContain('<');
    const parsed = JSON.parse(raw) as Record<string, string>;
    expect(parsed['@type']).toBe('EducationalOrganization');
    expect(parsed.url).toBe('https://tdhanngu.edu.vn/login');
  });

  test('robots() lets crawlers read noindex on recovery pages and sitemap requires explicit opt-in', () => {
    const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    const prevAllow = process.env.NEXT_PUBLIC_ALLOW_INDEXING;
    try {
      process.env.NEXT_PUBLIC_SITE_URL = 'https://tdhanngu.edu.vn';
      process.env.NEXT_PUBLIC_ALLOW_INDEXING = 'true';

      const publicRobots = robots();
      expect(publicRobots.sitemap).toBe('https://tdhanngu.edu.vn/sitemap.xml');
      const rule = Array.isArray(publicRobots.rules) ? publicRobots.rules[0] : publicRobots.rules;
      expect(rule?.disallow).toEqual(
        expect.arrayContaining([
          '/admin/',
          '/teacher/',
          '/student/',
          '/superadmin/',
          '/profile',
          '/api/',
          '/templates/',
        ]),
      );
      expect(rule?.disallow).not.toContain('/forgot-password');
      expect(rule?.disallow).not.toContain('/reset-password');
      expect(getPublicRobots()).toEqual(INDEXABLE_ROBOTS);

      const publicSitemap = sitemap();
      expect(publicSitemap.map((item) => item.url)).toEqual([
        'https://tdhanngu.edu.vn/login',
        'https://tdhanngu.edu.vn/register',
      ]);

      process.env.NEXT_PUBLIC_ALLOW_INDEXING = 'false';
      const lockedRobots = robots();
      const lockedRule = Array.isArray(lockedRobots.rules)
        ? lockedRobots.rules[0]
        : lockedRobots.rules;
      expect(lockedRule?.disallow).toEqual(rule?.disallow);
      expect(lockedRobots.sitemap).toBeUndefined();
      expect(getPublicRobots()).toEqual(NOINDEX_ROBOTS);
      expect(sitemap()).toEqual([]);

      process.env.NEXT_PUBLIC_SITE_URL = 'https://localhost:3000';
      process.env.NEXT_PUBLIC_ALLOW_INDEXING = 'true';
      expect(robots().sitemap).toBeUndefined();
      expect(getPublicRobots()).toEqual(NOINDEX_ROBOTS);
      expect(sitemap()).toEqual([]);
    } finally {
      if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
      if (prevAllow === undefined) delete process.env.NEXT_PUBLIC_ALLOW_INDEXING;
      else process.env.NEXT_PUBLIC_ALLOW_INDEXING = prevAllow;
    }
  });
});
