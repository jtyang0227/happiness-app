//! 사진 조회 경로(R4a) — TS photo/photo.controller.ts의 GET들 + photo-query.service.ts 1:1.
//! 응답은 `{data, status}` 래퍼(ApiResponse 아님), 오류는 `{message, status:'error'}`.
//! 공개: 목록·제안·단건·비슷한 사진. 로그인: 저장함·장르 통계·태그·좋아요·공유 목록.

use std::collections::{HashMap, HashSet};

use axum::Router;
use axum::extract::State;
use super::Path;
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::get;
use serde_json::{Map, Value, json};
use sqlx::{PgPool, Postgres, QueryBuilder};

use super::{db, long_param, prisma_skip, query, reply};
use crate::AppState;
use crate::auth;
use crate::error::{AppError, AppResult};
use crate::js;
use crate::member::local_naive;
use crate::photo::{self, PhotoRow, photo_error};
use crate::photo_columns;
use crate::response::json_response;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/photos", get(list))
        .route("/api/photos/suggestions", get(suggestions))
        .route("/api/photos/saves/{member_id}", get(saved))
        .route("/api/photos/genres/stats", get(genre_stats))
        .route("/api/photos/{id}", get(one))
        .route("/api/photos/{id}/similar", get(similar))
        .route("/api/photos/{id}/tags", get(tags))
        .route("/api/photos/{id}/likes", get(likes))
        .route("/api/photos/{id}/shares", get(shares))
}

fn ok(data: Value) -> Response {
    json_response(200, &json!({ "data": data, "status": "success" }))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// JS Number(정수) → BigInt 컬럼 값 — 범위를 벗어나면 Prisma 오류처럼 500
fn to_i64(n: f64) -> AppResult<i64> {
    if (-9_223_372_036_854_775_808.0..9_223_372_036_854_775_808.0).contains(&n) {
        Ok(n as i64)
    } else {
        Err(AppError::internal(format!("값이 범위를 벗어났습니다: {}", js::number_to_string(n))))
    }
}

fn blank(s: &Option<String>) -> bool {
    s.as_deref().is_none_or(str::is_empty)
}

fn rows_to_values(rows: &[PhotoRow]) -> Vec<Value> {
    rows.iter().map(photo::to_response).collect()
}

// ---------- GET /api/photos ----------

struct ListQuery {
    keyword: Option<String>,
    color_mood: Option<String>,
    member_id: Option<i64>,
    image_ratio: Option<String>,
    genre: Option<String>,
    sort_by: String,
    order: String,
    tags: Option<String>,
    page: Option<f64>,
    size: f64,
}

impl ListQuery {
    fn parse(uri: &Uri) -> AppResult<Self> {
        let member_id = query(uri, "memberId").map(|v| long_param(&v)).transpose()?;
        let page = query(uri, "page").map(|v| long_param(&v)).transpose()?;
        let size = query(uri, "size").map(|v| long_param(&v)).transpose()?.unwrap_or(30.0);
        Ok(Self {
            keyword: query(uri, "keyword"),
            color_mood: query(uri, "colorMood"),
            member_id: member_id.map(to_i64).transpose()?,
            image_ratio: query(uri, "imageRatio"),
            genre: query(uri, "genre"),
            sort_by: query(uri, "sortBy").unwrap_or_else(|| "createdAt".into()),
            order: query(uri, "order").unwrap_or_else(|| "desc".into()),
            tags: query(uri, "tags"),
            page,
            size,
        })
    }

    /// 정렬 화이트리스트(SORT_FIELDS) — 모르는 값은 created_at
    fn sort_column(&self) -> &'static str {
        match self.sort_by.as_str() {
            "likesCount" => "likes_count",
            "savesCount" => "saves_count",
            "sharesCount" => "shares_count",
            "displayOrder" => "display_order",
            "title" => "title",
            _ => "created_at",
        }
    }

    fn dir(&self) -> &'static str {
        if self.order.to_lowercase() == "asc" { "ASC" } else { "DESC" }
    }

    /// Spring Sort.nullsLast() — NULL 가능한 정렬 칸은 display_order뿐, 동점은 id로 고정
    fn order_by(&self) -> String {
        let (col, dir) = (self.sort_column(), self.dir());
        let nulls = if col == "display_order" { " NULLS LAST" } else { "" };
        format!(" ORDER BY {col} {dir}{nulls}, id {dir}")
    }

    /// JPQL search() 조건 — 빈 문자열은 조건 없음, keyword는 제목·설명 부분 일치(대소문자 무시, Prisma contains처럼 %·_를 이스케이프하지 않음)
    fn push_filters(&self, qb: &mut QueryBuilder<Postgres>, keyword: Option<&str>) {
        qb.push(" WHERE TRUE");
        if let Some(k) = keyword.filter(|k| !k.is_empty()) {
            let pat = format!("%{k}%");
            qb.push(" AND (title ILIKE ").push_bind(pat.clone()).push(" OR description ILIKE ").push_bind(pat).push(")");
        }
        if !blank(&self.color_mood) {
            qb.push(" AND color_mood = ").push_bind(self.color_mood.clone());
        }
        if let Some(m) = self.member_id {
            qb.push(" AND member_id = ").push_bind(m);
        }
        if !blank(&self.image_ratio) {
            qb.push(" AND image_ratio = ").push_bind(self.image_ratio.clone());
        }
        if !blank(&self.genre) {
            qb.push(" AND genre = ").push_bind(self.genre.clone());
        }
    }
}

