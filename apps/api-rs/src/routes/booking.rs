//! 촬영 예약(R6b) — TS booking/booking.controller.ts 1:1. 응답은 래퍼 없는 DTO, 오류는 AppError.status(ApiResponse 모양).
//! 예약 가능일·예약 신청은 공개(신청은 IP당 분당 10번 — Redis 공유), 목록·확정·체크리스트·수금·가용 시간·차단 날짜는 작가 본인.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{delete, get, post, put};
use chrono::{Datelike, NaiveDate, NaiveDateTime};
use serde_json::{Map, Value, json};
use std::collections::HashSet;
use std::net::SocketAddr;

use super::{Path, db, empty, ip_of, query, reply, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::error::{AppError, AppResult};
use crate::java;
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::notion::BookingRecord;
use crate::response::{ErrorCode, json_response};

const RATE_LIMIT: i64 = 10;

// matchit은 같은 자리의 이름 다른 경로 변수를 허용하지 않아 작가 주소·예약 id 모두 {key}
pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/booking", get(mine))
        .route("/api/booking/availability-settings", get(settings).put(save_settings))
        .route("/api/booking/blocked-dates", get(blocked_dates).post(add_blocked_date))
        .route("/api/booking/blocked-dates/{id}", delete(delete_blocked_date))
        .route("/api/booking/{key}", post(create))
        .route("/api/booking/{key}/availability", get(availability))
        .route("/api/booking/{key}/confirm", put(confirm))
        .route("/api/booking/{key}/reject", put(reject))
        .route("/api/booking/{key}/cancel", put(cancel))
        .route("/api/booking/{key}/checklist", put(checklist))
        .route("/api/booking/{key}/payment", put(payment))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn forbidden() -> AppError {
    AppError::status(403, "접근 권한이 없습니다")
}

// ---------- 날짜 (JS Date·toISOString 흉내) ----------

/// TS localDate — `toISOString().slice(0, 10)`. 0~9999년은 YYYY-MM-DD, 그 밖은 ±YYYYYY-MM-DD의 앞 10글자("+010000-01")
fn date_key(y: i64, m: u32, d: u32) -> String {
    let full = if (0..=9999).contains(&y) {
        format!("{y:04}-{m:02}-{d:02}")
    } else {
        format!("{}{:06}-{m:02}-{d:02}", if y < 0 { '-' } else { '+' }, y.abs())
    };
    full.chars().take(10).collect()
}

pub(crate) fn local_date(d: NaiveDate) -> String {
    date_key(d.year() as i64, d.month(), d.day())
}

/// 1970-01-01부터 날 수 (Howard Hinnant days_from_civil)
fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * ((m as i64 + 9) % 12) + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

/// 1=월 … 7=일
fn iso_weekday(days: i64) -> i64 {
    (days + 3).rem_euclid(7) + 1
}

fn days_in_month(y: i64, m: u32) -> u32 {
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    [31, if leap { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][(m - 1) as usize]
}

fn today() -> NaiveDate {
    chrono::Utc::now().date_naive()
}

// ---------- 예약 행 ----------

#[derive(sqlx::FromRow, Clone)]
struct BookingRow {
    id: i64,
    balance_amount: Option<i32>,
    balance_received_at: Option<NaiveDateTime>,
    balance_status: Option<String>,
    cancelled_at: Option<NaiveDateTime>,
    checklist_json: Option<String>,
    client_email: Option<String>,
    client_name: String,
    client_phone: Option<String>,
    confirmed_at: Option<NaiveDateTime>,
    created_at: NaiveDateTime,
    delivery_deadline: Option<NaiveDate>,
    deposit_amount: Option<i32>,
    deposit_received_at: Option<NaiveDateTime>,
    deposit_status: Option<String>,
    member_id: i64,
    memo: Option<String>,
    reject_reason: Option<String>,
    shoot_date: NaiveDate,
    shoot_time: Option<String>,
    shoot_type: Option<String>,
    status: Option<String>,
}

macro_rules! booking_columns {
    () => {
        "id, balance_amount, balance_received_at, balance_status, cancelled_at, checklist_json, client_email, client_name, client_phone, \
         confirmed_at, created_at, delivery_deadline, deposit_amount, deposit_received_at, deposit_status, member_id, memo, reject_reason, \
         shoot_date, shoot_time, shoot_type, status"
    };
}

fn opt_s(v: &Option<String>) -> Value {
    v.clone().map_or(Value::Null, Value::from)
}

fn opt_t(v: Option<NaiveDateTime>) -> Value {
    v.map_or(Value::Null, |d| Value::from(local_naive(d)))
}

fn opt_i(v: Option<i32>) -> Value {
    v.map_or(Value::Null, Value::from)
}

/// TS toBookingResponse
fn to_response(b: &BookingRow) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(b.id));
    o.insert("memberId".into(), Value::from(b.member_id));
    o.insert("shootDate".into(), Value::from(local_date(b.shoot_date)));
    o.insert("shootTime".into(), opt_s(&b.shoot_time));
    o.insert("shootType".into(), opt_s(&b.shoot_type));
    o.insert("clientName".into(), Value::from(b.client_name.clone()));
    o.insert("clientPhone".into(), opt_s(&b.client_phone));
    o.insert("clientEmail".into(), opt_s(&b.client_email));
    o.insert("memo".into(), opt_s(&b.memo));
    o.insert("status".into(), opt_s(&b.status));
    o.insert("rejectReason".into(), opt_s(&b.reject_reason));
    o.insert("createdAt".into(), Value::from(local_naive(b.created_at)));
    o.insert("confirmedAt".into(), opt_t(b.confirmed_at));
    o.insert("cancelledAt".into(), opt_t(b.cancelled_at));
    o.insert("checklistJson".into(), opt_s(&b.checklist_json));
    o.insert("deliveryDeadline".into(), b.delivery_deadline.map_or(Value::Null, |d| Value::from(local_date(d))));
    o.insert("depositStatus".into(), opt_s(&b.deposit_status));
    o.insert("depositAmount".into(), opt_i(b.deposit_amount));
    o.insert("depositReceivedAt".into(), opt_t(b.deposit_received_at));
    o.insert("balanceStatus".into(), opt_s(&b.balance_status));
    o.insert("balanceAmount".into(), opt_i(b.balance_amount));
    o.insert("balanceReceivedAt".into(), opt_t(b.balance_received_at));
    Value::Object(o)
}

