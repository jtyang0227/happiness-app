# 어드민을 admin.happiness.io.kr로 띄우기 (2026-12-03)

사용자 결정: 예전 happiness-admin 저장소(7월 Spring+CRA, Railway) 대신 **이관된 어드민**을 올린다 — 웹 `apps/admin`(Next.js 정적 내보내기) + 어드민 API `apps/api`의 `dist/admin-main.js`.
지금 운영(새 Supabase 서울 · Render · Vercel)에는 어드민이 없다. 어드민은 앱과 다른 스키마 `admin`을 쓰므로 앱 데이터에는 영향이 없다.

| 주소 | 무엇 | 어디 |
|---|---|---|
| `https://admin.happiness.io.kr` | 어드민 웹(`apps/admin`) | Vercel 새 프로젝트 |
| `https://happiness-admin-api.onrender.com` (원하면 `admin-api.happiness.io.kr`) | 어드민 API | Render `happiness-admin-api`(`render.yaml`에 정의됨) |

## 1. 어드민 스키마 만들기 (운영 DB 변경 — 추가만)
apps/api에서, Supabase **직접 연결(5432)** 주소로:
```bash
export ADMIN_DATABASE_URL="postgresql://…:5432/postgres?schema=admin"
scripts/prisma-baseline.sh admin check     # 빈 스키마면 CREATE만 나와야 한다
scripts/prisma-baseline.sh admin apply
scripts/prisma-baseline.sh admin check     # "차이 없음"
scripts/prisma-baseline.sh admin resolve
```

## 2. 첫 관리자 계정 (운영 DB 변경 — 한 행)
새 스키마엔 로그인할 계정이 없다. `scripts/create-admin-user.mjs`(같은 이메일이 있으면 아무것도 안 함):
```bash
export ADMIN_EMAIL=… ADMIN_NAME="운영자"; read -s ADMIN_PASSWORD; export ADMIN_PASSWORD
node scripts/create-admin-user.mjs          # 확인만
node scripts/create-admin-user.mjs --apply  # 추가(WM 권한)
```

## 3. Render — 어드민 API
Blueprint로 `happiness-admin-api`를 만들고 비밀값 입력:
- `DATABASE_URL` = 앱 API와 같은 Supabase 주소(스키마는 `ADMIN_DB_SCHEMA=admin`이 정함)
- `ADMIN_JWT_SECRET` = 새로 생성(`openssl rand -base64 48`) — 예전 Spring 어드민이 운영에 없으므로 맞출 값이 없다
- `PRIVACY_ENCRYPTION_KEY` = 새로 생성(`openssl rand -base64 32`, 32바이트) — **잃어버리면 암호화된 메모를 못 읽는다, 따로 보관**
- `ADMIN_CORS_ALLOWED_ORIGINS` = `https://admin.happiness.io.kr`
- `GEMINI_API_KEY`(선택)
확인: `/actuator/health` UP. 무료 플랜은 잠들어도 된다(keepalive는 앱 API 하나만 — 월 750시간 합계).

## 4. Vercel — 어드민 웹
새 프로젝트(이 저장소), Root `apps/admin`, Build `npm run build`, Output `out`,
환경 변수 `REACT_APP_API_URL` = 어드민 API 주소 + `/api`. `apps/admin/vercel.json`이 SPA 폴백·보안 헤더를 준다.
Domains에 `admin.happiness.io.kr` 추가.

## 5. DNS
`admin` CNAME → Vercel이 알려 주는 값(보통 `cname.vercel-dns.com`). Cloudflare라면 처음엔 Proxy 끄고(DNS only) 인증서 발급 확인.
API도 도메인을 쓰려면 `admin-api` CNAME → `happiness-admin-api.onrender.com` + Render Custom Domain, 그다음 4번 `REACT_APP_API_URL`을 바꿔 재배포.

## 6. 확인
Actions › Smoke(`admin_api_url`), 브라우저에서 로그인 → 회원 목록 → 개인정보 접속기록 "무결성 검증".
로컬 리허설(2026-12-03): 빈 PG에 1→2 실행 후 `NODE_ENV=production`으로 어드민 API 기동 — health UP, 로그인 200(틀린 비밀번호 401), CORS가 admin.happiness.io.kr 허용, 회원·통계·시스템 200.

## 참고
- 어드민 회원 목록은 `admin` 스키마의 회원이다(앱 `public` 회원이 아님). 앱 데이터를 보게 합치는 건 별도 결정(PROMPT_ts-cutover.md "어드민 DB").
- happiness-admin 저장소 보관(README만 남기기)은 이 작업이 끝난 뒤 사용자 결정.
