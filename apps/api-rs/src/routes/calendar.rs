//! 일정 관리 + 캘린더에 추가(.ics) + 구독 주소(R8b) — TS calendar.controller.ts·calendar.service.ts·calendar-feed.service.ts 1:1.
//! 시각은 모두 한국 시간 벽시계 값(저장된 그대로). PLANNING_schedule-calendar-sync.md

use axum::Router;
use axum::extract::State;
use axum::http::{HeaderMap, HeaderValue, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use base64::Engine;
use chrono::{Duration, NaiveDate, NaiveDateTime};
use serde_json::{Map, Value, json};
use std::collections::HashMap;

use super::gathering::ms;
use super::gathering_helper::frontend_base;
use super::{Path, db, empty, query_all, reply};
use crate::AppState;
use crate::auth;
use crate::error::{AppError, AppResult};
use crate::ics::{IcsEvent, build_ics};
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::response::json_response;
use crate::store::sha256_hex;

const HOUR_MS: i64 = 3_600_000;
const MAX_EVENTS: usize = 500;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/calendar/feed", get(feed_status).post(issue_feed).delete(revoke_feed))
        .route("/api/calendar/feed/{file}", get(feed))
        .route("/api/calendar/my", get(my))
        .route("/api/calendar/my.ics", get(my_ics))
        .route("/api/calendar/event/{kind}/{file}", get(one))
}

/// 예약 유형 → (한글 이름, 예상 소요 시간). 웹 ShootTypeSelector와 같은 값.
/// TS는 객체 리터럴로 찾아 `constructor`·`toString` 같은 Object.prototype 이름도 "있음"(이름 undefined, 2시간)이 된다 — 같게
fn booking_type(code: Option<&str>) -> Option<(&'static str, i64)> {
    let code = code.filter(|c| !c.is_empty())?;
    Some(match code {
        "WEDDING" => ("웨딩", 8),
        "SNAP" => ("스냅", 2),
        "PROFILE" => ("프로필", 1),
        "MATERNITY" => ("만삭", 2),
        "NEWBORN" => ("신생아", 3),
        "COMMERCIAL" => ("상업", 4),
        "CUSTOM" => ("협의", 2),
        "constructor" | "__defineGetter__" | "__defineSetter__" | "hasOwnProperty" | "__lookupGetter__" | "__lookupSetter__"
        | "isPrototypeOf" | "propertyIsEnumerable" | "toString" | "valueOf" | "__proto__" | "toLocaleString" => ("undefined", 2),
        _ => return None,
    })
}

struct Ev {
    id: String,
    kind: &'static str,
    target_id: i64,
    title: String,
    start: NaiveDateTime,
    end: NaiveDateTime,
    all_day: bool,
    location: Option<String>,
    description: Option<String>,
    status: String,
    role: Option<&'static str>,
    path: String,
}

/// DATE + "HH:mm" → 벽시계 시각. TS `/^(\d{1,2}):(\d{2})/`(JS trim 뒤, ASCII 숫자) — 시간이 없거나 형식·범위가 틀리면 None
fn with_time(day: NaiveDate, time: Option<&str>) -> Option<NaiveDateTime> {
    let t = js::trim(time.filter(|t| !t.is_empty())?).as_bytes();
    let digit = |i: usize| t.get(i).is_some_and(u8::is_ascii_digit);
    let hour_len = if digit(0) && t.get(1) == Some(&b':') {
        1
    } else if digit(0) && digit(1) && t.get(2) == Some(&b':') {
        2
    } else {
        return None;
    };
    if !(digit(hour_len + 1) && digit(hour_len + 2)) {
        return None;
    }
    let num = |a: usize, b: usize| t[a..b].iter().fold(0u32, |n, c| n * 10 + u32::from(c - b'0'));
    let (h, m) = (num(0, hour_len), num(hour_len + 1, hour_len + 3));
    if h > 23 || m > 59 {
        return None;
    }
    day.and_hms_opt(h, m, 0)
}