/// 운영 노션 동기화 — 기다리지 않는다
fn notify_notion(st: &AppState, b: &BookingRow) {
    st.notion.booking_changed(&BookingRecord {
        id: b.id,
        member_id: b.member_id,
        client_name: b.client_name.clone(),
        client_phone: b.client_phone.clone(),
        client_email: b.client_email.clone(),
        status: b.status.clone(),
        shoot_date: Some(local_date(b.shoot_date)),
        shoot_time: b.shoot_time.clone(),
        shoot_type: b.shoot_type.clone(),
        delivery_deadline: b.delivery_deadline.map(local_date),
        deposit_amount: b.deposit_amount,
        deposit_status: b.deposit_status.clone(),
        balance_amount: b.balance_amount,
        balance_status: b.balance_status.clone(),
        memo: b.memo.clone(),
        reject_reason: b.reject_reason.clone(),
        created_at: b.created_at,
    });
}

// ---------- 공개: 예약 가능일·신청 ----------

/// 작가 찾기 — profile_name은 유일
async fn artist(db: &sqlx::PgPool, profile_name: &str) -> AppResult<i64> {
    let id: Option<i64> =
        sqlx::query_scalar("SELECT id FROM members WHERE profile_name = $1 LIMIT 1").bind(profile_name).fetch_optional(db).await.map_err(sql_err)?;
    id.ok_or_else(|| AppError::status(404, "작가를 찾을 수 없습니다"))
}

#[derive(sqlx::FromRow)]
struct AvRow {
    id: i64,
    booking_note: Option<String>,
    buffer_hours: i32,
    is_active: bool,
    time_slots: Option<String>,
    weekdays: Option<String>,
}

macro_rules! av_columns {
    () => {
        "id, booking_note, buffer_hours, is_active, time_slots, weekdays"
    };
}

async fn find_av(db: &sqlx::PgPool, member_id: i64) -> AppResult<Option<AvRow>> {
    sqlx::query_as(concat!("SELECT ", av_columns!(), " FROM booking_availability WHERE member_id = $1"))
        .bind(member_id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)
}

