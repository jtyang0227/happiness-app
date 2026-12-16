# 어드민을 admin.happiness.io.kr로 — 하나로 운영 (2026-12-03)

사용자 결정(2026-12-03): **새 서비스를 늘리지 않고, 같은 DB를 쓴다.**
→ 앱 웹(`apps/web`)에 이미 있는 `/admin` 화면(앱 API·앱 DB `public`·같은 로그인, ADMIN 권한)을 어드민으로 쓴다.
별도 어드민 API(`dist/admin-main.js`, 스키마 `admin`)·어드민 웹(`apps/admin`)은 운영에 띄우지 않는다.

## 주소
- `admin.happiness.io.kr` → `happiness.io.kr/admin`으로 이동(`apps/web/vercel.json` redirects, host 조건).
- 사용자 할 일: Vercel `happiness-app` 프로젝트 › Domains에 `admin.happiness.io.kr` 추가 → DNS에 `admin` CNAME(Vercel이 알려 주는 값). 새 프로젝트·새 서비스는 없음.

## 지금 앱 /admin에 있는 것
대시보드, 회원(권한 변경·삭제), 사진(장르 편집·삭제), 카테고리 통계, 태그(목 데이터), 신고 처리, 작업 추천(큐레이션), 갤러리 순서.

## 1차로 옮긴 것 (2026-12-03, "운영 핵심")
- 회원 정지·해제: `PUT /api/auth/member/{id}/status {status: ACTIVE|SUSPENDED}`(WM/SA, 본인 불가, 정지 시 refresh token 전부 삭제 — 로그인은 기존 `ACCOUNT_LOCKED` 423). 웹 `/admin/members`에 상태 배지·정지/해제 버튼(확인 대화상자).
- 운영 조회 `api/admin/ops/*`(WM/SA, 읽기 전용): `stats`(회원·사진·문의·예약·모임·신고 숫자), `inquiries`, `bookings?status=`, `gatherings?status=` — `{content,page,size,total}`, 고객 이메일·전화는 가려서. 웹 `/admin/ops`(숫자 카드 + 문의·예약·모임 탭). 스키마 변경 없음.

## 2차로 옮긴 것 (2026-12-16 — 사용자 결정: Spring 어드민(happiness-admin)을 하위 도메인에 띄우지 않고 앱 /admin에 기능을 더한다)
Rust `apps/api-rs/src/routes/admin_manage.rs`(WM/SA, 모든 요청 접속 기록), 웹 `apps/web/src/pages/admin/*`:
- 회원 상세 `GET /api/admin/members/{id}/detail` → `/admin/members/:id`(연락처 가림, 숫자 10개, 최근 사진·작업·받은 문의, 마지막 로그인).
- 댓글 관리 `GET /api/admin/comments?q&page&size`·`DELETE /api/admin/comments/{id}`(답글 함께, 걸린 대기 신고는 처리 완료) → `/admin/comments`.
- 태그 관리 실제 데이터 — `photo_tags`는 사람 태그라 회원별로 묶음: `GET /api/admin/tags?q`·`DELETE /api/admin/tags/{memberId}` → `/admin/tags`(예전 목 데이터 대체, 탈퇴한 회원 태그 표시).
- 시스템·통계 `GET /api/admin/system`(커밋·가동 시간·DB·Redis·메일·AI·표 행 수·24시간 로그인·14일 일별) → `/admin/system`.
- 접속 기록 `GET /api/admin/audit?type&memberId&target` — 기존 `security_audit_log`를 읽기만(IP 끝자리 가림) → `/admin/audit`, 회원 상세에서 "이 회원 정보를 본 관리자"로 바로.
- 공지·배너·팝업 — **새 표 `notices`**(사용자 승인 12-16, `prisma/migrations/20261216000000_notices`): `GET/POST /api/admin/notices`·`PUT/DELETE /api/admin/notices/{id}`, 공개 `GET /api/notices/active`(한국 시간 기간 안·켜진 것). 웹 `/admin/notices`(시트 폼) + 일반 화면 맨 위 `SiteNotices`(공지·배너 줄은 닫으면 이 기기에서 안 보임, 팝업은 한 번).

## apps/admin에만 남은 것 (요청 시)
포트폴리오 심사, 시리즈·포트폴리오 정렬, 뉴스레터, 콘텐츠 정책, 거래·인증 목록.

## 나중에 정리할 것 (사용자 확인 후)
`apps/admin`, `apps/api/src/admin/**`·`admin-main.ts`, `render.yaml`의 `happiness-admin-api`, 어드민 Prisma 스키마, happiness-admin 저장소 보관.
