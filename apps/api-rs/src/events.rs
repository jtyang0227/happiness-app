//! 실시간 신호(SSE) 다리 — SSE 연결은 아직 TS(`GET /api/events/stream`, 프로세스 안 버스)가 들고 있으므로,
//! Rust로 옮긴 경로에서 생긴 신호(문의·약속·배지)는 같은 컨테이너의 TS 내부 경로 `POST /internal/events`로 넘긴다.
//! - 비밀 `INTERNAL_TOKEN`(start.sh가 기동마다 새로 만든다)이 있어야 보낸다 — 없으면 아무 일도 하지 않음(클라이언트 5분 재동기화가 메움)
//! - 바깥 요청이 이 헤더를 실어 보내도 앞단 프록시가 지운다(`proxy::forward`) — 바깥에서는 내부 경로가 없는 경로와 같다
//! - 요청을 기다리지 않고, 실패는 경고 로그만 (TS `EventBus.emit`처럼 호출한 요청에 영향 없음)

use axum::body::Body;
use axum::http::{Method, Request, header};
use serde_json::{Value, json};
use std::time::Duration;

use crate::AppState;

pub const TOKEN_HEADER: &str = "x-internal-token";

pub fn emit(st: &AppState, member_ids: Vec<i64>, event: &'static str, data: Value) {
    let Some(token) = st.cfg.internal_token.clone() else { return };
    // 0·음수·JS 안전 정수 밖 회원(없는 수신자에게 온 문의 등)은 구독자가 있을 수 없다 — TS 버스처럼 아무 일도 없게
    const MAX_SAFE: i64 = (1 << 53) - 1;
    let member_ids: Vec<i64> = member_ids.into_iter().filter(|&id| id > 0 && id <= MAX_SAFE).collect();
    if member_ids.is_empty() {
        return;
    }
    let body = json!({ "memberIds": member_ids, "event": { "event": event, "data": data } }).to_string();
    let uri = format!("{}/internal/events", st.cfg.upstream);
    let http = st.http.clone();
    tokio::spawn(async move {
        let req = match Request::builder()
            .method(Method::POST)
            .uri(uri)
            .header(header::CONTENT_TYPE, "application/json")
            .header(TOKEN_HEADER, token)
            .body(Body::from(body))
        {
            Ok(r) => r,
            Err(e) => {
                tracing::warn!(target: "EventBus", "스트림 신호 요청 만들기 실패: {e}");
                return;
            }
        };
        match tokio::time::timeout(Duration::from_secs(3), http.request(req)).await {
            Ok(Ok(r)) if r.status().as_u16() == 204 => {}
            Ok(Ok(r)) => tracing::warn!(target: "EventBus", "스트림 신호 전달 실패: TS {}", r.status()),
            Ok(Err(e)) => tracing::warn!(target: "EventBus", "스트림 신호 전달 실패: {e}"),
            Err(_) => tracing::warn!(target: "EventBus", "스트림 신호 전달 시간 초과"),
        }
    });
}
