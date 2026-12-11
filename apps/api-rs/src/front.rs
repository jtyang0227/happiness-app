//! 모든 요청이 지나는 앞단 — TS main.ts의 전역 처리와 같은 순서·같은 값.
//!   CORS(OPTIONS는 여기서 204) → 보안 헤더 → IP 차단(Redis) → 스캐너 차단 → 전역 속도 제한
//! 넘겨받은 응답(TS)이나 Rust 핸들러가 이미 정한 헤더는 덮지 않는다 (Express에서 핸들러가 나중에 setHeader하는 것과 같은 결과).

use axum::extract::{ConnectInfo, Request, State};
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Mutex;
use std::time::Instant;

use crate::AppState;
use crate::client_ip;
use crate::response::{ErrorCode, fail};

const CSP: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'self';";
const CORS_METHODS: &str = "GET,POST,PUT,PATCH,DELETE,OPTIONS";
const CORS_HEADERS: &str = "Authorization,Content-Type,X-Trace-Id,X-Requested-With,Accept,X-Device-Id";
const BLOCKED_AGENTS: [&str; 5] = ["sqlmap", "nikto", "nmap", "masscan", "zgrab"];

pub async fn front(State(st): State<AppState>, req: Request, next: Next) -> Response {
    // 같은 컨테이너 TS가 넘긴 실시간 신호(R8e) — 속도 제한·IP 차단 전에(루프백 버킷에 걸리지 않게). 아니면 그대로 평소 흐름
    let req = match crate::events::try_internal(&st, req).await {
        Ok(res) => return res,
        Err(req) => req,
    };
    let origin = req.headers().get(header::ORIGIN).and_then(|v| v.to_str().ok()).map(str::to_string);
    let allowed_origin = origin.filter(|o| st.cfg.cors_origins.iter().any(|a| a == o));

    // express cors: OPTIONS는 모두 preflight로 보고 204로 끝낸다 (보안 헤더보다 먼저라 그 헤더는 안 붙음)
    if req.method() == Method::OPTIONS {
        let mut res = StatusCode::NO_CONTENT.into_response();
        let h = res.headers_mut();
        cors_headers(h, allowed_origin.as_deref(), true);
        h.insert(header::CONTENT_LENGTH, HeaderValue::from_static("0"));
        // 앞단이 직접 끝낸 응답에는 axum이 붙이는 Allow가 없어야 한다(TS와 같게)
        res.extensions_mut().insert(crate::proxy::StripAllow);
        return res;
    }

    let https = req
        .headers()
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .map(|v| v.split(',').next().unwrap_or("").trim() == "https")
        .unwrap_or(false);
    let peer = req.extensions().get::<ConnectInfo<SocketAddr>>().map(|c| c.0.ip());
    let ip = client_ip::resolve(req.headers(), peer, st.cfg.client_ip_header.as_deref(), st.cfg.trusted_proxy_hops);

    let uri = req.uri().to_string();
    let ua = req.headers().get(header::USER_AGENT).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let early = guard(&st, &uri, req.uri().path().starts_with("/api/"), &ua, &ip).await;
    let mut res = match early {
        Some(mut r) => {
            r.extensions_mut().insert(crate::proxy::StripAllow);
            r
        }
        None => next.run(req).await,
    };
    let h = res.headers_mut();
    h.remove("x-powered-by");
    cors_headers(h, allowed_origin.as_deref(), false);
    security_headers(h, https);
    res
}

/// IP 차단 → 스캐너 → 속도 제한. 막히면 응답을 돌려준다.
async fn guard(st: &AppState, uri: &str, is_api: bool, ua: &str, ip: &str) -> Option<Response> {
    if st.ip_block.blocked(ip, &st.store).await {
        tracing::warn!("[IP_BLOCK] 차단된 IP 접근 - ip={ip}, URI={uri}");
        return Some(fail(ErrorCode::FORBIDDEN));
    }
    if is_api {
        let lower = ua.to_lowercase();
        if !lower.is_empty() && BLOCKED_AGENTS.iter().any(|a| lower.contains(a)) {
            tracing::warn!("[SECURITY] 차단된 User-Agent 감지 - agent: {ua}, IP: {ip}");
            return Some(fail(ErrorCode::FORBIDDEN));
        }
    }
    if !st.rate.take(ip) {
        tracing::warn!("[RATE_LIMIT] 요청 초과 - URI: {}", uri.split('?').next().unwrap_or(uri));
        return Some(fail(ErrorCode::TOO_MANY_REQUESTS));
    }
    None
}