async fn find(db: &PgPool, q: &ListQuery, keyword: Option<&str>, page: Option<(i64, i64)>) -> Result<Vec<PhotoRow>, sqlx::Error> {
    let mut qb = QueryBuilder::<Postgres>::new(concat!("SELECT ", photo_columns!(), " FROM photos"));
    q.push_filters(&mut qb, keyword);
    qb.push(q.order_by());
    if let Some((skip, take)) = page {
        qb.push(" OFFSET ").push_bind(skip).push(" LIMIT ").push_bind(take);
    }
    qb.build_query_as::<PhotoRow>().fetch_all(db).await
}

/// pg_trgm 유사도 검색 — 확장이 없으면 오류 → 호출 측이 LIKE로 대신한다(TS·Spring과 같음)
async fn fuzzy(db: &PgPool, q: &ListQuery, kw: &str) -> Result<Vec<PhotoRow>, sqlx::Error> {
    sqlx::query_as::<_, PhotoRow>(concat!(
        "SELECT ",
        photo_columns!(),
        " FROM photos WHERE (\
           title ILIKE CONCAT('%', $1::text, '%') OR COALESCE(description, '') ILIKE CONCAT('%', $1::text, '%') OR \
           (CHAR_LENGTH($1::text) >= 2 AND ( \
             LOWER(title) % LOWER($1::text) OR LOWER(COALESCE(description, '')) % LOWER($1::text) OR \
             LOWER($1::text) <% LOWER(title) OR LOWER($1::text) <% LOWER(COALESCE(description, ''))))) \
         AND ($2::text = '' OR color_mood = $2::text) \
         AND ($3::bigint IS NULL OR member_id = $3::bigint) \
         AND ($4::text = '' OR image_ratio = $4::text) \
         AND ($5::text = '' OR genre = $5::text) \
         ORDER BY GREATEST( \
           similarity(LOWER(title), LOWER($1::text)), similarity(LOWER(COALESCE(description, '')), LOWER($1::text)), \
           word_similarity(LOWER($1::text), LOWER(title)), word_similarity(LOWER($1::text), LOWER(COALESCE(description, ''))) \
         ) DESC, created_at DESC"
    ))
    .bind(kw)
    .bind(q.color_mood.clone().unwrap_or_default())
    .bind(q.member_id)
    .bind(q.image_ratio.clone().unwrap_or_default())
    .bind(q.genre.clone().unwrap_or_default())
    .fetch_all(db)
    .await
}

