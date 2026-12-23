# 테스트용 DB — 비어 있는 PostgreSQL이 처음 켜질 때 Prisma 마이그레이션을 순서대로 넣는다. 운영에는 쓰지 않는다
#   docker build -f infra/db.Dockerfile -t happiness-db:dev apps/api/prisma/migrations
FROM postgres:16-alpine
COPY . /migrations
RUN printf '%s\n' 'set -e' 'for f in /migrations/*/migration.sql; do' \
  '  psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "$f"' 'done' > /docker-entrypoint-initdb.d/migrate.sh