fn midnight(d: NaiveDate) -> NaiveDateTime {
    d.and_time(chrono::NaiveTime::MIN)
}

#[derive(sqlx::FromRow)]
struct BookingRow {
    id: i64,
    client_name: String,
    shoot_date: NaiveDate,
    shoot_time: Option<String>,
    shoot_type: Option<String>,
    status: Option<String>,
}

fn booking_event(b: BookingRow) -> Ev {
    let kind = booking_type(b.shoot_type.as_deref());
    let start = with_time(b.shoot_date, b.shoot_time.as_deref());
    let hours = kind.map_or(2, |k| k.1);
    Ev {
        id: format!("booking-{}", b.id),
        kind: "booking",
        target_id: b.id,
        title: format!("{} 촬영{}", b.client_name, kind.map_or(String::new(), |k| format!(" ({})", k.0))),
        start: start.unwrap_or(midnight(b.shoot_date)),
        end: start.map_or(midnight(b.shoot_date), |s| s + Duration::hours(hours)),
        all_day: start.is_none(),
        location: None,
        description: kind.map(|k| format!("촬영 유형: {}", k.0)),
        status: b.status.unwrap_or_else(|| "CONFIRMED".into()),
        role: Some("PHOTOGRAPHER"),
        path: "/bookings".into(),
    }
}

#[derive(sqlx::FromRow)]
struct MeetRow {
    id: i64,
    requester_id: i64,
    receiver_id: i64,
    confirmed_date: Option<NaiveDate>,
    confirmed_time: Option<String>,
    location_name: Option<String>,
    location_address: Option<String>,
    status: String,
}

fn meet_event(m: MeetRow, me: i64, names: &HashMap<i64, String>) -> Ev {
    let is_requester = m.requester_id == me;
    let other = names.get(&if is_requester { m.receiver_id } else { m.requester_id }).filter(|n| !n.is_empty());
    let day = m.confirmed_date.unwrap_or_default();
    let start = with_time(day, m.confirmed_time.as_deref());
    let location = [m.location_name, m.location_address].into_iter().flatten().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" · ");
    Ev {
        id: format!("meet-{}", m.id),
        kind: "meet",
        target_id: m.id,
        title: other.map_or("촬영 약속".to_string(), |o| format!("{o}님과 촬영 약속")),
        start: start.unwrap_or(midnight(day)),
        end: start.map_or(midnight(day), |s| s + Duration::hours(1)),
        all_day: start.is_none(),
        location: Some(location).filter(|l| !l.is_empty()),
        description: None,
        status: m.status,
        role: Some(if is_requester { "REQUESTER" } else { "RECEIVER" }),
        path: format!("/meets/{}", m.id),
    }
}

#[derive(sqlx::FromRow)]
struct GatheringRow {
    id: i64,
    title: String,
    start_date_time: NaiveDateTime,
    end_date_time: NaiveDateTime,
    location: String,
    preparation_note: Option<String>,
    status: String,
    created_by: i64,
    category: Option<String>,
    ticket_vendor: Option<String>,
    ticket_url: Option<String>,
}

const GATHERING_BY_ID: &str =
    "SELECT id, title, start_date_time, end_date_time, location, preparation_note, status, created_by, category, ticket_vendor, ticket_url FROM gatherings WHERE id = $1";

fn gathering_event(g: GatheringRow, me: Option<i64>) -> Ev {
    Ev {
        id: format!("gathering-{}", g.id),
        kind: "gathering",
        target_id: g.id,
        title: format!("📷 {}", g.title),
        start: ms(g.start_date_time),
        end: ms(g.end_date_time),
        all_day: false,
        location: Some(g.location),
        description: g.preparation_note.filter(|n| !n.is_empty()).map(|n| format!("준비물: {n}")),
        status: g.status,
        role: me.map(|me| if g.created_by == me { "HOST" } else { "PARTICIPANT" }),
        path: format!("/gatherings/{}", g.id),
    }
}

