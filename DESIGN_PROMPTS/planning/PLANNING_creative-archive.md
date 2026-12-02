# PLANNING — HAPPINESS Creative Reference Archive (2026-12-02, STEP 1 설계)

> 사용자 명세(2026-12-02 프로젝트 스레드 원문)를 바탕으로 한 STEP 1 산출물. **이 문서와 시안을 사용자가 확인하기 전에는 STEP 2(개발)를 시작하지 않는다**(`DESIGN_GUIDE_sketch-before-code.md`).
> 시안(HOME·ARCHIVE·모바일, 3방향): https://claude.ai/artifact/UnEzKZPvDNh2Ymwt75m1Vf (A Quiet Editorial 추천 / B Black Index / C Catalog Ledger).

## 0. 전제와 이번 결정

| 항목 | 결정(제안) | 이유 |
|---|---|---|
| 위치 | 같은 저장소 새 앱 **`apps/archive`** | `apps/web`은 지금 운영 중인 웹(Pages Router, 사진·모임 플랫폼)이라 덮어쓰지 않는다. 운영은 그대로 두고 브랜치에서 개발 |
| 운영 교체 시점 | **결정(2026-12-02): 완성되면 happiness.io.kr을 아카이브로 교체.** 기존 사진·모임 서비스의 새 주소·정리 방식과 전환 시점은 STEP 5에서 확인 | 사용자 결정 |
| 디자인 규칙 | **이 앱만 명세를 따른다** — Tailwind + shadcn/ui, 아이보리/블랙 팔레트 | 저장소 기본 규칙(Toss·Cosmos 모노크롬, inline style, 외부 UI 라이브러리 금지)과 다르지만 사용자가 이 앱에 명시적으로 요청. 기존 `apps/web`·`apps/admin`·`mobile`에는 적용하지 않는다 |
| DB | **별도 Supabase 프로젝트(추천)** 또는 운영 DB의 별도 스키마 `archive` | 아카이브는 기존 사진·모임 데이터와 관계가 없다. 운영 DB에 표를 만드는 것은 스키마 변경이라 사용자 확인 필요. 확인 전까지는 로컬 PostgreSQL 16에 같은 마이그레이션으로 개발 |
| 백엔드 | 독립 백엔드 없음 — Next.js Route Handler·Server Action + Supabase | 명세 13절. `apps/api`(NestJS)와 섞지 않는다 |
| 인증 | **자체 인증(결정 2026-12-02)** — `profiles.password_hash`(bcrypt) + jose 서명 HttpOnly 세션 쿠키, 역할 admin/editor | 명세는 Supabase Auth지만, 로컬·CI에서 Supabase 없이 끝까지 테스트할 수 있고 역할 확인이 한 곳(DB)에 모인다. 나중에 Supabase Auth로 바꿀 때는 `lib/auth.ts`만 교체 |
| 관리자 | `apps/archive/app/admin/*` (같은 앱 안) | 명세 15절 URL. 기존 `apps/admin`(사진 플랫폼 운영자용)과 별개 |
| 참고 사이트 | 분석만, 복제 금지 | 아래 1절 |

## 1. 참고 사이트 분석 (복제하지 않고 원리만)

- **blackpaper.co.kr**(2026-12-02 직접 확인): 첫 진입에 낙서(doodling) 인터랙션 → 건너뛰면 화면을 꽉 채우는 대형 대문자 산세리프 워드마크. 상단 메뉴는 짧은 대문자 5개, 흑/백 테마 토글, 하단에 고정된 강조색 띠(저작권·SNS). 목록 페이지는 세로로 회전한 섹션 라벨 + 포스터형 썸네일이 천천히 나타남.
  - 가져올 원리: 타이포그래피가 곧 그래픽, 메뉴 최소화, 섹션 이름을 크게·회전·번호로 표시하는 에디토리얼 장치, 느슨한 여백.
  - 가져오지 않을 것: 낙서 인트로(아카이브 진입을 늦춤), 강조 주황 띠(우리는 색을 절제), 그 구성 자체.
- **happiness.io.kr/explore**(현재 우리 둘러보기): 정렬·벽돌(masonry)·목록·매거진 4가지 보기, 필터 요약 칩, URL 쿼리 동기화 — 이미 검증된 탐색 패턴이라 ARCHIVE 필터·보기 전환에 재사용 개념으로 가져온다(코드는 새로 작성).

