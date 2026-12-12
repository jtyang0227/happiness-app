//! 출사 현장 모드·베스트 포토·스토리·내 출사 기록(R7c) — TS gathering-snapday.controller.ts 1:1,
//! 색 사냥 — gathering-color-hunt.controller.ts 1:1. 둘 다 새 API에만 있는 경로(Spring에는 없다).
//! 순위·베스트 포토·스토리 목록·색 사냥 조회는 공개, 나머지는 로그인. 응답은 래퍼 없는 JSON.
//! 출사 시작·종료·스토리 태그 알림(`badge` 신호)을 만드므로 `router`는 실시간 다리(INTERNAL_TOKEN)가 있을 때만 붙는다(main.rs).
//! 색 사냥(`color_router`)은 알림이 없어 따로 붙인다.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{delete, get, post};
use chrono::{Datelike, NaiveDate, NaiveDateTime};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, HashMap, HashSet};

use super::gathering::{apply_winner_for, notify_many_safe};
use super::series::strip_tags;
use super::{Path, db, empty, reply, split};
use crate::AppState;
use crate::auth::{self, AuthUser, parse_id};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::escape::escape_html4;
use crate::java;
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::response::json_response;

const MAX_BEST_VOTES: i64 = 3;
const MIN_COLORS: usize = 3;
const MAX_COLORS: usize = 5;
const MAX_PHOTOS: i64 = 40;
const NAME_MAX: usize = 12;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/gatherings/{id}/start", post(start))
        .route("/api/gatherings/{id}/end", post(end))
        .route("/api/gatherings/best/ranking", get(ranking))
        .route("/api/gatherings/{id}/best", get(best))
        .route("/api/gatherings/{id}/best/{photoId}", post(vote).delete(unvote))
        .route("/api/gatherings/stories/mine", get(my_stories))
        .route("/api/gatherings/{id}/stories", get(stories).post(create_story))
        .route("/api/gatherings/stories/{id}", delete(delete_story))
        .route("/api/gatherings/my/history", get(history))
}

pub fn color_router() -> Router<AppState> {
    Router::new().route("/api/gatherings/{id}/color-hunt", get(color_get).put(color_put))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn bad(message: &str) -> AppError {
    AppError::status(400, message)
}

fn opt(v: &Option<String>) -> Value {
    v.clone().map_or(Value::Null, Value::from)
}

#[derive(sqlx::FromRow)]
struct Gathering {
    id: i64,
    status: String,
    title: String,
    created_by: i64,
    category: Option<String>,
    color_palette: Option<String>,
}

async fn gathering(db: &sqlx::PgPool, id: i64) -> AppResult<Gathering> {
    sqlx::query_as("SELECT id, status, title, created_by, category, color_palette FROM gatherings WHERE id = $1")
        .bind(id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?
        .ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))
}

/// 모임장도 참여자로 본다(2026-12-04) — 아니면 참여 기록이 PARTICIPATING
async fn participating(db: &sqlx::PgPool, gathering_id: i64, member_id: i64) -> AppResult<bool> {
    let created_by: Option<i64> = sqlx::query_scalar("SELECT created_by FROM gatherings WHERE id = $1")
        .bind(gathering_id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?;
    if created_by == Some(member_id) {
        return Ok(true);
    }
    let status: Option<String> = sqlx::query_scalar("SELECT status FROM gathering_participants WHERE gathering_id = $1 AND member_id = $2 LIMIT 1")
        .bind(gathering_id)
        .bind(member_id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?;
    Ok(status.as_deref() == Some("PARTICIPATING"))
}

/// 참여 확정 회원에게 — TS findMany처럼 정렬 없이(행 순서)
async fn notify_participants(st: &AppState, db: &sqlx::PgPool, gathering_id: i64, kind: &str, message: &str) -> AppResult<()> {
    let members: Vec<i64> = sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING'")
        .bind(gathering_id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    notify_many_safe(st, db, &members, gathering_id, kind, message, None).await;
    Ok(())
}

/// Express 5 기본(simple) 쿼리를 `x ? Number(x) : 기본값`처럼 — 없거나 빈 값이면 None,
/// 같은 이름이 둘 이상이면 배열이라 `Number(배열)`은 NaN. 값은 TS처럼 escapeHtml4를 거친다
fn query_number(uri: &Uri, name: &str) -> Option<f64> {
    let q = uri.query()?;
    let vals: Vec<String> = form_urlencoded::parse(q.as_bytes()).filter(|(k, _)| k == name).map(|(_, v)| escape_html4(&v)).collect();
    match vals.as_slice() {
        [] => None,
        [one] if one.is_empty() => None,
        [one] => Some(js::str_to_number(one)),
        _ => Some(f64::NAN),
    }
}

fn is_integer(n: f64) -> bool {
    n.is_finite() && n.fract() == 0.0
}

// ---------- 현장 모드 ----------

async fn start(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            if g.created_by != user.id && !user.is_admin() {
                return Err(AppError::status(403, "모임을 만든 사람이나 관리자만 출사를 시작할 수 있습니다."));
            }
            if g.status == "ONGOING" {
                return Err(bad("이미 진행 중인 출사입니다."));
            }
            if !["RECRUITING", "RECRUITMENT_CLOSED", "SCHEDULED"].contains(&g.status.as_str()) {
                return Err(bad(&format!("현재 상태({})에서는 출사를 시작할 수 없습니다.", g.status)));
            }
            // 모집 중에 바로 시작하면 모집 마감처럼 장소 투표 결과를 반영한다
            let place = if g.status == "RECRUITING" { apply_winner_for(&st, db, g.id, &g.title).await? } else { None };
            let (location, spot) = place.map_or((None, None), |(l, s)| (Some(l), s));
            let done = sqlx::query("UPDATE gatherings SET status = 'ONGOING', location = COALESCE($2, location), spot_id = COALESCE($3, spot_id) WHERE id = $1")
                .bind(g.id)
                .bind(location)
                .bind(spot)
                .execute(db)
                .await
                .map_err(sql_err)?;
            if done.rows_affected() == 0 {
                return Err(AppError::internal("Prisma P2025: 수정할 모임이 없습니다"));
            }
            tracing::info!("[GATHERING] 출사 시작: id={}, by={}", g.id, user.id);
            notify_participants(&st, db, g.id, "GATHERING_STARTED", &format!("'{}' 출사가 시작됐어요. 현장 사진을 올려 주세요.", g.title)).await?;
            Ok(json_response(201, &json!({ "id": g.id, "status": "ONGOING" })))
        }
        .await,
    )
}

async fn end(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            if g.created_by != user.id && !user.is_admin() {
                return Err(AppError::status(403, "모임을 만든 사람이나 관리자만 출사를 종료할 수 있습니다."));
            }
            if g.status != "ONGOING" {
                return Err(bad("진행 중인 출사만 종료할 수 있습니다."));
            }
            let done = sqlx::query("UPDATE gatherings SET status = 'ENDED' WHERE id = $1").bind(g.id).execute(db).await.map_err(sql_err)?;
            if done.rows_affected() == 0 {
                return Err(AppError::internal("Prisma P2025: 수정할 모임이 없습니다"));
            }
            tracing::info!("[GATHERING] 출사 종료: id={}, by={}", g.id, user.id);
            notify_participants(&st, db, g.id, "GATHERING_ENDED", &format!("'{}' 출사가 끝났어요. 앨범에서 베스트 포토에 투표해 주세요.", g.title)).await?;
            Ok(json_response(201, &json!({ "id": g.id, "status": "ENDED" })))
        }
        .await,
    )
}

