//! 아직 Rust로 옮기지 않은 경로를 같은 컨테이너의 TS 서버로 그대로 넘긴다.
//! 요청·응답 본문은 스트림으로 흘려보내 업로드(20MB)·SSE도 버퍼 없이 지나간다. 리다이렉트는 따라가지 않는다.

use axum::body::Body;
use axum::extract::{ConnectInfo, Request, State};
use axum::http::{HeaderMap, HeaderValue, Uri, header};
use axum::response::{IntoResponse, Response};
use hyper_util::client::legacy::Client;
use hyper_util::client::legacy::connect::HttpConnector;
use hyper_util::rt::TokioExecutor;
use std::net::SocketAddr;
use std::time::Duration;

use crate::AppState;
use crate::response::{ErrorCode, fail};

pub type HttpClient = Client<HttpConnector, Body>;

pub fn client() -> HttpClient {
    let mut c = HttpConnector::new();
    c.set_connect_timeout(Some(Duration::from_secs(5)));
    c.set_nodelay(true);
    // Node는 쉬는 keep-alive 연결을 5초 뒤 닫는다(keepAliveTimeout 기본값) — 그보다 먼저 버려야 닫히는 연결에 요청을 보내지 않는다
    Client::builder(TokioExecutor::new()).pool_idle_timeout(Duration::from_secs(3)).build(c)
}

/// RFC 9110 7.6.1 — 한 구간에서만 의미 있는 헤더는 넘기지 않는다
const HOP_BY_HOP: [&str; 8] = [
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
];

fn strip_hop_by_hop(h: &mut HeaderMap) {
    let listed: Vec<String> = h
        .get_all(header::CONNECTION)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(',').map(|t| t.trim().to_ascii_lowercase()).collect::<Vec<_>>())
        .filter(|t| !t.is_empty())
        .collect();
    for name in HOP_BY_HOP.iter().copied().map(String::from).chain(listed) {
        h.remove(name.as_str());
    }
}

/// 앞단이 `Allow` 헤더를 지울 응답 표시 — 아래 `forward_wrong_method` 참고
#[derive(Clone, Copy)]
pub struct StripAllow;

/// Rust가 맡은 경로의 다른 메서드(예: GET /api/auth/login) — TS로 넘겨 지금처럼 TS가 404 등을 낸다.
/// axum은 이 응답에 `Allow: POST`처럼 Rust 쪽 메서드 목록을 붙이는데(응답에 Allow가 없을 때만) TS 응답에는 없으므로,
/// TS가 Allow를 주지 않았으면 표시를 남겨 맨 바깥 레이어(`strip_allow`)가 지운다.
pub async fn forward_wrong_method(st: State<AppState>, req: Request) -> Response {
    let mut res = forward(st, req).await;
    if !res.headers().contains_key(header::ALLOW) {
        res.extensions_mut().insert(StripAllow);
    }
    res
}

pub async fn strip_allow(mut res: Response) -> Response {
    if res.extensions().get::<StripAllow>().is_some() {
        res.headers_mut().remove(header::ALLOW);
    }
    res
}

pub async fn forward(State(st): State<AppState>, req: Request) -> Response {
    let peer = req.extensions().get::<ConnectInfo<SocketAddr>>().map(|c| c.0.ip());
    let (mut parts, body) = req.into_parts();
    let path_q = parts.uri.path_and_query().map(|p| p.as_str()).unwrap_or("/");
    let uri: Uri = match format!("{}{}", st.cfg.upstream, path_q).parse() {
        Ok(u) => u,
        Err(_) => return fail(ErrorCode::INVALID_INPUT),
    };
    strip_hop_by_hop(&mut parts.headers);
    // 내부 신호 비밀은 이 프로세스만 싣는다 — 바깥 요청이 실어 온 값은 지운다(events.rs)
    parts.headers.remove(crate::events::TOKEN_HEADER);
    // HEAD 응답은 본문이 없어 hyper가 머리만 받고 연결을 풀에 돌려놓는다. 그런데 TS(Express)는 HEAD도 GET 핸들러로 돌려
    // SSE처럼 끝나지 않는 응답이면 그 연결이 계속 바쁘다 — 다음 요청이 그 연결에 실려 멈춘다(실제 재현). HEAD는 연결을 재사용하지 않는다
    if parts.method == axum::http::Method::HEAD {
        parts.headers.insert(header::CONNECTION, HeaderValue::from_static("close"));
    }
    // TS가 보던 클라이언트 주소를 그대로 보게 한다: 앞 프록시(Render)가 붙인 값은 손대지 않고, 없을 때만 소켓 주소
    if !parts.headers.contains_key("x-forwarded-for") {
        if let Some(ip) = peer.and_then(|p| HeaderValue::from_str(&p.to_string()).ok()) {
            parts.headers.insert("x-forwarded-for", ip);
        }
    }
    parts.uri = uri;
    let upstream_req = Request::from_parts(parts, body);

    match st.http.request(upstream_req).await {
        Ok(res) => {
            let (mut rp, incoming) = res.into_parts();
            strip_hop_by_hop(&mut rp.headers);
            Response::from_parts(rp, Body::new(incoming))
        }
        Err(e) => {
            tracing::error!("[PROXY] TS 서버 연결 실패: {e}");
            let mut r = fail(ErrorCode::INTERNAL_SERVER_ERROR);
            *r.status_mut() = axum::http::StatusCode::BAD_GATEWAY;
            r.into_response()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn strip_allow_only_when_marked() {
        let mut marked = Response::new(Body::empty());
        marked.headers_mut().insert(header::ALLOW, HeaderValue::from_static("POST"));
        marked.extensions_mut().insert(StripAllow);
        assert!(strip_allow(marked).await.headers().get(header::ALLOW).is_none());
        let mut plain = Response::new(Body::empty());
        plain.headers_mut().insert(header::ALLOW, HeaderValue::from_static("GET"));
        assert_eq!(strip_allow(plain).await.headers().get(header::ALLOW).unwrap(), "GET");
    }

    #[test]
    fn strips_hop_headers_and_connection_listed() {
        let mut h = HeaderMap::new();
        h.insert(header::CONNECTION, HeaderValue::from_static("keep-alive, x-secret-hop"));
        h.insert("x-secret-hop", HeaderValue::from_static("1"));
        h.insert(header::TRANSFER_ENCODING, HeaderValue::from_static("chunked"));
        h.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
        strip_hop_by_hop(&mut h);
        assert!(h.get("x-secret-hop").is_none());
        assert!(h.get(header::TRANSFER_ENCODING).is_none());
        assert!(h.get(header::CONNECTION).is_none());
        assert_eq!(h.get(header::CONTENT_TYPE).unwrap(), "application/json");
    }
}
