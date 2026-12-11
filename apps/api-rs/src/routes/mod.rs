//! Rust로 옮긴 경로들. 영역마다 하나의 모듈 — 옮긴 경로만 붙이고 나머지는 앞단 fallback(프록시)이 TS로 넘긴다.
//! 아래는 영역 모듈이 같이 쓰는 도구(본문·쿼리·헤더 읽기, 기기 id, 토큰 응답).

pub mod auth;
pub mod oauth;
pub mod photo_read;
pub mod photo_upload;
pub mod portfolio;
pub mod recovery;
pub mod series;

use axum::extract::{ConnectInfo, Request};
use axum::http::{HeaderMap, Uri};
use axum::response::{IntoResponse, Response};
use serde_json::{Map, Value};
use std::net::SocketAddr;

use crate::AppState;
use crate::body::{self, Json};
use crate::client_ip;
use crate::error::{AppError, AppResult};
use crate::escape::escape_html4;
use crate::member::{self, MemberRow};
use crate::response::{json_response, ok};

pub(crate) fn reply(r: AppResult<Response>) -> Response {
    r.unwrap_or_else(IntoResponse::into_response)
}

pub(crate) fn ok_json(status: u16, data: Option<Value>) -> Response {
    json_response(status, &ok(data))
}

pub(crate) fn db(st: &AppState) -> AppResult<&sqlx::PgPool> {
    st.db.as_ref().ok_or_else(|| AppError::internal("DATABASE_URL 없음"))
}

/// 쿼리 값 — URLSearchParams처럼 읽고(+는 공백) TS·Spring처럼 escapeHtml4를 거친다. 같은 이름이 여럿이면 첫 값
pub(crate) fn query(uri: &Uri, name: &str) -> Option<String> {
    let q = uri.query()?;
    form_urlencoded::parse(q.as_bytes()).find(|(k, _)| k == name).map(|(_, v)| escape_html4(&v))
}

/// TS common/params toLong — JS trim 뒤 `^[+-]?\d+$`, 값은 Number(큰 수는 정밀도를 잃는다). 틀리면 400 C002
pub(crate) fn long_param(raw: &str) -> AppResult<f64> {
    let t = crate::js::trim(raw);
    let digits = t.strip_prefix(['+', '-']).unwrap_or(t);
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return Err(AppError::of(crate::response::ErrorCode::INVALID_INPUT));
    }
    t.parse::<f64>().map_err(|_| AppError::of(crate::response::ErrorCode::INVALID_INPUT))
}

/// 헤더 값 — TS header()처럼 escapeHtml4를 거친다(리프레시 토큰 Redis 키가 TS와 같아야 한다)
pub(crate) fn header(headers: &HeaderMap, name: &str) -> Option<String> {
    client_ip::header_str(headers, name).map(|v| escape_html4(&v))
}

/// TS resolveDevice — 본문 deviceId → X-Device-Id 헤더 → 'default'
pub(crate) fn resolve_device(from_body: Option<String>, from_header: Option<String>) -> String {
    if let Some(b) = from_body.filter(|b| !b.trim().is_empty()) {
        return b;
    }
    from_header.filter(|h| !h.trim().is_empty()).unwrap_or_else(|| "default".into())
}

pub(crate) fn ip_of(st: &AppState, req_headers: &HeaderMap, peer: Option<SocketAddr>) -> String {
    client_ip::resolve(req_headers, peer.map(|p| p.ip()), st.cfg.client_ip_header.as_deref(), st.cfg.trusted_proxy_hops)
}

pub(crate) struct Parts {
    pub headers: HeaderMap,
    pub peer: Option<SocketAddr>,
    pub body: Json,
}

pub(crate) async fn split(req: Request, with_body: bool) -> AppResult<Parts> {
    let peer = req.extensions().get::<ConnectInfo<SocketAddr>>().map(|c| c.0);
    let (parts, b) = req.into_parts();
    let body = if with_body { body::read(&parts.headers, b).await? } else { Map::new() };
    Ok(Parts { headers: parts.headers, peer, body })
}

pub(crate) fn token_response(st: &AppState, member: &MemberRow, access: String, refresh: String) -> Value {
    let mut o = Map::new();
    o.insert("accessToken".into(), Value::from(access));
    o.insert("refreshToken".into(), Value::from(refresh));
    o.insert("tokenType".into(), Value::from("Bearer"));
    o.insert("expiresIn".into(), Value::from(st.jwt.access_ttl_ms / 1000));
    o.insert("member".into(), member::to_response(member));
    Value::Object(o)
}


/// TS AuthService.issueForOAuth — 정지된 회원은 소셜 로그인으로도 토큰을 받지 못한다
pub(crate) async fn issue_for_oauth(st: &AppState, m: &MemberRow, device_header: Option<String>) -> AppResult<Value> {
    if m.status == "SUSPENDED" {
        return Err(AppError::of(crate::response::ErrorCode::ACCOUNT_LOCKED));
    }
    let device = resolve_device(None, device_header);
    let access = st.jwt.access_token(m.id, &m.email, &m.authority);
    let refresh = st.jwt.refresh_token(m.id, &m.email);
    st.store.save_refresh(m.id, &device, &refresh, st.jwt.refresh_ttl_ms).await;
    Ok(token_response(st, m, access, refresh))
}
