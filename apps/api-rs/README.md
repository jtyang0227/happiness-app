# happiness-api-rs — Rust 앞단 서버

계획: `DESIGN_PROMPTS/planning/PLANNING_rust-migration.md`, 진행: `WORK_QUEUE.md` "API Rust 전환".

- axum + tokio. 모든 요청이 `src/front.rs`(CORS → 보안 헤더 → Redis IP 차단 → 스캐너 차단 → 전역 속도 제한, TS `main.ts`와 같은 순서·같은 값)를 지난다.
- Rust로 옮긴 경로만 `router()`에 붙이고, 나머지는 `src/proxy.rs`가 같은 컨테이너의 TS(`UPSTREAM_URL`, 기본 `http://127.0.0.1:8090`)로 그대로 넘긴다(본문 스트림 — 업로드·SSE 그대로, 리다이렉트 안 따라감, `X-Forwarded-For`는 없을 때만 소켓 주소).
- TS는 `API_FRONT=1`이면 IP 차단·스캐너 차단·속도 제한을 건너뛰고 127.0.0.1에만 연다(앞단이 이미 함).
- 환경 변수는 TS와 같은 이름(`PORT`, `CORS_ALLOWED_ORIGINS`, `SECURITY_RATE_LIMIT_*`, `APP_CLIENT_IP_HEADER`, `APP_TRUSTED_PROXY_HOPS`, `REDIS_URL`) + `UPSTREAM_URL`.

## 실행·검증

```bash
cargo test                      # 단위
bash ../api/scripts/dev-env.sh up > /tmp/happiness-dev/up.log 2>&1
bash scripts/dev-front.sh       # TS 8090(앞단 뒤 모드) + Rust 8095
cd ../api && API_BASE_URL=http://localhost:8095 npm run test:contract   # 계약 전체가 Rust 앞단을 지나 통과해야 한다
```

운영 시작은 `scripts/start.sh`(TS·Rust를 함께 띄우고 하나가 죽으면 같이 끝냄). Render 설정 변경은 사용자 확인 후.
