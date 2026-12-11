#!/usr/bin/env bash
# 운영 시작 — 한 서비스(컨테이너) 안에서 TS(127.0.0.1:TS_PORT, API_FRONT=1)와 Rust 앞단($PORT)을 함께 띄운다(API_TS=off면 Rust만).
# 둘 중 하나라도 끝나면 나머지도 끝내고 같은 코드로 나가 Render가 서비스를 다시 띄우게 한다.
# 쓰는 곳: Render startCommand (배포 설정 변경은 사용자 확인 후 — PLANNING_rust-migration.md)
set -u
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
API_DIR="${API_DIR:-$ROOT/apps/api}"
RS_BIN="${RS_BIN:-$ROOT/apps/api-rs/target/release/happiness-api-rs}"
TS_PORT="${TS_PORT:-8090}"
PUBLIC_PORT="${PORT:-10000}"
# API_TS=off — TS 없이 Rust만(R9, UPSTREAM_URL=none). 넘길 곳이 없으니 한 영역이라도 못 켜면 Rust가 시작하지 않는다(main.rs ts_off_check).
# 배치·실시간 신호도 Rust가 든다(배치는 BATCH_ENABLED 값대로). 되돌리기: API_TS를 지우면 지금처럼 둘이 함께 돈다
if [ "${API_TS:-on}" = off ]; then
  PORT="$PUBLIC_PORT" UPSTREAM_URL=none exec "$RS_BIN"
fi
# 내부 신호 경로(/internal/events)용 비밀 — 기동마다 새로 만들어 두 프로세스에만 준다(TS↔Rust 실시간 신호 다리, src/events.rs)
export INTERNAL_TOKEN="${INTERNAL_TOKEN:-$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')}"

# 배치(예약 만료·모임 상태·리마인더 등)는 한 DB에 한쪽만 — Rust가 돌면(owner batch = rust) TS 배치를 끈다.
# RUST_DISABLE=batch면 지금처럼 TS가 BATCH_ENABLED 값대로 돈다
# 판단을 못 읽으면(출력이 rust가 아니면) Rust 쪽 배치도 RUST_DISABLE로 막아 둘이 함께 도는 일이 없게
RS_DISABLE="${RUST_DISABLE:-}"
if [ "$("$RS_BIN" owner batch 2>/dev/null)" = rust ]; then
  TS_BATCH=false
else
  TS_BATCH="${BATCH_ENABLED:-true}"; RS_DISABLE="${RS_DISABLE:+$RS_DISABLE,}batch"
fi
# 실시간 신호(SSE 연결·버스)도 한쪽만 — Rust가 들면(owner events = rust) TS에서 생긴 신호를 Rust 내부 경로로 넘기게 한다.
# 판단을 못 읽으면 예전처럼 TS가 들고 Rust 신호를 TS로 넘긴다
if [ "$("$RS_BIN" owner events 2>/dev/null)" = rust ]; then
  TS_EVENTS_FORWARD="http://127.0.0.1:$PUBLIC_PORT/internal/events"
else
  TS_EVENTS_FORWARD=""; RS_DISABLE="${RS_DISABLE:+$RS_DISABLE,}events"
fi

(cd "$API_DIR" && PORT="$TS_PORT" API_FRONT=1 BATCH_ENABLED="$TS_BATCH" EVENTS_FORWARD_URL="$TS_EVENTS_FORWARD" exec node dist/main.js) &
ts=$!
PORT="$PUBLIC_PORT" UPSTREAM_URL="http://127.0.0.1:$TS_PORT" RUST_DISABLE="$RS_DISABLE" "$RS_BIN" &
rs=$!

trap 'kill -TERM "$ts" "$rs" 2>/dev/null' TERM INT
wait -n "$ts" "$rs"
code=$?
kill -TERM "$ts" "$rs" 2>/dev/null
wait
exit "$code"
