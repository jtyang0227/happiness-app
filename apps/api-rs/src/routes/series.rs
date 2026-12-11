//! 시리즈(작업) 경로(R4b) — TS series/series.controller.ts + series.service.ts 1:1.
//! 래퍼 없는 JSON. 공개: 목록·탐색·상세(초안은 본인·관리자만). 로그인: 내 작업·감상·만들기·고치기·지우기·사진 넣고 빼기.
//! 관리자: 에디터 추천(`PUT /api/admin/series/{id}/featured`).

use std::collections::{HashMap, HashSet};

use axum::Router;
use axum::extract::{Request, State};
use super::Path;
use axum::http::{HeaderMap, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use chrono::NaiveDateTime;
use serde_json::{Map, Value, json};
use sqlx::{PgPool, Postgres, QueryBuilder};

use super::{db, long_param, query, reply, split};
use crate::AppState;
use crate::auth::{self, AuthUser};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::photo::{self, PhotoRow};
use crate::response::{ErrorCode, json_response};

/// 문의 폼 SHOOT_TYPES와 같은 어휘 — 웹 constants/shootTypes와 일치해야 프리필이 동작
const SHOOT_TYPES: [&str; 7] = ["결혼식", "제품촬영", "인물/프로필", "풍경", "행사/이벤트", "가족", "기타"];

macro_rules! cols {
    () => {
        "id, client_label, cover_image_url, created_at, credits_json, description, display_order, draft, featured_at, member_id, \
         pinned, shoot_type, shot_on, story, title, updated_at"
    };
}
const COLS: &str = cols!();

/// 탐색 4종 — 공개 작가·초안 아님·사진 1장 이상(SeriesRepository.discover*)
macro_rules! discover_sql {
    ($($part:expr),+) => {
        concat!(
            "SELECT s.id, s.client_label, s.cover_image_url, s.created_at, s.credits_json, s.description, s.display_order, s.draft, \
             s.featured_at, s.member_id, s.pinned, s.shoot_type, s.shot_on, s.story, s.title, s.updated_at \
             FROM series s JOIN members m ON s.member_id = m.id WHERE m.public_profile = true ",
            $($part),+
        )
    };
}

#[derive(sqlx::FromRow, Debug, Clone)]
struct SeriesRow {
    id: i64,
    client_label: Option<String>,
    cover_image_url: Option<String>,
    created_at: NaiveDateTime,
    credits_json: Option<String>,
    description: Option<String>,
    display_order: i32,
    draft: Option<bool>,
    featured_at: Option<NaiveDateTime>,
    member_id: i64,
    pinned: Option<bool>,
    shoot_type: Option<String>,
    shot_on: Option<String>,
    story: Option<String>,
    title: String,
    updated_at: NaiveDateTime,
}

/// 탐색 카드의 작가 줄
#[derive(sqlx::FromRow)]
struct MemberBrief {
    id: i64,
    name: String,
    profile_name: Option<String>,
    avatar_url: Option<String>,
    location: Option<String>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/series", get(list).post(create))
        .route("/api/series/discover", get(discover))
        .route("/api/series/mine", get(mine))
        .route("/api/series/{id}", get(detail).put(update).delete(remove))
        .route("/api/series/{id}/appreciation", get(my_appreciation).post(appreciate).delete(unappreciate))
        .route("/api/series/{id}/photos", post(add_photo))
        .route("/api/series/{id}/photos/{photo_id}", delete(remove_photo))
        .route("/api/admin/series/{id}/featured", put(set_featured))
}

// ---------- 공통 ----------

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// 본문 없는 상태 응답 — Spring `ResponseEntity.notFound().build()` (TS EmptyResponseError)
fn empty(status: u16) -> Response {
    StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR).into_response()
}

fn raw(status: u16, v: &Value) -> Response {
    json_response(status, v)
}

/// TS에서 문자열 메서드를 문자열이 아닌 값에 부르던 자리(TypeError → 500)
fn type_error(what: &str) -> AppError {
    AppError::internal(format!("TypeError: {what}"))
}

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// `s.replace(/<[^>]*>/g, '').trim()` — 닫는 `>`가 없는 `<`는 그대로
fn strip_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('<') {
        out.push_str(&rest[..i]);
        match rest[i..].find('>') {
            Some(j) => rest = &rest[i + j + 1..],
            None => {
                out.push('<');
                rest = &rest[i + 1..];
            }
        }
    }
    out.push_str(rest);
    js::trim(&out).to_string()
}

/// JS 참·거짓
fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

fn present<'a>(m: &'a Json, key: &str) -> Option<&'a Value> {
    m.get(key).filter(|v| !v.is_null())
}

async fn find(db: &PgPool, id: i64) -> AppResult<Option<SeriesRow>> {
    sqlx::query_as::<_, SeriesRow>(concat!("SELECT ", cols!(), " FROM series WHERE id = $1")).bind(id).fetch_optional(db).await.map_err(sql_err)
}

fn visible(s: &SeriesRow, user: Option<&AuthUser>) -> bool {
    s.draft != Some(true) || user.is_some_and(|u| s.member_id == u.id || u.is_admin())
}

// ---------- 함께한 사람(credits) ----------

/// clean — 값 없는 키는 뺀다(NON_NULL)
fn clean(role: Option<Value>, name: Option<Value>, profile_name: Option<Value>, linked: Option<Value>) -> Value {
    let mut o = Map::new();
    for (k, v) in [("role", role), ("name", name), ("profileName", profile_name), ("linked", linked)] {
        if let Some(v) = v.filter(|v| !v.is_null()) {
            o.insert(k.into(), v);
        }
    }
    Value::Object(o)
}

/// CreditsJson.read — 깨진 JSON은 빈 목록
fn read_credits(json: Option<&str>) -> Vec<Value> {
    let Some(json) = json.filter(|j| !js::trim(j).is_empty()) else { return Vec::new() };
    let Ok(Value::Array(items)) = serde_json::from_str::<Value>(json) else { return Vec::new() };
    items
        .into_iter()
        .map(|c| {
            let get = |k: &str| c.as_object().and_then(|o| o.get(k)).cloned();
            clean(get("role"), get("name"), get("profileName"), get("linked"))
        })
        .collect()
}

