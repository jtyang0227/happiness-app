//! 공연·전시 예매 도우미(R7b) — TS gathering.controller.ts의 GatheringTicketController 1:1
//! (서비스는 gathering-ticket.service.ts, 예매처 시각은 vendor-time.ts).
//! 예매 정보 조회·예매처 시각은 공개, 다시 묻기·좌석 메모는 로그인. 응답은 래퍼 없는 JSON.
//! 다시 묻기가 알림(`badge` 신호)을 만들므로 실시간 다리(INTERNAL_TOKEN)가 있을 때만 붙는다(main.rs).
//! 예매처 접속·자동 클릭·좌석 자동 선택은 하지 않는다 — 예매처에는 시각을 읽는 HEAD 한 번만.
//! 오픈 알림 배치(sendOpenReminders)는 `send_open_reminders` — 모임 리마인더 배치(routes/batch.rs, R8d)가 부른다.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::routing::{get, post, put};
use chrono::{Datelike, NaiveDateTime, Timelike};
use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use super::gathering::{clean, ms, notify_post_safe, notify_safe, slice300, utf16_len};
use super::{Path, db, ip_of, reply, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::java;
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::response::{ErrorCode, json_response};

const PERFORMANCE: &str = "PERFORMANCE";
const MAX_SEAT_ITEMS: usize = 5;
const ALERT_KINDS: [&str; 3] = ["DAY", "HOUR", "SOON"];
const CHECKLIST_KEYS: [&str; 6] = ["LOGIN", "VERIFY", "PAYMENT", "ROUND", "TOGETHER", "FANCLUB"];
const RESULT_STATES: [&str; 3] = ["GOT", "FAILED", "WAITING"];

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/gatherings/{id}/ticket", get(summary))
        .route("/api/gatherings/{id}/ticket/vendor-time", get(vendor_time))
        .route("/api/gatherings/{id}/ticket/nudge", post(nudge))
        .route("/api/gatherings/{id}/seat-plan", put(save_plan))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn bad(message: &str) -> AppError {
    AppError::status(400, message)
}

/// TS `throw new Error('Cannot deserialize …')` → 400 C002
fn cannot() -> AppError {
    AppError::of(ErrorCode::INVALID_INPUT)
}

#[derive(sqlx::FromRow)]
struct Gathering {
    id: i64,
    created_by: i64,
    category: Option<String>,
    title: String,
    ticket_vendor: Option<String>,
    ticket_url: Option<String>,
}

/// 없으면 404, 공연·전시가 아니어도 404
async fn load(db: &sqlx::PgPool, id: i64) -> AppResult<Gathering> {
    let g: Option<Gathering> = sqlx::query_as("SELECT id, created_by, category, title, ticket_vendor, ticket_url FROM gatherings WHERE id = $1")
        .bind(id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?;
    let g = g.ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))?;
    if g.category.as_deref() != Some(PERFORMANCE) {
        return Err(AppError::status(404, "공연·전시 모임이 아닙니다."));
    }
    Ok(g)
}

/// 참여·대기자 또는 만든 사람인지
async fn can_plan(db: &sqlx::PgPool, g: &Gathering, member_id: i64) -> AppResult<bool> {
    if g.created_by == member_id {
        return Ok(true);
    }
    sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM gathering_participants WHERE gathering_id = $1 AND member_id = $2 AND status IN ('PARTICIPATING', 'WAITING'))",
    )
    .bind(g.id)
    .bind(member_id)
    .fetch_one(db)
    .await
    .map_err(sql_err)
}

// ---------- items_json (좌석 메모·알림 시점·준비·결과·회차·가격대를 한 칸에) ----------

#[derive(Clone)]
struct SeatResult {
    state: &'static str,
    zone: Option<String>,
    /// JS number 그대로(저장된 값이 정수가 아니어도 그대로 돌려준다)
    count: Option<Value>,
}

#[derive(Clone, Default)]
struct Plan {
    items: Vec<(String, Option<String>)>,
    /// None = 설정한 적 없음(기본 모두 켬)
    alerts: Option<Vec<&'static str>>,
    checklist: Vec<&'static str>,
    result: Option<SeatResult>,
    round: Option<String>,
    price: Option<String>,
}

