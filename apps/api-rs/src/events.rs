//! 실시간 신호(SSE) — TS events/event-bus.service.ts + common/internal-events.ts (R8e).
//! - 영역 `events`가 켜져 있으면 SSE 연결(`GET /api/events/stream`, routes/stream.rs)과 버스를 Rust가 들고, 신호는 이 프로세스 안에서 바로 보낸다.
//!   같은 컨테이너의 TS가 처리한 경로(RUST_DISABLE로 넘긴 영역·TS 배치)의 신호는 TS가 Rust `POST /internal/events`로 넘긴다(`try_internal`).
//! - `RUST_DISABLE=events`면 예전처럼 SSE는 TS에 있고, Rust 경로의 신호를 TS `POST /internal/events`로 넘긴다(`INTERNAL_TOKEN` 필요)
//! - 비밀 `INTERNAL_TOKEN`은 start.sh가 기동마다 새로 만든다. 바깥 요청이 이 헤더를 실어 보내도 앞단 프록시가 지운다(`proxy::forward`)
//! - 어느 쪽이든 기다리지 않고, 실패는 경고 로그만 (TS `EventBus.emit`처럼 호출한 요청에 영향 없음)

use axum::body::{Body, Bytes};
use axum::extract::{ConnectInfo, Request};
use axum::http::{Method, StatusCode, header};
use axum::response::{IntoResponse, Response};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use tokio::sync::mpsc;

use crate::AppState;

pub const TOKEN_HEADER: &str = "x-internal-token";
pub const INTERNAL_PATH: &str = "/internal/events";
/// 회원당 동시 스트림 상한(탭 여러 개) — 넘으면 가장 오래된 연결을 닫는다 (TS MAX_STREAMS_PER_MEMBER)
pub const MAX_STREAMS_PER_MEMBER: usize = 5;
/// 한 연결에 쌓아 둘 신호 수 — 받는 쪽이 이만큼 밀리면 새 신호는 버린다(클라이언트 5분 재동기화가 메운다). TS는 한도 없이 쌓았다
const QUEUE: usize = 256;
const MAX_SAFE: i64 = (1 << 53) - 1;
const INTERNAL_MAX_BYTES: usize = 16 * 1024;
const INTERNAL_MAX_MEMBERS: usize = 500;

/// 프로세스 안 이벤트 버스 — 회원 id별 구독자(SSE 연결)에게 신호를 보낸다
pub struct Bus {
    subs: Mutex<HashMap<i64, Vec<(u64, mpsc::Sender<Bytes>)>>>,
    seq: AtomicU64,
}

impl Bus {
    pub fn new() -> Self {
        Bus { subs: Mutex::new(HashMap::new()), seq: AtomicU64::new(1) }
    }

    /// 새 연결 등록 — 상한을 넘으면 가장 오래된 연결의 보내는 쪽을 버려 그 응답이 끝나게 한다
    pub fn subscribe(&self, member: i64) -> (u64, mpsc::Receiver<Bytes>) {
        let (tx, rx) = mpsc::channel(QUEUE);
        let id = self.seq.fetch_add(1, Ordering::Relaxed);
        let mut subs = self.subs.lock().unwrap_or_else(|e| e.into_inner());
        let list = subs.entry(member).or_default();
        list.push((id, tx));
        while list.len() > MAX_STREAMS_PER_MEMBER {
            list.remove(0);
        }
        (id, rx)
    }

    pub fn unsubscribe(&self, member: i64, id: u64) {
        let mut subs = self.subs.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(list) = subs.get_mut(&member) {
            list.retain(|(i, _)| *i != id);
            if list.is_empty() {
                subs.remove(&member);
            }
        }
    }

    fn publish(&self, member_ids: &[i64], frame: &Bytes) {
        let subs = self.subs.lock().unwrap_or_else(|e| e.into_inner());
        for m in member_ids {
            for (_, tx) in subs.get(m).map(Vec::as_slice).unwrap_or(&[]) {
                if let Err(mpsc::error::TrySendError::Full(_)) = tx.try_send(frame.clone()) {
                    tracing::warn!(target: "EventBus", "스트림 전송 실패: 받는 쪽이 밀려 신호를 버림(회원 {m})");
                }
            }
        }
    }

