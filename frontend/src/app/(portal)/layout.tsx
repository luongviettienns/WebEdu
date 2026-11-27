import type { Metadata } from 'next';
import React from 'react';
import { PortalShell } from '@/components/layout/PortalShell';
import { NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = {
  robots: NOINDEX_ROBOTS,
};

export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <PortalShell>{children}</PortalShell>;
}
