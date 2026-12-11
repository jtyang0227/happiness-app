//! happiness-api-rs — Rust 앞단 서버 (PLANNING_rust-migration.md).
//! 지금은 모든 경로를 같은 컨테이너의 TS 서버(apps/api)로 넘기고, 전역 보안 처리(CORS·보안 헤더·IP 차단·스캐너 차단·속도 제한)만 여기서 한다.
//! 영역을 하나씩 Rust 핸들러로 옮기면 그 경로만 router()에 붙인다 — 나머지는 계속 fallback(프록시).

mod client_ip;
mod config;
mod front;
mod proxy;
mod response;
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
}

pub fn router(st: AppState) -> Router {
    Router::new()
        .fallback(proxy::forward)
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

    let cfg = config::Config::from_env();
    let st = AppState {
        http: proxy::client(),
        store: store::Store::new(cfg.redis_url.as_deref()),
        rate: Arc::new(front::RateLimiter::new(cfg.rate_capacity, cfg.rate_refill_tokens, cfg.rate_refill_ms)),
        ip_block: Arc::new(front::IpBlockCache::new()),
        cfg: Arc::new(cfg),
    };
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