/// 조회 수 순 페이지 — PHOTO_VIEW 이벤트 수로 DB에서 정렬
async fn by_views_page(db: &PgPool, q: &ListQuery, skip: i64, take: i64) -> Result<Vec<PhotoRow>, sqlx::Error> {
    sqlx::query_as::<_, PhotoRow>(
        "SELECT p.id, p.member_id, p.title, p.image_url, p.thumbnail_url, p.description, p.image_ratio, p.likes_count, p.saves_count, \
         p.shares_count, p.grid_col_span, p.dominant_color, p.color_mood, p.color_palette, p.display_order, p.camera_model, p.lens_model, \
         p.aperture, p.shutter_speed, p.iso, p.focal_length, p.genre, p.sub_genres, p.pan_type, p.magazine_caption, p.image_right, \
         p.created_at, p.updated_at FROM photos p \
         WHERE ($1::text = '' OR p.color_mood = $1::text) \
           AND ($2::bigint IS NULL OR p.member_id = $2::bigint) \
           AND ($3::text = '' OR p.image_ratio = $3::text) \
           AND ($4::text = '' OR p.genre = $4::text) \
         ORDER BY (SELECT COUNT(*) FROM analytics_events e WHERE e.event_type = 'PHOTO_VIEW' AND e.target_type = 'PHOTO' AND e.target_id = p.id) DESC, \
                  p.created_at DESC, p.id DESC \
         OFFSET $5 LIMIT $6",
    )
    .bind(q.color_mood.clone().unwrap_or_default())
    .bind(q.member_id)
    .bind(q.image_ratio.clone().unwrap_or_default())
    .bind(q.genre.clone().unwrap_or_default())
    .bind(skip)
    .bind(take)
    .fetch_all(db)
    .await
}

async fn photo_views(db: &PgPool, ids: &[i64]) -> Result<HashMap<i64, i64>, sqlx::Error> {
    let rows: Vec<(Option<i64>, i64)> = sqlx::query_as(
        "SELECT target_id, COUNT(*) FROM analytics_events \
         WHERE event_type = 'PHOTO_VIEW' AND target_type = 'PHOTO' AND target_id = ANY($1) GROUP BY target_id",
    )
    .bind(ids)
    .fetch_all(db)
    .await?;
    Ok(rows.into_iter().filter_map(|(id, n)| id.map(|id| (id, n))).collect())
}

async fn tagged_photo_ids(db: &PgPool, tags: Option<&str>) -> Result<Option<HashSet<i64>>, sqlx::Error> {
    let Some(tags) = tags.filter(|t| !js::trim(t).is_empty()) else { return Ok(None) };
    let names: Vec<String> = tags.split(',').map(|s| js::trim(s).to_lowercase()).filter(|s| !s.is_empty()).collect();
    if names.is_empty() {
        return Ok(None);
    }
    let rows: Vec<(i64,)> = sqlx::query_as("SELECT DISTINCT photo_id FROM photo_tags WHERE LOWER(member_name) = ANY($1)").bind(&names).fetch_all(db).await?;
    Ok(Some(rows.into_iter().map(|r| r.0).collect()))
}

async fn list(State(st): State<AppState>, uri: Uri) -> Response {
    reply(async {
        let db = db(&st)?;
        let q = ListQuery::parse(&uri)?;
        let by_views = q.sort_by == "views";
        let tagged = tagged_photo_ids(db, q.tags.as_deref()).await.map_err(sql_err)?;
        let has_keyword = q.keyword.as_deref().is_some_and(|k| !js::trim(k).is_empty());
        let paged = q.page.is_some();
        let page_no = q.page.map(|p| p.max(0.0)).unwrap_or(0.0);
        let page_size = q.size.clamp(1.0, 100.0);
        let page_size_i = page_size as i64;
        let mut has_next = false;
        let rows: Vec<PhotoRow> = if paged && !has_keyword && tagged.is_none() {
            // 조회순은 원시 SQL(OFFSET 그대로), 나머지는 Prisma findMany(skip 아래 32비트) — 둘 다 i64를 넘으면 500
            let rows = if by_views {
                by_views_page(db, &q, to_i64(page_no * page_size)?, page_size_i + 1).await
            } else {
                find(db, &q, None, Some((prisma_skip(page_no * page_size)?, page_size_i + 1))).await
            }
            .map_err(sql_err)?;
            has_next = rows.len() as i64 > page_size_i;
            rows.into_iter().take(page_size_i as usize).collect()
        } else {
            let mut rows = if has_keyword {
                let kw = q.keyword.as_deref().unwrap_or_default();
                match fuzzy(db, &q, kw).await {
                    Ok(r) => r,
                    Err(_) => find(db, &q, Some(kw), None).await.map_err(sql_err)?,
                }
            } else {
                find(db, &q, None, None).await.map_err(sql_err)?
            };
            if let Some(t) = &tagged {
                rows.retain(|p| t.contains(&p.id));
            }
            if by_views && !rows.is_empty() {
                let ids: Vec<i64> = rows.iter().map(|p| p.id).collect();
                let views = photo_views(db, &ids).await.map_err(sql_err)?;
                // 안정 정렬 — 조회 수가 같으면 원래 순서
                rows.sort_by_key(|p| std::cmp::Reverse(views.get(&p.id).copied().unwrap_or(0)));
            }
            if paged {
                let len = rows.len() as i64;
                let from = (page_no * page_size).min(len as f64) as i64;
                let to = from.saturating_add(page_size_i).min(len);
                has_next = to < len;
                rows.into_iter().skip(from as usize).take((to - from) as usize).collect()
            } else {
                rows
            }
        };
        let mut list = rows_to_values(&rows);
        photo::attach_members(db, &mut list).await.map_err(sql_err)?;
        let mut o = Map::new();
        o.insert("data".into(), Value::Array(list));
        if paged {
            o.insert("size".into(), js::num(page_size));
            o.insert("hasNext".into(), Value::Bool(has_next));
            o.insert("page".into(), js::num(page_no));
        }
        o.insert("status".into(), Value::from("success"));
        Ok(json_response(200, &Value::Object(o)))
    }
    .await)
}

