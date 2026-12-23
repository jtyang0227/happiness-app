//! 모임 핵심(R7a) — TS gathering.controller.ts의 GatheringNotificationController·GatheringPlacePollController·GatheringController 1:1
//! (서비스는 gathering.service.ts·gathering-notification.service.ts·gathering-place-poll.service.ts, 알림 일부는 gathering-reminder.service.ts).
//! 목록·상세·장소 투표 조회는 공개, 나머지는 로그인. 응답은 래퍼 없는 JSON.
//! 알림을 만들 때마다 `badge`(gathering) 신호를 낸다. 예매·게시물·출사 기록·AI 등 나머지 모임 경로는 gathering_*.rs.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{get, post, put};
use chrono::{Datelike, NaiveDateTime, Timelike};
use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet};

use super::meet::sanitize;
use super::report::{page_request, spring_page};
use super::{Path, db, empty, int_param, prisma_skip, query, reply, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::events;
use crate::java;
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::response::json_response;

const PERFORMANCE: &str = "PERFORMANCE";
const OUTING: &str = "OUTING";
const MAX_PHASES: usize = 4;
const RECRUITING: &str = "RECRUITING";
const PARTICIPATING: &str = "PARTICIPATING";
const WAITING: &str = "WAITING";
const NOT_PARTICIPATING: &str = "NOT_PARTICIPATING";

pub fn router() -> Router<AppState> {
    Router::new()
        // app.module 순서대로 알림 경로가 `/{id}`보다 먼저 — matchit은 고정 조각을 먼저 보므로 같은 결과
        .route("/api/gatherings/notifications", get(notif_list))
        .route("/api/gatherings/notifications/unread-count", get(notif_unread))
        .route("/api/gatherings/notifications/{id}/read", put(notif_read))
        .route("/api/gatherings/notifications/read-all", post(notif_read_all))
        .route("/api/gatherings/{id}/place-poll", get(poll_get).put(poll_set))
        .route("/api/gatherings/{id}/place-poll/vote", post(poll_vote))
        .route("/api/gatherings", get(list).post(create))
        .route("/api/gatherings/my", get(mine))
        .route("/api/gatherings/{id}", get(detail).put(update).delete(remove))
        .route("/api/gatherings/{id}/participation", post(respond).delete(cancel))
        .route("/api/gatherings/{id}/participants", get(participants))
        .route("/api/gatherings/{id}/close-recruitment", post(close))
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

/// JS length — UTF-16 단위
pub(super) fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// `.slice(0, 300)` 뒤 저장 — 알림 문구 칸(varchar 300)
pub(super) fn slice300(s: String) -> String {
    js::slice_utf16_stored(&s, 300)
}

/// TS clean·sanitize — 태그를 지우고 Java trim
pub(super) fn clean(s: &str) -> String {
    sanitize(Some(s)).unwrap_or_default()
}

/// DB timestamp(µs) → JS Date(ms) — 비교·정렬을 TS와 같게
pub(super) fn ms(d: NaiveDateTime) -> NaiveDateTime {
    chrono::DateTime::from_timestamp_millis(d.and_utc().timestamp_millis()).map_or(d, |x| x.naive_utc())
}

fn opt(v: &Option<String>) -> Value {
    v.clone().map_or(Value::Null, Value::from)
}

#[derive(sqlx::FromRow, Clone)]
struct GatheringRow {
    id: i64,
    beginner_friendly: Option<bool>,
    created_at: NaiveDateTime,
    created_by: i64,
    description: Option<String>,
    detail_description: Option<String>,
    end_date_time: NaiveDateTime,
    fee: Option<String>,
    hashtags: Option<String>,
    location: String,
    location_intro: Option<String>,
    max_participants: i32,
    portrait_consent_rule: Option<bool>,
    preparation_note: Option<String>,
    recruitment_end_date_time: NaiveDateTime,
    reference_image_url: Option<String>,
    shoot_theme: Option<String>,
    spot_id: Option<i64>,
    start_date_time: NaiveDateTime,
    status: String,
    thumbnail_url: Option<String>,
    title: String,
    min_participants: Option<i32>,
    category: Option<String>,
    ticket_vendor: Option<String>,
    ticket_url: Option<String>,
}

macro_rules! g_cols {
    () => {
        "id, beginner_friendly, created_at, created_by, description, detail_description, end_date_time, fee, hashtags, location, location_intro, \
         max_participants, portrait_consent_rule, preparation_note, recruitment_end_date_time, reference_image_url, shoot_theme, spot_id, \
         start_date_time, status, thumbnail_url, title, min_participants, category, ticket_vendor, ticket_url"
    };
}

impl GatheringRow {
    /// Prisma가 돌려주는 Date처럼 밀리초까지만 — 쓸 때는 바꾸지 않은 시각 칸을 다시 쓰지 않는다(COALESCE)
    fn ms(mut self) -> Self {
        self.created_at = ms(self.created_at);
        self.start_date_time = ms(self.start_date_time);
        self.end_date_time = ms(self.end_date_time);
        self.recruitment_end_date_time = ms(self.recruitment_end_date_time);
        self
    }

    fn is_perf(&self) -> bool {
        self.category.as_deref() == Some(PERFORMANCE)
    }
}

#[derive(sqlx::FromRow, Clone)]
struct PartRow {
    id: i64,
    joined_at: NaiveDateTime,
    member_id: i64,
    reason: Option<String>,
    status: String,
}

macro_rules! p_cols {
    () => {
        "id, joined_at, member_id, reason, status"
    };
}

fn participant_body(p: &PartRow) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(p.id));
    o.insert("memberId".into(), Value::from(p.member_id));
    o.insert("status".into(), Value::from(p.status.clone()));
    o.insert("reason".into(), opt(&p.reason));
    o.insert("joinedAt".into(), Value::from(local_naive(p.joined_at)));
    Value::Object(o)
}

async fn find(db: &sqlx::PgPool, id: i64) -> AppResult<Option<GatheringRow>> {
    let row: Option<GatheringRow> = sqlx::query_as(concat!("SELECT ", g_cols!(), " FROM gatherings WHERE id = $1"))
        .bind(id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?;
    Ok(row.map(GatheringRow::ms))
}

async fn find_or_404(db: &sqlx::PgPool, id: i64) -> AppResult<GatheringRow> {
    find(db, id).await?.ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))
}