/// "1,2,3" → 요일 집합 (정수 모양이 아닌 조각은 건너뛴다)
fn parse_weekdays(csv: Option<&str>) -> HashSet<i64> {
    let mut set = HashSet::new();
    let Some(csv) = csv.filter(|s| !java::is_blank(s)) else { return set };
    for s in csv.split(',') {
        let t = java::trim(s);
        if java::is_int_text(t)
            && let Ok(n) = t.parse::<f64>()
            && n.abs() <= 2147483647.0
        {
            set.insert(n as i64);
        }
    }
    set
}

fn parse_time_slots(csv: Option<&str>) -> Vec<String> {
    match csv.filter(|s| !java::is_blank(s)) {
        None => vec!["10:00".into()],
        Some(csv) => csv.split(',').map(java::trim).filter(|s| !java::is_blank(s)).map(String::from).collect(),
    }
}

/// `@RequestParam(defaultValue=…) int` — 없으면 기본값, 정수 모양이 아니거나 int 밖이면 400 C002(TS `Failed to convert`)
fn int_param(uri: &Uri, name: &str, default: i64) -> AppResult<i64> {
    let Some(v) = query(uri, name) else { return Ok(default) };
    let t = js::trim(&v);
    match java::is_int_text(t).then(|| t.parse::<f64>().ok()).flatten() {
        Some(n) if n.abs() <= 2147483647.0 => Ok(n as i64),
        _ => Err(AppError::of(ErrorCode::INVALID_INPUT)),
    }
}

async fn availability(State(st): State<AppState>, Path(profile): Path<String>, uri: Uri) -> Response {
    reply(async {
        let now = chrono::Utc::now();
        let year = int_param(&uri, "year", now.year() as i64)?;
        let month = int_param(&uri, "month", now.month() as i64)?;
        let db = db(&st)?;
        let member_id = artist(db, &profile).await?;
        let av = find_av(db, member_id).await?;
        let weekdays = parse_weekdays(av.as_ref().map_or(Some("1,2,3,4,5"), |a| a.weekdays.as_deref()));
        let slots = parse_time_slots(av.as_ref().map_or(Some("10:00,14:00"), |a| a.time_slots.as_deref()));
        let note = av.as_ref().and_then(|a| a.booking_note.clone()).map_or(Value::Null, Value::from);
        if av.as_ref().is_some_and(|a| !a.is_active) {
            return Ok(json_response(200, &json!({ "availableDates": [], "bookedSlots": {}, "timeSlots": slots, "bookingNote": note })));
        }
        // YearMonth.of — 잘못된 월·연도는 500
        if !(1..=12).contains(&month) || !(-999_999_999..=999_999_999).contains(&year) {
            return Err(AppError::internal(format!("Invalid value for MonthOfYear: {month}")));
        }
        let month = month as u32;
        let last = days_in_month(year, month);
        // TS: 0년 이하는 PG date가 받지 못하고, 그 달 끝이 JS Date 범위(275760-09-13) 밖이면 Invalid Date라 Prisma가 500
        if year <= 0 || (year, month, last) > (275_760, 9, 13) {
            return Err(AppError::internal(format!("날짜 범위 밖: {year}-{month}")));
        }
        let (y, m, l) = (year as i32, month as i32, last as i32);
        let blocked: Vec<NaiveDate> = sqlx::query_scalar(
            "SELECT blocked_date FROM booking_blocked_dates WHERE member_id = $1 AND blocked_date >= make_date($2, $3, 1) AND blocked_date <= make_date($2, $3, $4)",
        )
        .bind(member_id)
        .bind(y)
        .bind(m)
        .bind(l)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let existing: Vec<(NaiveDate, Option<String>, Option<String>)> = sqlx::query_as(
            "SELECT shoot_date, shoot_time, status FROM bookings WHERE member_id = $1 AND shoot_date >= make_date($2, $3, 1) AND shoot_date <= make_date($2, $3, $4) ORDER BY id",
        )
        .bind(member_id)
        .bind(y)
        .bind(m)
        .bind(l)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let blocked: HashSet<String> = blocked.into_iter().map(local_date).collect();
        // JS Map → Object.fromEntries — 처음 나온 순서
        let mut booked = Map::new();
        for (date, time, status) in &existing {
            if matches!(status.as_deref(), Some("CONFIRMED" | "REQUESTED")) {
                let slot = Value::from(time.clone().unwrap_or_default());
                match booked.entry(local_date(*date)).or_insert_with(|| Value::Array(Vec::new())) {
                    Value::Array(a) => a.push(slot),
                    _ => unreachable!(),
                }
            }
        }
        let t = today();
        let today_n = days_from_civil(t.year() as i64, t.month(), t.day());
        let mut available = Vec::new();
        for d in 1..=last {
            let n = days_from_civil(year, month, d);
            let k = date_key(year, month, d);
            let taken = booked.get(&k).and_then(Value::as_array).map_or(0, Vec::len);
            if n >= today_n && weekdays.contains(&iso_weekday(n)) && !blocked.contains(&k) && taken < slots.len() {
                available.push(Value::from(k));
            }
        }
        Ok(json_response(200, &json!({ "availableDates": available, "bookedSlots": booked, "timeSlots": slots, "bookingNote": note })))
    }
    .await)
}