// ---------- GET /api/photos/suggestions ----------

async fn suggestions(State(st): State<AppState>, uri: Uri) -> Response {
    reply(async {
        let db = db(&st)?;
        let q = query(&uri, "q").unwrap_or_default();
        if js::trim(&q).is_empty() {
            return Ok(ok(json!([])));
        }
        let rows: Vec<(String,)> = sqlx::query_as("SELECT title FROM photos WHERE title ILIKE $1 ORDER BY title ASC LIMIT 5")
            .bind(format!("%{q}%"))
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
        Ok(ok(Value::from(rows.into_iter().map(|r| r.0).collect::<Vec<_>>())))
    }
    .await)
}

// ---------- GET /api/photos/saves/{memberId} ----------

/// 저장 기록 순서대로, 지워진 사진은 빠짐. 작성자 정보는 Spring처럼 채우지 않는다. 본인(또는 관리자)만
async fn saved(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let member_id = auth::parse_id(&raw)?;
        if member_id != user.id && !user.is_admin() {
            return Ok(photo_error(403, "본인 저장함만 볼 수 있습니다."));
        }
        let db = db(&st)?;
        let saves: Vec<(i64,)> =
            sqlx::query_as("SELECT photo_id FROM photo_saves WHERE member_id = $1 ORDER BY id ASC").bind(member_id).fetch_all(db).await.map_err(sql_err)?;
        let ids: Vec<i64> = saves.iter().map(|s| s.0).collect();
        let rows = sqlx::query_as::<_, PhotoRow>(concat!("SELECT ", photo_columns!(), " FROM photos WHERE id = ANY($1)"))
            .bind(&ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
        let by_id: HashMap<i64, &PhotoRow> = rows.iter().map(|p| (p.id, p)).collect();
        Ok(ok(Value::from(ids.iter().filter_map(|id| by_id.get(id).map(|p| photo::to_response(p))).collect::<Vec<_>>())))
    }
    .await)
}

// ---------- GET /api/photos/genres/stats ----------

async fn genre_stats(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        auth::require(&st, &headers).await?;
        let member_id = query(&uri, "memberId").map(|v| long_param(&v)).transpose()?.map(to_i64).transpose()?;
        let db = db(&st)?;
        let rows: Vec<(Option<String>, i64)> = sqlx::query_as(
            "SELECT genre, COUNT(*) FROM photos WHERE genre IS NOT NULL AND ($1::bigint IS NULL OR member_id = $1::bigint) \
             GROUP BY genre ORDER BY COUNT(genre) DESC",
        )
        .bind(member_id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        Ok(ok(Value::from(rows.into_iter().map(|(g, n)| json!({ "count": n, "genre": g })).collect::<Vec<_>>())))
    }
    .await)
}

