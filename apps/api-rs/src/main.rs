//! happiness-api-rs — Rust 앞단 서버 (PLANNING_rust-migration.md).
//! 모든 요청의 전역 보안 처리(CORS·보안 헤더·IP 차단·스캐너 차단·속도 제한)를 여기서 하고, Rust로 옮긴 영역(routes/)은 직접 처리,
//! 나머지 경로는 같은 컨테이너의 TS 서버(apps/api)로 넘긴다(fallback 프록시).
//! 옮긴 영역은 `RUST_DISABLE=auth`처럼 끄면 다시 TS가 처리한다(재시작만으로 되돌리기). DATABASE_URL이 없으면 옮긴 영역도 TS로 넘긴다.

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
mod photo;
mod proxy;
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
    /// 바깥(공급자·메일) HTTPS 호출
    pub oauth: Arc<oauth::OAuth>,
    pub mail: mail::Mail,
    /// 운영 노션 동기화 (NOTION_TOKEN 없으면 꺼짐)
    pub notion: notion::Notion,
    /// Supabase Storage 업로드 (사진)
    pub storage: Arc<storage::Storage>,
    /// 그 밖의 바깥 HTTPS 호출(예매처 시각 HEAD 등) — 리디렉트 안 따라감
    pub outbound: reqwest::Client,
    /// 이미지 처리 동시 실행 수 (IMAGE_CONCURRENCY, 기본 1) — 무료 서버 메모리를 TS와 나눠 쓴다
    pub images: Arc<tokio::sync::Semaphore>,
    dummy: Arc<tokio::sync::OnceCell<String>>,
    /// RUST_DISABLE에 적힌 영역 — 그 영역은 TS로 넘긴다
    pub disabled: Arc<Vec<String>>,
    /// 실시간 신호 버스(SSE 연결) — 영역 `events`가 켜져 있을 때만 쓴다(events.rs)
    pub bus: Arc<events::Bus>,
    /// TS 없이 도는 모드에서 끝 `/`를 뗀 경로를 다시 맞춰 볼 라우터(앞단 없이 경로만, proxy.rs `not_found`) — `router()`가 한 번 채운다
    pub routes: Arc<std::sync::OnceLock<Router>>,
}