/// Spring BookingController — 사설 IP(X-Forwarded-For 10.x 등)는 소켓 주소로 대신해 속도 제한을 건다
fn booking_ip(st: &AppState, headers: &HeaderMap, peer: Option<SocketAddr>) -> String {
    let ip = ip_of(st, headers, peer);
    let private = ip.starts_with("10.")
        || ip.starts_with("192.168.")
        || ip.starts_with("172.")
        || ip == "127.0.0.1"
        || ip == "0:0:0:0:0:0:0:1"
        || ip == "::1";
    if private { peer.map(|p| p.ip().to_string()).unwrap_or_default() } else { ip }
}

async fn create(State(st): State<AppState>, Path(profile): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let b = &p.body;
        let shoot_date = java::json_local_date(b.get("shootDate"))?;
        let shoot_time = java::json_string(b.get("shootTime"))?;
        let shoot_type = java::json_string(b.get("shootType"))?;
        let client_name = java::json_string(b.get("clientName"))?;
        let client_phone = java::json_string(b.get("clientPhone"))?;
        let client_email = java::json_string(b.get("clientEmail"))?;
        let memo = java::json_string(b.get("memo"))?;
        let ip = booking_ip(&st, &p.headers, p.peer);
        if !st.limits.allow(&format!("booking:{ip}"), RATE_LIMIT, 60).await {
            return Err(AppError::status(429, "너무 많은 예약 시도입니다. 잠시 후 다시 시도해주세요."));
        }
        let db = db(&st)?;
        let member_id = artist(db, &profile).await?;
        let Some(shoot_date) = shoot_date.filter(|d| *d > today()) else {
            return Err(AppError::status(400, "촬영일은 오늘 이후 날짜여야 합니다"));
        };
        // findByMemberIdAndShootDateAndShootTime — 상태와 무관, 시간 null이면 IS NULL, 둘 이상이면 500
        let same: Vec<i64> = sqlx::query_scalar(
            "SELECT id FROM bookings WHERE member_id = $1 AND shoot_date = $2 AND shoot_time IS NOT DISTINCT FROM $3 LIMIT 2",
        )
        .bind(member_id)
        .bind(shoot_date)
        .bind(&shoot_time)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        if same.len() > 1 {
            return Err(AppError::internal("query did not return a unique result"));
        }
        if same.len() == 1 {
            return Err(AppError::status(409, "해당 시간은 이미 예약되어 있습니다"));
        }
        let Some(client_name) = client_name else {
            return Err(AppError::internal("not-null property references a null value: clientName"));
        };
        let row: BookingRow = sqlx::query_as(concat!(
            "INSERT INTO bookings (member_id, shoot_date, shoot_time, shoot_type, client_name, client_phone, client_email, memo, status, deposit_status, balance_status, created_at) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'REQUESTED', 'PENDING', 'PENDING', $9) RETURNING ",
            booking_columns!()
        ))
        .bind(member_id)
        .bind(shoot_date)
        .bind(&shoot_time)
        .bind(&shoot_type)
        .bind(&client_name)
        .bind(&client_phone)
        .bind(&client_email)
        .bind(&memo)
        .bind(now_ms())
        .fetch_one(db)
        .await
        .map_err(sql_err)?;
        tracing::info!(target: "BookingService", "New booking created: id={}, memberId={}, date={}", row.id, member_id, local_date(shoot_date));
        notify_notion(&st, &row);
        Ok(json_response(201, &to_response(&row)))
    }
    .await)
}

