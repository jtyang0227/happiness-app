# PROJECT MEMORY — Happiness 한 장 요약 (2026-10-22 기준)

> 새 세션은 이 문서를 먼저 읽고, 세부는 `CLAUDE.md`(약 2000줄)에서 해당 절만 찾아 본다.
> 클라우드 컨테이너는 매번 새로 만들어지므로 **저장소에 커밋된 문서만 다음 세션에 남는다** — 이 파일이 그 "메모리"다.
> 내용이 바뀌는 작업을 끝내면 이 파일의 해당 줄도 같이 고친다(길게 쓰지 말고 한 줄씩).

## 1. 제품
- **사진작가 포트폴리오 + 업무 앱.** "보여주기(포트폴리오·작업 노트) → 일 받기(문의·예약) → 일 처리하기(일정·약속·납품·수금)".
- 운영 주소: 웹 `https://happiness.io.kr`(Vercel), API `https://api.happiness.io.kr`(Railway). 별도 저장소 **happiness-admin**(운영자용)과 DB를 공유한다.
- 포트폴리오: 템플릿 4종 + **직접 구성(BLOCKS)** — 새 블록은 서버 `PortfolioLayoutValidator.BLOCK_PROPS` + 웹 `blocks/blockRegistry.js` 두 곳에 추가.
- **SNAPDAY 출사(모임 안, 새 API·`apps/web`만 — 컷오버 후 운영)**: 월간 출사 투표(`/gatherings/polls`)→확정→모임, AI 계절 추천, 출사 시작/종료, 스토리 편집기, 베스트 포토. 문서 `planning/snapday/`.
- 웹 첫 주소 `/`는 전시 모드(12-23, 화면 가득 사진 벽) — 홈 화면에 설치한 앱도 전시부터. 웹 메뉴 4개: **둘러보기**(`/explore`, 공개 — 12-23부터 맨 위 섹션 막대 출사(회원은 홈)·전시·사진·작업, 첫 섹션 맨 위는 사진 벽, 메인은 비로그인 출사 초대장 만들기(12-11) / 로그인 "지금 할 일" 카드 + 사진 벽(12-06, 출사 종이·지도는 칩 안), 사진·작업 목록은 `?tab=`) · **내 작업**(`/series`) · **업무**(`/workspace` 허브 + 문의·예약·일정·약속·납품 탭) · **모임**(`/gatherings`) + "＋ 올리기"(2026-12-03부터 누르면 바로 사진첩 → 고르면 바로 올라감, 진행·묶기·되돌리기는 아래 알림 `UploadTray`; `/photo/new`는 큰 버튼 하나. **2026-12-06 웹 사진 편집기·보정 제거** — `/editor`는 `/photo/new`로 이동, `/photo/:id/edit`는 정보만 고치는 `PhotoEditPage`, 보정은 작가 PC 라이트룸(`docs/ADOBE_MCP.md`)).
- 모바일(Expo) 탭: 둘러보기(사진·작업·팔로우) · 갤러리(내 사진) · ＋ · **업무**(할 일 카드 + 7일, 문의함·예약·일정·약속·납품으로) · 프로필 (2026-12-10 피드 탭 → 업무).

## 2. 스택·구조
| 영역 | 기술 | 위치 |
|---|---|---|
| 백엔드 | Spring Boot 3.4.5, Java 21 빌드, JPA+JPQL, feature 패키지 | `backend/src/main/java/com/happiness/app/<feature>/` |
| DB 스키마·계약 테스트 | **Prisma 7** 스키마·마이그레이션(스키마 주인), HTTP 계약 테스트, 운영 스크립트 — NestJS 서버 코드는 12-15 R10에서 삭제(이력) | `apps/api/` (`README.md`) |
| API 서버(운영, 12-15~) | **axum + sqlx (Rust)** — 유일한 API 서버(TS 245경로를 옮긴 뒤 TS·프록시는 삭제). 배치·SSE도 이 프로세스, 수동 배치 `happiness-api-rs batch <작업>` | `apps/api-rs/` (`README.md`, `PLANNING_rust-migration.md`) |
| 웹 | React 18 CRA, React Router v6, **inline style만**, Context(Redux 없음) | `frontend/src/` |
| 모바일 | React Native 0.88 + **Expo SDK 58**(작업 브랜치, 실기기 확인 전 — master는 SDK 49) + React Navigation 7, 전 파일 TS | `mobile/` (실제 네비게이터는 `src/navigation/AppNavigator.tsx`) |
| DB | dev H2(create-drop) / prod Supabase PostgreSQL(**ddl-auto: update**, 풀러 때문에 `prepareThreshold: 0`) | |
| 기타 | Supabase Storage, Upstash Redis(장애 시 통과), Firebase Analytics(웹, `utils/analytics.js`, env 없으면 꺼짐), Gemini 챗봇, 읽기 전용 MCP 서버(`mcp-server/`) | |

## 3. 검증 명령 (이것만 쓴다)
- 백엔드: `cd backend && ./gradlew clean build -x test` + `./gradlew test` → 결과는 `build/test-results/test/*.xml`의 `tests= failures=`로 확인 (현재 **70개** 통과 — `CoreFlowIntegrationTest`·`ClientIpTest`·`ImageSignatureTest`·`UploadImageShrinkerTest`·`InquiryEmailServiceTest`·`JwtTokenProviderTest`).
- API(Rust): `cd apps/api-rs && cargo build --release && cargo test --release`(단위 + 공유 타입 경로 대조) + 로컬 `apps/api/scripts/dev-env.sh up`(Rust 8090) → `cd apps/api && npm run test:contract`(12-15 기준 158 통과 + 1 건너뜀). 테스트 코드 타입은 `cd apps/api && npm run typecheck`.
- 웹: `cd frontend && CI=true npm run build` → "Compiled successfully." (새 화면은 `App.jsx`에 `lazyPage()`로 등록)
- 운영 웹 `apps/web`: `npm run typecheck`·`npm test`·`npm run build`(**webpack** — Turbopack 인라인 스크립트가 CSP를 깨서, `postbuild`가 인라인 스크립트 검사). 새 외부 스크립트는 `vercel.json`·`public/_headers` CSP `script-src`에 추가(2026-12-13).
- 모바일: `cd mobile && npx expo export --platform web` → "Finished saving JS Bundles"(SDK 58부터는 "Exported:"). 의존성 맞추기는 Expo API가 막혀 있어 `EXPO_OFFLINE=1 npx expo install --fix -- --legacy-peer-deps`. 로그인 후 화면은 `--dev` 번들 + 로컬 bootRun으로 확인 가능(`secureStorage.web.js`).
- 로컬 서버 종료는 포트로: `fuser -k 8080/tcp 3000/tcp` (`pkill -f`는 내 셸까지 죽인다).
- 클라우드 세션은 egress 정책상 `*.vercel.app` 등에 못 붙는 때가 있다 → 배포 상태는 `gh api repos/jtyang0227/happiness-app/commits/<sha>/statuses`·`/deployments`로 본다. 12-29에는 `https://happiness.io.kr`이 열려서 로컬 Chromium(`proxy: { server: process.env.HTTPS_PROXY }`)으로 운영 화면을 직접 확인했다(글꼴 CDN만 막힘).

## 3-1. 개발 환경 (새 컨테이너에서 다시 만들기)
- 클라우드 컨테이너: Node 22, Java 21(Gradle 9.5 wrapper), PostgreSQL 16(`pg_ctlcluster 16 main`), redis-server, Chromium+Playwright 기본 설치.
- **로컬 환경 한 번에**: `apps/api/scripts/dev-env.sh up > /tmp/happiness-dev/up.log 2>&1` → PG 역할·DB `happy/happy@localhost:5432/happiness`(Prisma migrate),
  Redis 6379, 가짜 Supabase 54321, Rust API 8090(`apps/api-rs/target/release`, 없으면 빌드). `status`·`down` 지원, 로그 `/tmp/happiness-dev/*.log`.
  파이프(`| tail`)로 받으면 백그라운드 서버가 파이프를 잡아 명령이 안 끝난다 → 파일로 받을 것.
- `apps/api/.env`(커밋 금지)는 스크립트가 `.env.example`에서 로컬 DB 주소로 만든다. `JWT_SECRET`은 비워 두면 개발 기본값.
- 계약 테스트의 준비용 DB 조작(`test/contract/db.ts`)은 `DATABASE_URL`(기본 로컬 PG)을 쓴다.
- 외부 사이트(`*.happiness.io.kr`, 카카오·구글·네이버 API 등)는 egress 정책으로 막혀 있다 — OAuth 성공 경로는 로컬에서 확인 불가.
- **토큰 만료 후 재개**: `DESIGN_PROMPTS/planning/PROMPT_resume.md`("WORK_QUEUE 이어서 진행해줘. PROMPT_resume.md 절차대로.").