// ---------- 베스트 포토 ----------

/// 월간·연말 베스트 포토 — 그 기간에 시작한 끝난 출사들의 표를 모아 순위. month가 없으면 연간
async fn ranking(State(st): State<AppState>, uri: Uri) -> Response {
    reply(
        async {
            let year = query_number(&uri, "year").unwrap_or_else(|| chrono::Utc::now().year() as f64);
            let month = query_number(&uri, "month");
            if !is_integer(year) || !(2000.0..=2100.0).contains(&year) {
                return Err(bad("연도가 올바르지 않습니다."));
            }
            if let Some(m) = month
                && (!is_integer(m) || !(1.0..=12.0).contains(&m))
            {
                return Err(bad("월은 1~12 사이여야 합니다."));
            }
            let raw_size = query_number(&uri, "size").filter(|n| !n.is_nan() && *n != 0.0).unwrap_or(12.0);
            // slice(0, 2.5)는 2장 — 1~50 사이라 버림이면 충분하다
            let size = raw_size.clamp(1.0, 50.0).trunc() as usize;
            let y = year as i32;
            let (from, to) = match month {
                Some(m) => {
                    let m = m as u32;
                    let to = if m == 12 { NaiveDate::from_ymd_opt(y + 1, 1, 1) } else { NaiveDate::from_ymd_opt(y, m + 1, 1) };
                    (NaiveDate::from_ymd_opt(y, m, 1), to)
                }
                None => (NaiveDate::from_ymd_opt(y, 1, 1), NaiveDate::from_ymd_opt(y + 1, 1, 1)),
            };
            let (from, to) = (from.and_then(|d| d.and_hms_opt(0, 0, 0)), to.and_then(|d| d.and_hms_opt(0, 0, 0)));
            let (Some(from), Some(to)) = (from, to) else { return Err(AppError::internal("날짜 계산 실패")) };
            let mut out = Map::new();
            out.insert("year".into(), js::num(year));
            out.insert("month".into(), month.map_or(Value::Null, js::num));
            out.insert("items".into(), Value::Array(vec![]));
            let db = db(&st)?;
            let gs: Vec<(i64, String, NaiveDateTime)> =
                sqlx::query_as("SELECT id, title, start_date_time FROM gatherings WHERE status = 'ENDED' AND start_date_time >= $1 AND start_date_time < $2")
                    .bind(from)
                    .bind(to)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            if gs.is_empty() {
                return Ok(json_response(200, &Value::Object(out)));
            }
            let ids: Vec<i64> = gs.iter().map(|g| g.0).collect();
            let mut top: Vec<(i64, i64)> = sqlx::query_as("SELECT photo_id, count(*) FROM gathering_best_votes WHERE gathering_id = ANY($1) GROUP BY photo_id")
                .bind(&ids)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
            top.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
            top.truncate(size);
            if top.is_empty() {
                return Ok(json_response(200, &Value::Object(out)));
            }
            let photo_ids: Vec<i64> = top.iter().map(|t| t.0).collect();
            let photos: Vec<(i64, i64, String, Option<String>)> =
                sqlx::query_as("SELECT id, gathering_post_id, image_url, caption FROM gathering_photos WHERE id = ANY($1)")
                    .bind(&photo_ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            let post_ids: Vec<i64> = photos.iter().map(|p| p.1).collect::<HashSet<_>>().into_iter().collect();
            let posts: Vec<(i64, i64, i64, String, Option<String>)> =
                sqlx::query_as("SELECT id, gathering_id, member_id, member_name, member_avatar_url FROM gathering_posts WHERE id = ANY($1)")
                    .bind(&post_ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            let photo_by: HashMap<i64, _> = photos.iter().map(|p| (p.0, p)).collect();
            let post_by: HashMap<i64, _> = posts.iter().map(|p| (p.0, p)).collect();
            let g_by: HashMap<i64, _> = gs.iter().map(|g| (g.0, g)).collect();
            let (mut rank, mut prev) = (0usize, -1i64);
            let mut items = Vec::new();
            for (i, (photo_id, votes)) in top.iter().enumerate() {
                let Some(ph) = photo_by.get(photo_id) else { continue };
                let Some(post) = post_by.get(&ph.1) else { continue };
                let Some(g) = g_by.get(&post.1) else { continue };
                if *votes != prev {
                    rank = i + 1;
                    prev = *votes;
                }
                let mut o = Map::new();
                o.insert("rank".into(), Value::from(rank));
                o.insert("photoId".into(), Value::from(ph.0));
                o.insert("imageUrl".into(), Value::from(ph.2.clone()));
                o.insert("caption".into(), opt(&ph.3));
                o.insert("votes".into(), Value::from(*votes));
                o.insert("gatheringId".into(), Value::from(g.0));
                o.insert("gatheringTitle".into(), Value::from(g.1.clone()));
                o.insert("gatheringStartDateTime".into(), Value::from(local_naive(g.2)));
                o.insert("memberId".into(), Value::from(post.2));
                o.insert("memberName".into(), Value::from(post.3.clone()));
                o.insert("memberAvatarUrl".into(), opt(&post.4));
                items.push(Value::Object(o));
            }
            out.insert("items".into(), Value::Array(items));
            Ok(json_response(200, &Value::Object(out)))
        }
        .await,
    )
}

#[derive(sqlx::FromRow)]
struct PhotoRow {
    id: i64,
    gathering_post_id: i64,
    image_url: String,
    caption: Option<String>,
    created_at: NaiveDateTime,
}

/// GET /{id}/best 본문 — 투표·표 빼기도 같은 본문을 돌려준다
async fn best_body(db: &sqlx::PgPool, id: i64, user: Option<&AuthUser>) -> AppResult<Value> {
    let g = gathering(db, id).await?;
    let posts: Vec<(i64, i64, String)> = sqlx::query_as("SELECT id, member_id, member_name FROM gathering_posts WHERE gathering_id = $1")
        .bind(g.id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let photos: Vec<PhotoRow> = if posts.is_empty() {
        Vec::new()
    } else {
        let post_ids: Vec<i64> = posts.iter().map(|p| p.0).collect();
        sqlx::query_as(
            "SELECT id, gathering_post_id, image_url, caption, created_at FROM gathering_photos WHERE gathering_post_id = ANY($1) ORDER BY created_at ASC, id ASC",
        )
        .bind(&post_ids)
        .fetch_all(db)
        .await
        .map_err(sql_err)?
    };
    let counts: HashMap<i64, i64> = sqlx::query_as::<_, (i64, i64)>("SELECT photo_id, count(*) FROM gathering_best_votes WHERE gathering_id = $1 GROUP BY photo_id")
        .bind(g.id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?
        .into_iter()
        .collect();
    let mine: Vec<i64> = match user {
        Some(u) => sqlx::query_scalar("SELECT photo_id FROM gathering_best_votes WHERE gathering_id = $1 AND member_id = $2")
            .bind(g.id)
            .bind(u.id)
            .fetch_all(db)
            .await
            .map_err(sql_err)?,
        None => Vec::new(),
    };
    let post_by: HashMap<i64, &(i64, i64, String)> = posts.iter().map(|p| (p.0, p)).collect();
    let mut list: Vec<(i64, i64, Value)> = Vec::new();
    for ph in &photos {
        let Some(post) = post_by.get(&ph.gathering_post_id) else { continue };
        let votes = counts.get(&ph.id).copied().unwrap_or(0);
        let mut o = Map::new();
        o.insert("photoId".into(), Value::from(ph.id));
        o.insert("imageUrl".into(), Value::from(ph.image_url.clone()));
        o.insert("caption".into(), opt(&ph.caption));
        o.insert("postId".into(), Value::from(post.0));
        o.insert("memberId".into(), Value::from(post.1));
        o.insert("memberName".into(), Value::from(post.2.clone()));
        o.insert("votes".into(), Value::from(votes));
        o.insert("createdAt".into(), Value::from(local_naive(ph.created_at)));
        list.push((votes, ph.id, Value::Object(o)));
    }
    list.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    let can_vote = match user {
        Some(u) if g.status == "ENDED" => participating(db, g.id, u.id).await?,
        _ => false,
    };
    let mut out = Map::new();
    out.insert("open".into(), Value::Bool(g.status == "ENDED"));
    out.insert("maxVotes".into(), Value::from(MAX_BEST_VOTES));
    out.insert("myVotes".into(), Value::Array(mine.into_iter().map(Value::from).collect()));
    out.insert("canVote".into(), Value::Bool(can_vote));
    out.insert("photos".into(), Value::Array(list.into_iter().map(|x| x.2).collect()));
    Ok(Value::Object(out))
}

async fn best(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::resolve(&st, &headers).await;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            Ok(json_response(200, &best_body(db, id, user.as_ref()).await?))
        }
        .await,
    )
}

/// 투표할 수 있는지 — 끝난 출사·참여자·이 출사의 사진
async fn check_voter(db: &sqlx::PgPool, gathering_id: i64, photo_id: i64, member_id: i64) -> AppResult<Gathering> {
    let g = gathering(db, gathering_id).await?;
    if g.status != "ENDED" {
        return Err(bad("출사가 끝난 뒤에 베스트 포토 투표를 할 수 있습니다."));
    }
    if !participating(db, g.id, member_id).await? {
        return Err(AppError::status(403, "출사 참여자만 투표할 수 있습니다."));
    }
    let post_id: Option<i64> = sqlx::query_scalar("SELECT gathering_post_id FROM gathering_photos WHERE id = $1")
        .bind(photo_id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?;
    let owner: Option<i64> = match post_id {
        Some(p) => sqlx::query_scalar("SELECT gathering_id FROM gathering_posts WHERE id = $1").bind(p).fetch_optional(db).await.map_err(sql_err)?,
        None => None,
    };
    if owner != Some(g.id) {
        return Err(AppError::status(404, "이 출사의 사진이 아닙니다."));
    }
    Ok(g)
}

async fn vote(State(st): State<AppState>, Path((raw_id, raw_photo)): Path<(String, String)>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            let photo_id = parse_id(&raw_photo)?;
            let db = db(&st)?;
            let g = check_voter(db, id, photo_id, user.id).await?;
            let existing: Option<i64> = sqlx::query_scalar("SELECT id FROM gathering_best_votes WHERE photo_id = $1 AND member_id = $2 LIMIT 1")
                .bind(photo_id)
                .bind(user.id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
            if existing.is_none() {
                let used: i64 = sqlx::query_scalar("SELECT count(*) FROM gathering_best_votes WHERE gathering_id = $1 AND member_id = $2")
                    .bind(g.id)
                    .bind(user.id)
                    .fetch_one(db)
                    .await
                    .map_err(sql_err)?;
                if used >= MAX_BEST_VOTES {
                    return Err(bad(&format!("베스트 포토는 {MAX_BEST_VOTES}장까지 고를 수 있어요. 다른 사진의 표를 먼저 빼 주세요.")));
                }
                sqlx::query("INSERT INTO gathering_best_votes (gathering_id, photo_id, member_id, created_at) VALUES ($1, $2, $3, $4)")
                    .bind(g.id)
                    .bind(photo_id)
                    .bind(user.id)
                    .bind(now_ms())
                    .execute(db)
                    .await
                    .map_err(sql_err)?;
            }
            Ok(json_response(201, &best_body(db, id, Some(&user)).await?))
        }
        .await,
    )
}

async fn unvote(State(st): State<AppState>, Path((raw_id, raw_photo)): Path<(String, String)>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            let photo_id = parse_id(&raw_photo)?;
            let db = db(&st)?;
            check_voter(db, id, photo_id, user.id).await?;
            sqlx::query("DELETE FROM gathering_best_votes WHERE photo_id = $1 AND member_id = $2")
                .bind(photo_id)
                .bind(user.id)
                .execute(db)
                .await
                .map_err(sql_err)?;
            Ok(json_response(200, &best_body(db, id, Some(&user)).await?))
        }
        .await,
    )
}

