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

    /// 연결(없으면 None) — 속도 제한(limits.rs)도 쓴다
    pub fn conn(&self) -> Option<ConnectionManager> {
        self.redis.clone()
    }

    fn rt_key(member_id: i64, device: &str) -> String {
        format!("rt:{member_id}:{}", if device.is_empty() { "default" } else { device })
    }

    /// 리프레시 토큰은 원문 대신 SHA-256(hex)으로 저장한다 — Redis가 새어도 토큰을 그대로 쓸 수 없게.
    /// TS도 원문·해시를 둘 다 인정하므로(token-store.ts) 섞여 있어도 된다.
    pub async fn save_refresh(&self, member_id: i64, device: &str, token: &str, ttl_ms: i64) {
        let Some(mut c) = self.conn() else { return };
        let r: redis::RedisResult<()> = redis::cmd("SET")
            .arg(Self::rt_key(member_id, device))
            .arg(sha256_hex(token))
            .arg("PX")
            .arg(ttl_ms.max(1))
            .query_async(&mut c)
            .await;
        if let Err(e) = r {
            tracing::debug!("리프레시 토큰 저장 스킵: {e}");
        }
    }

    /// 저장된 값이 원문이거나 그 해시면 true. Redis가 없거나 죽었으면 true(fail-open — TS·Spring과 같음)
    pub async fn is_valid_refresh(&self, member_id: i64, device: &str, token: &str) -> bool {
        let Some(mut c) = self.conn() else { return true };
        match c.get::<_, Option<String>>(Self::rt_key(member_id, device)).await {
            Ok(Some(v)) => v == token || v == sha256_hex(token),
            Ok(None) => false,
            Err(_) => true,
        }
    }

    pub async fn delete_refresh(&self, member_id: i64, device: &str) {
        let Some(mut c) = self.conn() else { return };
        let _: redis::RedisResult<i64> = c.del(Self::rt_key(member_id, device)).await;
    }

    /// 모든 기기의 리프레시 토큰 삭제 — keep_device가 있으면 그 기기만 남긴다(비밀번호를 바꾼 기기)
    pub async fn delete_all_refresh(&self, member_id: i64, keep_device: Option<&str>) {
        let Some(mut c) = self.conn() else { return };
        let Ok(keys) = c.keys::<_, Vec<String>>(format!("rt:{member_id}:*")).await else { return };
        let keep = keep_device.map(|d| Self::rt_key(member_id, d));
        let keys: Vec<String> = keys.into_iter().filter(|k| Some(k) != keep.as_ref()).collect();
        if !keys.is_empty() {
            let _: redis::RedisResult<i64> = c.del(keys).await;
        }
    }

    pub async fn blacklist(&self, jti: &str, ttl_ms: i64) {
        if ttl_ms <= 0 || jti.is_empty() {
            return;
        }
        let Some(mut c) = self.conn() else { return };
        let _: redis::RedisResult<()> =
            redis::cmd("SET").arg(format!("bl:{jti}")).arg("1").arg("PX").arg(ttl_ms).query_async(&mut c).await;
    }

    /// 이 회원의 지금까지 발급된 access token을 모두 무효로 — `tv:{회원}` = 지금(초). 이보다 먼저 발급된(iat < tv) 토큰은
    /// 가드가 거절한다. access token 수명만큼만 남기면 된다(그 뒤엔 어차피 만료).
    pub async fn revoke_access_tokens(&self, member_id: i64, access_ttl_ms: i64) {
        let Some(mut c) = self.conn() else { return };
        let now = chrono::Utc::now().timestamp();
        let _: redis::RedisResult<()> = redis::cmd("SET")
            .arg(format!("tv:{member_id}"))
            .arg(now)
            .arg("PX")
            .arg(access_ttl_ms.max(1000))
            .query_async(&mut c)
            .await;
    }

    /// 로그아웃한 토큰(`bl:{jti}`)이거나 일괄 무효화(`tv:{회원}`) 이전에 발급된 토큰이면 true — 명령 1번(MGET).
    /// Redis 오류는 false(fail-open, TS isBlacklisted와 같음)
    pub async fn is_revoked(&self, jti: Option<&str>, member_id: i64, iat: Option<i64>) -> bool {
        let Some(mut c) = self.conn() else { return false };
        let jti = jti.filter(|j| !j.is_empty());
        let mut cmd = redis::cmd("MGET");
        cmd.arg(format!("tv:{member_id}"));
        if let Some(j) = jti {
            cmd.arg(format!("bl:{j}"));
        }
        match cmd.query_async::<Vec<Option<String>>>(&mut c).await {
            Ok(v) => {
                let tv = v.first().cloned().flatten().and_then(|s| s.parse::<i64>().ok());
                let blacklisted = v.get(1).is_some_and(|b| b.is_some());
                blacklisted || tv.is_some_and(|tv| iat.unwrap_or(0) < tv)
            }
            Err(e) => {
                tracing::debug!("Redis 조회 실패(통과): {e}");
                false
            }
        }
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

pub fn sha256_hex(s: &str) -> String {
    use sha2::{Digest, Sha256};
    hex::encode(Sha256::digest(s.as_bytes()))
}
