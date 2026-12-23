# 구조

> 2026-12-23. 운영 에이전트를 붙이는 관점에서 지금 구조와 목표를 적는다. 앱 자체의 자세한 설명은 `CLAUDE.md`와 `PROJECT_MEMORY.md`에 있다.

## 지금 돌고 있는 것

| 부분 | 기술 | 운영 위치 |
|---|---|---|
| 웹 `apps/web` | Next.js 16 서버 모드 | Vercel. master에 push하면 바로 배포 |
| API `apps/api-rs` | Rust(axum), 배치와 실시간 신호 포함 | Render 무료 컨테이너 하나. 손으로 배포 |
| DB | PostgreSQL | Supabase |
| 캐시·로그인 토큰 | Redis | Upstash |
| 자동 검사 | GitHub Actions | `deploy.yml`, `keepalive.yml`, `smoke.yml`, `web-guard.yml` |

쿠버네티스, Helm, Argo CD, Prometheus, Grafana, Loki는 없다.

## 더해진 것

`apps/ops-agent`는 운영과 따로 떨어진 명령줄 프로그램이다. 서버로 떠 있지 않고, 사람이 실행할 때만 돈다.

```mermaid
flowchart LR
  P[사람] -->|로그 파일·상태 주소| O[오케스트레이터]
  O --> L[로그 분석]
  O --> H[상태 확인]
  H -->|GET, 허용한 주소만| API[운영 API 상태 주소]
  S[저장소 소스] -->|읽기| L
  L --> R[보고서·감사 기록]
  H --> R
  R --> P
```

운영으로 향하는 화살표는 상태 주소를 읽는 것 하나뿐이다.

## 운영 관점에서 알아 둘 약점

- **API는 두 개 이상 띄울 수 없다.** 배치와 실시간 신호가 API 프로세스 안에 있어, 늘리면 배치가 겹치고 신호가 일부 회원에게 안 간다.
- **운영의 상태 주소가 DB와 Redis를 보지 않는다.** `UP`이어도 DB가 끊겼을 수 있다. 둘을 보는 `/actuator/health/readiness`는 코드에 있고 운영에는 아직 없다.
- **지표가 없다.** 응답 시간을 볼 수 없다. 요청 번호와 경로가 붙은 로그는 코드에 있고 운영에는 아직 없다.
- **API가 자주 잠든다.** Render 무료 서버라서 그렇고, 에이전트는 이것을 장애와 구분한다.

고치는 순서는 [implementation-roadmap.md](implementation-roadmap.md)에 있다.
