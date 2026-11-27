import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Hồ sơ cá nhân',
};

export default function ProfileSectionLayout({ children }: { children: React.ReactNode }) {
  return children;
}
