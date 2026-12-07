# Go API (`apps/api-go`) — 2026-12-07

## 목표
운영 API(NestJS `apps/api`, Render `happiness-api-ts`)를 같은 계약으로 Go로 다시 구현한다. 웹·모바일·어드민 화면은 코드 변경 없이 API 주소만 바꿔 쓴다.

## 원칙
- **계약 = `apps/api/test/contract`**. `API_BASE_URL=http://localhost:8095 npm run test:contract`가 TS와 같은 수만큼 통과해야 영역 완료.
- 같은 DB·같은 스키마(Prisma 스키마에서 Go 구조체를 생성, 마이그레이션 없음). 같은 `JWT_SECRET`·BCrypt·Redis 키라 두 서버 사이에 토큰이 그대로 통한다.
- 응답 모양(ApiResponse·`{status,data}`·래퍼 없는 배열·Spring Page), 오류 코드표, `LocalDateTime` 문자열, XSS 쿼리 이스케이프까지 TS와 같게.
- 옮기지 않은 경로는 `LEGACY_API_URL`(TS)로 프록시 → 중간 단계도 배포 가능. 다 옮기면 프록시를 끈 인스턴스로 계약 테스트 전부 통과 확인.
- 의존성 최소: 표준 `net/http`(1.22 패턴 라우팅), pgx/v5, golang-jwt, x/crypto/bcrypt, go-redis, 이미지는 표준 `image` + `x/image`.

## 범위 밖
- 어드민 진입점(`admin-main`, 운영 미배포 — 어드민은 앱 `/admin`이 같은 API를 쓴다).
- 운영 전환(Render 새 서비스, 주소 변경, TS 서비스 정지)·`apps/api` 삭제 — 사용자 확인 후.

## 전환 순서(사용자 확인 후)
1. Render에 `happiness-api-go` 추가(Go 네이티브 빌드, `LEGACY_API_URL`=TS 주소) → Smoke.
2. 웹·모바일 API 주소를 Go로 → 지켜보기 → TS 정지.