fn set_if_absent(h: &mut HeaderMap, name: HeaderName, value: &'static str) {
    if !h.contains_key(&name) {
        h.insert(name, HeaderValue::from_static(value));
    }
}

fn cors_headers(h: &mut HeaderMap, allowed_origin: Option<&str>, preflight: bool) {
    if let Some(o) = allowed_origin {
        if !h.contains_key(header::ACCESS_CONTROL_ALLOW_ORIGIN) {
            if let Ok(v) = HeaderValue::from_str(o) {
                h.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, v);
            }
        }
    }
    // 허용 목록이 배열이면 express cors는 맞든 안 맞든 Vary: Origin
    let has_origin_vary = h
        .get_all(header::VARY)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .any(|v| v.split(',').any(|t| t.trim().eq_ignore_ascii_case("origin") || t.trim() == "*"));
    if !has_origin_vary {
        h.append(header::VARY, HeaderValue::from_static("Origin"));
    }
    set_if_absent(h, header::ACCESS_CONTROL_ALLOW_CREDENTIALS, "true");
    if preflight {
        set_if_absent(h, header::ACCESS_CONTROL_ALLOW_METHODS, CORS_METHODS);
        set_if_absent(h, header::ACCESS_CONTROL_ALLOW_HEADERS, CORS_HEADERS);
        set_if_absent(h, header::ACCESS_CONTROL_MAX_AGE, "3600");
    }
    set_if_absent(h, header::ACCESS_CONTROL_EXPOSE_HEADERS, "X-Trace-Id");
}

fn security_headers(h: &mut HeaderMap, https: bool) {
    set_if_absent(h, header::X_CONTENT_TYPE_OPTIONS, "nosniff");
    set_if_absent(h, header::X_FRAME_OPTIONS, "SAMEORIGIN");
    set_if_absent(h, header::X_XSS_PROTECTION, "0");
    set_if_absent(h, header::REFERRER_POLICY, "strict-origin-when-cross-origin");
    set_if_absent(h, header::CONTENT_SECURITY_POLICY, CSP);
    set_if_absent(h, header::CACHE_CONTROL, "no-cache, no-store, max-age=0, must-revalidate");
    set_if_absent(h, header::PRAGMA, "no-cache");
    set_if_absent(h, header::EXPIRES, "0");
    if https {
        set_if_absent(h, header::STRICT_TRANSPORT_SECURITY, "max-age=31536000 ; includeSubDomains");
    }
}

/// TS ip-block.middleware.ts — 차단된 IP는 10초, 아닌 IP는 60초 기억해 Redis 명령을 아낀다
pub struct IpBlockCache {
    inner: Mutex<(HashMap<String, Instant>, HashMap<String, Instant>)>,
}

const BLOCK_TTL: std::time::Duration = std::time::Duration::from_secs(10);
const ALLOW_TTL: std::time::Duration = std::time::Duration::from_secs(60);
const ALLOW_CACHE_MAX: usize = 10_000;

impl IpBlockCache {
    pub fn new() -> Self {
        IpBlockCache { inner: Mutex::new((HashMap::new(), HashMap::new())) }
    }

    pub async fn blocked(&self, ip: &str, store: &crate::store::Store) -> bool {
        let now = Instant::now();
        {
            let mut g = self.inner.lock().unwrap();
            let (blocked, allowed) = &mut *g;
            match blocked.get(ip) {
                Some(until) if now < *until => return true,
                Some(_) => {
                    blocked.remove(ip);
                }
                None => {}
            }
            if matches!(allowed.get(ip), Some(until) if now < *until) {
                return false;
            }
        }
        let hit = store.is_ip_blocked(ip).await;
        let mut g = self.inner.lock().unwrap();
        let (blocked, allowed) = &mut *g;
        if hit {
            blocked.insert(ip.to_string(), now + BLOCK_TTL);
            allowed.remove(ip);
        } else {
            if allowed.len() >= ALLOW_CACHE_MAX {
                allowed.clear();
            }
            allowed.insert(ip.to_string(), now + ALLOW_TTL);
        }
        hit
    }
}

