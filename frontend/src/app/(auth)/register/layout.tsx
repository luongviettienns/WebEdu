import type { Metadata } from 'next';
import React from 'react';
import { buildPublicSocialMetadata, getPublicRobots, getSiteUrl } from '@/lib/seo';

const REGISTER_DESCRIPTION =
  'Đăng ký tài khoản học viên Trung Tâm TD Hán Ngữ để tham gia lớp tiếng Trung, luyện thi HSK trực tuyến và theo dõi lộ trình học tập.';

export const metadata: Metadata = {
  title: 'Đăng ký tài khoản học viên',
  description: REGISTER_DESCRIPTION,
  robots: getPublicRobots(),
  alternates: getSiteUrl() ? {
    canonical: '/register',
  } : undefined,
  ...buildPublicSocialMetadata({
    path: '/register',
    title: 'Đăng ký tài khoản học viên',
    description: REGISTER_DESCRIPTION,
  }),
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children;
}