// ---------- 작가 본인: 목록·상태·체크리스트·수금 ----------

async fn mine(State(st): State<AppState>, uri: Uri, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let db = db(&st)?;
        let rows: Vec<BookingRow> = match query(&uri, "status").filter(|s| !java::is_blank(s)) {
            Some(s) => sqlx::query_as(concat!("SELECT ", booking_columns!(), " FROM bookings WHERE member_id = $1 AND status = $2 ORDER BY id"))
                .bind(user.id)
                .bind(s.to_uppercase())
                .fetch_all(db)
                .await,
            None => sqlx::query_as(concat!("SELECT ", booking_columns!(), " FROM bookings WHERE member_id = $1 ORDER BY shoot_date, id"))
                .bind(user.id)
                .fetch_all(db)
                .await,
        }
        .map_err(sql_err)?;
        Ok(json_response(200, &Value::Array(rows.iter().map(to_response).collect())))
    }
    .await)
}

/// 내 예약 — 남의 것·없는 것은 403
async fn own(db: &sqlx::PgPool, id: i64, member_id: i64) -> AppResult<BookingRow> {
    let row: Option<BookingRow> = sqlx::query_as(concat!("SELECT ", booking_columns!(), " FROM bookings WHERE id = $1 AND member_id = $2 LIMIT 1"))
        .bind(id)
        .bind(member_id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?;
    row.ok_or_else(forbidden)
}

/// 바꿀 칸 — Some이면 그 값으로 (Prisma update data)
#[derive(Default)]
struct Patch {
    status: Option<String>,
    confirmed_at: Option<NaiveDateTime>,
    cancelled_at: Option<NaiveDateTime>,
    reject_reason: Option<Option<String>>,
    checklist_json: Option<Option<String>>,
    delivery_deadline: Option<Option<NaiveDate>>,
    deposit_status: Option<String>,
    deposit_amount: Option<i32>,
    deposit_received_at: Option<Option<NaiveDateTime>>,
    balance_status: Option<String>,
    balance_amount: Option<i32>,
    balance_received_at: Option<Option<NaiveDateTime>>,
}

impl Patch {
    fn changes(&self, b: &BookingRow) -> bool {
        fn differs<T: PartialEq>(new: &Option<T>, cur: &T) -> bool {
            new.as_ref().is_some_and(|v| v != cur)
        }
        differs(&self.status.clone().map(Some), &b.status)
            || differs(&self.confirmed_at.map(Some), &b.confirmed_at)
            || differs(&self.cancelled_at.map(Some), &b.cancelled_at)
            || differs(&self.reject_reason, &b.reject_reason)
            || differs(&self.checklist_json, &b.checklist_json)
            || differs(&self.delivery_deadline, &b.delivery_deadline)
            || differs(&self.deposit_status.clone().map(Some), &b.deposit_status)
            || differs(&self.deposit_amount.map(Some), &b.deposit_amount)
            || differs(&self.deposit_received_at, &b.deposit_received_at)
            || differs(&self.balance_status.clone().map(Some), &b.balance_status)
            || differs(&self.balance_amount.map(Some), &b.balance_amount)
            || differs(&self.balance_received_at, &b.balance_received_at)
    }
}

/// Hibernate처럼 바뀐 값이 있을 때만 UPDATE(그때만 노션), 주어진 칸만 쓴다
async fn save(st: &AppState, b: BookingRow, p: Patch) -> AppResult<Response> {
    if !p.changes(&b) {
        return Ok(json_response(200, &to_response(&b)));
    }
    let saved: BookingRow = sqlx::query_as(concat!(
        "UPDATE bookings SET \
         status = CASE WHEN $2 THEN $3 ELSE status END, \
         confirmed_at = CASE WHEN $4 THEN $5 ELSE confirmed_at END, \
         cancelled_at = CASE WHEN $6 THEN $7 ELSE cancelled_at END, \
         reject_reason = CASE WHEN $8 THEN $9 ELSE reject_reason END, \
         checklist_json = CASE WHEN $10 THEN $11 ELSE checklist_json END, \
         delivery_deadline = CASE WHEN $12 THEN $13 ELSE delivery_deadline END, \
         deposit_status = CASE WHEN $14 THEN $15 ELSE deposit_status END, \
         deposit_amount = CASE WHEN $16 THEN $17 ELSE deposit_amount END, \
         deposit_received_at = CASE WHEN $18 THEN $19 ELSE deposit_received_at END, \
         balance_status = CASE WHEN $20 THEN $21 ELSE balance_status END, \
         balance_amount = CASE WHEN $22 THEN $23 ELSE balance_amount END, \
         balance_received_at = CASE WHEN $24 THEN $25 ELSE balance_received_at END \
         WHERE id = $1 RETURNING ",
        booking_columns!()
    ))
    .bind(b.id)
    .bind(p.status.is_some())
    .bind(&p.status)
    .bind(p.confirmed_at.is_some())
    .bind(p.confirmed_at)
    .bind(p.cancelled_at.is_some())
    .bind(p.cancelled_at)
    .bind(p.reject_reason.is_some())
    .bind(p.reject_reason.clone().flatten())
    .bind(p.checklist_json.is_some())
    .bind(p.checklist_json.clone().flatten())
    .bind(p.delivery_deadline.is_some())
    .bind(p.delivery_deadline.flatten())
    .bind(p.deposit_status.is_some())
    .bind(&p.deposit_status)
    .bind(p.deposit_amount.is_some())
    .bind(p.deposit_amount)
    .bind(p.deposit_received_at.is_some())
    .bind(p.deposit_received_at.flatten())
    .bind(p.balance_status.is_some())
    .bind(&p.balance_status)
    .bind(p.balance_amount.is_some())
    .bind(p.balance_amount)
    .bind(p.balance_received_at.is_some())
    .bind(p.balance_received_at.flatten())
    .fetch_optional(db(st)?)
    .await
    .map_err(sql_err)?
    .ok_or_else(|| AppError::internal("Prisma P2025: 수정할 예약이 없습니다"))?;
    notify_notion(st, &saved);
    Ok(json_response(200, &to_response(&saved)))
}

/// 가드 → ParseIntPipe → (본문 변환) → 내 예약
async fn owned_parts(st: &AppState, raw_id: &str, req: Request, with_body: bool) -> AppResult<(i64, super::Parts, i64)> {
    let p = split(req, with_body).await?;
    let user = auth::require(st, &p.headers).await?;
    let id = parse_id(raw_id)?;
    Ok((id, p, user.id))
}

async fn confirm(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = owned_parts(&st, &raw_id, req, false).await?;
        let b = own(db(&st)?, id, me).await?;
        save(&st, b, Patch { status: Some("CONFIRMED".into()), confirmed_at: Some(now_ms()), ..Default::default() }).await
    }
    .await)
}

