# 보안 강화 점검 (2026-12-13)

> 요청: "진행중 작업 다 해주고, 끝나면 보안쪽 강화해줘" — 진행 기록 `WORK_QUEUE.md` "현재 묶음 — 보안 강화 (2026-12-13)" 1~10.
> 범위: 운영 중인 새 API `apps/api`(Render `happiness-api-ts`)와 웹 `apps/web`(Vercel). 넘겨받은 후보(카카오·네이버 500, react-router v6 권고, 웹 CSP 없음, 의존성) + 인증·업로드·권한·속도 제한 직접 훑기.
> 지키는 것: **IP 헤더 설정(`APP_CLIENT_IP_HEADER=CF-Connecting-IP`, `APP_TRUSTED_PROXY_HOPS` 없음)은 바꾸지 않았다** — Render 앞 Cloudflare가 CF-Connecting-IP를 덮어쓰므로 지금이 맞다(12-13 확인). 이전 점검: `SECURITY_AUDIT_2026-11-27.md`.

## 1. 발견·수정

| # | 위치 | 문제 | 심각도 | 수정 (커밋) |
|---|---|---|---|---|
| 1 | 공개 문의 `POST /api/inquiry` | 주소당 제한 없음, 긴 값은 DB 칸을 넘어 500, 없는 작가에게도 접수 시도, 작가 알림 메일 상한 없음 → 공개 폼만으로 Resend 하루 100통을 다 써서 **비밀번호 재설정 메일이 막힐 수 있었다** | 중간 | 주소당 10분 5번(429), 칸별 길이·이메일 형식 400 + 사유(`inquiryProblem`), 없는 작가 404, 작가별 알림 메일 하루 20통(넘으면 문의는 저장·메일만 건너뜀), 메일 한도의 1/5을 재설정 메일 몫으로 남김(`MailService.withinQuota`) (4173b4a) |
| 2 | 가입·이메일/주소 확인·로그인 | 주소당 제한 없음(대량 가입·가입 여부 훑기·여러 계정 돌려 막기), 로그인 이메일 빠지면 500 | 중간 | 가입 1시간 20번(출사 현장 같은 와이파이 고려, d14c477), 확인 10분 60번, 로그인 10분 30번(계정별 5회 잠금은 그대로), 이메일 빠짐 400 C002 (4173b4a) |
| 3 | 업로드 3곳(`/api/upload/image`, 사진 올리기·빠른 올리기, 예매 공지 읽기) | multipart 필드 개수·크기·부분 개수 상한 없음, `folder` 값 문자 제한 없음 | 낮음 | `common/upload-limits.ts`(파일 1·필드 20·필드 64KB·부분 25), folder `[A-Za-z0-9_-]{1,40}` (4173b4a) |
| 4 | 작업에 사진 추가·납품 세트 만들기 | **남의 사진 id를 넣으면 내 작업·내 납품 링크로 보여 줄 수 있었다** | 중간 | 작업은 같은 작가 사진만(403), 납품은 전부 내 사진일 때만(403) (4173b4a) |
| 5 | 사진 등록 `imageUrl`, 웹 납품 내려받기 링크 | `javascript:`·`data:` 같은 주소를 저장·링크로 쓸 수 있었다 | 낮음 | 서버 http(s)만·255자(`hasNonHttpScheme`), 웹 `safeHref` (4173b4a·33db220) |
| 6 | 카카오·네이버 로그인 | 코드 없음·설정 없음·공급자 거절이 모두 500, 웹 콜백이 `state`를 확인하지 않음(로그인 CSRF) | 중간 | 400/503/401로 구분(구글과 같은 규칙, 10초 시간 제한), 소셜 로그인 주소당 10분 30번, 웹 `utils/oauthState.ts`로 탭별 state 1회 확인 (4173b4a·33db220) — 두 버튼은 지금 화면에 없어 운영 영향 없음 |
| 7 | 웹 `react-router-dom` 6 | 넘겨받은 v6 보안 권고 | 중간 | 7.18.7, `BrowserRouter useTransitions={false}`로 v6처럼 바로 전환 (10bfc0d) |
| 8 | 웹 정적 호스팅 | **CSP가 없었다** — 화면에 스크립트가 끼어들면 그대로 실행 | 중간 | `vercel.json`·`_headers`에 CSP. Turbopack 정적 내보내기는 인라인 부트 스크립트를 넣어 `script-src 'self'`를 깨므로 **webpack 빌드**(`next build --webpack`) + `postbuild` 인라인 스크립트 검사, `vercel.json` `buildCommand` 고정 (cf28ab9) |
| 9 | 개발 의존성 | vitest 3.2.7 권고(웹·API·어드민) | 낮음(개발 도구) | vitest 4.1.12 → 세 곳 `npm audit` 0, mcp-server `npm audit fix` (092a67d) |
| 10 | 네이버 이메일 | 네이버가 주는 email은 사용자가 바꾼 연락처 이메일일 수 있는데 그대로 믿어 **같은 이메일의 기존 계정으로 들어갔다** | 높음(네이버 켜면) | `@naver.com`만 실제 주소, 그 밖은 자리 이메일(구글·카카오·Apple의 미확인 이메일과 같은 규칙) (3bdca8d) |
| 11 | 리프레시 | 정지된 회원도 Redis에 리프레시 기록이 남아 있으면(SQL로 정지·Redis 장애) 재발급됐다 | 중간 | 정지면 423 A006 + 그 기기 기록 삭제 (3bdca8d) |
| 12 | 비밀번호 변경 | 다른 기기의 로그인이 그대로 남았다 | 중간 | 지금 기기(X-Device-Id)만 남기고 다른 기기 리프레시 삭제, 관리자가 바꾸면 전부 (3bdca8d) |
| 13 | Apple 로그인 콜백 | 토큰을 `?accessToken=` 쿼리로 넘겨 웹 호스팅 접근 기록·방문 기록에 남을 수 있었다 | 낮음 | `#` 뒤로(`appleResultUrl`), 웹은 `#`·`?` 둘 다 읽고 주소에서 지움 (3bdca8d) |
| 14 | 비밀번호 변경·재설정·모든 기기 로그아웃 | 다른 기기의 **access token**은 만료(최대 30분)까지 그대로 쓸 수 있었다(12번은 리프레시만 지움) | 중간 | Redis `pwdcut:{회원}` = "그 시각(초):남길 jti"(만료 = access 수명) — 그보다 먼저 발급된 access token은 401, 지금 기기 토큰만 통과. 가드는 블랙리스트와 한 번의 MGET으로 같이 읽어 요청당 Redis 명령 수 그대로, Redis 장애 시 통과(이전과 같음) (2fe6709) |
| 15 | 포트폴리오 슬라이드쇼 임베드 | 모든 화면이 X-Frame-Options DENY라 "임베드 코드"를 붙여도 다른 사이트에서 빈칸, 코드 주소가 `app.example.com` | 기능 버그 | `/portfolio/:profileName/slideshow`만 `frame-ancestors *`(그 밖은 그대로 DENY — 로그인·업무 화면은 계속 막힘), 코드 주소 = 지금 사이트, 이름 인코딩·title 이스케이프, iframe 안에선 다른 화면으로 옮기지 않고 새 탭·PDF·임베드 버튼 숨김 (0c97aa0) |
| 16 | mcp-server `zod` 3 | 큰 컬렉션 검증 때 메모리 소모(GHSA-mrhx-c7xc-m3w5) | 높음(로컬 stdio 전용) | zod 4.6.7, 코드 변경 없음 (4db2d2e) |
| 17 | 모바일 `minimatch` 10(@expo/fingerprint) | 글롭 증폭·escape 권고 2건 | 중간(빌드 도구) | `overrides`로 11.0.13 — `audit fix --force`는 expo 52로 내리는 안이라 쓰지 않음 (fa2967d) |

