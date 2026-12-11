# happiness-api-rs — Rust 앞단 서버

계획: `DESIGN_PROMPTS/planning/PLANNING_rust-migration.md`, 진행: `WORK_QUEUE.md` "API Rust 전환".

- axum + tokio. 모든 요청이 `src/front.rs`(CORS → 보안 헤더 → Redis IP 차단 → 스캐너 차단 → 전역 속도 제한, TS `main.ts`와 같은 순서·같은 값)를 지난다.
- Rust로 옮긴 경로만 `router()`에 붙이고, 나머지는 `src/proxy.rs`가 같은 컨테이너의 TS(`UPSTREAM_URL`, 기본 `http://127.0.0.1:8090`)로 그대로 넘긴다(본문 스트림 — 업로드·SSE 그대로, 리다이렉트 안 따라감, `X-Forwarded-For`는 없을 때만 소켓 주소).
- TS는 `API_FRONT=1`이면 IP 차단·스캐너 차단·속도 제한을 건너뛰고 127.0.0.1에만 연다(앞단이 이미 함).
- 환경 변수는 TS와 같은 이름(`PORT`, `CORS_ALLOWED_ORIGINS`, `SECURITY_RATE_LIMIT_*`, `APP_CLIENT_IP_HEADER`, `APP_TRUSTED_PROXY_HOPS`, `REDIS_URL`, `DATABASE_URL`, `JWT_SECRET`, `JWT_ISSUER`, `JWT_ACCESS_TOKEN_EXPIRY_MS`/`JWT_REFRESH_TOKEN_EXPIRY_MS`, `NODE_ENV`) + `UPSTREAM_URL`, 이미지 처리용 `SUPABASE_URL`·`SUPABASE_SERVICE_ROLE_KEY`·`SUPABASE_BUCKET`·`APP_WALL_CLOCK_OFFSET_MINUTES`, Rust 전용 `IMAGE_CONCURRENCY`(동시에 처리하는 사진 수, 기본 1·최대 4 — Render 무료는 CPU 0.1개)·`IMAGE_MAX_DECODE_MB`(사진 한 장을 풀 때 쓰는 메모리 상한, 기본 160), 문의·예약 운영 기록용 `NOTION_TOKEN`·`NOTION_*_DB_ID`(TS와 같음, 없으면 건너뜀), 신호 다리 `INTERNAL_TOKEN`(시작 스크립트가 만든다). 로컬은 `apps/api/.env`를 읽는다(`dotenvy`, cwd 기준).
- **끄기**: `RUST_DISABLE=auth`(아래 전부)·`auth.oauth`·`auth.recovery`·`photo`(사진 전부)·`photo.upload`·`photo.read`·`photo.write`·`series`·`portfolio`·`showcase`·`social`·`report`·`moodboard`·`inquiry`·`delivery`·`booking`·`meet`·`all`이면(쉼표로 여러 개) 그 영역을 TS로 넘긴다 — 운영에서 Rust 쪽이 이상하면 재배포 없이 환경 변수만 바꿔 되돌린다. `DATABASE_URL`이 없으면 옮긴 영역을 하나도 붙이지 않는다(앞단만).

## 옮긴 영역

