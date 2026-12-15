//! 어느 경로에도 안 걸린 요청 — 예전 TS(exception.filter.ts)와 같은 404 C004, 같은 경로의 다른 메서드도 같은 404(`Allow` 없이).
//! (TS와 함께 돌던 동안엔 이 자리에서 TS로 넘기는 프록시였다 — 12-15 운영이 Rust만으로 바뀐 뒤 TS와 함께 지웠다)

use axum::extract::{Request, State};
use axum::http::{Uri, header};
use axum::response::{IntoResponse, Response};

use crate::AppState;
use crate::response::{ErrorCode, fail, fail_body, json_response};

/// 앞단이 `Allow` 헤더를 지울 응답 표시 — 아래 `wrong_method` 참고
#[derive(Clone, Copy)]
pub struct StripAllow;

/// 맡은 경로의 다른 메서드(예: GET /api/auth/login) — TS처럼 404 C004.
/// axum은 이 응답에 `Allow: POST`처럼 메서드 목록을 붙이는데(응답에 Allow가 없을 때만) 예전 TS 응답에는 없었으므로,
/// 표시를 남겨 맨 바깥 레이어(`strip_allow`)가 지운다.
pub async fn wrong_method(st: State<AppState>, req: Request) -> Response {
    let mut res = not_found(st, req).await;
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

/// 끝 `/`를 뗀 경로를 다시 맞춰 보는 라우터(main.rs `AppState::routes`)가 아무 경로에도 안 맞았다는 표시
#[derive(Clone, Copy)]
pub struct Unmatched;

pub async fn unmatched() -> Response {
    let mut r = axum::http::StatusCode::NOT_FOUND.into_response();
    r.extensions_mut().insert(Unmatched);
    r
}

/// 어느 라우트에도 안 걸린 요청 — TS exception.filter.ts와 같은 404 C004.
/// - Express body-parser는 라우팅 전에 본문을 읽으므로 없는 경로도 깨진 JSON이면 400 C002, 100KB를 넘으면 400 F002가 먼저다.
/// - Express는 끝의 `/` 하나를 허용한다(`/api/hello/` = `/api/hello`) — 하나 떼고 라우트만(앞단 검사는 이미 했으니 다시 안 함) 한 번 더 맞춘다.
///   대소문자 무시는 따라 하지 않는다: 경로 값까지 소문자가 되어 다른 자원을 가리킬 수 있다(README 알려진 차이).
/// - 메시지의 경로는 Express `req.originalUrl`에서 쿼리를 뗀 것
pub async fn not_found(State(st): State<AppState>, req: Request) -> Response {
    let target = req.uri().path_and_query().map(|p| p.as_str().to_string()).unwrap_or_else(|| "/".into());
    let path = target.split('?').next().unwrap_or("").to_string();
    let (mut parts, body) = req.into_parts();
    let body = match crate::body::check(&parts.headers, body).await {
        Ok(b) => b,
        Err(res) => return res,
    };
    if path.len() > 1 && path.ends_with('/') {
        if let Some(routes) = st.routes.get() {
            let query = target.find('?').map(|i| &target[i..]).unwrap_or("");
            if let Ok(uri) = format!("{}{query}", &path[..path.len() - 1]).parse::<Uri>() {
                parts.uri = uri;
                use tower::ServiceExt;
                let res = match routes.clone().oneshot(Request::from_parts(parts, body)).await {
                    Ok(r) => r,
                    Err(never) => match never {},
                };
                if res.extensions().get::<Unmatched>().is_none() {
                    return res;
                }
            }
        }
    }
    json_response(404, &fail_body(ErrorCode::NOT_FOUND.code, &format!("{path} 경로를 찾을 수 없습니다.")))
}

/// 경로 조각의 퍼센트 인코딩을 풀 수 없을 때(`%ZZ`, 깨진 UTF-8) — Express 라우터는 decodeURIComponent 실패를 400으로 넘기고
/// TS 필터가 400 C002를 냈다(인증 검사보다 먼저). 같은 응답을 직접 낸다
pub fn undecodable() -> Response {
    fail(ErrorCode::INVALID_INPUT)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::HeaderValue;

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
}