// ---------- 스토리 ----------

#[derive(sqlx::FromRow)]
struct StoryRow {
    id: i64,
    gathering_id: i64,
    member_id: i64,
    image_url: String,
    caption: Option<String>,
    tagged_member_ids: Option<String>,
    created_at: NaiveDateTime,
}

macro_rules! story_cols {
    () => {
        "id, gathering_id, member_id, image_url, caption, tagged_member_ids, created_at"
    };
}

/// `(s ?? '').split(',').filter(Boolean)`
fn tags_of(s: &Option<String>) -> Vec<&str> {
    s.as_deref().unwrap_or("").split(',').filter(|t| !t.is_empty()).collect()
}

/// JS `BigInt(t)` — 바꿀 수 없으면 SyntaxError(500), 64비트 밖이면 Prisma 오류(500)
fn tag_id(t: &str) -> AppResult<i64> {
    js::big_int_string(t).ok_or_else(|| AppError::internal(format!("BigInt로 바꿀 수 없는 태그: {t}")))
}

/// (id, name, instagram_id, avatar_url)
type StoryMember = (i64, Option<String>, Option<String>, Option<String>);

async fn story_bodies(db: &sqlx::PgPool, rows: &[StoryRow]) -> AppResult<Vec<Value>> {
    let mut tag_ids = Vec::new();
    for r in rows {
        for t in tags_of(&r.tagged_member_ids) {
            tag_ids.push(tag_id(t)?);
        }
    }
    let ids: Vec<i64> = rows.iter().map(|r| r.member_id).chain(tag_ids).collect::<HashSet<_>>().into_iter().collect();
    let members: Vec<StoryMember> = if ids.is_empty() {
        Vec::new()
    } else {
        sqlx::query_as("SELECT id, name, instagram_id, avatar_url FROM members WHERE id = ANY($1)")
            .bind(&ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?
    };
    let by_id: HashMap<i64, _> = members.iter().map(|m| (m.0, m)).collect();
    let mut out = Vec::with_capacity(rows.len());
    for r in rows {
        let owner = by_id.get(&r.member_id);
        let mut tagged = Vec::new();
        for t in tags_of(&r.tagged_member_ids) {
            let m = by_id.get(&tag_id(t)?);
            let mut o = Map::new();
            o.insert("memberId".into(), js::num(js::str_to_number(t)));
            o.insert("name".into(), m.map_or(Value::Null, |m| opt(&m.1)));
            o.insert("instagramId".into(), m.map_or(Value::Null, |m| opt(&m.2)));
            tagged.push(Value::Object(o));
        }
        let mut o = Map::new();
        o.insert("id".into(), Value::from(r.id));
        o.insert("gatheringId".into(), Value::from(r.gathering_id));
        o.insert("memberId".into(), Value::from(r.member_id));
        o.insert("memberName".into(), owner.map_or(Value::Null, |m| opt(&m.1)));
        o.insert("memberAvatarUrl".into(), owner.map_or(Value::Null, |m| opt(&m.3)));
        o.insert("imageUrl".into(), Value::from(r.image_url.clone()));
        o.insert("caption".into(), opt(&r.caption));
        o.insert("taggedMembers".into(), Value::Array(tagged));
        o.insert("createdAt".into(), Value::from(local_naive(r.created_at)));
        out.push(Value::Object(o));
    }
    Ok(out)
}

async fn my_stories(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let db = db(&st)?;
            let rows: Vec<StoryRow> =
                sqlx::query_as(concat!("SELECT ", story_cols!(), " FROM gathering_stories WHERE member_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100"))
                    .bind(user.id)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            Ok(json_response(200, &Value::Array(story_bodies(db, &rows).await?)))
        }
        .await,
    )
}