/// 상세 — @프로필명이 공개 회원이면 linked=true(항상 linked 키가 있다)
async fn with_links(db: &PgPool, credits: Vec<Value>) -> AppResult<Vec<Value>> {
    let mut names: Vec<String> = Vec::new();
    for c in &credits {
        match c.get("profileName") {
            None | Some(Value::Null) => {}
            Some(Value::String(s)) => {
                if !names.contains(s) {
                    names.push(s.clone());
                }
            }
            Some(_) => return Err(AppError::internal("profileName이 문자열이 아님")),
        }
    }
    let public: HashSet<String> = if names.is_empty() {
        HashSet::new()
    } else {
        let rows: Vec<(Option<String>, bool)> =
            sqlx::query_as("SELECT profile_name, public_profile FROM members WHERE profile_name = ANY($1)").bind(&names).fetch_all(db).await.map_err(sql_err)?;
        rows.into_iter().filter(|r| r.1).filter_map(|r| r.0).collect()
    };
    Ok(credits
        .into_iter()
        .map(|c| {
            let profile = c.get("profileName").cloned();
            let linked = profile.as_ref().and_then(Value::as_str).is_some_and(|p| public.contains(p));
            clean(c.get("role").cloned(), c.get("name").cloned(), profile, Some(Value::Bool(linked)))
        })
        .collect())
}

// ---------- 응답 ----------

/// Spring SeriesResponse(Jackson 기본 — null 키도 내보냄)
fn series_body(s: &SeriesRow, photo_count: usize, photos: Option<Vec<Value>>, previews: Option<Vec<String>>, cover: Option<String>) -> Map<String, Value> {
    let opt = |v: &Option<String>| v.clone().map(Value::from).unwrap_or(Value::Null);
    let mut o = Map::new();
    o.insert("id".into(), Value::from(s.id));
    o.insert("memberId".into(), Value::from(s.member_id));
    o.insert("title".into(), Value::from(s.title.as_str()));
    o.insert("description".into(), opt(&s.description));
    o.insert("coverImageUrl".into(), opt(&s.cover_image_url.clone().or(cover)));
    o.insert("displayOrder".into(), Value::from(s.display_order));
    o.insert("shootType".into(), opt(&s.shoot_type));
    o.insert("clientLabel".into(), opt(&s.client_label));
    o.insert("shotOn".into(), opt(&s.shot_on));
    o.insert("story".into(), opt(&s.story));
    o.insert("pinned".into(), Value::Bool(s.pinned == Some(true)));
    o.insert("draft".into(), Value::Bool(s.draft == Some(true)));
    o.insert("photoCount".into(), Value::from(photo_count));
    o.insert("photos".into(), photos.map(Value::Array).unwrap_or(Value::Null));
    o.insert("previewPhotos".into(), previews.map(Value::from).unwrap_or(Value::Null));
    o.insert("createdAt".into(), Value::from(local_naive(s.created_at)));
    o.insert("updatedAt".into(), Value::from(local_naive(s.updated_at)));
    o.insert("appreciationCount".into(), Value::Null);
    o.insert("viewCount".into(), Value::Null);
    o.insert("appreciatedByMe".into(), Value::Null);
    o.insert("credits".into(), Value::Array(read_credits(s.credits_json.as_deref())));
    o
}

fn detail_body(s: &SeriesRow, photos: Vec<Value>) -> Map<String, Value> {
    let cover = photos.first().and_then(|p| {
        p.get("thumbnailUrl").and_then(Value::as_str).or_else(|| p.get("imageUrl").and_then(Value::as_str)).map(str::to_string)
    });
    series_body(s, photos.len(), Some(photos), None, cover)
}

/// 작업 사진(순서대로, 지워진 사진은 빠짐) + 작성자 정보
async fn ordered_photos(db: &PgPool, series_id: i64) -> AppResult<Vec<Value>> {
    let rows = sqlx::query_as::<_, PhotoRow>(concat!(
        "SELECT p.",
        "id, p.member_id, p.title, p.image_url, p.thumbnail_url, p.description, p.image_ratio, p.likes_count, p.saves_count, \
         p.shares_count, p.grid_col_span, p.dominant_color, p.color_mood, p.color_palette, p.display_order, p.camera_model, p.lens_model, \
         p.aperture, p.shutter_speed, p.iso, p.focal_length, p.genre, p.sub_genres, p.pan_type, p.magazine_caption, p.image_right, \
         p.created_at, p.updated_at FROM series_photos sp JOIN photos p ON p.id = sp.photo_id \
         WHERE sp.series_id = $1 ORDER BY sp.display_order ASC, sp.id ASC"
    ))
    .bind(series_id)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let mut list: Vec<Value> = rows.iter().map(photo::to_response).collect();
    photo::attach_members(db, &mut list).await.map_err(sql_err)?;
    Ok(list)
}

/// 작업별 사진 id(순서대로) — 지워진 사진도 센다(Spring 사진 수와 같음)
async fn photo_ids_by_series(db: &PgPool, ids: &[i64]) -> AppResult<HashMap<i64, Vec<i64>>> {
    let mut by: HashMap<i64, Vec<i64>> = HashMap::new();
    if ids.is_empty() {
        return Ok(by);
    }
    let rows: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT series_id, photo_id FROM series_photos WHERE series_id = ANY($1) ORDER BY series_id ASC, display_order ASC, id ASC",
    )
    .bind(ids)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    for (s, p) in rows {
        by.entry(s).or_default().push(p);
    }
    Ok(by)
}

/// 미리보기용 썸네일(없으면 원본 주소)
async fn thumbs(db: &PgPool, by: &HashMap<i64, Vec<i64>>) -> AppResult<HashMap<i64, String>> {
    let need: Vec<i64> = by.values().flat_map(|ids| ids.iter().take(3).copied()).collect();
    if need.is_empty() {
        return Ok(HashMap::new());
    }
    let rows: Vec<(i64, Option<String>, String)> =
        sqlx::query_as("SELECT id, thumbnail_url, image_url FROM photos WHERE id = ANY($1)").bind(&need).fetch_all(db).await.map_err(sql_err)?;
    Ok(rows.into_iter().map(|(id, t, i)| (id, t.unwrap_or(i))).collect())
}