/// 만든 사람만 — 없는 모임도 403
async fn own(db: &sqlx::PgPool, id: i64, member_id: i64, message: &str) -> AppResult<GatheringRow> {
    let row: Option<GatheringRow> = sqlx::query_as(concat!("SELECT ", g_cols!(), " FROM gatherings WHERE id = $1 AND created_by = $2 LIMIT 1"))
        .bind(id)
        .bind(member_id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?;
    row.map(GatheringRow::ms).ok_or_else(|| AppError::status(403, message))
}

/// 예매 단계 — 모임별 `[{id, name, opensAt}]`(sort_order, id 순)
async fn phases_by_gathering(db: &sqlx::PgPool, ids: &[i64]) -> AppResult<HashMap<i64, Vec<Value>>> {
    let mut map: HashMap<i64, Vec<Value>> = HashMap::new();
    if ids.is_empty() {
        return Ok(map);
    }
    let rows: Vec<(i64, i64, String, NaiveDateTime)> = sqlx::query_as(
        "SELECT id, gathering_id, name, opens_at FROM gathering_ticket_phases WHERE gathering_id = ANY($1) ORDER BY sort_order ASC, id ASC",
    )
    .bind(ids)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    for (id, gid, name, opens_at) in rows {
        let mut o = Map::new();
        o.insert("id".into(), Value::from(id));
        o.insert("name".into(), Value::from(name));
        o.insert("opensAt".into(), Value::from(local_naive(opens_at)));
        map.entry(gid).or_default().push(Value::Object(o));
    }
    Ok(map)
}

/// TS toResponses — 스팟(없어진 스팟이면 null)·참여/대기 인원·예매 단계를 한 번씩 모아 붙인다
async fn to_responses(db: &sqlx::PgPool, list: &[GatheringRow]) -> AppResult<Vec<Map<String, Value>>> {
    if list.is_empty() {
        return Ok(Vec::new());
    }
    let mut spot_ids: Vec<i64> = list.iter().filter_map(|g| g.spot_id).collect();
    spot_ids.sort_unstable();
    spot_ids.dedup();
    let ids: Vec<i64> = list.iter().map(|g| g.id).collect();
    let perf_ids: Vec<i64> = list.iter().filter(|g| g.is_perf()).map(|g| g.id).collect();
    let spots: HashMap<i64, (String, Option<String>, f64, f64)> = if spot_ids.is_empty() {
        HashMap::new()
    } else {
        sqlx::query_as::<_, (i64, String, Option<String>, f64, f64)>("SELECT id, name, region, lat, lng FROM spots WHERE id = ANY($1)")
            .bind(&spot_ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?
            .into_iter()
            .map(|(id, name, region, lat, lng)| (id, (name, region, lat, lng)))
            .collect()
    };
    let counts: HashMap<(i64, String), i64> = sqlx::query_as::<_, (i64, String, i64)>(
        "SELECT gathering_id, status, count(*) FROM gathering_participants WHERE gathering_id = ANY($1) AND status IN ('PARTICIPATING', 'WAITING') GROUP BY gathering_id, status",
    )
    .bind(&ids)
    .fetch_all(db)
    .await
    .map_err(sql_err)?
    .into_iter()
    .map(|(gid, status, n)| ((gid, status), n))
    .collect();
    let phases = phases_by_gathering(db, &perf_ids).await?;
    let count = |gid: i64, st: &str| counts.get(&(gid, st.to_string())).copied().unwrap_or(0);
    Ok(list
        .iter()
        .map(|g| {
            let spot = g.spot_id.and_then(|id| spots.get(&id).map(|s| (id, s)));
            let perf = g.is_perf();
            let mut o = Map::new();
            o.insert("id".into(), Value::from(g.id));
            o.insert("title".into(), Value::from(g.title.clone()));
            o.insert("description".into(), opt(&g.description));
            o.insert("detailDescription".into(), opt(&g.detail_description));
            o.insert("location".into(), Value::from(g.location.clone()));
            o.insert("startDateTime".into(), Value::from(local_naive(g.start_date_time)));
            o.insert("endDateTime".into(), Value::from(local_naive(g.end_date_time)));
            o.insert("maxParticipants".into(), Value::from(g.max_participants));
            o.insert("minParticipants".into(), g.min_participants.map_or(Value::Null, Value::from));
            o.insert("recruitmentEndDateTime".into(), Value::from(local_naive(g.recruitment_end_date_time)));
            o.insert("status".into(), Value::from(g.status.clone()));
            o.insert("thumbnailUrl".into(), opt(&g.thumbnail_url));
            o.insert("preparationNote".into(), opt(&g.preparation_note));
            o.insert("fee".into(), opt(&g.fee));
            o.insert("shootTheme".into(), opt(&g.shoot_theme));
            o.insert("locationIntro".into(), opt(&g.location_intro));
            o.insert("referenceImageUrl".into(), opt(&g.reference_image_url));
            o.insert("hashtags".into(), opt(&g.hashtags));
            o.insert("createdBy".into(), Value::from(g.created_by));
            o.insert("createdAt".into(), Value::from(local_naive(g.created_at)));
            o.insert("spotId".into(), spot.map_or(Value::Null, |(id, _)| Value::from(id)));
            o.insert("spotName".into(), spot.map_or(Value::Null, |(_, s)| Value::from(s.0.clone())));
            o.insert("spotRegion".into(), spot.map_or(Value::Null, |(_, s)| opt(&s.1)));
            o.insert("spotLat".into(), spot.map_or(Value::Null, |(_, s)| Value::from(s.2)));
            o.insert("spotLng".into(), spot.map_or(Value::Null, |(_, s)| Value::from(s.3)));
            o.insert("beginnerFriendly".into(), Value::Bool(g.beginner_friendly == Some(true)));
            o.insert("portraitConsentRule".into(), Value::Bool(g.portrait_consent_rule == Some(true)));
            o.insert("participantCount".into(), Value::from(count(g.id, PARTICIPATING)));
            o.insert("waitingCount".into(), Value::from(count(g.id, WAITING)));
            o.insert("category".into(), Value::from(if perf { PERFORMANCE } else { OUTING }));
            o.insert("ticketVendor".into(), if perf { opt(&g.ticket_vendor) } else { Value::Null });
            o.insert("ticketUrl".into(), if perf { opt(&g.ticket_url) } else { Value::Null });
            o.insert(
                "ticketPhases".into(),
                Value::Array(if perf { phases.get(&g.id).cloned().unwrap_or_default() } else { Vec::new() }),
            );
            o
        })
        .collect())
}

async fn to_response(db: &sqlx::PgPool, g: &GatheringRow) -> AppResult<Value> {
    let mut out = to_responses(db, std::slice::from_ref(g)).await?;
    Ok(Value::Object(out.remove(0)))
}

// ---------- 입력 (TS readGatheringRequest·readTicketInput) ----------

struct TicketInput {
    category: Option<&'static str>,
    vendor: Option<String>,
    url: Option<String>,
    phases: Option<Vec<(String, NaiveDateTime)>>,
}

struct GatheringReq {
    title: Option<String>,
    description: Option<String>,
    detail_description: Option<String>,
    location: Option<String>,
    start: Option<NaiveDateTime>,
    end: Option<NaiveDateTime>,
    max: Option<f64>,
    min: Option<f64>,
    recruitment_end: Option<NaiveDateTime>,
    thumbnail_url: Option<String>,
    preparation_note: Option<String>,
    fee: Option<String>,
    shoot_theme: Option<String>,
    location_intro: Option<String>,
    reference_image_url: Option<String>,
    hashtags: Option<String>,
    spot_id: Option<f64>,
    beginner_friendly: Option<bool>,
    portrait_consent_rule: Option<bool>,
    ticket: TicketInput,
}

/// 객체 리터럴 순서대로 읽는다 — 바꿀 수 없는 값은 400 C002, 그 뒤 공연·전시 입력의 문구 검사
fn read_request(b: &Json) -> AppResult<GatheringReq> {
    let s = |k: &str| java::json_string(b.get(k));
    Ok(GatheringReq {
        title: s("title")?,
        description: s("description")?,
        detail_description: s("detailDescription")?,
        location: s("location")?,
        start: java::json_local_date_time(b.get("startDateTime"))?,
        end: java::json_local_date_time(b.get("endDateTime"))?,
        max: java::json_int(b.get("maxParticipants"))?,
        min: java::json_int(b.get("minParticipants"))?,
        recruitment_end: java::json_local_date_time(b.get("recruitmentEndDateTime"))?,
        thumbnail_url: s("thumbnailUrl")?,
        preparation_note: s("preparationNote")?,
        fee: s("fee")?,
        shoot_theme: s("shootTheme")?,
        location_intro: s("locationIntro")?,
        reference_image_url: s("referenceImageUrl")?,
        hashtags: s("hashtags")?,
        spot_id: java::json_long(b.get("spotId"))?,
        beginner_friendly: java::json_bool(b.get("beginnerFriendly"))?,
        portrait_consent_rule: java::json_bool(b.get("portraitConsentRule"))?,
        ticket: read_ticket(b)?,
    })
}

/// TS readTicketInput — 형식만 검사, 모임 시작 시각과의 비교는 저장할 때
fn read_ticket(b: &Json) -> AppResult<TicketInput> {
    let mut category = None;
    if let Some(raw) = java::json_string(b.get("category"))?.filter(|r| !java::is_blank(r)) {
        category = match js::trim(&raw).to_uppercase().as_str() {
            OUTING => Some(OUTING),
            PERFORMANCE => Some(PERFORMANCE),
            _ => return Err(bad("모임 종류는 출사 또는 공연·전시만 고를 수 있습니다.")),
        };
    }
    let vendor = java::json_string(b.get("ticketVendor"))?.map(|v| clean(&v));
    if vendor.as_deref().is_some_and(|v| utf16_len(v) > 50) {
        return Err(bad("예매처 이름은 50자 이하로 적어 주세요."));
    }
    let url = java::json_string(b.get("ticketUrl"))?.map(|u| js::trim(&u).to_string());
    if let Some(u) = url.as_deref().filter(|u| !u.is_empty()) {
        if utf16_len(u) > 500 {
            return Err(bad("예매 링크는 500자 이하여야 합니다."));
        }
        let ok = reqwest::Url::parse(u).is_ok_and(|x| x.scheme() == "http" || x.scheme() == "https");
        if !ok {
            return Err(bad("예매 링크는 http 또는 https 주소여야 합니다."));
        }
    }
    let phases = match b.get("ticketPhases") {
        None | Some(Value::Null) => None,
        Some(Value::Array(a)) => {
            if a.len() > MAX_PHASES {
                return Err(bad(&format!("예매 단계는 {MAX_PHASES}개까지 적을 수 있습니다.")));
            }
            let mut out = Vec::with_capacity(a.len());
            for p in a {
                // `(p ?? {}).name` — 객체가 아니면 키가 없는 것과 같다
                let o = p.as_object();
                let name = clean(o.map(|o| java::json_string(o.get("name"))).transpose()?.flatten().as_deref().unwrap_or(""));
                if name.is_empty() {
                    return Err(bad("예매 단계 이름을 적어 주세요."));
                }
                if utf16_len(&name) > 30 {
                    return Err(bad("예매 단계 이름은 30자 이하로 적어 주세요."));
                }
                let opens = o.map(|o| java::json_local_date_time(o.get("opensAt"))).transpose()?.flatten();
                let Some(opens) = opens else { return Err(bad("예매 오픈 시각을 적어 주세요.")) };
                out.push((name, opens));
            }
            Some(out)
        }
        Some(_) => return Err(AppError::of(crate::response::ErrorCode::INVALID_INPUT)),
    };
    Ok(TicketInput { category, vendor, url, phases })
}

/// 최소 인원(선택) — 0·null이면 제한 없음, 1 이상·최대 인원 이하
fn check_min(min: Option<f64>, max: f64) -> AppResult<Option<i32>> {
    let Some(m) = min.filter(|m| *m != 0.0) else { return Ok(None) };
    if m < 1.0 {
        return Err(bad("최소 인원은 1명 이상이어야 합니다."));
    }
    if m > max {
        return Err(bad("최소 인원은 최대 참여 인원보다 클 수 없습니다."));
    }
    Ok(Some(m as i32))
}

fn check_phases(phases: &[(String, NaiveDateTime)], start: NaiveDateTime) -> AppResult<()> {
    if phases.iter().any(|(_, opens)| !(*opens < start)) {
        return Err(bad("예매 오픈 시각은 모임 시작 시간 이전이어야 합니다."));
    }
    Ok(())
}

/// 예매 단계 통째로 바꾸기 — 오픈 시각 순(같으면 넣은 순), 만든 시각은 하나
async fn replace_phases(db: &sqlx::PgPool, gid: i64, phases: &[(String, NaiveDateTime)]) -> AppResult<()> {
    sqlx::query("DELETE FROM gathering_ticket_phases WHERE gathering_id = $1").bind(gid).execute(db).await.map_err(sql_err)?;
    let mut sorted: Vec<&(String, NaiveDateTime)> = phases.iter().collect();
    sorted.sort_by_key(|p| p.1);
    let created = now_ms();
    for (i, (name, opens)) in sorted.into_iter().enumerate() {
        sqlx::query("INSERT INTO gathering_ticket_phases (gathering_id, name, opens_at, sort_order, created_at) VALUES ($1, $2, $3, $4, $5)")
            .bind(gid)
            .bind(name)
            .bind(opens)
            .bind(i as i32)
            .bind(created)
            .execute(db)
            .await
            .map_err(sql_err)?;
    }
    Ok(())
}

async fn resolve_spot(db: &sqlx::PgPool, spot: Option<f64>) -> AppResult<Option<i64>> {
    let Some(s) = spot.filter(|s| *s != 0.0) else { return Ok(None) };
    let found: Option<i64> = sqlx::query_scalar("SELECT id FROM spots WHERE id = $1").bind(big(s)?).fetch_optional(db).await.map_err(sql_err)?;
    found.map(Some).ok_or_else(|| bad("출사 스팟을 찾을 수 없습니다."))
}

// ---------- 알림 (TS GatheringNotificationService·GatheringReminderService 일부) ----------

const WEEKDAYS: [&str; 7] = ["일", "월", "화", "수", "목", "금", "토"];

/// 벽시계 시각(한국 시간 그대로 저장된 값) → "3월 27일(토) 10:00"
fn label(d: NaiveDateTime) -> String {
    format!(
        "{}월 {}일({}) {:02}:{:02}",
        d.month(),
        d.day(),
        WEEKDAYS[d.weekday().num_days_from_sunday() as usize],
        d.hour(),
        d.minute()
    )
}

async fn notify(st: &AppState, db: &sqlx::PgPool, member_id: i64, gathering_id: i64, kind: &str, message: &str, related: Option<i64>) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO gathering_notifications (member_id, gathering_id, type, message, related_post_id, is_read, created_at) VALUES ($1, $2, $3, $4, $5, false, $6)",
    )
    .bind(member_id)
    .bind(gathering_id)
    .bind(kind)
    .bind(message)
    .bind(related)
    .bind(now_ms())
    .execute(db)
    .await
    .map_err(sql_err)?;
    events::emit(st, vec![member_id], "badge", json!({ "kind": "gathering" }));
    Ok(())
}

