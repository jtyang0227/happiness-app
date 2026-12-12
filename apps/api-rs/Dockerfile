# syntax=docker/dockerfile:1
# API 한 컨테이너 — Rust 앞단($PORT) + 아직 함께 도는 TS(127.0.0.1:8090). 시작은 scripts/start.sh.
#   API_TS=off  → TS 없이 Rust만(R9, UPSTREAM_URL=none). 한 영역이라도 못 켜면 Rust가 시작하지 않는다.
# 빌드 맥락은 저장소 루트(TS가 packages/api-contract 타입을 쓴다):
#   docker build -f apps/api-rs/Dockerfile -t happiness-api .
# 루트 .dockerignore가 필요한 폴더만 남긴다. 배포 설정(Render)을 이 파일로 바꾸는 건 사용자 확인 후 — PLANNING_rust-migration.md

# ── 1) Rust ───────────────────────────────────────────────────────────
FROM rust:1.97-slim-bookworm AS rust
WORKDIR /src/apps/api-rs
COPY apps/api-rs/Cargo.toml apps/api-rs/Cargo.lock ./
# 의존성만 먼저 빌드해 둔다 — 소스만 바뀐 배포는 이 층을 다시 쓴다
RUN mkdir src && echo 'fn main() {}' > src/main.rs && cargo build --release --locked && rm -rf src
COPY apps/api-rs/src ./src
RUN touch src/main.rs && cargo build --release --locked

# ── 2) TS (TS와 함께 도는 동안만 필요 — 컷오버 뒤 이 단계와 아래 node 부분을 지운다) ──
FROM node:22-bookworm-slim AS ts
WORKDIR /src/apps/api
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --include=dev
COPY packages/api-contract /src/packages/api-contract
COPY apps/api ./
# prisma generate는 DATABASE_URL 값을 쓰지 않지만 설정 파일이 비어 있으면 멈춘다 — 빌드용 가짜 주소
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build && npm prune --omit=dev

# ── 3) 실행 ───────────────────────────────────────────────────────────
FROM node:22-bookworm-slim
# 바깥 HTTPS(Supabase·Gemini·OAuth·메일)는 Rust가 시스템 인증서로 확인한다 — node slim에는 없어 Rust 빌드 이미지의 묶음을 가져온다(apt 없이)
COPY --from=rust /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
# glibc 메모리 구역을 2개로 — 사진을 동시에 여러 장 받을 때 최대 메모리가 약 3분의 1 줄어든다(512MB 무료 서버, README 부하 시험)
ENV NODE_ENV=production TZ=UTC MALLOC_ARENA_MAX=2
WORKDIR /app
COPY --from=ts /src/apps/api/package.json apps/api/package.json
COPY --from=ts /src/apps/api/node_modules apps/api/node_modules
COPY --from=ts /src/apps/api/dist apps/api/dist
COPY --from=rust /src/apps/api-rs/target/release/happiness-api-rs apps/api-rs/target/release/happiness-api-rs
COPY apps/api-rs/scripts/start.sh apps/api-rs/scripts/start.sh
USER node
EXPOSE 10000
CMD ["bash", "apps/api-rs/scripts/start.sh"]
