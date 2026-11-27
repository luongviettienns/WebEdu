import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Quản trị hệ thống',
};

export default function AdminSectionLayout({ children }: { children: React.ReactNode }) {
  return children;
}
