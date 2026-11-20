import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Cổng giáo viên',
};

export default function TeacherSectionLayout({ children }: { children: React.ReactNode }) {
  return children;
}
