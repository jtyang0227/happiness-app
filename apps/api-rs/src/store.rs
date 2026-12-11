//! Redis — TS auth/token-store.ts와 같은 키. 없거나 죽으면 통과(fail-open), 연결·응답은 2초 안에.

use redis::AsyncCommands;
use redis::aio::{ConnectionManager, ConnectionManagerConfig};
use std::time::Duration;

#[derive(Clone)]
pub struct Store {
    redis: Option<ConnectionManager>,
}

impl Store {
    pub fn new(url: Option<&str>) -> Self {
        let redis = url.and_then(|u| {
            let client = redis::Client::open(u).map_err(|e| tracing::warn!("Redis 주소 오류: {e}")).ok()?;
            let cfg = ConnectionManagerConfig::new()
                .set_connection_timeout(Some(Duration::from_secs(2)))
                .set_response_timeout(Some(Duration::from_secs(2)))
                .set_number_of_retries(1);
            ConnectionManager::new_lazy_with_config(client, cfg)
                .map_err(|e| tracing::warn!("Redis 연결 준비 실패: {e}"))
                .ok()
        });
        Store { redis }
    }

    /// `ipblock:{ip}` 키가 있으면 true. Redis 오류는 false (Spring IpBlockFilter와 같은 fail-open)
    pub async fn is_ip_blocked(&self, ip: &str) -> bool {
        let Some(mut c) = self.redis.clone() else { return false };
        match c.exists::<_, i64>(format!("ipblock:{ip}")).await {
            Ok(n) => n > 0,
            Err(e) => {
                tracing::debug!("Redis 조회 실패(통과): {e}");
                false
            }
        }
    }
}
