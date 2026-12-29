import { Head, Html, Main, NextScript } from 'next/document';

const API = /^https?:\/\/[^/]+/.exec(process.env.REACT_APP_API_URL || '')?.[0];

/** CRA public/index.html의 head와 같은 내용 */
export default function Document() {
  return (
    <Html lang="ko">
      <Head>
        <meta name="theme-color" content="#ffffff" />
        {/* 사진 벽으로 들어오면 첫 순간부터 어둡게 — 인라인 스크립트는 CSP가 막아 파일로 둔다 */}
        <script src="/first.js" />
        <meta name="description" content="Happiness — 포트폴리오 갤러리" />
        <link rel="icon" href="/brand/logo-mark-black.png" />
        {/* 홈 화면 설치(PWA) — public/manifest.webmanifest, 아이콘 public/icons/ */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Happiness" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        {/* 어느 화면이든 뜨자마자 API를 부른다 — 앱을 받는 동안 연결을 미리 맺어 둔다 */}
        {API && <link rel="preconnect" href={API} crossOrigin="" />}
        {/* Cosmos 모노크롬 — Pretendard Variable (DESIGN_PROMPT_cosmos-monochrome.md) */}
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      </Head>
      <body>
        <noscript>You need to enable JavaScript to run this app.</noscript>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
