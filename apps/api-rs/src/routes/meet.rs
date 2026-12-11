//! 약속(R6c) — TS meet/meet.controller.ts 1:1. 전부 로그인, 요청자·수신자가 아니면 403. 응답은 래퍼 없는 JSON.
//! 상태가 바뀌면 두 사람에게 `badge`(meet), 새 메시지는 `meet.message` 신호를 낸다 — 실시간 다리(`events::emit`)가
//! 있어야 하므로 INTERNAL_TOKEN이 없으면 이 영역은 TS가 처리한다(main.rs).

use axum::Router;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::routing::{get, post, put};
use chrono::{NaiveDate, NaiveDateTime};
use serde_json::{Map, Value, json};
use std::collections::HashMap;

use super::booking::local_date;
use super::{Path, db, empty, reply, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::events;
use crate::java;
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::response::json_response;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/meets", post(create).get(list))
        .route("/api/meets/pending-count", get(pending_count))
        .route("/api/meets/{id}", get(detail))
        .route("/api/meets/{id}/respond", put(respond))
        .route("/api/meets/{id}/availability", post(submit_availability).get(availability))
        .route("/api/meets/{id}/confirm", put(confirm))
        .route("/api/meets/{id}/location", put(location))
        .route("/api/meets/{id}/cancel", put(cancel))
        .route("/api/meets/{id}/complete", put(complete))
        .route("/api/meets/{id}/messages", get(messages).post(send))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn bad(message: &str) -> AppError {
    AppError::status(400, message)
}

/// JS 수 → BIGINT (Prisma BigInt 범위 밖이면 500)
fn big(n: f64) -> AppResult<i64> {
    js::int_to_i64(n).ok_or_else(|| AppError::internal("RangeError: BigInt 범위 밖"))
}

#[derive(sqlx::FromRow)]
struct MeetRow {
    id: i64,
    confirmed_date: Option<NaiveDate>,
    confirmed_time: Option<String>,
    created_at: NaiveDateTime,
    initial_message: Option<String>,
    location_address: Option<String>,
    location_lat: Option<f64>,
    location_lng: Option<f64>,
    location_name: Option<String>,
    receiver_id: i64,
    requester_id: i64,
    status: String,
    updated_at: NaiveDateTime,
}

macro_rules! meet_columns {
    () => {
        "id, confirmed_date, confirmed_time, created_at, initial_message, location_address, location_lat, location_lng, location_name, receiver_id, requester_id, status, updated_at"
    };
}

#[derive(sqlx::FromRow)]
struct MessageRow {
    id: i64,
    content: String,
    created_at: NaiveDateTime,
    meet_id: i64,
    sender_avatar: Option<String>,
    sender_id: i64,
    sender_name: String,
}

macro_rules! message_columns {
    () => {
        "id, content, created_at, meet_id, sender_avatar, sender_id, sender_name"
    };
}

fn opt(v: &Option<String>) -> Value {
    v.clone().map_or(Value::Null, Value::from)
}

fn message_body(m: &MessageRow) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(m.id));
    o.insert("meetId".into(), Value::from(m.meet_id));
    o.insert("senderId".into(), Value::from(m.sender_id));
    o.insert("senderName".into(), Value::from(m.sender_name.clone()));
    o.insert("senderAvatar".into(), opt(&m.sender_avatar));
    o.insert("content".into(), Value::from(m.content.clone()));
    o.insert("createdAt".into(), Value::from(local_naive(m.created_at)));
    Value::Object(o)
}