/// 호출한 동작에 영향 없게 실패는 로그만
pub(super) async fn notify_safe(st: &AppState, db: &sqlx::PgPool, member_id: i64, gathering_id: i64, kind: &str, message: &str) {
    notify_post_safe(st, db, member_id, gathering_id, kind, message, None).await;
}

/// 게시물(또는 단계·투표) id를 함께 남기는 알림 — 실패는 로그만
pub(super) async fn notify_post_safe(st: &AppState, db: &sqlx::PgPool, member_id: i64, gathering_id: i64, kind: &str, message: &str, related: Option<i64>) {
    if let Err(e) = notify(st, db, member_id, gathering_id, kind, message, related).await {
        tracing::error!("[GATHERING_NOTIFICATION] {kind} 알림 실패: gatheringId={gathering_id}, memberId={member_id}: {}", e.message);
    }
}

/// TS notifyManySafe — 여러 명에게 같은 알림을 INSERT 한 번으로(같은 시각, 받는 순서대로 id).
/// 실패하면 한 명씩 다시 써서 한 사람의 실패가 다른 사람 알림을 막지 않게 한다.
pub(super) async fn notify_many_safe(st: &AppState, db: &sqlx::PgPool, member_ids: &[i64], gathering_id: i64, kind: &str, message: &str, related: Option<i64>) {
    match member_ids {
        [] => return,
        [one] => return notify_post_safe(st, db, *one, gathering_id, kind, message, related).await,
        _ => {}
    }
    let r = sqlx::query(
        "INSERT INTO gathering_notifications (member_id, gathering_id, type, message, related_post_id, is_read, created_at) \
         SELECT m, $2, $3, $4, $5, false, $6 FROM UNNEST($1::bigint[]) WITH ORDINALITY AS u(m, n) ORDER BY n",
    )
    .bind(member_ids)
    .bind(gathering_id)
    .bind(kind)
    .bind(message)
    .bind(related)
    .bind(now_ms())
    .execute(db)
    .await;
    if let Err(e) = r {
        tracing::warn!(
            "[GATHERING_NOTIFICATION] {kind} 한 번에 쓰기 실패, 한 명씩 다시: gatheringId={gathering_id}, {}명: {e}",
            member_ids.len()
        );
        for m in member_ids {
            notify_post_safe(st, db, *m, gathering_id, kind, message, related).await;
        }
        return;
    }
    events::emit(st, member_ids.to_vec(), "badge", json!({ "kind": "gathering" }));
}

/// 같은 모임·같은 종류·같은 회원 알림이 이미 있는지 — 리마인더 중복 방지
async fn already_sent(db: &sqlx::PgPool, gathering_id: i64, kind: &str, member_id: i64) -> AppResult<bool> {
    sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM gathering_notifications WHERE gathering_id = $1 AND type = $2 AND member_id = $3)")
        .bind(gathering_id)
        .bind(kind)
        .bind(member_id)
        .fetch_one(db)
        .await
        .map_err(sql_err)
}

async fn participating_count(db: &sqlx::PgPool, gathering_id: i64) -> AppResult<i64> {
    sqlx::query_scalar("SELECT count(*) FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING'")
        .bind(gathering_id)
        .fetch_one(db)
        .await
        .map_err(sql_err)
}

/// 한 상태의 참여 기록 회원(id 순)
async fn members_with_status(db: &sqlx::PgPool, gathering_id: i64, statuses: &[&str]) -> AppResult<Vec<i64>> {
    let statuses: Vec<String> = statuses.iter().map(|s| s.to_string()).collect();
    sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = ANY($2) ORDER BY id ASC")
        .bind(gathering_id)
        .bind(&statuses)
        .fetch_all(db)
        .await
        .map_err(sql_err)
}

/// 참여 응답으로 정원이 찼을 때 만든 사람에게 1회
async fn notify_if_full(st: &AppState, db: &sqlx::PgPool, g: &GatheringRow) {
    let r: AppResult<()> = async {
        if participating_count(db, g.id).await? < i64::from(g.max_participants) {
            return Ok(());
        }
        if already_sent(db, g.id, "GATHERING_FULL", g.created_by).await? {
            return Ok(());
        }
        let msg = slice300(format!("'{}' 정원 {}명이 다 찼어요. 이제 신청하는 사람은 대기자로 등록돼요.", g.title, g.max_participants));
        notify_safe(st, db, g.created_by, g.id, "GATHERING_FULL", &msg).await;
        Ok(())
    }
    .await;
    if let Err(e) = r {
        tracing::error!("[GATHERING_REMINDER] 정원 마감 알림 실패: gatheringId={}: {}", g.id, e.message);
    }
}

/// 모집 마감 때 최소 인원 미달이면 만든 사람에게
async fn notify_if_min_not_met(st: &AppState, db: &sqlx::PgPool, g: &GatheringRow) {
    let r: AppResult<()> = async {
        let Some(min) = g.min_participants else { return Ok(()) };
        let n = participating_count(db, g.id).await?;
        if n >= i64::from(min) {
            return Ok(());
        }
        if already_sent(db, g.id, "MIN_NOT_MET", g.created_by).await? {
            return Ok(());
        }
        let msg = slice300(format!(
            "'{}' 모집이 끝났지만 최소 인원 {min}명에 못 미쳐요(참여 {n}명). 일정 변경이나 취소를 검토해 주세요.",
            g.title
        ));
        notify_safe(st, db, g.created_by, g.id, "MIN_NOT_MET", &msg).await;
        Ok(())
    }
    .await;
    if let Err(e) = r {
        tracing::error!("[GATHERING_REMINDER] 최소 인원 알림 실패: gatheringId={}: {}", g.id, e.message);
    }
}

/// 새 모임 → 만든 사람의 팔로워(서로 차단한 사람 제외)
async fn notify_followers_of_new(st: &AppState, db: &sqlx::PgPool, g: &GatheringRow) {
    let r: AppResult<()> = async {
        // TS처럼 정렬 없이 — 알림 순서도 같은 실행 계획을 따른다
        let followers: Vec<i64> =
            sqlx::query_scalar("SELECT follower_id FROM follows WHERE following_id = $1").bind(g.created_by).fetch_all(db).await.map_err(sql_err)?;
        if followers.is_empty() {
            return Ok(());
        }
        let blocks: Vec<(i64, i64)> = sqlx::query_as("SELECT blocker_id, blocked_id FROM member_blocks WHERE blocker_id = $1 OR blocked_id = $1")
            .bind(g.created_by)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
        let blocked: HashSet<i64> = blocks.into_iter().map(|(a, b)| if a == g.created_by { b } else { a }).collect();
        let creator: Option<String> =
            sqlx::query_scalar("SELECT name FROM members WHERE id = $1").bind(g.created_by).fetch_optional(db).await.map_err(sql_err)?;
        let msg = slice300(format!(
            "{}님이 새 {} 모임을 열었어요: '{}' · {}",
            creator.as_deref().unwrap_or("팔로우한 작가"),
            if g.is_perf() { "공연·전시" } else { "출사" },
            g.title,
            label(g.start_date_time)
        ));
        let to: Vec<i64> = followers.into_iter().filter(|f| *f != g.created_by && !blocked.contains(f)).collect();
        notify_many_safe(st, db, &to, g.id, "NEW_GATHERING", &msg, None).await;
        Ok(())
    }
    .await;
    if let Err(e) = r {
        tracing::error!("[GATHERING_REMINDER] 새 모임 알림 실패: gatheringId={}: {}", g.id, e.message);
    }
}

/// 일정·장소 변경 알림 — 시작 시각이나 장소가 실제로 바뀌었고 끝나지 않은 모임이면 참여자·대기자에게
async fn notify_schedule_changed(st: &AppState, db: &sqlx::PgPool, before: &GatheringRow, after: &GatheringRow) -> AppResult<()> {
    let time_changed = before.start_date_time != after.start_date_time;
    let place_changed = before.location != after.location;
    if (!time_changed && !place_changed) || after.status == "ENDED" {
        return Ok(());
    }
    let what = if time_changed && place_changed {
        "일정과 장소가"
    } else if time_changed {
        "일정이"
    } else {
        "장소가"
    };
    let msg = slice300(format!("'{}' {what} 바뀌었습니다: {} · {}", after.title, label(after.start_date_time), after.location));
    let to = members_with_status(db, after.id, &[PARTICIPATING, WAITING]).await?;
    notify_many_safe(st, db, &to, after.id, "SCHEDULE_CHANGED", &msg, None).await;
    Ok(())
}

/// 모집 마감 알림 — 참여자, 그다음 대기자
async fn notify_closed(st: &AppState, db: &sqlx::PgPool, g: &GatheringRow) -> AppResult<()> {
    let msg = format!("'{}' 모집이 마감되었습니다.", g.title);
    for status in [PARTICIPATING, WAITING] {
        let to = members_with_status(db, g.id, &[status]).await?;
        notify_many_safe(st, db, &to, g.id, "RECRUITMENT_CLOSED", &msg, None).await;
    }
    Ok(())
}

// ---------- 장소 투표 (TS GatheringPlacePollService) ----------

#[derive(sqlx::FromRow)]
struct OptionRow {
    id: i64,
    label: String,
    spot_id: Option<i64>,
}

async fn poll_counts(db: &sqlx::PgPool, gathering_id: i64) -> AppResult<HashMap<i64, i64>> {
    Ok(sqlx::query_as::<_, (i64, i64)>("SELECT option_id, count(*) FROM gathering_place_votes WHERE gathering_id = $1 GROUP BY option_id")
        .bind(gathering_id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?
        .into_iter()
        .collect())
}

async fn poll_options(db: &sqlx::PgPool, gathering_id: i64) -> AppResult<Vec<OptionRow>> {
    sqlx::query_as("SELECT id, label, spot_id FROM gathering_place_options WHERE gathering_id = $1 ORDER BY id ASC")
        .bind(gathering_id)
        .fetch_all(db)
        .await
        .map_err(sql_err)
}

/// id 순으로 가장 많은 표(동점은 먼저 등록된 후보, 0표면 없음)
fn winner<'a>(options: &'a [OptionRow], counts: &HashMap<i64, i64>) -> Option<&'a OptionRow> {
    let mut best = None;
    let mut best_count = 0;
    for o in options {
        let c = counts.get(&o.id).copied().unwrap_or(0);
        if c > best_count {
            best = Some(o);
            best_count = c;
        }
    }
    best
}