## 2. 기술 스택과 폴더 구조

- Next.js 16 App Router(서버 컴포넌트 기본) · TypeScript strict · Tailwind CSS 4 · shadcn/ui(Radix, 필요한 컴포넌트만 복사) · `@supabase/ssr` · `next/image`(WebP/AVIF) · Pretendard Variable(한글) + Inter Tight 계열(영문 제목) · Vercel Analytics.
- URL 메타데이터: 서버 전용 `lib/import/*`에서 `undici` fetch + `cheerio`(OG·meta·JSON-LD 파싱). 이미지 형식은 매직 바이트로 확인, `sharp`로 리사이즈.

```
apps/archive/
├── app/
│   ├── (site)/                 # 공개 사이트 레이아웃(SiteHeader/SiteFooter)
│   │   ├── page.tsx            # HOME
│   │   ├── archive/page.tsx    # ARCHIVE (searchParams = 필터 상태)
│   │   ├── archive/[slug]/page.tsx   # DETAIL (format별 레이아웃 분기)
│   │   ├── collections/page.tsx, collections/[slug]/page.tsx
│   │   ├── discover/page.tsx, about/page.tsx, search/page.tsx
│   │   └── not-found.tsx, error.tsx
│   ├── admin/                  # 관리자(미들웨어 + 서버에서 role 재검증)
│   │   ├── login/page.tsx, page.tsx(Dashboard)
│   │   ├── archives/{page,new/page,[id]/edit/page}.tsx
│   │   ├── import/page.tsx, collections/…, categories/…, tags/…, media/…, users/…, settings/…
│   └── api/                    # Route Handler: random, import/preview, media/upload
├── components/
│   ├── site/  SiteHeader SiteFooter HeroSection FormatNavigation RandomDiscovery
│   ├── archive/ ArchiveCard(masonry|editorial|compact) MasonryGrid EditorialGrid ArchiveList
│   │            ArchiveFilters ArchiveSearch RelatedArchives SourceInformation
│   │            detail/{Image,Text,Website,Book,Object,Space}Detail
│   ├── collection/ CollectionCard CollectionDetail
│   ├── admin/ AdminSidebar AdminHeader ArchiveForm MediaUploader ImportPreview
│   └── ui/    shadcn 컴포넌트(button, input, select, dialog, sheet, tabs, toast…)
├── lib/
│   ├── supabase/{server,client,admin}.ts   # admin = service role, 서버 전용
│   ├── queries/  archives.ts collections.ts discover.ts search.ts   # 공개 조회는 status='published'만
│   ├── import/   validate-url.ts ssrf.ts fetch-html.ts parse-metadata.ts
│   ├── auth.ts   # requireRole('admin'|'editor')
│   └── types.ts  # Archive, Format, ArchiveCardVariant …
├── supabase/migrations/*.sql   # 단일 진실 공급원(로컬 PG·Supabase 같은 파일)
├── supabase/seed.sql           # 샘플 데이터(is_sample=true 표시)
└── tests/ (vitest 단위 + playwright e2e)
```

## 3. 데이터베이스 설계 (Supabase PostgreSQL)

명세 12절 표를 그대로 쓰되, 운영에 필요한 몇 가지를 더했다(굵게).

- `archives`: id uuid PK, archive_no bigint **identity UNIQUE**(사용자에게 보이는 번호, 자동 증가), title, slug UNIQUE, description, content jsonb(형식별 필드 — 아래), format_id FK, source_url, **source_url_normalized UNIQUE(null 허용, 중복 URL 검사)**, status enum(`draft|published|archived`), is_featured, **is_sample bool**(샘플/실데이터 구분), **deleted_at**(소프트 삭제), **search_tsv tsvector(generated)**, published_at, created_at, updated_at, **created_by**.
  - `creator_id`는 명세에 있지만 `archive_creators`(다대다)와 겹쳐 **다대다만 사용**(대표 제작자는 sort_order 0).
  - content jsonb 형식별 키: TEXT `{body, author}` · WEBSITE `{site_name, favicon, url}` · BOOK `{author, publisher, year, isbn}` · OBJECT `{brand, maker}` · SPACE `{architect, location}` · IMAGE `{photographer}`. 앱에서 zod 스키마로 검증.