fn pick(keys: &[&'static str], arr: &[Value]) -> Vec<&'static str> {
    keys.iter().copied().filter(|k| arr.iter().any(|x| x.as_str() == Some(k))).collect()
}

/// TS readPlanJson — 예전 형식은 우선순위 배열, 이후는 `{items, alerts, checklist, result, round, price}`. 못 읽으면 빈 값
fn read_plan(json: Option<&str>) -> Plan {
    let Some(text) = json.filter(|t| !t.is_empty()) else { return Plan::default() };
    let Ok(v) = serde_json::from_str::<Value>(text) else { return Plan::default() };
    // 원시값·null은 속성이 없다(undefined)
    let obj = v.as_object();
    let raw: &[Value] = match &v {
        Value::Array(a) => a,
        _ => obj.and_then(|o| o.get("items")).and_then(Value::as_array).map_or(&[], Vec::as_slice),
    };
    let items = raw
        .iter()
        .filter_map(|x| {
            let o = x.as_object()?;
            let zone = o.get("zone")?.as_str()?.to_string();
            Some((zone, o.get("note").and_then(Value::as_str).map(str::to_string)))
        })
        .collect();
    let arr = |k: &str| obj.and_then(|o| o.get(k)).and_then(Value::as_array);
    let alerts = arr("alerts").map(|a| pick(&ALERT_KINDS, a));
    let checklist = arr("checklist").map_or_else(Vec::new, |a| pick(&CHECKLIST_KEYS, a));
    let result = obj.and_then(|o| o.get("result")).and_then(Value::as_object).and_then(|r| {
        let state = RESULT_STATES.iter().copied().find(|s| r.get("state").and_then(Value::as_str) == Some(s))?;
        Some(SeatResult {
            state,
            zone: r.get("zone").and_then(Value::as_str).map(str::to_string),
            count: r.get("count").filter(|c| c.is_number()).cloned(),
        })
    });
    let text_of = |k: &str| obj.and_then(|o| o.get(k)).and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
    Plan { items, alerts, checklist, result, round: text_of("round"), price: text_of("price") }
}

fn items_value(items: &[(String, Option<String>)]) -> Value {
    Value::Array(
        items
            .iter()
            .map(|(zone, note)| {
                let mut o = Map::new();
                o.insert("zone".into(), Value::from(zone.clone()));
                o.insert("note".into(), note.clone().map_or(Value::Null, Value::from));
                Value::Object(o)
            })
            .collect(),
    )
}

fn result_value(r: &Option<SeatResult>) -> Value {
    let Some(r) = r else { return Value::Null };
    let mut o = Map::new();
    o.insert("state".into(), Value::from(r.state));
    o.insert("zone".into(), r.zone.clone().map_or(Value::Null, Value::from));
    o.insert("count".into(), r.count.clone().unwrap_or(Value::Null));
    Value::Object(o)
}

fn strs(v: &[&'static str]) -> Value {
    Value::Array(v.iter().map(|s| Value::from(*s)).collect())
}

fn opt(v: &Option<String>) -> Value {
    v.clone().map_or(Value::Null, Value::from)
}

/// TS writePlanJson — 새 칸이 하나도 없으면 예전 형식(배열) 그대로
fn write_plan(p: &Plan) -> String {
    if p.alerts.is_none() && p.checklist.is_empty() && p.result.is_none() && p.round.is_none() && p.price.is_none() {
        return java::json_stringify(&items_value(&p.items));
    }
    let mut o = Map::new();
    o.insert("items".into(), items_value(&p.items));
    o.insert("alerts".into(), p.alerts.as_deref().map_or(Value::Null, strs));
    o.insert("checklist".into(), strs(&p.checklist));
    o.insert("result".into(), result_value(&p.result));
    o.insert("round".into(), opt(&p.round));
    o.insert("price".into(), opt(&p.price));
    java::json_stringify(&Value::Object(o))
}

#[derive(sqlx::FromRow, Clone)]
struct PlanRow {
    member_id: i64,
    view_mode: Option<String>,
    items_json: Option<String>,
    together_count: Option<i32>,
    shared: Option<bool>,
    booked: Option<bool>,
    updated_at: NaiveDateTime,
}

/// TS planBody — 메모가 없으면 기본값
fn plan_body(p: Option<&PlanRow>) -> Value {
    let plan = read_plan(p.and_then(|p| p.items_json.as_deref()));
    let mut o = Map::new();
    o.insert("viewMode".into(), Value::from(p.and_then(|p| p.view_mode.clone()).unwrap_or_else(|| "SEATED".into())));
    o.insert("items".into(), items_value(&plan.items));
    o.insert("alerts".into(), strs(plan.alerts.as_deref().unwrap_or(&ALERT_KINDS)));
    o.insert("checklist".into(), strs(&plan.checklist));
    o.insert("result".into(), result_value(&plan.result));
    o.insert("round".into(), opt(&plan.round));
    o.insert("price".into(), opt(&plan.price));
    o.insert("togetherCount".into(), Value::from(p.and_then(|p| p.together_count).unwrap_or(1)));
    o.insert("shared".into(), Value::Bool(p.and_then(|p| p.shared) == Some(true)));
    o.insert("booked".into(), Value::Bool(p.and_then(|p| p.booked) == Some(true)));
    o.insert("updatedAt".into(), p.map_or(Value::Null, |p| Value::from(local_naive(ms(p.updated_at)))));
    Value::Object(o)
}

// ---------- 예매처 시각 (vendor-time.ts) ----------

const VENDOR_HOSTS: [&str; 5] = ["melon.com", "ticketlink.co.kr", "interpark.com", "nol.com", "yes24.com"];
const VENDOR_CACHE: Duration = Duration::from_secs(30);
const VENDOR_TIMEOUT_MS: i64 = 2000;

/// 허용 목록에 있는 http/https 주소(기본 포트 또는 80·443)면 호스트(소문자), 아니면 None
pub(crate) fn allowed_vendor_host(url: Option<&str>) -> Option<String> {
    let u = reqwest::Url::parse(url.filter(|u| !u.is_empty())?).ok()?;
    if u.scheme() != "https" && u.scheme() != "http" {
        return None;
    }
    if u.port().is_some_and(|p| p != 443 && p != 80) {
        return None;
    }
    let host = u.host_str()?.to_lowercase();
    VENDOR_HOSTS.iter().any(|h| host == *h || host.ends_with(&format!(".{h}"))).then_some(host)
}

/// TS offsetFromDate — Date 헤더(초 단위)에 평균 0.5초를 더하고 왕복의 가운데와 비교, JS Math.round
fn offset_from_date(date: Option<&str>, t0: i64, t1: i64) -> Option<f64> {
    // JS Date.parse처럼 요일은 보지 않는다(chrono는 요일이 날짜와 다르면 거부)
    let date = date?.trim();
    let date = date.split_once(',').map_or(date, |(_, rest)| rest.trim());
    let vendor = chrono::DateTime::parse_from_rfc2822(date).ok()?.timestamp_millis();
    if t1 - t0 > VENDOR_TIMEOUT_MS {
        return None;
    }
    Some((vendor as f64 + 500.0 - (t0 + t1) as f64 / 2.0 + 0.5).floor())
}

fn vendor_value(available: bool, host: Option<&str>, offset: Option<f64>) -> Value {
    let mut o = Map::new();
    o.insert("available".into(), Value::Bool(available));
    o.insert("host".into(), host.map_or(Value::Null, Value::from));
    o.insert("offsetMs".into(), offset.map_or(Value::Null, js::num));
    Value::Object(o)
}

static VENDOR_CACHE_MAP: LazyLock<Mutex<HashMap<String, (Instant, Value)>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

/// 같은 호스트는 30초 동안 다시 묻지 않는다(실패도 기억 — 예매처에 부담을 주지 않게)
async fn read_vendor_time(st: &AppState, url: Option<&str>) -> Value {
    let Some(host) = allowed_vendor_host(url) else { return vendor_value(false, None, None) };
    if let Some((at, v)) = VENDOR_CACHE_MAP.lock().map_or(None, |m| m.get(&host).cloned())
        && at.elapsed() < VENDOR_CACHE
    {
        return v;
    }
    let t0 = chrono::Utc::now().timestamp_millis();
    let res = st
        .outbound
        .head(format!("https://{host}/"))
        .timeout(Duration::from_millis(VENDOR_TIMEOUT_MS as u64))
        .send()
        .await;
    let t1 = chrono::Utc::now().timestamp_millis();
    let offset = res
        .ok()
        .and_then(|r| offset_from_date(r.headers().get("date").and_then(|d| d.to_str().ok()), t0, t1));
    let value = vendor_value(offset.is_some(), Some(&host), offset);
    if let Ok(mut m) = VENDOR_CACHE_MAP.lock() {
        m.insert(host, (Instant::now(), value.clone()));
    }
    value
}

// ---------- 처리기 ----------

/// GET /api/gatherings/{id}/ticket — 공개, 로그인이면 내 메모 포함. 다른 사람 메모 원문·이름은 내보내지 않는다
async fn summary(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let me = auth::resolve(&st, &headers).await.map(|u| u.id);
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = load(db, id).await?;
            let phases: Vec<(i64, String, NaiveDateTime)> = sqlx::query_as(
                "SELECT id, name, opens_at FROM gathering_ticket_phases WHERE gathering_id = $1 ORDER BY sort_order ASC, id ASC",
            )
            .bind(g.id)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
            let plans: Vec<PlanRow> = sqlx::query_as(
                "SELECT member_id, view_mode, items_json, together_count, shared, booked, updated_at FROM gathering_seat_plans WHERE gathering_id = $1",
            )
            .bind(g.id)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
            let parts: Vec<(i64, String)> = sqlx::query_as(
                "SELECT member_id, status FROM gathering_participants WHERE gathering_id = $1 AND status IN ('PARTICIPATING', 'WAITING')",
            )
            .bind(g.id)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
            let participants: HashSet<i64> = parts.iter().filter(|p| p.1 == "PARTICIPATING").map(|p| p.0).collect();
            let mut members: HashSet<i64> = parts.iter().map(|p| p.0).collect();
            members.insert(g.created_by);
            let t = crate::time::wall_clock_now();
            let phases: Vec<(i64, String, NaiveDateTime)> = phases.into_iter().map(|(i, n, at)| (i, n, ms(at))).collect();
            let next = phases.iter().find(|p| p.2 > t).map(|p| p.0);
            let parsed: Vec<Plan> = plans.iter().map(|p| read_plan(p.items_json.as_deref())).collect();
            // 공유한 사람의 1순위 구역 — 처음 나온 순서를 지키고 나중에 정렬(JS Map + 안정 정렬)
            let mut demand: Vec<(String, i64)> = Vec::new();
            for (p, plan) in plans.iter().zip(&parsed) {
                if p.shared != Some(true) {
                    continue;
                }
                let Some((zone, _)) = plan.items.first() else { continue };
                match demand.iter_mut().find(|d| &d.0 == zone) {
                    Some(d) => d.1 += 1,
                    None => demand.push((zone.clone(), 1)),
                }
            }
            demand.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| js::locale_compare(&a.0, &b.0)));
            // 예매 결과 — 수는 모두, 이름·구역은 공유를 켠 사람만
            let (mut got, mut failed, mut waiting) = (0, 0, 0);
            let mut shared_results: Vec<(i64, SeatResult)> = Vec::new();
            for (p, plan) in plans.iter().zip(&parsed) {
                if !members.contains(&p.member_id) {
                    continue;
                }
                let Some(r) = &plan.result else { continue };
                match r.state {
                    "GOT" => got += 1,
                    "FAILED" => failed += 1,
                    _ => waiting += 1,
                }
                if p.shared == Some(true) {
                    shared_results.push((p.member_id, r.clone()));
                }
            }
            let names: HashMap<i64, String> = if shared_results.is_empty() {
                HashMap::new()
            } else {
                let ids: Vec<i64> = shared_results.iter().map(|x| x.0).collect();
                sqlx::query_as::<_, (i64, String)>("SELECT id, name FROM members WHERE id = ANY($1)")
                    .bind(&ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?
                    .into_iter()
                    .collect()
            };
            let order = |s: &str| match s {
                "GOT" => 0,
                "WAITING" => 1,
                _ => 2,
            };
            let mut results: Vec<(String, bool, SeatResult)> = shared_results
                .into_iter()
                .map(|(m, r)| (names.get(&m).cloned().unwrap_or_else(|| "참여자".into()), me == Some(m), r))
                .collect();
            results.sort_by(|a, b| {
                order(a.2.state)
                    .cmp(&order(b.2.state))
                    .then_with(|| js::locale_compare(a.2.zone.as_deref().unwrap_or(""), b.2.zone.as_deref().unwrap_or("")))
                    .then_with(|| js::locale_compare(&a.0, &b.0))
            });
            // undefined(로그인 안 했거나 참여자가 아님) / null(메모 없음) / 메모
            let mine: Option<Option<&PlanRow>> = match me {
                Some(m) if can_plan(db, &g, m).await? => Some(plans.iter().find(|p| p.member_id == m)),
                _ => None,
            };
            let mut o = Map::new();
            o.insert("gatheringId".into(), Value::from(g.id));
            o.insert("serverNow".into(), Value::from(local_naive(t)));
            o.insert("vendor".into(), opt(&g.ticket_vendor));
            o.insert("url".into(), opt(&g.ticket_url));
            o.insert(
                "phases".into(),
                Value::Array(
                    phases
                        .iter()
                        .map(|(id, name, at)| {
                            let mut p = Map::new();
                            p.insert("id".into(), Value::from(*id));
                            p.insert("name".into(), Value::from(name.clone()));
                            p.insert("opensAt".into(), Value::from(local_naive(*at)));
                            p.insert("passed".into(), Value::Bool(*at <= t));
                            Value::Object(p)
                        })
                        .collect(),
                ),
            );
            o.insert("nextPhaseId".into(), next.map_or(Value::Null, Value::from));
            o.insert(
                "bookedCount".into(),
                Value::from(plans.iter().filter(|p| p.booked == Some(true) && participants.contains(&p.member_id)).count()),
            );
            o.insert("participantCount".into(), Value::from(participants.len()));
            o.insert(
                "zoneDemand".into(),
                Value::Array(
                    demand
                        .into_iter()
                        .map(|(zone, count)| {
                            let mut d = Map::new();
                            d.insert("zone".into(), Value::from(zone));
                            d.insert("count".into(), Value::from(count));
                            Value::Object(d)
                        })
                        .collect(),
                ),
            );
            let mut counts = Map::new();
            counts.insert("got".into(), Value::from(got));
            counts.insert("failed".into(), Value::from(failed));
            counts.insert("waiting".into(), Value::from(waiting));
            o.insert("resultCounts".into(), Value::Object(counts));
            o.insert(
                "results".into(),
                Value::Array(
                    results
                        .into_iter()
                        .map(|(name, mine, r)| {
                            let mut x = Map::new();
                            x.insert("name".into(), Value::from(name));
                            x.insert("mine".into(), Value::Bool(mine));
                            if let Value::Object(rv) = result_value(&Some(r)) {
                                x.extend(rv);
                            }
                            Value::Object(x)
                        })
                        .collect(),
                ),
            );
            o.insert("memberCount".into(), Value::from(members.len()));
            o.insert(
                "plannedCount".into(),
                Value::from(plans.iter().zip(&parsed).filter(|(p, plan)| members.contains(&p.member_id) && !plan.items.is_empty()).count()),
            );
            o.insert("canNudge".into(), Value::Bool(me == Some(g.created_by)));
            o.insert("canPlan".into(), Value::Bool(mine.is_some()));
            o.insert("myPlan".into(), mine.map_or(Value::Null, plan_body));
            Ok(json_response(200, &Value::Object(o)))
        }
        .await,
    )
}

