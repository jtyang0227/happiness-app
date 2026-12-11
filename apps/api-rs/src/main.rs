//! happiness-api-rs — Rust 앞단 서버 (PLANNING_rust-migration.md).
//! 모든 요청의 전역 보안 처리(CORS·보안 헤더·IP 차단·스캐너 차단·속도 제한)를 여기서 하고, Rust로 옮긴 영역(routes/)은 직접 처리,
//! 나머지 경로는 같은 컨테이너의 TS 서버(apps/api)로 넘긴다(fallback 프록시).
//! 옮긴 영역은 `RUST_DISABLE=auth`처럼 끄면 다시 TS가 처리한다(재시작만으로 되돌리기). DATABASE_URL이 없으면 옮긴 영역도 TS로 넘긴다.

mod audit;
mod auth;
mod body;
mod client_ip;
mod config;
mod db;
mod error;
mod escape;
mod front;
mod jwt;
mod limits;
mod member;
mod proxy;
mod response;
mod routes;
mod store;
mod time;

use axum::Router;
use axum::middleware;
use std::net::SocketAddr;
use std::sync::Arc;
use tracing_subscriber::EnvFilter;

#[derive(Clone)]
pub struct AppState {
    pub cfg: Arc<config::Config>,
    pub http: proxy::HttpClient,
    pub store: store::Store,
    pub rate: Arc<front::RateLimiter>,
    pub ip_block: Arc<front::IpBlockCache>,
    pub db: Option<sqlx::PgPool>,
    pub jwt: Arc<jwt::Jwt>,
    pub limits: Arc<limits::SharedLimit>,
    dummy: Arc<tokio::sync::OnceCell<String>>,
    /// RUST_DISABLE에 적힌 영역 — 그 영역은 TS로 넘긴다
    pub disabled: Arc<Vec<String>>,
}

impl AppState {
    pub fn new(cfg: config::Config) -> Self {
        let store = store::Store::new(cfg.redis_url.as_deref());
        let db = cfg.database_url.as_deref().and_then(|u| db::pool(u).map_err(|e| tracing::error!("{e}")).ok());
        let disabled = std::env::var("RUST_DISABLE")
            .unwrap_or_default()
            .split(',')
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .collect();
        AppState {
            http: proxy::client(),
            rate: Arc::new(front::RateLimiter::new(cfg.rate_capacity, cfg.rate_refill_tokens, cfg.rate_refill_ms)),
            ip_block: Arc::new(front::IpBlockCache::new()),
            jwt: Arc::new(jwt::Jwt::new(&cfg.jwt_secret, &cfg.jwt_issuer, cfg.jwt_access_ttl_ms, cfg.jwt_refresh_ttl_ms, cfg.production)),
            limits: Arc::new(limits::SharedLimit::new(store.clone())),
            store,
            db,
            dummy: Arc::new(tokio::sync::OnceCell::new()),
            disabled: Arc::new(disabled),
            cfg: Arc::new(cfg),
        }
    }

    /// 없는 계정 로그인에도 같은 비용으로 비교할 해시 (처음 한 번만 만든다)
    pub async fn dummy_hash(&self) -> error::AppResult<String> {
        self.dummy.get_or_try_init(|| member::bcrypt_hash(uuid::Uuid::new_v4().to_string())).await.cloned()
    }

    fn area_on(&self, area: &str) -> bool {
        self.db.is_some() && !self.disabled.iter().any(|d| d == area || d == "all")
    }
}

pub fn router(st: AppState) -> Router {
    let mut r = Router::new();
    if st.area_on("auth") {
        r = r.merge(routes::auth::router());
    }
    tracing::info!("Rust가 처리하는 영역: {}", if st.area_on("auth") { "auth" } else { "(없음 — 전부 TS로)" });
    r.fallback(proxy::forward)
        // 같은 경로의 다른 메서드(예: GET /api/auth/login)는 TS가 지금처럼 404를 낸다
        .method_not_allowed_fallback(proxy::forward)
        .layer(middleware::from_fn_with_state(st.clone(), front::front))
        .with_state(st)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .init();
    // Upstash(rediss://)·외부 HTTPS용 TLS 암호 구현 — C 빌드 도구가 필요 없는 ring
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();

    let _ = dotenvy::dotenv();
    let st = AppState::new(config::Config::from_env());
    let addr = SocketAddr::from(([0, 0, 0, 0], st.cfg.port));
    let listener = tokio::net::TcpListener::bind(addr).await.expect("포트를 열 수 없습니다");
    tracing::info!("happiness-api-rs listening on {} → {}", st.cfg.port, st.cfg.upstream);
    axum::serve(listener, router(st).into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(shutdown())
        .await
        .expect("서버 오류");
}

async fn shutdown() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let term = async {
        if let Ok(mut s) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            s.recv().await;
        }
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! { _ = ctrl_c => {}, _ = term => {} }
}