/// 예매 오픈 — 30분짜리 일정, 알림은 10분 전(to_ics)
fn ticket_event(phase_id: i64, phase_name: &str, opens_at: NaiveDateTime, g: GatheringRow) -> Ev {
    let opens = ms(opens_at);
    let vendor = g.ticket_vendor.filter(|v| !v.is_empty());
    let description = [vendor.as_ref().map(|v| format!("예매처: {v}")), g.ticket_url.filter(|u| !u.is_empty()), Some("예매는 예매처에서 직접 해 주세요.".into())]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>()
        .join("\n");
    Ev {
        id: format!("ticket-{phase_id}"),
        kind: "ticket",
        target_id: phase_id,
        title: format!("🎫 {} {phase_name} 예매 오픈", g.title),
        start: opens,
        end: opens + Duration::minutes(30),
        all_day: false,
        location: vendor,
        description: Some(description),
        status: g.status,
        role: None,
        path: format!("/gatherings/{}", g.id),
    }
}

/// from = "YYYY-MM-DD"(없으면 오늘 − 30일, 한국 시간). TS는 `Date.UTC`로 만들어 날만 다시 확인한다 —
/// 그래서 달이 넘쳐도(13월 → 다음 해 1월, 00월 → 전해 12월) 받고, 0~99년은 1900년대가 된다. 날이 넘치면 400
fn parse_from(uri: &Uri) -> AppResult<NaiveDate> {
    let vals = query_all(uri, "from");
    let bad = || AppError::status(400, "from은 YYYY-MM-DD 형식이어야 합니다.");
    let raw = match vals.as_slice() {
        [] => None,
        [v] if v.is_empty() => None,
        [v] => Some(v.as_str()),
        _ => return Err(bad()), // Express는 배열을 주고 정규식이 "a,b"를 맞추지 못한다
    };
    let Some(raw) = raw else {
        return Ok(crate::time::wall_clock_now().date() - Duration::days(30));
    };
    let b = raw.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' || ![0, 1, 2, 3, 5, 6, 8, 9].iter().all(|&i| b[i].is_ascii_digit()) {
        return Err(bad());
    }
    let num = |r: std::ops::Range<usize>| b[r].iter().fold(0i64, |n, c| n * 10 + i64::from(c - b'0'));
    let mut year = num(0..4);
    if year <= 99 {
        year += 1900;
    }
    let months = year * 12 + num(5..7) - 1;
    let (y, m0) = (months.div_euclid(12), months.rem_euclid(12));
    let day = num(8..10);
    let first = NaiveDate::from_ymd_opt(y as i32, m0 as u32 + 1, 1).ok_or_else(bad)?;
    let days_in_month = (first + chrono::Months::new(1) - first).num_days();
    if day < 1 || day > days_in_month {
        return Err(bad());
    }
    Ok(first + Duration::days(day - 1))
}

async fn names_of(db: &sqlx::PgPool, ids: &[i64]) -> AppResult<HashMap<i64, String>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let rows: Vec<(i64, String)> = sqlx::query_as("SELECT id, name FROM members WHERE id = ANY($1)").bind(ids).fetch_all(db).await?;
    Ok(rows.into_iter().collect())
}

