#!/usr/bin/env bash
# 로컬 — apps/api/scripts/dev-env.sh up 다음에 실행. TS(8090)를 앞단 뒤 모드로 다시 띄우고 Rust 앞단을 8095에 띄운다.
# 계약 테스트: cd apps/api && API_BASE_URL=http://localhost:8095 npm run test:contract
# 끄기: fuser -k 8095/tcp (TS를 원래대로 돌리려면 fuser -k 8090/tcp 후 dev-env.sh up)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
LOG_DIR=/tmp/happiness-dev
mkdir -p "$LOG_DIR"
export INTERNAL_TOKEN="${INTERNAL_TOKEN:-$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')}"   # 실시간 신호 다리 비밀
export SUPABASE_URL="${SUPABASE_URL:-http://localhost:54321}" SUPABASE_SERVICE_ROLE_KEY="${SUPABASE_SERVICE_ROLE_KEY:-test-service-key}"
(cd "$ROOT/apps/api-rs" && cargo build --release -q)
fuser -k 8090/tcp 8095/tcp >/dev/null 2>&1 || true   # pkill -f 금지(내 셸까지 죽음)
sleep 1
# 배치는 한쪽만(start.sh와 같은 판단) — Rust가 돌면 TS 배치를 끈다
if [ "$(cd "$ROOT/apps/api" && "$ROOT/apps/api-rs/target/release/happiness-api-rs" batch-owner 2>/dev/null)" = rust ]; then
  TS_BATCH=false; RS_DISABLE="${RUST_DISABLE:-}"
else
  TS_BATCH="${BATCH_ENABLED:-true}"; RS_DISABLE="${RUST_DISABLE:+$RUST_DISABLE,}batch"
fi
(cd "$ROOT/apps/api" && PORT=8090 API_FRONT=1 BATCH_ENABLED="$TS_BATCH" setsid nohup node dist/main.js > "$LOG_DIR/nest.log" 2>&1 < /dev/null &)
# Rust도 apps/api/.env(DATABASE_URL·REDIS_URL·JWT_SECRET)를 읽도록 그 폴더에서 띄운다 — TS와 같은 DB·Redis·비밀키
(cd "$ROOT/apps/api" && PORT=8095 UPSTREAM_URL=http://127.0.0.1:8090 RUST_DISABLE="$RS_DISABLE" REDIS_URL="${REDIS_URL:-redis://localhost:6379}" \
  setsid nohup "$ROOT/apps/api-rs/target/release/happiness-api-rs" > "$LOG_DIR/rs.log" 2>&1 < /dev/null &)
for _ in $(seq 1 40); do curl -sf localhost:8095/actuator/health >/dev/null && break; sleep 1; done
curl -sf localhost:8095/actuator/health >/dev/null && echo "ready — Rust 8095 → TS 8090 (로그 $LOG_DIR/rs.log, nest.log)" || { echo "시작 실패 — 로그 확인"; exit 1; }
