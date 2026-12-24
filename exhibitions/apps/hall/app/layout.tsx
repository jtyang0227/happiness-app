import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/noto-serif-kr/400.css';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: '하늘을 읽는 세 방', template: '%s · 하늘을 읽는 세 방' },
  description: '실제 하늘의 자리에서 시작한 웹 전시. 별 헤는 밤, 빛의 시간표, 마주 보는 두 지평선.',
};
export const viewport: Viewport = { themeColor: '#0b0c0f', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
