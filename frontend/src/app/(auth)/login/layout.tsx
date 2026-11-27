import type { Metadata } from 'next';
import React from 'react';
import {
  buildOrganizationJsonLd,
  buildPublicSocialMetadata,
  getPublicRobots,
  getSiteUrl,
} from '@/lib/seo';

const LOGIN_DESCRIPTION =
  'Đăng nhập hệ thống quản lý học tập Trung Tâm TD Hán Ngữ để xem lịch học, điểm danh, làm bài tập HSK và theo dõi kết quả học tập.';

export const metadata: Metadata = {
  title: 'Đăng nhập',
  description: LOGIN_DESCRIPTION,
  robots: getPublicRobots(),
  alternates: getSiteUrl() ? {
    canonical: '/login',
  } : undefined,
  ...buildPublicSocialMetadata({
    path: '/login',
    title: 'Đăng nhập',
    description: LOGIN_DESCRIPTION,
  }),
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: buildOrganizationJsonLd() }}
      />
      {children}
    </>
  );
}