fn previews_of(ids: &[i64], thumb: &HashMap<i64, String>) -> Vec<String> {
    ids.iter().take(3).filter_map(|id| thumb.get(id).cloned()).collect()
}

/// 목록용 — photos는 null, 커버·미리보기 3장
async fn summaries(db: &PgPool, list: &[SeriesRow]) -> AppResult<Vec<Value>> {
    let ids: Vec<i64> = list.iter().map(|s| s.id).collect();
    let by = photo_ids_by_series(db, &ids).await?;
    let thumb = thumbs(db, &by).await?;
    Ok(list
        .iter()
        .map(|s| {
            let pids = by.get(&s.id).map(Vec::as_slice).unwrap_or(&[]);
            let cover = pids.first().and_then(|id| thumb.get(id).cloned());
            Value::Object(series_body(s, pids.len(), None, Some(previews_of(pids, &thumb)), cover))
        })
        .collect())
}

/// TS SeriesService.publicList — 초안을 뺀 작가의 작업 목록(포트폴리오 응답에도 쓴다)
pub(crate) async fn public_list(db: &PgPool, member_id: i64) -> AppResult<Vec<Value>> {
    let rows: Vec<SeriesRow> = member_series(db, member_id).await?.into_iter().filter(|s| s.draft != Some(true)).collect();
    summaries(db, &rows).await
}

async fn member_series(db: &PgPool, member_id: i64) -> AppResult<Vec<SeriesRow>> {
    sqlx::query_as::<_, SeriesRow>(concat!("SELECT ", cols!(), " FROM series WHERE member_id = $1 ORDER BY display_order ASC, created_at DESC, id DESC"))
        .bind(member_id)
        .fetch_all(db)
        .await
        .map_err(sql_err)
}

async fn view_counts(db: &PgPool, ids: &[i64]) -> AppResult<HashMap<i64, i64>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let rows: Vec<(Option<i64>, i64)> = sqlx::query_as(
        "SELECT target_id, COUNT(*) FROM analytics_events \
         WHERE event_type = 'WORK_VIEW' AND target_type = 'SERIES' AND target_id = ANY($1) GROUP BY target_id",
    )
    .bind(ids)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    Ok(rows.into_iter().filter_map(|(id, n)| id.map(|id| (id, n))).collect())
}

async fn appreciation_counts(db: &PgPool, ids: &[i64]) -> AppResult<HashMap<i64, i64>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let rows: Vec<(i64, i64)> = sqlx::query_as("SELECT series_id, COUNT(*) FROM series_appreciations WHERE series_id = ANY($1) GROUP BY series_id")
        .bind(ids)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    Ok(rows.into_iter().collect())
}

async fn appreciation_count(db: &PgPool, series_id: i64, member_id: Option<i64>) -> AppResult<i64> {
    sqlx::query_scalar("SELECT COUNT(*) FROM series_appreciations WHERE series_id = $1 AND ($2::bigint IS NULL OR member_id = $2::bigint)")
        .bind(series_id)
        .bind(member_id)
        .fetch_one(db)
        .await
        .map_err(sql_err)
}

// ---------- 조회 ----------

/// GET /api/series?memberId= — 초안 빼고, memberId가 없으면 빈 배열
async fn list(State(st): State<AppState>, uri: Uri) -> Response {
    reply(async {
        let member_id = query(&uri, "memberId").map(|v| long_param(&v)).transpose()?;
        let Some(member_id) = member_id else { return Ok(raw(200, &json!([]))) };
        let member_id = to_i64(member_id)?;
        Ok(raw(200, &Value::Array(public_list(db(&st)?, member_id).await?)))
    }
    .await)
}

async fn mine(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let db = db(&st)?;
        let rows = member_series(db, user.id).await?;
        Ok(raw(200, &Value::Array(summaries(db, &rows).await?)))
    }
    .await)
}

async fn detail(State(st): State<AppState>, headers: HeaderMap, Path(raw_id): Path<String>) -> Response {
    reply(async {
        let user = auth::resolve(&st, &headers).await;
        let id = auth::parse_id(&raw_id)?;
        let db = db(&st)?;
        let Some(s) = find(db, id).await? else { return Ok(empty(404)) };
        if !visible(&s, user.as_ref()) {
            return Ok(empty(404));
        }
        let mut body = detail_body(&s, ordered_photos(db, s.id).await?);
        let credits = match body.get("credits") {
            Some(Value::Array(c)) => c.clone(),
            _ => Vec::new(),
        };
        // 이미 있는 키에 넣으면 자리가 그대로다(TS body.x = … 와 같은 키 순서)
        body.insert("appreciationCount".into(), Value::from(appreciation_count(db, s.id, None).await?));
        body.insert("credits".into(), Value::Array(with_links(db, credits).await?));
        let views = view_counts(db, &[s.id]).await?.get(&s.id).copied().unwrap_or(0);
        body.insert("viewCount".into(), Value::from(views));
        let mine = match &user {
            Some(u) => appreciation_count(db, s.id, Some(u.id)).await? > 0,
            None => false,
        };
        body.insert("appreciatedByMe".into(), Value::Bool(mine));
        Ok(raw(200, &Value::Object(body)))
    }
    .await)
}

// ---------- 탐색 ----------

fn to_i64(n: f64) -> AppResult<i64> {
    if (-9_223_372_036_854_775_808.0..9_223_372_036_854_775_808.0).contains(&n) {
        Ok(n as i64)
    } else {
        Err(AppError::internal(format!("값이 범위를 벗어났습니다: {}", js::number_to_string(n))))
    }
}

