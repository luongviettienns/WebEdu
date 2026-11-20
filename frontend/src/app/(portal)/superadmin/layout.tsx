import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Cài đặt hệ thống',
};

export default function SuperadminSectionLayout({ children }: { children: React.ReactNode }) {
  return children;
}