async fn get_poll(db: &sqlx::PgPool, gathering_id: i64, viewer: Option<i64>) -> AppResult<Value> {
    let g = find_or_404(db, gathering_id).await?;
    let options = poll_options(db, g.id).await?;
    let counts = poll_counts(db, g.id).await?;
    let open = g.status == RECRUITING;
    let w = if open { None } else { winner(&options, &counts) };
    let mut my_option = Value::Null;
    if let Some(v) = viewer {
        let found: Option<i64> = sqlx::query_scalar("SELECT option_id FROM gathering_place_votes WHERE gathering_id = $1 AND member_id = $2 LIMIT 1")
            .bind(g.id)
            .bind(v)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
        my_option = found.map_or(Value::Null, Value::from);
    }
    let items: Vec<Value> = options
        .iter()
        .map(|o| {
            let mut m = Map::new();
            m.insert("id".into(), Value::from(o.id));
            m.insert("label".into(), Value::from(o.label.clone()));
            m.insert("spotId".into(), o.spot_id.map_or(Value::Null, Value::from));
            m.insert("voteCount".into(), Value::from(counts.get(&o.id).copied().unwrap_or(0)));
            Value::Object(m)
        })
        .collect();
    let mut out = Map::new();
    out.insert("options".into(), Value::Array(items));
    out.insert("totalVotes".into(), Value::from(counts.values().sum::<i64>()));
    out.insert("open".into(), Value::Bool(open));
    out.insert("myOptionId".into(), my_option);
    out.insert("winnerOptionId".into(), w.map_or(Value::Null, |o| Value::from(o.id)));
    Ok(Value::Object(out))
}

/// 모집 마감 시 — 바꿀 장소(이름, 후보에 스팟이 있으면 스팟). 알림은 여기서
async fn apply_winner(st: &AppState, db: &sqlx::PgPool, g: &GatheringRow) -> AppResult<Option<(String, Option<i64>)>> {
    apply_winner_for(st, db, g.id, &g.title).await
}

/// TS GatheringPlacePollService.applyWinner — 모집 마감·모집 중 출사 시작(gathering_snapday)이 함께 쓴다
pub(super) async fn apply_winner_for(st: &AppState, db: &sqlx::PgPool, gathering_id: i64, title: &str) -> AppResult<Option<(String, Option<i64>)>> {
    let options = poll_options(db, gathering_id).await?;
    if options.is_empty() {
        return Ok(None);
    }
    let counts = poll_counts(db, gathering_id).await?;
    let Some(w) = winner(&options, &counts) else { return Ok(None) };
    tracing::info!("[GATHERING] 장소 확정: gatheringId={gathering_id}, optionId={}", w.id);
    let msg = slice300(format!("'{title}' 장소가 '{}'(으)로 정해졌어요.", w.label));
    for status in [PARTICIPATING, WAITING] {
        let to = members_with_status(db, gathering_id, &[status]).await?;
        notify_many_safe(st, db, &to, gathering_id, "PLACE_DECIDED", &msg, None).await;
    }
    Ok(Some((w.label.clone(), w.spot_id)))
}

/// 장소 투표 쪽 Map 값 toString — 글자 그대로, 객체·배열은 JSON.stringify, 그 밖은 JS String()
fn poll_to_string(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Object(_) | Value::Array(_) | Value::Null => java::json_stringify(v),
        other => js::string_of(other),
    }
}

/// Java Long.parseLong — 앞뒤 공백·소수 불가, JS 안전 정수까지
fn parse_long(s: &str) -> Option<f64> {
    if !java::is_int_text(s) {
        return None;
    }
    let n = js::str_to_number(s);
    (n.abs() <= 9_007_199_254_740_991.0).then_some(n)
}

// ---------- 처리기 ----------

/// 가드(401) → ParseIntPipe(400) — 본문 변환은 그 뒤 각 처리기에서
async fn parts(st: &AppState, raw_id: &str, req: Request, with_body: bool) -> AppResult<(i64, Json, i64)> {
    let p = split(req, with_body).await?;
    let user = auth::require(st, &p.headers).await?;
    let id = parse_id(raw_id)?;
    Ok((id, p.body, user.id))
}

async fn notif_list(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let uri = req.uri().clone();
        let p = split(req, false).await?;
        let user = auth::require(&st, &p.headers).await?;
        let page = int_param(&uri, "page", 0)?;
        let size = int_param(&uri, "size", 20)?.min(50);
        page_request(page as f64, size as f64)?;
        let (skip, take) = (prisma_skip((page * size) as f64)?, prisma_skip(size as f64)?);
        let db = db(&st)?;
        let rows: Vec<(i64, i64, String, String, Option<i64>, bool, NaiveDateTime)> = sqlx::query_as(
            "SELECT id, gathering_id, type, message, related_post_id, is_read, created_at FROM gathering_notifications \
             WHERE member_id = $1 AND type <> 'AGENT_JOB' ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3",
        )
        .bind(user.id)
        .bind(take)
        .bind(skip)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        // 해피에게 맡긴 일(AGENT_JOB)은 알림이 아니라 상태 저장용 행이라 목록에서 뺀다(늘 읽음이라 배지 수에도 안 든다)
        let total: i64 = sqlx::query_scalar("SELECT count(*) FROM gathering_notifications WHERE member_id = $1 AND type <> 'AGENT_JOB'")
            .bind(user.id)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        let content: Vec<Value> = rows
            .into_iter()
            .map(|(id, gid, kind, message, related, read, created_at)| {
                let mut o = Map::new();
                o.insert("id".into(), Value::from(id));
                o.insert("gatheringId".into(), Value::from(gid));
                o.insert("type".into(), Value::from(kind));
                o.insert("message".into(), Value::from(message));
                o.insert("relatedPostId".into(), related.map_or(Value::Null, Value::from));
                o.insert("read".into(), Value::Bool(read));
                o.insert("createdAt".into(), Value::from(local_naive(created_at)));
                Value::Object(o)
            })
            .collect();
        Ok(json_response(200, &spring_page(content, page as f64, size as f64, total)))
    }
    .await)
}

async fn notif_unread(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let n: i64 = sqlx::query_scalar("SELECT count(*) FROM gathering_notifications WHERE member_id = $1 AND is_read = false")
            .bind(user.id)
            .fetch_one(db(&st)?)
            .await
            .map_err(sql_err)?;
        Ok(json_response(200, &json!({ "count": n })))
    }
    .await)
}

async fn notif_read(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let db = db(&st)?;
        let n: Option<(i64, i64, bool)> = sqlx::query_as("SELECT id, member_id, is_read FROM gathering_notifications WHERE id = $1")
            .bind(id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
        let Some((nid, member_id, is_read)) = n else { return Err(AppError::status(404, "알림을 찾을 수 없습니다.")) };
        if member_id != me {
            return Err(AppError::status(403, "본인의 알림만 읽음 처리할 수 있습니다."));
        }
        if !is_read {
            sqlx::query("UPDATE gathering_notifications SET is_read = true WHERE id = $1").bind(nid).execute(db).await.map_err(sql_err)?;
            events::emit(&st, vec![me], "badge", json!({ "kind": "gathering" }));
        }
        Ok(empty(204))
    }
    .await)
}

async fn notif_read_all(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let r = sqlx::query("UPDATE gathering_notifications SET is_read = true WHERE member_id = $1 AND is_read = false")
            .bind(user.id)
            .execute(db(&st)?)
            .await
            .map_err(sql_err)?;
        if r.rows_affected() > 0 {
            events::emit(&st, vec![user.id], "badge", json!({ "kind": "gathering" }));
        }
        Ok(empty(204))
    }
    .await)
}

async fn poll_get(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::resolve(&st, &headers).await;
        let id = parse_id(&raw_id)?;
        Ok(json_response(200, &get_poll(db(&st)?, id, user.map(|u| u.id)).await?))
    }
    .await)
}

async fn poll_set(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, body, me) = parts(&st, &raw_id, req, true).await?;
        let items: Vec<Map<String, Value>> = match body.get("options") {
            None | Some(Value::Null) => Vec::new(),
            Some(Value::Array(a)) => {
                let mut out = Vec::with_capacity(a.len());
                for o in a {
                    let Value::Object(m) = o else { return Err(bad("장소 후보 형식이 올바르지 않습니다.")) };
                    out.push(m.clone());
                }
                out
            }
            Some(_) => return Err(bad("options는 배열이어야 합니다.")),
        };
        let db = db(&st)?;
        let g = own(db, id, me, "모임을 만든 사람만 장소 후보를 정할 수 있어요.").await?;
        if g.status != RECRUITING {
            return Err(bad("모집 중인 모임에서만 장소 투표를 열 수 있어요."));
        }
        let votes: i64 =
            sqlx::query_scalar("SELECT count(*) FROM gathering_place_votes WHERE gathering_id = $1").bind(g.id).fetch_one(db).await.map_err(sql_err)?;
        if votes > 0 {
            return Err(AppError::status(409, "이미 투표가 시작돼 후보를 바꿀 수 없어요."));
        }
        if !items.is_empty() && !(2..=5).contains(&items.len()) {
            return Err(bad("장소 후보는 2~5개로 정해 주세요."));
        }
        let mut next: Vec<(Option<i64>, String)> = Vec::with_capacity(items.len());
        for it in &items {
            let mut spot_id: Option<f64> = None;
            if let Some(raw) = it.get("spotId").filter(|v| !v.is_null())
                && !java::is_blank(&poll_to_string(raw))
            {
                spot_id = match raw {
                    Value::Number(n) => Some(n.as_f64().unwrap_or(f64::NAN).trunc()),
                    other => parse_long(&poll_to_string(other)),
                };
                if spot_id.is_none() {
                    return Err(bad("스팟 id가 올바르지 않습니다."));
                }
            }
            let spot: Option<(i64, String)> = match spot_id {
                Some(n) => sqlx::query_as("SELECT id, name FROM spots WHERE id = $1").bind(big(n)?).fetch_optional(db).await.map_err(sql_err)?,
                None => None,
            };
            if spot_id.is_some() && spot.is_none() {
                return Err(bad("출사 스팟을 찾을 수 없습니다."));
            }
            let mut label = match it.get("label").filter(|v| !v.is_null()) {
                Some(v) => clean(&poll_to_string(v)),
                None => String::new(),
            };
            if label.is_empty()
                && let Some((_, name)) = &spot
            {
                label = name.clone();
            }
            if label.is_empty() {
                return Err(bad("장소 후보 이름을 입력해 주세요."));
            }
            if utf16_len(&label) > 100 {
                return Err(bad("장소 후보 이름은 100자 이내로 입력해 주세요."));
            }
            next.push((spot.map(|s| s.0), label));
        }
        let mut tx = db.begin().await.map_err(sql_err)?;
        sqlx::query("DELETE FROM gathering_place_options WHERE gathering_id = $1").bind(g.id).execute(&mut *tx).await.map_err(sql_err)?;
        for (spot, label) in &next {
            sqlx::query("INSERT INTO gathering_place_options (gathering_id, spot_id, label, created_at) VALUES ($1, $2, $3, $4)")
                .bind(g.id)
                .bind(spot)
                .bind(label)
                .bind(now_ms())
                .execute(&mut *tx)
                .await
                .map_err(sql_err)?;
        }
        tx.commit().await.map_err(sql_err)?;
        tracing::info!("[GATHERING] 장소 후보 설정: gatheringId={id}, count={}", next.len());
        Ok(json_response(200, &get_poll(db, id, Some(me)).await?))
    }
    .await)
}

