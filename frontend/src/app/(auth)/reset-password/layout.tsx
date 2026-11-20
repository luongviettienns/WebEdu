import type { Metadata } from 'next';
import React from 'react';
import { NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Đặt lại mật khẩu',
  description: 'Thiết lập mật khẩu mới cho tài khoản hệ thống Trung Tâm TD Hán Ngữ.',
  robots: NOINDEX_ROBOTS,
};

export default function ResetPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