async fn my_events(db: &sqlx::PgPool, me: i64, from: NaiveDate) -> AppResult<Vec<Ev>> {
    let bookings: Vec<BookingRow> = sqlx::query_as(
        "SELECT id, client_name, shoot_date, shoot_time, shoot_type, status FROM bookings WHERE member_id = $1 AND status = 'CONFIRMED' AND shoot_date >= $2",
    )
    .bind(me)
    .bind(from)
    .fetch_all(db)
    .await?;
    let meets: Vec<MeetRow> = sqlx::query_as(
        "SELECT id, requester_id, receiver_id, confirmed_date, confirmed_time, location_name, location_address, status FROM meets \
         WHERE status = 'CONFIRMED' AND confirmed_date >= $1 AND (requester_id = $2 OR receiver_id = $2)",
    )
    .bind(from)
    .bind(me)
    .fetch_all(db)
    .await?;
    let gatherings: Vec<GatheringRow> = sqlx::query_as(
        "SELECT id, title, start_date_time, end_date_time, location, preparation_note, status, created_by, category, ticket_vendor, ticket_url FROM gatherings \
         WHERE status IN ('RECRUITING', 'RECRUITMENT_CLOSED', 'SCHEDULED', 'ONGOING') AND end_date_time >= $1 \
         AND (created_by = $2 OR id IN (SELECT gathering_id FROM gathering_participants WHERE member_id = $2 AND status = 'PARTICIPATING'))",
    )
    .bind(midnight(from))
    .bind(me)
    .fetch_all(db)
    .await?;
    let mut others: Vec<i64> = meets.iter().map(|m| if m.requester_id == me { m.receiver_id } else { m.requester_id }).collect();
    others.sort_unstable();
    others.dedup();
    let names = names_of(db, &others).await?;
    let mut events: Vec<Ev> = bookings.into_iter().map(booking_event).collect();
    events.extend(meets.into_iter().map(|m| meet_event(m, me, &names)));
    events.extend(gatherings.into_iter().map(|g| gathering_event(g, Some(me))));
    events.sort_by(|a, b| a.start.cmp(&b.start).then_with(|| js::locale_compare(&a.id, &b.id)));
    events.truncate(MAX_EVENTS);
    Ok(events)
}

/// 일정 하나 — 출사·예매 오픈은 공개, 예약은 작가 본인, 약속은 당사자만(아니면 404). 그 밖의 종류는 로그인 확인 뒤 404
async fn one_event(db: &sqlx::PgPool, kind: &str, id: i64, me: Option<i64>) -> AppResult<Ev> {
    let not_found = || AppError::status(404, "일정을 찾을 수 없습니다.");
    if kind == "gathering" {
        let g: Option<GatheringRow> = sqlx::query_as(GATHERING_BY_ID).bind(id).fetch_optional(db).await?;
        return Ok(gathering_event(g.ok_or_else(not_found)?, me));
    }
    if kind == "ticket" {
        let p: Option<(i64, String, NaiveDateTime, i64)> =
            sqlx::query_as("SELECT id, name, opens_at, gathering_id FROM gathering_ticket_phases WHERE id = $1").bind(id).fetch_optional(db).await?;
        let Some((pid, name, opens_at, gid)) = p else {
            return Err(not_found());
        };
        let g: Option<GatheringRow> = sqlx::query_as(GATHERING_BY_ID).bind(gid).fetch_optional(db).await?;
        let g = g.filter(|g| g.category.as_deref() == Some("PERFORMANCE")).ok_or_else(not_found)?;
        return Ok(ticket_event(pid, &name, opens_at, g));
    }
    let Some(me) = me else {
        return Err(AppError::status(401, "로그인이 필요합니다."));
    };
    if kind == "booking" {
        let b: Option<BookingRow> = sqlx::query_as(
            "SELECT id, client_name, shoot_date, shoot_time, shoot_type, status FROM bookings WHERE id = $1 AND member_id = $2 LIMIT 1",
        )
        .bind(id)
        .bind(me)
        .fetch_optional(db)
        .await?;
        return Ok(booking_event(b.ok_or_else(not_found)?));
    }
    if kind == "meet" {
        let m: Option<MeetRow> = sqlx::query_as(
            "SELECT id, requester_id, receiver_id, confirmed_date, confirmed_time, location_name, location_address, status FROM meets \
             WHERE id = $1 AND (requester_id = $2 OR receiver_id = $2) LIMIT 1",
        )
        .bind(id)
        .bind(me)
        .fetch_optional(db)
        .await?;
        let m = m.filter(|m| m.confirmed_date.is_some()).ok_or_else(not_found)?;
        let other = if m.requester_id == me { m.receiver_id } else { m.requester_id };
        let names = names_of(db, &[other]).await?;
        return Ok(meet_event(m, me, &names));
    }
    Err(not_found())
}