/// `s.replace(/<[^>]*>/g, '')` 뒤 Java trim — `<`부터 그 뒤 처음 나오는 `>`까지 지운다(뒤에 `>`가 없으면 `<`는 남는다)
pub(crate) fn sanitize(s: Option<&str>) -> Option<String> {
    let s = s?;
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('<') {
        out.push_str(&rest[..i]);
        match rest[i..].find('>') {
            Some(j) => rest = &rest[i + j + 1..],
            None => {
                out.push_str(&rest[i..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    Some(java::trim(&out).to_string())
}

fn valid_lat(v: Option<f64>) -> AppResult<Option<f64>> {
    if v.is_some_and(|x| !(-90.0..=90.0).contains(&x)) {
        return Err(bad("유효하지 않은 위도입니다."));
    }
    Ok(v)
}

fn valid_lng(v: Option<f64>) -> AppResult<Option<f64>> {
    if v.is_some_and(|x| !(-180.0..=180.0).contains(&x)) {
        return Err(bad("유효하지 않은 경도입니다."));
    }
    Ok(v)
}

// Map<String,Object> 값을 (String)·(Number)·(List<String>)로 바로 꺼내던 Spring 코드 — 타입이 다르면 ClassCastException(500)
fn cast_string(v: Option<&Value>, name: &str) -> AppResult<Option<String>> {
    match v {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.clone())),
        Some(_) => Err(AppError::internal(format!("{name} is not a String"))),
    }
}

fn cast_number(v: Option<&Value>, name: &str) -> AppResult<Option<f64>> {
    match v {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Number(n)) => Ok(Some(n.as_f64().unwrap_or(f64::NAN))),
        Some(_) => Err(AppError::internal(format!("{name} is not a Number"))),
    }
}

fn cast_string_list(v: Option<&Value>, name: &str) -> AppResult<Option<Vec<String>>> {
    match v {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Array(a)) if a.iter().all(Value::is_string) => Ok(Some(a.iter().map(|x| x.as_str().unwrap_or_default().to_string()).collect())),
        Some(_) => Err(AppError::internal(format!("{name} is not a List<String>"))),
    }
}

/// TS parseLocalDate(LocalDate.parse) — `^\d{4}-\d{2}-\d{2}$`만, JS Date.UTC처럼 0~99년은 1900년대로 읽고 달·날만 맞는지 본다.
/// 형식이 틀리거나 null이면 500
fn parse_local_date(s: Option<&str>) -> AppResult<NaiveDate> {
    let fail = || AppError::internal(format!("Text '{}' could not be parsed", s.unwrap_or("null")));
    let t = s.ok_or_else(fail)?;
    let b = t.as_bytes();
    let shape = b.len() == 10 && b[4] == b'-' && b[7] == b'-' && b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit());
    if !shape {
        return Err(fail());
    }
    let (mut y, m, d) = (t[0..4].parse::<i32>().unwrap_or(0), t[5..7].parse::<u32>().unwrap_or(0), t[8..10].parse::<u32>().unwrap_or(0));
    if y < 100 {
        y += 1900;
    }
    NaiveDate::from_ymd_opt(y, m, d).ok_or_else(fail)
}

