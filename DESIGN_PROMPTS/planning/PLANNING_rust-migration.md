# API Rust 전환 계획 (2026-12-11)

> 사용자 요청(12-11): "로그인 쪽도 다 보안 때문에 Rust로" → "끝나면 API는 다 전환". 12-09 "서버는 TS 유지" 결정을 뒤집는다.
> 순서: **로그인·인증 → 무거운 계산(사진 처리·결 분석) → 나머지 전부**. 단계마다 같은 API 계약을 지키고 계약 테스트로 확인한다.
> 진행 기록은 `WORK_QUEUE.md` "Rust 전환" 묶음.

## 1. 솔직한 보안 효과

| 질문 | 답 |
|---|---|
| Rust로 옮기면 로그인이 더 안전해지나 | **언어 자체로는 거의 아니다.** TS(Node)도 메모리 안전 언어다. Rust가 막아 주는 버퍼 넘침·해제 후 사용 같은 문제는 지금 TS 코드에도 없다. |
| 그럼 로그인 구멍은 어디서 생기나 | 논리 실수. 12-11 발견한 Apple 구멍(서명 안 보고 이메일로 계정 연결 → 누구나 남의 계정 로그인)은 Spring Java → TS로 1:1 옮기며 따라온 논리 실수라 Rust였어도 똑같이 생긴다. 막는 건 "가짜 토큰은 거절" 같은 테스트와 검토다. |
| Rust로 실제 얻는 것 | ① 업로드 사진을 C 라이브러리(sharp/libvips) 대신 메모리 안전한 Rust 디코더로 읽는다 — 믿을 수 없는 파일을 여는 곳이라 실제로 공격면이 준다. ② npm 의존성 수백 개(Nest·Prisma 등)가 줄어 공급망 위험이 준다(`cargo audit`로 점검). ③ 비밀번호 확인이 지금 순수 JS(bcryptjs)라 무료 서버(0.1 CPU)에서 느리고 로그인 폭주에 약한데, Rust는 훨씬 빠르다. ④ 메모리가 적어 512MB 무료 서버에 여유. |
| 옮기면서 함께 넣을 보강 | 비밀번호 변경·회원 정지·"모든 기기 로그아웃" 시 남은 access token도 즉시 끊기(토큰 버전), refresh token을 Redis에 해시로 저장, 소셜 로그인은 확인된 이메일만 연결(Apple·Kakao는 TS에서 이미 수정, Naver 정리), 비교는 상수 시간. 이것들은 TS에서도 할 수 있는 일이다. |

## 2. 구조

- 새 폴더 `apps/api-rs` — axum + tokio, DB는 sqlx(PostgreSQL, **기존 표 그대로 — 스키마 주인은 계속 Prisma 마이그레이션**, 전환이 끝나면 SQL 파일로 넘김), redis, bcrypt, jsonwebtoken.
- **Rust가 바깥 포트를 받고, 아직 안 옮긴 경로는 같은 컨테이너 안 TS(127.0.0.1)로 넘긴다** — Spring → TS 전환 때 쓴 `LEGACY_API_URL` 방식 그대로. 그래서 중간에 기능이 빠지지 않는다.
- 호환: 같은 `JWT_SECRET`·같은 알고리즘(키 길이로 HS256/384/512)·같은 클레임, 같은 Redis 키(`rt:`·`bl:`·잠금), 같은 `ApiResponse`·오류 코드·`LocalDateTime` 형식·XSS 쿼리 이스케이프. → 로그인을 Rust로 바꿔도 아무도 로그아웃되지 않고, 프록시를 끄면 즉시 TS로 되돌아간다.
- 배포: **Render 무료 서비스 하나에 Rust + TS를 함께**(Docker). 무료 인스턴스 시간 750시간은 작업 공간 합계라 둘을 따로 깨워 두면 한 달을 못 버티고(keepalive로 하나만 깨워도 약 744시간), 깨우는 시간(약 1분)도 두 번 걸린다. 메모리는 Node 약 200MB + Rust 수십 MB. Rust 빌드는 무거워 GitHub Actions(공개 저장소 무료)에서 만드는 쪽을 우선 검토(Render 빌드 분 절약).