fn to_json(e: &Ev) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(e.id.clone()));
    o.insert("type".into(), Value::from(e.kind));
    o.insert("targetId".into(), Value::from(e.target_id));
    o.insert("title".into(), Value::from(e.title.clone()));
    o.insert("start".into(), Value::from(local_naive(e.start)));
    o.insert("end".into(), Value::from(local_naive(e.end)));
    o.insert("allDay".into(), Value::from(e.all_day));
    o.insert("location".into(), e.location.clone().map_or(Value::Null, Value::from));
    o.insert("description".into(), e.description.clone().map_or(Value::Null, Value::from));
    o.insert("status".into(), Value::from(e.status.clone()));
    o.insert("role".into(), e.role.map_or(Value::Null, Value::from));
    o.insert("path".into(), Value::from(e.path.clone()));
    Value::Object(o)
}

fn to_ics(st: &AppState, e: &Ev) -> IcsEvent {
    IcsEvent {
        uid: format!("{}@happiness.io.kr", e.id),
        title: e.title.clone(),
        start: e.start,
        end: e.end,
        all_day: e.all_day,
        location: e.location.clone(),
        description: e.description.clone(),
        url: Some(format!("{}{}", frontend_base(st), e.path)),
        alarm_minutes: if e.all_day { None } else if e.kind == "ticket" { Some(10) } else { Some(60) },
    }
}

fn ics_response(filename: &str, body: String, inline: bool) -> Response {
    let mut r = (StatusCode::OK, body).into_response();
    let h = r.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static("text/calendar; charset=utf-8"));
    if let Ok(v) = HeaderValue::from_str(&format!("{}; filename=\"{filename}\"", if inline { "inline" } else { "attachment" })) {
        h.insert(header::CONTENT_DISPOSITION, v);
    }
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("private, no-store"));
    r
}

fn calendar_ics(st: &AppState, events: &[Ev], name: &str, refresh_hours: Option<u32>) -> String {
    let list: Vec<IcsEvent> = events.iter().map(|e| to_ics(st, e)).collect();
    build_ics(&list, name, now_ms(), refresh_hours)
}

// ── 구독 주소(자동 동기화) ──────────────────────────────

/// 원문 토큰 → 회원 id(없거나 탈퇴한 회원이면 None). 사용 시각은 1시간에 한 번만 기록
async fn member_of(db: &sqlx::PgPool, raw: &str) -> AppResult<Option<i64>> {
    if raw.len() != 43 || !raw.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-') {
        return Ok(None);
    }
    let t: Option<(i64, i64, Option<NaiveDateTime>)> =
        sqlx::query_as("SELECT id, member_id, last_used_at FROM calendar_feed_tokens WHERE token_hash = $1").bind(sha256_hex(raw)).fetch_optional(db).await?;
    let Some((id, member_id, last_used)) = t else {
        return Ok(None);
    };
    let member: Option<i64> = sqlx::query_scalar("SELECT id FROM members WHERE id = $1").bind(member_id).fetch_optional(db).await?;
    if member.is_none() {
        return Ok(None);
    }
    let now = now_ms();
    if last_used.is_none_or(|l| (now - ms(l)).num_milliseconds() > HOUR_MS) {
        // TS도 기록 실패는 무시한다(.catch)
        let _ = sqlx::query("UPDATE calendar_feed_tokens SET last_used_at = $1 WHERE id = $2").bind(now).bind(id).execute(db).await;
    }
    Ok(Some(member_id))
}

/// Node 헤더 값(latin1) — 같은 이름이 여럿이면 ", "로 잇는다(x-forwarded-proto는 Node가 합치는 헤더)
fn joined_header(headers: &HeaderMap, name: &str) -> Option<String> {
    let vals: Vec<String> = headers.get_all(name).iter().map(|v| v.as_bytes().iter().map(|&b| b as char).collect()).collect();
    (!vals.is_empty()).then(|| vals.join(", "))
}