impl AppState {
    pub fn new(cfg: config::Config) -> Self {
        let store = store::Store::new(cfg.redis_url.as_deref());
        // 연결 상한(주소에 connection_limit가 없을 때): 혼자 돌면 TS(pg.Pool 기본 10)와 같게, TS와 함께면 5(합쳐 15 — Supabase 세션 풀러 한도 안)
        let db_max = if cfg.ts_off { 10 } else { 5 };
        let db = cfg.database_url.as_deref().and_then(|u| db::pool(u, db_max).map_err(|e| tracing::error!("{e}")).ok());
        let disabled = std::env::var("RUST_DISABLE")
            .unwrap_or_default()
            .split(',')
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .collect();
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
            http: proxy::client(),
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
            disabled: Arc::new(disabled),
            bus: Arc::new(events::Bus::new()),
            routes: Arc::new(std::sync::OnceLock::new()),
            cfg: Arc::new(cfg),
        }
    }

    /// 배치(routes/batch.rs)를 Rust가 도는지 — TS처럼 BATCH_ENABLED가 없거나 "true"이고, 영역 `batch`가 켜져 있고, 알림 신호를 보낼 곳이 있을 때.
    /// 서버 기동과 `owner batch`가 같은 판단을 쓴다(start.sh가 이걸 보고 TS 배치를 끈다 — 한 DB에 배치는 한쪽만)
    pub fn batch_on(&self) -> bool {
        routes::batch::enabled() && self.area_on("batch") && self.signals_ok()
    }

    /// SSE 연결·신호 버스를 Rust가 드는지(R8e) — `owner events`와 같은 판단(start.sh가 이걸 보고 TS 신호를 Rust로 넘기게 한다)
    pub fn events_local(&self) -> bool {
        self.area_on("events")
    }

    /// 신호를 내는 영역(문의·약속·모임 등)을 Rust가 맡아도 되는지 — 버스가 여기 있거나, TS 버스로 넘길 비밀이 있을 때
    pub fn signals_ok(&self) -> bool {
        self.events_local() || self.cfg.internal_token.is_some()
    }

    /// 없는 계정 로그인에도 같은 비용으로 비교할 해시 (처음 한 번만 만든다)
    pub async fn dummy_hash(&self) -> error::AppResult<String> {
        self.dummy.get_or_try_init(|| member::bcrypt_hash(uuid::Uuid::new_v4().to_string())).await.cloned()
    }

    /// 영역 이름은 `auth`(이메일 로그인·토큰), `auth.oauth`(소셜), `auth.recovery`(계정 찾기), `auth.account`(회원 조회·프로필 수정·통계·검색·관리자 목록·탈퇴 6경로), `photo.upload`(사진 올리기 3경로), `photo.read`(사진 조회 GET), `photo.write`(사진 등록·수정·삭제·순서·태그·좋아요·저장·공유 11경로), `photo.autotag`(사진 AI 태그 제안 — Google Vision, 키 없으면 키워드만), `series`(시리즈·작업 13경로), `portfolio`(포트폴리오 3경로), `showcase`(추천사·언론·가격표·브랜드·뉴스레터 21경로), `social`(팔로우·피드·댓글·차단 13경로), `report`(사진·댓글 신고·내 신고·관리자 신고 7경로), `moodboard`(무드보드 9경로), `inquiry`(촬영 문의 5경로 — 신호를 보낼 곳(events 영역 또는 INTERNAL_TOKEN)이 있고 메일이 SMTP가 아닐 때만), `delivery`(납품 9경로), `booking`(촬영 예약 13경로), `meet`(약속 13경로 — 신호를 보낼 곳(events 영역 또는 INTERNAL_TOKEN)이 있을 때만), `analytics`(분석 6경로), `gathering`(모임 목록·상세·만들기·참여·알림·장소 투표 18경로 — 신호를 보낼 곳(events 영역 또는 INTERNAL_TOKEN)이 있을 때만), `gathering.ticket`(공연·전시 예매 도우미·좌석 메모 4경로 — 같은 조건), `gathering.post`(모임 피드·앨범·좋아요·댓글·Instagram 공유 9경로 — 같은 조건), `gathering.snapday`(출사 시작·종료·베스트 포토·스토리·내 출사 기록 11경로 — 같은 조건), `gathering.color`(색 사냥 2경로), `gathering.ai`(출사 AI 추천 2경로·모임 소개 추천 — Gemini, 키 없으면 샘플), `gathering.helper`(해피 묻기·더 모으기·신호·공유 문구 6경로 + 맡기기·진행표 6경로(배치 `gathering-reminders`가 맡긴 일의 자동 단계를 먼저) — 신호를 보낼 곳(events 영역 또는 INTERNAL_TOKEN)이 있을 때만), `outing`(공휴일·월간 출사 투표 16경로 — 같은 조건), `calendar`(일정 관리·캘린더 파일(.ics)·구독 주소 7경로), `assistant`(AI 어시스턴트 챗봇 2경로 — Gemini, 키 없으면 503), `admin.ops`(관리자 운영 화면 숫자·문의·예약·모임 4경로), `batch`(배치 7개 — 경로가 아니라 일정, BATCH_ENABLED도 필요), `events`(실시간 신호 스트림 `/api/events/stream`과 신호 버스 — 끄면 TS가 들고 Rust 신호는 INTERNAL_TOKEN으로 TS에 넘긴다), `basic`(`/api/hello`·기능 플래그 `/api/flags`)
    /// — 앞부분을 끄면 그 아래도 꺼진다(`photo`면 photo.upload도)
    fn area_on(&self, area: &str) -> bool {
        let off = |d: &str| d == "all" || d == area || area.starts_with(&format!("{d}."));
        self.db.is_some() && !self.disabled.iter().any(|d| off(d))
    }
}

