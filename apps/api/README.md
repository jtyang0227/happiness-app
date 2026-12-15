# apps/api — DB 스키마·계약 테스트·운영 스크립트

**API 서버는 `apps/api-rs`(Rust)다.** 2026-12-15 운영이 Rust만으로 바뀐 뒤 이 폴더의 NestJS 서버 코드(`src/`)·단위 테스트·별도 어드민 진입점은 지웠다(R10 — 예전 코드는 git 이력, 운영 이미지로는 65a0432가 TS를 담은 마지막 커밋). 남은 것은 서버 언어와 무관한 것들이다.

| 무엇 | 위치 | 쓰임 |
|---|---|---|
| DB 스키마의 주인 | `prisma/schema.prisma`, `prisma/migrations/` | 스키마 변경은 여기서 `npx prisma migrate dev --name …` → 커밋 → 운영 `npx prisma migrate deploy`(운영 DB 변경은 사용자 확인 후). Rust 서버는 마이그레이션하지 않는다 |
| 기준선 기록 | `scripts/prisma-baseline.sh` | 운영 DB를 기준선에 올리는 절차(check → apply → resolve) |
| 예전 어드민 스키마 | `prisma/admin/`, `prisma.admin.config.ts` | 지운 어드민 API가 쓰던 `admin` 스키마 기록(운영 Spring 어드민 업그레이드 SQL `prisma/admin/upgrade/` 포함). 새 어드민은 앱 웹 `/admin` + 같은 API·`public` 스키마 |
| 계약 테스트 | `test/contract/*.test.ts` | HTTP만 쓰므로 어느 서버에나 — 기본 `http://localhost:8090`(`API_BASE_URL`로 바꿈) |
| Supabase 잠금 SQL | `db/supabase-lockdown.sql` | 공개 anon 키로 표를 직접 못 읽게(운영 실행은 사용자) |
| 로컬 환경 | `scripts/dev-env.sh` | PostgreSQL·Redis·마이그레이션·가짜 Supabase(54321) + Rust 서버 8090 |
| 운영 점검 | `scripts/smoke.mjs`, Actions › Smoke | 운영에 돌려도 안전한 읽기 위주 점검 |
| 사진 캐시 일괄 처리 | `scripts/backfill-photo-cache.mjs` | 기존 사진 캐시 헤더·썸네일(운영 실행은 사용자 승인 후) |

## 계약 테스트

```bash
(cd ../api-rs && cargo build --release)                    # 배치 테스트가 target/release/happiness-api-rs batch <작업>을 부른다(RS_BIN으로 바꿀 수 있음)
npm ci
scripts/dev-env.sh up > /tmp/happiness-dev/up.log 2>&1      # 파이프(| tail)로 받으면 백그라운드 서버가 파이프를 잡아 안 끝난다
npm run test:contract                                       # 37개 파일, 158 통과 + 1 건너뜀(12-15)
npm run typecheck                                           # 테스트 코드 타입 검사
```

- 준비용 DB 조작(`test/contract/db.ts` — 관리자 승격·전화번호·재설정 토큰 넣기)은 `DATABASE_URL`(기본 로컬 PG)을 쓴다.
- `best-ranking`이 가끔 실패하면 로컬 DB에 쌓인 행과 무작위 연도가 겹친 것 — 다시 돌리면 통과한다.
- 바깥 서비스는 진짜로 부르지 않는다: 가짜 Supabase(`scripts/fake-supabase.mjs`)를 dev-env가 띄우고, Gemini·예매처·Vision은 Rust가 루프백 주소일 때만 `GEMINI_BASE_URL`·`NOTICE_FETCH_BASE_URL`·`GOOGLE_VISION_BASE_URL`을 쓴다.
- 서버 종료: `fuser -k 8090/tcp 54321/tcp`(`pkill -f` 금지).

## 환경 변수

`.env.example` → `.env`(커밋 금지). Rust 서버·Prisma·계약 테스트가 같이 읽는다. 각 값의 뜻은 `apps/api-rs/README.md` 맨 위.

## 운영 연동 — 노션 동기화

예약 생성·상태 변경, 문의 접수를 운영자 노션 「해피니스 운영 센터」 DB로 보낸다(단방향, Rust `src/notion.rs`). 환경 변수가 없으면 꺼져 있고, 노션 오류는 경고 로그만 남긴다.

| 변수 | 설명 |
|---|---|
| `NOTION_TOKEN` | 노션 내부 통합 토큰(배포 환경 변수에만, 커밋 금지) |
| `NOTION_BOOKING_DB_ID` | 「예약」 DB ID |
| `NOTION_INQUIRY_DB_ID` | 「문의」 DB ID |
| `OPS_NOTION_INCLUDE_CONTACT` | `true`일 때만 고객 전화·이메일을 보낸다(기본: 이름 마스킹, 연락처 제외) |

노션 속성 표와 정기 실행 프롬프트는 `DESIGN_PROMPTS/planning/PROMPT_ops-notion-google.md`.

## 운영 스모크

```bash
node scripts/smoke.mjs --api https://happiness-api-ts.onrender.com --web https://happiness.io.kr
```

클라우드 개발 세션은 운영 도메인에 접속할 수 없어 GitHub Actions › Smoke(수동 실행)로 돌린다.

## 기록

Spring → TS(2026-11, `PLANNING_typescript-migration.md`)와 TS → Rust(2026-12, `PLANNING_rust-migration.md`, `apps/api-rs/README.md`)의 경로 표·의도적 차이·보안 패리티 기록은 git 이력의 이 파일(예: 커밋 257bc87)에 있다.
