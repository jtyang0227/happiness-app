#!/usr/bin/env bash
# 로컬 검증용 — Go 서버를 빌드해 8095에 다시 띄운다. apps/api/scripts/dev-env.sh up(PG·Redis·가짜 Supabase·Nest 8090)이 먼저 떠 있어야 한다.
# LEGACY=0 이면 TS로 넘기지 않는다(전부 옮겼는지 확인할 때).
set -euo pipefail
cd "$(dirname "$0")/.."
LOG_DIR="${LOG_DIR:-/tmp/happiness-dev}"
mkdir -p "$LOG_DIR"
go build -o "$LOG_DIR/api-go" ./cmd/server
fuser -k 8095/tcp >/dev/null 2>&1 || true
sleep 0.3
export DATABASE_URL="${DATABASE_URL:-postgresql://happy:happy@localhost:5432/happiness}"
export REDIS_URL="${REDIS_URL:-redis://localhost:6379}"
export SUPABASE_URL="${SUPABASE_URL:-http://localhost:54321}" SUPABASE_SERVICE_ROLE_KEY="${SUPABASE_SERVICE_ROLE_KEY:-test-service-key}"
export PORT=8095
# 로컬에선 TS(8090)가 배치를 돌리므로 기본 끔(알림이 두 번 생기지 않게)
export BATCH_ENABLED="${BATCH_ENABLED:-false}"
if [ "${LEGACY:-1}" = 1 ]; then export LEGACY_API_URL=http://localhost:8090; else unset LEGACY_API_URL; fi
setsid nohup "$LOG_DIR/api-go" > "$LOG_DIR/go.log" 2>&1 < /dev/null &
for _ in $(seq 1 30); do curl -sf localhost:8095/actuator/health >/dev/null && { echo "go 8095 up"; exit 0; }; sleep 0.3; done
echo "go 시작 실패"; tail -20 "$LOG_DIR/go.log"; exit 1