/// GET /api/gatherings/{id}/ticket/vendor-time — 공개. IP당 분당 30번(경로 id 검사 뒤, 모임 조회 전)
async fn vendor_time(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, false).await?;
            let id = parse_id(&raw_id)?;
            let ip = ip_of(&st, &p.headers, p.peer);
            if !st.limits.allow(&format!("vendor-time:{ip}"), 30, 60).await {
                return Err(AppError::status(429, "잠시 후 다시 시도해 주세요."));
            }
            let g = load(db(&st)?, id).await?;
            Ok(json_response(200, &read_vendor_time(&st, g.ticket_url.as_deref()).await))
        }
        .await,
    )
}

/// POST /api/gatherings/{id}/ticket/nudge — 만든 사람만. PLAN = 1순위를 안 적은 사람, RESULT = 결과를 안 적은 사람에게 알림.
/// 같은 모임·종류는 6시간에 한 번(보낼 사람이 없으면 세지 않는다)
async fn nudge(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let kind = match p.body.get("kind") {
                Some(Value::String(s)) => js::trim(s).to_uppercase(),
                _ => String::new(),
            };
            let db = db(&st)?;
            let g = load(db, id).await?;
            if g.created_by != user.id {
                return Err(AppError::status(403, "모임을 만든 사람만 다시 물어볼 수 있습니다."));
            }
            if kind != "PLAN" && kind != "RESULT" {
                return Err(bad("kind는 PLAN 또는 RESULT여야 합니다."));
            }
            let plans: Vec<(i64, Option<String>)> =
                sqlx::query_as("SELECT member_id, items_json FROM gathering_seat_plans WHERE gathering_id = $1")
                    .bind(g.id)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            let parts: Vec<i64> = sqlx::query_scalar(
                "SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status IN ('PARTICIPATING', 'WAITING')",
            )
            .bind(g.id)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
            let by_member: HashMap<i64, Plan> = plans.into_iter().map(|(m, j)| (m, read_plan(j.as_deref()))).collect();
            let mut seen = HashSet::new();
            let targets: Vec<i64> = parts
                .into_iter()
                .filter(|m| seen.insert(*m) && *m != g.created_by)
                .filter(|m| match by_member.get(m) {
                    None => true,
                    Some(p) if kind == "PLAN" => p.items.is_empty(),
                    Some(p) => p.result.is_none(),
                })
                .collect();
            let mut out = Map::new();
            if targets.is_empty() {
                out.insert("sent".into(), Value::from(0));
                return Ok(json_response(200, &Value::Object(out)));
            }
            if !st.limits.allow(&format!("ticket-nudge:{}:{kind}", g.id), 1, 6 * 3600).await {
                return Err(AppError::status(429, "조금 전에 이미 물어봤어요. 6시간 뒤에 다시 물어볼 수 있어요."));
            }
            let (kind_type, message) = if kind == "PLAN" {
                ("TICKET_PLAN_NUDGE", format!("'{}' 좌석 1순위를 적어 주세요. 모임원과 노리는 구역을 맞출 수 있어요.", g.title))
            } else {
                ("TICKET_RESULT_NUDGE", format!("'{}' 예매 결과를 알려 주세요. 됐어요·취소표 대기·실패 중에서 골라요.", g.title))
            };
            let message = slice300(message);
            for m in &targets {
                notify_safe(&st, db, *m, g.id, kind_type, &message).await;
            }
            tracing::info!("[TICKET] 다시 묻기 {kind} gathering={} {}명", g.id, targets.len());
            out.insert("sent".into(), Value::from(targets.len()));
            Ok(json_response(200, &Value::Object(out)))
        }
        .await,
    )
}

