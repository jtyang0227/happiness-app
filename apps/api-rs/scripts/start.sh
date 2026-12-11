#!/usr/bin/env bash
# 운영 시작 — 한 서비스(컨테이너) 안에서 TS(127.0.0.1:TS_PORT, API_FRONT=1)와 Rust 앞단($PORT)을 함께 띄운다.
# 둘 중 하나라도 끝나면 나머지도 끝내고 같은 코드로 나가 Render가 서비스를 다시 띄우게 한다.
# 쓰는 곳: Render startCommand (배포 설정 변경은 사용자 확인 후 — PLANNING_rust-migration.md)
set -u
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
API_DIR="${API_DIR:-$ROOT/apps/api}"
RS_BIN="${RS_BIN:-$ROOT/apps/api-rs/target/release/happiness-api-rs}"
TS_PORT="${TS_PORT:-8090}"
PUBLIC_PORT="${PORT:-10000}"
# TS 내부 신호 경로(/internal/events)용 비밀 — 기동마다 새로 만들어 두 프로세스에만 준다(실시간 배지 신호 다리, src/events.rs)
export INTERNAL_TOKEN="${INTERNAL_TOKEN:-$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')}"

(cd "$API_DIR" && PORT="$TS_PORT" API_FRONT=1 exec node dist/main.js) &
ts=$!
PORT="$PUBLIC_PORT" UPSTREAM_URL="http://127.0.0.1:$TS_PORT" "$RS_BIN" &
rs=$!

trap 'kill -TERM "$ts" "$rs" 2>/dev/null' TERM INT
wait -n "$ts" "$rs"
code=$?
kill -TERM "$ts" "$rs" 2>/dev/null
wait
exit "$code"