## 3. 단계

| 단계 | 내용 | 확인 |
|---|---|---|
| R0 | Apple 구멍 수정(TS) | 단위 8·계약 oauth/auth 통과 — af2f1e3, **운영 반영은 사용자 승인** |
| R1 | Rust 뼈대: 프록시, health, 공통(ApiResponse·오류표·시간 형식·XSS 쿼리·보안 헤더·전역 속도 제한·client IP) | 전 경로가 프록시여도 계약 테스트 전체가 Rust 앞단에서 통과 |
| R2 | 로그인·인증: signup·login·refresh·logout·check-*, 비밀번호 변경·탈퇴, 계정 찾기·재설정, OAuth 4종, 인증 판정(JWT·블랙리스트·정지 회원) + 1절 보강 | auth·oauth·recovery·access-control 계약 + 서버 간 토큰 호환(`OTHER_API_BASE_URL`) |
| R3 | 무거운 계산: 사진 올리기(형식 검사·EXIF 회전·2048/512 변형·결 분석), 이미지 변형 | quick-upload 계약 + 같은 픽셀 → 같은 결 단위 비교 |
| R4 | 공개 조회(사진·시리즈·포트폴리오·탐색) | 해당 계약 |
| R5 | 팔로우·댓글·차단·신고·무드보드·피드 | 해당 계약 |
| R6 | 문의·예약·약속·납품·분석 | 해당 계약 |
| R7 | 모임(피드·투표·티켓·도우미·AI·스토리) — 가장 큼, ai-guard 규칙 그대로 | 해당 계약 + `GUIDE_ai-agent-security.md` 체크리스트 |
| R8 | 캘린더·SSE·배치·카나리·어드민(`/api/admin/**`) | 해당 계약 |
| R9 | 컷오버: 프록시로 가는 요청 0 확인 → TS 제거 → Render는 Rust만 | 스모크 + **사용자 승인** |
| R10 | TS 서버 코드 삭제(12-15): `apps/api/src`·단위 테스트·어드민 진입점, 별도 어드민 웹 `apps/admin`, 프록시·신호 다리·영역 끄기(`RUST_DISABLE`)·`start.sh`. 실행 이미지는 `debian:bookworm-slim` + Rust 바이너리만. 남긴 것: Prisma 스키마·마이그레이션, 계약 테스트(배치는 Rust `batch` 명령), 운영 스크립트 | cargo 단위 149 + 경로 대조 2, 계약 158 + 1 skip, 컨테이너 계약 통과 → 12-15 사용자 승인, master 71a45c1, 15:38 KST Render 배포·health·Smoke 통과 |

## 4. 사용자 확인이 필요한 지점

1. Apple 수정 운영 반영(R0) — 지금.
2. Render 서비스를 Docker(Rust + TS 한 컨테이너)로 바꾸기 — R1/R2를 운영에 올릴 때.
3. 로그인을 Rust로 운영 전환(인증 변경) — R2 끝.
4. 최종 컷오버·TS 삭제 — R9.

### 4-1. 운영 반영 순서 (12-14 사용자 결정: 첫 배포부터 Rust만)

Render `happiness-api-ts` 한 서비스에서, 주소·환경 변수는 그대로.
1. Environment에 `API_TS` = `off` 추가("Save only").
2. Settings › Build › Source **Edit**(대시보드엔 런타임만 바꾸는 칸이 없다 — 소스를 다시 고르면서 Runtime을 고른다) → Runtime **Docker**, **Root Directory 비우기**(Docker는 Root Directory 밖 파일을 못 본다), Dockerfile Path `./apps/api-rs/Dockerfile`, Docker Build Context `.`, Docker Command 비우기(이미지 CMD = `start.sh`). Health Check Path는 `/actuator/health` 그대로. Git Provider 탭은 GitHub 연결(OAuth)을 다시 요구해서, 12-15에는 사용자 선택으로 **Public Git Repository** 탭(`https://github.com/jtyang0227/happiness-app`, 공개 저장소)으로 했다 — 그래서 GitHub 커밋 옆 Render 배포 기록이 더 안 남고 자동 배포는 켤 수 없다(운영 커밋은 health `commit`으로 본다). 소스를 저장하면 배포가 바로 시작된다.
3. Manual Deploy › Deploy latest commit. Rust만 모드는 DB·영역이 하나라도 빠지면 시작하지 않고, Render는 health를 못 넘긴 새 배포 대신 예전 배포를 그대로 둔다.
4. 확인: health `commit`이 새 커밋인지, Actions › Smoke.

