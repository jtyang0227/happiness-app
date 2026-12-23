import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { connection } from 'next/server';
import '../src/styles/global.css';
import ErrorReporter from '../src/monitor/ErrorReporter';

export const metadata: Metadata = {
  title: { default: 'Happiness', template: '%s — Happiness' },
  description: 'Happiness — 포트폴리오 갤러리',
  icons: { icon: '/brand/logo-mark-black.png', apple: '/icons/apple-touch-icon.png' },
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

/** App Router 화면의 틀. 요청마다 다른 CSP nonce(proxy.ts)를 스크립트에 달아야 해서 미리 만들어 두지 않고 요청 때 그린다 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      </head>
      <body>
        <ErrorReporter />
        {children}
      </body>
    </html>
  );
}
