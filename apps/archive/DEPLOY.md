# 배포 런북 — Supabase + Vercel (`apps/archive`)

운영 사이트·API와 **완전히 분리된** 새 Supabase 프로젝트와 새 Vercel 프로젝트에 올린다. 기존 happiness-app(웹·API·DB)은 건드리지 않는다.
비밀값(DB 비밀번호, service_role 키, 세션 키, 관리자 비밀번호)은 채팅·저장소에 쓰지 말고 대시보드와 내 PC의 `.env.production.local`(커밋 금지)에만 둔다.

## 0. 준비물

- Node 20.6 이상(`node --env-file` 사용), 이 저장소를 받아 둔 PC
- `cd apps/archive && npm ci`

## 빠른 길 — Vercel–Supabase 연동(비밀값을 직접 옮기지 않음)

1. Supabase에 프로젝트를 만든다(서울).
2. Vercel 프로젝트(Root `apps/archive`)를 만들고 Supabase 연동(Supabase › Project Settings › Integrations › Vercel, 또는 Vercel Marketplace)을 연결한다 —
   `POSTGRES_URL`·`POSTGRES_URL_NON_POOLING`·`SUPABASE_URL`·`SUPABASE_SERVICE_ROLE_KEY`가 자동으로 들어간다.
3. Vercel에 비밀이 아닌 값 2개만 직접 넣는다: `NEXT_PUBLIC_SITE_URL`, `ARCHIVE_ADMIN_EMAIL`(첫 관리자 이메일).
4. Production 배포 — `npm run vercel-build`가 마이그레이션·버킷 준비를 하고, 관리자가 없으면 빌드 로그에 **설정 코드**를 남긴다.
5. `/admin/setup`에서 설정 코드 + 이메일 + 비밀번호로 첫 관리자를 만든다(관리자가 생기면 이 화면은 닫힌다).

세션 서명 키(`ARCHIVE_SESSION_SECRET`)를 따로 넣지 않으면 Supabase 서버 키에서 파생한다(키를 바꾸면 모두 로그아웃).

## 1. Supabase 새 프로젝트 (수동)

1. supabase.com › New project — Region **Northeast Asia (Seoul)**, DB 비밀번호는 비밀번호 관리자로 생성
2. Project Settings › Database › Connection string에서 두 주소를 복사
   - **Session pooler**(포트 5432) — 내 PC에서 마이그레이션·관리자 만들 때
   - **Transaction pooler**(포트 6543) — Vercel `DATABASE_URL`
3. Project Settings › API — Project URL, `service_role`(secret) 키
4. `apps/archive/.env.production.local` 만들기(커밋 금지, `.gitignore` 대상):

```
DATABASE_URL=<Session pooler 주소, 5432>
ARCHIVE_SESSION_SECRET=<openssl rand -base64 48>
ARCHIVE_ADMIN_EMAIL=<관리자 이메일>
ARCHIVE_ADMIN_PASSWORD=<12자 이상>
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service_role 키>
SUPABASE_STORAGE_BUCKET=archive-media
NEXT_PUBLIC_SITE_URL=https://<사이트 주소>
```

5. 실행(모두 멱등 — 다시 돌려도 안전):

```bash
node --env-file=.env.production.local scripts/migrate.mjs        # 표 + RLS·anon 권한 회수
node --env-file=.env.production.local scripts/setup-storage.mjs  # archive-media 버킷(공개 읽기·10MB·이미지만)
node --env-file=.env.production.local scripts/create-admin.mjs   # 첫 관리자(샘플 없음), 비밀번호 바꾸기는 --reset
node --env-file=.env.production.local scripts/check-deploy.mjs   # 전부 PASS인지
```

샘플 40건이 필요하면 `node --env-file=.env.production.local scripts/seed.mjs`(샘플만 `is_sample`로 표시 — 다시 돌리면 샘플만 교체).

## 2. Vercel 새 프로젝트

1. vercel.com › Add New › Project › `jtyang0227/happiness-app` 가져오기
2. **Root Directory = `apps/archive`** (Framework는 Next.js 자동, 설정은 `vercel.json` — 서울 리전 icn1, 이 폴더가 안 바뀐 커밋은 빌드 건너뜀)
3. Environment Variables(Production): 위 표와 같되 `DATABASE_URL`만 **Transaction pooler(6543)** 주소. `ARCHIVE_ADMIN_*`는 넣지 않아도 된다.
4. Deploy → 끝나면 `xxx.vercel.app` 주소로 확인:

```bash
node --env-file=.env.production.local scripts/check-deploy.mjs --url https://<xxx>.vercel.app
```

`/admin/login`에서 로그인 → 자료 1건 만들어 이미지 업로드·공개 → 공개 페이지에 보이는지.

## 3. 도메인

먼저 `archive.happiness.io.kr` 같은 하위 주소로 붙여 내용을 채운 뒤, 메인 주소 교체는 따로 결정한다(기존 웹은 OAuth 리다이렉트·비밀번호 재설정 메일 링크·API CORS·모바일 링크가 `happiness.io.kr`을 쓰므로 함께 옮겨야 한다).
Vercel › Project › Settings › Domains에 주소 추가 → 안내되는 CNAME을 DNS에 등록 → `NEXT_PUBLIC_SITE_URL`을 그 주소로 바꾸고 Redeploy.

## 되돌리기

- 사이트: Vercel › Deployments에서 이전 배포 Promote, 또는 도메인 제거
- DB: 이 프로젝트 전용이라 다른 서비스에 영향 없음. 처음부터 다시 하려면 Supabase 프로젝트를 새로 만들면 된다

## 운영에서 알아 둘 것

- 로그인 실패 제한은 DB(`login_attempts`, IP+이메일 해시)에 센다 — 서버리스 인스턴스끼리 공유
- Vercel에서 Supabase 키가 없으면 업로드가 실패한다(서버리스 디스크는 사라지므로 로컬 저장을 막음)
- URL Import는 공인 IP·80/443만 접속, 가져온 자료는 비공개 초안으로만 생성