async fn stories(State(st): State<AppState>, Path(raw_id): Path<String>) -> Response {
    reply(
        async {
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            let rows: Vec<StoryRow> =
                sqlx::query_as(concat!("SELECT ", story_cols!(), " FROM gathering_stories WHERE gathering_id = $1 ORDER BY created_at DESC, id DESC"))
                    .bind(g.id)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            Ok(json_response(200, &Value::Array(story_bodies(db, &rows).await?)))
        }
        .await,
    )
}

/// TS strip — 태그를 지우고 JS trim, 비면 null
fn strip(s: Option<String>) -> Option<String> {
    s.map(|s| strip_tags(&s)).filter(|s| !s.is_empty())
}

async fn create_story(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            if g.status != "ONGOING" && g.status != "ENDED" {
                return Err(bad("진행 중이거나 끝난 출사에만 스토리를 올릴 수 있습니다."));
            }
            if !participating(db, g.id, user.id).await? {
                return Err(AppError::status(403, "출사 참여자만 스토리를 올릴 수 있습니다."));
            }
            let b: &Json = &p.body;
            let image_url = java::json_string(b.get("imageUrl"))?.map(|s| js::trim(&s).to_string()).unwrap_or_default();
            let scheme_ok = image_url.get(..7).is_some_and(|h| h.eq_ignore_ascii_case("http://")) || image_url.get(..8).is_some_and(|h| h.eq_ignore_ascii_case("https://"));
            if image_url.is_empty() || !scheme_ok || image_url.encode_utf16().count() > 500 {
                return Err(bad("스토리 이미지 주소가 올바르지 않습니다."));
            }
            let caption = strip(java::json_string(b.get("caption"))?).map(|s| js::slice_utf16_stored(&s, 300));
            let raw_tags = b.get("taggedMemberIds").filter(|v| !v.is_null());
            if raw_tags.is_some_and(|v| !v.is_array()) {
                return Err(bad("taggedMemberIds는 목록이어야 합니다."));
            }
            // [...new Set(목록.map(Number).filter(정수 && > 0))].slice(0, 30)
            let mut wanted: Vec<f64> = Vec::new();
            for v in raw_tags.and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[]) {
                let n = js::to_number(v);
                if is_integer(n) && n > 0.0 && !wanted.contains(&n) {
                    wanted.push(n);
                }
            }
            wanted.truncate(30);
            // 태그는 같은 출사 참여자만 남긴다
            let valid: HashSet<String> = if wanted.is_empty() {
                HashSet::new()
            } else {
                let ids = wanted
                    .iter()
                    .map(|n| js::int_to_i64(*n).ok_or_else(|| AppError::internal(format!("BigInt 범위 밖 태그: {n}"))))
                    .collect::<AppResult<Vec<i64>>>()?;
                sqlx::query_scalar::<_, i64>("SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING' AND member_id = ANY($2)")
                    .bind(g.id)
                    .bind(&ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?
                    .into_iter()
                    .map(|m| m.to_string())
                    .collect()
            };
            let ordered: Vec<String> = wanted.iter().map(|n| js::number_to_string(*n)).filter(|w| valid.contains(w)).collect();
            let tagged = (!ordered.is_empty()).then(|| js::slice_utf16_stored(&ordered.join(","), 500));
            let row: StoryRow = sqlx::query_as(concat!(
                "INSERT INTO gathering_stories (gathering_id, member_id, image_url, caption, tagged_member_ids, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING ",
                story_cols!()
            ))
            .bind(g.id)
            .bind(user.id)
            .bind(&image_url)
            .bind(&caption)
            .bind(&tagged)
            .bind(now_ms())
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            tracing::info!("[GATHERING] 스토리 등록: gathering={}, member={}, tags={}", g.id, user.id, ordered.len());
            let me = user.id.to_string();
            let msg = format!("'{}' 스토리에 태그됐어요.", g.title);
            let tagged: Vec<i64> = ordered.iter().filter(|t| **t != me).map(|t| tag_id(t)).collect::<AppResult<_>>()?;
            notify_many_safe(&st, db, &tagged, g.id, "STORY_TAG", &msg, None).await;
            let body = story_bodies(db, std::slice::from_ref(&row)).await?.pop().unwrap_or(Value::Null);
            Ok(json_response(201, &body))
        }
        .await,
    )
}