fn featured_param(raw: &str) -> AppResult<Option<bool>> {
    let t = js::trim(raw).to_ascii_lowercase();
    match t.as_str() {
        "true" | "on" | "yes" | "1" => Ok(Some(true)),
        "false" | "off" | "no" | "0" => Ok(Some(false)),
        // `Failed to convert featured` — TS 전역 필터가 400 C002로 바꾼다
        _ => Err(AppError::of(ErrorCode::INVALID_INPUT)),
    }
}

async fn discover(State(st): State<AppState>, uri: Uri) -> Response {
    reply(async {
        let shoot_type = query(&uri, "shootType");
        let location = query(&uri, "location");
        let sort = query(&uri, "sort").unwrap_or_else(|| "recent".into());
        let featured = match query(&uri, "featured") {
            Some(f) => featured_param(&f)?.unwrap_or(false),
            None => false,
        };
        let page = query(&uri, "page").map(|v| long_param(&v)).transpose()?.unwrap_or(0.0);
        let size = query(&uri, "size").map(|v| long_param(&v)).transpose()?.unwrap_or(24.0);
        let db = db(&st)?;

        let kind = shoot_type.as_deref().map(js::trim).filter(|t| SHOOT_TYPES.contains(t)).map(str::to_string);
        let mut loc = location.as_deref().map(|l| js::trim(l).to_string()).filter(|l| !l.is_empty());
        if let Some(l) = &loc
            && utf16_len(l) > 50
        {
            loc = Some(js::slice_utf16_stored(l, 50));
        }
        let page = page.max(0.0);
        let size = size.clamp(1.0, 60.0);
        let skip = to_i64(page * size)?;
        let take = size as i64 + 1;

        let mut rows: Vec<SeriesRow> = if featured {
            sqlx::query_as(discover_sql!(
                "AND s.featured_at IS NOT NULL AND (s.draft IS NULL OR s.draft = false) \
                 AND EXISTS (SELECT 1 FROM series_photos sp WHERE sp.series_id = s.id) \
                 ORDER BY s.featured_at DESC, s.id DESC OFFSET $1 LIMIT $2"
            ))
            .bind(skip)
            .bind(take)
            .fetch_all(db)
            .await
            .map_err(sql_err)?
        } else {
            macro_rules! filtered {
                ($order:literal) => {
                    discover_sql!(
                        "AND ($1::text IS NULL OR s.shoot_type = $1::text) \
                         AND ($2::text IS NULL OR LOWER(m.location) LIKE CONCAT('%', LOWER($2::text), '%')) \
                         AND (s.draft IS NULL OR s.draft = false) \
                         AND EXISTS (SELECT 1 FROM series_photos sp WHERE sp.series_id = s.id) ",
                        $order,
                        " OFFSET $3 LIMIT $4"
                    )
                };
            }
            let sql = match sort.as_str() {
                "appreciated" => filtered!(
                    "ORDER BY (SELECT COUNT(*) FROM series_appreciations a WHERE a.series_id = s.id) DESC, s.updated_at DESC, s.id DESC"
                ),
                "viewed" => filtered!(
                    "ORDER BY (SELECT COUNT(*) FROM analytics_events e WHERE e.event_type = 'WORK_VIEW' AND e.target_type = 'SERIES' \
                     AND e.target_id = s.id) DESC, s.updated_at DESC, s.id DESC"
                ),
                _ => filtered!("ORDER BY s.updated_at DESC, s.id DESC"),
            };
            sqlx::query_as(sql).bind(kind).bind(loc).bind(skip).bind(take).fetch_all(db).await.map_err(sql_err)?
        };
        let has_next = rows.len() as i64 > size as i64;
        rows.truncate(size as usize);

        let mut member_ids: Vec<i64> = rows.iter().map(|s| s.member_id).collect();
        member_ids.sort_unstable();
        member_ids.dedup();
        let members: Vec<MemberBrief> = sqlx::query_as("SELECT id, name, profile_name, avatar_url, location FROM members WHERE id = ANY($1)")
            .bind(&member_ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
        let member_by: HashMap<i64, MemberBrief> = members.into_iter().map(|m| (m.id, m)).collect();
        let accepting: HashSet<i64> = sqlx::query_as::<_, (i64, bool)>("SELECT member_id, is_active FROM booking_availability WHERE member_id = ANY($1)")
            .bind(&member_ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?
            .into_iter()
            .filter(|a| a.1)
            .map(|a| a.0)
            .collect();
        let ids: Vec<i64> = rows.iter().map(|s| s.id).collect();
        let by = photo_ids_by_series(db, &ids).await?;
        let appr = appreciation_counts(db, &ids).await?;
        let views = view_counts(db, &ids).await?;
        let thumb = thumbs(db, &by).await?;
        let opt = |v: &Option<String>| v.clone().map(Value::from).unwrap_or(Value::Null);
        let data: Vec<Value> = rows
            .iter()
            .map(|s| {
                let pids = by.get(&s.id).map(Vec::as_slice).unwrap_or(&[]);
                let previews = previews_of(pids, &thumb);
                let m = member_by.get(&s.member_id);
                let mut o = Map::new();
                o.insert("id".into(), Value::from(s.id));
                o.insert("title".into(), Value::from(s.title.as_str()));
                o.insert("coverImageUrl".into(), opt(&s.cover_image_url.clone().or_else(|| previews.first().cloned())));
                o.insert("shootType".into(), opt(&s.shoot_type));
                o.insert("clientLabel".into(), opt(&s.client_label));
                o.insert("shotOn".into(), opt(&s.shot_on));
                o.insert("photoCount".into(), Value::from(pids.len()));
                o.insert("previewPhotos".into(), Value::from(previews));
                o.insert("updatedAt".into(), Value::from(local_naive(s.updated_at)));
                o.insert("memberId".into(), Value::from(s.member_id));
                o.insert("memberName".into(), m.map(|m| Value::from(m.name.as_str())).unwrap_or(Value::Null));
                o.insert("memberProfileName".into(), m.map(|m| opt(&m.profile_name)).unwrap_or(Value::Null));
                o.insert("memberAvatarUrl".into(), m.map(|m| opt(&m.avatar_url)).unwrap_or(Value::Null));
                o.insert("memberLocation".into(), m.map(|m| opt(&m.location)).unwrap_or(Value::Null));
                o.insert("acceptingBookings".into(), Value::Bool(accepting.contains(&s.member_id)));
                o.insert("appreciationCount".into(), Value::from(appr.get(&s.id).copied().unwrap_or(0)));
                o.insert("viewCount".into(), Value::from(views.get(&s.id).copied().unwrap_or(0)));
                o.insert("featured".into(), Value::Bool(s.featured_at.is_some()));
                Value::Object(o)
            })
            .collect();
        Ok(raw(200, &json!({ "data": data, "size": js::num(size), "hasNext": has_next, "page": js::num(page) })))
    }
    .await)
}

// ---------- 감상 ----------

fn appreciation_state(count: i64, mine: bool) -> Response {
    raw(200, &json!({ "appreciationCount": count, "appreciatedByMe": mine }))
}

fn not_found_work() -> AppError {
    AppError::status(404, "작업을 찾을 수 없습니다.")
}

async fn exists(db: &PgPool, id: i64) -> AppResult<bool> {
    sqlx::query_scalar::<_, i64>("SELECT id FROM series WHERE id = $1").bind(id).fetch_optional(db).await.map(|r| r.is_some()).map_err(sql_err)
}

async fn appreciate(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = auth::parse_id(&raw_id)?;
        let db = db(&st)?;
        let s = find(db, id).await?.filter(|s| visible(s, Some(&user))).ok_or_else(not_found_work)?;
        if s.member_id == user.id {
            return Err(AppError::status(400, "본인 작업에는 감상할 수 없어요."));
        }
        sqlx::query("INSERT INTO series_appreciations (series_id, member_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
            .bind(s.id)
            .bind(user.id)
            .bind(now_ms())
            .execute(db)
            .await
            .map_err(sql_err)?;
        Ok(appreciation_state(appreciation_count(db, s.id, None).await?, true))
    }
    .await)
}

async fn my_appreciation(State(st): State<AppState>, headers: HeaderMap, Path(raw_id): Path<String>) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = auth::parse_id(&raw_id)?;
        let db = db(&st)?;
        if !exists(db, id).await? {
            return Err(not_found_work());
        }
        let count = appreciation_count(db, id, None).await?;
        let mine = appreciation_count(db, id, Some(user.id)).await? > 0;
        Ok(appreciation_state(count, mine))
    }
    .await)
}