되돌리기: 문제가 Rust에만 있으면 `API_TS`를 지우고 Deploy(같은 이미지로 TS+Rust 함께). 이미지·빌드 문제면 Source Edit(공개 주소 그대로)에서 Runtime **Node**, Root Directory `apps/api`, Build `npm ci --include=dev && npm run build`, Start `node dist/main.js`로 되돌리고 Deploy(예전처럼 TS만).
비용: Docker 빌드는 Render 빌드 시간(Hobby 월 500분)을 쓴다 — 로컬 2 CPU 캐시 없이 약 4분. 결제 수단이 있으면 넘을 때 자동 구매되므로 Billing 지출 한도 확인.
TS 코드 삭제(④)는 Rust만으로 며칠 문제없이 돈 뒤.

**R10(TS 코드 삭제) 뒤 되돌리기**: 새 이미지는 TS가 없어 `API_TS`와 무관하다. 문제가 생기면 Manual Deploy › "Deploy a specific commit"으로 65a0432(또는 문서만 다른 257bc87) — 그 이미지는 Render에 남겨 둔 `API_TS=off` 때문에 Rust만 돈다(그래서 이 변수는 지우지 않는다). TS로 완전히 돌아가려면 그 커밋을 배포한 뒤 `API_TS`를 지운다.

**운영 반영 결과(12-15)**: 위 순서로 배포 `dep-dcgaaro473hc739j9jng`, 커밋 b2880d7(97d9664 + 웹·문서만), Render 빌드 약 5분 50초, 11:32:57 KST Live. 시작 로그 "TS 없이 Rust만 돕니다"·영역 33개 전부·배치 일정 시작. health 200 `{UP, b2880d7}`, Actions › Smoke(API·웹) 모두 통과, 공개 조회·비로그인 401·Google 가짜 code 401 확인, 배포 뒤 1시간 로그 ERROR 없음. 남은 것: 며칠 안정 확인 → TS 코드 삭제(④).

**접속 주소 헤더(12-15)**: 운영 서비스엔 `APP_CLIENT_IP_HEADER`가 없었다(render.yaml에만 있고 이 서비스는 Blueprint 동기화가 아님) — TS 때부터 X-Forwarded-For 첫 값(클라이언트가 바꿀 수 있음)을 접속 주소로 썼다. 사용자 결정으로 `APP_CLIENT_IP_HEADER=CF-Connecting-IP` 추가 후 master 65a0432 배포(빌드 약 2분, 12:45 KST Live), health `{UP, 65a0432}`, Smoke 통과, 시작 로그 ERROR 없음. 헤더가 없는 요청은 예전처럼 X-Forwarded-For로 돌아간다.

## 5. 전환 기간 규칙

- 웹·모바일은 바뀌지 않는다(같은 주소·같은 응답).
- 새 기능: (R10 뒤) API는 Rust(`apps/api-rs`)에만. 전환 중에는 아직 TS에 있는 영역이면 TS로, 이미 옮긴 영역이면 Rust로 했다. `packages/api-contract` 타입은 유지하고 Rust 응답 모양은 계약 테스트로 맞춘다.
- 무료 범위만. 유료 플랜·결제 연결 없음.

## 6. 위험

- 규모: TS 약 15,000줄·경로 361개·계약 테스트 파일 38개. 한 번에 끝나지 않고 여러 세션에 나눠 진행한다. 그동안 두 언어를 함께 유지한다.
- 시간 형식·이스케이프·정렬 같은 작은 차이 — 계약 테스트가 잡는다(12-07 Go 이식은 계약 126/126까지 맞췄다가 12-09 결정으로 중단, 이력 9f21bf1 — 이식 방식 참고용).
