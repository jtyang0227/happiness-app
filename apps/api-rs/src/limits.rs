//! TS common/shared-limit.service.ts와 같은 키(`rl:*`, `rl:fail:*`, `rl:lock:*`)·규칙 — 서버를 여러 대 띄워도(또는 TS와 섞여 있어도)
//! 같이 센다. REDIS_URL이 없거나 Redis가 실패하면 이 프로세스 메모리로 센다.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::store::Store;

const INCR_SCRIPT: &str = "local n = redis.call('INCR', KEYS[1]); if n == 1 or redis.call('PTTL', KEYS[1]) < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end; return n";

struct Entry {
    n: i64,
    exp: Instant,
}

pub struct SharedLimit {
    store: Store,
    mem: Mutex<(HashMap<String, Entry>, Instant)>,
}

fn now_plus(ms: i64) -> Instant {
    Instant::now() + Duration::from_millis(ms.max(0) as u64)
}

fn left_ms(exp: Instant) -> i64 {
    exp.saturating_duration_since(Instant::now()).as_millis() as i64
}

impl SharedLimit {
    pub fn new(store: Store) -> Self {
        Self { store, mem: Mutex::new((HashMap::new(), Instant::now())) }
    }

    /// 고정 창 — 창 안에서 limit번까지 true(첫 요청이 창을 연다)
    pub async fn allow(&self, key: &str, limit: i64, window_seconds: i64) -> bool {
        self.incr(&format!("rl:{key}"), window_seconds * 1000).await <= limit
    }

    /// 실패 1회 기록 — max번째 실패면 lock_ms 동안 잠그고 실패 수는 지운다. 잠기기까지 남은 실패 횟수(잠겼으면 0)
    pub async fn failure(&self, key: &str, max: i64, lock_ms: i64) -> i64 {
        let n = self.incr(&format!("rl:fail:{key}"), 24 * 60 * 60 * 1000).await;
        if n >= max {
            self.set(&format!("rl:lock:{key}"), lock_ms).await;
            self.del(&[format!("rl:fail:{key}")]).await;
            return 0;
        }
        max - n
    }

    /// allow 창이 닫히기까지 남은 밀리초 (TS windowRemainingMs)
    pub async fn window_remaining_ms(&self, key: &str) -> i64 {
        self.pttl(&format!("rl:{key}")).await
    }

    /// 잠겨 있으면 남은 밀리초, 아니면 0
    pub async fn locked_ms(&self, key: &str) -> i64 {
        self.pttl(&format!("rl:lock:{key}")).await
    }

    async fn pttl(&self, k: &str) -> i64 {
        if let Some(mut c) = self.store.conn() {
            match redis::cmd("PTTL").arg(&k).query_async::<i64>(&mut c).await {
                Ok(v) => return v.max(0),
                Err(e) => warn(e),
            }
        }
        self.mem_get(&k, |e| left_ms(e.exp)).unwrap_or(0)
    }

    /// 성공 — 실패 수와 잠금을 지운다
    pub async fn clear(&self, key: &str) {
        self.del(&[format!("rl:fail:{key}"), format!("rl:lock:{key}")]).await;
    }

    async fn incr(&self, key: &str, window_ms: i64) -> i64 {
        if let Some(mut c) = self.store.conn() {
            match redis::Script::new(INCR_SCRIPT).key(key).arg(window_ms.to_string()).invoke_async::<i64>(&mut c).await {
                Ok(n) => return n,
                Err(e) => warn(e),
            }
        }
        let mut g = self.mem.lock().unwrap();
        sweep(&mut g);
        let now = Instant::now();
        match g.0.get_mut(key) {
            Some(e) if e.exp > now => {
                e.n += 1;
                e.n
            }
            _ => {
                g.0.insert(key.to_string(), Entry { n: 1, exp: now_plus(window_ms) });
                1
            }
        }
    }

    async fn set(&self, key: &str, ms: i64) {
        if let Some(mut c) = self.store.conn() {
            match redis::cmd("SET").arg(key).arg("1").arg("PX").arg(ms.max(1)).query_async::<()>(&mut c).await {
                Ok(()) => return,
                Err(e) => warn(e),
            }
        }
        self.mem.lock().unwrap().0.insert(key.to_string(), Entry { n: 1, exp: now_plus(ms) });
    }

    async fn del(&self, keys: &[String]) {
        if let Some(mut c) = self.store.conn() {
            if let Err(e) = redis::cmd("DEL").arg(keys).query_async::<i64>(&mut c).await {
                warn(e);
            }
        }
        let mut g = self.mem.lock().unwrap();
        for k in keys {
            g.0.remove(k);
        }
    }

    fn mem_get<T>(&self, key: &str, f: impl Fn(&Entry) -> T) -> Option<T> {
        let mut g = self.mem.lock().unwrap();
        sweep(&mut g);
        let now = Instant::now();
        match g.0.get(key) {
            Some(e) if e.exp > now => Some(f(e)),
            Some(_) => {
                g.0.remove(key);
                None
            }
            None => None,
        }
    }
}

fn sweep(g: &mut (HashMap<String, Entry>, Instant)) {
    if g.1.elapsed() > Duration::from_secs(60) {
        g.1 = Instant::now();
        let now = Instant::now();
        g.0.retain(|_, e| e.exp > now);
    }
}

fn warn(e: redis::RedisError) {
    tracing::debug!("Redis 실패 — 메모리로 셉니다: {e}");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn memory_fallback_locks_after_max() {
        let l = SharedLimit::new(Store::new(None));
        assert_eq!(l.locked_ms("login:a").await, 0);
        assert_eq!(l.failure("login:a", 3, 60_000).await, 2);
        assert_eq!(l.failure("login:a", 3, 60_000).await, 1);
        assert_eq!(l.failure("login:a", 3, 60_000).await, 0);
        assert!(l.locked_ms("login:a").await > 59_000);
        l.clear("login:a").await;
        assert_eq!(l.locked_ms("login:a").await, 0);
        assert!(l.allow("x", 2, 60).await && l.allow("x", 2, 60).await && !l.allow("x", 2, 60).await);
    }
}