async fn unappreciate(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = auth::parse_id(&raw_id)?;
        let db = db(&st)?;
        if !exists(db, id).await? {
            return Err(not_found_work());
        }
        sqlx::query("DELETE FROM series_appreciations WHERE series_id = $1 AND member_id = $2").bind(id).bind(user.id).execute(db).await.map_err(sql_err)?;
        Ok(appreciation_state(appreciation_count(db, id, None).await?, false))
    }
    .await)
}

// ---------- 쓰기 ----------

/// 바꿀 칸 하나 — Prisma가 받을 수 없는 값(타입이 틀림)은 Invalid로 두고 저장할 때 500
#[derive(Debug, Clone, PartialEq)]
enum Val {
    Text(Option<String>),
    Int(i32),
    Bool(Option<bool>),
    Invalid,
}

type Changes = Vec<(&'static str, Val)>;

/// Prisma String? 칸에 JSON 값을 넣을 때
fn text_val(v: &Value) -> Val {
    match v {
        Value::Null => Val::Text(None),
        Value::String(s) => Val::Text(Some(s.clone())),
        _ => Val::Invalid,
    }
}

/// Prisma Int 칸 — 숫자면 소수점 아래를 버리고(1.5 → 1, -1.5 → -1) 32비트 안이어야 한다
fn int_val(v: &Value) -> Val {
    match v.as_f64() {
        Some(n) if v.is_number() && (i32::MIN as f64..=i32::MAX as f64).contains(&n.trunc()) => Val::Int(n.trunc() as i32),
        _ => Val::Invalid,
    }
}

fn bool_val(v: &Value) -> Val {
    match v {
        Value::Bool(b) => Val::Bool(Some(*b)),
        _ => Val::Invalid,
    }
}

/// applyWorkNote — 보낸 칸만(null은 그대로), 빈 문자열은 비우기
fn apply_work_note(d: &mut Changes, req: &Json) -> AppResult<()> {
    if let Some(v) = present(req, "draft") {
        d.push(("draft", Val::Bool(if truthy(v) { Some(true) } else { None })));
    }
    if let Some(v) = present(req, "shootType") {
        let Value::String(s) = v else { return Err(type_error("shootType.trim")) };
        let t = js::trim(s);
        if !t.is_empty() && !SHOOT_TYPES.contains(&t) {
            return Err(AppError::status(400, "지원하지 않는 촬영 유형입니다."));
        }
        d.push(("shoot_type", Val::Text((!t.is_empty()).then(|| t.to_string()))));
    }
    if let Some(v) = present(req, "clientLabel") {
        let Value::String(s) = v else { return Err(type_error("clientLabel.replace")) };
        let t = strip_tags(s);
        if utf16_len(&t) > 100 {
            return Err(AppError::status(400, "클라이언트는 100자 이내로 입력해주세요."));
        }
        d.push(("client_label", Val::Text((!t.is_empty()).then_some(t))));
    }
    if let Some(v) = present(req, "shotOn") {
        let Value::String(s) = v else { return Err(type_error("shotOn.trim")) };
        let t = js::trim(s);
        if !t.is_empty() && !shot_on_ok(t) {
            return Err(AppError::status(400, "작업 시기는 YYYY.MM 형식으로 입력해주세요."));
        }
        d.push(("shot_on", Val::Text((!t.is_empty()).then(|| t.to_string()))));
    }
    if let Some(v) = present(req, "story") {
        let Value::String(s) = v else { return Err(type_error("story.replace")) };
        let t = strip_tags(s);
        if utf16_len(&t) > 3000 {
            return Err(AppError::status(400, "작업 이야기는 3000자 이내로 입력해주세요."));
        }
        d.push(("story", Val::Text((!t.is_empty()).then_some(t))));
    }
    Ok(())
}

/// `^\d{4}\.(0[1-9]|1[0-2])$`
fn shot_on_ok(t: &str) -> bool {
    let b = t.as_bytes();
    b.len() == 7
        && b[..4].iter().all(u8::is_ascii_digit)
        && b[4] == b'.'
        && matches!((b[5], b[6]), (b'0', b'1'..=b'9') | (b'1', b'0'..=b'2'))
}

/// applyCredits — 최대 20명, 역할 20자·이름 40자 필수, 빈 줄 무시, @프로필명 형식만 검사
fn apply_credits(d: &mut Changes, req: &Json) -> AppResult<()> {
    let Some(credits) = present(req, "credits") else { return Ok(()) };
    let too_many = || AppError::status(400, "함께한 사람은 20명까지 적을 수 있어요.");
    let items: &[Value] = match credits {
        Value::Array(a) => {
            if a.len() > 20 {
                return Err(too_many());
            }
            a
        }
        // 문자열은 글자마다 빈 줄로 돈다(TS for-of) — 길이만 본다
        Value::String(s) => {
            if utf16_len(s) > 20 {
                return Err(too_many());
            }
            &[]
        }
        Value::Object(o) if o.get("length").and_then(Value::as_f64).is_some_and(|n| n > 20.0) => return Err(too_many()),
        _ => return Err(type_error("credits is not iterable")),
    };
    let mut out: Vec<Value> = Vec::new();
    for c in items {
        let Some(o) = c.as_object() else { continue };
        let text = |k: &str, f: fn(&str) -> String| -> AppResult<String> {
            match o.get(k) {
                None | Some(Value::Null) => Ok(String::new()),
                Some(Value::String(s)) => Ok(f(s)),
                Some(_) => Err(type_error(k)),
            }
        };
        let role = text("role", strip_tags)?;
        let name = text("name", strip_tags)?;
        let profile = text("profileName", |s| {
            let t = js::trim(s);
            t.strip_prefix('@').unwrap_or(t).to_string()
        })?;
        if role.is_empty() && name.is_empty() && profile.is_empty() {
            continue;
        }
        if role.is_empty() || name.is_empty() {
            return Err(AppError::status(400, "함께한 사람은 역할과 이름을 모두 적어 주세요."));
        }
        if utf16_len(&role) > 20 || utf16_len(&name) > 40 {
            return Err(AppError::status(400, "역할은 20자, 이름은 40자 이내로 적어 주세요."));
        }
        if !profile.is_empty() && !(profile.len() <= 30 && profile.bytes().all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))) {
            return Err(AppError::status(400, "프로필명 형식이 올바르지 않아요."));
        }
        out.push(clean(Some(Value::from(role)), Some(Value::from(name)), (!profile.is_empty()).then(|| Value::from(profile)), None));
    }
    let json = if out.is_empty() { None } else { Some(serde_json::to_string(&out).map_err(AppError::internal)?) };
    d.push(("credits_json", Val::Text(json)));
    Ok(())
}