pub fn router(st: AppState) -> Router {
    let mut r = Router::new();
    let mut on: Vec<&str> = Vec::new();
    if st.area_on("auth") {
        r = r.merge(routes::auth::router());
        on.push("auth");
    }
    if st.area_on("auth.oauth") {
        r = r.merge(routes::oauth::router());
        on.push("auth.oauth");
    }
    if st.area_on("auth.account") {
        r = r.merge(routes::account::router());
        on.push("auth.account");
    }
    if st.area_on("auth.recovery") {
        if mail::Mail::smtp_only() {
            // nodemailer SMTP는 TS에만 있다 — 메일이 SMTP 서버로 설정돼 있으면 계정 찾기는 TS가 처리
            tracing::info!("MAIL_HOST가 Resend가 아닌 SMTP 서버라 계정 찾기(auth.recovery)는 TS가 처리합니다.");
        } else {
            r = r.merge(routes::recovery::router());
            on.push("auth.recovery");
        }
    }
    if st.area_on("photo.upload") {
        r = r.merge(routes::photo_upload::router());
        on.push("photo.upload");
    }
    if st.area_on("photo.read") {
        r = r.merge(routes::photo_read::router());
        on.push("photo.read");
    }
    if st.area_on("photo.write") {
        r = r.merge(routes::photo_write::router());
        on.push("photo.write");
    }
    if st.area_on("photo.autotag") {
        r = r.merge(routes::autotag::router());
        on.push("photo.autotag");
    }
    if st.area_on("series") {
        r = r.merge(routes::series::router());
        on.push("series");
    }
    if st.area_on("portfolio") {
        r = r.merge(routes::portfolio::router());
        on.push("portfolio");
    }
    if st.area_on("showcase") {
        r = r.merge(routes::showcase::router());
        on.push("showcase");
    }
    if st.area_on("social") {
        r = r.merge(routes::social::router());
        on.push("social");
    }
    if st.area_on("report") {
        r = r.merge(routes::report::router());
        on.push("report");
    }
    if st.area_on("moodboard") {
        r = r.merge(routes::moodboard::router());
        on.push("moodboard");
    }
    if st.area_on("inquiry") {
        if !st.signals_ok() {
            // SSE 버스가 TS에 있는데(RUST_DISABLE=events) 다리 비밀이 없으면 신호가 빠지므로 TS가 처리
            tracing::info!("실시간 신호를 보낼 곳이 없어(RUST_DISABLE=events인데 INTERNAL_TOKEN 없음) 촬영 문의(inquiry)는 TS가 처리합니다.");
        } else if mail::Mail::smtp_only() {
            tracing::info!("MAIL_HOST가 Resend가 아닌 SMTP 서버라 촬영 문의(inquiry)는 TS가 처리합니다.");
        } else {
            r = r.merge(routes::inquiry::router());
            on.push("inquiry");
        }
    }
    if st.area_on("delivery") {
        r = r.merge(routes::delivery::router());
        on.push("delivery");
    }
    if st.area_on("booking") {
        r = r.merge(routes::booking::router());
        on.push("booking");
    }
    if st.area_on("meet") {
        if !st.signals_ok() {
            // 상태 배지·새 메시지 신호가 TS SSE 버스로 가야 하는데(RUST_DISABLE=events) 다리 비밀이 없으면 TS가 처리
            tracing::info!("실시간 신호를 보낼 곳이 없어(RUST_DISABLE=events인데 INTERNAL_TOKEN 없음) 약속(meet)은 TS가 처리합니다.");
        } else {
            r = r.merge(routes::meet::router());
            on.push("meet");
        }
    }
    if st.area_on("analytics") {
        r = r.merge(routes::analytics::router());
        on.push("analytics");
    }
    if st.area_on("gathering") {
        if !st.signals_ok() {
            tracing::info!("실시간 신호를 보낼 곳이 없어(RUST_DISABLE=events인데 INTERNAL_TOKEN 없음) 모임(gathering)은 TS가 처리합니다.");
        } else {
            r = r.merge(routes::gathering::router());
            on.push("gathering");
        }
    }
    if st.area_on("gathering.ticket") {
        if !st.signals_ok() {
            tracing::info!("실시간 신호를 보낼 곳이 없어(RUST_DISABLE=events인데 INTERNAL_TOKEN 없음) 예매 도우미(gathering.ticket)는 TS가 처리합니다.");
        } else {
            r = r.merge(routes::gathering_ticket::router());
            on.push("gathering.ticket");
        }
    }
    if st.area_on("gathering.post") {
        if !st.signals_ok() {
            tracing::info!("실시간 신호를 보낼 곳이 없어(RUST_DISABLE=events인데 INTERNAL_TOKEN 없음) 모임 피드·앨범(gathering.post)은 TS가 처리합니다.");
        } else {
            r = r.merge(routes::gathering_post::router());
            on.push("gathering.post");
        }
    }
    if st.area_on("gathering.snapday") {
        if !st.signals_ok() {
            tracing::info!("실시간 신호를 보낼 곳이 없어(RUST_DISABLE=events인데 INTERNAL_TOKEN 없음) 출사 현장·베스트 포토·스토리(gathering.snapday)는 TS가 처리합니다.");
        } else {
            r = r.merge(routes::gathering_snapday::router());
            on.push("gathering.snapday");
        }
    }
    if st.area_on("gathering.color") {
        r = r.merge(routes::gathering_snapday::color_router());
        on.push("gathering.color");
    }
    if st.area_on("gathering.ai") {
        r = r.merge(routes::gathering_ai::router());
        on.push("gathering.ai");
    }
    if st.area_on("gathering.notice") {
        r = r.merge(routes::ticket_notice::router());
        on.push("gathering.notice");
    }
    if st.area_on("gathering.helper") {
        if !st.signals_ok() {
            tracing::info!("실시간 신호를 보낼 곳이 없어(RUST_DISABLE=events인데 INTERNAL_TOKEN 없음) 모임 도우미 해피(gathering.helper)는 TS가 처리합니다.");
        } else {
            r = r.merge(routes::gathering_helper::router()).merge(routes::gathering_agent::router());
            on.push("gathering.helper");
        }
    }
    if st.area_on("outing") {
        if !st.signals_ok() {
            tracing::info!("실시간 신호를 보낼 곳이 없어(RUST_DISABLE=events인데 INTERNAL_TOKEN 없음) 출사 투표·공휴일(outing)은 TS가 처리합니다.");
        } else {
            r = r.merge(routes::outing::router());
            on.push("outing");
        }
    }
    if st.area_on("calendar") {
        r = r.merge(routes::calendar::router());
        on.push("calendar");
    }
    if st.area_on("assistant") {
        r = r.merge(routes::assistant::router());
        on.push("assistant");
    }
    if st.area_on("admin.ops") {
        r = r.merge(routes::admin_ops::router());
        on.push("admin.ops");
    }
    if st.events_local() {
        r = r.merge(routes::stream::router());
        on.push("events");
    }
    if st.area_on("basic") {
        r = r.merge(routes::basic::router());
        on.push("basic");
    }
    tracing::info!("Rust가 처리하는 영역: {}", if on.is_empty() { "(없음 — 전부 TS로)".to_string() } else { on.join(", ") });
    if st.cfg.ts_off {
        ts_off_check(&st, &on);
        // TS와 함께 돌 때는 TS가 답한다(basic.rs 머리말) — 혼자 돌 때만 Rust가 단다. 본문 검사(아래 route_layer)도 TS처럼 받는다
        r = r.route("/actuator/health", axum::routing::get(routes::basic::health));
    }
    // 본문 검사는 Rust가 맡은 경로에만(route_layer) — TS로 넘기는 경로는 TS가 직접 검사한다. 경로가 없으면 axum이 거부하므로 건너뛴다
    if !on.is_empty() {
        r = r.route_layer(middleware::from_fn(body::precheck));
    }
    if st.cfg.ts_off {
        let only = r.clone().fallback(proxy::unmatched).method_not_allowed_fallback(proxy::unmatched).with_state(st.clone());
        let _ = st.routes.set(only);
    }
    let inner = r
        .fallback(proxy::forward)
        // 같은 경로의 다른 메서드(예: GET /api/auth/login)는 TS가 지금처럼 404를 낸다
        .method_not_allowed_fallback(proxy::forward_wrong_method)
        .layer(middleware::from_fn_with_state(st.clone(), front::front))
        .with_state(st);
    // axum은 다른 메서드 응답에 `Allow`(Rust 쪽 메서드 목록)를 라우트 레이어 바깥에서 붙인다 — 그래서 한 겹 더 바깥에서 지운다
    Router::new().fallback_service(inner).layer(middleware::map_response(proxy::strip_allow))
}

