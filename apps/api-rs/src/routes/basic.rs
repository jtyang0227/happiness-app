//! 작은 공통 경로(R8a) — TS health.controller.ts `/api/hello`와 canary `/api/flags` 1:1.
//! `/actuator/health`는 TS와 함께 도는 동안 TS가 답한다 — Render가 새 배포의 TS 기동을 기다린 뒤 트래픽을 넘기게(Rust가 먼저 UP을 내면 안 옮긴 경로가 잠깐 502).
//! TS 없이 도는 모드(`UPSTREAM_URL=none`, R9)에서만 아래 `health`를 Rust가 단다(main.rs).

use axum::Router;
use axum::extract::State;
use axum::http::{HeaderMap, HeaderValue, header};
use axum::response::Response;
use axum::routing::get;
use regex::Regex;
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use super::reply;
use crate::AppState;
use crate::auth;
use crate::js;
use crate::response::json_response;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/hello", get(hello))
        .route("/api/flags", get(flags))
}

/// TS health.controller.ts — 래퍼 없이 `{status:'UP', commit}`. commit은 Render가 넣는 RENDER_GIT_COMMIT 앞 7자(없거나 비면 키 없음).
/// 인증 없음(@Public)
pub async fn health() -> Response {
    let commit: String = std::env::var("RENDER_GIT_COMMIT").unwrap_or_default().chars().take(7).collect();
    let body = if commit.is_empty() { json!({ "status": "UP" }) } else { json!({ "status": "UP", "commit": commit }) };
    json_response(200, &body)
}

/// Java LocalDateTime.toString — 밀리초가 0이면 생략하고, 그때 초도 0이면 초까지 생략(UTC)
fn java_local_date_time_string(now: chrono::DateTime<chrono::Utc>) -> String {
    let iso = now.format("%Y-%m-%dT%H:%M:%S%.3f").to_string();
    let (head, ms) = iso.split_once('.').unwrap_or((&iso, "000"));
    if ms != "000" {
        return iso;
    }
    head.strip_suffix(":00").unwrap_or(head).to_string()
}

/// Spring HelloController — 인증 필요, 래퍼 없음
async fn hello(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            auth::require(&st, &headers).await?;
            Ok(json_response(
                200,
                &json!({
                    "message": "해피니스 모바일 앱 백엔드에서 Hello World!",
                    "status": "success",
                    "timestamp": java_local_date_time_string(chrono::Utc::now()),
                }),
            ))
        }
        .await,
    )
}

// ── 카나리(기능 플래그) ─────────────────────────────────────────────
// 회원 id + 플래그 이름을 해시해 0~99 칸에 넣고, 칸 번호가 비율보다 작으면 켠다(TS canary/canary.ts와 같은 칸).
// 비로그인은 100%일 때만. 비율은 환경 변수 `CANARY="플래그=비율[:id|id],…"`로 바꾸고 재시작한다.

/// 알려진 플래그와 기본 비율 — TS CANARY_FLAGS와 같은 순서·값
const CANARY_FLAGS: [(&str, u32); 1] = [("colorHunt", 100)];

struct Rule {
    percent: u32,
    /// 비율과 무관하게 항상 켜는 회원 id
    allow: HashSet<i64>,
}

static CANARY_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^([A-Za-z][A-Za-z0-9_-]*)=([0-9]{1,3})(?::([0-9|]+))?$").unwrap());

