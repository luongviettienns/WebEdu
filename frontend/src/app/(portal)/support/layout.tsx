import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Hỗ trợ',
};

export default function SupportLayout({ children }: { children: React.ReactNode }) {
  return children;
}