/// TS rate-limit.middleware.ts (= Spring RateLimitFilter, Bucket4j greedy 리필). 인스턴스 안 메모리.
pub struct RateLimiter {
    capacity: f64,
    per_ms: f64,
    buckets: Mutex<HashMap<String, (f64, Instant)>>,
}

const MAX_KEYS: usize = 50_000;

impl RateLimiter {
    pub fn new(capacity: f64, refill_tokens: f64, refill_ms: f64) -> Self {
        let per_ms = if refill_ms > 0.0 { refill_tokens / refill_ms } else { 0.0 };
        RateLimiter { capacity, per_ms, buckets: Mutex::new(HashMap::new()) }
    }

    /// 한 개 쓸 수 있으면 true
    pub fn take(&self, key: &str) -> bool {
        if self.capacity <= 0.0 {
            return true;
        }
        let now = Instant::now();
        let mut map = self.buckets.lock().unwrap();
        if !map.contains_key(key) && map.len() >= MAX_KEYS {
            let (cap, per_ms) = (self.capacity, self.per_ms);
            map.retain(|_, (t, at)| *t + now.duration_since(*at).as_secs_f64() * 1000.0 * per_ms < cap);
            if map.len() > MAX_KEYS {
                map.clear();
            }
        }
        let b = map.entry(key.to_string()).or_insert((self.capacity, now));
        let elapsed_ms = now.duration_since(b.1).as_secs_f64() * 1000.0;
        b.0 = (b.0 + elapsed_ms * self.per_ms).min(self.capacity);
        b.1 = now;
        if b.0 >= 1.0 {
            b.0 -= 1.0;
            true
        } else {
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rate_limit_allows_capacity_then_blocks() {
        let r = RateLimiter::new(3.0, 3.0, 60_000.0);
        assert!(r.take("a") && r.take("a") && r.take("a"));
        assert!(!r.take("a"));
        assert!(r.take("b"), "다른 IP는 따로 센다");
    }

    #[test]
    fn rate_limit_disabled_when_capacity_zero() {
        let r = RateLimiter::new(0.0, 0.0, 60_000.0);
        for _ in 0..1000 {
            assert!(r.take("a"));
        }
    }

    #[test]
    fn cors_keeps_existing_and_adds_vary_once() {
        let mut h = HeaderMap::new();
        h.insert(header::VARY, HeaderValue::from_static("Origin"));
        cors_headers(&mut h, Some("http://localhost:3000"), false);
        assert_eq!(h.get_all(header::VARY).iter().count(), 1);
        assert_eq!(h.get(header::ACCESS_CONTROL_ALLOW_ORIGIN).unwrap(), "http://localhost:3000");
        let mut h2 = HeaderMap::new();
        cors_headers(&mut h2, None, true);
        assert!(h2.get(header::ACCESS_CONTROL_ALLOW_ORIGIN).is_none());
        assert_eq!(h2.get(header::ACCESS_CONTROL_MAX_AGE).unwrap(), "3600");
    }

    #[test]
    fn security_headers_do_not_override_route_values() {
        let mut h = HeaderMap::new();
        h.insert(header::CACHE_CONTROL, HeaderValue::from_static("private, no-store"));
        security_headers(&mut h, false);
        assert_eq!(h.get(header::CACHE_CONTROL).unwrap(), "private, no-store");
        assert_eq!(h.get(header::X_CONTENT_TYPE_OPTIONS).unwrap(), "nosniff");
        assert!(h.get(header::STRICT_TRANSPORT_SECURITY).is_none());
        security_headers(&mut h, true);
        assert!(h.get(header::STRICT_TRANSPORT_SECURITY).is_some());
    }
}
