#!/usr/bin/env bash
# 로컬 검증 환경 — PostgreSQL 16 + Redis + 가짜 Supabase Storage + Nest(8090)
# 새 클라우드 컨테이너에서도 그대로 돌도록 멱등. 사용: apps/api/scripts/dev-env.sh [up|down|status]
# 스키마는 Prisma 마이그레이션(prisma/migrations, prisma/admin/migrations)으로 만든다.
# 로그: $LOG_DIR/nest.log, migrate.log (기본 /tmp/happiness-dev)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
LOG_DIR="${LOG_DIR:-/tmp/happiness-dev}"
mkdir -p "$LOG_DIR"
cmd="${1:-up}"

wait_health() { # $1=port $2=초
  for _ in $(seq 1 "$2"); do curl -sf "localhost:$1/actuator/health" >/dev/null && return 0; sleep 2; done
  echo "port $1 health 실패 — $LOG_DIR 로그 확인" >&2; return 1
}

if [ "$cmd" = down ]; then
  fuser -k 8090/tcp 54321/tcp >/dev/null 2>&1 || true   # pkill -f 금지(내 셸까지 죽음)
  echo "stopped 8090/54321"; exit 0
fi
if [ "$cmd" = status ]; then
  for p in 8090; do printf '%s ' "$p"; curl -s "localhost:$p/actuator/health" || printf 'down'; echo; done
  redis-cli ping 2>/dev/null || echo "redis down"; pg_lsclusters 2>/dev/null | tail -1; exit 0
fi

# 1) PostgreSQL — 클러스터 시작 + 역할/DB(happy/happy, happiness)
pg_lsclusters | grep -q "16 *main.*online" || pg_ctlcluster 16 main start
su postgres -c "psql -tAc \"SELECT 1 FROM pg_roles WHERE rolname='happy'\"" | grep -q 1 \
  || su postgres -c "psql -c \"CREATE ROLE happy LOGIN SUPERUSER PASSWORD 'happy'\""
su postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='happiness'\"" | grep -q 1 \
  || su postgres -c "createdb -O happy happiness"

# 2) Redis (토큰 회전·블랙리스트 테스트에 필요)
redis-cli ping >/dev/null 2>&1 || redis-server --daemonize yes --dir "$LOG_DIR" >/dev/null 2>&1 < /dev/null

# 2-1) 가짜 Supabase Storage(업로드 계약 테스트용)
export SUPABASE_URL="${SUPABASE_URL:-http://localhost:54321}" SUPABASE_SERVICE_ROLE_KEY="${SUPABASE_SERVICE_ROLE_KEY:-test-service-key}"
curl -sf localhost:54321/__log >/dev/null || (setsid nohup node "$ROOT/apps/api/scripts/fake-supabase.mjs" > "$LOG_DIR/fake-supabase.log" 2>&1 < /dev/null &)

DB_URL="postgresql://happy:happy@localhost:5432/happiness"

# 3) Nest — .env 없으면 예시에서 만들고 빌드(prisma generate 포함)
cd "$ROOT/apps/api"
[ -f .env ] || sed -e 's#^DATABASE_URL=.*#DATABASE_URL="postgresql://happy:happy@localhost:5432/happiness"#' .env.example > .env
[ -d node_modules ] || npm ci
# 표가 이미 있고(예전 Hibernate가 만든 DB) 기준선 기록이 없으면 기준선을 "적용됨"으로 표시한 뒤 나머지를 적용 — 운영과 같은 절차
  migrate() { # $1=config $2=스키마 $3=URL 변수 이름
    local has_tables has_history
    has_tables=$(psql "$DB_URL" -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='$2' AND table_name<>'_prisma_migrations'")
    has_history=$(psql "$DB_URL" -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='$2' AND table_name='_prisma_migrations'")
    if [ "$has_tables" != 0 ] && [ "$has_history" = 0 ]; then
      env "$3=$DB_URL?schema=$2" npx prisma migrate resolve --config "$1" --applied 0_baseline >> "$LOG_DIR/migrate.log" 2>&1
    fi
    env "$3=$DB_URL?schema=$2" npx prisma migrate deploy --config "$1" >> "$LOG_DIR/migrate.log" 2>&1
  }
migrate prisma.config.ts public DATABASE_URL
migrate prisma.admin.config.ts admin ADMIN_DATABASE_URL
[ -f dist/main.js ] || npm run build
if ! curl -sf localhost:8090/actuator/health >/dev/null; then
  (PORT=8090 setsid nohup node dist/main.js > "$LOG_DIR/nest.log" 2>&1 < /dev/null &)
fi
wait_health 8090 30
echo "ready — Nest 8090(마이그레이션 로그 $LOG_DIR/migrate.log). 계약 테스트: API_BASE_URL=http://localhost:8090 npm run test:contract"
