import type { Metadata, Viewport } from 'next';
import './globals.css';
import { siteUrl } from '@/lib/utils';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'HAPPINESS — A Living Archive of Inspiration', template: '%s — HAPPINESS' },
  description: '이미지, 텍스트, 공간과 오브젝트. 일상 속에서 발견한 영감의 조각들을 수집하는 크리에이티브 레퍼런스 아카이브.',
  openGraph: { siteName: 'HAPPINESS', type: 'website', locale: 'ko_KR' },
};

export const viewport: Viewport = { themeColor: '#F5F3EE' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;800&family=Noto+Sans+KR:wght@400;500;700&family=IBM+Plex+Mono:wght@400;500&display=swap"
        />
      </head>
      <body className="min-h-dvh bg-ivory text-ink">{children}</body>
    </html>
  );
}