/// TS readResult — null = 지우기, 객체가 아니면 400 C002, 됐어요만 구역·매수
fn read_result(v: &Value) -> AppResult<Option<SeatResult>> {
    let o = match v {
        Value::Null => return Ok(None),
        Value::Object(o) => o,
        _ => return Err(cannot()),
    };
    let raw = java::json_string(o.get("state"))?.unwrap_or_default();
    let upper = js::trim(&raw).to_uppercase();
    let Some(state) = RESULT_STATES.iter().copied().find(|s| *s == upper) else {
        return Err(bad("결과는 됐어요·실패·취소표 기다려요 중에서 골라 주세요."));
    };
    if state != "GOT" {
        return Ok(Some(SeatResult { state, zone: None, count: None }));
    }
    let zone = java::json_string(o.get("zone"))?.map(|z| clean(&z)).filter(|z| !z.is_empty());
    if zone.as_deref().is_some_and(|z| utf16_len(z) > 40) {
        return Err(bad("구역은 40자 이하로 적어 주세요."));
    }
    let count = java::json_int(o.get("count"))?;
    if count.is_some_and(|c| !(1.0..=10.0).contains(&c)) {
        return Err(bad("매수는 1~10장이어야 합니다."));
    }
    Ok(Some(SeatResult { state, zone, count: count.map(js::num) }))
}