async fn delete_story(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let owner: Option<i64> = sqlx::query_scalar("SELECT member_id FROM gathering_stories WHERE id = $1")
                .bind(id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
            let Some(owner) = owner else { return Err(AppError::status(404, "스토리를 찾을 수 없습니다.")) };
            if owner != user.id && !user.is_admin() {
                return Err(AppError::status(403, "본인 스토리만 삭제할 수 있습니다."));
            }
            let done = sqlx::query("DELETE FROM gathering_stories WHERE id = $1").bind(id).execute(db).await.map_err(sql_err)?;
            if done.rows_affected() == 0 {
                return Err(AppError::internal("Prisma P2025: 지울 스토리가 없습니다"));
            }
            Ok(empty(204))
        }
        .await,
    )
}

// ---------- 내 출사 기록 ----------

/// (글 id, 모임 id) 또는 (모임 id, 회원 id)
type IdPair = (i64, i64);

#[derive(sqlx::FromRow)]
struct HistoryRow {
    id: i64,
    title: String,
    location: String,
    status: String,
    start_date_time: NaiveDateTime,
    thumbnail_url: Option<String>,
}

async fn history(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let db = db(&st)?;
            let part_ids: Vec<i64> = sqlx::query_scalar("SELECT gathering_id FROM gathering_participants WHERE member_id = $1 AND status = 'PARTICIPATING'")
                .bind(user.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
            let gs: Vec<HistoryRow> = if part_ids.is_empty() {
                Vec::new()
            } else {
                sqlx::query_as(
                    "SELECT id, title, location, status, start_date_time, thumbnail_url FROM gatherings WHERE id = ANY($1) AND status IN ('ONGOING', 'ENDED') \
                     ORDER BY start_date_time DESC, id DESC",
                )
                .bind(&part_ids)
                .fetch_all(db)
                .await
                .map_err(sql_err)?
            };
            let ids: Vec<i64> = gs.iter().map(|g| g.id).collect();
            let story_count: i64 = sqlx::query_scalar("SELECT count(*) FROM gathering_stories WHERE member_id = $1")
                .bind(user.id)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
            let (post_counts, my_posts, together): (HashMap<i64, i64>, Vec<IdPair>, Vec<IdPair>) = if ids.is_empty() {
                (HashMap::new(), Vec::new(), Vec::new())
            } else {
                let post_counts = sqlx::query_as::<_, (i64, i64)>(
                    "SELECT gathering_id, count(*) FROM gathering_posts WHERE gathering_id = ANY($1) AND member_id = $2 GROUP BY gathering_id",
                )
                .bind(&ids)
                .bind(user.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?
                .into_iter()
                .collect();
                let my_posts = sqlx::query_as("SELECT id, gathering_id FROM gathering_posts WHERE gathering_id = ANY($1) AND member_id = $2")
                    .bind(&ids)
                    .bind(user.id)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
                let together =
                    sqlx::query_as("SELECT gathering_id, member_id FROM gathering_participants WHERE gathering_id = ANY($1) AND status = 'PARTICIPATING'")
                        .bind(&ids)
                        .fetch_all(db)
                        .await
                        .map_err(sql_err)?;
                (post_counts, my_posts, together)
            };
            let photo_counts: HashMap<i64, i64> = if my_posts.is_empty() {
                HashMap::new()
            } else {
                let post_ids: Vec<i64> = my_posts.iter().map(|p| p.0).collect();
                sqlx::query_as::<_, (i64, i64)>("SELECT gathering_post_id, count(*) FROM gathering_photos WHERE gathering_post_id = ANY($1) GROUP BY gathering_post_id")
                    .bind(&post_ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?
                    .into_iter()
                    .collect()
            };
            let mut photos_by_gathering: HashMap<i64, i64> = HashMap::new();
            for (post_id, gid) in &my_posts {
                *photos_by_gathering.entry(*gid).or_default() += photo_counts.get(post_id).copied().unwrap_or(0);
            }
            // 출사 지도 — 해마다 함께 간 사람(나 제외, 같은 사람은 한 번). 키는 연도 글자, JS 객체처럼 정수 키 오름차순
            let year_of: HashMap<i64, i32> = gs.iter().map(|g| (g.id, g.start_date_time.year())).collect();
            let mut companions: BTreeMap<i32, HashSet<i64>> = BTreeMap::new();
            for (gid, member) in &together {
                if *member == user.id {
                    continue;
                }
                if let Some(y) = year_of.get(gid) {
                    companions.entry(*y).or_default().insert(*member);
                }
            }
            let mut by_year = Map::new();
            for (y, s) in &companions {
                by_year.insert(y.to_string(), Value::from(s.len()));
            }
            let items: Vec<Value> = gs
                .iter()
                .map(|g| {
                    let mut o = Map::new();
                    o.insert("id".into(), Value::from(g.id));
                    o.insert("title".into(), Value::from(g.title.clone()));
                    o.insert("location".into(), Value::from(g.location.clone()));
                    o.insert("status".into(), Value::from(g.status.clone()));
                    o.insert("startDateTime".into(), Value::from(local_naive(g.start_date_time)));
                    o.insert("thumbnailUrl".into(), opt(&g.thumbnail_url));
                    o.insert("myPostCount".into(), Value::from(post_counts.get(&g.id).copied().unwrap_or(0)));
                    o.insert("myPhotoCount".into(), Value::from(photos_by_gathering.get(&g.id).copied().unwrap_or(0)));
                    o.insert("participantCount".into(), Value::from(together.iter().filter(|t| t.0 == g.id).count()));
                    Value::Object(o)
                })
                .collect();
            let mut out = Map::new();
            out.insert("count".into(), Value::from(gs.len()));
            out.insert("storyCount".into(), Value::from(story_count));
            out.insert("companionCountByYear".into(), Value::Object(by_year));
            out.insert("items".into(), Value::Array(items));
            Ok(json_response(200, &Value::Object(out)))
        }
        .await,
    )
}

// ---------- 색 사냥 ----------

/// DB 값(JSON 문자열) → 목록. 깨졌거나 배열이 아니면 빈 목록, hex·name이 글자인 항목만
fn parse_palette(s: Option<&str>) -> Vec<Value> {
    let Some(s) = s.filter(|s| !s.is_empty()) else { return Vec::new() };
    match serde_json::from_str::<Value>(s) {
        Ok(Value::Array(a)) => a
            .iter()
            .filter_map(|c| {
                let o = c.as_object()?;
                let hex = o.get("hex")?.as_str()?;
                let name = o.get("name")?.as_str()?;
                Some(json!({ "hex": hex, "name": name }))
            })
            .collect(),
        _ => Vec::new(),
    }
}

fn hex_ok(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_digit() || (b'A'..=b'F').contains(&b))
}

