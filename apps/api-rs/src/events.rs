//! 실시간 신호(SSE) — 예전 TS events/event-bus.service.ts (R8e).
//! SSE 연결(`GET /api/events/stream`, routes/stream.rs)과 버스를 이 프로세스가 들고, 신호는 바로 보낸다.
//! 기다리지 않고, 밀린 연결의 신호는 버리고 경고 로그만 (TS `EventBus.emit`처럼 호출한 요청에 영향 없음)

use axum::body::Bytes;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use tokio::sync::mpsc;

use crate::AppState;

/// 회원당 동시 스트림 상한(탭 여러 개) — 넘으면 가장 오래된 연결을 닫는다 (TS MAX_STREAMS_PER_MEMBER)
pub const MAX_STREAMS_PER_MEMBER: usize = 5;
/// 한 연결에 쌓아 둘 신호 수 — 받는 쪽이 이만큼 밀리면 새 신호는 버린다(클라이언트 5분 재동기화가 메운다). TS는 한도 없이 쌓았다
const QUEUE: usize = 256;
const MAX_SAFE: i64 = (1 << 53) - 1;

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
    st.bus.publish(&member_ids, &frame(event, &data));
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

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
}