    #[cfg(test)]
    pub fn count(&self, member: i64) -> usize {
        self.subs.lock().unwrap().get(&member).map_or(0, Vec::len)
    }
}

/// SSE 한 덩어리 — TS `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`
pub fn frame(event: &str, data: &Value) -> Bytes {
    Bytes::from(format!("event: {event}\ndata: {data}\n\n"))
}

pub fn emit(st: &AppState, member_ids: Vec<i64>, event: &'static str, data: Value) {
    // 0·음수·JS 안전 정수 밖 회원(없는 수신자에게 온 문의 등)은 구독자가 있을 수 없다 — TS 버스처럼 아무 일도 없게
    let member_ids: Vec<i64> = member_ids.into_iter().filter(|&id| id > 0 && id <= MAX_SAFE).collect();
    if member_ids.is_empty() {
        return;
    }
    if st.events_local() {
        st.bus.publish(&member_ids, &frame(event, &data));
        return;
    }
    let Some(token) = st.cfg.internal_token.clone() else { return };
    let body = json!({ "memberIds": member_ids, "event": { "event": event, "data": data } }).to_string();
    let uri = format!("{}{INTERNAL_PATH}", st.cfg.upstream);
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

/// 같은 컨테이너의 TS가 보낸 신호(`POST /internal/events`) — 버스가 이 프로세스에 있고, 루프백에서 맞는 비밀을 실어 온 요청만.
/// 아니면 요청을 그대로 돌려줘 앞단이 평소처럼 처리한다(TS로 넘어가 없는 경로 404 — 헤더는 프록시가 지운다).
/// 앞단의 속도 제한·IP 차단보다 먼저 돈다 — TS가 신호를 몰아 보내도 루프백 IP 버킷에 걸리지 않게
pub async fn try_internal(st: &AppState, req: Request) -> Result<Response, Request> {
    if req.method() != Method::POST || req.uri().path() != INTERNAL_PATH || !st.events_local() {
        return Err(req);
    }
    let Some(token) = st.cfg.internal_token.as_deref() else { return Err(req) };
    let loopback = req.extensions().get::<ConnectInfo<SocketAddr>>().is_some_and(|c| c.0.ip().is_loopback() || is_mapped_loopback(&c.0));
    let given = req.headers().get(TOKEN_HEADER).map(|v| v.as_bytes()).unwrap_or(b"");
    if !loopback || !same_token(given, token.as_bytes()) {
        return Err(req);
    }
    let body = match axum::body::to_bytes(req.into_body(), INTERNAL_MAX_BYTES).await {
        Ok(b) => b,
        Err(e) => {
            let too_big = std::error::Error::source(&e).is_some_and(|s| s.is::<http_body_util::LengthLimitError>());
            return Ok(if too_big { StatusCode::PAYLOAD_TOO_LARGE } else { StatusCode::BAD_REQUEST }.into_response());
        }
    };
    let Some((ids, event, data)) = serde_json::from_slice::<Value>(&body).ok().as_ref().and_then(parse_internal) else {
        return Ok(StatusCode::BAD_REQUEST.into_response());
    };
    st.bus.publish(&ids, &frame(event, &data));
    Ok(StatusCode::NO_CONTENT.into_response())
}

fn is_mapped_loopback(a: &SocketAddr) -> bool {
    matches!(a.ip(), std::net::IpAddr::V6(v6) if v6.to_ipv4_mapped().is_some_and(|v4| v4.is_loopback()))
}

/// 같은 길이일 때만 바이트를 모두 비교 (TS timingSafeEqual)
fn same_token(given: &[u8], expected: &[u8]) -> bool {
    given.len() == expected.len() && given.iter().zip(expected).fold(0u8, |acc, (a, b)| acc | (a ^ b)) == 0
}

/// JS Number.isSafeInteger(n) && n > 0 — JSON 수는 JS처럼 실수로 읽는다(1.0·1e2도 정수)
fn positive_safe_int(v: &Value) -> Option<i64> {
    let n = v.as_f64()?;
    (n.fract() == 0.0 && n > 0.0 && n <= MAX_SAFE as f64).then_some(n as i64)
}

/// TS parseInternalEvent — 받은 본문 → 보낼 대상·신호 (모양이 틀리면 None)
fn parse_internal(body: &Value) -> Option<(Vec<i64>, &'static str, Value)> {
    let o = body.as_object()?;
    let ids = o.get("memberIds")?.as_array()?;
    if ids.is_empty() || ids.len() > INTERNAL_MAX_MEMBERS {
        return None;
    }
    let ids: Vec<i64> = ids.iter().map(positive_safe_int).collect::<Option<_>>()?;
    let ev = o.get("event")?.as_object()?;
    let data = ev.get("data");
    match ev.get("event")?.as_str()? {
        "badge" => {
            let kind = data?.get("kind")?.as_str()?;
            matches!(kind, "inquiry" | "meet" | "gathering").then(|| (ids, "badge", json!({ "kind": kind })))
        }
        "meet.message" => {
            let meet_id = positive_safe_int(data?.get("meetId")?)?;
            Some((ids, "meet.message", json!({ "meetId": meet_id })))
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_internal_like_ts() {
        let ok = |v: Value| parse_internal(&v).map(|(ids, e, d)| (ids, e, d.to_string()));
        assert_eq!(ok(json!({"memberIds":[3, 1.0, 1e2], "event":{"event":"badge","data":{"kind":"meet","x":1}}})), Some((vec![3, 1, 100], "badge", r#"{"kind":"meet"}"#.into())));
        assert_eq!(ok(json!({"memberIds":[7], "event":{"event":"meet.message","data":{"meetId":12}}})), Some((vec![7], "meet.message", r#"{"meetId":12}"#.into())));
        assert_eq!(ok(json!({"memberIds":[], "event":{"event":"badge","data":{"kind":"meet"}}})), None);
        assert_eq!(ok(json!({"memberIds":[0], "event":{"event":"badge","data":{"kind":"meet"}}})), None);
        assert_eq!(ok(json!({"memberIds":[1.5], "event":{"event":"badge","data":{"kind":"meet"}}})), None);
        assert_eq!(ok(json!({"memberIds":["1"], "event":{"event":"badge","data":{"kind":"meet"}}})), None);
        assert_eq!(ok(json!({"memberIds":[9007199254740992u64], "event":{"event":"badge","data":{"kind":"meet"}}})), None);
        assert_eq!(ok(json!({"memberIds":[1], "event":{"event":"badge","data":{"kind":"photo"}}})), None);
        assert_eq!(ok(json!({"memberIds":[1], "event":{"event":"badge","data":null}})), None);
        assert_eq!(ok(json!({"memberIds":[1], "event":{"event":"meet.message","data":{"meetId":-1}}})), None);
        assert_eq!(ok(json!({"memberIds":[1], "event":{"event":"ready","data":{}}})), None);
        assert_eq!(ok(json!([1])), None);
        let many: Vec<i64> = (1..=501).collect();
        assert_eq!(ok(json!({"memberIds":many, "event":{"event":"badge","data":{"kind":"meet"}}})), None);
    }

    #[tokio::test]
    async fn bus_limits_streams_and_targets_members() {
        let bus = Bus::new();
        let mut rxs: Vec<_> = (0..6).map(|_| bus.subscribe(1)).collect();
        assert_eq!(bus.count(1), MAX_STREAMS_PER_MEMBER);
        // 가장 오래된 연결은 보내는 쪽이 버려져 끝난다
        assert!(rxs[0].1.recv().await.is_none());
        let (other_id, mut other) = bus.subscribe(2);
        bus.publish(&[1], &frame("badge", &json!({"kind":"inquiry"})));
        assert_eq!(rxs[5].1.recv().await.unwrap(), Bytes::from_static(b"event: badge\ndata: {\"kind\":\"inquiry\"}\n\n"));
        assert!(other.try_recv().is_err());
        bus.unsubscribe(2, other_id);
        assert_eq!(bus.count(2), 0);
        let (id, _) = rxs.pop().unwrap();
        bus.unsubscribe(1, id);
        assert_eq!(bus.count(1), 4);
    }

    #[test]
    fn token_compare() {
        assert!(same_token(b"abc", b"abc"));
        assert!(!same_token(b"abd", b"abc"));
        assert!(!same_token(b"ab", b"abc"));
    }
}
