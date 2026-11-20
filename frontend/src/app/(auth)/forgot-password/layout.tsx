import type { Metadata } from 'next';
import React from 'react';
import { NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Khôi phục mật khẩu',
  description: 'Yêu cầu liên kết đặt lại mật khẩu tài khoản hệ thống Trung Tâm TD Hán Ngữ.',
  robots: NOINDEX_ROBOTS,
};

export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