async fn reject(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, p, me) = owned_parts(&st, &raw_id, req, true).await?;
        let reason = java::json_string(p.body.get("reason"))?;
        let b = own(db(&st)?, id, me).await?;
        save(&st, b, Patch { status: Some("REJECTED".into()), reject_reason: Some(reason), ..Default::default() }).await
    }
    .await)
}

async fn cancel(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = owned_parts(&st, &raw_id, req, false).await?;
        let b = own(db(&st)?, id, me).await?;
        save(&st, b, Patch { status: Some("CANCELLED".into()), cancelled_at: Some(now_ms()), ..Default::default() }).await
    }
    .await)
}

/// 체크리스트·납품 기한 — 둘 다 늘 덮어쓴다(빠지면 null)
async fn checklist(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, p, me) = owned_parts(&st, &raw_id, req, true).await?;
        let json_text = java::json_string(p.body.get("checklistJson"))?;
        let deadline = java::json_local_date(p.body.get("deliveryDeadline"))?;
        let b = own(db(&st)?, id, me).await?;
        save(&st, b, Patch { checklist_json: Some(json_text), delivery_deadline: Some(deadline), ..Default::default() }).await
    }
    .await)
}

/// 계약금·잔금 — null 칸은 그대로, 상태는 PENDING·RECEIVED만(RECEIVED면 받은 시각 기록, PENDING이면 지움)
async fn payment(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, p, me) = owned_parts(&st, &raw_id, req, true).await?;
        let b = &p.body;
        let deposit_status = java::json_string(b.get("depositStatus"))?;
        let deposit_amount = java::json_int(b.get("depositAmount"))?;
        let balance_status = java::json_string(b.get("balanceStatus"))?;
        let balance_amount = java::json_int(b.get("balanceAmount"))?;
        let row = own(db(&st)?, id, me).await?;
        let valid = |s: &str| -> AppResult<()> {
            if s != "PENDING" && s != "RECEIVED" {
                return Err(AppError::status(400, "수금 상태는 PENDING 또는 RECEIVED만 허용됩니다"));
            }
            Ok(())
        };
        let mut patch = Patch::default();
        if let Some(s) = deposit_status {
            valid(&s)?;
            patch.deposit_received_at = Some((s == "RECEIVED").then(now_ms));
            patch.deposit_status = Some(s);
        }
        patch.deposit_amount = deposit_amount.map(|n| n as i32);
        if let Some(s) = balance_status {
            valid(&s)?;
            patch.balance_received_at = Some((s == "RECEIVED").then(now_ms));
            patch.balance_status = Some(s);
        }
        patch.balance_amount = balance_amount.map(|n| n as i32);
        save(&st, row, patch).await
    }
    .await)
}