/// 경로 영역 전부(`batch` 제외 — 경로가 아니라 일정). TS 없이 돌려면 이게 다 켜져 있어야 한다
const ALL_AREAS: [&str; 33] = [
    "auth", "auth.oauth", "auth.account", "auth.recovery", "photo.upload", "photo.read", "photo.write", "photo.autotag", "series",
    "portfolio", "showcase", "social", "report", "moodboard", "inquiry", "delivery", "booking", "meet", "analytics", "gathering",
    "gathering.ticket", "gathering.post", "gathering.snapday", "gathering.color", "gathering.ai", "gathering.notice", "gathering.helper",
    "outing", "calendar", "assistant", "admin.ops", "events", "basic",
];

/// TS 없이 도는 모드(`UPSTREAM_URL=none`) — 넘길 곳이 없으니 한 영역이라도 빠지면 그 경로가 전부 404가 된다. 그럴 바엔 뜨지 않는다
/// (Render는 새 배포가 health를 통과하지 못하면 예전 배포를 그대로 둔다)
fn ts_off_check(st: &AppState, on: &[&str]) {
    let mut why: Vec<String> = Vec::new();
    if st.db.is_none() {
        why.push("DATABASE_URL이 없거나 읽을 수 없습니다".into());
    }
    if !st.disabled.is_empty() {
        why.push(format!("RUST_DISABLE({})은 TS와 함께 돌 때만 씁니다 — 배치를 끄려면 BATCH_ENABLED=false", st.disabled.join(",")));
    }
    let missing: Vec<&str> = ALL_AREAS.iter().copied().filter(|a| !on.contains(a)).collect();
    if !missing.is_empty() {
        why.push(format!("켜지지 않은 영역: {} (메일이 SMTP면 inquiry·auth.recovery가 빠진다 — Resend를 쓰거나 TS와 함께 돌리세요)", missing.join(", ")));
    }
    if !why.is_empty() {
        tracing::error!("UPSTREAM_URL=none(TS 없이)으로 시작할 수 없습니다: {}", why.join(" / "));
        std::process::exit(1);
    }
    if !st.batch_on() {
        tracing::warn!("TS 없이 도는데 배치가 꺼져 있습니다(BATCH_ENABLED) — 예약 만료·모임 상태 전환·알림 배치가 아무 데서도 돌지 않습니다");
    }
    tracing::info!("TS 없이 Rust만 돕니다 — 어느 경로에도 안 걸린 요청은 404 C004");
}

