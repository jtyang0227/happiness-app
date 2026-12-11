//! 환경 변수 — TS(apps/api)와 같은 이름을 쓴다. 두 서버가 같은 값을 읽어야 클라이언트 IP·속도 제한이 같게 동작한다.

use std::env;

#[derive(Clone, Debug)]
pub struct Config {
    /// 바깥에서 들어오는 포트 (Render가 주는 PORT)
    pub port: u16,
    /// 아직 Rust로 옮기지 않은 경로를 넘길 TS 서버 (같은 컨테이너 안, 127.0.0.1)
    pub upstream: String,
    /// `UPSTREAM_URL=none` — TS 없이 Rust만 도는 모드(R9). 어느 경로에도 안 걸린 요청은 TS처럼 404 C004를 직접 낸다
    pub ts_off: bool,
    pub cors_origins: Vec<String>,
    pub rate_capacity: f64,
    pub rate_refill_tokens: f64,
    pub rate_refill_ms: f64,
    pub client_ip_header: Option<String>,
    pub trusted_proxy_hops: usize,
    pub redis_url: Option<String>,
    /// Prisma와 같은 DATABASE_URL (쿼리 파라미터는 db.rs가 sqlx에 맞게 바꾼다)
    pub database_url: Option<String>,
    /// TS JwtService와 같은 값 — 빈 문자열이면 개발 기본값
    pub jwt_secret: String,
    pub jwt_issuer: String,
    pub jwt_access_ttl_ms: i64,
    pub jwt_refresh_ttl_ms: i64,
    /// NODE_ENV=production (TS와 같은 운영 판단 — 약한 JWT 비밀은 쓰지 않는다)
    pub production: bool,
    /// TS 내부 경로(`/internal/events`)에 실을 비밀 — 32자 미만이면 쓰지 않는다(events.rs)
    pub internal_token: Option<String>,
}

fn num(name: &str, default: f64) -> f64 {
    env::var(name).ok().and_then(|v| v.trim().parse::<f64>().ok()).unwrap_or(default)
}

fn non_empty(name: &str) -> Option<String> {
    env::var(name).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

impl Config {
    pub fn from_env() -> Self {
        let cors = env::var("CORS_ALLOWED_ORIGINS")
            .unwrap_or_else(|_| "http://localhost:3000,http://localhost:19006,http://localhost:8081".into());
        // TS client-ip.ts: 1~10으로 자르고, 숫자가 아니면 0
        let hops = env::var("APP_TRUSTED_PROXY_HOPS")
            .ok()
            .and_then(|v| v.trim().parse::<i64>().ok())
            .map(|n| n.clamp(0, 10) as usize)
            .unwrap_or(0);
        let upstream = non_empty("UPSTREAM_URL").unwrap_or_else(|| "http://127.0.0.1:8090".into()).trim_end_matches('/').to_string();
        Config {
            ts_off: upstream.eq_ignore_ascii_case("none"),
            port: non_empty("PORT").and_then(|p| p.parse().ok()).unwrap_or(8095),
            upstream,
            cors_origins: cors.split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect(),
            rate_capacity: num("SECURITY_RATE_LIMIT_CAPACITY", 100.0),
            rate_refill_tokens: num("SECURITY_RATE_LIMIT_REFILL_TOKENS", 100.0),
            rate_refill_ms: num("SECURITY_RATE_LIMIT_REFILL_SECONDS", 60.0) * 1000.0,
            client_ip_header: non_empty("APP_CLIENT_IP_HEADER"),
            trusted_proxy_hops: hops,
            redis_url: non_empty("REDIS_URL"),
            database_url: non_empty("DATABASE_URL"),
            jwt_secret: env::var("JWT_SECRET").unwrap_or_default(),
            jwt_issuer: env::var("JWT_ISSUER").unwrap_or_else(|_| "happiness-app".into()),
            jwt_access_ttl_ms: num("JWT_ACCESS_TOKEN_EXPIRY_MS", 1_800_000.0) as i64,
            jwt_refresh_ttl_ms: num("JWT_REFRESH_TOKEN_EXPIRY_MS", 604_800_000.0) as i64,
            production: env::var("NODE_ENV").map(|v| v == "production").unwrap_or(false),
            internal_token: non_empty("INTERNAL_TOKEN").filter(|t| t.len() >= 32),
        }
    }
}
