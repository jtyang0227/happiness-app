//! `/api/auth/oauth/**` — TS oauth/oauth.controller.ts와 같은 경로·응답. 공급자 호출은 `crate::oauth`.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use serde_json::Value;

use super::{Parts, db, header as req_header, issue_for_oauth, ok_json, reply, split};
use crate::AppState;
use crate::body;
use crate::error::AppResult;
use crate::escape::escape_html4;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/auth/oauth/kakao", post(kakao))
        .route("/api/auth/oauth/google", post(google))
        .route("/api/auth/oauth/naver", post(naver))
        .route("/api/auth/oauth/apple/callback", post(apple))
}

fn code_of(p: &Parts, key: &str) -> AppResult<Option<String>> {
    body::string(&p.body, key)
}

async fn kakao(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let m = st.oauth.kakao(db(&st)?, code_of(&p, "code")?).await?;
        Ok(ok_json(200, Some(issue_for_oauth(&st, &m, req_header(&p.headers, "x-device-id")).await?)))
    }
    .await)
}

async fn google(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let m = st.oauth.google(db(&st)?, code_of(&p, "code")?).await?;
        Ok(ok_json(200, Some(issue_for_oauth(&st, &m, req_header(&p.headers, "x-device-id")).await?)))
    }
    .await)
}

async fn naver(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let m = st.oauth.naver(db(&st)?, code_of(&p, "code")?, code_of(&p, "state")?).await?;
        Ok(ok_json(200, Some(issue_for_oauth(&st, &m, req_header(&p.headers, "x-device-id")).await?)))
    }
    .await)
}

/// JS encodeURIComponent
fn encode_uri_component(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn redirect(location: &str) -> Response {
    let mut r = StatusCode::FOUND.into_response();
    if let Ok(v) = HeaderValue::from_str(location) {
        r.headers_mut().insert(header::LOCATION, v);
    }
    r
}

/// Apple form_post → 처리 후 프론트로 302. 어떤 실패든 ?error=apple_login_failed.
/// 폼 값도 TS·Spring XSS 필터처럼 이스케이프한다 — 그래서 user JSON의 따옴표가 깨져 이름은 늘 기본값(TS와 같음).
async fn apple(State(st): State<AppState>, req: Request) -> Response {
    let base = std::env::var("APPLE_FRONTEND_REDIRECT_URI").ok().filter(|v| !v.is_empty()).unwrap_or_else(|| "http://localhost:3000/oauth/apple/result".into());
    // 본문이 깨졌으면 Nest처럼 처리 전에 400
    let p = match split(req, true).await {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    let field = |k: &str| body::string(&p.body, k).ok().flatten().map(|v| escape_html4(&v));
    let result: Result<Value, String> = async {
        let db = db(&st).map_err(|e| e.message)?;
        let m = st.oauth.apple(db, field("id_token"), field("user")).await?;
        issue_for_oauth(&st, &m, req_header(&p.headers, "x-device-id")).await.map_err(|e| e.message)
    }
    .await;
    match result {
        Ok(t) => redirect(&format!(
            "{base}?accessToken={}&refreshToken={}&memberId={}",
            encode_uri_component(t["accessToken"].as_str().unwrap_or("")),
            encode_uri_component(t["refreshToken"].as_str().unwrap_or("")),
            t["member"]["id"]
        )),
        Err(_) => redirect(&format!("{base}?error=apple_login_failed")),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn encode_like_js() {
        assert_eq!(super::encode_uri_component("a.b-c_d~e f/한"), "a.b-c_d~e%20f%2F%ED%95%9C");
    }
}