#[tokio::main]
async fn main() {
    // Upstash(rediss://)·외부 HTTPS용 TLS 암호 구현 — C 빌드 도구가 필요 없는 ring (AppState의 HTTPS 클라이언트보다 먼저)
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let args: Vec<String> = std::env::args().skip(1).collect();
    // `owner batch|events` — 배치·실시간 신호 버스를 Rust가 들면 "rust", 아니면 "ts"(start.sh가 읽는다). 출력에 로그가 섞이지 않게 로그 설정 전에
    if args.first().map(String::as_str) == Some("owner") {
        let _ = dotenvy::dotenv();
        let st = AppState::new(config::Config::from_env());
        let rust = match args.get(1).map(String::as_str) {
            Some("batch") => st.batch_on(),
            Some("events") => st.events_local(),
            _ => {
                eprintln!("사용: happiness-api-rs owner <batch|events>");
                std::process::exit(1);
            }
        };
        println!("{}", if rust { "rust" } else { "ts" });
        return;
    }
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .init();

    let _ = dotenvy::dotenv();
    let st = AppState::new(config::Config::from_env());
    // `batch <작업|all>` — 배치를 지금 한 번 돌리고 끝낸다(TS scripts/run-batch.mjs와 같은 이름, BATCH_ENABLED와 상관없이)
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
    if st.batch_on() {
        routes::batch::spawn(&st);
    } else if !st.cfg.ts_off {
        tracing::info!("배치는 이 서버에서 돌지 않습니다(BATCH_ENABLED·RUST_DISABLE=batch) — start.sh면 TS가 돈다");
    }
    let addr = SocketAddr::from(([0, 0, 0, 0], st.cfg.port));
    let listener = tokio::net::TcpListener::bind(addr).await.expect("포트를 열 수 없습니다");
    tracing::info!("happiness-api-rs listening on {} → {}", st.cfg.port, if st.cfg.ts_off { "(TS 없음)" } else { st.cfg.upstream.as_str() });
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
