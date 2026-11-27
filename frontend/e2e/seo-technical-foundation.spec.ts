import { expect, test } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const BACKEND_HEALTH_URL = `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1'}/health`;

test.describe('SEO Technical Foundation', () => {
  test('robots.txt, sitemap.xml, opengraph-image.png, API & template noindex headers', async ({
    request,
  }) => {
    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain('Allow: /login');
    expect(robotsTxt).toContain('Allow: /register');
    for (const blocked of [
      '/admin/',
      '/teacher/',
      '/student/',
      '/superadmin/',
      '/profile',
      '/api/',
      '/templates/',
    ]) {
      expect(robotsTxt).toContain(`Disallow: ${blocked}`);
    }
    expect(robotsTxt).not.toContain('Disallow: /forgot-password');
    expect(robotsTxt).not.toContain('Disallow: /reset-password');

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    if (robotsTxt.includes('Sitemap:')) {
      expect(robotsTxt).toMatch(/Sitemap:\s*https:\/\/.+\/sitemap\.xml/i);
      expect(sitemapXml).toMatch(/<loc>https:\/\/.+\/login<\/loc>/);
      expect(sitemapXml).toMatch(/<loc>https:\/\/.+\/register<\/loc>/);
    } else {
      expect(sitemapXml).not.toContain('<loc>');
    }
    expect(sitemapXml).not.toContain('localhost');
    expect(sitemapXml).not.toContain('/admin/');
    expect(sitemapXml).not.toContain('/reset-password');
    expect(sitemapXml).not.toMatch(/<loc>https?:\/\/[^<]+\/<\/loc>/);

    const ogRes = await request.get('/opengraph-image.png');
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()['content-type']).toContain('image/png');

    const tplRes = await request.get('/templates/mau-de-import.docx');
    expect(tplRes.status()).toBe(200);
    expect(tplRes.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');

    const proxyApiRes = await request.get('/api/v1/health');
    expect(proxyApiRes.status()).toBe(200);
    expect(proxyApiRes.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');

    const directApiRes = await request.get(BACKEND_HEALTH_URL);
    expect(directApiRes.status()).toBe(200);
    expect(directApiRes.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');

    // Unauthenticated portal redirect must carry X-Robots-Tag immediately on the 307 response.
    const adminRedirect = await request.get('/admin/overview', { maxRedirects: 0 });
    expect(adminRedirect.status()).toBe(307);
    expect(adminRedirect.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');
  });

  test('public auth pages emit canonical, OG, JSON-LD, security headers, and sensitive auth pages enforce noindex', async ({
    page,
    request,
  }) => {
    const loginRes = await page.goto('/login?registered=1');
    expect(loginRes?.status()).toBe(200);
    const headers = loginRes?.headers() ?? {};
    expect(headers['x-powered-by']).toBeUndefined();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');

    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expect(page).toHaveTitle('Đăng nhập | Trạm Hán Ngữ Nihao');
    await expect(page.locator('[lang="zh-Hans"]').filter({ hasText: /^学而时习之，不亦说乎？$/ })).toHaveCount(1);
    await expect(page.locator('[lang="zh-Hans"]').filter({ hasText: /^学$/ })).toHaveCount(1);
    await expect(page.locator('[lang="zh-Hans"]').filter({ hasText: /^登录$/ })).toHaveCount(1);
    const systemLabel = page.getByText(/HỆ THỐNG HSK/);
    await expect(systemLabel).toHaveCSS('font-family', /be[ _]vietnam[ _]pro/i);
    const indexable = (await (await request.get('/robots.txt')).text()).includes('Sitemap:');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content', indexable ? /^index,\s*follow/ : /noindex/,
    );
    if (indexable) {
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /^https:\/\/.+\/login$/);
    }
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /opengraph-image\.png/,
    );

    const jsonLdRaw = await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent();
    expect(jsonLdRaw).toBeTruthy();
    const jsonLd = JSON.parse(jsonLdRaw ?? '{}') as Record<string, string>;
    expect(jsonLd['@type']).toBe('EducationalOrganization');
    if (indexable) expect(jsonLd.url).toMatch(/^https:\/\/.+\/login$/);

    // No redundant "/" redirect link on /login.
    expect(await page.locator('a[href="/"]').count()).toBe(0);

    await page.goto('/register');
    await expect(page).toHaveTitle(/^Đăng ký tài khoản học viên \| /);
    if (indexable) {
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /^https:\/\/.+\/register$/);
    }
    expect((await page.locator('#reg-submit-btn').boundingBox())?.height).toBeGreaterThanOrEqual(48);
    const contrast = await new AxeBuilder({ page }).withRules(['color-contrast-enhanced']).analyze();
    expect(contrast.violations).toEqual([]);

    const forgotRes = await page.goto('/forgot-password');
    expect(forgotRes?.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page).toHaveTitle(/^Khôi phục mật khẩu \| /);

    const resetRes = await request.get('/reset-password?token=demo-token');
    expect(resetRes.status()).toBe(200);
    expect(resetRes.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');
    expect(resetRes.headers()['referrer-policy']).toBe('no-referrer');
    await page.goto('/reset-password?token=demo-token');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page).toHaveTitle(/^Đặt lại mật khẩu \| /);
  });

  test('login title, form and links are visible without JavaScript', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto('/login');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByLabel(/Email đăng nhập/)).toBeVisible();
      await expect(page.getByRole('link', { name: /quên mật khẩu/i })).toBeVisible();
      await expect(page.locator('a[href="/register"]')).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('authenticated portal pages enforce noindex + per-route titles + role home logo, and 404 renders Vietnamese noindex page', async ({
    page,
  }, testInfo) => {
    await page.goto('/login');
    await page.getByLabel(/Email đăng nhập/i).fill('active.student@webedu.vn');
    await page.locator('#login-password').fill('Password@123');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/student\/overview$/);

    const overviewRes = await page.goto('/student/overview');
    expect(overviewRes?.status()).toBe(200);
    expect(overviewRes?.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page).toHaveTitle(/^Tổng quan học tập \| /);

    if (!testInfo.project.name.includes('mobile')) {
      const brandLink = page.locator('aside a').first();
      await expect(brandLink).toHaveAttribute('href', '/student/overview');
    }

    await page.goto('/student/results');
    await expect(page).toHaveTitle(/^Kết quả học tập \| /);

    const notFoundRes = await page.goto('/duong-dan-khong-ton-tai-seo-404');
    expect(notFoundRes?.status()).toBe(404);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Về trang đăng nhập' })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