/// `[…]`가 아니거나 모르는 값이 있으면 400(문구는 칸마다)
fn read_keys(v: Option<&Value>, keys: &[&'static str], message: &str) -> AppResult<Option<Vec<&'static str>>> {
    match v {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Array(a)) if a.iter().all(|x| x.as_str().is_some_and(|s| keys.contains(&s))) => Ok(Some(pick(keys, a))),
        Some(_) => Err(bad(message)),
    }
}

/// PUT /api/gatherings/{id}/seat-plan — 보낸 칸만 바꾼다. 참여·대기자와 만든 사람만
async fn save_plan(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let b: &Json = &p.body;
            let db = db(&st)?;
            let g = load(db, id).await?;
            if !can_plan(db, &g, user.id).await? {
                return Err(AppError::status(403, "모임 참여자만 좌석 우선순위를 적을 수 있습니다."));
            }
            let before: Option<String> = sqlx::query_scalar::<_, Option<String>>(
                "SELECT items_json FROM gathering_seat_plans WHERE gathering_id = $1 AND member_id = $2",
            )
            .bind(g.id)
            .bind(user.id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?
            .flatten();
            let mut next = read_plan(before.as_deref());
            let mut json_changed = false;
            let mut view_mode: Option<String> = None;
            if let Some(mode) = java::json_string(b.get("viewMode"))? {
                let m = js::trim(&mode).to_uppercase();
                if m != "SEATED" && m != "STANDING" {
                    return Err(bad("관람 방식은 지정석 또는 스탠딩만 고를 수 있습니다."));
                }
                view_mode = Some(m);
            }
            match b.get("items") {
                None | Some(Value::Null) => {}
                Some(Value::Array(a)) => {
                    let mut items = Vec::new();
                    for x in a {
                        let o = x.as_object();
                        let zone = clean(&java::json_string(o.and_then(|o| o.get("zone")))?.unwrap_or_default());
                        if zone.is_empty() {
                            continue; // 빈 줄은 버린다
                        }
                        if utf16_len(&zone) > 40 {
                            return Err(bad("구역은 40자 이하로 적어 주세요."));
                        }
                        let note = java::json_string(o.and_then(|o| o.get("note")))?.map(|n| clean(&n)).filter(|n| !n.is_empty());
                        if note.as_deref().is_some_and(|n| utf16_len(n) > 60) {
                            return Err(bad("메모는 60자 이하로 적어 주세요."));
                        }
                        items.push((zone, note));
                    }
                    if items.len() > MAX_SEAT_ITEMS {
                        return Err(bad(&format!("우선순위는 {MAX_SEAT_ITEMS}개까지 적을 수 있습니다.")));
                    }
                    next.items = items;
                    json_changed = true;
                }
                Some(_) => return Err(cannot()),
            }
            if let Some(alerts) =
                read_keys(b.get("alerts"), &ALERT_KINDS, "알림 시점은 DAY(하루 전)·HOUR(1시간 전)·SOON(10분 전) 중에서 고를 수 있습니다.")?
            {
                next.alerts = Some(alerts);
                json_changed = true;
            }
            if let Some(checklist) = read_keys(b.get("checklist"), &CHECKLIST_KEYS, "준비 항목을 다시 골라 주세요.")? {
                next.checklist = checklist;
                json_changed = true;
            }
            // 회차·가격대 메모 — null·빈 값 = 지우기
            for (key, label) in [("round", "회차"), ("price", "가격대")] {
                let Some(raw) = b.get(key) else { continue };
                let v = java::json_string(Some(raw))?.map(|s| clean(&s)).filter(|s| !s.is_empty());
                if v.as_deref().is_some_and(|s| utf16_len(s) > 40) {
                    return Err(bad(&format!("{label} 메모는 40자 이하로 적어 주세요.")));
                }
                if key == "round" { next.round = v } else { next.price = v }
                json_changed = true;
            }
            let mut result_booked: Option<bool> = None;
            if let Some(r) = b.get("result") {
                next.result = read_result(r)?;
                result_booked = Some(next.result.as_ref().is_some_and(|r| r.state == "GOT"));
                json_changed = true;
            }
            let items_json = json_changed.then(|| write_plan(&next));
            let together = java::json_int(b.get("togetherCount"))?;
            if together.is_some_and(|t| !(1.0..=10.0).contains(&t)) {
                return Err(bad("같이 앉을 인원은 1~10명이어야 합니다."));
            }
            let shared = java::json_bool(b.get("shared"))?;
            let mut booked = java::json_bool(b.get("booked"))?;
            // 결과를 적으면 "예매했어요"도 같이 맞춘다(됐어요 = 예매함)
            if result_booked.is_some() {
                booked = result_booked;
            }
            let saved: PlanRow = sqlx::query_as(
                "INSERT INTO gathering_seat_plans (gathering_id, member_id, view_mode, items_json, together_count, shared, booked, updated_at) \
                 VALUES ($1, $2, COALESCE($3, 'SEATED'), COALESCE($4, '[]'), COALESCE($5, 1), COALESCE($6, false), COALESCE($7, false), $8) \
                 ON CONFLICT (gathering_id, member_id) DO UPDATE SET \
                 view_mode = COALESCE($3, gathering_seat_plans.view_mode), items_json = COALESCE($4, gathering_seat_plans.items_json), \
                 together_count = COALESCE($5, gathering_seat_plans.together_count), shared = COALESCE($6, gathering_seat_plans.shared), \
                 booked = COALESCE($7, gathering_seat_plans.booked), updated_at = $8 \
                 RETURNING member_id, view_mode, items_json, together_count, shared, booked, updated_at",
            )
            .bind(g.id)
            .bind(user.id)
            .bind(view_mode)
            .bind(items_json)
            .bind(together.map(|t| t as i32))
            .bind(shared)
            .bind(booked)
            .bind(now_ms())
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            Ok(json_response(200, &plan_body(Some(&saved))))
        }
        .await,
    )
}