async fn poll_vote(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, body, me) = parts(&st, &raw_id, req, true).await?;
        let option_id: Option<f64> = match body.get("optionId") {
            None | Some(Value::Null) => None,
            Some(Value::Number(n)) => Some(n.as_f64().unwrap_or(f64::NAN).trunc()),
            Some(v) => {
                let s = poll_to_string(v);
                if !java::is_int_text(&s) {
                    return Err(bad("후보 id가 올바르지 않습니다."));
                }
                Some(js::str_to_number(&s))
            }
        };
        let db = db(&st)?;
        let g = find_or_404(db, id).await?;
        if g.status != RECRUITING {
            return Err(bad("모집이 끝나 투표할 수 없어요."));
        }
        let p: Option<String> = sqlx::query_scalar("SELECT status FROM gathering_participants WHERE gathering_id = $1 AND member_id = $2 LIMIT 1")
            .bind(g.id)
            .bind(me)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
        if !matches!(p.as_deref(), Some(PARTICIPATING | WAITING)) {
            return Err(AppError::status(403, "참여 신청한 사람만 투표할 수 있어요."));
        }
        let Some(option_id) = option_id else { return Err(bad("투표할 후보를 골라 주세요.")) };
        let option: Option<(i64, i64)> = sqlx::query_as("SELECT id, gathering_id FROM gathering_place_options WHERE id = $1")
            .bind(big(option_id)?)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
        let Some((oid, _)) = option.filter(|o| o.1 == g.id) else { return Err(AppError::status(404, "장소 후보를 찾을 수 없습니다.")) };
        let v: Option<(i64, i64)> = sqlx::query_as("SELECT id, option_id FROM gathering_place_votes WHERE gathering_id = $1 AND member_id = $2 LIMIT 1")
            .bind(g.id)
            .bind(me)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
        match v {
            None => {
                sqlx::query("INSERT INTO gathering_place_votes (gathering_id, member_id, option_id, voted_at) VALUES ($1, $2, $3, $4)")
                    .bind(g.id)
                    .bind(me)
                    .bind(oid)
                    .bind(now_ms())
                    .execute(db)
                    .await
                    .map_err(sql_err)?;
            }
            Some((vid, cur)) if cur != oid => {
                sqlx::query("UPDATE gathering_place_votes SET option_id = $2, voted_at = $3 WHERE id = $1")
                    .bind(vid)
                    .bind(oid)
                    .bind(now_ms())
                    .execute(db)
                    .await
                    .map_err(sql_err)?;
            }
            Some(_) => {}
        }
        Ok(json_response(200, &get_poll(db, id, Some(me)).await?))
    }
    .await)
}

async fn list(State(st): State<AppState>, uri: Uri) -> Response {
    reply(async {
        let uri = &uri;
        let status = query(uri, "status").filter(|s| !java::is_blank(s));
        let page = int_param(uri, "page", 0)?;
        let size = int_param(uri, "size", 20)?.min(50);
        page_request(page as f64, size as f64)?;
        let (skip, take) = (prisma_skip((page * size) as f64)?, prisma_skip(size as f64)?);
        let db = db(&st)?;
        let rows: Vec<GatheringRow> = sqlx::query_as(concat!(
            "SELECT ",
            g_cols!(),
            " FROM gatherings WHERE ($1::text IS NULL OR status = $1) ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3"
        ))
        .bind(&status)
        .bind(take)
        .bind(skip)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let total: i64 = sqlx::query_scalar("SELECT count(*) FROM gatherings WHERE ($1::text IS NULL OR status = $1)")
            .bind(&status)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        let rows: Vec<GatheringRow> = rows.into_iter().map(GatheringRow::ms).collect();
        let content = to_responses(db, &rows).await?.into_iter().map(Value::Object).collect();
        Ok(json_response(200, &spring_page(content, page as f64, size as f64, total)))
    }
    .await)
}

async fn mine(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let db = db(&st)?;
        let created: Vec<GatheringRow> = sqlx::query_as(concat!("SELECT ", g_cols!(), " FROM gatherings WHERE created_by = $1"))
            .bind(user.id)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
        let created_ids: HashSet<i64> = created.iter().map(|g| g.id).collect();
        let parts: Vec<(i64, String)> =
            sqlx::query_as("SELECT gathering_id, status FROM gathering_participants WHERE member_id = $1 AND status IN ('PARTICIPATING', 'WAITING')")
                .bind(user.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        let mut other: Vec<i64> = parts.iter().map(|p| p.0).filter(|id| !created_ids.contains(id)).collect();
        other.sort_unstable();
        other.dedup();
        let joined: Vec<GatheringRow> = if other.is_empty() {
            Vec::new()
        } else {
            sqlx::query_as(concat!("SELECT ", g_cols!(), " FROM gatherings WHERE id = ANY($1)")).bind(&other).fetch_all(db).await.map_err(sql_err)?
        };
        let mut all: Vec<GatheringRow> = created.into_iter().chain(joined).map(GatheringRow::ms).collect();
        all.sort_by(|a, b| b.created_at.cmp(&a.created_at).then(b.id.cmp(&a.id)));
        let my_status: HashMap<i64, String> = parts.into_iter().collect();
        let rows = to_responses(db, &all).await?;
        let out: Vec<Value> = rows
            .into_iter()
            .zip(&all)
            .map(|(mut r, g)| {
                r.insert("myStatus".into(), Value::from(my_status.get(&g.id).cloned().unwrap_or_else(|| "CREATOR".into())));
                Value::Object(r)
            })
            .collect();
        Ok(json_response(200, &Value::Array(out)))
    }
    .await)
}

async fn detail(State(st): State<AppState>, Path(raw_id): Path<String>) -> Response {
    reply(async {
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        let g = find_or_404(db, id).await?;
        Ok(json_response(200, &to_response(db, &g).await?))
    }
    .await)
}

async fn create(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let r = read_request(&p.body)?;
        let db = db(&st)?;
        let g = insert(&st, db, user.id, r).await?;
        Ok(json_response(201, &to_response(db, &g).await?))
    }
    .await)
}

/// 출사 투표 확정(R7e)이 만드는 모임 — TS OutingPollService.confirm이 GatheringService.create에 넘기는 값(나머지 칸은 null)
pub(super) struct PollGathering {
    pub title: Option<String>,
    pub description: Option<String>,
    pub location: Option<String>,
    pub start: NaiveDateTime,
    pub end: NaiveDateTime,
    pub max: f64,
    pub min: Option<f64>,
    pub recruitment_end: NaiveDateTime,
}

/// TS GatheringService.create를 출사 투표 확정에서 — 같은 검사·저장·팔로워 알림, 만든 모임 id
pub(super) async fn create_for_poll(st: &AppState, db: &sqlx::PgPool, creator: i64, p: PollGathering) -> AppResult<i64> {
    let r = GatheringReq {
        title: p.title,
        description: p.description,
        detail_description: None,
        location: p.location,
        start: Some(p.start),
        end: Some(p.end),
        max: Some(p.max),
        min: p.min,
        recruitment_end: Some(p.recruitment_end),
        thumbnail_url: None,
        preparation_note: None,
        fee: None,
        shoot_theme: None,
        location_intro: None,
        reference_image_url: None,
        hashtags: None,
        spot_id: None,
        beginner_friendly: None,
        portrait_consent_rule: None,
        ticket: TicketInput { category: None, vendor: None, url: None, phases: None },
    };
    Ok(insert(st, db, creator, r).await?.id)
}

/// 해피 맡기기(TS GatheringAgentService.start) — readGatheringRequest → 시작 시각·인원 검사(check) → GatheringService.create, 만든 모임 id
pub(super) async fn create_for_agent(
    st: &AppState,
    db: &sqlx::PgPool,
    creator: i64,
    body: &Json,
    check: impl FnOnce(Option<NaiveDateTime>, Option<f64>) -> AppResult<()>,
) -> AppResult<i64> {
    let r = read_request(body)?;
    check(r.start, r.max)?;
    Ok(insert(st, db, creator, r).await?.id)
}

/// TS GatheringService.create — 검사 → 저장 → 예매 단계 → 팔로워에게 새 모임 알림
async fn insert(st: &AppState, db: &sqlx::PgPool, creator: i64, r: GatheringReq) -> AppResult<GatheringRow> {
        if r.title.as_deref().is_none_or(java::is_blank) {
            return Err(bad("모임 제목은 필수입니다."));
        }
        if r.location.as_deref().is_none_or(java::is_blank) {
            return Err(bad("모임 장소는 필수입니다."));
        }
        let Some(max) = r.max.filter(|m| *m > 0.0) else { return Err(bad("최대 참여 인원은 1명 이상이어야 합니다.")) };
        let min = check_min(r.min, max)?;
        let (Some(start), Some(end)) = (r.start, r.end) else { return Err(bad("모임 시작/종료 시간은 필수입니다.")) };
        if !(start < end) {
            return Err(bad("모임 시작 시간은 종료 시간보다 이전이어야 합니다."));
        }
        let Some(recruitment_end) = r.recruitment_end else { return Err(bad("모집 마감 시간은 필수입니다.")) };
        if recruitment_end > start {
            return Err(bad("모집 마감 시간은 모임 시작 시간 이전이어야 합니다."));
        }
        let spot_id = resolve_spot(db, r.spot_id).await?;
        let perf = r.ticket.category == Some(PERFORMANCE);
        if perf && let Some(ph) = &r.ticket.phases {
            check_phases(ph, start)?;
        }
        let nonempty = |v: &Option<String>| v.clone().filter(|s| !s.is_empty());
        let g: GatheringRow = sqlx::query_as(concat!(
            "INSERT INTO gatherings (title, description, detail_description, location, start_date_time, end_date_time, max_participants, min_participants, \
             recruitment_end_date_time, status, thumbnail_url, preparation_note, fee, shoot_theme, location_intro, reference_image_url, hashtags, \
             created_by, spot_id, beginner_friendly, portrait_consent_rule, created_at, category, ticket_vendor, ticket_url) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'RECRUITING', $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24) RETURNING ",
            g_cols!()
        ))
        .bind(sanitize(r.title.as_deref()))
        .bind(sanitize(r.description.as_deref()))
        .bind(sanitize(r.detail_description.as_deref()))
        .bind(sanitize(r.location.as_deref()))
        .bind(start)
        .bind(end)
        .bind(max as i32)
        .bind(min)
        .bind(recruitment_end)
        .bind(sanitize(r.thumbnail_url.as_deref()))
        .bind(sanitize(r.preparation_note.as_deref()))
        .bind(sanitize(r.fee.as_deref()))
        .bind(sanitize(r.shoot_theme.as_deref()))
        .bind(sanitize(r.location_intro.as_deref()))
        .bind(sanitize(r.reference_image_url.as_deref()))
        .bind(sanitize(r.hashtags.as_deref()))
        .bind(creator)
        .bind(spot_id)
        .bind((r.beginner_friendly == Some(true)).then_some(true))
        .bind((r.portrait_consent_rule == Some(true)).then_some(true))
        .bind(now_ms())
        .bind(perf.then_some(PERFORMANCE))
        .bind(if perf { nonempty(&r.ticket.vendor) } else { None })
        .bind(if perf { nonempty(&r.ticket.url) } else { None })
        .fetch_one(db)
        .await
        .map_err(sql_err)?;
        let g = g.ms();
        if perf && let Some(ph) = r.ticket.phases.as_deref().filter(|p| !p.is_empty()) {
            replace_phases(db, g.id, ph).await?;
        }
        tracing::info!("[GATHERING] 모임 생성: id={}, createdBy={}", g.id, creator);
        notify_followers_of_new(st, db, &g).await;
        Ok(g)
}

