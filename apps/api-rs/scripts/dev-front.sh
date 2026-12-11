#!/usr/bin/env bash
# 로컬 — apps/api/scripts/dev-env.sh up 다음에 실행. TS(8090)를 앞단 뒤 모드로 다시 띄우고 Rust 앞단을 8095에 띄운다.
# 계약 테스트: cd apps/api && API_BASE_URL=http://localhost:8095 npm run test:contract
# TS 없이: API_TS=off scripts/dev-front.sh
# 끄기: fuser -k 8095/tcp (TS를 원래대로 돌리려면 fuser -k 8090/tcp 후 dev-env.sh up)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
LOG_DIR=/tmp/happiness-dev
mkdir -p "$LOG_DIR"
export INTERNAL_TOKEN="${INTERNAL_TOKEN:-$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')}"   # TS↔Rust 실시간 신호 다리 비밀
export SUPABASE_URL="${SUPABASE_URL:-http://localhost:54321}" SUPABASE_SERVICE_ROLE_KEY="${SUPABASE_SERVICE_ROLE_KEY:-test-service-key}"
(cd "$ROOT/apps/api-rs" && cargo build --release -q)
fuser -k 8090/tcp 8095/tcp >/dev/null 2>&1 || true   # pkill -f 금지(내 셸까지 죽음)
sleep 1
# API_TS=off — TS 없이 Rust만 8095에(R9). 계약 테스트를 그대로 8095에 돌리면 TS가 없어도 되는지 본다
if [ "${API_TS:-on}" = off ]; then
  (cd "$ROOT/apps/api" && PORT=8095 UPSTREAM_URL=none REDIS_URL="${REDIS_URL:-redis://localhost:6379}" \
    setsid nohup "$ROOT/apps/api-rs/target/release/happiness-api-rs" > "$LOG_DIR/rs.log" 2>&1 < /dev/null &)
  for _ in $(seq 1 20); do curl -sf localhost:8095/actuator/health >/dev/null && break; sleep 1; done
  curl -sf localhost:8095/actuator/health >/dev/null && echo "ready — Rust만 8095 (TS 없음, 로그 $LOG_DIR/rs.log)" || { echo "시작 실패 — $LOG_DIR/rs.log"; exit 1; }
  exit 0
fi
# 배치·실시간 신호는 한쪽만(start.sh와 같은 판단) — Rust가 돌면 TS 배치를 끄고, Rust가 SSE를 들면 TS 신호를 Rust로 넘긴다
owner() { (cd "$ROOT/apps/api" && "$ROOT/apps/api-rs/target/release/happiness-api-rs" owner "$1" 2>/dev/null); }
RS_DISABLE="${RUST_DISABLE:-}"
if [ "$(owner batch)" = rust ]; then
  TS_BATCH=false
else
  TS_BATCH="${BATCH_ENABLED:-true}"; RS_DISABLE="${RS_DISABLE:+$RS_DISABLE,}batch"
fi
if [ "$(owner events)" = rust ]; then
  TS_EVENTS_FORWARD=http://127.0.0.1:8095/internal/events
else
  TS_EVENTS_FORWARD=""; RS_DISABLE="${RS_DISABLE:+$RS_DISABLE,}events"
fi
(cd "$ROOT/apps/api" && PORT=8090 API_FRONT=1 BATCH_ENABLED="$TS_BATCH" EVENTS_FORWARD_URL="$TS_EVENTS_FORWARD" setsid nohup node dist/main.js > "$LOG_DIR/nest.log" 2>&1 < /dev/null &)
# Rust도 apps/api/.env(DATABASE_URL·REDIS_URL·JWT_SECRET)를 읽도록 그 폴더에서 띄운다 — TS와 같은 DB·Redis·비밀키
(cd "$ROOT/apps/api" && PORT=8095 UPSTREAM_URL=http://127.0.0.1:8090 RUST_DISABLE="$RS_DISABLE" REDIS_URL="${REDIS_URL:-redis://localhost:6379}" \
  setsid nohup "$ROOT/apps/api-rs/target/release/happiness-api-rs" > "$LOG_DIR/rs.log" 2>&1 < /dev/null &)
for _ in $(seq 1 40); do curl -sf localhost:8095/actuator/health >/dev/null && break; sleep 1; done
curl -sf localhost:8095/actuator/health >/dev/null && echo "ready — Rust 8095 → TS 8090 (로그 $LOG_DIR/rs.log, nest.log)" || { echo "시작 실패 — 로그 확인"; exit 1; }