/// 구독 주소의 기준 — PUBLIC_API_URL이 없으면 요청 주소(X-Forwarded-Proto 첫 값 또는 http + Host)
fn feed_url(headers: &HeaderMap, token: &str) -> Value {
    let configured = std::env::var("PUBLIC_API_URL").ok().map(|v| v.trim_end_matches('/').to_string()).filter(|v| !v.is_empty());
    let base = configured.unwrap_or_else(|| {
        let proto = joined_header(headers, "x-forwarded-proto").unwrap_or_else(|| "http".into());
        let proto = js::trim(proto.split(',').next().unwrap_or("")).to_string();
        let host = headers.get(header::HOST).map_or("undefined".to_string(), |v| v.as_bytes().iter().map(|&b| b as char).collect());
        format!("{proto}://{host}")
    });
    let url = format!("{base}/api/calendar/feed/{token}.ics");
    let webcal = ["https:", "http:"].iter().find_map(|p| url.strip_prefix(p)).map_or(url.clone(), |rest| format!("webcal:{rest}"));
    json!({ "url": url, "webcalUrl": webcal })
}

async fn feed_status(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let t: Option<(NaiveDateTime, Option<NaiveDateTime>)> =
                sqlx::query_as("SELECT created_at, last_used_at FROM calendar_feed_tokens WHERE member_id = $1").bind(user.id).fetch_optional(db(&st)?).await?;
            let body = json!({
                "active": t.is_some(),
                "createdAt": t.as_ref().map(|t| local_naive(ms(t.0))),
                "lastUsedAt": t.as_ref().and_then(|t| t.1).map(|l| local_naive(ms(l))),
            });
            Ok(json_response(200, &body))
        }
        .await,
    )
}

/// 만들기·다시 만들기 — 이전 주소는 바로 끊긴다. 주소 원문은 이 응답에서만 보인다
async fn issue_feed(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let mut b = [0u8; 32];
            getrandom::fill(&mut b).map_err(|e| AppError::internal(e))?;
            let raw = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b);
            let created = now_ms();
            sqlx::query(
                "INSERT INTO calendar_feed_tokens (member_id, token_hash, created_at) VALUES ($1, $2, $3) \
                 ON CONFLICT (member_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, created_at = EXCLUDED.created_at, last_used_at = NULL",
            )
            .bind(user.id)
            .bind(sha256_hex(&raw))
            .bind(created)
            .execute(db(&st)?)
            .await?;
            tracing::info!("[CALENDAR_FEED] 구독 주소 발급: memberId={}", user.id);
            let mut body = feed_url(&headers, &raw);
            body["createdAt"] = Value::from(local_naive(created));
            Ok(json_response(201, &body))
        }
        .await,
    )
}

async fn revoke_feed(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            sqlx::query("DELETE FROM calendar_feed_tokens WHERE member_id = $1").bind(user.id).execute(db(&st)?).await?;
            tracing::info!("[CALENDAR_FEED] 구독 주소 끊기: memberId={}", user.id);
            Ok(empty(204))
        }
        .await,
    )
}

/// 캘린더 앱이 가져가는 피드 — 로그인 없이 비밀 주소로. 틀린 주소는 404
async fn feed(State(st): State<AppState>, Path(file): Path<String>) -> Response {
    reply(
        async {
            let db = db(&st)?;
            let member_id = match file.strip_suffix(".ics") {
                Some(token) => member_of(db, token).await?,
                None => None,
            };
            let member_id = member_id.ok_or_else(|| AppError::status(404, "구독 주소가 없거나 끊겼습니다."))?;
            let from = crate::time::wall_clock_now().date() - Duration::days(30);
            let events = my_events(db, member_id, from).await?;
            Ok(ics_response("happiness-schedule.ics", calendar_ics(&st, &events, "Happiness 일정", Some(1)), true))
        }
        .await,
    )
}

async fn my(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let from = parse_from(&uri)?;
            let events = my_events(db(&st)?, user.id, from).await?;
            Ok(json_response(200, &Value::Array(events.iter().map(to_json).collect())))
        }
        .await,
    )
}

async fn my_ics(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let from = parse_from(&uri)?;
            let events = my_events(db(&st)?, user.id, from).await?;
            Ok(ics_response("happiness-schedule.ics", calendar_ics(&st, &events, "Happiness 일정", None), false))
        }
        .await,
    )
}