// ---------- GET /api/photos/{id} ----------

async fn one(State(st): State<AppState>, Path(raw): Path<String>) -> Response {
    reply(async {
        let id = auth::parse_id(&raw)?;
        let db = db(&st)?;
        let Some(p) = photo::by_id(db, id).await.map_err(sql_err)? else {
            return Ok(photo_error(404, "사진을 찾을 수 없습니다."));
        };
        let mut list = vec![photo::to_response(&p)];
        photo::attach_members(db, &mut list).await.map_err(sql_err)?;
        Ok(ok(list.pop().unwrap_or(Value::Null)))
    }
    .await)
}

// ---------- GET /api/photos/{id}/similar ----------

/// TS splitGenres — 괄호·따옴표·공백을 걷어내고 쉼표로 나눈다(빈 칸은 버림)
fn split_genres(raw: Option<&str>) -> Vec<String> {
    let Some(raw) = raw.filter(|r| !js::trim(r).is_empty()) else { return Vec::new() };
    let cleaned: String = raw.chars().filter(|&c| c != '[' && c != ']' && c != '"' && !js::is_space(c)).collect();
    cleaned.split(',').filter(|s| !s.is_empty()).map(str::to_string).collect()
}

/// `#RRGGBB`(또는 `#` 없이) → RGB
fn parse_hex(hex: Option<&str>) -> Option<[f64; 3]> {
    let hex = hex?;
    let h = hex.strip_prefix('#').unwrap_or(hex);
    if h.len() != 6 || !h.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let c = |i: usize| u8::from_str_radix(&h[i..i + 2], 16).map(f64::from).ok();
    Some([c(0)?, c(2)?, c(4)?])
}

/// 비슷한 사진 점수 — 장르 3 + 분위기 2 + 서브장르 겹침 1씩 + 대표색 거리(최대 2) + (점수가 있으면) 같은 비율 0.5
fn similarity_score(base: &PhotoRow, base_subs: &HashSet<String>, base_rgb: Option<[f64; 3]>, p: &PhotoRow) -> f64 {
    let mut s = 0.0;
    if base.genre.is_some() && base.genre == p.genre {
        s += 3.0;
    }
    if base.color_mood.is_some() && base.color_mood == p.color_mood {
        s += 2.0;
    }
    for sub in split_genres(p.sub_genres.as_deref()) {
        if base_subs.contains(&sub) {
            s += 1.0;
        }
    }
    if let (Some(a), Some(b)) = (base_rgb, parse_hex(p.dominant_color.as_deref())) {
        let dist = ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt();
        s += 2.0 * (1.0 - dist / 220.0).max(0.0);
    }
    if s > 0.0 && base.image_ratio == p.image_ratio {
        s += 0.5;
    }
    s
}

async fn similar(State(st): State<AppState>, Path(raw): Path<String>, uri: Uri) -> Response {
    reply(async {
        let id = auth::parse_id(&raw)?;
        let size = query(&uri, "size").map(|v| long_param(&v)).transpose()?.unwrap_or(12.0);
        let db = db(&st)?;
        let Some(base) = photo::by_id(db, id).await.map_err(sql_err)? else {
            return Ok(photo_error(404, "사진을 찾을 수 없습니다."));
        };
        let limit = size.clamp(1.0, 24.0) as usize;
        let mut qb = QueryBuilder::<Postgres>::new(concat!("SELECT ", photo_columns!(), " FROM photos WHERE id <> "));
        qb.push_bind(base.id);
        if base.genre.is_some() || base.color_mood.is_some() {
            qb.push(" AND (");
            let mut or = qb.separated(" OR ");
            if let Some(g) = &base.genre {
                or.push("genre = ").push_bind_unseparated(g.clone());
            }
            if let Some(m) = &base.color_mood {
                or.push("color_mood = ").push_bind_unseparated(m.clone());
            }
            qb.push(")");
        }
        qb.push(" ORDER BY created_at DESC, id DESC LIMIT 300");
        let candidates = qb.build_query_as::<PhotoRow>().fetch_all(db).await.map_err(sql_err)?;
        let base_subs: HashSet<String> = split_genres(base.sub_genres.as_deref()).into_iter().collect();
        let base_rgb = parse_hex(base.dominant_color.as_deref());
        let mut ranked: Vec<(f64, &PhotoRow)> =
            candidates.iter().map(|p| (similarity_score(&base, &base_subs, base_rgb, p), p)).filter(|(s, _)| *s > 0.0).collect();
        // 안정 정렬 — 점수가 같으면 최신순 그대로
        ranked.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        let mut per_author: HashMap<i64, usize> = HashMap::new();
        let mut result = Vec::new();
        for (_, p) in ranked {
            if result.len() >= limit {
                break;
            }
            let n = per_author.entry(p.member_id).or_insert(0);
            *n += 1;
            if *n > 4 {
                continue;
            }
            result.push(photo::to_response(p));
        }
        photo::attach_members(db, &mut result).await.map_err(sql_err)?;
        Ok(ok(Value::Array(result)))
    }
    .await)
}

