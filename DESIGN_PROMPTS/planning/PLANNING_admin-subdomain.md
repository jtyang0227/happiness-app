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

## apps/admin에만 있는 것 (필요한 것만 앱 /admin으로 옮긴다 — 앱 DB 기준으로 다시 만듦)
회원 상세, 댓글 관리, 포트폴리오 심사, 시리즈·포트폴리오 정렬, 공지·배너·팝업, 뉴스레터, 통계·시스템 상태, 개인정보 접속기록·보안 감사, 콘텐츠 정책, 거래·인증 목록.
어느 것을 옮길지는 사용자 결정 대기.

## 나중에 정리할 것 (사용자 확인 후)
`apps/admin`, `apps/api/src/admin/**`·`admin-main.ts`, `render.yaml`의 `happiness-admin-api`, 어드민 Prisma 스키마, happiness-admin 저장소 보관.