/// 요청 본문 `{colors:[{hex,name}]}` — [] = 지우기. 형식이 틀리면 400
fn read_palette(body: &Json) -> AppResult<Vec<Value>> {
    let Some(Value::Array(raw)) = body.get("colors") else { return Err(bad("colors 목록이 필요합니다.")) };
    if raw.is_empty() {
        return Ok(Vec::new());
    }
    if raw.len() < MIN_COLORS || raw.len() > MAX_COLORS {
        return Err(bad(&format!("색은 {MIN_COLORS}~{MAX_COLORS}개를 골라 주세요.")));
    }
    let mut seen = HashSet::new();
    let mut out = Vec::with_capacity(raw.len());
    for c in raw {
        // `!c || typeof c !== 'object'` — 배열은 객체로 통과하고 hex가 없어 다음 검사에서 걸린다
        let o = match c {
            Value::Object(o) => Some(o),
            Value::Array(_) => None,
            _ => return Err(bad("색 형식이 올바르지 않습니다.")),
        };
        let field = |k: &str| o.and_then(|o| o.get(k)).and_then(Value::as_str);
        let hex = field("hex").map(|h| js::trim(h).to_uppercase()).unwrap_or_default();
        if !hex_ok(&hex) {
            return Err(bad("색은 #RRGGBB 형식이어야 합니다."));
        }
        if !seen.insert(hex.clone()) {
            return Err(bad("같은 색을 두 번 고를 수 없습니다."));
        }
        let name = field("name").map(strip_tags).unwrap_or_default();
        if name.is_empty() {
            return Err(bad("색마다 이름을 적어 주세요."));
        }
        if name.chars().count() > NAME_MAX {
            return Err(bad(&format!("색 이름은 {NAME_MAX}자까지 적을 수 있습니다.")));
        }
        out.push(json!({ "hex": hex, "name": name }));
    }
    Ok(out)
}