/// 알림 시점 → 알림 종류
fn alert_type(kind: &str) -> &'static str {
    match kind {
        "DAY" => "TICKET_OPEN_DAY",
        "HOUR" => "TICKET_OPEN_HOUR",
        _ => "TICKET_OPEN_SOON",
    }
}

/// TS GatheringTicketService.sendOpenReminders(5분 배치, R8d) — 단계별 오픈 하루 전(24h~1h)·1시간 전(1h~10m)·곧(10m 안).
/// 같은 단계·같은 종류·같은 회원은 한 번만(related_post_id = 단계 id), 회원이 고른 알림 시점만(설정한 적 없으면 모두)
pub(super) async fn send_open_reminders(st: &AppState, db: &sqlx::PgPool) -> AppResult<i64> {
    const MINUTE_MS: i64 = 60_000;
    const HOUR_MS: i64 = 60 * MINUTE_MS;
    let t = crate::time::wall_clock_now();
    let phases: Vec<(i64, i64, String, NaiveDateTime)> = sqlx::query_as(
        "SELECT id, gathering_id, name, opens_at FROM gathering_ticket_phases WHERE opens_at > $1 AND opens_at <= $2 ORDER BY opens_at ASC",
    )
    .bind(t)
    .bind(t + chrono::Duration::milliseconds(24 * HOUR_MS))
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    if phases.is_empty() {
        return Ok(0);
    }
    let mut gids: Vec<i64> = Vec::new();
    for p in &phases {
        if !gids.contains(&p.1) {
            gids.push(p.1);
        }
    }
    let gs: Vec<(i64, String, i64, Option<String>)> = sqlx::query_as(
        "SELECT id, title, created_by, ticket_vendor FROM gatherings WHERE id = ANY($1) AND category = 'PERFORMANCE' AND status <> 'ENDED'",
    )
    .bind(&gids)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let g_ids: Vec<i64> = gs.iter().map(|g| g.0).collect();
    let by_id: HashMap<i64, &(i64, String, i64, Option<String>)> = gs.iter().map(|g| (g.0, g)).collect();
    let parts: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT gathering_id, member_id FROM gathering_participants WHERE gathering_id = ANY($1) AND status IN ('PARTICIPATING', 'WAITING') ORDER BY id ASC",
    )
    .bind(&g_ids)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let phase_ids: Vec<i64> = phases.iter().map(|p| p.0).collect();
    let sent: HashSet<(String, i64, i64)> = sqlx::query_as::<_, (String, Option<i64>, i64)>(
        "SELECT type, related_post_id, member_id FROM gathering_notifications \
         WHERE related_post_id = ANY($1) AND type IN ('TICKET_OPEN_DAY', 'TICKET_OPEN_HOUR', 'TICKET_OPEN_SOON')",
    )
    .bind(&phase_ids)
    .fetch_all(db)
    .await
    .map_err(sql_err)?
    .into_iter()
    .filter_map(|(kind, phase, m)| Some((kind, phase?, m)))
    .collect();
    // 회원이 고른 알림 시점(메모가 없거나 설정한 적 없으면 모두 켬)
    let plans: Vec<(i64, i64, Option<String>)> =
        sqlx::query_as("SELECT gathering_id, member_id, items_json FROM gathering_seat_plans WHERE gathering_id = ANY($1)")
            .bind(&g_ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
    let wants: HashMap<(i64, i64), HashSet<&'static str>> = plans
        .iter()
        .map(|(g, m, json)| {
            let alerts = read_plan(json.as_deref()).alerts.unwrap_or_else(|| ALERT_KINDS.to_vec());
            ((*g, *m), alerts.into_iter().map(alert_type).collect())
        })
        .collect();
    let mut n = 0i64;
    for (phase_id, gathering_id, name, opens_at) in &phases {
        let Some(g) = by_id.get(gathering_id) else { continue };
        let opens = ms(*opens_at);
        let left = (opens - t).num_milliseconds();
        let kind = if left <= 10 * MINUTE_MS {
            "TICKET_OPEN_SOON"
        } else if left <= HOUR_MS {
            "TICKET_OPEN_HOUR"
        } else {
            "TICKET_OPEN_DAY"
        };
        let hh = format!("{:02}:{:02}", opens.hour(), opens.minute());
        let when = match kind {
            "TICKET_OPEN_SOON" => format!("곧({hh})"),
            "TICKET_OPEN_HOUR" => format!("1시간 안에({hh})"),
            _ => format!("{}월 {}일 {hh}에", opens.month(), opens.day()),
        };
        let vendor = g.3.as_deref().filter(|v| !v.is_empty()).map_or(String::new(), |v| format!(" · {v}"));
        let message = slice300(format!("'{}' {name} 예매가 {when} 열려요{vendor}. 예매처에서 직접 골라 주세요.", g.1));
        // 만든 사람 먼저, 그다음 참여·대기자(참여 기록 id 순) — 같은 회원은 한 번
        let mut targets: Vec<i64> = vec![g.2];
        for &(pg, m) in &parts {
            if pg == g.0 && !targets.contains(&m) {
                targets.push(m);
            }
        }
        for m in targets {
            if sent.contains(&(kind.to_string(), *phase_id, m)) {
                continue;
            }
            if let Some(want) = wants.get(&(g.0, m))
                && !want.contains(kind)
            {
                continue;
            }
            notify_post_safe(st, db, m, g.0, kind, &message, Some(*phase_id)).await;
            n += 1;
        }
    }
    if n > 0 {
        tracing::info!(target: "GatheringTicketService", "[TICKET] 예매 오픈 알림 {n}건");
    }
    Ok(n)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plan_json_like_ts() {
        // 예전 형식(배열) · 새 형식 · 깨진 값
        let p = read_plan(Some(r#"[{"zone":"A","note":"앞"},{"zone":1},null,"x",{"zone":"B","note":3}]"#));
        assert_eq!(p.items, vec![("A".into(), Some("앞".into())), ("B".into(), None)]);
        assert!(p.alerts.is_none());
        assert_eq!(write_plan(&p), r#"[{"zone":"A","note":"앞"},{"zone":"B","note":null}]"#);
        let p = read_plan(Some(
            r#"{"items":[{"zone":"R"}],"alerts":["SOON","DAY","x",1],"checklist":["PAYMENT","LOGIN","LOGIN"],"result":{"state":"GOT","zone":"R","count":2.5},"round":"","price":"10만"}"#,
        ));
        assert_eq!(p.alerts, Some(vec!["DAY", "SOON"]));
        assert_eq!(p.checklist, vec!["LOGIN", "PAYMENT"]);
        assert!(p.round.is_none());
        assert_eq!(
            write_plan(&p),
            r#"{"items":[{"zone":"R","note":null}],"alerts":["DAY","SOON"],"checklist":["LOGIN","PAYMENT"],"result":{"state":"GOT","zone":"R","count":2.5},"round":null,"price":"10만"}"#
        );
        for broken in [None, Some(""), Some("x"), Some("null"), Some("5"), Some(r#""s""#), Some(r#"{"result":{"state":"got"}}"#)] {
            let p = read_plan(broken);
            assert!(p.items.is_empty() && p.alerts.is_none() && p.result.is_none());
        }
    }

    #[test]
    fn vendor_host_like_ts() {
        let ok = |u: &str| allowed_vendor_host(Some(u));
        assert_eq!(ok("https://tickets.melon.com/a?b=1").as_deref(), Some("tickets.melon.com"));
        assert_eq!(ok("HTTP://WWW.Interpark.COM:443/x").as_deref(), Some("www.interpark.com"));
        assert_eq!(ok("https://melon.com:80").as_deref(), Some("melon.com"));
        for no in ["https://melon.com:8443/", "https://evilmelon.com/", "https://melon.com.evil.kr/", "ftp://melon.com/", "melon.com", ""] {
            assert_eq!(ok(no), None, "{no}");
        }
        assert_eq!(offset_from_date(Some("Thu, 11 Dec 2026 12:00:00 GMT"), 1_796_990_399_000, 1_796_990_399_101), Some(1450.0));
        assert_eq!(offset_from_date(Some("Thu, 11 Dec 2026 12:00:00 GMT"), 0, 2001), None);
        assert_eq!(offset_from_date(Some("Fri, 11 Dec 2026 12:00:00 GMT"), 1_796_990_399_000, 1_796_990_399_101), Some(1450.0));
        assert_eq!(offset_from_date(Some("nope"), 0, 1), None);
    }
}