## 4. 작업 방식 (사용자 고정 규칙)
- 브랜치 `claude/photo-sorting-algorithm-mv383n`에서 작업 → push → `git push origin <branch>:master`(fast-forward, 강제 push 금지). PR은 요청 시에만.
- 커밋 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` + `Claude-Session:` 줄. 커밋·코드에 모델 ID 쓰지 않음.
- 여러 단계 작업은 `DESIGN_PROMPTS/planning/WORK_QUEUE.md`에 먼저 적고 항목마다 커밋. 새 세션은 큐 → `git log` 대조 → 재개.
- UI 작업은 `DESIGN_PROMPTS/design/DESIGN_PROMPT_<feature>.md` 먼저, 기획은 `DESIGN_PROMPTS/planning/`. 메시지에 "기획"이 있으면 `/loop`.
- 끝나면 CLAUDE.md 반영 + 빌드/테스트 + 커밋·push, 보고는 한국어로 "변경 / 검증 / 주의" 순서.
- 사용자가 채팅에 비밀번호를 적은 적이 있다 — **저장·재사용 금지.**
- **AI 기능·에이전트 작업은 `planning/GUIDE_ai-agent-security.md` 먼저**(작업 시작 프롬프트·체크리스트), 공통 안전장치 `apps/api-rs/src/ai.rs`, 끄기 `AI_DISABLED=1`.

## 5. 디자인 규칙
- **토큰·공통 컴포넌트는 `design/DESIGN_SYSTEM.md` 한 곳**(12-24, 실물 견본 `/design-system`). `COLORS`에 색을 더하면 `theme.css`에도 — 단위 시험이 막는다.
- **작업 순서 = Sketch Before Code(2026-11-30)**: 새 화면·큰 UI 변경은 구조·흐름 → 같은 화면 시안 2~3개 → 사용자 확인 → 개발(7단계 PHASE). 작은 수정은 바로. `design/DESIGN_GUIDE_sketch-before-code.md`.
- **2026-11-29 Cosmos 모노크롬으로 전환(브랜치, master 반영은 사용자 확인 후)** — 브랜드 검정 `#111111`, 페이지 흰색, 옅은 면 `COLORS.fill`, 다크 영역 강조 `darkAccent`(흰색), Pretendard. 기준 `design/DESIGN_PROMPT_cosmos-monochrome.md`. 아래 Toss 줄은 구조만 유효.
- **Toss 디자인 시스템**: 브랜드 컬러 `#3182F6` 하나, 배경 `#F2F4F6`, 카드 흰색, 플랫(블러·그라디언트·컬러 그림자 금지, 회색 그림자만). 토큰은 `constants/colors.js`(웹·모바일).
- 예외: 이미지 뷰어·에디터는 중립 다크(`#111417`/`#1A1E22`), 풀블리드 사진 위 컨트롤만 glass 허용(슬라이드쇼·PhotoViewer).
- 인터랙션(웹, 12-15): 숫자 `CountUp`, 선택 `SegmentedControl`, 인원 `Stepper`, 오류 칸은 `aria-invalid` + `shakeFirstInvalid`, 완료는 `SuccessCheck`, 배지는 `key={count}`+`ui-badge-pop` — `design/DESIGN_PROMPT_interaction-patterns.md`.
- 아이폰(웹): 화면 높이는 `var(--app-vh)`(100vh 금지), 아래 고정 막대는 `env(safe-area-inset-bottom)` 더하기, 입력란은 휴대폰에서 16px(global.css가 강제) — `design/DESIGN_PROMPT_iphone-fit.md`.
- 아이콘은 이모지/유니코드, 외부 UI 라이브러리 추가 금지. 공통 `Button`·`Input/FormField`, 스켈레톤 + 빈 상태 필수, WCAG AA(`successText` #007A45처럼 대비 맞춘 토큰).

## 6. 반복해서 터진 함정 (먼저 의심할 것)
1. **응답 래퍼가 컨트롤러마다 다르다** — 대부분 `ApiResponse{success,code,message,data}` → 프론트는 `res.data.data`, `/api/photos`·`PhotoController`는 `{status,data}`. 언래핑 실수로 "항상 비어 있음"이 여러 번 났다.
2. **4xx가 500으로 바뀜** — 예외 핸들러 누락. `GlobalExceptionHandler`가 `ResponseStatusException`·`IllegalArgumentException`을 처리하니 서비스에서는 이 둘을 던진다.
3. **요청의 `memberId`를 믿는 IDOR** — 쓰기 API는 `SecurityUtil.getCurrentMemberId()` 기준, 본인/관리자 확인(`isSelfOrAdmin`). 2026-10-22 점검으로 팔로우·피드·태그·공유·AI 태그·납품 승인까지 정리.
4. **존재하지 않는 API 경로 호출**, **Jackson `isXxx` 필드명**(`isActive` → JSON `active`), 정규화(소문자·trim) 전 비교, 프론트·서버 검증 규칙 불일치.
5. 웹 access token은 메모리에만 → 새로고침 직후 공개 GET에는 토큰이 없어 "…ByMe" 값이 항상 false(인증 경로로 따로 조회).
6. hover에 `transform`을 쓰는 카드에 등장 애니메이션을 같은 요소에 주면 hover가 죽는다 → wrapper/inner 분리.
7. **공개·인증 요청의 401을 토큰 만료로 처리하면** apiClient가 `logout()`→`/login` 새로고침을 돌려 오류 문구가 사라진다(틀린 비밀번호가 "아무 반응 없음"으로 보였던 원인). 인증 요청은 인터셉터 예외 목록에 둔다.
8. 모바일 네이티브 전용 모듈은 `*.web.js` 스텁으로 웹 번들에서 뺀다(metro 커스텀 리졸버는 동작 안 함). 서버 주소는 `mobile/constants/config.js` 한 곳.
9. **Spring `XssProtectionFilter`가 쿼리·폼 파라미터·헤더를 HTML 이스케이프**한다(JSON 본문 제외) — `&`·`"` 같은 문자가 든 검색어는 `&amp;`로 비교된다. TS 전환에서도 같은 표로 재현(`apps/api/src/common/escape-html4.ts`).
10. **웹 요청을 짧게 끊지 않는다** — 무료 서버는 유휴 15분이면 잠들고 깨는 데 1~2분이다(깨어나기를 기다리는 한도는 `WAKE_LIMIT` 4분). 기본 제한은 `apps/web/src/utils/serverWake.ts` `REQUEST_TIMEOUT`(90초), 6초 넘으면 "깨어나는 중" 알림 하나. 잠든 서버는 요청을 바로 끊기도 해서 `wakeServer()`가 깨어난 뒤 다시 보낸다 — API는 `apiClient`로 부른다.

## 7. 운영·배포 현황
- **2026-12-15 운영 API = Rust**(`apps/api-rs`, Render Docker, `API_TS=off`) — 아래 줄의 "운영 API = TS"는 12-14까지. 배포는 여전히 Manual Deploy(또는 Deploy Hook).
- **2026-12-01 TS 컷오버 완료**: 운영 웹 = Vercel `happiness-app`(Root `apps/web`, 12-23부터 Next 서버 모드 — `vercel.json` Output `.next`, master push 자동, 배포 뒤 Actions `Web guard`가 점검·고장이면 되돌림), 운영 API = Render `happiness-api-ts`(`https://happiness-api-ts.onrender.com`, **자동 배포 꺼짐 → Actions `deploy-api-render`가 Secret `RENDER_DEPLOY_HOOK_URL`로 배포(없으면 Manual Deploy)**, 배치 켬). Spring 서비스는 Suspend, `backend/`·`frontend/` 코드는 삭제(C). 아래 Spring·CRA 관련 줄은 이력.
- **2026-11-27 새 배포로 교체 중**: 예전 Railway·Render·Supabase는 버리고 Spring `backend/`를 새 Supabase(서울, Session pooler)·Upstash·Render `happiness-api`(`https://happiness-api-tkvi.onrender.com`, Free·싱가포르, **push 자동 배포 없음 → Manual Deploy**)·Vercel `frontend`로. 무료 한도표·순서·되돌리기는 `PLANNING_free-hosting.md` "2026-11-27 갱신". 아래 Railway 줄은 예전 기록.
- Vercel: GitHub 앱 연동으로 master push마다 Production — 정상.
- Railway: GitHub 앱 연동, `backend/` 변경 시에만 배포. **2026-10-20 13:49(256718e) 이후 배포가 멈춰 있음(⏸ 사용자 대시보드 확인 필요)** — 그 뒤 백엔드 수정(비슷한 사진, 보드 공유, 계정 찾기, 개인정보, 신고·차단, 보안 점검)은 운영 API에 미반영. 재배포 관례: `backend/railway.toml`의 `# redeploy-trigger-N` 숫자 올리기.
- GitHub Actions: 백엔드는 `deploy-backend`가 테스트 통과 후 `backend/` 변경 시 `railway up --ci` + health 확인(2026-10-28). **Secret `RAILWAY_TOKEN` 없으면 건너뜀** — 등록 필요. 수동 배포는 Actions › CI/CD — Deploy › Run workflow.
- (12-23: 웹이 Next 서버 모드가 되어 아래 Cloudflare Pages 정적 배포 잡은 제거)
- **무료 전환 준비됨(11-06)**: 웹 Cloudflare Pages(`deploy-frontend-cloudflare`, Secrets `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID`), API Render Free(`render.yaml`), `keepalive.yml`(Variable `KEEPALIVE_URL`). 순서·되돌리기는 `planning/PLANNING_free-hosting.md`.
- 운영 DB 새 컬럼·테이블 SQL은 CLAUDE.md "운영 DB 수동 마이그레이션" 블록에 `IF NOT EXISTS`로 기록(ddl-auto update라 대개 자동 반영되지만 기록은 유지).

## 8. 사용자에게 남은 일 (코드로 못 하는 것)
- **인터랙티브 벽(12-29, 작품 열세 점, 웹은 운영 중)**: 실제 휴대폰에서 `happiness.io.kr`을 열어 빠르기·소리(아이폰은 무음으로도)·기울여 만지기 확인, PC 웹캠으로 "몸으로 만지기", 저장한 영상을 카카오톡·인스타그램에 올려 보기, 새 시험판(0.3)을 웹캠·빔프로젝터로 흰 벽에 쏴 보기, 실제 사진 10~20장, 윈도우 PC 사양 알려 주기.
- **전시장(12-24)**: 실제 휴대폰에서 `happiness.io.kr/exhibitions/hall` 빠르기·조작 확인.
- **Rust 전환 — 12-15 운영 반영 완료(Rust만, b2880d7)**: Render `happiness-api-ts`는 이제 Docker(`./apps/api-rs/Dockerfile`, Root 비움, 소스는 공개 저장소 주소 — GitHub 배포 기록·자동 배포 없음, 운영 커밋은 health `commit`으로) + `API_TS=off`. 되돌리기는 `PLANNING_rust-migration.md` 4-1(R10 뒤엔 65a0432 특정 커밋 배포 — `API_TS=off`는 그래서 Render에 남긴다). TS 코드는 12-15 R10(71a45c1)에서 삭제, 15:38 KST 운영 반영.
- **Google 로그인(12-11 설정 완료)**: Google Cloud 프로젝트 `happiness`(happiness-517405, 결제 계정 없음·무료), OAuth 클라이언트 "Happiness Web" (리디렉션 `https://happiness.io.kr/oauth/google/callback`), Render·Vercel 환경 변수 등록·배포 완료, 16:21 운영 첫 로그인 성공, 20:2x **프로덕션 게시**(브랜딩에 홈·`/privacy.html`·`/terms.html` 입력, 로고 없음·기본 범위라 심사 없음 — 로고를 올리면 인증 제출 필요). 보안 비밀은 만든 뒤 다시 안 보임(잃으면 클라이언트 화면 ⓘ › Add secret → Render `GOOGLE_CLIENT_SECRET` → 배포). 예전 비밀 `****4rdJ`는 22:48 사용 중지·삭제(지금은 `****qEtx` 하나). 모바일 Google 로그인은 미구현(네이티브 클라이언트 ID·빌드 필요).
- **보안(11-27)**: 채팅에 노출됐던 Supabase service_role 키 재발급 → Render 교체, 새 DB에 `supabase-lockdown.sql`, (12-13 철회: Render `APP_TRUSTED_PROXY_HOPS=1`은 넣지 않는다 — Render 앞 Cloudflare가 `CF-Connecting-IP`를 덮어써 지금 설정이 맞고, HOPS=1은 Cloudflare 엣지 주소를 골라 모두가 한 제한 칸을 쓴다).
- **새 배포 마무리(11-27)**: Render 비밀값 4개 → health UP → Vercel 배포 → 웹↔API 주소·CORS 연결 → `KEEPALIVE_URL` → Actions › Smoke → (선택) 도메인 → 마지막에 Railway·예전 Render 정리. Vercel Hobby는 상업적 사용 불가(수익 생기면 Cloudflare Pages).
- **모임 알림 보강 확인**: `gatherings.min_participants` 컬럼 추가(운영 반영) 승인, 진짜 푸시(FCM) 도입 여부 — `PLANNING_gathering-schedule-reminders.md` "사용자 확인".
- **캘린더 구독 주소**: 표 `calendar_feed_tokens` 운영 반영 승인(SQL은 CLAUDE.md 마이그레이션 블록), 새 API 서버에 `PUBLIC_API_URL`(예: `https://api.happiness.io.kr`) — 없으면 요청 주소로 만든다.
- **SNAPDAY 외부 키**: 새 API 서버에 `GEMINI_API_KEY`(AI 실제 추천)·`HOLIDAY_API_KEY`(공공데이터포털 특일 정보) — 없으면 샘플·수동 공휴일 등록.
- **TS 전환 컷오버(11b)**: **먼저 운영 DB에 SNAPDAY 표 추가 + Prisma 기준선 기록**(`apps/api/scripts/prisma-baseline.sh app check→apply→resolve`, 어드민도 — B-1 "먼저"). 그다음 `DESIGN_PROMPTS/planning/PROMPT_ts-cutover.md` "B 상세" 순서대로(새 서비스 2개 → 어드민 API → 도메인 → Spring 중지+배치 → 웹 `WEB_APP_DIR` → 어드민 웹 → master 병합 승인). 각 단계 뒤 Actions › Smoke. 끝나면 "B 끝났어" → Claude가 C(정리).
- **어드민 이관 결정(TS 전환 11단계 전)**: 운영 Spring 어드민의 `DB_SCHEMA`(기본 `admin` — 앱 데이터가 아니라 자기 스키마만 봄)를 그대로 둘지 앱 데이터와 합칠지, happiness-admin 저장소를 README만 남기고 보관할지. 운영 어드민은 7월 master(c35e964)라 새 어드민 API 전에 `apps/api/prisma/admin/upgrade/2026-11-25_july-to-november.sql` 실행(lazy-init 500은 운영에 없는 11월 브랜치 버그).
- **Supabase 잠금**: `apps/api/db/supabase-lockdown.sql`을 SQL Editor에서 실행(공개 anon 키로 테이블 직접 접근 차단). happiness-admin이 REST(anon 키)로 DB를 읽는지 먼저 확인.
- 무료 전환: Render Blueprint 연결·값 입력 → `KEEPALIVE_URL` → `api` DNS 전환·Railway 중지 → Cloudflare 토큰 2개 등록 → 웹 도메인 전환·Vercel 해제(`PLANNING_free-hosting.md`).
- Firebase: 웹 앱 만들고 Vercel에 `REACT_APP_FIREBASE_*` 5개 → 재배포, GA4 향상된 측정의 "브라우저 기록 기반 페이지 변경" 끄기.
- GitHub Secret `RAILWAY_TOKEN`(Railway 프로젝트 토큰) 등록 → 백엔드 자동 배포 개통, 서비스 이름이 happiness-app이 아니면 Variable `RAILWAY_SERVICE`.
- Railway: `JWT_SECRET` 설정 확인(없으면 재시작마다 로그인 풀림), 멈춘 배포 원인 확인 후 재배포, 메일(`MAIL_*`)·`FRONTEND_URL`.
- 앱 스토어(12-07 사용자: 비용이 들어 보류 — 무료 PWA 설치로 대체, 나중에 하면): `planning/MOBILE_STORE_RELEASE.md` 2절 순서(Apple $99·Play $25·Expo 가입 → `eas init`·`update:configure` → preview 실기기 확인 → production 빌드·제출 → 등록 정보·데모 계정), `support@happiness.io.kr` 수신 확인.

## 9. 최근 큰 작업 (최신순, 자세한 건 커밋·문서)
| 날짜 | 커밋 | 내용 | 문서 |
|---|---|---|---|
| 12-29 | 69d89e7c (운영 반영 21:43 KST) | 첫 화면 더 흥미롭게 — 만지지 않아도 작품이 저절로 공연하고 다음 작품으로 넘어감(다시 오면 두 번째 공연), 새 작품 셋(낱장·조각·만화경, 모두 열세 점), 기본 그림 일곱 장, 내 사진 걸어 보기·영상 저장, 몸(PC 카메라)·자판·기울이기로 만지기, 벽 엔진 9.5MB → 3.3MB(걸어 다니는 전시장에 들어가면 공식 엔진을 하나 더 받는다). 웹만·서버 변경 없음. 실제 휴대폰·그래픽카드 속도, 소리, 웹캠, 아이폰 허용 창 미확인 | `design/DESIGN_PROMPT_first-screen-show.md` |
| 12-29 | cad111ca (운영 반영 11:46 KST) | 인커전에 멀리서 떨어지는 지구 — 들어서면 저녁 하늘 멀리 한반도가 불빛으로 빛나는 지구가 통째로 떠 있고, 약 55초 동안 천천히 떨어져 산과 한강, 거꾸로 선 서울로 이어진다. 떨어지는 조각·거꾸로 떠오르는 재·먼저 닿는 구름. 한 바퀴 96초 → 120초. 웹만, 실제 휴대폰·소리·VR 미확인 | `planning/PLANNING_incursion-room.md` |
| 12-29 | c6c4b64 (운영 반영 09:09 KST) | 만지는 사진 벽 작품 열 점 — 모래에 수면·비단·유리창·비늘·먹·현·유화·나비·암실을 더함(Godot `apps/wall`). 작품마다 소리, 사진 석 장마다 다음 작품, 손을 멈추면 사진 원본 그대로(픽셀 검사). 웹은 올 때마다 다른 작품부터 + 작품마다 화면 `/exhibitions/wall/:piece` + 소리 단추. 창 크기가 바뀔 때 다른 사진으로 튀던 것과 모래를 살짝 만지다 멈추면 다음 사진이 남던 것(둘 다 전부터 운영에 있던 것) 수정. 웹만·서버 변경 없음. 운영 주소에서 열 점이 켜지고 손에 반응하는 것 확인, 실제 휴대폰·그래픽카드 속도·빔프로젝터·센서·소리는 미확인 | `design/DESIGN_PROMPT_wall-works.md` |
| 12-28 | d4f08dce (운영 반영) | 모네의 하루 다시 만들기 — 벽을 두른 띠 대신 원작 여섯 점이 둘러선 연못 정원(붓질 하늘·버들·수련·다리), 그림을 따라 걷는 만큼 해가 움직임. 웹만 | `planning/PLANNING_monet-room.md` 7절 |
| 12-28 | 40f7e3b (운영 반영 14:30 KST, 서버 d16e439) | 핀 정확도 재기와 고치기 — 질문 171개, 확인용 79개 기준 71% → 78%(Gemini 켬), 10초 넘게 기다린 답 9개 → 0개(7초씩 두 번). 말로 적은 날짜·인원 읽기. 서버만, 스키마 변경 없음 | `apps/api/eval/pin/README.md` |
| 12-28 | a291f152 (운영 반영) | 전시방마다 다른 인터랙션 1단계 — 비(꾹 누르면 멈춤)·반딧불(가만히 서면 모임)·후지산(그림 속 후지산 찾기) + 세 방 질감·빛 다듬기(파리의 오후도 같은 전시실이라 함께). 웹만, 실제 휴대폰·소리·VR 미확인 | `planning/PLANNING_exhibition-interactions.md` |
| 12-28 | (이번 커밋) | 사진 벽이 512px 썸네일 대신 원본(최대 2048px)을 받던 것 수정 — 작은 칸 사진 주소는 `utils/photoSrc.ts` `gridPhotoSrc`(`imageUrl512`는 옛 사진만 작은 파일). 목록 사진 6곳 지연 로딩, 다크룸은 마우스 이동 때 조명만 바꿈. 웹만. 남은 후보: 관리자 사진 목록 페이지 나누기, 모임·프로필 사진 썸네일(서버) | — |
| 12-28 | 35df68be·6051582e (운영 반영 17:26 KST) | 전시방 "내려오는 지구"를 "인커전"으로 다시 만듦(`/exhibitions/incursion`, 옛 주소는 넘김) — 기와지붕에서 보는 해 질 녘 서울과 머리 위에 거꾸로 매달린 똑같은 서울, 오가는 로켓, 위아래 버섯구름과 빛의 고리. NASA 지구 사진은 이제 쓰지 않음. 전시방은 모두 제목을 먼저 보여 준 뒤에 방을 짓는다. 웹만, 실제 휴대폰·소리·VR 미확인 | `planning/PLANNING_incursion-room.md` |
| 12-28 | 78b8f63 (운영 반영 13:55 KST) | 새 전시방 "내려오는 지구"(`/exhibitions/falling-earth`) — 벚꽃 핀 밤 호숫가에서 머리 위 지구가 내려와 내가 선 땅과 부딪힌다. 가까워지면 서울 송파구(석촌호수·매직아일랜드·롯데월드타워·잠실 아파트·종합운동장·한강 다리)가 거꾸로 매달려 다가온다. 지구 사진은 NASA 원본(출처 표시 유지). 분위기는 `looks.ts` `LOOK` 한 줄로 바꿈. 웹만·서버 변경 없음, 실기기 속도 미확인 | `planning/PLANNING_incursion-room.md` 이력 |
| 12-24 | c2abfcd(PR #15)·(이번 커밋) | 별도 Spring 서버 `apps/discovery-api` 병합(Java 25·Boot 4.2·pgvector·Kafka·양자 내성 암호, 합성 데이터 — 운영 배포 안 함, 운영 앱과 분리). 검색 키워드 비중 0.2 → 0(확인 문항 190개 측정, 이름 검색 그대로) | `apps/discovery-api/README.md`, `apps/discovery-api/docs/EVAL.md` |
| 12-24 | (이번 커밋, 브랜치 `claude/project-thread-2443h0` — 운영 미반영) | 핀 "화면에서 따라 하기" — 순서가 있는 답에서 누르면, 그 화면의 누를 단추에 테두리와 말풍선을 붙인다. 핀은 대신 누르지 않고 지우기 단추는 글로만. 웹 + 안내 문장(서버), 스키마 변경 없음 | `design/DESIGN_PROMPT_happy-app-guide.md` "화면에서 따라 하기" |
| 12-24 | e761dd1 (운영 반영) | 핀의 단계별 안내 — 할 일 40여 가지를 실제 단추 이름과 순서로 답함(`happy_steps.rs`). 단추 이름이 웹 소스에 없으면 `cargo test`가 실패. 서버만·스키마 변경 없음 | `design/DESIGN_PROMPT_happy-app-guide.md` "단계별 안내" |
| 12-24 | 3ed2dbd (운영 반영) | 문의·예약 답장 준비 — 문의함·예약 관리의 "답장 준비"를 누르면 핀이 일정·가격표·예약 주소로 초안을 써 두고, 회원이 고쳐서 복사하거나 메일 앱으로 보낸다. 규칙만 쓰고 AI로 보내지 않음, 새 표 없음. 핀 답에 댓글 지우는 법 추가 | `design/DESIGN_PROMPT_reply-draft.md` |
| 12-24 | (이번 커밋) | 운영 오류 문구 — 웹이 15초에 요청을 끊어, 서버가 깨어나는 중이거나 핀(AI) 답이 늦으면 "서버 응답이 늦어요"·"불러오지 못했어요"가 뜨던 것. 90초까지 기다리고 6초 넘으면 이유를 알린다. 웹만·서버 변경 없음 | 6절 10번 |
| 12-24 | f6225f5 (운영 반영) | 디자인 시스템 문서·견본 화면 `/design-system`(색 값 일치·글자 대비 시험), 베스트 포토 순위에 SWR 첫 적용(봤던 달은 바로 보임). 웹만·서버 변경 없음 | `design/DESIGN_SYSTEM.md` |
| 12-24 | 5b85ed1 (운영 반영) | 일본 미디어 아트 전시장 두 곳(teamLab Planets TOKYO, 動き出す浮世絵展)의 관람 형식만 참고한 새 방 두 곳 — 반딧불 대숲(`/exhibitions/firefly-grove`, 모두 새로 만듦)·에도의 사계(`/exhibitions/edo-seasons`, 히로시게 판화 12점 시카고 미술관 CC0 + 방 안에 내리는 꽃잎·비·단풍·눈). 웹만·서버 변경 없음, 운영 주소에서 두 방 입장 확인, 실기기 속도 미확인 | `planning/PLANNING_japan-media-rooms.md` |
| 12-24 | (이번 커밋) | 노들섬 전시장 입구를 아이콘으로만 — 둘러보기 전시의 큰 카드와 내 작업의 띠를 빼고 작은 아이콘(`HallIconLink`) 하나씩. 전시 목록 첫 카드는 "비". 웹만 | `design/DESIGN_PROMPT_gallery-godot.md` 맨 아래 |
| 12-24 | 5755345 (운영 반영) | 핀 답 품질 — 질문 155개 시험 묶음, 규칙이 틀린 답을 단정하지 않고 모르면 AI에게, AI에게는 실제 메뉴 가는 길과 없는 기능 목록을 줌. 서버만·스키마 변경 없음 | `design/DESIGN_PROMPT_happy-app-guide.md` 맨 아래 |
| 12-24 | 3655c7e (운영 반영) | 해피를 앱 길잡이로 — 모든 화면 오른쪽 아래 렌즈 해피 아이콘(누르면 휴대폰 시트·PC 오른쪽 패널), 길 안내·화면 설명·할 일·막힘·모임 맡기기를 한 대화로(`POST /api/happy/chat`, 47개 화면 안내 표 안에서만). 회원 사용법 도우미 창은 해피로 합침. **보이는 이름은 "핀"으로 바꿈**(코드 이름 `happy*`는 그대로) | `design/DESIGN_PROMPT_happy-app-guide.md` |
| 12-24 | (이번 커밋) | 해피 AI 비서 Agentic 1단계 — 긴 말은 Gemini가 읽어 여러 일·모임 칸·장소 후보로 계획(실행은 규칙·사람 확인 그대로, 키 없거나 실패하면 규칙). 운영에 `GEMINI_API_KEY`가 없어 지금은 규칙으로 동작 | `design/DESIGN_PROMPT_happy-chat.md` D |
| 12-24 | 864883a (운영 반영) | 전시 저장·공개·가격 — 웹 전시장에서 로그인하면 서버에 저장하고, 공개한 전시는 `/portfolio/:profileName/gallery`에서 로그인 없이 누구나 본다. 가격은 i를 눌렀을 때만. 운영 표 `pixel_galleries`·`photo_sales` 추가, 옛 도트 전시장 입구 숨김. 실제 휴대폰 미확인 | `design/DESIGN_PROMPT_gallery-godot.md` 맨 아래 |
| 12-24 | (이번 커밋, 웹 부분만 운영 반영) | 걸어 다니는 전시장을 웹으로 — `/exhibitions/hall`, 로그인 없이, 처음 약 13MB. 걷다가 사진을 보면 방향이 안 바뀌던 것 수정(끌기는 언제나 둘러보기, 시선을 되돌리지 않음), 시험판 0.9. 서버 저장·가격은 운영 표 확인 전, 실제 휴대폰 미확인 | `design/DESIGN_PROMPT_gallery-godot.md` 맨 아래 |
| 12-24 | (첫 화면 벽은 운영 반영, 전시장은 브랜치 `claude/project-thread-rrt1nk`) | 전시에 빛 효과 — 진짜 전시장에 8가지(그림자·가장자리 빛·빛줄기·번지는 빛·안개·비네트 켬, 빛 입자·색 보정 끔, F로 하나씩), 첫 화면 사진 벽에는 번지는 빛·비네트만. 멈춘 사진·작품 앞 사진은 픽셀 차이 0. 실기기 미확인 | `design/DESIGN_PROMPT_gallery-godot.md` "빛 효과 8가지" |
| 12-23 | (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 진짜 전시장 로그인·서버 저장 — 이메일 로그인, 꾸민 전시를 서버에 저장·불러오기·공개, 해피니스에 올린 내 사진 걸기, 이 기기 사진은 저장할 때 올림. 시험판 0.7. 운영에는 표가 없어 저장은 로컬에서만 확인 | `design/DESIGN_PROMPT_gallery-godot.md` "로그인·서버 저장" |
| 12-23 | (이번 커밋, 브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 진짜 전시장 가격을 서버에 — 표 `photo_sales`, `GET/PUT /api/photos/{id}/sale`, 웹 사진 정보 수정의 "판매 정보", Godot 전시장이 다른 작가 전시에서 읽음. 표 → master → Render 순서, 운영 표는 확인 전 | `design/DESIGN_PROMPT_gallery-godot.md` "가격을 서버에" |
| 12-24 | (이번 커밋) | AI 자료 블록 구분자 틈 막기 — 꺾쇠를 섞어 쓰면 지운 자리에 `<<<`·`>>>`가 다시 생기던 것(`ai.rs` `strip_delim`)을 3개 이상 이어진 꺾쇠를 통째로 지우게. API는 12-24 00:38 Render 배포·확인 완료 | `planning/GUIDE_ai-agent-security.md` |
| 12-23 | (이번 커밋, 운영 반영) | 첫 화면 전시 — 홈 화면에 설치한 앱도 둘러보기 대신 전시부터(`start_url` `/`, 예전에 설치한 아이콘도). 웹만, 실제 아이폰·안드로이드 아이콘은 미확인 | `design/DESIGN_PROMPT_home-exhibition-wall.md` |
| 12-23 | dc8a000 | AI DevOps 에이전트 3단계 — 로그에서 이슈 초안(`--issues`), 고치는 순서 `fix-issue` 스킬, 수정 검사 `npm run review-change`. 토큰·요금 없음, 합치기는 사람. 심은 버그로 로컬 확인, 실제 GitHub 이슈·PR은 아직 | `docs/implementation-roadmap.md` |
| 12-23 | 24f3162 (운영 반영 d61ba21) | AI DevOps 에이전트 2·4·5단계 — API 로그에 요청 번호·경로·코드 줄, 준비 상태 주소 `/actuator/health/readiness`, 마이그레이션 검토, 쿠버네티스 테스트용 차트(k3s에서 확인, kind 미실행). 스키마 변경 없음 | `docs/implementation-roadmap.md`, `docs/kubernetes-design.md` |
| 12-23 | 7c3c7f3 | 무료 AI DevOps 에이전트 1단계 — 설계 문서 6개, 읽기 전용 로그 분석·상태 확인 `apps/ops-agent`(비밀값·개인정보 가림, 로그 속 문장은 자료로만). 쿠버네티스는 테스트용만, 운영 변경 없음 | `docs/implementation-roadmap.md`, `docs/security-policy.md` |
| 12-23 | b00f7c7 (운영 반영) | 전시방 VR로 들어가기 — 헤드셋 브라우저에서만 단추가 보이고, 바닥을 가리켜 옮겨 가기·30도 끊어 돌기. 가짜 헤드셋으로 다섯 방 확인(운영 주소에서도), 실제 헤드셋 미확인 | `planning/PLANNING_exhibition-vr.md` |
| 12-23 | 7450777 (운영 반영 d61ba21) | 해피 AI 비서 — 대화로 맡기기(`/happy`: 한 줄로 모임 열기·할 일 확인·다음 날짜 묻기, 규칙만·모델 호출 없음·대화 저장 안 함) + 인스타 글 도우미(`/gatherings/:id/insta`: 베스트 순 사진·태그·캡션, 게시는 사람이). 스키마 없음 | `design/DESIGN_PROMPT_happy-chat.md` |
| 12-16 | 8a3e7a5 (운영 반영 d61ba21) | 다음 출사 날짜 투표(해피 A안) — 끝난 모임 모임장이 "날짜 물어보기"(해피가 같은 요일·시각 후보 3개 골라 둠) → 참여자 가능/어려워요 → 마감 알림 → "이 날로 열기"(폼 날짜 채움, 가능한 사람에게 알림). 새 표 2개 운영 DB 반영(12-23) | `design/DESIGN_PROMPT_next-outing-date-vote.md` |
| 12-23 | f06491c (운영 반영) | 새 전시방 세 곳(비 — 직접 만든 열린 들, 후지산 서른여섯 경치·파리의 오후 — 긴 전시실, 시카고 미술관 CC0 18점) + 모든 방 공간감(걸음 흔들림·부드러운 이동·전체 화면·관람 중 단추 숨김). 전시 목록 카드 다섯 장. 실기기 속도 미확인 | `planning/PLANNING_exhibition-rooms-2.md` |
| 12-23 | (브랜치 `claude/monet-day-room`, 운영 반영 전) | 두 번째 방 "모네의 하루" — 모네 그림 여섯 점(시카고 미술관 공개 이미지, CC0)이 벽을 두르고 빛이 새벽부터 해질녘까지 지나가는 방. 바닥 연못 비침·밤·합성 소리. 두 방 공통 부분을 `walkthrough.ts`·`WalkRoom`으로 뽑음. 실기기 속도 미확인 | `planning/PLANNING_monet-room.md` |
| 12-23 | 92b613e (운영 반영 23:32 KST, 코드 3732d8f) | 전시 모드 5차 — 여러 작업 이어 걸기(`work=5,8`, 작업마다 이름 장)·이 기기 재생 기록(날짜별 튼 시간·장면 수·못 뜬 사진, 이 기기에만 14일)·휴대폰 흰 벽에서 사진이 QR 아래에서 시작. 웹만·서버 변경 없음, 실기기·TV 미확인 | `design/DESIGN_PROMPT_exhibit-mode.md` 5차 |
| 12-23 | 7476b2f (운영 반영 22:57 KST) | 전시 모드 4차 — 천천히 움직일 때 앞 사진 가장자리가 비치던 버그 수정(운영에 있음), 방향이 다른 사진 두 장씩·이름 장·흰 벽·TV에 거는 법 안내. 모두 선택 항목(기본 꺼짐), 웹만 | `design/DESIGN_PROMPT_exhibit-mode.md` 4차 |
| 12-23 | a0692a6 (운영 반영) | 전시 모드 3차 — 순서 섞기·천천히 움직이기·작가 페이지 QR(직접 만든 인코더)·제목 아래 작가 이름·둘러보기 작가 전시에서 들어오는 길. 모두 선택 항목(기본 꺼짐), 웹만. | `design/DESIGN_PROMPT_exhibit-mode.md` 3차 |
| 12-23 | a0692a6 (운영 반영) | 전시 모드 2차 — 시간표(요일·시간마다 다른 작업·화면 끄기)·기기 저장(끊겨도·껐다 켜도 계속)·여러 화면 같이 넘기기. 웹만·설정은 주소에. 화면 관리·재생 기록은 새 표가 필요해 기획만. | `planning/PLANNING_exhibit-screens.md` |
| 12-23 | a0692a6 (운영 반영) | 전시 모드(`/exhibit/:profileName`, TV 전체 화면)·정책 3화면 App Router·BFF·오류 수집·배포 실패 시 자동 되돌리기. 웹이 정적 내보내기 → Next 서버 모드. | `design/DESIGN_PROMPT_exhibit-mode.md`, `apps/web/README.md` |
| 12-23 | (이번 병합, 운영 반영) | 둘러보기 섹션 막대(출사·전시·사진·작업) + 로그인 없이 보는 전시 — 걸어서 보는 방 "솟는 물"(three.js, 들어갈 때만 내려받음)과 작가 전시. 전시 섹션에서 사진 벽(전시 모드 `/`)으로도 간다. 웹만·서버 변경 없음, 사용자 12-23 18:08 승인으로 master 반영. 실기기 속도 미확인 | `planning/PLANNING_explore-section-modes.md` |
| 12-23 | (이번 커밋, 운영 반영) | 전시 모드 — happiness.io.kr로 들어오면 로그인 없이 화면 가득 만지는 사진 벽(Godot 웹), 아래 단추로 둘러보기. 둘러보기 맨 위에도 같은 벽. 사진 먼저·엔진은 뒤에, 느린 기기는 사진만. CSP에 `'wasm-unsafe-eval'`. 실기기·사파리 미확인 | `design/DESIGN_PROMPT_home-exhibition-wall.md` |
| 12-23 | bfff345 (작업 브랜치) | 인터랙티브 벽 시제품(Godot, `apps/wall`) — 다가가면 밝아지고, 손대면 사진이 빛 알갱이로 흩어져 다음 사진, 멈추면 사진만. 마우스·터치·웹캠·벽 센서(TUIO), 사진은 폴더로. 실제 카메라·센서·빔프로젝터 미확인 | `design/DESIGN_PROMPT_exhibition-wall.md`, `apps/wall/README.md` |
| 12-23 | (문서) | 인터랙티브 전시 기획안 — 목표는 그라운드시소 같은 실제 전시장. 벽 하나(Godot) → 벽·바닥(언리얼) → 작은 전시 → 제안 | `planning/PLANNING_interactive-exhibition.md` |
| 12-23 | (이번 커밋, 브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 진짜 전시장 사진에 집중 — 가격·이름표·하트·메뉴는 평소에 숨기고 i·메뉴를 눌렀을 때만, 작품 앞에서는 정면·둘레 조명 가라앉음. 실기기 미확인 | `design/DESIGN_PROMPT_gallery-godot.md` "사진에 집중" |
| 12-23 | c0af4ef (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 진짜 전시장 가격·인스타그램 — 작품 정보 판, 작품 목록과 가격, 벽 이름표 가격·판매됨 빨간 점, 구매 문의(글 복사 + 인스타그램 열기, 결제 없음). 가격은 이 기기에만, 서버 저장은 칸 추가 확인 필요 | `design/DESIGN_PROMPT_gallery-godot.md` |
| 12-23 | 23a130c (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 진짜 전시장(Godot) 3단계 — 만지면 반응: 조명 분위기, 좋아요·한마디, 관람객과 인사·같이 보기, 걸어가서 가벽 밀기, 의자, 사진 찍어 벽에 걸기, 작은 지도. 실기기·소리 미확인 | `design/DESIGN_PROMPT_gallery-godot.md` "3단계" |
| 12-23 | 3ab7e05 (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 진짜 전시장(Godot) 2단계 — 전시장 1·고르기, 돌아다니는 관람객, 내 사진 넣기, 이 기기에 저장, 바닥 4종, 의자·소리, 윈도우·맥 시험판. 카메라 검사 기준은 ccb87d8에서 바로잡음, 실기기 미확인 | `design/DESIGN_PROMPT_gallery-godot.md` "2단계" |
| 12-22 | (8d0d87d, 브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 진짜 전시장(Godot 4.8) 1단계 — 사용자 결정으로 도트·HTML 대신 게임 엔진으로 새로. 전시장 2를 걷기·가벽 밀기·액자·원본 보기, PC·세로 화면. 아직 저장 안 됨, 실기기 미확인 | `design/DESIGN_PROMPT_gallery-godot.md`, `apps/gallery/README.md` |
| 12-21 | bb148be (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 3D 캐릭터 시점 — 3D로 걷기에서 내 캐릭터가 보인다(뒤에서 따라가는 카메라, 기본). "내 눈으로 보기"로 바꿀 수 있고 기기에 기억, 3D에서도 캐릭터 고르기. 벽에 막히면 카메라가 다가옴. 서버·표 변경 없음, 실기기 미확인 | `design/DESIGN_PROMPT_pixel-gallery.md` "3D 캐릭터 시점" |
| 12-21 | 86a89ee (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 기본 그림 액자 — 새 전시장에 기본 그림 액자가 미리 걸려 있고(`photoId 0`, 표 변경 없음), 누르면 내 사진으로 바꾼다. 액자에는 썸네일만, 액자를 누르면 걸어가서 원본이 열린다(위에서 보기·3D). 기본 그림은 도장·다음 사진에서 뺌, 공개는 내 사진 1장 이상. 휴대폰에서 고르는 창이 바로 닫히던 문제 수정 | `design/DESIGN_PROMPT_pixel-gallery.md` "기본 그림 액자" |
| 12-21 | faff942 (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 3D로 걷기 — 관람 화면에 "3D로 걷기 ↔ 위에서 보기" 전환(three.js 0.187.0, 3D를 켤 때만 내려받음 약 143KB gzip), 1인칭 걷기·둘러보기·누른 곳으로 걷기, 도트/선명 보기, 도장·사진 창·지도·다음 사진 그대로, WebGL 없으면 위에서 보기로. 서버·표 변경 없음, 실기기 미확인 | `design/DESIGN_PROMPT_pixel-gallery.md` "3D로 걷기" |
| 12-21 | dfca632 (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 게임 스킬 대조 — 스킬 `game-feel`·`game-ui-ux` 추가, 도장 효과가 사진 창에 가려지던 것 고침(닫은 뒤 번쩍·+1·도장), 액자 앞 눌림, 차가운 그림자. 서버·표 변경 없음 | `design/DESIGN_PROMPT_pixel-gallery.md` "게임 스킬 대조" |
| 12-21 | ef042ad (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 그림 다듬기 — 벽에 높이(앞면·윗면), 바닥 결(널빤지·판석·타일), 불 꺼진 전시장에 액자 조명(관람만), 입체 액자, 걷기 통통·안 본 액자 반짝임·도장 표시, 방 위 HUD 도트 패널. 게임 스킬은 못 찾음(스킬 목록 사이트 막힘). 서버·표 변경 없음 | `design/DESIGN_PROMPT_pixel-gallery.md` "그림 다듬기" |
| 12-21 | b9b38b6 (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 PC·휴대폰 편의 — 관람: 누르고 있으면 계속 걷기·끌어 걷기·확대/축소·다음 사진 ›·큰 지도·PC 단축키. 꾸미기: 격자가 한 화면에, 되돌리기·다시 하기·확대 단추를 격자 옆에, PC 단축키·놓일 자리 미리 보기. 서버·표 변경 없음 | `design/DESIGN_PROMPT_pixel-gallery.md` "PC·휴대폰 편의" |
| 12-21 | 1cbdcfe (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 캐릭터 고르기 — 우리가 그린 동물 12종(먼작귀 등 남의 캐릭터는 저작권으로 쓰지 않음), 종류·털 색·목도리 색. 작가는 꾸미기에서 기본 캐릭터, 방문객은 관람 화면에서 내 캐릭터(이 기기에 기억). 표 변경 없음 | `design/DESIGN_PROMPT_pixel-gallery.md` |
| 12-21 | 5dd52f7 (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 4차 — 노들 평면도대로 전시장 모양(1관 30×35m·고정 벽·작은 방·출입문 4, 2관 30×20m ㄱ자·기둥·출입문 2), 한 칸 1.25m, 출입문엔 액자 불가, 바깥은 어둡게. 모양 목록은 웹·Rust 두 곳에 같이 | `design/DESIGN_PROMPT_pixel-gallery.md` |
| 12-21 | 5e97327 (브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 3차 — 방 크기·벽 그리기 대신 노들갤러리 전시장 1(837㎡, 가벽 14)·2(492㎡, 가벽 8) 고르기, 바깥 벽·출입문 고정, 가벽을 놓고 끌어서 밀기·돌리기·빼기(걸린 액자 함께 이동), 휴대폰 크게 보기 | `design/DESIGN_PROMPT_pixel-gallery.md` |
| 12-21 | (이번 커밋, 브랜치 `claude/project-thread-rrt1nk` — master 미반영) | 픽셀 전시장 2단계(A안 위에서 보는 방) — 작가가 벽을 세우고 내 사진을 걸면 방문객이 도트 캐릭터로 걸으며 관람(Phaser 4.3.0, 그 화면에서만 불러옴), 관람 도장·해피 안내·미니맵·목록 보기, 꾸미기 `/gallery/edit`·캐릭터 만들기, 포트폴리오·내 작업 진입점. 새 표 `pixel_galleries`(탈퇴가 지우므로 표 → master → 배포 순서) | `design/DESIGN_PROMPT_pixel-gallery.md` |
| 12-21 | 2942d7a (운영 반영 d61ba21) | 출사 뒤 사진·태그 정리(A안) — 내 사진마다 누가 나왔나 고르기·표시된 사람 허락·인스타 꾸러미(허락된 사진·글·태그 아이디). 새 표 `gathering_photo_people` 운영 DB 반영(12-23). 작업 브랜치 `claude/project-thread-ijls5h` | `design/DESIGN_PROMPT_outing-photo-credits.md` |
| 12-16 | (이번 커밋) | 앱 /admin 기능 6가지 — 회원 상세·댓글 관리·태그(사람 태그 실제 데이터)·시스템·통계·접속 기록(기존 security_audit_log)·공지·배너·팝업(새 표 `notices`, 일반 화면 맨 위 `SiteNotices`). Spring 어드민은 띄우지 않음(사용자 결정) | `planning/PLANNING_admin-subdomain.md` |
| 12-15 | 71a45c1 | API TS 코드 삭제(R10, 15:38 KST 운영 반영·Smoke 통과) — NestJS 서버·단위 테스트·별도 어드민(`apps/admin`)·프록시·신호 다리·`RUST_DISABLE`·`start.sh` 삭제, 실행 이미지 debian-slim + Rust 바이너리, 공유 타입 경로 대조를 Rust 테스트로, 배치 계약은 Rust `batch` 명령으로, CI는 Rust·웹만. 남김: Prisma 스키마·마이그레이션·계약 테스트·스크립트 | `apps/api-rs/README.md`, `apps/api/README.md` |
| 12-14 | 0d66613 | Rust master 따라잡기(운영 보류 중, 브랜치만) — 12-13 보안 강화(주소당 제한·정지 회원 refresh 423·`pwdcut` 다른 기기 즉시 로그아웃·소셜 400/503·문의·업로드 상한·내 사진만)와 해피 맡기기(6경로·배치)를 Rust에도. 브랜치의 토큰 버전(`tv:`)은 master `pwdcut`으로 바꿈. 단위 152·계약 함께 159/Rust만 158·TS 바이트 비교 맡기기 821·보안 1,054·배치 차이 0, Apple 실패 302 본문 예전 차이 고침 | `apps/api-rs/README.md` "master TS 따라잡기 (12-14)" |
| 12-14 | 36bf29b~(이번 커밋) | 공유 타입 계약 11~13차 — 포트폴리오 신뢰 신호 22·출사 투표·공휴일 16·모임 하위 20경로(`showcase.d.ts`·`outing.d.ts`·`snapday.d.ts`). **발견·수정**: 추천사·언론·패키지·브랜드 관리 화면이 TS 전환 뒤 웹 어디에도 연결돼 있지 않아 등록할 곳이 없었다 → 프로필 설정 "포트폴리오 내용", 언론·수상·브랜드는 저장한 항목을 불러오지 않던 것도. 서버 런타임 변경 없음(타입만) | `planning/WORK_QUEUE.md` T2 |
| 12-13 | a8c28bb~fa2967d | 보안 강화 — 공개 문의·가입·로그인 주소당 제한(재설정 메일 몫 남기기), 업로드 상한, 남의 사진을 내 작업·납품에 넣기 막기, 카카오·네이버 500 → 400/401/503 + state 검사, react-router 7, 웹 CSP(webpack 빌드), vitest 4, 인증 4가지(네이버 @naver.com만 연결·정지 회원 재발급 거절·비밀번호 변경 시 다른 기기 로그아웃·Apple 토큰 # 뒤). 12-13 사용자 확인 후 master 451a351(웹 자동 배포), API는 Render Manual Deploy 필요. 이어서(같은 날 "남은 것 다 해결"): 비밀번호 변경·재설정·모든 기기 로그아웃 때 다른 기기 access token도 즉시 401(`pwdcut`), 슬라이드쇼만 다른 사이트 임베드 허용(코드 주소도 실제 사이트), mcp-server zod 4, 모바일 minimatch overrides | `planning/SECURITY_AUDIT_2026-12-13.md` |
| 12-15 | (이번 커밋) | 해피 맡기기 다듬기 — 모집 마감 기본값(전날 21시), 끝나면 고마움·다시 열기 함께, 해피 카드와 같은 버튼 중복 숨김, 장소 빈칸 표시, 알림 화면 해피 알림 이름·이야기 탭 이동. 서버는 TS·Rust 둘 다 | `planning/PLANNING_happy-agent.md` 10절 |
| 12-13 | (이번 커밋) | 해피 에이전트 "맡기기 + 진행표"(메타 Muse 참고 A안) — 모임 목록 위 한 줄 → 계획 시트 → 맡기기, 모임장 진행표(확인할 일·한 일·할 일·알아서/물어봐요·멈추기), 자동 단계(다시 모으기·전날 안내) 5분 배치, 모르는 질문은 모임장에게. 표 없이 알림 행에 저장, 모델 호출 없음. API는 Render 배포 필요 | `planning/PLANNING_happy-agent.md` |
| 12-13 | (이번 커밋) | 아이폰 화면 맞춤 — `viewport-fit=cover`(홈 화면 앱 하단 탭이 홈 표시줄에 걸치던 것), `100vh` 76곳 → `var(--app-vh)`(dvh), 휴대폰 입력란 16px(누르면 확대되던 56칸), 슬라이드쇼·납품 하단 막대·전체 화면 뷰어 안전 영역. 실기기 확인 전 | `design/DESIGN_PROMPT_iphone-fit.md` |
| 12-12 | (이번 커밋) | Rust 재검증·master 따라잡기(운영 보류 중, 브랜치만) — 5라운드 발전의 링크 검사·여러 명 알림을 Rust에도(비교 새 차이 0), 계약 146 두 모드·비교 약 15,000개 새 차이 0, 부하 시험(로그인 4배, 메모리 5분의 1). 발견: 운영 TS는 큰 사진 4장 동시 올리기에 555~634MB(512MB 넘음). Rust Docker에 `MALLOC_ARENA_MAX=2` | `apps/api-rs/README.md` 부하 시험 |
| 12-12 | 7592cfb~ed3d29d | 앱 5번 반복 발전 — ① 보안: 사용자 링크 http(s)만(서버 `common/safe-url.ts`·웹 `utils/safeUrl.ts`), 로그인 후 돌아갈 경로 검사, 공지 읽기 1.5MB 상한, 의존성 ② 빨간 작은 글자 토큰 `dangerText`(5.5:1)·Google 취소 안내 ③ 오류 안내 `apiErrorMessage`(웹·모바일) ④ 겹치는 배지 요청 공유 `shareInflight`, 여러 명 알림 `notifyManySafe` ⑤ 약속·무드보드 타입 계약, 약속 화면 버그. API 변경(①④)은 Render 배포 필요 | `planning/WORK_QUEUE.md` "5라운드 발전" |
| 12-11 | (이번 커밋) | API Rust 전환 R1~R9a — `apps/api-rs`(axum·sqlx)가 TS 245경로 전부, 영역마다 계약 + TS 바이트 비교 다름 0(알려진 차이는 README). TS 없이 도는 모드(`UPSTREAM_URL=none`)로 계약 145 통과, Docker 한 컨테이너 준비. 운영 반영은 사용자 승인 | `planning/PLANNING_rust-migration.md`, `apps/api-rs/README.md` |
| 12-11 | (이번 커밋) | 앱 전체 검증 — 검증 명령 전부·4역할×390/1280 화면·주요 흐름·보안 훑기. 사진 디코딩 폭탄 막기(화소 상한), 슬라이드쇼·공연 현장 문구·어두운 화면 버튼·남은 파랑/푸른 회색·신고 관리 표 수정, 계약 테스트 시간 의존 실패 수정. 남은 일: Render IP 헤더 설정(위조 가능) | `planning/WORK_QUEUE.md` "앱 전체 검증" |
| 12-11 | (이번 커밋) | 로그인 전 첫 화면을 "출사 초대장 만들기"로 — 칩 두 번이면 초대장, 그대로 모임 열기(가입 후 폼 채움)·링크 공유. 레퍼런스 100곳에서 최종안 3개 중 사용자 선택 | `design/DESIGN_PROMPT_guest-invite.md` |
| 12-11 | (이번 커밋) | 해피 3단계 — 카톡·메일로 보낼 문구(모집 공지·일정 안내·진행 중·끝난 뒤, 규칙 문구 + 선택 시 Gemini 다듬기, 복사·공유·메일 앱). 묻기 AI 답이 늘 "모름"이던 원인(생각 토큰이 출력 상한 512를 먹음) 수정. 날짜 투표·푸시는 사용자 결정으로 미룸 | `planning/PLANNING_gathering-helper.md` 5-2 |
| 12-11 | (이번 커밋) | 해피 2단계 — 참여자 "조금 늦어요"·"다음에도 갈래요"(모임장에게만 알림, 모임장 카드에 이름 모아 보기, 표 없이 알림으로 기록) + 모바일 앱 모임 상세에 해피(카드·묻기·더 모으기·준비물 체크) | `planning/PLANNING_gathering-helper.md` 5-1 |
| 12-11 | (이번 커밋) | 모임 속 도우미 "해피" — 모임 상세를 이야기\|정보 탭으로, 이야기 맨 위 해피 카드(상황별 최대 2장: 더 모으기·정원 참·곧 시작·준비물 체크·진행 중·끝남)와 해피에게 묻기(규칙 먼저, AI는 모임 정보만·나에게만), 더 모으기는 모임장 확인 후 팔로워·지난 모임 참여자에게 모임당 한 번(`RECRUIT_NUDGE`), 끝난 모임은 "같은 모임 다시 열기"(`/gatherings/new?from=`). 스키마 없음 | `planning/PLANNING_gathering-helper.md` |
| 12-11 | (이번 커밋) | 예매 도우미 A+C(Meta Muse식 요청의 수동 보조 범위) — 모임 만들기 공지 붙여넣기(링크·글·캡처 → Gemini/날짜 규칙으로 읽기 → 칸 채우기·되돌리기), 모임 상세 예매 매니저(지금 할 일·5단계·모임장 다시 알리기 6시간 1번). 링크는 https+허용 예매처만 읽기, 캡처 EXIF 제거. 스키마 없음, 자동 예매 안 함 | `design/DESIGN_PROMPT_ticket-helper-agent.md` |
| 12-11 | (이번 커밋) | AI 보안 지침(OWASP LLM·Agentic, OpenSSF, NIST, NCSC) → 에이전트 개발 가이드 + `ai-guard.ts`(자료 블록·공통 규칙·연락처 가림·`AI_DISABLED`·로그 조각), 챗봇·출사 추천·소개 추천에 적용, 챗봇 대화 길이·출력·타임아웃 상한 | `planning/GUIDE_ai-agent-security.md` |
| 12-11 | 0f78661 | 로그인 비밀번호 보기/숨기기(웹 공통 `EyeToggle`·모바일 `PasswordToggle`) + Google 로그인 버튼(`utils/googleOAuth.ts`, `REACT_APP_GOOGLE_CLIENT_ID` 있을 때만, state 검사) — API Google 400/503/401, 확인된 이메일만 기존 계정 연결, 정지 회원 소셜 로그인 차단. 스키마 변경 없음(provider·provider_id 칸 기존) | — |
| 12-11 | (이번 커밋) | 하단 시트·되돌리기 알림(C안, GitHub vaul·sonner 패턴 직접 구현) — 공통 `BottomSheet`(휴대폰 끌어내려 닫기·PC 가운데 창)·`toast()`+`Toaster`, 보드에 담기 첫 적용. 2차(같은 날): 확인창 `confirmDialog()`(브라우저 confirm 25·alert 31곳 교체, 어드민 회원 삭제 이중 확인)·신고 창 시트 | `design/DESIGN_PROMPT_bottom-sheet-toast.md` |
| 12-10 | (이번 커밋) | 배포 전 접근 권한 점검 — 비로그인 168경로 401·관리자 경로 일반 회원 403·남의 데이터 수정/삭제 52건 모두 막힘 확인. 고친 것: 남의 저장함 403, 남의 통계 문의 수 null, 정지 회원 access token 즉시 401, 남의 가격표·브랜드 수정 500→404. 계약 `access-control.test.ts` | — |
| 12-10 | (이번 PR) | 쉽고 재밌게 1단계 — 휴대폰 하단 탭 둘러보기·모임·내 작업·프로필(업무는 프로필 안·배지는 프로필 탭), 빈 화면 시작 버튼(비로그인도), 로그인 후 하던 곳으로 돌아가기, 30초 출사(4칸·사진 고르기·나머지 접기, `utils/quickGathering.ts`) | `design/DESIGN_PROMPT_easy-and-fun.md` |
| 12-10 | (이번 커밋) | 앱 편하게 쓰기 — 프로필 탭 4개+톱니 설정, 문의함 상태(답장 전·답장함·예약됨, 기기 저장)·메일 답장·예약 링크, 모임 상세 할 일 위로·준비 도구 접기, 휴대폰 회원 챗봇 버튼 숨김, 사진 상세 ⋯ 메뉴, 업무 0 카드 한 줄. 모바일 앱은 피드 탭 자리에 업무 탭(A안)·문의함 화면 새로, 피드는 둘러보기 '팔로우'. 이어서 모바일 예약 미수금 보기·글자 대비 점검(사진 상세 '수정' 안 보임 등) | `design/DESIGN_PROMPT_easy-to-use.md` |
| 12-07 | PR #13 | 무료 설치(PWA) — `manifest.webmanifest`·아이콘(`public/icons/`)·작은 서비스 워커(`sw.js`, 화면 이동만 네트워크 먼저·오프라인 때 셸)·설치 안내 `/install`·둘러보기 맨 위 설치 띠(휴대폰, 닫으면 안 보임)·PC 아바타 메뉴. 공개 정책 `/privacy`·`/terms`·`/account-deletion`(문구 `constants/legal.ts`, `[확인 필요]` 칸 있음). 스토어 등록은 비용 때문에 보류(사용자 12-07) | — |
| 12-07 | 90f7ea9 | 스토어 등록 준비 — eas.json·EAS Update(expo-updates, runtimeVersion appVersion)·모바일 API 주소를 운영 TS API로·공개 정책 페이지(privacy/terms/delete-account.html). 계정 가입·eas init·빌드·제출은 사용자 | `planning/MOBILE_STORE_RELEASE.md` |
| 12-06 | (이번 커밋) | 메인 "지금 할 일 하나 + 사진 벽"(시안 A) — 로그인 메인에 가장 급한 할 일 카드 1개(출사 임박>새 문의>예약 요청>다음 출사>모집 중) + 칩, 출사 종이·지도는 칩으로 접음, 아래 팔로우·전체·결 사진 벽(팔로우 없으면 전체). 새 API 없음 | `design/DESIGN_PROMPT_home-now-wall.md` |
| 12-06 | (이번 커밋) | 사진 등록 = 업로드만 v3 — 웹·모바일 첫 안내 시트 제거(＋ 누르면 처음부터 바로 사진첩), 모바일 사진 수정은 정보만(이미지 변경·자르기 제거 — 서버가 imageUrl을 무시해 고아 파일만 생겼다). 서버 변경 없음 | `planning/PLANNING_upload-only.md` |
| 12-05 | (이번 커밋) | 처음 온 사람 경험(시안 A) — 둘러보기 맨 위 첫 3걸음 카드(사진·프로필·내 주소 보내기), 모바일 웹 하단 탭 글자, 시리즈→작업·포트폴리오 주소→내 페이지 주소, 가입 선택 칸 접기·주소 자동 제안, 새 회원 업무 빈 화면 안내. 웹만 | `design/DESIGN_PROMPT_first-steps.md` |
| 12-05 | (이번 커밋) | 모임 만들기 AI 내용 추천 — 제목 아래 버튼 → 카드 3장, 고르면 소개·상세·테마·준비물·태그 채움(키 없으면 기본 문구, 10분 10번·같은 제목 캐시). 웹 반영, **API는 Render 배포 필요** | `design/DESIGN_PROMPT_gathering-ai-suggest.md` |
| 12-05 | (이번 커밋) | 결 P1 — 출사 앨범 결 칩으로 나눠 보기(브라우저에서 읽기), 빛 예보 시각마다 잘 나오는 결, 업로드 완료 알림 결 한 줄·결 바꾸기. 서버 변경 없음 | `design/DESIGN_PROMPT_author-gyeol.md` |
| 12-04 | (이번 커밋) | 결 2차 — 사진 상세 "결 바꾸기"(작가 본인), Scrl·직접 구성(블록 `gyeol`)에도 작가의 결 | `design/DESIGN_PROMPT_author-gyeol.md` |
| 12-04 | acdf01d | 티켓 예매 돕기 v2 — 예매처 시계 맞추기(허용 예매처 첫 화면 HEAD 1번·30초 캐시), 준비 체크리스트, 오픈 직전 모드(큰 예매처 버튼·진동·소리 선택), 예매 결과 공유. 보안문자 통과·자동 예매는 안 함. 웹 반영, **API는 Render 배포 필요** | `planning/PLANNING_ticket-assist-v2.md` |
| 12-04 | (이번 커밋) | 사진 결 다듬기(면적×가운데 가중, 새 사진부터) + 포트폴리오 "작가의 결" 카드 3장(Editorial·DarkRoom·Minimal, 누르면 그 결만) + 시리즈 사진 관리 "결이 달라요" + 모바일 둘러보기 색감 칩 삭제 | `design/DESIGN_PROMPT_author-gyeol.md` |
| 12-04 | d266c2c·9a53676·829d353 | 둘러보기 메인은 컨셉 하나만 — 비로그인 표지판(바로 가는 링크)·로그인 출사 종이/지도 + 사진·작업 둘러보기 링크, 사진·작업 목록은 `/explore?tab=photos|works`·`?genre=`·`?mood=`로만 | — |
| 12-04 | (이번 커밋) | 로그인 QA(46개 화면 × 390·1280 + 흐름) 수정 — 좋아요·저장 400(axios `null` 본문 → Nest 엄격 JSON 거절, 클라이언트가 본문 없이), 상세 좋아요·저장 상태 미반영, 일시 오류(429·5xx)에 로그아웃, 모임장 피드 403(사용자 결정으로 모임장도 참여자로), 모임 상단 버튼·어드민 표 가로 넘침, 올리기 안내 시트가 챗봇 버튼에 가림 | — |
| 12-04 | (이번 커밋) | 카나리(기능 플래그) — 회원 id 해시로 0~99 칸, Render 환경 변수 `CANARY="플래그=비율[:id|id]"`(재시작 반영), `GET /api/flags`·웹 `useFlag(flag, fallback)`, 예시 `colorHunt` 100%. Vercel Rolling Releases는 Pro 이상이라 지금 못 씀. 확장 후 축소 원칙 | `planning/PLANNING_canary-release.md` |
| 12-04 | (이번 커밋) | 둘러보기 첫 화면 정리 — 출사 지도 기본 접힘(한 줄 요약), 출사 종이 낮춤, 사진 목록 앞 구분선, 비로그인 길잡이 문구 줄바꿈 정리, 사진이 0장일 때 검색·정렬·장르 줄을 숨기고 짧은 안내 카드만 | — |
| 12-04 | (이번 커밋) | 출사 상세에 빛 예보(해 높이·골든아워·촬영 팁, 서버 없음)와 색 사냥(모임장이 색 3~5개, 출사 사진으로 칸 채우기 → 작업). 칸 `gatherings.color_palette`는 12-04 운영 DB 반영·API 7239862 배포 완료 | `design/DESIGN_PROMPT_light-forecast-color-hunt.md` |
| 12-03 | (이번 커밋) | 로그인 후 출사 연결 D+F — 둘러보기 맨 위 "출사 종이"(다음 출사 D-day·손그림 길·장면 도장, 이 기기 저장), 출사 상세 "출사 한 롤"(신청→내 작업 6컷 필름·지금 할 일 하나·현상 완료), `GET /gatherings/my`에 `myStatus` 추가(상세 새로고침 후 참여 상태 유지), `/series?new=1&title=` | `planning/PLANNING_outing-flow-after-login.md` |
| 12-03 | (이번 커밋) | 둘러보기 첫 화면 "내 출사 지도"(로그인 회원) — 참여한 모임을 시·도 동그라미로, 누르면 카드·따라가기로 순서 선·연도·접기. `my/history`에 myPhotoCount·participantCount·companionCountByYear 추가(스키마 변경 없음) | `planning/PLANNING_outing-map.md` |
| 12-03 | (이번 커밋) | 앱 /admin에 운영 핵심 추가 — 회원 정지·해제, 문의·예약·모임 목록·운영 숫자(`/admin/ops`, `api/admin/ops/*`, 연락처 가림). admin.happiness.io.kr DNS·Vercel 연결 완료 | `planning/PLANNING_admin-subdomain.md` |
| 12-03 | (이번 커밋) | 어드민을 하나로 — 앱 웹 `/admin`(같은 API·DB)을 어드민으로, `admin.happiness.io.kr` → `/admin` 이동(vercel.json). 별도 어드민 API·웹은 띄우지 않음, 옮길 기능은 사용자 선택 대기 | `planning/PLANNING_admin-subdomain.md` |
| 12-03 | (이번 커밋) | 티켓 예매 쉽게(시안 A) — 모임 예매 카드에 오픈 알림 버튼·시점(하루/1시간/10분 전)·캘린더 추가(.ics). PR #10 `/tickets`는 합치지 않음, 스키마 변경 없음 | `design/DESIGN_PROMPT_ticket-easy.md` |
| 12-03 | (이번 커밋) | 사진 올리기 v2 "고르면 끝" — 웹 ＋ 즉시 사진첩·입력 칸 0·전역 알림(작업으로 묶기·되돌리기·실패만 다시)·처음 안내, 모바일 ＋ 탭도 여러 장·자르기 없음. 새 API 없음(`POST /photos/quick` 재사용) | `planning/PLANNING_easy-photo-upload-v2.md` |
| 12-03 | 864a0ef | 크리에이티브 아카이브(`apps/archive`) 제거 — 사용자 결정 "happiness.io.kr 하나만". 코드·기획 문서 삭제(이력은 git 3823770~40b104c). Vercel·Supabase happiness-archive 프로젝트는 사용자가 정리 | — |
| 12-01 | (이번 커밋) | 출사 스팟 기능 제거(사용자 결정) — 웹 스팟 탭·상세·만들기·사진 붙이기, API `/api/spots*`, 모임 폼·상세·모바일의 스팟 링크 삭제. **DB 표 `spots`·`photo_spots`·`gatherings.spot_id`는 유지**(기존 모임의 스팟 이름·투표 후보는 그대로 읽음, 탈퇴·사진 삭제 시 연결 정리도 유지) | — |
| 12-01 | 13ece1c·a1b47ae | 쉬운 사진 등록 — `/photo/new`가 에디터 대신 한 화면 시트(고르기→카드→올리기, 30장·동시 2장·실패만 재시도, 제목·비율·색 자동, 첫 안내), 서버 `POST /photos/quick`(사진 1장=요청 1번, 2048·썸네일·색 분석, 삭제 시 썸네일도 지움). 보정은 카드에서 에디터를 덮어 열기. master 반영 12-01(웹 자동 배포, API는 Render Manual Deploy 필요) | `planning/PLANNING_easy-photo-upload.md` |
| 12-01 | 2f37da8 | 공연·전시 모임 — 예매 오픈 카운트다운(서버 시각 보정)·좌석 우선순위 메모(지정석/스탠딩·연석·구역 수요)·오픈 알림. 표 2개+칸 3개 운영 DB(서울 Supabase) 반영 완료 12-01, 최신 API 배포 후 Smoke 통과(모임 목록 200·예매 경로 404). 자동 예매·좌석 자동 선택은 안 함. | `planning/PLANNING_gathering-performance-ticket.md` |
| 11-30 | (이번 커밋) | 디자인 지침 "Sketch Before Code" — 7단계 PHASE, 승인 전 전체 개발 금지, 시안 2~3개 비교 | `design/DESIGN_GUIDE_sketch-before-code.md` |
| 11-29 | (이번 커밋) | 사진 캐시·썸네일 — 업로드 1년 immutable 헤더, 에디터 업로드 썸네일(512px, 서버는 우리 버킷 주소만 저장), 격자 lazy 29곳, 기존 사진 일괄 처리 스크립트(`apps/api/scripts/backfill-photo-cache.mjs`, 운영 실행 승인 대기) | `planning/ANALYSIS_image-cache-cdn.md`, `ROADMAP_2026-11-29.md` |
| 11-29 | 67abe82~3b369c3 | gRPC 대신 ① 공유 타입 `packages/api-contract`(.d.ts, 서버 `satisfies`·클라이언트 `apiCall('METHOD /경로')`, 과거 버그 재발 시 tsc 실패 — 이 과정에서 웹 가용시간 저장이 버퍼·메모를 지우던 버그 발견·수정) ② SSE `GET /api/events/stream`(Nest 전용, 신호만 → 헤더 배지·약속 채팅 실시간, 끊기면 폴링) ③ 모바일 백그라운드 폴링 정지. 타입은 일부 경로만(T2 진행 중) | `planning/PLANNING_api-type-sharing.md`, `PLANNING_realtime-sse.md` |
| 11-27 | (이번 커밋) | 보안 강화 — 업로드 매직 바이트, IP 위조 대응 옵션 `APP_TRUSTED_PROXY_HOPS`, Nest 보안 헤더·전역 속도 제한, 의존성(sharp·axios·Spring Boot 3.4.13), 어드민 JWT 기본값 거부 | `planning/SECURITY_AUDIT_2026-11-27.md` |
| 11-27 | — | 하네스 — ECC(GitHub 별 1위, MIT)에서 `/verify`·`strategic-compact` 스킬, `block-no-verify` 가드만 가져옴 + CLAUDE.md 1,234줄 중복 삭제(3,304→2,070) | CLAUDE.md "하네스 엔지니어링" 절 |
| 11-29 | d9b6a86·(이번 커밋) | 일정 관리(/calendar 목록·필터·전체 .ics) + 캘린더에 추가(Google·.ics, 참여 직후 안내) + 구독 주소(webcal 자동 동기화, 표 `calendar_feed_tokens` — 운영 반영 전 확인) | `planning/PLANNING_schedule-calendar-sync.md` |
| 11-27 | 774730e·76fce3f | 모임 일정·인원·알림 — 최소 인원, 리마인더(마감 임박·전날·곧 시작), 정원·미달·새 모임·이번 달 모집 소식 알림, 모임 시간대(9시간 늦은 전환) 수정. 새 API·웹만, 브랜치 project-thread-b043ta | `planning/PLANNING_gathering-schedule-reminders.md` |
| 11-27 | b88626b | Cloudflare Code Mode MCP(`cloudflare-api`, search 허용·execute 확인) 개발 도구로 추가 — Pages·DNS 조회용 | `docs/CLOUDFLARE_CODE_MODE_MCP.md` |
| 11-24 | (이번 커밋) | Spring 스팟 목록·작업 탐색 PostgreSQL 500 수정(`CAST(:x AS String)`) — 11-24 병합으로 운영에 나간 스팟 기능의 실사용 버그. 로컬 재현은 `dev-env.sh`의 PG 환경으로(그냥 bootRun은 H2) | `apps/api/README.md` |
| 11-25 | 56b53f3~e8fccb3 | 사용자 작업을 뺀 남은 개발 — 모임 일정·장소 변경 알림, 월간·연말 베스트 포토 순위(API·웹), 기능별 속도 제한·로그인 잠금 Redis 공유, 모바일 SNAPDAY(투표·베스트 포토·출사 기록), Prisma 기준선·`prisma-baseline.sh`(운영 DB엔 SNAPDAY 표 없음 발견) | WORK_QUEUE 최상단 묶음, `PROMPT_ts-cutover.md` |
| 11-25 | c423ae8 | TS 전환 보안 누락 점검 — 전역 속도 제한·IP 차단·스캐너 차단·보안 헤더를 새 API에 보완(나머지는 이미 패리티). 계약 `security.test.ts` Spring·새 API 양쪽 | `PROMPT_ts-security-parity.md` |
| 11-25 | 5ee568d~5ad112b | SNAPDAY 출사 기능 병합 — 월간 투표·공휴일·확정→모임·AI 추천(Gemini/샘플)·현장 모드·스토리 편집기·베스트 포토·출사 기록. 계약 새 API 95(SNAPDAY 4), Playwright 전 흐름 | `planning/snapday/TODO.md` |
| 11-25 | beb5742 | 새 API·웹 알려진 갭 — 시리즈 사진 작성자 정보, 웹 새로고침 후 access token 복구("…ByMe" false 경합, 느린 망 재현으로 전후 확인). 커버 N+1은 새 API에 이미 없음 | WORK_QUEUE "새 API·웹 알려진 갭" |
| 11-25 | c8dad10 | Expo SDK 49 → 58 1~3단계(RN 0.88·React 19·React Navigation 7, 업로드 MIME 버그 수정) — 웹·Android export, 웹 번들 화면 오류 0. EAS 빌드·실기기는 사용자, master 미반영 | `PLANNING_expo-sdk-upgrade.md` |
| 11-25 | 5fa7d08 | 운영 어드민이 7월 버전(표 19개)임을 확인 → 새 어드민 API용 스키마 업그레이드 SQL(추가만·멱등, 7월 스키마+행에 적용해 계약 47개 통과) | `apps/api/prisma/admin/upgrade/`, `PROMPT_ts-cutover.md` B-2 |
| 11-24 | dcdc2fd | Spring 스팟 목록·작업 탐색 PostgreSQL 500 수정(`CAST(:x AS String)`) — 11-24 병합으로 운영에 나간 스팟 기능의 실사용 버그. 로컬 재현은 `dev-env.sh`의 PG 환경으로(그냥 bootRun은 H2) | `apps/api/README.md` |
| 11-24 | b2c07c0 | TS 전환 11a 컷오버 준비 — render.yaml 새 서비스 2개, 웹 전환 스위치 `WEB_APP_DIR`, `apps/web/vercel.json`, 스모크(`scripts/smoke.mjs`·Actions Smoke). 발견·수정: `dotenv` devDependency라 운영 설치에서 API 시작 실패. 발견: Spring 작업 탐색 PG 500 | `PROMPT_ts-cutover.md` |
| 11-24 | f44dd80~d3303d2 | TS 전환 9단계 — 어드민 이관(API 115경로 `src/admin`, 계약 48개 Spring 어드민·Nest 양쪽, 웹 `apps/admin` CRA와 62장 동일). 발견: 어드민은 별도 스키마 `admin`, Spring 어드민 prod 로그인 500(lazy-init) | `apps/api/README.md` 어드민 진입점, PLANNING 4-1·5-1 |
| 11-24 | b85ca30 | TypeScript 전환 1~7단계 — `apps/api`(NestJS+Prisma)가 Spring 194개 경로 전부 + 배치 4개, 계약 테스트 92개(Spring·Nest·프록시 없는 Nest 모두 통과). 발견: Spring 스팟 목록 PG 500. Photoshop·Lightroom MCP 연결 | `planning/PLANNING_typescript-migration.md`, `PROMPT_ts-app-admin-adobe-mcp.md`, `docs/ADOBE_MCP.md` |
| 11-23 | 2cca51e~ | 출사 스팟(지도·목록·상세·사진 연결·중복 제안) + 모임 강화(스팟·초보 환영·인물 동의·장소 투표·피드백 요청) | `planning/ANALYSIS_chulsa-app-public-features.md` |
| 11-13 | 9820fbe·e99a6bc | 스킬 기반 점검 — 문의 메일 이스케이프·`ClientIp`, Supabase 잠금 SQL, 웹 화면별 코드 분할(268→120kB), 모바일 피드 버그 | CLAUDE.md "스킬 기반 점검" 절 |
| 11-12 | d5a6ebc | 공식 플러그인 4개(hookify·commit-commands·ralph-loop·claude-code-setup) + 가드 규칙 5개 + 편집 훅 교체 | CLAUDE.md "플러그인·가드 규칙" 절 |
| 11-12 | 9f0cd12 | Claude Code 스킬 11개 추가(React·RN·Expo 업그레이드/스토어·Supabase/Postgres·Spring Boot·보안·접근성·웹 테스트) | CLAUDE.md "외부 스킬" 절 |
| 11-06 | 6b957c2 | 무료 호스팅 전환 준비 — Cloudflare Pages 배포 job, Render Free Blueprint, keepalive | `planning/PLANNING_free-hosting.md` |
| 11-04 | 9220c3c | Firebase Analytics(웹 page_view + 가입·로그인·문의·예약·업로드, 토큰 경로 가림) | CLAUDE.md Frontend 절 |
| 10-22 | ce63791 | 모바일 웹 하단 탭 2차 — 다크 알약·활성 캡슐·프로필 사진·알약 밖 ＋ 원(Cosmos·Instagram 참고) | `design/DESIGN_PROMPT_bottom-nav-icons.md` |
| 10-22 | 2dc0f60 | 포트폴리오 "직접 구성" 블록 빌더(`/portfolio-builder`, 블록 12종, 서버 검증) | `planning/PLANNING_portfolio-blocks.md` |
| 10-22 | 8dfe427 | 보안 점검 8건(JWT 기본값, 납품 비밀번호, 팔로우·피드·태그·공유·AI 태그 IDOR) | `planning/SECURITY_AUDIT_2026-10-22.md` |
| 10-21 | 0131220 | 웹 화면 깨짐·위치 정리(390/1280 가로 넘침 0) | `design/DESIGN_PROMPT_web-layout-polish.md` |
| 10-21 | f389434 | 모바일 UI/UX 정리(흰 헤더·노치·대비·진입점) | `design/DESIGN_PROMPT_mobile-ux-polish.md` |
| 10-21 | cfc8689 | 앱 심사 대응(서버 주소, 탈퇴, 신고·차단, 권한, 아이콘) | `planning/PLANNING_app-store-review.md` |
| 10-21 | ff0277e·8cd7991 | 개인정보 보호(연락처 제거·마스킹·로그인 잠금), 메뉴명 "둘러보기" | `planning/PLANNING_privacy-protection-app.md` |
| 10-21 | c177cff | 아이디·비밀번호 찾기(웹·모바일·서버) | `planning/PLANNING_account-recovery.md` |
| 10-20 | — | 메뉴 4개 통합, 작업 노트·작업 탐색·감상·초안·크레딧·에디터 추천, 무드보드·공유, 비슷한 사진, 캐러셀 내보내기 | `planning/WORK_QUEUE.md`, `PLANNING_nav-consolidation.md` 등 |

## 10. 알려진 갭 (손대지 않은 것)
- 모바일 미구현: SNAPDAY AI 추천·스토리 편집기, 해피의 모임장 관리·다시 열기·맡기기(웹 링크)(투표·베스트 포토·출사 기록은 있음), 보드 목록·공유, 크레딧 편집, 추천사 연결, 모임 생성·관리, 웹 "미수금" 탭, AI 챗봇. 웹에는 차단 UI 없음.
- (Spring·운영) rate limit·로그인 잠금 인메모리 — 새 API는 2026-11-25 기능별 제한·로그인 잠금을 Redis 공유로(`shared-limit.service.ts`), 전역 IP 제한·조회 기록 제한만 인메모리(Upstash 명령 한도). (12-13부터 비밀번호 변경·재설정 시 다른 기기 access token도 즉시 거절.)
- (Spring·운영 `frontend/`만) `SeriesController` 사진 목록에 작성자 정보 미첨부, 시리즈 커버 조회 N+1, 새로고침 후 "…ByMe" false — 새 API·`apps/web`에선 2026-11-25 해소(컷오버로 사라짐). `AdminTagsPage`는 mock.
- 공유 타입 계약은 일부 경로만(12-14 기준 웹 서비스 원시 호출 48·모바일 21, 별도 `apps/admin`은 운영에 안 띄워 그대로 — WORK_QUEUE T2). SSE 버스는 프로세스 안 — 별도 배치 프로세스·여러 인스턴스의 알림은 5분 재동기화로만 반영.
