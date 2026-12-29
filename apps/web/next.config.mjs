import { APP_ROUTER_PATHS, buildCsp, COMMON_HEADERS, permissions } from './csp.mjs';

/**
 * 운영 웹(Vercel Root Directory apps/web) — 한 앱 안에 두 가지가 같이 산다.
 * - 기존 화면: pages/index.tsx 셸 하나 + 브라우저의 React Router(src/App.tsx). 아래 fallback이 모든 주소를 셸로 보낸다.
 * - 새 화면·BFF: app/ (App Router) — /exhibit, /privacy·/terms·/account-deletion, /api/bff/*.
 * CRA 코드의 process.env.REACT_APP_* 를 그대로 쓰도록 빌드 때 값을 넣는다(.env.production/.env.development는 Next가 읽는다).
 */
const reactAppEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('REACT_APP_')));

export default {
  reactStrictMode: true,
  trailingSlash: false,
  poweredByHeader: false,
  images: { unoptimized: true },
  env: reactAppEnv,
  async rewrites() {
    // 파일·app/ 화면에 안 걸린 주소만 SPA 셸로. /api/는 제외 — 없는 API가 200 HTML로 보이지 않게
    return { fallback: [{ source: '/:path((?!api/|_next/).*)', destination: '/' }] };
  },
  async headers() {
    return [
      { source: '/:path*', headers: COMMON_HEADERS },
      // 첫 화면 사진 벽 엔진 — 내용이 바뀌면 폴더 버전을 올린다(apps/wall/tools/pack_web.sh)
      // 없는 번호도 위의 fallback이 200으로 답하고 1년 캐시가 붙으므로, 배포했다가 되돌린 번호는 다시 쓰지 않는다
      { source: '/wall/:version(v\\d+)/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      // 벽에 거는 기본 그림 — 이름이 그대로라 일주일만. 다시 그리면 이름도 바꾼다(src/utils/wallPhotos.ts)
      { source: '/wall/base/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }] },
      // 걸어 다니는 전시장(apps/gallery/tools/pack_web.sh)
      { source: '/hall/:version(v\\d+)/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      {
        source: `/:path((?!portfolio/[^/]+/slideshow$|${APP_ROUTER_PATHS}).*)`,
        headers: [
          { key: 'Content-Security-Policy', value: buildCsp() },
          { key: 'X-Frame-Options', value: 'DENY' },
          permissions('(self)'),
        ],
      },
      // 포트폴리오 슬라이드쇼만 다른 사이트의 iframe에 넣을 수 있게(임베드 코드)
      { source: '/portfolio/:profileName/slideshow', headers: [{ key: 'Content-Security-Policy', value: buildCsp({ frameAncestors: '*' }) }] },
    ];
  },
};