async fn update(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, body, me) = parts(&st, &raw_id, req, true).await?;
        let r = read_request(&body)?;
        let db = db(&st)?;
        let g = own(db, id, me, "모임을 찾을 수 없거나 수정 권한이 없습니다.").await?;
        let mut n = g.clone();
        // Prisma update의 data가 비었는지 — 비면 UPDATE 없이 그대로
        let mut changed = false;
        if let Some(t) = r.title.as_deref().filter(|t| !java::is_blank(t)) {
            n.title = clean(t);
            changed = true;
        }
        if r.description.is_some() {
            n.description = sanitize(r.description.as_deref());
            changed = true;
        }
        if r.detail_description.is_some() {
            n.detail_description = sanitize(r.detail_description.as_deref());
            changed = true;
        }
        if let Some(l) = r.location.as_deref().filter(|l| !java::is_blank(l)) {
            n.location = clean(l);
            changed = true;
        }
        let start = r.start.unwrap_or(g.start_date_time);
        let end = r.end.unwrap_or(g.end_date_time);
        changed |= r.start.is_some() || r.end.is_some();
        n.start_date_time = start;
        n.end_date_time = end;
        if !(start < end) {
            return Err(bad("모임 시작 시간은 종료 시간보다 이전이어야 합니다."));
        }
        if let Some(max) = r.max {
            if max <= 0.0 {
                return Err(bad("최대 참여 인원은 1명 이상이어야 합니다."));
            }
            n.max_participants = max as i32;
            changed = true;
        }
        if r.min.is_some() || r.max.is_some() {
            // 최소 인원: 0이면 해제, 최대 인원만 바뀌어도 기존 최소 인원과 다시 비교한다
            let max = r.max.unwrap_or(f64::from(g.max_participants));
            let min = r.min.or(g.min_participants.map(f64::from));
            n.min_participants = check_min(min, max)?;
            changed = true;
        }
        if let Some(re) = r.recruitment_end {
            if re > start {
                return Err(bad("모집 마감 시간은 모임 시작 시간 이전이어야 합니다."));
            }
            n.recruitment_end_date_time = re;
            changed = true;
        }
        for (src, dst) in [
            (&r.thumbnail_url, &mut n.thumbnail_url),
            (&r.preparation_note, &mut n.preparation_note),
            (&r.fee, &mut n.fee),
            (&r.shoot_theme, &mut n.shoot_theme),
            (&r.location_intro, &mut n.location_intro),
            (&r.reference_image_url, &mut n.reference_image_url),
            (&r.hashtags, &mut n.hashtags),
        ] {
            if src.is_some() {
                *dst = sanitize(src.as_deref());
                changed = true;
            }
        }
        if r.spot_id.is_some() {
            n.spot_id = resolve_spot(db, r.spot_id).await?;
            changed = true;
        }
        if let Some(b) = r.beginner_friendly {
            n.beginner_friendly = b.then_some(true);
            changed = true;
        }
        if let Some(b) = r.portrait_consent_rule {
            n.portrait_consent_rule = b.then_some(true);
            changed = true;
        }
        let tk = &r.ticket;
        let perf = match tk.category {
            Some(c) => c == PERFORMANCE,
            None => g.is_perf(),
        };
        if tk.category.is_some() {
            n.category = perf.then(|| PERFORMANCE.to_string());
            changed = true;
        }
        if perf {
            if let Some(v) = &tk.vendor {
                n.ticket_vendor = Some(v.clone()).filter(|v| !v.is_empty());
                changed = true;
            }
            if let Some(u) = &tk.url {
                n.ticket_url = Some(u.clone()).filter(|u| !u.is_empty());
                changed = true;
            }
            if let Some(ph) = &tk.phases {
                check_phases(ph, start)?;
            } else if r.start.is_some() {
                let late: i64 = sqlx::query_scalar("SELECT count(*) FROM gathering_ticket_phases WHERE gathering_id = $1 AND opens_at >= $2")
                    .bind(g.id)
                    .bind(start)
                    .fetch_one(db)
                    .await
                    .map_err(sql_err)?;
                if late > 0 {
                    return Err(bad("예매 오픈 시각은 모임 시작 시간 이전이어야 합니다."));
                }
            }
        } else if g.is_perf() {
            // 출사로 바꾸면 예매 정보는 지운다(메모는 남겨 두었다가 모임 삭제 때 정리)
            n.ticket_vendor = None;
            n.ticket_url = None;
            changed = true;
        }
        let saved = if changed {
            // 바꾸지 않은 시각 칸은 DB 값(마이크로초)을 그대로 둔다
            let row: GatheringRow = sqlx::query_as(concat!(
                "UPDATE gatherings SET title = $2, description = $3, detail_description = $4, location = $5, \
                 start_date_time = COALESCE($6, start_date_time), end_date_time = COALESCE($7, end_date_time), max_participants = $8, \
                 min_participants = $9, recruitment_end_date_time = COALESCE($10, recruitment_end_date_time), thumbnail_url = $11, \
                 preparation_note = $12, fee = $13, shoot_theme = $14, location_intro = $15, reference_image_url = $16, hashtags = $17, \
                 spot_id = $18, beginner_friendly = $19, portrait_consent_rule = $20, category = $21, ticket_vendor = $22, ticket_url = $23 \
                 WHERE id = $1 RETURNING ",
                g_cols!()
            ))
            .bind(g.id)
            .bind(&n.title)
            .bind(&n.description)
            .bind(&n.detail_description)
            .bind(&n.location)
            .bind(r.start)
            .bind(r.end)
            .bind(n.max_participants)
            .bind(n.min_participants)
            .bind(r.recruitment_end)
            .bind(&n.thumbnail_url)
            .bind(&n.preparation_note)
            .bind(&n.fee)
            .bind(&n.shoot_theme)
            .bind(&n.location_intro)
            .bind(&n.reference_image_url)
            .bind(&n.hashtags)
            .bind(n.spot_id)
            .bind(n.beginner_friendly)
            .bind(n.portrait_consent_rule)
            .bind(&n.category)
            .bind(&n.ticket_vendor)
            .bind(&n.ticket_url)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?
            .ok_or_else(|| AppError::internal("Prisma P2025: 수정할 모임이 없습니다"))?;
            row.ms()
        } else {
            g.clone()
        };
        if perf && let Some(ph) = &tk.phases {
            replace_phases(db, g.id, ph).await?;
        } else if !perf && g.is_perf() {
            replace_phases(db, g.id, &[]).await?;
        }
        notify_schedule_changed(&st, db, &g, &saved).await?;
        Ok(json_response(200, &to_response(db, &saved).await?))
    }
    .await)
}

async fn remove(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let db = db(&st)?;
        let g = own(db, id, me, "모임을 찾을 수 없거나 삭제 권한이 없습니다.").await?;
        // 중간에 실패하면 모두 되돌린다 — 참여자만 지워지고 모임이 남지 않게
        let mut tx = db.begin().await.map_err(sql_err)?;
        for sql in [
            "DELETE FROM gathering_participants WHERE gathering_id = $1",
            "DELETE FROM gathering_place_votes WHERE gathering_id = $1",
            "DELETE FROM gathering_place_options WHERE gathering_id = $1",
            "DELETE FROM gathering_date_votes WHERE gathering_id = $1",
            "DELETE FROM gathering_date_options WHERE gathering_id = $1",
            "DELETE FROM gathering_ticket_phases WHERE gathering_id = $1",
            "DELETE FROM gathering_seat_plans WHERE gathering_id = $1",
        ] {
            sqlx::query(sql).bind(g.id).execute(&mut *tx).await.map_err(sql_err)?;
        }
        let r = sqlx::query("DELETE FROM gatherings WHERE id = $1").bind(g.id).execute(&mut *tx).await.map_err(sql_err)?;
        if r.rows_affected() == 0 {
            return Err(AppError::internal("Prisma P2025: 삭제할 모임이 없습니다"));
        }
        tx.commit().await.map_err(sql_err)?;
        tracing::info!("[GATHERING] 모임 삭제: id={id}, deletedBy={me}");
        Ok(empty(204))
    }
    .await)
}