## 2. 확인했고 문제없던 것

- 접근 권한: 12-10 계약 `access-control.test.ts`(비로그인 401·관리자 경로 403·남의 데이터 수정/삭제 막힘·정지 회원 access token 즉시 401) 그대로 통과.
- 로그인 잠금(같은 이메일 5회 → 15분), 없는 계정도 같은 비용 비교, 재설정 토큰 해시·1회용·30분, Apple id_token 서명 검증(12-11) — 회귀 없음.
- CSP 적용 후 36개 화면 × 390/1280(비로그인·로그인·관리자) 위반 0·페이지 오류 0, 끼워 넣은 인라인 스크립트는 실행되지 않고 위반으로 기록됨.

## 3. 검증

| 대상 | 명령 | 결과 |
|---|---|---|
| API | `npm run build` · `npm run test:unit` · `API_BASE_URL=http://localhost:8090 npm run test:contract` | 성공 · 135 통과 · 152 통과(+1 skip) |
| API (14번 후) | 같은 명령 | 성공 · 139 통과 · 153 통과(+1 skip) — 비밀번호 변경 뒤 다른 기기 access 401·지금 기기 200, 재설정·모든 기기 로그아웃 뒤 401 |
| 웹 (15번 후) | `npx tsc --noEmit` · `npm test` · `npm run build` | 오류 0 · 99 통과 · CSP 검사 통과. `@vercel/routing-utils`로 경로별 헤더(슬라이드쇼만 허용, 끝 `/`·하위 경로·다른 화면 DENY), 다른 출처 iframe Playwright(슬라이드쇼 보임·"전체 보기 ↗"만, 둘러보기는 막힘) |
| mcp-server·모바일 (16·17) | `npm audit` · `npm run build` / `npm run typecheck` · `npx expo export --platform web` | 둘 다 0건 · stdio initialize·tools/list·잘못된 입력 거절 / fingerprint 해시 전후 같음·매칭 5.6만 건 차이 0·Exported |
| 웹 | `npx tsc --noEmit` · `npm test` · `npm run build` | 오류 0 · 97 통과 · 성공 + "CSP 검사 통과 — HTML 5개에 인라인 스크립트 없음" |
| 어드민 웹 | `npm run typecheck` · `npm test` · `npm run build` | 오류 0 · 10 통과 · 성공 |
| 화면 | Playwright(로컬 정적 빌드 + 로컬 API) | 라우터 13개 확인 통과, CSP 36화면×2폭 위반 0, Apple 결과 화면이 주소의 토큰을 지움 |
| 의존성 | `npm audit` | 웹·API·어드민 0, mcp-server zod 1·모바일 minimatch 3 → 16·17번으로 0 |