/// TS toResponses — 두 사람의 이름·사진·프로필 주소, 메시지 수를 한 번씩 모아 붙인다 (탈퇴한 사람은 이름 '')
async fn to_responses(db: &sqlx::PgPool, list: &[MeetRow]) -> AppResult<Vec<Value>> {
    if list.is_empty() {
        return Ok(Vec::new());
    }
    let mut member_ids: Vec<i64> = list.iter().flat_map(|m| [m.requester_id, m.receiver_id]).collect();
    member_ids.sort_unstable();
    member_ids.dedup();
    let members: HashMap<i64, (String, Option<String>, Option<String>)> =
        sqlx::query_as::<_, (i64, String, Option<String>, Option<String>)>("SELECT id, name, avatar_url, profile_name FROM members WHERE id = ANY($1)")
            .bind(&member_ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?
            .into_iter()
            .map(|(id, name, avatar, profile)| (id, (name, avatar, profile)))
            .collect();
    let ids: Vec<i64> = list.iter().map(|m| m.id).collect();
    let counts: HashMap<i64, i64> = sqlx::query_as::<_, (i64, i64)>("SELECT meet_id, count(*) FROM meet_messages WHERE meet_id = ANY($1) GROUP BY meet_id")
        .bind(&ids)
        .fetch_all(db)
        .await
        .map_err(sql_err)?
        .into_iter()
        .collect();
    let person = |o: &mut Map<String, Value>, prefix: &str, id: i64| {
        let who = members.get(&id);
        o.insert(format!("{prefix}Id"), Value::from(id));
        o.insert(format!("{prefix}Name"), Value::from(who.map_or(String::new(), |w| w.0.clone())));
        o.insert(format!("{prefix}AvatarUrl"), who.map_or(Value::Null, |w| opt(&w.1)));
        o.insert(format!("{prefix}ProfileName"), who.map_or(Value::Null, |w| opt(&w.2)));
    };
    Ok(list
        .iter()
        .map(|m| {
            let mut o = Map::new();
            o.insert("id".into(), Value::from(m.id));
            o.insert("status".into(), Value::from(m.status.clone()));
            person(&mut o, "requester", m.requester_id);
            person(&mut o, "receiver", m.receiver_id);
            o.insert("locationName".into(), opt(&m.location_name));
            o.insert("locationAddress".into(), opt(&m.location_address));
            o.insert("locationLat".into(), m.location_lat.map_or(Value::Null, Value::from));
            o.insert("locationLng".into(), m.location_lng.map_or(Value::Null, Value::from));
            o.insert("confirmedDate".into(), m.confirmed_date.map_or(Value::Null, |d| Value::from(local_date(d))));
            o.insert("confirmedTime".into(), opt(&m.confirmed_time));
            o.insert("initialMessage".into(), opt(&m.initial_message));
            o.insert("messageCount".into(), Value::from(counts.get(&m.id).copied().unwrap_or(0)));
            o.insert("createdAt".into(), Value::from(local_naive(m.created_at)));
            o.insert("updatedAt".into(), Value::from(local_naive(m.updated_at)));
            Value::Object(o)
        })
        .collect())
}

/// 요청자·수신자만 — 없는 약속도 403
async fn access(db: &sqlx::PgPool, id: i64, member_id: i64) -> AppResult<MeetRow> {
    let row: Option<MeetRow> =
        sqlx::query_as(concat!("SELECT ", meet_columns!(), " FROM meets WHERE id = $1 AND (requester_id = $2 OR receiver_id = $2) LIMIT 1"))
            .bind(id)
            .bind(member_id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
    row.ok_or_else(|| AppError::status(403, "접근 권한이 없습니다."))
}

/// 가드(401) → ParseIntPipe(400) — 본문 변환은 그 뒤 각 처리기에서
async fn parts(st: &AppState, raw_id: &str, req: Request, with_body: bool) -> AppResult<(i64, Json, i64)> {
    let p = split(req, with_body).await?;
    let user = auth::require(st, &p.headers).await?;
    let id = parse_id(raw_id)?;
    Ok((id, p.body, user.id))
}

/// "응답 대기" 배지가 달라질 수 있다 — 두 사람 모두에게(같은 회원의 다른 탭 포함)
fn badge(st: &AppState, m: &MeetRow) {
    events::emit(st, vec![m.requester_id, m.receiver_id], "badge", json!({ "kind": "meet" }));
}

fn updated(n: u64) -> AppResult<()> {
    if n == 0 {
        return Err(AppError::internal("Prisma P2025: 수정할 약속이 없습니다"));
    }
    Ok(())
}

/// Hibernate @PreUpdate처럼 상태가 실제로 바뀔 때만 UPDATE(updated_at 갱신) + 배지 신호
async fn set_status(st: &AppState, m: &MeetRow, status: &str) -> AppResult<()> {
    if m.status == status {
        return Ok(());
    }
    let r = sqlx::query("UPDATE meets SET status = $2, updated_at = $3 WHERE id = $1")
        .bind(m.id)
        .bind(status)
        .bind(now_ms())
        .execute(db(st)?)
        .await
        .map_err(sql_err)?;
    updated(r.rows_affected())?;
    badge(st, m);
    Ok(())
}

async fn create(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let b = &p.body;
        let receiver = java::json_long(b.get("receiverId"))?;
        let proposed = java::json_string_list(b.get("proposedDates"))?;
        let location_name = java::json_string(b.get("locationName"))?;
        let location_address = java::json_string(b.get("locationAddress"))?;
        let lat = java::json_double(b.get("locationLat"))?;
        let lng = java::json_double(b.get("locationLng"))?;
        let initial = java::json_string(b.get("initialMessage"))?;
        if receiver == Some(user.id as f64) {
            return Err(bad("자기 자신에게 약속을 요청할 수 없습니다."));
        }
        let Some(receiver) = receiver else { return Err(AppError::internal("The given id must not be null")) };
        let receiver = big(receiver)?;
        let db = db(&st)?;
        let exists: Option<i64> = sqlx::query_scalar("SELECT id FROM members WHERE id = $1").bind(receiver).fetch_optional(db).await.map_err(sql_err)?;
        if exists.is_none() {
            return Err(AppError::status(404, "상대방을 찾을 수 없습니다."));
        }
        let lat = valid_lat(lat)?;
        let lng = valid_lng(lng)?;
        let t = now_ms();
        let mut tx = db.begin().await.map_err(sql_err)?;
        let meet: MeetRow = sqlx::query_as(concat!(
            "INSERT INTO meets (requester_id, receiver_id, status, location_name, location_address, location_lat, location_lng, initial_message, created_at, updated_at) \
             VALUES ($1, $2, 'PENDING', $3, $4, $5, $6, $7, $8, $8) RETURNING ",
            meet_columns!()
        ))
        .bind(user.id)
        .bind(receiver)
        .bind(sanitize(location_name.as_deref()))
        .bind(sanitize(location_address.as_deref()))
        .bind(lat)
        .bind(lng)
        .bind(sanitize(initial.as_deref()))
        .bind(t)
        .fetch_one(&mut *tx)
        .await
        .map_err(sql_err)?;
        if let Some(dates) = proposed.filter(|d| !d.is_empty()) {
            // JS join — null 요소는 빈 글자
            let joined = dates.iter().map(|d| d.as_deref().unwrap_or("")).collect::<Vec<_>>().join(",");
            sqlx::query("INSERT INTO meet_availabilities (meet_id, member_id, available_dates, updated_at) VALUES ($1, $2, $3, $4)")
                .bind(meet.id)
                .bind(user.id)
                .bind(joined)
                .bind(now_ms())
                .execute(&mut *tx)
                .await
                .map_err(sql_err)?;
        }
        tx.commit().await.map_err(sql_err)?;
        events::emit(&st, vec![meet.receiver_id], "badge", json!({ "kind": "meet" }));
        let mut out = to_responses(db, std::slice::from_ref(&meet)).await?;
        Ok(json_response(201, &out.remove(0)))
    }
    .await)
}

