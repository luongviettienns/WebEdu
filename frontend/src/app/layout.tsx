import type { Metadata } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import {
  DEFAULT_OG_IMAGE,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
  DEFAULT_SITE_TITLE,
  getSiteUrl,
} from '@/lib/seo';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-be-vietnam-pro',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  applicationName: DEFAULT_SITE_NAME,
  title: {
    default: DEFAULT_SITE_TITLE,
    template: `%s | ${DEFAULT_SITE_NAME}`,
  },
  description: DEFAULT_SITE_DESCRIPTION,
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    siteName: DEFAULT_SITE_NAME,
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE.url],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={`h-full ${beVietnamPro.variable}`}>
      <body className="min-h-full flex flex-col bg-[var(--paper)] text-[var(--ink)] antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