## 4. 남은 것

- **운영 반영**: 웹은 master push로 Vercel 자동(15번 포함), API는 Render Manual Deploy(1~6·10~14 — 구글 로그인 스레드가 배포 맡음). 웹이 `#`·`?`를 둘 다 읽으므로 웹 먼저 배포돼도 Apple 로그인은 그대로 동작.
- 14번 한계: 같은 초에 발급된 다른 기기 토큰은 통과(iat가 초 단위), 이미 열려 있던 다른 기기의 실시간 신호(SSE) 연결은 토큰 만료까지 유지 — 내용 없는 신호만 보내고 다음 조회 API는 401.
- CSP의 `style-src 'unsafe-inline'`은 inline style 규칙 때문에 필요, `connect-src`·`img-src`는 `https:` 전체(Supabase·지도·분석) — 새 외부 스크립트는 `script-src`에 추가해야 한다. 임베드를 허용할 화면이 늘면 `vercel.json` 일반 규칙의 제외 목록과 `_headers`에 같이 추가.
- 모바일 `overrides`는 expo를 올릴 때 @expo/fingerprint가 minimatch 11을 직접 쓰면 지운다.
- 전역 IP 제한·조회 기록 제한은 인스턴스 메모리(Upstash 명령 한도) — 이전과 같음.
- Rust 브랜치(`claude/project-thread-gsapat`, 보류)는 다시 시작할 때 위 1~6·10~14(`pwdcut` 포함)를 따라잡아야 한다.
