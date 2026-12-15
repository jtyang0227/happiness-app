# syntax=docker/dockerfile:1
# 운영 API 한 컨테이너 — Rust 서버($PORT, Render가 준다). 12-15부터 TS 없이 이 서버 하나(예전 TS 단계는 같은 날 지웠다).
# 빌드 맥락은 저장소 루트(Render 설정이 루트 맥락 + 이 파일 경로라 그대로 둔다):
#   docker build -f apps/api-rs/Dockerfile -t happiness-api .
# 루트 .dockerignore가 필요한 폴더만 남긴다. 배포 설정(Render)을 바꾸는 건 사용자 확인 후 — PLANNING_rust-migration.md

# ── 1) 빌드 ───────────────────────────────────────────────────────────
FROM rust:1.97-slim-bookworm AS rust
WORKDIR /src/apps/api-rs
COPY apps/api-rs/Cargo.toml apps/api-rs/Cargo.lock ./
# 의존성만 먼저 빌드해 둔다 — 소스만 바뀐 배포는 이 층을 다시 쓴다
RUN mkdir src && echo 'fn main() {}' > src/main.rs && cargo build --release --locked && rm -rf src
COPY apps/api-rs/src ./src
RUN touch src/main.rs && cargo build --release --locked

# ── 2) 실행 ───────────────────────────────────────────────────────────
FROM debian:bookworm-slim
# 바깥 HTTPS(Supabase·Gemini·OAuth·메일)는 시스템 인증서로 확인한다 — slim에는 없어 빌드 이미지의 묶음을 가져온다(apt 없이)
COPY --from=rust /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
# glibc 메모리 구역을 2개로 — 사진을 동시에 여러 장 받을 때 최대 메모리가 약 3분의 1 줄어든다(512MB 무료 서버, README 부하 시험)
# NODE_ENV=production — 약한 JWT 비밀을 거부하는 운영 판단(config.rs, 예전 TS와 같은 이름). Render 값이 있으면 그 값
ENV NODE_ENV=production TZ=UTC MALLOC_ARENA_MAX=2 PORT=10000
COPY --from=rust /src/apps/api-rs/target/release/happiness-api-rs /usr/local/bin/happiness-api-rs
RUN useradd --system --uid 10001 --no-create-home app
USER app
EXPOSE 10000
CMD ["happiness-api-rs"]
