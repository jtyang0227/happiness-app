//! 실시간 신호 스트림(R8e) — TS events/events.controller.ts 1:1. `GET /api/events/stream` (로그인 회원, text/event-stream)
//! - 인증은 다른 경로와 같은 Authorization 헤더(클라이언트는 EventSource 대신 fetch 스트림 — 토큰을 주소에 싣지 않음)
//! - 처음에 `retry: 3000`·`ready`, 25초마다 `: ping`(프록시 유휴 타임아웃 방지), access token 만료 시각에 서버가 닫는다 → 클라이언트가 재발급 후 재연결
//! - 회원당 5개까지(넘으면 가장 오래된 연결을 닫는다), 연결이 끊기면 버스에서 바로 빠진다
//! - 신호 내용은 "무엇이 바뀌었다"뿐 — 받은 쪽이 기존 조회 API를 다시 부른다(src/events.rs)

use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::State;
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use std::collections::VecDeque;
use std::convert::Infallible;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::mpsc;

use crate::AppState;
use crate::auth;
use crate::events::Bus;

/// TS PING_MS
const PING: Duration = Duration::from_secs(25);

pub fn router() -> Router<AppState> {
    // Express(strict 아님)는 끝의 `/`도 같은 경로로 본다 — 그 주소가 TS로 넘어가 TS 버스(Rust 신호가 안 오는)에 붙지 않게 함께 받는다
    Router::new().route("/api/events/stream", get(stream)).route("/api/events/stream/", get(stream))
}

/// 응답 본문이 버려지면(연결 끊김·만료·상한 초과) 버스에서 뺀다
struct Unsubscribe {
    bus: Arc<Bus>,
    member: i64,
    id: u64,
}

impl Drop for Unsubscribe {
    fn drop(&mut self) {
        self.bus.unsubscribe(self.member, self.id);
    }
}

struct Live {
    first: VecDeque<Bytes>,
    rx: mpsc::Receiver<Bytes>,
    ping: tokio::time::Interval,
    expire: Pin<Box<tokio::time::Sleep>>,
    _unsubscribe: Unsubscribe,
}

async fn stream(State(st): State<AppState>, headers: HeaderMap) -> Response {
    let user = match auth::require(&st, &headers).await {
        Ok(u) => u,
        Err(e) => return e.into_response(),
    };
    // 가드가 이미 검증한 토큰 — 남은 시간만 다시 읽는다 (TS jwt.remainingMs)
    let ttl = auth::bearer(&headers).and_then(|t| st.jwt.verify(t).ok()).map_or(0, |c| c.remaining_ms());
    let (id, rx) = st.bus.subscribe(user.id);
    let mut ping = tokio::time::interval_at(tokio::time::Instant::now() + PING, PING);
    ping.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let live = Live {
        first: VecDeque::from([Bytes::from_static(b"retry: 3000\n\n"), Bytes::from_static(b"event: ready\ndata: {}\n\n")]),
        rx,
        ping,
        expire: Box::pin(tokio::time::sleep(Duration::from_millis(ttl.max(0) as u64))),
        _unsubscribe: Unsubscribe { bus: st.bus.clone(), member: user.id, id },
    };
    let body = futures_util::stream::unfold(live, |mut s| async move {
        if let Some(b) = s.first.pop_front() {
            return Some((Ok::<_, Infallible>(b), s));
        }
        tokio::select! {
            biased;
            _ = &mut s.expire => None,
            m = s.rx.recv() => m.map(|b| (Ok(b), s)),
            _ = s.ping.tick() => Some((Ok(Bytes::from_static(b": ping\n\n")), s)),
        }
    });
    let mut res = Response::new(Body::from_stream(body));
    *res.status_mut() = StatusCode::OK;
    let h = res.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static("text/event-stream; charset=utf-8"));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache, no-transform"));
    h.insert("x-accel-buffering", HeaderValue::from_static("no"));
    res
}