async fn list(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let db = db(&st)?;
        let rows: Vec<MeetRow> = sqlx::query_as(concat!(
            "SELECT ",
            meet_columns!(),
            " FROM meets WHERE requester_id = $1 OR receiver_id = $1 ORDER BY updated_at DESC, id DESC"
        ))
        .bind(user.id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        Ok(json_response(200, &Value::Array(to_responses(db, &rows).await?)))
    }
    .await)
}

async fn pending_count(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let n: i64 = sqlx::query_scalar("SELECT count(*) FROM meets WHERE receiver_id = $1 AND status = 'PENDING'")
            .bind(user.id)
            .fetch_one(db(&st)?)
            .await
            .map_err(sql_err)?;
        Ok(json_response(200, &json!({ "count": n })))
    }
    .await)
}

async fn detail(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let db = db(&st)?;
        let m = access(db, id, me).await?;
        let mut out = to_responses(db, std::slice::from_ref(&m)).await?;
        Ok(json_response(200, &out.remove(0)))
    }
    .await)
}

async fn respond(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, body, me) = parts(&st, &raw_id, req, true).await?;
        let action = java::json_string(body.get("action"))?;
        let m = access(db(&st)?, id, me).await?;
        if m.status != "PENDING" {
            return Err(bad("이미 처리된 요청입니다."));
        }
        if m.receiver_id != me {
            return Err(AppError::status(403, "수신자만 응답할 수 있습니다."));
        }
        match action.as_deref() {
            Some("accept") => set_status(&st, &m, "NEGOTIATING").await?,
            Some("reject") => set_status(&st, &m, "CANCELLED").await?,
            _ => return Err(bad("action은 accept 또는 reject여야 합니다.")),
        }
        Ok(empty(204))
    }
    .await)
}

