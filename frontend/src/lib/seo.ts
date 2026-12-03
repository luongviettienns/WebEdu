import type { Metadata } from 'next';

export const DEFAULT_SITE_NAME = 'Trạm Hán Ngữ Nihao';
export const DEFAULT_SITE_TITLE = `${DEFAULT_SITE_NAME} — Hệ Thống Quản Trị Học Tập`;
export const DEFAULT_SITE_DESCRIPTION =
  'Hệ thống quản lý học tập trực tuyến Trạm Hán Ngữ Nihao: theo dõi lớp học HSK, lịch học, điểm danh, làm bài tập và kết quả học tập.';

export const X_ROBOTS_NOINDEX_HEADER = 'noindex, nofollow, noarchive';

export const NOINDEX_ROBOTS: NonNullable<Metadata['robots']> = {
  index: false,
  follow: false,
  nocache: true,
  googleBot: {
    index: false,
    follow: false,
    noimageindex: true,
  },
};

export const INDEXABLE_ROBOTS: NonNullable<Metadata['robots']> = {
  index: true,
  follow: true,
};

export function getSiteUrl(rawUrl = process.env.NEXT_PUBLIC_SITE_URL): URL | undefined {
  const candidate = rawUrl?.trim() ?? '';
  if (!/^https:\/\//i.test(candidate)) return;
  const parsed = URL.parse(candidate);
  if (
    !parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password ||
    /(^|\.)localhost\.?$|^127\.|^\[::1\]$|^0\.0\.0\.0$/.test(parsed.hostname)
  ) return;
  return new URL(parsed.origin);
}

export function isSiteIndexingEnabled(
  rawFlag = process.env.NEXT_PUBLIC_ALLOW_INDEXING,
  siteUrl = getSiteUrl(),
): boolean {
  return rawFlag?.trim().toLowerCase() === 'true' && Boolean(siteUrl);
}

export const DEFAULT_OG_IMAGE = {
  url: '/opengraph-image.png',
  width: 1200,
  height: 630,
  alt: `${DEFAULT_SITE_NAME} — Hệ Thống Quản Trị Học Tập Trực Tuyến HSK`,
} as const;

export function buildPublicSocialMetadata(input: {
  path: string;
  title: string;
  description: string;
}): Pick<Metadata, 'openGraph' | 'twitter'> {
  const fullTitle = `${input.title} | ${DEFAULT_SITE_NAME}`;
  return {
    openGraph: {
      type: 'website',
      locale: 'vi_VN',
      siteName: DEFAULT_SITE_NAME,
      url: input.path,
      title: fullTitle,
      description: input.description,
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description: input.description,
      images: [DEFAULT_OG_IMAGE.url],
    },
  };
}

export function getPublicRobots(
  rawFlag = process.env.NEXT_PUBLIC_ALLOW_INDEXING,
): NonNullable<Metadata['robots']> {
  return isSiteIndexingEnabled(rawFlag) ? INDEXABLE_ROBOTS : NOINDEX_ROBOTS;
}

const EXACT_ROUTE_TITLES: Readonly<Record<string, string>> = {
  '/login': 'Đăng nhập',
  '/register': 'Đăng ký tài khoản học viên',
  '/forgot-password': 'Khôi phục mật khẩu',
  '/reset-password': 'Đặt lại mật khẩu',
  '/admin/overview': 'Tổng quan quản trị',
  '/admin/classes': 'Quản lý lớp học',
  '/admin/students': 'Quản lý học viên',
  '/admin/students/pending': 'Học viên chờ xếp lớp',
  '/admin/teachers': 'Quản lý giáo viên',
  '/admin/schedules': 'Lịch học & Điểm danh',
  '/admin/schedule-logs': 'Lịch sử thay đổi lịch học',
  '/teacher/overview': 'Tổng quan giảng dạy',
  '/teacher/classes': 'Lớp học phụ trách',
  '/teacher/assessments': 'Ngân hàng đề',
  '/teacher/schedules': 'Lịch dạy & Điểm danh',
  '/student/overview': 'Tổng quan học tập',
  '/student/schedule': 'Lịch học & Chuyên cần',
  '/student/assignments': 'Bài tập & Đề thi',
  '/student/results': 'Kết quả học tập',
  '/superadmin/settings': 'Cài đặt hệ thống',
  '/support': 'Hỗ trợ',
  '/admin/support': 'Hộp thư hỗ trợ',
  '/profile': 'Hồ sơ cá nhân',
};

const PREFIX_ROUTE_TITLES: ReadonlyArray<readonly [string, string]> = [
  ['/admin/classes/', 'Chi tiết lớp học'],
  ['/teacher/classes/', 'Chi tiết lớp phụ trách'],
  ['/teacher/assignments/', 'Chấm bài tập'],
  ['/student/assignments/', 'Làm bài tập'],
];

export function resolvePageTitleForPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const normalized = pathname.replace(/\/+$/, '') || '/';
  const exact = EXACT_ROUTE_TITLES[normalized];
  if (exact) return exact;

  for (const [prefix, title] of PREFIX_ROUTE_TITLES) {
    if (normalized.startsWith(prefix)) {
      return title;
    }
  }
  return null;
}

export function resolveDocumentTitle(
  pathname: string | null | undefined,
  centerName: string,
): string {
  const safeBrand = centerName.trim() || DEFAULT_SITE_NAME;
  const pageTitle = resolvePageTitleForPath(pathname);
  return pageTitle ? `${pageTitle} | ${safeBrand}` : `${safeBrand} — Hệ Thống Quản Trị Học Tập`;
}

export function buildOrganizationJsonLd(rawUrl = process.env.NEXT_PUBLIC_SITE_URL): string {
  const siteUrl = getSiteUrl(rawUrl);
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: DEFAULT_SITE_NAME,
    url: siteUrl ? new URL('/login', siteUrl).href : undefined,
    description: DEFAULT_SITE_DESCRIPTION,
  };
  return JSON.stringify(schema).replace(/</g, '\\u003c');
}