async fn color_get(State(st): State<AppState>, Path(raw_id): Path<String>) -> Response {
    reply(
        async {
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            let colors = parse_palette(g.color_palette.as_deref());
            let mut photos = Vec::new();
            if !colors.is_empty() && (g.status == "ONGOING" || g.status == "ENDED") {
                let posts: Vec<(i64, i64, String)> = sqlx::query_as("SELECT id, member_id, member_name FROM gathering_posts WHERE gathering_id = $1")
                    .bind(g.id)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
                if !posts.is_empty() {
                    let post_ids: Vec<i64> = posts.iter().map(|p| p.0).collect();
                    let by_post: HashMap<i64, &(i64, i64, String)> = posts.iter().map(|p| (p.0, p)).collect();
                    let rows: Vec<(i64, String, i64)> = sqlx::query_as(
                        "SELECT id, image_url, gathering_post_id FROM gathering_photos WHERE gathering_post_id = ANY($1) ORDER BY id DESC LIMIT $2",
                    )
                    .bind(&post_ids)
                    .bind(MAX_PHOTOS)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
                    for (pid, url, post_id) in rows {
                        let Some(p) = by_post.get(&post_id) else { continue };
                        let mut o = Map::new();
                        o.insert("id".into(), Value::from(pid));
                        o.insert("imageUrl".into(), Value::from(url));
                        o.insert("memberId".into(), Value::from(p.1));
                        o.insert("memberName".into(), Value::from(p.2.clone()));
                        photos.push(Value::Object(o));
                    }
                }
            }
            let mut out = Map::new();
            out.insert("colors".into(), Value::Array(colors));
            out.insert("status".into(), Value::from(g.status));
            out.insert("photos".into(), Value::Array(photos));
            Ok(json_response(200, &Value::Object(out)))
        }
        .await,
    )
}