/// 일정 하나 — `{1~18자리 숫자}.ics`가 아니면 404. id는 TS처럼 JS 숫자로(18자리는 반올림될 수 있다)
async fn one(State(st): State<AppState>, headers: HeaderMap, Path((kind, file)): Path<(String, String)>) -> Response {
    reply(
        async {
            let digits = file.strip_suffix(".ics").filter(|d| (1..=18).contains(&d.len()) && d.bytes().all(|c| c.is_ascii_digit()));
            let Some(digits) = digits else {
                return Err(AppError::status(404, "일정을 찾을 수 없습니다."));
            };
            let id = digits.parse::<f64>().unwrap_or(0.0) as i64;
            let user = auth::resolve(&st, &headers).await;
            let e = one_event(db(&st)?, &kind, id, user.map(|u| u.id)).await?;
            let body = calendar_ics(&st, std::slice::from_ref(&e), &e.title, None);
            Ok(ics_response(&format!("happiness-{}.ics", e.id), body, false))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(y: i32, m: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, day).unwrap()
    }

    fn from(q: &str) -> AppResult<NaiveDate> {
        parse_from(&format!("/api/calendar/my?{q}").parse::<Uri>().unwrap())
    }

    #[test]
    fn parse_from_like_date_utc() {
        // node -e "const f=s=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));return d.getUTCDate()!==+m[3]?null:d.toISOString().slice(0,10)}"
        assert_eq!(from("from=2026-12-11").unwrap(), d(2026, 12, 11));
        assert_eq!(from("from=2026-13-01").unwrap(), d(2027, 1, 1));
        assert_eq!(from("from=2026-00-15").unwrap(), d(2025, 12, 15));
        assert_eq!(from("from=2026-99-31").unwrap(), d(2034, 3, 31));
        assert_eq!(from("from=0050-02-28").unwrap(), d(1950, 2, 28));
        assert_eq!(from("from=0099-12-31").unwrap(), d(1999, 12, 31));
        assert_eq!(from("from=0100-01-01").unwrap(), d(100, 1, 1));
        assert_eq!(from("from=2024-02-29").unwrap(), d(2024, 2, 29));
        assert!(from("from=2026-02-29").is_err());
        assert!(from("from=2026-01-00").is_err());
        assert!(from("from=2026-01-32").is_err());
        assert!(from("from=2026-1-01").is_err());
        assert!(from("from=2026-01-01&from=2026-01-02").is_err());
        assert!(from("from=%EF%BC%92026-01-01").is_err());
        assert!(from("from=").is_ok());
        assert!(from("x=1").is_ok());
    }

    #[test]
    fn with_time_like_regex() {
        let day = d(2027, 1, 31);
        let at = |h, m| Some(day.and_hms_opt(h, m, 0).unwrap());
        assert_eq!(with_time(day, Some("10:30")), at(10, 30));
        assert_eq!(with_time(day, Some(" 9:05 ")), at(9, 5));
        assert_eq!(with_time(day, Some("9:05abc")), at(9, 5));
        assert_eq!(with_time(day, Some("23:59")), at(23, 59));
        assert_eq!(with_time(day, Some("24:00")), None);
        assert_eq!(with_time(day, Some("12:60")), None);
        assert_eq!(with_time(day, Some("123:45")), None);
        assert_eq!(with_time(day, Some("09:5")), None);
        assert_eq!(with_time(day, Some("")), None);
        assert_eq!(with_time(day, None), None);
        assert_eq!(with_time(day, Some("\u{3000}07:00")), at(7, 0));
    }

    #[test]
    fn booking_type_like_object_lookup() {
        assert_eq!(booking_type(Some("WEDDING")), Some(("웨딩", 8)));
        assert_eq!(booking_type(Some("constructor")), Some(("undefined", 2)));
        assert_eq!(booking_type(Some("wedding")), None);
        assert_eq!(booking_type(Some("")), None);
        assert_eq!(booking_type(None), None);
    }
}
