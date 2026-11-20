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
  test('getSiteUrl normalizes valid http/https origins and safely falls back on invalid values', () => {
    expect(getSiteUrl('https://tdhanngu.edu.vn/subpath/?q=1').origin).toBe(
      'https://tdhanngu.edu.vn',
    );
    expect(getSiteUrl('http://localhost:3005/').origin).toBe('http://localhost:3005');
    expect(getSiteUrl('not-a-valid-url').origin).toBe('http://localhost:3000');
    expect(getSiteUrl('javascript:alert(1)').origin).toBe('http://localhost:3000');
    expect(getSiteUrl('').origin).toBe('http://localhost:3000');
  });

  test('isSiteIndexingEnabled and getPublicRobots respect NEXT_PUBLIC_ALLOW_INDEXING', () => {
    expect(isSiteIndexingEnabled(undefined)).toBe(true);
    expect(isSiteIndexingEnabled('true')).toBe(true);
    expect(isSiteIndexingEnabled('false')).toBe(false);
    expect(isSiteIndexingEnabled(' FALSE ')).toBe(false);
    expect(getPublicRobots('true')).toEqual(INDEXABLE_ROBOTS);
    expect(getPublicRobots('false')).toEqual(NOINDEX_ROBOTS);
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

  test('robots() and sitemap() allow public auth entries and block all internal/sensitive paths', () => {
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
          '/forgot-password',
          '/reset-password',
        ]),
      );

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
      expect(lockedRule?.disallow).toBe('/');
      expect(lockedRobots.sitemap).toBeUndefined();
      expect(sitemap()).toEqual([]);
    } finally {
      if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
      if (prevAllow === undefined) delete process.env.NEXT_PUBLIC_ALLOW_INDEXING;
      else process.env.NEXT_PUBLIC_ALLOW_INDEXING = prevAllow;
    }
  });
});
