//! happiness-api-rs — 운영 API 서버 (PLANNING_rust-migration.md). 2026-12-15부터 운영은 이 서버 하나(예전 TS API는 같은 날 지웠다).
//! 모든 요청의 전역 보안 처리(CORS·보안 헤더·IP 차단·스캐너 차단·속도 제한)를 앞단(front.rs)에서 하고, 경로는 routes/가 처리한다.
//! 어느 경로에도 안 걸린 요청은 예전 TS처럼 404 C004(fallback.rs). DATABASE_URL이 없거나 메일이 SMTP 서버면 시작하지 않는다.

mod audit;
mod auth;
mod body;
mod client_ip;
mod color;
mod config;
mod db;
mod error;
mod events;
mod escape;
mod fallback;
mod front;
mod ics;
mod imaging;
mod java;
mod js;
mod ai;
mod jwt;
mod layout;
mod limits;
mod mail;
mod notion;
mod member;
mod multipart;
mod oauth;
mod observe;
mod photo;
mod response;
mod routes;
mod safe_url;
mod storage;
mod store;
mod time;

use axum::Router;
use axum::middleware;
use std::net::SocketAddr;
use std::sync::Arc;

#[derive(Clone)]
pub struct AppState {
    pub cfg: Arc<config::Config>,
    pub store: store::Store,
    pub rate: Arc<front::RateLimiter>,
    pub ip_block: Arc<front::IpBlockCache>,
    pub db: Option<sqlx::PgPool>,
    pub jwt: Arc<jwt::Jwt>,
    pub limits: Arc<limits::SharedLimit>,
    /// 바깥(공급자·메일) HTTPS 호출
    pub oauth: Arc<oauth::OAuth>,
    pub mail: mail::Mail,
    /// 운영 노션 동기화 (NOTION_TOKEN 없으면 꺼짐)
    pub notion: notion::Notion,
    /// Supabase Storage 업로드 (사진)
    pub storage: Arc<storage::Storage>,
    /// 그 밖의 바깥 HTTPS 호출(예매처 시각 HEAD 등) — 리디렉트 안 따라감
    pub outbound: reqwest::Client,
    /// 이미지 처리 동시 실행 수 (IMAGE_CONCURRENCY, 기본 1) — 무료 서버(512MB) 메모리 안에서
    pub images: Arc<tokio::sync::Semaphore>,
    dummy: Arc<tokio::sync::OnceCell<String>>,
    /// 실시간 신호 버스(SSE 연결, events.rs)
    pub bus: Arc<events::Bus>,
    /// 끝 `/`를 뗀 경로를 다시 맞춰 볼 라우터(앞단 없이 경로만, fallback.rs `not_found`) — `router()`가 한 번 채운다
    pub routes: Arc<std::sync::OnceLock<Router>>,
}