async fn respond(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, body, me) = parts(&st, &raw_id, req, true).await?;
        let status = java::json_string(body.get("status"))?;
        let reason = java::json_string(body.get("reason"))?;
        let status = match status.as_deref() {
            Some(s @ (PARTICIPATING | NOT_PARTICIPATING)) => s.to_string(),
            _ => return Err(bad("status는 PARTICIPATING 또는 NOT_PARTICIPATING만 가능합니다.")),
        };
        let db = db(&st)?;
        let g = find_or_404(db, id).await?;
        if g.status != RECRUITING {
            return Err(bad("모집이 마감된 모임에는 참여/미참여 응답을 변경할 수 없습니다."));
        }
        let existing: Option<PartRow> =
            sqlx::query_as(concat!("SELECT ", p_cols!(), " FROM gathering_participants WHERE gathering_id = $1 AND member_id = $2 LIMIT 1"))
                .bind(g.id)
                .bind(me)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
        let was_participating = existing.as_ref().is_some_and(|e| e.status == PARTICIPATING);
        let mut resolved = NOT_PARTICIPATING;
        let mut new_reason = sanitize(reason.as_deref());
        if status == PARTICIPATING {
            let count = participating_count(db, g.id).await?;
            resolved = if !was_participating && count >= i64::from(g.max_participants) { WAITING } else { PARTICIPATING };
            new_reason = None;
        }
        let p: PartRow = match existing {
            Some(e) if e.status == resolved && e.reason == new_reason => e,
            Some(e) => sqlx::query_as(concat!("UPDATE gathering_participants SET status = $2, reason = $3 WHERE id = $1 RETURNING ", p_cols!()))
                .bind(e.id)
                .bind(resolved)
                .bind(&new_reason)
                .fetch_one(db)
                .await
                .map_err(sql_err)?,
            None => sqlx::query_as(concat!(
                "INSERT INTO gathering_participants (gathering_id, member_id, status, reason, joined_at) VALUES ($1, $2, $3, $4, $5) RETURNING ",
                p_cols!()
            ))
            .bind(g.id)
            .bind(me)
            .bind(resolved)
            .bind(&new_reason)
            .bind(now_ms())
            .fetch_one(db)
            .await
            .map_err(sql_err)?,
        };
        tracing::info!("[GATHERING] 참여 응답: gatheringId={id}, memberId={me}, status={resolved}");
        if resolved == PARTICIPATING && !was_participating {
            notify_if_full(&st, db, &g).await;
        }
        Ok(json_response(200, &participant_body(&p)))
    }
    .await)
}

async fn cancel(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let db = db(&st)?;
        let p: Option<PartRow> =
            sqlx::query_as(concat!("SELECT ", p_cols!(), " FROM gathering_participants WHERE gathering_id = $1 AND member_id = $2 LIMIT 1"))
                .bind(id)
                .bind(me)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
        let Some(p) = p else { return Err(AppError::status(404, "참여 정보를 찾을 수 없습니다.")) };
        if p.status != PARTICIPATING && p.status != WAITING {
            return Err(bad("취소할 수 있는 상태가 아닙니다."));
        }
        let was_participating = p.status == PARTICIPATING;
        sqlx::query("UPDATE gathering_participants SET status = 'CANCELLED' WHERE id = $1").bind(p.id).execute(db).await.map_err(sql_err)?;
        if was_participating
            && let Some(g) = find(db, id).await?
            && g.status == RECRUITING
        {
            let waiter: Option<(i64, i64)> = sqlx::query_as(
                "SELECT id, member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'WAITING' ORDER BY joined_at ASC, id ASC LIMIT 1",
            )
            .bind(g.id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
            if let Some((wid, wmember)) = waiter {
                sqlx::query("UPDATE gathering_participants SET status = 'PARTICIPATING' WHERE id = $1").bind(wid).execute(db).await.map_err(sql_err)?;
                tracing::info!("[GATHERING] 대기자 승격: gatheringId={id}, memberId={wmember}");
                notify_safe(&st, db, wmember, g.id, "PARTICIPATION_CONFIRMED", &format!("'{}' 모임 참여가 확정되었습니다.", g.title)).await;
            }
        }
        tracing::info!("[GATHERING] 참여 취소: gatheringId={id}, memberId={me}");
        Ok(empty(204))
    }
    .await)
}

async fn participants(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let db = db(&st)?;
        let g = own(db, id, me, "모임을 찾을 수 없거나 접근 권한이 없습니다.").await?;
        let all: Vec<PartRow> =
            sqlx::query_as(concat!("SELECT ", p_cols!(), " FROM gathering_participants WHERE gathering_id = $1 ORDER BY joined_at ASC, id ASC"))
                .bind(g.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        let by = |st: &str| -> Vec<Value> { all.iter().filter(|p| p.status == st).map(participant_body).collect() };
        let (participating, waiting) = (by(PARTICIPATING), by(WAITING));
        let mut o = Map::new();
        o.insert("participantCount".into(), Value::from(participating.len()));
        o.insert("waitingCount".into(), Value::from(waiting.len()));
        let mut out = Map::new();
        out.insert("participating".into(), Value::Array(participating));
        out.insert("waiting".into(), Value::Array(waiting));
        out.insert("notParticipating".into(), Value::Array(by(NOT_PARTICIPATING)));
        out.extend(o);
        out.insert("maxParticipants".into(), Value::from(g.max_participants));
        Ok(json_response(200, &Value::Object(out)))
    }
    .await)
}

async fn close(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (id, _, me) = parts(&st, &raw_id, req, false).await?;
        let db = db(&st)?;
        let g = own(db, id, me, "모임을 찾을 수 없거나 권한이 없습니다.").await?;
        if g.status == "RECRUITMENT_CLOSED" {
            return Ok(json_response(200, &to_response(db, &g).await?));
        }
        if g.status != RECRUITING {
            return Err(bad(&format!("현재 상태({})에서는 모집을 마감할 수 없습니다.", g.status)));
        }
        let place = apply_winner(&st, db, &g).await?;
        let (location, spot) = match place {
            Some((l, s)) => (Some(l), s),
            None => (None, None),
        };
        let saved: GatheringRow = sqlx::query_as(concat!(
            "UPDATE gatherings SET status = 'RECRUITMENT_CLOSED', location = COALESCE($2, location), spot_id = COALESCE($3, spot_id) WHERE id = $1 RETURNING ",
            g_cols!()
        ))
        .bind(g.id)
        .bind(location)
        .bind(spot)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?
        .ok_or_else(|| AppError::internal("Prisma P2025: 수정할 모임이 없습니다"))?;
        let saved = saved.ms();
        tracing::info!("[GATHERING] 모집 마감: id={id}, closedBy={me}");
        notify_closed(&st, db, &saved).await?;
        notify_if_min_not_met(&st, db, &saved).await;
        Ok(json_response(200, &to_response(db, &saved).await?))
    }
    .await)
}

// ---------- 배치 (TS batch.service.ts transitionGatheringStatuses·gathering-reminder.service.ts sendReminders/sendMonthlyDigest, R8d) ----------

const HOUR_MS: i64 = 3_600_000;
/// 모임이 없는 알림(이번 달 모집 소식)은 출사 투표 알림과 같이 gatheringId 0
const DIGEST_GATHERING_ID: i64 = 0;

fn hhmm(d: NaiveDateTime) -> String {
    format!("{:02}:{:02}", d.hour(), d.minute())
}

