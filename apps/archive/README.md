# HAPPINESS Creative Archive (`apps/archive`)

"A Living Archive of Inspiration." 이미지·텍스트·웹사이트·책·오브젝트·공간 자료를 모으는 레퍼런스 아카이브와 관리자 CMS.
기획: `DESIGN_PROMPTS/planning/PLANNING_creative-archive.md` (시안 A Quiet Editorial).

- Next.js 16 App Router · TypeScript · Tailwind 4(이 앱에만 허용된 예외) · shadcn 방식 컴포넌트(`components/ui`)
- DB: PostgreSQL(로컬 16 또는 Supabase). 서버만 `DATABASE_URL`로 접속, 모든 표 RLS on + 정책 없음(`db/migrations/0002_lockdown.sql`)
- 이미지: 로컬 `.data/uploads` 또는 Supabase Storage(환경 변수가 있으면). 업로드는 매직 바이트 확인 → 긴 변 2400px WebP, EXIF 제거

## 실행

```bash
cp .env.example .env.local      # 값 채우기 (.env.local은 커밋 금지)
npm install
npm run db:migrate && npm run db:seed   # 샘플 40건 + 첫 관리자(ARCHIVE_ADMIN_*)
npm run dev                     # http://localhost:3100, 관리자 /admin
```

검증: `npm run typecheck && npm run lint && npm test && npm run build`

## 화면

공개: `/` `/archive`(필터·정렬·보기가 URL에 남음) `/archive/[slug]`(형식별 상세) `/collections` `/discover` `/about` `/search`
관리자(`/admin`, 로그인 필요): Dashboard · Archives(상태 탭·검색·일괄 공개·휴지통/복원) · Add New/Edit · URL Import · Collections · Categories · Tags(병합) · Media Library · Users & Roles · Settings

## 역할

| 역할 | 할 수 있는 것 |
|---|---|
| ADMIN | 전부 + 사용자·설정, 분류·미디어 영구 삭제 |
| EDITOR | 자료·컬렉션·분류 작성/편집, 휴지통 보내기 |
| VISITOR | 로그인 없이 공개(published + 삭제 안 됨) 자료만 |

인증은 Supabase Auth 대신 자체 구현(bcrypt 12 + HS256 서명 쿠키 8시간, `lib/session.ts`·`lib/auth.ts`):
DB에 직접 붙는 서버 전용 구조라 RLS 정책 없이 서버가 권한을 강제한다. 모든 관리자 화면·Server Action·업로드 API가
`requireRole()`로 매번 DB에서 역할을 다시 읽고(`proxy.ts`는 1차 방어), 로그인은 IP+이메일 15분 5회 제한, 쓰기는 `audit_logs`에 남는다.

## 공개 규칙

공개(published)하려면 이미지 1장 이상 + 모든 이미지 대체 텍스트 + 권리 상태가 "사용 불가"가 아님. 일괄 공개도 같은 규칙으로 걸러진다.
같은 출처 URL(추적 파라미터 제거 후)은 한 번만 등록된다.

## URL Import 보안 (`lib/import/`)

- http/https·포트 80/443만, 사용자 정보 들어간 주소 거부, localhost·`.internal`·메타데이터 호스트 거부
- DNS로 얻은 **모든** 주소가 공인 IP여야 하고, 실제 연결은 검사한 IP로 고정(DNS 재바인딩 방지)
- 리다이렉트는 직접 따라가며 매번 같은 검사(최대 3회)
- HTML 2MB·8초, 대표 이미지 5MB·8초 + 매직 바이트 확인
- 미리보기 → 관리자 확인·수정 → **비공개 초안** 생성. 공개는 편집 화면에서 따로
- 단위 테스트 `tests/` (SSRF·정규화·파싱·리다이렉트)

## 배포

Supabase 새 프로젝트 + Vercel 새 프로젝트(Root Directory `apps/archive`) 절차는 `DEPLOY.md`. 점검: `node --env-file=.env.production.local scripts/check-deploy.mjs [--url 사이트]`.

## 환경 변수

`.env.example` 참고. 운영에서는 `ARCHIVE_SESSION_SECRET`(32자 이상, 기본값이면 시작 거부)와 강한 `ARCHIVE_ADMIN_PASSWORD`가 필수.