async fn submit_availability(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, body, me) = parts(&st, &raw_id, req, true).await?;
        let dates = cast_string_list(body.get("dates"), "dates")?;
        let times = cast_string_list(body.get("times"), "times")?;
        let db = db(&st)?;
        let m = access(db, id, me).await?;
        if m.status == "CANCELLED" || m.status == "COMPLETED" {
            return Err(bad("이미 종료된 약속입니다."));
        }
        let next_dates = dates.map(|d| d.join(",")).unwrap_or_default();
        let next_times = times.map(|t| t.join(",")).unwrap_or_default();
        let cur: Option<(i64, Option<String>, Option<String>)> =
            sqlx::query_as("SELECT id, available_dates, available_times FROM meet_availabilities WHERE meet_id = $1 AND member_id = $2 LIMIT 1")
                .bind(m.id)
                .bind(me)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
        match cur {
            None => {
                sqlx::query("INSERT INTO meet_availabilities (meet_id, member_id, available_dates, available_times, updated_at) VALUES ($1, $2, $3, $4, $5)")
                    .bind(m.id)
                    .bind(me)
                    .bind(&next_dates)
                    .bind(&next_times)
                    .bind(now_ms())
                    .execute(db)
                    .await
                    .map_err(sql_err)?;
            }
            Some((aid, d, t)) if d.as_deref() != Some(next_dates.as_str()) || t.as_deref() != Some(next_times.as_str()) => {
                sqlx::query("UPDATE meet_availabilities SET available_dates = $2, available_times = $3, updated_at = $4 WHERE id = $1")
                    .bind(aid)
                    .bind(&next_dates)
                    .bind(&next_times)
                    .bind(now_ms())
                    .execute(db)
                    .await
                    .map_err(sql_err)?;
            }
            Some(_) => {}
        }
        if m.status == "PENDING" && m.receiver_id == me {
            set_status(&st, &m, "NEGOTIATING").await?;
        }
        Ok(empty(204))
    }
    .await)
}

async fn availability(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let db = db(&st)?;
        let m = access(db, id, me).await?;
        let rows: Vec<(i64, Option<String>, Option<String>, NaiveDateTime)> =
            sqlx::query_as("SELECT member_id, available_dates, available_times, updated_at FROM meet_availabilities WHERE meet_id = $1 ORDER BY id ASC")
                .bind(m.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        let split = |s: &Option<String>| -> Value {
            match s.as_deref() {
                Some(s) if !java::is_blank(s) => Value::from(java::java_split(s, ",")),
                _ => Value::Array(Vec::new()),
            }
        };
        let mut out = Map::new();
        for (member_id, dates, times, updated_at) in &rows {
            let mut o = Map::new();
            o.insert("memberId".into(), Value::from(*member_id));
            o.insert("dates".into(), split(dates));
            o.insert("times".into(), split(times));
            o.insert("updatedAt".into(), Value::from(local_naive(*updated_at)));
            out.insert(member_id.to_string(), Value::Object(o));
        }
        // JS 객체 키 순서 — 회원 번호(배열 첨자 모양 키)는 숫자 순
        let ordered: Map<String, Value> = java::js_entries(&out).into_iter().map(|(k, v)| (k.clone(), v.clone())).collect();
        Ok(json_response(200, &Value::Object(ordered)))
    }
    .await)
}

async fn confirm(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, body, me) = parts(&st, &raw_id, req, true).await?;
        let date = java::json_string(body.get("date"))?;
        let time = java::json_string(body.get("time"))?;
        let m = access(db(&st)?, id, me).await?;
        if m.status != "NEGOTIATING" {
            return Err(bad("날짜 조율 중인 약속만 확정할 수 있습니다."));
        }
        let date = parse_local_date(date.as_deref())?;
        // NEGOTIATING → CONFIRMED라 늘 바뀐다
        let r = sqlx::query("UPDATE meets SET confirmed_date = $2, confirmed_time = $3, status = 'CONFIRMED', updated_at = $4 WHERE id = $1")
            .bind(m.id)
            .bind(date)
            .bind(&time)
            .bind(now_ms())
            .execute(db(&st)?)
            .await
            .map_err(sql_err)?;
        updated(r.rows_affected())?;
        badge(&st, &m);
        Ok(empty(204))
    }
    .await)
}

async fn location(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, body, me) = parts(&st, &raw_id, req, true).await?;
        let name = cast_string(body.get("locationName"), "locationName")?;
        let address = cast_string(body.get("locationAddress"), "locationAddress")?;
        let lat = cast_number(body.get("locationLat"), "locationLat")?;
        let lng = cast_number(body.get("locationLng"), "locationLng")?;
        let m = access(db(&st)?, id, me).await?;
        if m.status == "CANCELLED" || m.status == "COMPLETED" {
            return Err(bad("이미 종료된 약속입니다."));
        }
        // 보내지 않은 칸도 null로 덮어쓴다(TS와 같게)
        let (name, address) = (sanitize(name.as_deref()), sanitize(address.as_deref()));
        let (lat, lng) = (valid_lat(lat)?, valid_lng(lng)?);
        if name != m.location_name || address != m.location_address || lat != m.location_lat || lng != m.location_lng {
            let r = sqlx::query("UPDATE meets SET location_name = $2, location_address = $3, location_lat = $4, location_lng = $5, updated_at = $6 WHERE id = $1")
                .bind(m.id)
                .bind(&name)
                .bind(&address)
                .bind(lat)
                .bind(lng)
                .bind(now_ms())
                .execute(db(&st)?)
                .await
                .map_err(sql_err)?;
            updated(r.rows_affected())?;
        }
        Ok(empty(204))
    }
    .await)
}

