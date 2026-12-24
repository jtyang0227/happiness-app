//! API 경로들. 영역마다 하나의 모듈 — 없는 경로는 fallback.rs가 404 C004로 답한다.
//! 아래는 영역 모듈이 같이 쓰는 도구(본문·쿼리·헤더 읽기, 기기 id, 토큰 응답).

pub mod account;
pub mod admin_ops;
pub mod admin_manage;
pub mod analytics;
pub mod assistant;
pub mod auth;
pub mod autotag;
pub mod basic;
pub mod batch;
pub mod booking;
pub mod calendar;
pub mod delivery;
pub mod gathering;
pub mod gathering_ai;
pub mod gathering_agent;
pub mod gathering_date_poll;
pub mod gathering_helper;
pub mod happy_chat;
pub mod happy_guide;
pub mod happy_steps;
pub mod gathering_photo_credits;
pub mod gathering_post;
pub mod gathering_snapday;
pub mod gathering_ticket;
pub mod inquiry;
pub mod meet;
pub mod outing;
pub mod oauth;
pub mod photo_read;
pub mod photo_sale;
pub mod pixel_gallery;
pub mod photo_upload;
pub mod photo_write;
pub mod portfolio;
pub mod recovery;
pub mod series;
pub mod showcase;
pub mod moodboard;
pub mod reply_draft;
pub mod report;
pub mod social;
pub mod stream;
pub mod ticket_notice;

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

/// 경로 조각 — axum Path와 같지만, 풀 수 없는 글자(깨진 UTF-8 `%E0` 등)는 axum의 글자 400 대신
/// Express처럼 400 C002 JSON (Express는 경로를 맞출 때 decodeURIComponent가 실패하면 400 → TS 필터가 C002)
pub(crate) struct Path<T>(pub T);

impl<S, T> axum::extract::FromRequestParts<S> for Path<T>
where
    T: serde::de::DeserializeOwned + Send,
    S: Send + Sync,
{
    type Rejection = Response;

    async fn from_request_parts(parts: &mut axum::http::request::Parts, state: &S) -> Result<Self, Self::Rejection> {
        // axum은 `%zz`처럼 풀 수 없는 `%`를 글자 그대로 두지만 Express는 400 — 맞춘 경로의 `%`는 모두 경로 값 조각 안에 있다
        // (고정 조각은 인코딩된 채로 비교하므로 `%`가 있으면 애초에 맞지 않는다)
        if decode_component(parts.uri.path()).is_none() {
            return Err(AppError::of(crate::response::ErrorCode::INVALID_INPUT).into_response());
        }
        match axum::extract::Path::<T>::from_request_parts(parts, state).await {
            Ok(axum::extract::Path(v)) => Ok(Path(v)),
            Err(_) => Err(AppError::of(crate::response::ErrorCode::INVALID_INPUT).into_response()),
        }
    }
}

/// decodeURIComponent — `%` 뒤가 16진 두 자리가 아니거나 UTF-8이 깨지면 None
pub(crate) fn decode_component(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let h = b.get(i + 1..i + 3)?;
            let hex = std::str::from_utf8(h).ok().filter(|t| t.bytes().all(|c| c.is_ascii_hexdigit()))?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

pub(crate) fn reply(r: AppResult<Response>) -> Response {
    r.unwrap_or_else(IntoResponse::into_response)
}

/// 본문 없는 상태 응답 — TS `EmptyResponseError`(Spring `ResponseEntity.status(n).build()`)
pub(crate) fn empty(status: u16) -> Response {
    axum::http::StatusCode::from_u16(status).unwrap_or(axum::http::StatusCode::INTERNAL_SERVER_ERROR).into_response()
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

/// 같은 이름의 쿼리 값 전부(escapeHtml4 거침) — Express 기본 파서(querystring)는 둘 이상이면 배열로 준다
pub(crate) fn query_all(uri: &Uri, name: &str) -> Vec<String> {
    uri.query()
        .map(|q| form_urlencoded::parse(q.as_bytes()).filter(|(k, _)| k == name).map(|(_, v)| escape_html4(&v)).collect())
        .unwrap_or_default()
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

/// TS requiredLong — 없거나 숫자가 아니면 400 C002
pub(crate) fn required_long(uri: &Uri, name: &str) -> AppResult<f64> {
    match query(uri, name) {
        Some(v) => long_param(&v),
        None => Err(AppError::of(crate::response::ErrorCode::INVALID_INPUT)),
    }
}

/// TS optionalInt — 없으면 기본값, 있으면 requiredLong과 같은 검사
pub(crate) fn optional_long(uri: &Uri, name: &str, default: f64) -> AppResult<f64> {
    query(uri, name).map_or(Ok(default), |v| long_param(&v))
}

/// `@RequestParam(defaultValue=…) int` — 없으면 기본값, 정수 모양이 아니거나 int 밖이면 400 C002(TS `Failed to convert`)
pub(crate) fn int_param(uri: &Uri, name: &str, default: i64) -> AppResult<i64> {
    let Some(v) = query(uri, name) else { return Ok(default) };
    let t = crate::js::trim(&v);
    match crate::java::is_int_text(t).then(|| t.parse::<f64>().ok()).flatten() {
        Some(n) if n.abs() <= 2147483647.0 => Ok(n as i64),
        _ => Err(AppError::of(crate::response::ErrorCode::INVALID_INPUT)),
    }
}

/// Prisma 7 findMany `skip` — JS 숫자가 i64에 안 맞으면 검증 오류(500), 맞으면 SQL OFFSET에는 아래 32비트만(부호 없이) 들어간다
/// (`skip: 4294967297` → `OFFSET 1`, 로컬 PG 문장 기록으로 확인). 원시 SQL(`$queryRaw`)의 OFFSET은 그대로라 이 함수를 쓰지 않는다
pub(crate) fn prisma_skip(n: f64) -> AppResult<i64> {
    let v = crate::js::int_to_i64(n).ok_or_else(|| AppError::internal(format!("skip이 64비트 정수를 넘습니다: {n}")))?;
    Ok((v as u64 & 0xFFFF_FFFF) as i64)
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

/// 관리자 경로(@Roles('WM','SA')) — 401/403 검사 뒤 TS AdminAuditInterceptor처럼 security_audit_log(ADMIN_API)를 남긴다
pub(crate) async fn require_admin_audited(
    st: &AppState,
    method: &axum::http::Method,
    uri: &Uri,
    headers: &HeaderMap,
    peer: Option<SocketAddr>,
) -> AppResult<crate::auth::AuthUser> {
    let u = crate::auth::require_admin(st, headers).await?;
    if uri.path().starts_with("/api/admin/")
        && let Some(db) = st.db.as_ref()
    {
        crate::audit::admin_action(db, u.id, &u.authority, method.as_str(), uri.path(), &ip_of(st, headers, peer));
    }
    Ok(u)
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