fn push_val(qb: &mut QueryBuilder<Postgres>, v: &Val) {
    match v {
        Val::Text(t) => qb.push_bind(t.clone()),
        Val::Int(i) => qb.push_bind(*i),
        Val::Bool(b) => qb.push_bind(*b),
        Val::Invalid => unreachable!("Invalid는 저장 전에 거른다"),
    };
}

fn reject_invalid(d: &Changes) -> AppResult<()> {
    match d.iter().find(|(_, v)| *v == Val::Invalid) {
        Some((k, _)) => Err(AppError::internal(format!("Prisma 값 오류: {k}"))),
        None => Ok(()),
    }
}

/// 지금 값과 다른 칸이 있는지(TS changed — 같으면 updated_at도 그대로)
fn differs(s: &SeriesRow, k: &str, v: &Val) -> bool {
    let cur = match k {
        "title" => Val::Text(Some(s.title.clone())),
        "description" => Val::Text(s.description.clone()),
        "cover_image_url" => Val::Text(s.cover_image_url.clone()),
        "display_order" => Val::Int(s.display_order),
        "draft" => Val::Bool(s.draft),
        "pinned" => Val::Bool(s.pinned),
        "shoot_type" => Val::Text(s.shoot_type.clone()),
        "client_label" => Val::Text(s.client_label.clone()),
        "shot_on" => Val::Text(s.shot_on.clone()),
        "story" => Val::Text(s.story.clone()),
        "credits_json" => Val::Text(s.credits_json.clone()),
        _ => return true,
    };
    cur != *v
}

/// memberId — 없으면 로그인 회원, 남의 것이면 관리자만(관리자가 이상한 값을 보내면 BigInt 변환 실패처럼 500)
fn target_member(req: &Json, user: &AuthUser) -> Result<i64, Response> {
    let bad = |e: AppError| e.into_response();
    let Some(v) = present(req, "memberId") else { return Ok(user.id) };
    if v.as_f64().is_some_and(|n| v.is_number() && n == user.id as f64) {
        return Ok(user.id);
    }
    if !user.is_admin() {
        return Err(empty(403));
    }
    match v {
        Value::Number(n) => match n.as_f64() {
            Some(f) if f.fract() == 0.0 => to_i64(f).map_err(bad),
            _ => Err(bad(AppError::internal("BigInt 변환 실패"))),
        },
        Value::String(s) => big_int_string(s).ok_or_else(|| bad(AppError::internal("BigInt 변환 실패"))),
        Value::Bool(b) => Ok(i64::from(*b)),
        _ => Err(bad(AppError::internal("BigInt 변환 실패"))),
    }
}