async fn cancel(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let m = access(db(&st)?, id, me).await?;
        if m.status == "COMPLETED" {
            return Err(bad("완료된 약속은 취소할 수 없습니다."));
        }
        set_status(&st, &m, "CANCELLED").await?;
        Ok(empty(204))
    }
    .await)
}

async fn complete(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let m = access(db(&st)?, id, me).await?;
        if m.status != "CONFIRMED" {
            return Err(bad("확정된 약속만 완료 처리할 수 있습니다."));
        }
        set_status(&st, &m, "COMPLETED").await?;
        Ok(empty(204))
    }
    .await)
}

async fn messages(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let db = db(&st)?;
        let m = access(db, id, me).await?;
        let rows: Vec<MessageRow> =
            sqlx::query_as(concat!("SELECT ", message_columns!(), " FROM meet_messages WHERE meet_id = $1 ORDER BY created_at ASC, id ASC"))
                .bind(m.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        Ok(json_response(200, &Value::Array(rows.iter().map(message_body).collect())))
    }
    .await)
}

async fn send(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, body, me) = parts(&st, &raw_id, req, true).await?;
        let content = java::json_string(body.get("content"))?;
        let db = db(&st)?;
        let m = access(db, id, me).await?;
        if m.status == "CANCELLED" {
            return Err(bad("취소된 약속에는 메시지를 보낼 수 없습니다."));
        }
        let Some(content) = content.filter(|c| !java::is_blank(c)) else {
            return Err(bad("메시지 내용을 입력하세요."));
        };
        let safe = sanitize(Some(&content)).unwrap_or_default();
        // JS length — UTF-16 단위
        if safe.encode_utf16().count() > 1000 {
            return Err(bad("메시지는 1000자 이하로 입력하세요."));
        }
        let sender: Option<(String, Option<String>)> =
            sqlx::query_as("SELECT name, avatar_url FROM members WHERE id = $1").bind(me).fetch_optional(db).await.map_err(sql_err)?;
        let Some((name, avatar)) = sender else { return Err(AppError::status(404, "사용자를 찾을 수 없습니다.")) };
        let msg: MessageRow = sqlx::query_as(concat!(
            "INSERT INTO meet_messages (meet_id, sender_id, sender_name, sender_avatar, content, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING ",
            message_columns!()
        ))
        .bind(m.id)
        .bind(me)
        .bind(name)
        .bind(avatar)
        .bind(&safe)
        .bind(now_ms())
        .fetch_one(db)
        .await
        .map_err(sql_err)?;
        events::emit(&st, vec![m.requester_id, m.receiver_id], "meet.message", json!({ "meetId": m.id }));
        Ok(json_response(201, &message_body(&msg)))
    }
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_like_js_regex() {
        assert_eq!(sanitize(Some(" <b>안녕</b> 하세요 ")).as_deref(), Some("안녕 하세요"));
        assert_eq!(sanitize(Some("a < b")).as_deref(), Some("a < b"));
        assert_eq!(sanitize(Some("a<b<c>d")).as_deref(), Some("ad"));
        assert_eq!(sanitize(Some("x<\n>y<z")).as_deref(), Some("xy<z"));
        assert_eq!(sanitize(Some("<script>")).as_deref(), Some(""));
        assert_eq!(sanitize(None), None);
    }

    #[test]
    fn local_date_like_js_date_utc() {
        assert_eq!(parse_local_date(Some("2026-12-31")).unwrap().to_string(), "2026-12-31");
        assert_eq!(parse_local_date(Some("0050-01-02")).unwrap().to_string(), "1950-01-02");
        assert_eq!(parse_local_date(Some("0004-02-29")).unwrap().to_string(), "1904-02-29");
        for bad in [None, Some("0000-02-29"), Some("2026-02-30"), Some("2026-13-01"), Some("2026-00-10"), Some(" 2026-01-01"), Some("2026-1-01"), Some("２026-01-01")] {
            assert!(parse_local_date(bad).is_err(), "{bad:?}");
        }
    }
}