- `formats`(6개 고정 시드), `subjects`, `tags`, `creators`, `archive_tags`, `archive_subjects`, `archive_creators(sort_order)`.
- `media_assets`: archive_id, storage_path, media_type, width, height, alt_text(**공개 시 필수**), is_primary(아카이브당 1개 부분 UNIQUE), **blur_data_url**(블러 미리보기), created_at.
- `collections`(title, slug, description, cover_image, status, sort_order, published_at, **curator_id**, deleted_at), `collection_items(collection_id, archive_id, sort_order, PK 2개)`.
- `source_records`: original_url, source_title, creator_credit, license_type, permission_status(`unknown|permitted|fair_use|requested|denied`), attribution_text, imported_at. **archive 삭제 시 지우지 않음**(ON DELETE SET NULL — 출처 보존).
- `import_jobs`: url, status(`pending|fetched|failed|approved|rejected`), extracted_metadata jsonb, error_message, created_by, created_at, updated_at.
- `profiles`(auth.users와 1:1, role `admin|editor`), `audit_logs`(user_id, action, target_type, target_id, **diff jsonb**, created_at).
- 확장 대비: `bookmarks`·`submissions`(외부 제출)는 만들지 않되 archives에 `submitted_by` 같은 컬럼을 미리 넣지 않는다(필요할 때 표 추가로 해결 — 지금 비워 둔 컬럼은 부채).

**RLS**: 모든 표 RLS 켜기. anon은 `status='published' AND deleted_at IS NULL`인 archives/collections와 그에 딸린 미디어·태그만 SELECT. 쓰기는 `profiles.role in (admin, editor)`만, users·settings·삭제(하드)는 admin만. 서버에서 한 번 더 `requireRole` 검사(이중 방어).

**검색**: `search_tsv` = setweight(title A, description B, 태그·주제·제작자·출처 이름 C) — `simple` 설정(한국어 형태소 분석기 없음) + `pg_trgm` GIN(title, description)으로 부분 일치·한글 보완. 한·영 검색어 20개로 품질 표를 만들어 STEP 5에서 확인, 부족하면 PGroonga 등 확장 검토.

**Storage**: 버킷 `archive-media`(공개 읽기, 쓰기는 editor+), 경로 `archives/{archive_id}/{uuid}.{ext}`.

## 4. 페이지별 명세 (요약 — 명세 원문 5~11절을 따르고 아래만 보탬)

| 페이지 | 핵심 | 상태 화면 |
|---|---|---|
| HOME `/` | HERO(카피 고정) → EDITOR'S SELECTION(is_featured 2~4) → BROWSE BY FORMAT(6, 개수 표시) → RECENTLY ARCHIVED(최신 8) → COLLECTIONS(3~6) → RANDOM DISCOVERY(`/api/random`, 버튼마다 새 자료) → FOOTER | featured가 없으면 섹션 숨김 |
| ARCHIVE `/archive` | 제목+개수, 검색, 필터(format·subject·tags·date·sort), 보기 3종(masonry 기본), 무한 스크롤 + "더 보기" 버튼 폴백, **모든 상태 URL 쿼리**(`?format=image&subject=graphic&tags=a,b&from=2024&sort=latest&view=masonry&q=`) | 결과 없음 → 필터 지우기 버튼, 오류 → 다시 시도 |
| DETAIL `/archive/[slug]` | format별 6레이아웃 + 공통 메타(번호·날짜·형식·주제·태그) + SourceInformation(출처·라이선스·권리 상태 명시) + RelatedArchives | 비공개/없음 → 404 |
| COLLECTIONS | 목록(커버·제목·설명·개수·날짜) / 상세(커버·설명·큐레이터·그리드·관련 컬렉션) | 빈 컬렉션 안내 |
| DISCOVER | RANDOM · RELATED(태그 2·주제 1.5·형식 1·같은 컬렉션 2 점수) · EDITOR'S PICK | |
| ABOUT | 철학(COLLECT/CURATE/CONNECT/REDISCOVER), 수집·분류 방식, 제출 안내(메일), Contact, SNS | |
| SEARCH `/search?q=` | ARCHIVE와 같은 그리드 + 컬렉션 결과, 헤더 검색(⌘K 열기) | 결과 없음 + 추천 태그 |
| ADMIN | Dashboard(수치 4 + 최근 자료 + 최근 수집 작업), 자료 목록(상태 탭·검색·일괄 상태 변경), 등록/수정(ArchiveForm — slug 자동, 이미지 여러 장·대표 지정·alt 필수, 임시 저장), URL Import, 컬렉션(자료 고르기·드래그 정렬), 분류·태그(병합), 미디어, 사용자·역할(admin만), 설정 | 삭제는 소프트 삭제 + 2단계 확인, 모든 쓰기는 audit_logs |