| 영역 | 경로 | 비고 |
|---|---|---|
| auth (R2a) | `POST /api/auth/signup·login·refresh·logout`, `GET /api/auth/check-email·check-profile-name`, `PUT /api/auth/member/{id}/password·role·status` | `src/routes/auth.rs`. 응답·오류 코드·문구·로그인 잠금(5회·15분, Redis `rl:*` 공유)·보안 감사 로그가 TS와 같다 |
| auth.oauth (R2b) | `POST /api/auth/oauth/kakao·google·naver·apple/callback` | `src/routes/oauth.rs` + `src/oauth.rs`. Google 오류 구분(400·503·401)·`[OAUTH]` 로그 문구 그대로, Apple JWKS(1시간 캐시·모르는 kid는 5분에 한 번) |
| auth.recovery (R2b) | `POST /api/auth/find-email`, `POST /api/auth/password-reset/request·confirm`, `GET /api/auth/password-reset/verify` | `src/routes/recovery.rs` + `src/mail.rs`(Resend HTTPS만 — `MAIL_HOST`가 다른 SMTP면 이 영역은 TS에 둔다). 바깥 호출은 `reqwest`(rustls·ring) |
| photo.upload (R3) | `POST /api/photos/quick`, `POST /api/photos/upload`, `POST /api/upload/image` | `src/routes/photo_upload.rs` + `src/imaging.rs`(내용 서명으로 JPEG·PNG·GIF·WebP만 풀기, EXIF 방향, RGB 색 프로필 → sRGB, CMYK는 파일 속 프로필(없으면 단순 변환), Lanczos3 축소, 메타데이터 없이 다시 저장) + `src/color.rs`(분위기·팔레트 — TS와 같은 값) + `src/multipart.rs`(multer와 같은 규칙: 파일 20MB·본문 24MB, 파일 이름 latin1) + `src/storage.rs`. 사진 처리는 `spawn_blocking` + 세마포어(`IMAGE_CONCURRENCY`) |
| photo.read (R4a) | `GET /api/photos`(검색·필터·정렬·페이지·조회순·태그), `/suggestions`, `/saves/{memberId}`, `/genres/stats`, `/{id}`, `/{id}/similar`, `/{id}/tags·likes·shares` | `src/routes/photo_read.rs`. `{data,status}` 래퍼, pg_trgm 검색(확장이 없으면 ILIKE로 — TS와 같음), 비슷한 사진 점수 그대로. TS와 같은 요청 168개(pg_trgm 있을 때·없을 때) 응답을 바이트 단위로 비교해 1개만 다름(아래) |
| series (R4b) | `GET /api/series`(공개 목록)·`/discover`(탐색·추천·정렬)·`/mine`·`/{id}`, `POST·PUT·DELETE /api/series(/{id})`, `GET·POST·DELETE /{id}/appreciation`, `POST /{id}/photos`, `DELETE /{id}/photos/{photoId}`, `PUT /api/admin/series/{id}/featured` | `src/routes/series.rs`. 래퍼 없는 JSON·본문 없는 404/403·409 `{message}`, 작업 노트·함께한 사람 검사 문구, 초안은 본인·관리자만, 고정은 작가당 하나(같은 트랜잭션), 추천은 `updated_at`을 건드리지 않는다. TS와 같은 요청 293개(읽기·만들기·고치기·감상·사진·추천·지우기) 응답 비교 — 64비트를 넘는 경로 id만 다름(아래) |
| portfolio (R4c) | `GET /api/portfolio/{profileName}`(공개 포트폴리오)·`/{profileName}/config`, `PUT /{profileName}/template` | `src/routes/portfolio.rs` + 검증기 `src/layout.rs`. "직접 구성"(BLOCKS) 구성·스타일 검증을 JS `JSON.parse`·`JSON.stringify`와 같게(UTF-16 글, 외짝 서로게이트 → `\udXXX`, 넘치는 수 → Infinity, 깊은 중첩은 반복문으로 문법만 확인) 옮겼다. 경로 이름을 풀 수 없으면(`%ZZ`) TS로 넘긴다. TS와 같은 요청 596개(읽기·이상한 경로·권한·본문 형식·템플릿·스타일 60여 종·구성 블록 90여 종, 저장된 DB 값까지) 비교 — 본문 파서 차이 3개만 다름(아래) |
| showcase (R4d) | 추천사 `GET /api/testimonials/member/{id}`·`POST`·`PUT·DELETE /{id}`, 언론·수상 `GET /api/press/member/{id}`·`POST /api/press`·`DELETE /{id}`·`POST /achievements`·`DELETE /achievements/{id}`, 가격표 `GET /api/pricing/member/{id}`·`/my`·`POST`·`PUT·DELETE /{id}`, 브랜드 `GET /api/brands/member/{id}`·`POST`·`PUT·DELETE /{id}`, 뉴스레터 `POST /api/newsletter/subscribe/{memberId}`·`GET /unsubscribe/{token}`·`/subscribers` | `src/routes/showcase.rs` + `src/java.rs`(Spring처럼 본문 값을 글자·정수로 — `javaToString`의 JS 객체 키 순서, `intValue`의 버림·포화·아래 32비트, `parseInt` 실패 문구). 값 검사 순서(정수 400 → 작업 400 → 빈 필수 칸 500)까지 같다. 구독은 IP당 분당 5회(Redis `rl:newsletter:*` 공유). 토큰을 풀 수 없으면(`%zz`) TS로 넘긴다. TS와 같은 요청 1,432개(칸마다 값 35종·검사 순서·권한·이상한 id·목록 순서·구독 흐름·속도 제한) 비교 — 64비트 넘는 id 4개만 다름 |
| photo.write (R5a) | `POST /api/photos`(등록), `PUT /api/photos/reorder`, `PUT·DELETE /api/photos/{id}`, `POST /{id}/tags`·`DELETE /{id}/tags/{tagId}`, `POST·DELETE /{id}/likes`·`/{id}/saves`, `POST /{id}/shares` | `src/routes/photo_write.rs` + `src/js.rs`(JS `Number()`·`BigInt()` 변환 — Prisma처럼 정수 칸은 소수 버림·범위 밖 500, 글자 칸에 숫자면 500, 실수 칸은 Infinity 저장). 수정은 바뀐 칸이 없으면 저장 안 함(`updatedAt` 그대로, 소수 정수는 예외). 삭제는 좋아요·저장·보드·스팟·공유·태그를 지운 뒤 Storage 변형(빠른 등록 원본+썸네일, 예전 `_1024` 4종)을 지우고 사진 삭제 — 댓글·신고·작업 연결은 TS처럼 남는다. 자동 태그(`/{id}/auto-tags`)는 TS. TS와 같은 요청 3,710개(칸마다 값 41종·memberId 25종·본문 형태·순서 배열·태그 위치 값·권한·삭제 시 Storage 요청) 비교 — 반복 쿼리 이름·BIGINT 밖 경로 id만 다름 |
| social (R5b) | 팔로우 `POST·DELETE /api/follows`·`GET /check`·`/count`·`/followers`·`/following`, `GET /api/feed`, 댓글 `GET·POST /api/photos/{id}/comments`·`DELETE /api/comments/{id}`, 차단 `GET /api/blocks`·`POST·DELETE /api/blocks/{id}` | `src/routes/social.rs`. 쿼리 정수는 TS `requiredLong`처럼(JS trim → 정수 모양 → `Number()`, 없거나 틀리면 400), 댓글 본문은 UTF-16 500자·JS trim·`parentId`는 `BigInt()`(실패 500). 피드 건너뛰기는 Prisma처럼 아래 32비트(`prisma_skip`). 댓글 삭제는 답글 먼저, 차단은 INFO 로그. TS와 같은 요청 230개(쿼리 값 25종·본문 값 24종·parentId 23종·본문 형태·권한·탈퇴 회원·목록 순서) 비교 — 반복 쿼리 이름·BIGINT 밖 경로 id만 다름 |
| report (R5c) | 신고 `POST /api/photos/{id}/report`·`POST /api/comments/{id}/report`, 내 신고 `GET /api/photos/reports/mine`·`/unread-count`·`PUT /mine/{id}/seen`, 관리자 `GET /api/admin/reports`·`PUT /api/admin/reports/{id}` | `src/routes/report.rs`. 래퍼 없는 JSON, 사유는 JS `toUpperCase` 후 5종(없으면 400, 문자열 아니면 500), OTHER면 사유 글 필수, 사진·댓글 신고가 같은 10분 5번 제한(Redis `rl:report:{회원}`), 관리자 목록은 Spring 페이지 모양 그대로. TS와 같은 요청을 무드보드와 함께 360개 비교(감사 로그 행 포함) — 반복 쿼리 이름·BIGINT 밖 경로 id만 다름 |
| moodboard (R5c) | `GET·POST /api/moodboards`, 공개 `GET /api/moodboards/shared/{token}`, `GET·PUT·DELETE /api/moodboards/{id}`, `PUT /{id}/share`, `POST /{id}/photos`, `DELETE /{id}/photos/{photoId}` | `src/routes/moodboard.rs`. 이름은 JS `String()` → 태그 제거·trim → UTF-16 50자, 보드 30개·사진 500장 한도, 공유 토큰은 32자 hex(다시 켜면 새 토큰), 남의 보드는 404. 비교는 신고 줄 참고 |
| inquiry (R6a) | 공개 `POST /api/inquiry`, 수신함 `GET /api/inquiry/inbox`·`/inbox/unread-count`, `PUT /api/inquiry/{id}/read`, `DELETE /api/inquiry/{id}` | `src/routes/inquiry.rs`. 래퍼 없는 JSON, 검사 문구·순서(이름→이메일→메시지→수신자)·출처 작업(수신 작가 시리즈일 때만)·분석 이벤트 `INQUIRY_SENT`·작가 알림 메일(Resend, 입력 이스케이프)·운영 노션 기록·실시간 배지 신호가 TS와 같다. **신호 다리(`INTERNAL_TOKEN`)가 없거나 메일이 SMTP면 TS에 둔다** |
| delivery (R6a) | `GET·POST /api/delivery`, 공개 `GET·POST /api/delivery/{token}`·`PUT /{token}/view·approve·reject`, `GET /api/delivery/{id}/selections`, `DELETE /api/delivery/{id}` | `src/routes/delivery.rs`. 만료 1~90일, 같은 사진 두 번이면 한 행(마지막 위치), 비밀번호 bcrypt 10, 토큰당 5번 틀리면 15분 429(Redis `rl:delivery:*` 공유), 의견 2000자(UTF-16). 문의와 함께 TS와 509개 비교 같음(BIGINT 밖 경로 id만, 메시지에 든 토큰 값 제외) |
| booking (R6b) | `GET /api/booking`, `GET·PUT /api/booking/availability-settings`, `GET·POST /api/booking/blocked-dates`, `DELETE /api/booking/blocked-dates/{id}`, 공개 `GET /api/booking/{profileName}/availability`·`POST /api/booking/{profileName}`, `PUT /api/booking/{id}/confirm·reject·cancel·checklist·payment` | `src/routes/booking.rs`. 신청은 IP당 분당 10번(Redis `rl:booking:*` 공유, 사설 IP는 소켓 주소), 바뀐 칸이 있을 때만 UPDATE·노션 동기화, 차단 날짜 저장 오류는 모두 409. 예약 가능일은 TS의 JS Date 흉내까지 같게(0년 이하·275760-09-13 넘는 달은 500, 10000년 이상은 `+010000-01` 모양 키). TS와 406개 비교 같음(BIGINT 밖 경로 id, 404 메시지 속 주소만) |
| meet (R6c) | `GET·POST /api/meets`, `GET /api/meets/pending-count`, `GET /api/meets/{id}`, `PUT /api/meets/{id}/respond·confirm·location·cancel·complete`, `GET·POST /api/meets/{id}/availability`, `GET·POST /api/meets/{id}/messages` | `src/routes/meet.rs`. 실시간 신호 다리(`INTERNAL_TOKEN`)가 있을 때만 붙는다(상태가 바뀌면 두 사람에게 `badge`, 새 메시지는 `meet.message`). 상태가 실제로 바뀔 때만 UPDATE(updated_at), 장소 수정은 보내지 않은 칸도 null로(TS와 같게), 가능 날짜 응답 키는 JS 객체 순서(회원 번호 숫자 순), 확정 날짜는 JS `Date.UTC`처럼 0~99년을 1900년대로, 메시지 1000자는 UTF-16 길이. Spring 캐스트 오류(`(String)`·`(Number)`·`(List<String>)`)는 500. TS와 응답·저장값 330개 비교 같음(BIGINT 밖 경로 id만) |