/// 배치 알림 루프 — 모임마다 상태 순서대로, 참여 기록 id 순. 실패는 로그만(전환은 계속)
async fn batch_notify_all(st: &AppState, db: &sqlx::PgPool, ids: &[i64], kind: &str, message: impl Fn(&str) -> String, statuses: &[&str]) {
    let r: AppResult<()> = async {
        let titles: HashMap<i64, String> = sqlx::query_as::<_, (i64, String)>("SELECT id, title FROM gatherings WHERE id = ANY($1)")
            .bind(ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?
            .into_iter()
            .collect();
        for &id in ids {
            let msg = message(titles.get(&id).map_or("모임", String::as_str));
            for status in statuses {
                let to = members_with_status(db, id, &[*status]).await?;
                notify_many_safe(st, db, &to, id, kind, &msg, None).await;
            }
        }
        Ok(())
    }
    .await;
    if let Err(e) = r {
        tracing::error!(target: "BatchService", "[GATHERING_NOTIFICATION] 배치 알림 루프 실패: type={kind}: {}", e.message);
    }
}

/// TS BatchService.transitionGatheringStatuses — 모집 마감 → 예정 → 시작 → 종료 + 알림, 모집 마감 때 장소 투표 확정.
/// 모임 시각은 한국 시간 벽시계로 저장되므로 wall_clock_now()와 비교한다. 대상 고르기와 바꾸기는 TS처럼 두 문장(같은 기준 시각)
pub(super) async fn batch_transition(st: &AppState, db: &sqlx::PgPool) -> AppResult<()> {
    let t = crate::time::wall_clock_now();
    let to_close: Vec<i64> = sqlx::query_scalar("SELECT id FROM gatherings WHERE status = 'RECRUITING' AND recruitment_end_date_time < $1")
        .bind(t)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let closed = sqlx::query("UPDATE gatherings SET status = 'RECRUITMENT_CLOSED' WHERE status = 'RECRUITING' AND recruitment_end_date_time < $1")
        .bind(t)
        .execute(db)
        .await
        .map_err(sql_err)?
        .rows_affected();
    for &id in &to_close {
        let r: AppResult<()> = async {
            let Some(g) = find(db, id).await? else { return Ok(()) };
            if let Some((location, spot)) = apply_winner(st, db, &g).await? {
                let n = sqlx::query("UPDATE gatherings SET location = $2, spot_id = COALESCE($3, spot_id) WHERE id = $1")
                    .bind(id)
                    .bind(location)
                    .bind(spot)
                    .execute(db)
                    .await
                    .map_err(sql_err)?
                    .rows_affected();
                if n == 0 {
                    return Err(AppError::internal("Prisma P2025: 수정할 모임이 없습니다"));
                }
            }
            notify_if_min_not_met(st, db, &g).await;
            Ok(())
        }
        .await;
        if let Err(e) = r {
            tracing::error!(target: "BatchService", "[GATHERING] 장소 투표 확정 실패: gatheringId={id}: {}", e.message);
        }
    }
    if !to_close.is_empty() {
        batch_notify_all(st, db, &to_close, "RECRUITMENT_CLOSED", |title| format!("'{title}' 모집이 마감되었습니다."), &[PARTICIPATING, WAITING]).await;
    }

    let scheduled = sqlx::query("UPDATE gatherings SET status = 'SCHEDULED' WHERE status = 'RECRUITMENT_CLOSED'")
        .execute(db)
        .await
        .map_err(sql_err)?
        .rows_affected();
    let to_start: Vec<i64> = sqlx::query_scalar("SELECT id FROM gatherings WHERE status = 'SCHEDULED' AND start_date_time < $1")
        .bind(t)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let started = sqlx::query("UPDATE gatherings SET status = 'ONGOING' WHERE status = 'SCHEDULED' AND start_date_time < $1")
        .bind(t)
        .execute(db)
        .await
        .map_err(sql_err)?
        .rows_affected();
    if !to_start.is_empty() {
        batch_notify_all(st, db, &to_start, "GATHERING_STARTED", |title| format!("'{title}' 모임이 시작되었습니다."), &[PARTICIPATING]).await;
    }

    let to_end: Vec<i64> = sqlx::query_scalar("SELECT id FROM gatherings WHERE status = 'ONGOING' AND end_date_time < $1")
        .bind(t)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let ended = sqlx::query("UPDATE gatherings SET status = 'ENDED' WHERE status = 'ONGOING' AND end_date_time < $1")
        .bind(t)
        .execute(db)
        .await
        .map_err(sql_err)?
        .rows_affected();
    if !to_end.is_empty() {
        batch_notify_all(st, db, &to_end, "GATHERING_ENDED", |title| format!("'{title}' 모임이 종료되어 앨범이 생성되었습니다."), &[PARTICIPATING]).await;
    }
    tracing::info!(target: "BatchService", "Gathering batch: {closed} 모집마감, {scheduled} 모임예정 전환, {started} 모임시작, {ended} 모임종료");
    Ok(())
}

/// 이미 받은 (모임, 회원) — 리마인더 중복 방지
async fn sent_pairs(db: &sqlx::PgPool, ids: &[i64], kind: &str) -> AppResult<HashSet<(i64, i64)>> {
    if ids.is_empty() {
        return Ok(HashSet::new());
    }
    Ok(sqlx::query_as::<_, (i64, i64)>("SELECT gathering_id, member_id FROM gathering_notifications WHERE gathering_id = ANY($1) AND type = $2")
        .bind(ids)
        .bind(kind)
        .fetch_all(db)
        .await
        .map_err(sql_err)?
        .into_iter()
        .collect())
}

/// TS GatheringReminderService.sendReminders — 모집 마감 24시간 안(만든 사람), 시작 2~24시간 전·2시간 안(참여 확정자), 그다음 예매 오픈 알림
pub(super) async fn batch_send_reminders(st: &AppState, db: &sqlx::PgPool) -> AppResult<i64> {
    let t = crate::time::wall_clock_now();
    let mut sent = 0i64;

    // 1) 모집 마감 임박 → 만든 사람에게 현재 인원
    let closing: Vec<GatheringRow> = sqlx::query_as(concat!(
        "SELECT ",
        g_cols!(),
        " FROM gatherings WHERE status = 'RECRUITING' AND recruitment_end_date_time > $1 AND recruitment_end_date_time <= $2"
    ))
    .bind(t)
    .bind(t + chrono::Duration::milliseconds(24 * HOUR_MS))
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let closing: Vec<GatheringRow> = closing.into_iter().map(GatheringRow::ms).collect();
    let closing_sent = sent_pairs(db, &closing.iter().map(|g| g.id).collect::<Vec<_>>(), "RECRUITMENT_CLOSING").await?;
    for g in &closing {
        if closing_sent.contains(&(g.id, g.created_by)) {
            continue;
        }
        let n = participating_count(db, g.id).await?;
        let short = match g.min_participants {
            Some(min) if n < i64::from(min) => format!(" · 최소 {min}명까지 {}명 더 필요해요", i64::from(min) - n),
            _ => String::new(),
        };
        let msg = slice300(format!(
            "'{}' 모집이 {}에 마감돼요. 지금 {n}/{}명{short}",
            g.title,
            label(g.recruitment_end_date_time),
            g.max_participants
        ));
        notify_safe(st, db, g.created_by, g.id, "RECRUITMENT_CLOSING", &msg).await;
        sent += 1;
    }

    // 2) 시작 전 리마인더 → 참여 확정자(모집 중에 참여한 사람도 포함)
    let active: Vec<String> = ["RECRUITING", "RECRUITMENT_CLOSED", "SCHEDULED"].iter().map(|s| s.to_string()).collect();
    for (kind, from, to) in [("GATHERING_REMINDER_DAY", 2 * HOUR_MS, 24 * HOUR_MS), ("GATHERING_REMINDER_SOON", 0, 2 * HOUR_MS)] {
        let list: Vec<GatheringRow> = sqlx::query_as(concat!(
            "SELECT ",
            g_cols!(),
            " FROM gatherings WHERE status = ANY($1) AND start_date_time > $2 AND start_date_time <= $3"
        ))
        .bind(&active)
        .bind(t + chrono::Duration::milliseconds(from))
        .bind(t + chrono::Duration::milliseconds(to))
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        if list.is_empty() {
            continue;
        }
        let list: Vec<GatheringRow> = list.into_iter().map(GatheringRow::ms).collect();
        let ids: Vec<i64> = list.iter().map(|g| g.id).collect();
        let done = sent_pairs(db, &ids, kind).await?;
        let parts: Vec<(i64, i64)> = sqlx::query_as(
            "SELECT gathering_id, member_id FROM gathering_participants WHERE gathering_id = ANY($1) AND status = 'PARTICIPATING' ORDER BY id ASC",
        )
        .bind(&ids)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        for g in &list {
            let what = if g.is_perf() { "모임이" } else { "출사가" };
            let msg = if kind == "GATHERING_REMINDER_DAY" {
                let prep = g.preparation_note.as_deref().filter(|p| !p.is_empty()).map_or(String::new(), |p| format!(" · 준비물: {p}"));
                format!("'{}' {what} {}에 시작해요 · {}{prep}", g.title, label(g.start_date_time), g.location)
            } else {
                format!("'{}' {what} 곧 시작해요({}) · {}", g.title, hhmm(g.start_date_time), g.location)
            };
            let msg = slice300(msg);
            for &(gid, m) in &parts {
                if gid != g.id || done.contains(&(g.id, m)) {
                    continue;
                }
                notify_safe(st, db, m, g.id, kind, &msg).await;
                sent += 1;
            }
        }
    }
    if sent > 0 {
        tracing::info!(target: "GatheringReminderService", "[GATHERING_REMINDER] 리마인더 {sent}건 발송");
    }
    // 3) 공연·전시 모임 예매 오픈 알림
    sent += super::gathering_ticket::send_open_reminders(st, db).await?;
    Ok(sent)
}

/// TS GatheringReminderService.sendMonthlyDigest — 그 달(벽시계)에 시작하는 모집 중 모임이 있을 때만,
/// 출사 투표와 같은 대상(최근 6개월 참여자 ∪ 투표 응답자)에게 한 달에 한 번
pub(super) async fn batch_monthly_digest(st: &AppState, db: &sqlx::PgPool) -> AppResult<i64> {
    let t = crate::time::wall_clock_now();
    let month_start = chrono::NaiveDate::from_ymd_opt(t.year(), t.month(), 1).unwrap_or_default().and_time(chrono::NaiveTime::MIN);
    let next_month = month_start.checked_add_months(chrono::Months::new(1)).unwrap_or(month_start);
    let titles: Vec<String> = sqlx::query_scalar(
        "SELECT title FROM gatherings WHERE status = 'RECRUITING' AND start_date_time >= $1 AND start_date_time < $2 ORDER BY start_date_time ASC, id ASC",
    )
    .bind(month_start)
    .bind(next_month)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let Some(first) = titles.first() else { return Ok(0) };
    // 이번 달에 이미 받은 회원은 건너뜀 — created_at은 UTC 실제 시각이라 벽시계 달 시작을 실제 시각으로 되돌려 비교
    let offset = t - now_ms();
    let since_real = month_start - offset;
    let got: HashSet<i64> = sqlx::query_scalar::<_, i64>("SELECT member_id FROM gathering_notifications WHERE type = 'MONTHLY_DIGEST' AND created_at >= $1")
        .bind(since_real)
        .fetch_all(db)
        .await
        .map_err(sql_err)?
        .into_iter()
        .collect();
    let month = t.month();
    let more = if titles.len() > 1 { format!(" 외 {}개", titles.len() - 1) } else { String::new() };
    let msg = slice300(format!("{month}월 출사 모집 소식 — 모집 중인 모임 {}개: '{first}'{more}. 자리 있을 때 신청해 보세요.", titles.len()));
    let to: Vec<i64> = super::outing::audience(db, None).await?.into_iter().filter(|m| !got.contains(m)).collect();
    notify_many_safe(st, db, &to, DIGEST_GATHERING_ID, "MONTHLY_DIGEST", &msg, None).await;
    let sent = to.len() as i64;
    tracing::info!(target: "GatheringReminderService", "[GATHERING_REMINDER] {month}월 모집 소식 {sent}건 발송(모임 {}개)", titles.len());
    Ok(sent)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn label_like_ts() {
        let d = chrono::NaiveDate::from_ymd_opt(2026, 3, 28).unwrap().and_hms_opt(9, 5, 0).unwrap();
        assert_eq!(label(d), "3월 28일(토) 09:05");
        let d = chrono::NaiveDate::from_ymd_opt(2026, 12, 13).unwrap().and_hms_opt(23, 59, 59).unwrap();
        assert_eq!(label(d), "12월 13일(일) 23:59");
    }

    #[test]
    fn check_min_like_ts() {
        assert_eq!(check_min(None, 5.0).unwrap(), None);
        assert_eq!(check_min(Some(0.0), 5.0).unwrap(), None);
        assert_eq!(check_min(Some(-0.0), 5.0).unwrap(), None);
        assert_eq!(check_min(Some(3.0), 5.0).unwrap(), Some(3));
        assert!(check_min(Some(-1.0), 5.0).is_err());
        assert!(check_min(Some(6.0), 5.0).is_err());
    }

    #[test]
    fn poll_values_like_ts() {
        assert_eq!(poll_to_string(&json!({"a": [1, "x"]})), r#"{"a":[1,"x"]}"#);
        assert_eq!(poll_to_string(&json!(1.0)), "1");
        assert_eq!(poll_to_string(&json!(true)), "true");
        assert_eq!(parse_long("+12"), Some(12.0));
        assert_eq!(parse_long(" 12"), None);
        assert_eq!(parse_long("9007199254740992"), None);
        assert_eq!(parse_long("1.0"), None);
    }

    #[test]
    fn ticket_input_like_ts() {
        let read = |v: Value| read_ticket(v.as_object().unwrap());
        let t = read(json!({"category": " performance ", "ticketVendor": " <b>인터파크</b> ", "ticketUrl": " https://t.example/a ",
            "ticketPhases": [{"name": "선예매", "opensAt": "2026-12-20T20:00"}]}))
        .unwrap();
        assert_eq!(t.category, Some(PERFORMANCE));
        assert_eq!(t.vendor.as_deref(), Some("인터파크"));
        assert_eq!(t.url.as_deref(), Some("https://t.example/a"));
        assert_eq!(t.phases.unwrap()[0].0, "선예매");
        assert!(read(json!({"category": "concert"})).is_err());
        assert!(read(json!({"ticketUrl": "ftp://x"})).is_err());
        assert!(read(json!({"ticketUrl": "   "})).unwrap().url.unwrap().is_empty());
        assert!(read(json!({"ticketPhases": {}})).is_err());
        assert!(read(json!({"ticketPhases": [1]})).is_err());
        assert!(read(json!({"ticketPhases": [{"name": "a"}, {}, {}, {}, {}]})).is_err());
        assert!(read(json!({"ticketPhases": [{"name": "a"}]})).is_err());
        assert!(read(json!({"ticketPhases": null})).unwrap().phases.is_none());
    }
}