### URL Import 흐름과 보안
URL 입력 → 형식 검사(http/https만, 포트 80/443) → **DNS 조회 후 모든 IP가 공인인지 확인**(127/8, 10/8, 172.16/12, 192.168/16, 169.254/16(메타데이터 포함), 100.64/10, ::1, fc00::/7, fe80::/10, 0.0.0.0 차단) → 확인한 IP로 직접 연결(DNS 재바인딩 방지) → 리다이렉트는 수동으로 최대 3번, **매번 재검증** → 응답 2MB·8초 제한, `text/html`만 → 메타 추출(title, description, og:image, site_name, favicon, author, published_time, canonical) → og:image는 같은 SSRF 검사 + 5MB + 매직 바이트(JPEG/PNG/WebP/GIF/AVIF) → 정규화 URL 중복 검사 → 미리보기에서 관리자가 수정 → 승인 시 draft로 저장(자동 공개 없음) + source_records 기록. 이미지는 기본적으로 **썸네일만 저장하고 출처 링크 유지**, 권리 상태 `unknown`이면 공개 시 경고.

## 5. 디자인 시스템 (이 앱 전용)

- 색(Tailwind 토큰): `ink #111111` · `ivory #F5F3EE`(기본 배경) · `paper #FFFFFF` · `stone #8A8A85`(메타, 아이보리 위 대비 3.4:1이라 **14px 이상·보조 정보에만**, 본문 회색은 `#6B6B66` 4.9:1 추가) · `line #E5E2DC`. 다크 모드는 HERO 같은 구간에만 반전(전역 다크 모드는 초기 제외).
- 글자: 디스플레이(영문 대문자, 72–160px, 자간 -0.04em) / 제목 24–40 / 본문 16–17 줄간 1.7 / 메타 11–12 대문자 자간 +0.08em(번호 `No. 0142`처럼 고정폭 숫자).
- 그리드: 12열, 데스크탑 여백 40px·태블릿 24·모바일 16. Masonry = CSS columns(5/4/3/2열), 원본 비율 유지(`width/height`로 자리 확보 → 레이아웃 흔들림 없음).
- 모션: 이미지 로드 시 블러→선명 200ms, 카드 호버는 이미지 1.02배 + 메타 표시만, `prefers-reduced-motion` 존중.
- 카드 UI 최소화: 테두리·그림자·둥근 모서리 없음(이미지 모서리 0), 구분은 여백과 가는 선(`line`)으로.
- 접근성: 포커스 링 2px ink, 모든 이미지 alt, 키보드로 필터·보기 전환·랜덤 버튼 조작, 색 대비 AA.

## 6. 단계와 작업 큐

STEP 1(이 문서 + 시안) → 사용자 확인 → STEP 2 UI(샘플 데이터로) → STEP 3 Supabase 연결·검색·이미지 → STEP 4 관리자·URL Import → STEP 5 검수·배포(Vercel 새 프로젝트는 사용자 확인 후). 각 단계는 `WORK_QUEUE.md` 항목으로 커밋.

## 7. 사용자 확인이 필요한 것
1. ~~시안 방향~~ → **A Quiet Editorial**(2026-12-02 "권장으로 다 진행해줘").
2. ~~happiness.io.kr 거취~~ → 메인 주소를 아카이브로 교체(2026-12-02 결정). 남은 것: 기존 사진·모임 서비스를 어느 주소로 옮길지·정리할지(STEP 5).
3. ~~DB~~ → **새 Supabase 프로젝트**(같은 날 결정). 사용자가 프로젝트를 만들 때까지 로컬 PostgreSQL로 개발, 운영 적용은 그때 다시 확인.
4. 배포: Vercel 새 프로젝트 생성(확인 후).