impl AppState {
    pub fn new(cfg: config::Config) -> Self {
        let store = store::Store::new(cfg.redis_url.as_deref());
        // 연결 상한(주소에 connection_limit가 없을 때): 예전 TS(pg.Pool 기본 10)와 같게
        let db = cfg.database_url.as_deref().and_then(|u| db::pool(u, 10).map_err(|e| tracing::error!("{e}")).ok());
        let outbound = reqwest::Client::builder()
            .connect_timeout(std::time::Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .expect("HTTPS 클라이언트");
        let limits = Arc::new(limits::SharedLimit::new(store.clone()));
        let image_slots = std::env::var("IMAGE_CONCURRENCY").ok().and_then(|v| v.trim().parse::<usize>().ok()).unwrap_or(1).clamp(1, 4);
        AppState {
            storage: Arc::new(storage::Storage::from_env(outbound.clone())),
            images: Arc::new(tokio::sync::Semaphore::new(image_slots)),
            oauth: Arc::new(oauth::OAuth::new(outbound.clone())),
            notion: notion::Notion::new(outbound.clone()),
            mail: mail::Mail::new(outbound.clone(), limits.clone()),
            outbound,
            rate: Arc::new(front::RateLimiter::new(cfg.rate_capacity, cfg.rate_refill_tokens, cfg.rate_refill_ms)),
            ip_block: Arc::new(front::IpBlockCache::new()),
            jwt: Arc::new(jwt::Jwt::new(&cfg.jwt_secret, &cfg.jwt_issuer, cfg.jwt_access_ttl_ms, cfg.jwt_refresh_ttl_ms, cfg.production)),
            limits,
            store,
            db,
            dummy: Arc::new(tokio::sync::OnceCell::new()),
            bus: Arc::new(events::Bus::new()),
            routes: Arc::new(std::sync::OnceLock::new()),
            cfg: Arc::new(cfg),
        }
    }

    /// 없는 계정 로그인에도 같은 비용으로 비교할 해시 (처음 한 번만 만든다)
    pub async fn dummy_hash(&self) -> error::AppResult<String> {
        self.dummy.get_or_try_init(|| member::bcrypt_hash(uuid::Uuid::new_v4().to_string())).await.cloned()
    }
}

pub fn router(st: AppState) -> Router {
    let r = Router::new()
        .merge(routes::auth::router())
        .merge(routes::admin_manage::router())
        .merge(routes::oauth::router())
        .merge(routes::account::router())
        .merge(routes::recovery::router())
        .merge(routes::photo_upload::router())
        .merge(routes::photo_read::router())
        .merge(routes::photo_write::router())
        .merge(routes::photo_sale::router())
        .merge(routes::autotag::router())
        .merge(routes::series::router())
        .merge(routes::portfolio::router())
        .merge(routes::showcase::router())
        .merge(routes::social::router())
        .merge(routes::report::router())
        .merge(routes::moodboard::router())
        .merge(routes::pixel_gallery::router())
        .merge(routes::inquiry::router())
        .merge(routes::delivery::router())
        .merge(routes::booking::router())
        .merge(routes::meet::router())
        .merge(routes::analytics::router())
        .merge(routes::gathering::router())
        .merge(routes::gathering_ticket::router())
        .merge(routes::gathering_post::router())
        .merge(routes::gathering_photo_credits::router())
        .merge(routes::gathering_snapday::router())
        .merge(routes::gathering_snapday::color_router())
        .merge(routes::gathering_ai::router())
        .merge(routes::ticket_notice::router())
        .merge(routes::gathering_helper::router())
        .merge(routes::gathering_date_poll::router())
        .merge(routes::gathering_agent::router())
        .merge(routes::happy_chat::router())
        .merge(routes::happy_guide::router())
        .merge(routes::reply_draft::router())
        .merge(routes::outing::router())
        .merge(routes::calendar::router())
        .merge(routes::assistant::router())
        .merge(routes::admin_ops::router())
        .merge(routes::stream::router())
        .merge(routes::basic::router())
        .route("/actuator/health", axum::routing::get(routes::basic::health))
        .route("/actuator/health/readiness", axum::routing::get(observe::readiness))
        // 본문 검사(TS body-parser처럼)는 라우트가 있는 경로에 — 없는 경로는 fallback::not_found가 따로 검사한다
        .route_layer(middleware::from_fn(body::precheck));
    let only = r.clone().fallback(fallback::unmatched).method_not_allowed_fallback(fallback::unmatched).with_state(st.clone());
    let _ = st.routes.set(only);
    let inner = r
        .fallback(fallback::not_found)
        // 같은 경로의 다른 메서드(예: GET /api/auth/login)도 TS처럼 404 C004
        .method_not_allowed_fallback(fallback::wrong_method)
        .layer(middleware::from_fn_with_state(st.clone(), front::front))
        .layer(middleware::from_fn(observe::request_span))
        .with_state(st);
    // axum은 다른 메서드 응답에 `Allow`(메서드 목록)를 라우트 레이어 바깥에서 붙인다 — 그래서 한 겹 더 바깥에서 지운다
    Router::new().fallback_service(inner).layer(middleware::map_response(fallback::strip_allow))
}

/// 시작 전 확인 — 경로 전부가 DB를 쓰고, 문의 알림·계정 찾기 메일은 Resend(HTTPS)로만 보낸다(SMTP 전송은 예전 TS에만 있었다).
/// 못 갖췄으면 뜨지 않는다(Render는 새 배포가 health를 통과하지 못하면 예전 배포를 그대로 둔다)
fn require_ready(st: &AppState) {
    let mut why: Vec<&str> = Vec::new();
    if st.db.is_none() {
        why.push("DATABASE_URL이 없거나 읽을 수 없습니다");
    }
    if mail::Mail::smtp_only() {
        why.push("MAIL_HOST가 Resend가 아닌 SMTP 서버입니다 — MAIL_HOST=smtp.resend.com(또는 비우기)으로");
    }
    if !why.is_empty() {
        tracing::error!("시작할 수 없습니다: {}", why.join(" / "));
        std::process::exit(1);
    }
}

#[tokio::main]
async fn main() {
    // Upstash(rediss://)·외부 HTTPS용 TLS 암호 구현 — C 빌드 도구가 필요 없는 ring (AppState의 HTTPS 클라이언트보다 먼저)
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let args: Vec<String> = std::env::args().skip(1).collect();
    observe::init_logs();

    let _ = dotenvy::dotenv();
    let st = AppState::new(config::Config::from_env());
    // `batch <작업|all>` — 배치를 지금 한 번 돌리고 끝낸다(예전 TS scripts/run-batch.mjs와 같은 이름, BATCH_ENABLED와 상관없이). 계약 테스트도 이걸 부른다
    if args.first().map(String::as_str) == Some("batch") {
        let jobs = routes::batch::JOBS;
        let names: Vec<&str> = match args.get(1).map(String::as_str) {
            Some("all") => jobs.to_vec(),
            Some(n) if jobs.contains(&n) => vec![n],
            _ => {
                eprintln!("사용: happiness-api-rs batch <{}|all>", jobs.join("|"));
                std::process::exit(1);
            }
        };
        if st.db.is_none() {
            eprintln!("DATABASE_URL이 필요합니다");
            std::process::exit(1);
        }
        for n in names {
            routes::batch::run(&st, n).await;
        }
        return;
    }
    require_ready(&st);
    if routes::batch::enabled() {
        routes::batch::spawn(&st);
    } else {
        tracing::warn!("배치가 꺼져 있습니다(BATCH_ENABLED) — 예약 만료·모임 상태 전환·알림 배치가 돌지 않습니다");
    }
    let addr = SocketAddr::from(([0, 0, 0, 0], st.cfg.port));
    let listener = tokio::net::TcpListener::bind(addr).await.expect("포트를 열 수 없습니다");
    tracing::info!("happiness-api-rs listening on {}", st.cfg.port);
    // Node http 서버 기본(noDelay: true)처럼 Nagle을 끈다 — 실시간 신호·ping 같은 작은 쓰기가 늦게 나가지 않게
    use axum::serve::ListenerExt;
    let listener = listener.tap_io(|tcp| {
        let _ = tcp.set_nodelay(true);
    });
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
