# apps/web — Happiness 웹 (Next.js + TypeScript)

`frontend/`(CRA)를 옮긴 것. **화면 코드는 그대로**이고 껍데기만 Next.js다 — 컷오버(작업 큐 11) 전까지 운영 배포는 `frontend/`가 한다.

- Next.js 16, 화면이 두 갈래다(2026-12-23~).
  - **기존 화면**: `pages/index.tsx`가 React Router 앱(`src/App.tsx`)을 브라우저에서만 그린다. 모르는 주소는 `next.config.mjs` rewrites가 여기로 보낸다.
  - **App Router 화면**(`app/`): `/privacy`·`/terms`·`/account-deletion`·`/exhibit/:profileName`·`/design-system`(디자인 시스템 견본, 검색 제외). 새 화면은 `proxy.ts` matcher와 `csp.mjs` `APP_ROUTER_PATHS`에 같이 적는다. 서버에서 그린다. 기존 화면에서 갈 때는 `<a href>`(전체 이동)를 쓴다.
- **정적 내보내기가 아니라 Next 서버로 돈다**(`next start`, 운영은 Vercel). 그래서 `out/`은 만들지 않는다.
- BFF(`app/api/bff/*`): 전시 재생 목록(60초 캐시), health(커밋 + 전시 화면끼리 맞추는 서버 시각 `now`), 브라우저 오류 접수(Vercel 로그에 `client-error` 한 줄, 이메일·전화·토큰은 가림).
- 환경 변수는 CRA 이름 그대로 `REACT_APP_*`(`.env.production`·`.env.development`) — `next.config.mjs`가 빌드 때 넣는다.
- 데이터 불러오기: `/gatherings/best`만 SWR(`src/hooks/useBestRanking.ts`), 나머지는 `useEffect` + axios. 내 정보가 섞인 조회를 SWR로 옮길 땐 회원 id를 키에 넣는다(로그아웃해도 캐시가 남는다).
- TypeScript는 `strict: false`로 시작(전환 1단계). 컴포넌트 props는 코드모드로 선택 속성 타입을 붙였고, 이후 화면을 고칠 때 점점 좁힌다.

## 명령
```bash
npm install
npm run dev        # http://localhost:3000 (API는 .env.development의 REACT_APP_API_URL)
npm run typecheck  # tsc --noEmit — 0이어야 한다
npm test           # vitest(jsdom)
npm run build      # `next build --webpack` + 기존 화면 인라인 스크립트 검사(postbuild)
LOCAL_CSP=1 npm start   # 로컬 API(localhost)에 붙일 때는 LOCAL_CSP=1 (build 때도)
npm run build:e2e && npm run e2e   # 가짜 API를 붙인 Playwright 흐름
```

## 보안 머리글·CSP(2026-12-13)
CSP는 `csp.mjs` 한 곳. 기존 화면은 고정 CSP(`next.config.mjs`), `app/` 화면은 요청마다 nonce(`proxy.ts`). 그래서:
- 빌드는 **webpack**(`next build --webpack`) — Turbopack은 HTML에 인라인 부트 스크립트를 넣어 CSP에 막힌다. `scripts/check-no-inline-script.mjs`(postbuild)가 인라인 스크립트를 찾으면 빌드를 실패시킨다. `vercel.json`의 `buildCommand`가 `npm run build`를 고정한다.
- 새 외부 스크립트·iframe(지도·결제·분석 등)을 붙이면 `csp.mjs`에 그 주소를 함께 넣는다. 이미지·API 호출은 `https:` 전체 허용.
- 확인(12-13, 정적 내보내기 때): `out/`을 머리글대로 서빙해 36개 화면 × 390/1280에서 위반 0(로컬은 connect-src·img-src에 `http://localhost:*`만 더함), 일부러 넣은 인라인·바깥 스크립트·iframe은 막힘.

## 배포 실패 시 되돌리기
`.github/workflows/web-guard.yml` — 운영 배포가 끝나면 `web-smoke.mjs`로 주요 주소를 확인하고, 고장일 때만 `web-rollback.sh`가 직전 정상 커밋의 `apps/web`으로 되돌리는 커밋 하나를 만든다(강제 push 없음, 같은 되돌리기를 반복하지 않음).

## 회귀 확인(2026-11-24)
CRA 빌드와 이 빌드를 같은 API(로컬 Nest)에 붙여 23개 화면 × 390/1280을 Playwright로 찍어 픽셀 비교 — 46장 모두 같음(둘러보기 사진 탭은 무한 스크롤이 전체 캡처 중 다음 페이지를 불러와 보이는 영역만 비교, 스크롤마다 30장씩 늘어나는 동작은 따로 확인).
첫 화면에서 두 번째 페이지를 바로 불러오는지는 두 빌드 모두 경쟁 상태(그때그때 30 또는 60)라 기존 동작 그대로다.

## 타입 전환 중 발견한 것(동작은 바꾸지 않음)
- `services/api.ts` — `photoApi.getGenreStats`가 같은 내용으로 두 번 정의돼 있었다(뒤의 것 삭제, 동작 같음).
- `components/photo/ImageAdjustmentPanel.tsx` — 버튼 style에 `background`가 두 번(앞의 값은 원래 무시됨, 앞의 것 삭제).
- `pages/PhotoFormPage.tsx` — 어떤 라우트에도 연결되지 않은 옛 화면. `setGenre` 미정의·`GenreSelector`에 없는 props를 `@ts-expect-error`로 표시만 했다.
- `constants/colors.ts` `GENRE_META`에 `bg`가 없는데 장르 선택·어드민 화면이 `bg`를 읽는다(배경 없음으로 그려짐).