같은 JWT(비밀·알고리즘 — 키 64바이트 이상이면 HS512)·같은 Redis 키라 TS가 만든 토큰을 Rust가, Rust가 만든 토큰을 TS가 그대로 받는다(계약 `cross-server.test.ts`).

### 같이 넣은 보강 (TS에도 같게 넣음 — 어느 쪽이 앞에 서도 동작이 같다)
- **refresh token 해시 저장**: Redis `rt:{회원}:{기기}`에 원문 대신 SHA-256(hex). 검사는 원문·해시 둘 다 받아 배포 중 기존 토큰이 끊기지 않는다.
- **토큰 버전 `tv:{회원}`**(초): 비밀번호 변경·정지·모든 기기 로그아웃 때 기록 → 그보다 먼저 발급된 access token은 바로 401(전엔 만료까지 30분 유효). 비밀번호를 바꾼 기기(`X-Device-Id`)의 refresh token만 남겨 그 기기는 refresh로 이어 쓴다. 검사는 `MGET tv bl` 한 번(Redis 없으면 통과 — 다른 Redis 사용처와 같음). 계약 `token-revoke.test.ts`.
- refresh 때 정지 회원이면 423 A006, 로그인 본문에 email이 없으면 400 C002(TS는 500이었다).
- 네이버는 이메일 확인 여부를 주지 않아 `@naver.com` 주소만 쓴다(그 밖은 `{id}@naver.user` — 남의 이메일 계정에 연결되지 않게).
- 재설정 메일 발급·발송은 응답 뒤에 처리(가입된 이메일만 느려져 가입 여부가 드러나던 것), 재설정 확정도 남은 access token을 끊는다.
- bcrypt는 bcryptjs와 같이 72바이트에서 자른다(서버 간 교차 확인함 — 바꾸면 기존 비밀번호가 안 맞는다).
- 사진 화소 상한(R3): 머리에 적힌 가로×세로가 1억 2천만을 넘으면 풀지 않는다(TS `MAX_INPUT_PIXELS`와 같은 값·같은 문구 — quick 400, upload 500). TS는 sharp 기본 상한(약 2억 6,800만)을 넘는 머리에서 `metadata()`가 던져 검사를 건너뛰고 원본을 그대로 저장했다 → 크기만 읽을 때는 상한을 끄도록 고침(master에도 반영, 계약 `upload.test.ts`).
- 사진(R3): TS 사진 4종(1024·512·256·128)도 EXIF 방향대로 돌린 뒤 줄인다(예전엔 세로 휴대폰 사진이 누운 채 저장됐다). Rust는 내용이 JPEG·PNG·GIF·WebP가 아니면 받지 않는다(sharp는 TIFF·AVIF 등도 풀었다). `upload/image`의 `folder`가 배열로 오면 거절(TS는 `..` 검사를 건너뛰었다). 사진이 아닌 TS 결과와의 차이: 같은 사진의 평균 화소 차이 0.04~2.7/255, CMYK 인쇄용 파일은 sharp 내장 프로필과 달라 약 12~19/255.
- 사진 조회(R4a): 같은 쿼리 이름이 여럿이면(`?keyword=a&keyword=b`) 첫 값을 쓴다(TS는 배열이 돼 500).
- 경로 id를 JS 숫자로 바꾼 값이 BIGINT 밖이면(`9223372036854775296` 이상, `/api/series/99999999999999999999`) 400 C002 — TS는 그 값으로 DB를 조회하다 넘쳐 500(본인 확인을 먼저 하는 좋아요·저장·공유는 403)이었다. 그 아래 값은 TS처럼 JS 숫자로 반올림해 쓴다.
- 목록 건너뛰기(R5b): Prisma `findMany({ skip })`는 JS 수를 64비트로 바꾼 뒤 **아래 32비트만** OFFSET에 쓴다(PG 문장 로그로 확인 — `skip 4294967297` → `OFFSET 1`), 64비트를 넘으면 500. 직접 쓴 SQL(`$queryRaw`)은 그대로 쓰되 64비트를 넘으면 500. Rust `routes::prisma_skip`이 같게 한다(사진 목록 `page`가 큰 값일 때 R4a와 TS가 달랐던 것도 이걸로 맞춤).
- 응답 숫자 표기: 실수는 `JSON.stringify`처럼 쓴다(`response::to_js_json` — `1e20` → `100000000000000000000`, `5e-7`, `1e+21`). serde_json 기본은 `1e20`·`1e-6`처럼 달랐다.
- 목록 개수(R5c): Prisma `take`도 `skip`처럼 아래 32비트만 LIMIT에 쓴다(`size=4294967297` → `LIMIT 1`, `4294967296` → `LIMIT 0`) — 관리자 신고 목록은 `prisma_skip`을 두 값 모두에 쓴다.
- 실시간 신호 다리(R6a): SSE 연결(`GET /api/events/stream`)과 버스는 아직 TS 프로세스 안에 있다. Rust로 옮긴 경로에서 생긴 신호(문의 배지, R6c 약속)는 `src/events.rs`가 같은 컨테이너의 TS `POST /internal/events`(헤더 `x-internal-token`)로 보낸다 — 기다리지 않고 실패는 경고 로그만. 비밀 `INTERNAL_TOKEN`은 `scripts/start.sh`·`dev-front.sh`가 기동마다 새로 만들어 두 프로세스에만 준다(32자 미만이면 TS가 경로를 붙이지 않고, Rust는 신호를 내는 영역을 TS에 둔다). 앞단 프록시는 바깥 요청의 이 헤더를 지운다 — 바깥에서 `/internal/events`는 없는 경로(404 C004). R8에서 SSE를 Rust로 옮기면 방향을 뒤집는다.
- 관리자 감사 로그: TS `AdminAuditInterceptor`가 `/api/admin/**`를 부른 관리자마다 `security_audit_log`에 `ADMIN_API`·`"METHOD /경로"`(쿼리 제외)·역할을 남긴다(권한 검사 뒤, 경로 id 검사 전). Rust는 `routes::require_admin_audited`로 같게 — R4b 시리즈 추천에는 빠져 있었던 것을 R5c에서 보완. 새 관리자 경로는 반드시 이걸 쓴다.
- 시리즈(R4b): Prisma처럼 정수 칸에 온 소수는 버리고(`displayOrder: 2.5` → 2) 저장하고, 문자열·불리언처럼 타입이 틀린 값은 TS와 같이 500.
- 요청 본문 JSON(모든 영역 공통, serde_json): 1e400처럼 넘치는 수, 외짝 서로게이트 이스케이프(`"\ud800"`), 128단계를 넘는 중첩은 400 C002 — TS(JSON.parse)는 받아들였다. 정상 클라이언트는 보내지 않는 값이고, 깊이 제한은 스택 보호라 그대로 둔다. 문자열 안에 담아 보내는 포트폴리오 구성·스타일은 JS와 같게 읽는다.
- Express처럼 라우팅 전에 **모든** 옮긴 경로(GET·DELETE 포함)의 JSON·폼 본문을 검사한다(`body::precheck` — 깨지면 400 C002, 100KB 넘으면 F002). 경로 값을 풀 수 없으면(`%zz`·깨진 UTF-8) 로그인 검사보다 먼저 400 C002 JSON(`routes::Path` — axum 기본은 글자 응답이거나 `%zz`를 그대로 넘겼다). 실수는 JS와 같게 읽는다(serde_json `float_roundtrip`).
- 폼 본문(`application/x-www-form-urlencoded`)은 평평하게 읽고 같은 이름은 마지막 값 — TS(Express `qs`)는 같은 이름을 배열로, `a[b]=1`을 객체로 만든다. 웹·모바일은 JSON만 보내 영향이 없다.
- 앞단 프록시가 TS 연결을 3초만 쉬게 둔다(Node keep-alive 5초 — 끊긴 연결로 보내 실패하던 것), 읽지 않은 요청 본문은 끝까지 비우고 응답한다(업로드 중 401·415에 연결이 끊기던 것).

## 실행·검증

```bash
cargo test                      # 단위
bash ../api/scripts/dev-env.sh up > /tmp/happiness-dev/up.log 2>&1
bash scripts/dev-front.sh       # TS 8090(앞단 뒤 모드) + Rust 8095
cd ../api && API_BASE_URL=http://localhost:8095 npm run test:contract   # 계약 전체가 Rust 앞단을 지나 통과해야 한다
```

운영 시작은 `scripts/start.sh`(TS·Rust를 함께 띄우고 하나가 죽으면 같이 끝냄). Render 설정 변경은 사용자 확인 후.