// ---------- GET /api/photos/{id}/tags·likes·shares (로그인) ----------

type TagRow = (i64, i64, String, Option<f64>, Option<f64>, chrono::NaiveDateTime);

async fn tags(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(async {
        auth::require(&st, &headers).await?;
        let photo_id = auth::parse_id(&raw)?;
        let rows: Vec<TagRow> = sqlx::query_as(
            "SELECT id, member_id, member_name, positionx, positiony, created_at FROM photo_tags WHERE photo_id = $1 ORDER BY id ASC",
        )
        .bind(photo_id)
        .fetch_all(db(&st)?)
        .await
        .map_err(sql_err)?;
        let data: Vec<Value> = rows
            .into_iter()
            .map(|(id, m, name, x, y, at)| {
                json!({ "id": id, "memberId": m, "memberName": name, "positionX": x.map(js::num), "positionY": y.map(js::num), "createdAt": local_naive(at) })
            })
            .collect();
        Ok(ok(Value::from(data)))
    }
    .await)
}

fn counted(data: Vec<Value>) -> Response {
    let count = data.len();
    json_response(200, &json!({ "data": data, "count": count, "status": "success" }))
}

/// 엔티티를 그대로 직렬화하던 응답 — {id, photoId, memberId, createdAt}
async fn likes(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(async {
        auth::require(&st, &headers).await?;
        let photo_id = auth::parse_id(&raw)?;
        let rows: Vec<(i64, i64, i64, chrono::NaiveDateTime)> =
            sqlx::query_as("SELECT id, photo_id, member_id, created_at FROM photo_likes WHERE photo_id = $1 ORDER BY id ASC")
                .bind(photo_id)
                .fetch_all(db(&st)?)
                .await
                .map_err(sql_err)?;
        Ok(counted(
            rows.into_iter().map(|(id, p, m, at)| json!({ "id": id, "photoId": p, "memberId": m, "createdAt": local_naive(at) })).collect(),
        ))
    }
    .await)
}

async fn shares(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(async {
        auth::require(&st, &headers).await?;
        let photo_id = auth::parse_id(&raw)?;
        let rows: Vec<(i64, i64, i64, String, chrono::NaiveDateTime)> =
            sqlx::query_as("SELECT id, photo_id, member_id, platform, created_at FROM photo_shares WHERE photo_id = $1 ORDER BY id ASC")
                .bind(photo_id)
                .fetch_all(db(&st)?)
                .await
                .map_err(sql_err)?;
        Ok(counted(
            rows.into_iter()
                .map(|(id, p, m, pf, at)| json!({ "id": id, "photoId": p, "memberId": m, "platform": pf, "createdAt": local_naive(at) }))
                .collect(),
        ))
    }
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn genres_and_hex_like_ts() {
        assert_eq!(split_genres(Some(r#"["FASHION", "LIFESTYLE"]"#)), vec!["FASHION", "LIFESTYLE"]);
        assert_eq!(split_genres(Some(" , ,A")), vec!["A"]);
        assert!(split_genres(Some("  ")).is_empty());
        assert_eq!(parse_hex(Some("#FF8000")), Some([255.0, 128.0, 0.0]));
        assert_eq!(parse_hex(Some("ff8000")), Some([255.0, 128.0, 0.0]));
        assert_eq!(parse_hex(Some("#FF800")), None);
        assert_eq!(parse_hex(Some("#GG8000")), None);
    }
}