/// 플래그 이름이 `CANARY_FLAGS` 키인지 — TS는 `flag in CANARY_FLAGS`라 Object.prototype 이름도 통과하지만 쓰이지 않는다
fn known_flag(flag: &str) -> bool {
    CANARY_FLAGS.iter().any(|(f, _)| *f == flag)
        || ["constructor", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString", "toString", "valueOf"].contains(&flag)
}

fn parse_canary(raw: &str) -> (HashMap<String, Rule>, Vec<String>) {
    let mut rules = HashMap::new();
    let mut warnings = Vec::new();
    for part in raw.split(',').map(js::trim).filter(|p| !p.is_empty()) {
        let Some(c) = CANARY_RE.captures(part) else {
            warnings.push(format!("형식이 틀림: {part}"));
            continue;
        };
        let flag = &c[1];
        if !known_flag(flag) {
            warnings.push(format!("모르는 플래그: {flag}"));
            continue;
        }
        let allow = c
            .get(3)
            .map_or("", |m| m.as_str())
            .split('|')
            .filter(|s| !s.is_empty())
            .filter_map(|s| s.parse::<f64>().ok())
            .filter(|n| n.fract() == 0.0 && *n > 0.0 && *n <= 9_007_199_254_740_991.0)
            .map(|n| n as i64)
            .collect();
        let percent = c[2].parse::<u32>().unwrap_or(0).min(100);
        rules.insert(flag.to_string(), Rule { percent, allow });
    }
    (rules, warnings)
}

static CANARY: LazyLock<HashMap<String, Rule>> = LazyLock::new(|| {
    let (rules, warnings) = parse_canary(&std::env::var("CANARY").unwrap_or_default());
    for w in warnings {
        tracing::warn!("CANARY 무시: {w}");
    }
    let summary: Vec<String> =
        CANARY_FLAGS.iter().map(|(f, d)| format!("{f}={}%", rules.get(*f).map_or(*d, |r: &Rule| r.percent))).collect();
    tracing::info!("카나리 비율: {}", summary.join(", "));
    rules
});

/// 회원 하나가 플래그에서 받는 칸 번호 0~99
fn bucket_of(flag: &str, member_id: i64) -> u32 {
    let h = Sha256::digest(format!("{flag}:{member_id}").as_bytes());
    u32::from_be_bytes([h[0], h[1], h[2], h[3]]) % 100
}

fn is_on(rules: &HashMap<String, Rule>, flag: &str, default: u32, member_id: Option<i64>) -> bool {
    let (percent, allowed) = match rules.get(flag) {
        Some(r) => (r.percent, member_id.is_some_and(|id| r.allow.contains(&id))),
        None => (default, false),
    };
    if percent >= 100 {
        return true;
    }
    let Some(id) = member_id else { return false };
    allowed || bucket_of(flag, id) < percent
}

/// 공개 — 로그인했으면 그 회원 기준, 아니면 100% 플래그만 true. 래퍼 없음, 캐시 금지
async fn flags(State(st): State<AppState>, headers: HeaderMap) -> Response {
    let user = auth::resolve(&st, &headers).await;
    let mut out = Map::new();
    for (f, d) in CANARY_FLAGS {
        out.insert(f.into(), Value::from(is_on(&CANARY, f, d, user.as_ref().map(|u| u.id))));
    }
    let mut res = json_response(200, &json!({ "flags": out }));
    res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    res
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn java_time_string_drops_zero_parts() {
        let t = chrono::Utc.with_ymd_and_hms(2026, 11, 24, 7, 7, 48).unwrap();
        assert_eq!(java_local_date_time_string(t), "2026-11-24T07:07:48");
        let t = chrono::Utc.with_ymd_and_hms(2026, 11, 24, 7, 7, 0).unwrap();
        assert_eq!(java_local_date_time_string(t), "2026-11-24T07:07");
        let t = t + chrono::Duration::milliseconds(375);
        assert_eq!(java_local_date_time_string(t), "2026-11-24T07:07:00.375");
    }

    #[test]
    fn canary_env_like_ts() {
        let (r, w) = parse_canary(" colorHunt=5 , bogus=1, colorHunt=0:12|34|0|99999999999999999999 ,x");
        assert_eq!(w, vec!["모르는 플래그: bogus".to_string(), "형식이 틀림: x".to_string()]);
        let c = &r["colorHunt"];
        assert_eq!(c.percent, 0);
        assert_eq!(c.allow, HashSet::from([12, 34]));
        assert_eq!(parse_canary("colorHunt=999").0["colorHunt"].percent, 100);
        assert!(is_on(&r, "colorHunt", 100, Some(12)));
        assert!(!is_on(&r, "colorHunt", 100, Some(13)));
        assert!(!is_on(&r, "colorHunt", 100, None));
        assert!(is_on(&HashMap::new(), "colorHunt", 100, None));
    }

    #[test]
    fn bucket_matches_node_sha256() {
        // node: createHash('sha256').update(`colorHunt:${id}`).digest().readUInt32BE(0) % 100
        assert_eq!(bucket_of("colorHunt", 1), 54);
        assert_eq!(bucket_of("colorHunt", 7), 12);
        assert_eq!(bucket_of("colorHunt", 123456), 97);
    }
}