// ---------- 작가 본인: 가용 시간·차단 날짜 ----------

/// Lombok boolean isActive → JSON 키 active
fn to_settings(weekdays: &Option<String>, time_slots: &Option<String>, buffer_hours: i32, booking_note: &Option<String>, active: bool) -> Value {
    json!({ "weekdays": weekdays, "timeSlots": time_slots, "bufferHours": buffer_hours, "bookingNote": booking_note, "active": active })
}

fn av_settings(a: &AvRow) -> Value {
    to_settings(&a.weekdays, &a.time_slots, a.buffer_hours, &a.booking_note, a.is_active)
}

async fn settings(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let body = match find_av(db(&st)?, user.id).await? {
            Some(a) => av_settings(&a),
            None => to_settings(&Some("1,2,3,4,5".into()), &Some("10:00,14:00".into()), 0, &None, true),
        };
        Ok(json_response(200, &body))
    }
    .await)
}

async fn save_settings(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let b = &p.body;
        let weekdays = java::json_string(b.get("weekdays"))?;
        let time_slots = java::json_string(b.get("timeSlots"))?;
        let buffer_hours = java::json_primitive_int(b.get("bufferHours"))? as i32;
        let booking_note = java::json_string(b.get("bookingNote"))?;
        let active = java::json_primitive_bool(b.get("active"))?;
        let db = db(&st)?;
        let av = find_av(db, user.id).await?;
        let Some(av) = av else {
            let row: AvRow = sqlx::query_as(concat!(
                "INSERT INTO booking_availability (member_id, weekdays, time_slots, buffer_hours, booking_note, is_active, updated_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ",
                av_columns!()
            ))
            .bind(user.id)
            .bind(weekdays.unwrap_or_else(|| "1,2,3,4,5".into()))
            .bind(time_slots.unwrap_or_else(|| "10:00,14:00".into()))
            .bind(buffer_hours)
            .bind(&booking_note)
            .bind(active)
            .bind(now_ms())
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            return Ok(json_response(200, &av_settings(&row)));
        };
        let weekdays = weekdays.or_else(|| av.weekdays.clone());
        let time_slots = time_slots.or_else(|| av.time_slots.clone());
        let changed = weekdays != av.weekdays
            || time_slots != av.time_slots
            || buffer_hours != av.buffer_hours
            || booking_note != av.booking_note
            || active != av.is_active;
        if !changed {
            return Ok(json_response(200, &av_settings(&av)));
        }
        let row: AvRow = sqlx::query_as(concat!(
            "UPDATE booking_availability SET weekdays = $2, time_slots = $3, buffer_hours = $4, booking_note = $5, is_active = $6, updated_at = $7 \
             WHERE id = $1 RETURNING ",
            av_columns!()
        ))
        .bind(av.id)
        .bind(&weekdays)
        .bind(&time_slots)
        .bind(buffer_hours)
        .bind(&booking_note)
        .bind(active)
        .bind(now_ms())
        .fetch_optional(db)
        .await
        .map_err(sql_err)?
        .ok_or_else(|| AppError::internal("Prisma P2025: 수정할 가용 설정이 없습니다"))?;
        Ok(json_response(200, &av_settings(&row)))
    }
    .await)
}