/// 모임을 만든 사람·관리자 — 공연·전시와 끝난 출사는 바꿀 수 없다
async fn color_put(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            if g.created_by != user.id && !user.is_admin() {
                return Err(AppError::status(403, "모임을 만든 사람만 색을 정할 수 있습니다."));
            }
            if g.category.as_deref() == Some("PERFORMANCE") {
                return Err(bad("출사 모임에서만 색 사냥을 할 수 있습니다."));
            }
            if g.status == "ENDED" {
                return Err(bad("끝난 출사의 색은 바꿀 수 없습니다."));
            }
            let colors = read_palette(&p.body)?;
            let saved = (!colors.is_empty()).then(|| java::json_stringify(&Value::Array(colors.clone())));
            let done = sqlx::query("UPDATE gatherings SET color_palette = $2 WHERE id = $1").bind(g.id).bind(&saved).execute(db).await.map_err(sql_err)?;
            if done.rows_affected() == 0 {
                return Err(AppError::internal("Prisma P2025: 수정할 모임이 없습니다"));
            }
            tracing::info!("[GATHERING] 색 사냥 저장: id={}, colors={}, by={}", g.id, colors.len(), user.id);
            Ok(json_response(200, &json!({ "colors": colors })))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn uri(q: &str) -> Uri {
        format!("/x?{q}").parse().unwrap()
    }

    #[test]
    fn query_number_like_express_simple() {
        assert_eq!(query_number(&uri("year=2025"), "year"), Some(2025.0));
        assert_eq!(query_number(&uri("year="), "year"), None);
        assert_eq!(query_number(&uri("year[]=2025"), "year"), None);
        assert!(query_number(&uri("year=2025&year=2024"), "year").unwrap().is_nan());
        assert!(query_number(&uri("year=%3C2025"), "year").unwrap().is_nan());
        assert_eq!(query_number(&uri("year=0x7E9"), "year"), Some(2025.0));
        assert_eq!(query_number(&uri("year=+2025"), "year"), Some(2025.0));
        assert_eq!(query_number(&uri("size=%20"), "size"), Some(0.0));
    }

    #[test]
    fn palette_like_ts() {
        let read = |v: Value| read_palette(v.as_object().unwrap()).map_err(|e| e.message);
        let ok = read(json!({"colors": [{"hex": " #ff0000 ", "name": " <b>빨강</b> "}, {"hex": "#00FF00", "name": "초록"}, {"hex": "#0000ff", "name": "파랑"}]}));
        assert_eq!(ok.unwrap()[0], json!({"hex": "#FF0000", "name": "빨강"}));
        assert_eq!(read(json!({"colors": []})).unwrap(), Vec::<Value>::new());
        assert!(read(json!({"colors": "x"})).is_err());
        assert!(read(json!({})).is_err());
        assert!(read(json!({"colors": [1, 2, 3]})).unwrap_err().contains("형식이 올바르지"));
        assert!(read(json!({"colors": [[], [], []]})).unwrap_err().contains("#RRGGBB"));
        assert!(read(json!({"colors": [{"hex": "#AAAAAA", "name": "a"}, {"hex": "#aaaaaa", "name": "b"}, {"hex": "#BBBBBB", "name": "c"}]}))
            .unwrap_err()
            .contains("두 번"));
        assert!(read(json!({"colors": [{"hex": "#AAAAAA", "name": "<i></i>"}, {"hex": "#BBBBBB", "name": "b"}, {"hex": "#CCCCCC", "name": "c"}]}))
            .unwrap_err()
            .contains("이름을 적어"));
        assert!(read(json!({"colors": [{"hex": "#AAAAAA", "name": "가나다라마바사아자차카타파"}, {"hex": "#BBBBBB", "name": "b"}, {"hex": "#CCCCCC", "name": "c"}]}))
            .unwrap_err()
            .contains("12자"));
        // ﬀ(U+FB00)는 대문자로 FF — JS toUpperCase와 같다
        assert_eq!(
            read(json!({"colors": [{"hex": "#ﬀﬀﬀ", "name": "a"}, {"hex": "#BBBBBB", "name": "b"}, {"hex": "#CCCCCC", "name": "c"}]})).unwrap()[0]["hex"],
            "#FFFFFF"
        );
        assert_eq!(parse_palette(Some(r##"[{"hex":"#AAAAAA","name":"a","x":1},3,{"hex":1,"name":"b"}]"##)), vec![json!({"hex":"#AAAAAA","name":"a"})]);
        assert_eq!(parse_palette(Some("깨짐")), Vec::<Value>::new());
        assert_eq!(parse_palette(Some("{}")), Vec::<Value>::new());
    }
}
