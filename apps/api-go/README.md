# happiness-api-go

운영 API(`apps/api`, NestJS)를 **같은 경로·같은 응답·같은 DB(스키마 변경 없음)**로 Go에 옮긴 서버.
웹·모바일·어드민은 API 주소만 바꾸면 된다. 계약 기준은 `apps/api/test/contract`(TS·Go 양쪽 통과).

- Go 1.26, 의존성 4개(pgx, go-redis, golang-jwt, uuid) — 웹 프레임워크·ORM 없이 표준 `net/http`(1.22 패턴 라우팅)
- 진입점 `cmd/server`, 코드 `internal/api/*.go`(기능별 파일, TS 컨트롤러와 1:1), 표 모델은 `tools/genmodels.py`로 생성한 `models_gen.go`
- 응답 형식·오류 코드·`LocalDateTime` 문자열·JWT(같은 `JWT_SECRET`이면 TS와 토큰 호환)·BCrypt·Redis 키·escapeHtml4 쿼리는 TS와 같다

## 실행

```bash
# 로컬: 먼저 apps/api/scripts/dev-env.sh up (PG·Redis·가짜 Supabase·TS 8090)
LEGACY=0 bash scripts/dev-run.sh > /tmp/happiness-dev/gorun.log 2>&1   # Go 8095, TS로 넘기지 않음
# LEGACY=1(기본)이면 Go에 없는 경로를 LEGACY_API_URL(TS)로 프록시 — 지금은 전부 옮겨져 쓸 일 없음

go build -o api-go ./cmd/server && ./api-go            # PORT 기본 8095
./api-go batch <deliveries|bookings|meets|gatherings|gathering-reminders|monthly-digest|outing-polls|all>  # 배치 즉시 1회
```

환경 변수는 TS와 같은 이름(`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `SUPABASE_*`, `MAIL_*`, `GEMINI_*`, `HOLIDAY_API_KEY`, `KAKAO_/GOOGLE_/NAVER_*`, `APPLE_FRONTEND_REDIRECT_URI`, `CANARY`, `PUBLIC_API_URL`, `CORS_ALLOWED_ORIGINS`, `APP_TRUSTED_PROXY_HOPS`, `SECURITY_RATE_LIMIT_*`, `NOTION_*`…).
배치는 `BATCH_ENABLED`가 없거나 `true`면 켜진다 — **같은 DB에 TS와 Go를 함께 띄우면 한쪽만 켠다**(로컬 `dev-run.sh`는 기본 끔).
512MB 메모리 환경(Render Free)에서는 `GOMEMLIMIT=350MiB`를 준다(아래 측정 참고).

## 검증

```bash
go build ./... && go vet ./...
cd ../api && DATABASE_URL=postgresql://happy:happy@localhost:5432/happiness REDIS_URL=redis://localhost:6379 \
  BATCH_BIN=/tmp/happiness-dev/api-go API_BASE_URL=http://localhost:8095 npx vitest run --config vitest.contract.config.ts
```

2026-12-07: 프록시 없이(LEGACY=0) 계약 **126 통과 / 1 skip(Spring 전용)** — TS와 같은 결과. 리마인더·예매 알림 배치는 `BATCH_BIN`으로 Go 배치를 실행해 확인.
계약 테스트가 없는 `/api/flags`·`/api/admin/ops/*`는 TS와 응답을 diff해 0.

## TS 대비 성능 (2026-12-07, 로컬 측정)

같은 4코어 컨테이너·같은 PostgreSQL(사진 4,213장·모임 185·회원 1,226), 동시 20, 8초씩 TS → Go 순서로 따로. 부하 도구·DB도 같은 기계라 절대값보다 **비율**을 본다.

| 경로 | TS 초당 | Go 초당 | TS p50/p95 ms | Go p50/p95 ms |
|---|---|---|---|---|
| `/actuator/health` | 4,462 | 13,983 | 4.0 / 7.3 | 1.2 / 3.1 |
| `/api/photos?page=0&size=30` | 856 | 1,418 | 22.6 / 32.1 | 13.3 / 24.9 |
| `/api/gatherings?status=RECRUITING` | 787 | 2,182 | 25.6 / 33.3 | 8.7 / 15.7 |
| `/api/portfolio/{프로필}`(사진 572장) | 146 | 218 | 133 / 176 | 89 / 157 |
| `/api/photos`(전체 4,213장, 3.2MB) | 22 | 33 | 972 / 1,543 | 602 / 922 |
| `/api/admin/ops/stats`(count 12개) | 690 | 2,235 | 28.2 / 37.5 | 8.7 / 11.6 |

메모리(RSS): 시작 직후 **TS 173MB / Go 17MB**, 부하 후 쉬는 상태 TS 211MB / Go 77MB, 디스크 TS `node_modules` 506MB / Go 바이너리 24MB.
전체 사진 목록처럼 큰 응답을 20개 동시에 만들면 둘 다 순간 RSS가 커진다(TS 804MB, Go 777MB) — Go는 `GOMEMLIMIT=350MiB`로 같은 부하에서 최고 371MB(처리량 23/초로 TS와 비슷).

## Render 시험 배포 (2026-12-08)
`render.yaml`의 `happiness-api-go` — TS와 나란히 띄워 Smoke만 확인한다(웹 주소는 TS 그대로, `BATCH_ENABLED=false`).
Blueprint 동기화는 다른 서비스 설정도 건드릴 수 있으니 New › Web Service로 같은 값을 넣어 만든다.
확인: `node apps/api/scripts/smoke.mjs --api https://<go 서비스>.onrender.com` 또는 Actions › Smoke(api_url).