/// JS `BigInt("…")` — 앞뒤 공백, 빈 글자는 0, 10진(부호 가능)·0x·0o·0b. i64를 넘으면 None(Prisma도 500)
fn big_int_string(s: &str) -> Option<i64> {
    let t = js::trim(s);
    if t.is_empty() {
        return Some(0);
    }
    let radix = |p: &str| t.get(..2).filter(|h| h.eq_ignore_ascii_case(p)).map(|_| &t[2..]);
    for (p, r) in [("0x", 16), ("0o", 8), ("0b", 2)] {
        if let Some(d) = radix(p) {
            return (!d.is_empty() && d.chars().all(|c| c.is_digit(r))).then(|| i64::from_str_radix(d, r).ok()).flatten();
        }
    }
    let digits = t.strip_prefix(['+', '-']).unwrap_or(t);
    (!digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit())).then(|| t.parse::<i64>().ok()).flatten()
}

async fn create(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let b = &p.body;
        let title = match present(b, "title") {
            None => return Ok(empty(400)),
            Some(Value::String(s)) if js::trim(s).is_empty() => return Ok(empty(400)),
            Some(Value::String(s)) => js::trim(s).to_string(),
            Some(_) => return Err(type_error("title.trim")),
        };
        let member_id = match target_member(b, &user) {
            Ok(m) => m,
            Err(r) => return Ok(r),
        };
        let db = db(&st)?;
        let next_order: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM series WHERE member_id = $1").bind(member_id).fetch_one(db).await.map_err(sql_err)?;
        let mut d: Changes = Vec::new();
        apply_work_note(&mut d, b)?;
        apply_credits(&mut d, b)?;
        let mut cols: Changes = vec![
            ("description", present(b, "description").map(text_val).unwrap_or(Val::Text(None))),
            ("cover_image_url", present(b, "coverImageUrl").map(text_val).unwrap_or(Val::Text(None))),
            ("display_order", present(b, "displayOrder").map(int_val).unwrap_or_else(|| int_val(&Value::from(next_order)))),
        ];
        cols.extend(d);
        reject_invalid(&cols)?;
        let t = now_ms();
        let mut qb = QueryBuilder::<Postgres>::new("INSERT INTO series (member_id, title, created_at, updated_at");
        for (k, _) in &cols {
            qb.push(", ").push(*k);
        }
        qb.push(") VALUES (").push_bind(member_id).push(", ").push_bind(title).push(", ").push_bind(t).push(", ").push_bind(t);
        for (_, v) in &cols {
            qb.push(", ");
            push_val(&mut qb, v);
        }
        qb.push(format!(") RETURNING {COLS}"));
        let saved = qb.build_query_as::<SeriesRow>().fetch_one(db).await.map_err(sql_err)?;
        Ok(raw(201, &Value::Object(detail_body(&saved, Vec::new()))))
    }
    .await)
}

async fn update(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = auth::parse_id(&raw_id)?;
        let db = db(&st)?;
        let Some(s) = find(db, id).await? else { return Ok(empty(404)) };
        if s.member_id != user.id {
            return Ok(empty(403));
        }
        let b = &p.body;
        let mut d: Changes = Vec::new();
        match present(b, "title") {
            None => {}
            Some(Value::String(t)) => {
                if !js::trim(t).is_empty() {
                    d.push(("title", Val::Text(Some(js::trim(t).to_string()))));
                }
            }
            Some(_) => return Err(type_error("title.trim")),
        }
        if let Some(v) = present(b, "description") {
            d.push(("description", text_val(v)));
        }
        if let Some(v) = present(b, "coverImageUrl") {
            d.push(("cover_image_url", text_val(v)));
        }
        // TS는 받은 값(2.5) 그대로 지금 값과 비교한다 — 소수면 저장값(2)과 같아도 "바뀜"(updated_at 갱신)
        let mut fractional = false;
        if let Some(v) = present(b, "displayOrder") {
            fractional = v.as_f64().is_some_and(|n| n.fract() != 0.0);
            d.push(("display_order", int_val(v)));
        }
        apply_work_note(&mut d, b)?;
        apply_credits(&mut d, b)?;
        if let Some(v) = present(b, "pinned") {
            d.push(("pinned", bool_val(v)));
        }
        // 같은 칸을 두 번 넣지 않는다 — 마지막 값이 이긴다(JS 객체 대입과 같음)
        let mut merged: Changes = Vec::new();
        for (k, v) in d {
            match merged.iter_mut().find(|(mk, _)| *mk == k) {
                Some(slot) => slot.1 = v,
                None => merged.push((k, v)),
            }
        }
        let changed = fractional || merged.iter().any(|(k, v)| *v == Val::Invalid || differs(&s, k, v));
        let pin = b.get("pinned") == Some(&Value::Bool(true));
        let mut tx = db.begin().await.map_err(sql_err)?;
        let saved = if changed {
            reject_invalid(&merged)?;
            let mut qb = QueryBuilder::<Postgres>::new("UPDATE series SET ");
            for (k, v) in &merged {
                qb.push(*k).push(" = ");
                push_val(&mut qb, v);
                qb.push(", ");
            }
            qb.push("updated_at = ").push_bind(now_ms()).push(" WHERE id = ").push_bind(s.id).push(format!(" RETURNING {COLS}"));
            qb.build_query_as::<SeriesRow>().fetch_one(&mut *tx).await.map_err(sql_err)?
        } else {
            s.clone()
        };
        if pin {
            sqlx::query("UPDATE series SET pinned = false WHERE member_id = $1 AND id <> $2 AND pinned = true")
                .bind(s.member_id)
                .bind(s.id)
                .execute(&mut *tx)
                .await
                .map_err(sql_err)?;
        }
        tx.commit().await.map_err(sql_err)?;
        Ok(raw(200, &Value::Object(detail_body(&saved, ordered_photos(db, s.id).await?))))
    }
    .await)
}

/// 본인 작업만 — 없으면 404, 남의 것이면 403(본문 없음)
async fn own(db: &PgPool, id: i64, user: &AuthUser) -> AppResult<Result<SeriesRow, Response>> {
    Ok(match find(db, id).await? {
        None => Err(empty(404)),
        Some(s) if s.member_id != user.id => Err(empty(403)),
        Some(s) => Ok(s),
    })
}

