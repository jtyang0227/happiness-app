//! 운영 관찰 — 로그 모양, 요청 번호, 준비 상태. 로그를 읽는 쪽은 apps/ops-agent(`src/lib/parse.ts`)라 모양을 바꾸면 같이 고친다.
//!
//! - 요청마다 `request{id=… method=… route=…}`가 로그 줄에 붙는다. 경로는 **틀**(`/api/photos/{id}`)만 남긴다 —
//!   실제 주소에는 납품·공유 토큰이나 검색어가 들어 있을 수 있다.
//! - `LOG_FORMAT=json`이면 한 줄에 JSON 하나(기본은 지금까지처럼 글자).

use axum::extract::{MatchedPath, Request, State};
use axum::http::{HeaderName, HeaderValue};
use axum::middleware::Next;
use axum::response::Response;
use serde_json::json;
use std::sync::LazyLock;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;
use tracing::Instrument;
use tracing_subscriber::EnvFilter;

use crate::AppState;
use crate::response::json_response;

pub fn init_logs() {
    let base = tracing_subscriber::fmt().with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")));
    if std::env::var("LOG_FORMAT").is_ok_and(|v| v == "json") {
        base.json().with_span_list(false).init();
    } else {
        base.init();
    }
}

/// 요청 번호를 붙인다. 서버 오류(5xx) 응답에만 `X-Request-Id`로 알려 준다 — 그 밖의 응답은 예전과 같다.
/// 번호는 여기서 만들고, 클라이언트가 보낸 값은 쓰지 않는다(로그에 아무 글자나 넣을 수 있으므로)
pub async fn request_span(req: Request, next: Next) -> Response {
    let id = &uuid::Uuid::new_v4().simple().to_string()[..12];
    let route = req.extensions().get::<MatchedPath>().map_or("-", MatchedPath::as_str);
    // RUST_LOG=error여도 붙도록 span 등급은 error
    let span = tracing::error_span!("request", %id, method = %req.method(), %route);
    let mut res = next.run(req).instrument(span).await;
    if res.status().is_server_error() {
        if let Ok(v) = HeaderValue::from_str(id) {
            res.headers_mut().insert(HeaderName::from_static("x-request-id"), v);
        }
    }
    res
}

const CHECK_TIMEOUT: Duration = Duration::from_secs(2);
/// 누구나 부를 수 있는 주소라, 이 시간 안에는 앞 결과를 돌려주고 DB를 다시 부르지 않는다
const CHECK_CACHE: Duration = Duration::from_secs(5);
static LAST_CHECK: LazyLock<Mutex<Option<(Instant, Checks)>>> = LazyLock::new(|| Mutex::new(None));

#[derive(Clone, Copy)]
struct Checks {
    db: bool,
    /// None = 쓰지 않음(REDIS_URL 없음)
    redis: Option<bool>,
}

async fn check(st: &AppState) -> Checks {
    let db = async {
        let Some(pool) = &st.db else { return false };
        matches!(tokio::time::timeout(CHECK_TIMEOUT, sqlx::query("SELECT 1").execute(pool)).await, Ok(Ok(_)))
    };
    let redis = async {
        let mut c = st.store.conn()?;
        let ping = redis::cmd("PING").query_async::<String>(&mut c).await;
        Some(ping.is_ok())
    };
    let redis = async { tokio::time::timeout(CHECK_TIMEOUT, redis).await.unwrap_or(Some(false)) };
    let (db, redis) = tokio::join!(db, redis);
    Checks { db, redis }
}

/// 준비 상태를 상태 코드와 본문으로. Redis는 없어도 앱이 계속 도니(fail-open) 503으로 만들지 않고 값만 보여 준다
fn readiness_body(c: Checks) -> (u16, serde_json::Value) {
    let word = |ok: bool| if ok { "UP" } else { "DOWN" };
    (if c.db { 200 } else { 503 }, json!({ "status": word(c.db), "db": word(c.db), "redis": c.redis.map_or("OFF", word) }))
}

/// `GET /actuator/health/readiness` — DB까지 보고 요청을 받아도 되는지. 살아 있는지만 보는 `/actuator/health`는 그대로 둔다
pub async fn readiness(State(st): State<AppState>) -> Response {
    let mut last = LAST_CHECK.lock().await;
    let checks = match *last {
        Some((at, c)) if at.elapsed() < CHECK_CACHE => c,
        _ => {
            let c = check(&st).await;
            *last = Some((Instant::now(), c));
            c
        }
    };
    drop(last);
    let (status, body) = readiness_body(checks);
    json_response(status, &body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::{AppError, AppResult};
    use axum::Router;
    use axum::body::Body;
    use axum::routing::get;
    use std::io::Write;
    use std::sync::Arc;
    use tower::ServiceExt;

    #[test]
    fn readiness_depends_on_db_only() {
        assert_eq!(readiness_body(Checks { db: true, redis: Some(false) }), (200, json!({"status":"UP","db":"UP","redis":"DOWN"})));
        assert_eq!(readiness_body(Checks { db: false, redis: None }), (503, json!({"status":"DOWN","db":"DOWN","redis":"OFF"})));
    }

    #[derive(Clone, Default)]
    struct Buf(Arc<std::sync::Mutex<Vec<u8>>>);
    impl Write for Buf {
        fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
            self.0.lock().unwrap().extend_from_slice(b);
            Ok(b.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    const FAIL_LINE: u32 = line!() + 2;
    async fn fail() -> AppResult<&'static str> {
        Err(sqlx::Error::PoolTimedOut)?;
        Ok("")
    }
    async fn bad_input() -> AppError {
        AppError::bad_input("x")
    }

    #[tokio::test]
    async fn log_line_has_request_id_route_and_code_line() {
        let buf = Buf::default();
        let out = buf.clone();
        let sub = tracing_subscriber::fmt().json().with_span_list(false).with_writer(move || out.clone()).finish();
        let _on = tracing::subscriber::set_default(sub);
        let app = Router::new()
            .route("/api/delivery/{token}", get(fail))
            .route("/bad", get(bad_input))
            .layer(axum::middleware::from_fn(request_span));
        let call = |uri: &'static str| app.clone().oneshot(Request::builder().uri(uri).header("x-request-id", "evil").body(Body::empty()).unwrap());

        let res = call("/api/delivery/secret-token?pw=1").await.unwrap();
        assert_eq!(res.status(), 500);
        let text = String::from_utf8(buf.0.lock().unwrap().clone()).unwrap();
        let log: serde_json::Value = serde_json::from_str(text.trim()).unwrap();
        assert_eq!(log["span"]["id"], res.headers()["x-request-id"].to_str().unwrap());
        assert_eq!(log["span"]["route"], "/api/delivery/{token}");
        assert_eq!(log["fields"]["at"], format!("src/observe.rs:{FAIL_LINE}"));
        assert!(!text.contains("secret-token") && !text.contains("evil"));

        assert!(call("/bad").await.unwrap().headers().get("x-request-id").is_none());
    }
}