fn blocked_json(id: i64, date: NaiveDate, reason: Option<String>) -> Value {
    json!({ "id": id, "date": local_date(date), "reason": reason })
}

async fn blocked_dates(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let rows: Vec<(i64, NaiveDate, Option<String>)> =
            sqlx::query_as("SELECT id, blocked_date, reason FROM booking_blocked_dates WHERE member_id = $1 ORDER BY id")
                .bind(user.id)
                .fetch_all(db(&st)?)
                .await
                .map_err(sql_err)?;
        Ok(json_response(200, &Value::Array(rows.into_iter().map(|(id, d, r)| blocked_json(id, d, r)).collect())))
    }
    .await)
}

async fn add_blocked_date(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let date = java::json_local_date(p.body.get("date"))?;
        let reason = java::json_string(p.body.get("reason"))?;
        let Some(date) = date else { return Err(AppError::status(400, "날짜를 입력해주세요")) };
        // Spring은 저장 예외를 모두 409로 바꾼다(사유 길이 초과도 포함)
        let row: (i64, NaiveDate, Option<String>) =
            sqlx::query_as("INSERT INTO booking_blocked_dates (member_id, blocked_date, reason) VALUES ($1, $2, $3) RETURNING id, blocked_date, reason")
                .bind(user.id)
                .bind(date)
                .bind(&reason)
                .fetch_one(db(&st)?)
                .await
                .map_err(|_| AppError::status(409, "이미 차단된 날짜입니다"))?;
        Ok(json_response(201, &blocked_json(row.0, row.1, row.2)))
    }
    .await)
}

async fn delete_blocked_date(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = parse_id(&raw_id)?;
        let n = sqlx::query("DELETE FROM booking_blocked_dates WHERE id = $1 AND member_id = $2")
            .bind(id)
            .bind(user.id)
            .execute(db(&st)?)
            .await
            .map_err(sql_err)?
            .rows_affected();
        if n == 0 {
            return Err(forbidden());
        }
        Ok(empty(204))
    }
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_like_js() {
        assert_eq!(date_key(2026, 1, 5), "2026-01-05");
        assert_eq!(date_key(99, 1, 5), "0099-01-05");
        assert_eq!(date_key(10000, 1, 5), "+010000-01");
        assert_eq!(date_key(275760, 8, 31), "+275760-08");
        assert_eq!(days_from_civil(1970, 1, 1), 0);
        assert_eq!(days_from_civil(2000, 3, 1), 11017);
        assert_eq!(days_from_civil(1969, 12, 31), -1);
        assert_eq!(iso_weekday(days_from_civil(2026, 12, 11)), 5); // 금요일
        assert_eq!(iso_weekday(days_from_civil(2026, 12, 13)), 7); // 일요일
        assert_eq!(days_in_month(2028, 2), 29);
        assert_eq!(days_in_month(2100, 2), 28);
        assert_eq!(days_in_month(2000, 2), 29);
    }

    #[test]
    fn csv_like_ts() {
        let w = parse_weekdays(Some(" 1, +2 ,x,07,-0,,3.5"));
        assert!(w.contains(&1) && w.contains(&2) && w.contains(&7) && w.contains(&0) && w.len() == 4);
        assert!(parse_weekdays(None).is_empty());
        assert!(parse_weekdays(Some(" \t")).is_empty());
        assert_eq!(parse_time_slots(None), vec!["10:00"]);
        assert_eq!(parse_time_slots(Some(" 09:00 ,, 13:00,")), vec!["09:00", "13:00"]);
    }
}