async fn remove(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = auth::parse_id(&raw_id)?;
        let db = db(&st)?;
        let s = match own(db, id, &user).await? {
            Ok(s) => s,
            Err(r) => return Ok(r),
        };
        let mut tx = db.begin().await.map_err(sql_err)?;
        for sql in ["DELETE FROM series_photos WHERE series_id = $1", "DELETE FROM series_appreciations WHERE series_id = $1", "DELETE FROM series WHERE id = $1"] {
            sqlx::query(sql).bind(s.id).execute(&mut *tx).await.map_err(sql_err)?;
        }
        tx.commit().await.map_err(sql_err)?;
        Ok(empty(204))
    }
    .await)
}

async fn add_photo(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = auth::parse_id(&raw_id)?;
        let b = &p.body;
        // typeof photoId === 'number' → Math.trunc
        let Some(photo_id) = b.get("photoId").filter(|v| v.is_number()).and_then(Value::as_f64).map(f64::trunc) else {
            return Ok(empty(400));
        };
        let db = db(&st)?;
        let s = match own(db, id, &user).await? {
            Ok(s) => s,
            Err(r) => return Ok(r),
        };
        let photo_id = to_i64(photo_id)?;
        if photo::by_id(db, photo_id).await.map_err(sql_err)?.is_none() {
            return Ok(empty(404));
        }
        let dup: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM series_photos WHERE series_id = $1 AND photo_id = $2")
            .bind(s.id)
            .bind(photo_id)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        if dup > 0 {
            return Ok(raw(409, &json!({ "message": "이미 추가된 사진입니다." })));
        }
        let next: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM series_photos WHERE series_id = $1").bind(s.id).fetch_one(db).await.map_err(sql_err)?;
        let order = match b.get("displayOrder").filter(|v| v.is_number()).and_then(Value::as_f64) {
            Some(n) => int_val(&Value::from(n.trunc())),
            None => int_val(&Value::from(next)),
        };
        let Val::Int(order) = order else { return Err(AppError::internal("Prisma 값 오류: display_order")) };
        sqlx::query("INSERT INTO series_photos (series_id, photo_id, display_order, created_at) VALUES ($1, $2, $3, $4)")
            .bind(s.id)
            .bind(photo_id)
            .bind(order)
            .bind(now_ms())
            .execute(db)
            .await
            .map_err(sql_err)?;
        Ok(empty(201))
    }
    .await)
}

async fn remove_photo(State(st): State<AppState>, Path((raw_id, raw_photo)): Path<(String, String)>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = auth::parse_id(&raw_id)?;
        let photo_id = auth::parse_id(&raw_photo)?;
        let db = db(&st)?;
        let s = match own(db, id, &user).await? {
            Ok(s) => s,
            Err(r) => return Ok(r),
        };
        sqlx::query("DELETE FROM series_photos WHERE series_id = $1 AND photo_id = $2").bind(s.id).bind(photo_id).execute(db).await.map_err(sql_err)?;
        Ok(empty(204))
    }
    .await)
}

/// 에디터 추천 — updated_at을 건드리지 않는다(최근 수정순 유지)
async fn set_featured(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require_admin(&st, &p.headers).await?;
        let id = auth::parse_id(&raw_id)?;
        let Some(Value::Bool(featured)) = p.body.get("featured").cloned() else {
            return Err(AppError::status(400, "featured(true/false)가 필요합니다."));
        };
        let db = db(&st)?;
        let s = find(db, id).await?.ok_or_else(not_found_work)?;
        if featured && s.draft == Some(true) {
            return Err(AppError::status(400, "초안 작업은 추천할 수 없어요."));
        }
        sqlx::query("UPDATE series SET featured_at = $1 WHERE id = $2")
            .bind(featured.then(now_ms))
            .bind(s.id)
            .execute(db)
            .await
            .map_err(sql_err)?;
        tracing::info!(target: "SeriesController", "[ADMIN] series featured: seriesId={id} featured={featured} by memberId={}", user.id);
        Ok(raw(200, &json!({ "id": id, "featured": featured })))
    }
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strip_tags_like_js_regex() {
        assert_eq!(strip_tags(" <b>굵게</b> 글 "), "굵게 글");
        assert_eq!(strip_tags("a < b"), "a < b");
        assert_eq!(strip_tags("<a<b>c"), "c");
        assert_eq!(strip_tags("x<y\nz>w"), "xw");
    }

    #[test]
    fn shot_on_and_credits_read() {
        assert!(shot_on_ok("2026.01") && shot_on_ok("1999.12"));
        assert!(!shot_on_ok("2026.13") && !shot_on_ok("2026.00") && !shot_on_ok("26.01") && !shot_on_ok("２０２６.01"));
        assert_eq!(read_credits(Some("깨짐")), Vec::<Value>::new());
        assert_eq!(read_credits(Some("{}")), Vec::<Value>::new());
        assert_eq!(
            read_credits(Some(r#"[{"role":"모델","name":"가","profileName":null},3,{"linked":true}]"#)),
            vec![json!({"role":"모델","name":"가"}), json!({}), json!({"linked":true})]
        );
    }

    #[test]
    fn credits_validation() {
        let body = |v: Value| v.as_object().cloned().unwrap();
        let mut d = Vec::new();
        apply_credits(&mut d, &body(json!({"credits": [{"role":" 모델 ","name":"<i>가</i>","profileName":" @ab.c "}, {"role":""}, 5]}))).unwrap();
        assert_eq!(d, vec![("credits_json", Val::Text(Some(r#"[{"role":"모델","name":"가","profileName":"ab.c"}]"#.into())))]);
        let mut d = Vec::new();
        apply_credits(&mut d, &body(json!({"credits": "짧은 글"}))).unwrap();
        assert_eq!(d, vec![("credits_json", Val::Text(None))]);
        assert_eq!(apply_credits(&mut Vec::new(), &body(json!({"credits": [{"role":"a"}]}))).unwrap_err().status, 400);
        assert_eq!(apply_credits(&mut Vec::new(), &body(json!({"credits": [{"role":5}]}))).unwrap_err().status, 500);
        assert_eq!(apply_credits(&mut Vec::new(), &body(json!({"credits": 3}))).unwrap_err().status, 500);
    }
}
