//! 납품(클라이언트 사진 확인, R6a) — TS delivery/delivery.controller.ts 1:1. 응답은 래퍼 없는 JSON.
//! 만들기·목록·고른 사진·삭제는 작가 본인, 토큰 경로는 공개(비밀번호 세트는 본문 password, 토큰당 5회 실패 시 15분 차단 — Redis 공유).

use axum::Router;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::routing::{get, put};
use chrono::NaiveDateTime;
use serde_json::{Map, Value};
use std::collections::HashMap;

use super::{Path, db, empty, reply, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::java;
use crate::js;
use crate::member::{bcrypt_hash, bcrypt_verify, local_naive, now_ms};
use crate::response::{ErrorCode, json_response};

const MAX_FEEDBACK: usize = 2000;
const MAX_ATTEMPTS: i64 = 5;
const BLOCK_MS: i64 = 15 * 60 * 1000;

// matchit은 같은 자리의 이름 다른 경로 변수를 허용하지 않아 토큰·id 모두 {key}
pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/delivery", get(list).post(create))
        .route("/api/delivery/{key}", get(get_public).post(get_with_password).delete(remove))
        .route("/api/delivery/{key}/view", put(view))
        .route("/api/delivery/{key}/approve", put(approve))
        .route("/api/delivery/{key}/reject", put(reject))
        .route("/api/delivery/{key}/selections", get(selections))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn forbidden() -> AppError {
    AppError::status(403, "접근 권한이 없습니다")
}

/// JS 수 → BIGINT (BigInt 범위 밖이면 Prisma가 500)
fn big(n: f64) -> AppResult<i64> {
    js::int_to_i64(n).ok_or_else(|| AppError::internal("Prisma: BigInt 범위 밖"))
}

/// List<Long> 필드 — 배열이 아니면 400, null 원소는 500
fn json_long_list(v: Option<&Value>, name: &str) -> AppResult<Option<Vec<f64>>> {
    match v {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Array(a)) => a
            .iter()
            .map(|x| java::json_long(Some(x))?.ok_or_else(|| AppError::internal(format!("{name} contains null"))))
            .collect::<AppResult<Vec<f64>>>()
            .map(Some),
        Some(_) => Err(AppError::of(crate::response::ErrorCode::INVALID_INPUT)),
    }
}

#[derive(sqlx::FromRow)]
struct SetRow {
    id: i64,
    approved_at: Option<NaiveDateTime>,
    client_name: Option<String>,
    created_at: NaiveDateTime,
    expires_at: NaiveDateTime,
    feedback: Option<String>,
    password_hash: Option<String>,
    status: Option<String>,
    title: String,
    token: String,
    viewed_at: Option<NaiveDateTime>,
}

macro_rules! set_columns {
    () => {
        "id, approved_at, client_name, created_at, expires_at, feedback, password_hash, status, title, token, viewed_at"
    };
}

fn opt_s(v: &Option<String>) -> Value {
    v.clone().map_or(Value::Null, Value::from)
}

fn opt_t(v: Option<NaiveDateTime>) -> Value {
    v.map_or(Value::Null, |d| Value::from(local_naive(d)))
}

fn to_response(s: &SetRow, photo_count: i64, liked_count: i64) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(s.id));
    o.insert("token".into(), Value::from(s.token.clone()));
    o.insert("title".into(), Value::from(s.title.clone()));
    o.insert("clientName".into(), opt_s(&s.client_name));
    o.insert("status".into(), opt_s(&s.status));
    o.insert("expiresAt".into(), Value::from(local_naive(s.expires_at)));
    o.insert("createdAt".into(), Value::from(local_naive(s.created_at)));
    o.insert("photoCount".into(), Value::from(photo_count));
    o.insert("likedCount".into(), Value::from(liked_count));
    o.insert("feedback".into(), opt_s(&s.feedback));
    o.insert("viewedAt".into(), opt_t(s.viewed_at));
    o.insert("approvedAt".into(), opt_t(s.approved_at));
    o.insert("hasPassword".into(), Value::from(s.password_hash.is_some()));
    Value::Object(o)
}

async fn create(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let b = &p.body;
        let title = java::json_string(b.get("title"))?;
        let client_name = java::json_string(b.get("clientName"))?;
        let photo_ids = json_long_list(b.get("photoIds"), "photoIds")?;
        let days = java::json_primitive_int(b.get("expiresInDays"))?.clamp(1.0, 90.0) as i64;
        let password = java::json_string(b.get("password"))?;
        let Some(title) = title else {
            return Err(AppError::internal("not-null property references a null value: title"));
        };
        // Hibernate merge — 같은 사진이 두 번 오면 한 행(처음 위치 순서), sort_order는 마지막 위치
        let mut order: Vec<(f64, i32)> = Vec::new();
        for (i, id) in photo_ids.iter().flatten().enumerate() {
            match order.iter_mut().find(|(k, _)| k == id) {
                Some(e) => e.1 = i as i32,
                None => order.push((*id, i as i32)),
            }
        }
        let ids: Vec<i64> = order.iter().map(|(k, _)| big(*k)).collect::<AppResult<_>>()?;
        let sorts: Vec<i32> = order.iter().map(|(_, i)| *i).collect();
        // 납품에는 내 사진만 — 남의 사진 id를 넣어 공개 납품 링크로 내려받게 할 수 있었다(TS 2026-12-13)
        if !ids.is_empty() {
            let mine: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM photos WHERE id = ANY($1) AND member_id = $2")
                .bind(&ids)
                .bind(user.id)
                .fetch_one(db(&st)?)
                .await
                .map_err(|e| AppError::internal(e))?;
            if mine != ids.len() as i64 {
                return Err(AppError::of_msg(ErrorCode::FORBIDDEN, "내 사진만 납품 세트에 넣을 수 있어요."));
            }
        }
        let hash = match password.filter(|pw| !java::is_blank(pw)) {
            Some(pw) => Some(bcrypt_hash(pw).await?),
            None => None,
        };
        let now = now_ms();
        let mut tx = db(&st)?.begin().await.map_err(sql_err)?;
        let set: SetRow = sqlx::query_as(concat!(
            "INSERT INTO delivery_sets (member_id, token, title, client_name, status, password_hash, expires_at, created_at) \
             VALUES ($1, $2, $3, $4, 'PENDING', $5, $6, $7) RETURNING ",
            set_columns!()
        ))
        .bind(user.id)
        .bind(uuid::Uuid::new_v4().simple().to_string())
        .bind(&title)
        .bind(&client_name)
        .bind(&hash)
        .bind(now + chrono::Duration::days(days))
        .bind(now)
        .fetch_one(&mut *tx)
        .await
        .map_err(sql_err)?;
        if !ids.is_empty() {
            sqlx::query(
                "INSERT INTO delivery_set_photos (delivery_set_id, photo_id, sort_order, liked) \
                 SELECT $1, t.photo_id, t.sort_order, false FROM UNNEST($2::bigint[], $3::int[]) WITH ORDINALITY AS t(photo_id, sort_order, n) ORDER BY t.n",
            )
            .bind(set.id)
            .bind(&ids)
            .bind(&sorts)
            .execute(&mut *tx)
            .await
            .map_err(sql_err)?;
        }
        tx.commit().await.map_err(sql_err)?;
        let count = photo_ids.map_or(0, |v| v.len() as i64);
        Ok(json_response(201, &to_response(&set, count, 0)))
    }
    .await)
}

async fn list(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let db = db(&st)?;
        let sets: Vec<SetRow> =
            sqlx::query_as(concat!("SELECT ", set_columns!(), " FROM delivery_sets WHERE member_id = $1 ORDER BY created_at DESC, id DESC"))
                .bind(user.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        let ids: Vec<i64> = sets.iter().map(|s| s.id).collect();
        let counts: HashMap<i64, (i64, i64)> = if ids.is_empty() {
            HashMap::new()
        } else {
            sqlx::query_as::<_, (i64, i64, i64)>(
                "SELECT delivery_set_id, count(*), count(*) FILTER (WHERE liked) FROM delivery_set_photos WHERE delivery_set_id = ANY($1) GROUP BY delivery_set_id",
            )
            .bind(&ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?
            .into_iter()
            .map(|(id, all, liked)| (id, (all, liked)))
            .collect()
        };
        let list: Vec<Value> = sets
            .iter()
            .map(|s| {
                let (all, liked) = counts.get(&s.id).copied().unwrap_or((0, 0));
                to_response(s, all, liked)
            })
            .collect();
        Ok(json_response(200, &Value::Array(list)))
    }
    .await)
}

async fn by_token(st: &AppState, token: &str) -> AppResult<SetRow> {
    let s: Option<SetRow> = sqlx::query_as(concat!("SELECT ", set_columns!(), " FROM delivery_sets WHERE token = $1"))
        .bind(token)
        .fetch_optional(db(st)?)
        .await
        .map_err(sql_err)?;
    let Some(s) = s else { return Err(AppError::status(404, "배달 세트를 찾을 수 없습니다")) };
    if now_ms() > s.expires_at {
        return Err(AppError::status(410, "링크가 만료되었습니다"));
    }
    Ok(s)
}

async fn verify_password(st: &AppState, s: &SetRow, token: &str, password: Option<String>) -> AppResult<()> {
    let Some(hash) = s.password_hash.clone() else { return Ok(()) };
    let key = format!("delivery:{token}");
    if st.limits.locked_ms(&key).await > 0 {
        return Err(AppError::status(429, "너무 많은 시도로 잠시 차단되었습니다. 15분 후 다시 시도해주세요."));
    }
    let ok = match password {
        Some(pw) => bcrypt_verify(pw, hash).await,
        None => false,
    };
    if !ok {
        st.limits.failure(&key, MAX_ATTEMPTS, BLOCK_MS).await;
        return Err(AppError::status(401, "비밀번호가 올바르지 않습니다"));
    }
    st.limits.clear(&key).await;
    Ok(())
}

#[derive(sqlx::FromRow)]
struct PhotoBrief {
    id: i64,
    image_url: Option<String>,
    thumbnail_url: Option<String>,
    title: Option<String>,
}

async fn photo_map(st: &AppState, ids: &[i64]) -> AppResult<HashMap<i64, PhotoBrief>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    Ok(sqlx::query_as::<_, PhotoBrief>("SELECT id, image_url, thumbnail_url, title FROM photos WHERE id = ANY($1)")
        .bind(ids)
        .fetch_all(db(st)?)
        .await
        .map_err(sql_err)?
        .into_iter()
        .map(|p| (p.id, p))
        .collect())
}

fn photo_field(p: Option<&PhotoBrief>, f: fn(&PhotoBrief) -> &Option<String>) -> Value {
    p.and_then(|p| f(p).clone()).map_or(Value::Null, Value::from)
}

async fn detail(st: &AppState, token: &str, password: Option<String>) -> AppResult<Response> {
    let s = by_token(st, token).await?;
    verify_password(st, &s, token, password).await?;
    let sps: Vec<(i64, bool, i32)> = sqlx::query_as(
        "SELECT photo_id, liked, sort_order FROM delivery_set_photos WHERE delivery_set_id = $1 ORDER BY sort_order ASC, photo_id ASC",
    )
    .bind(s.id)
    .fetch_all(db(st)?)
    .await
    .map_err(sql_err)?;
    let photos = photo_map(st, &sps.iter().map(|p| p.0).collect::<Vec<_>>()).await?;
    let list: Vec<Value> = sps
        .iter()
        .map(|(pid, liked, sort)| {
            let p = photos.get(pid);
            let mut o = Map::new();
            o.insert("id".into(), Value::from(*pid));
            o.insert("imageUrl".into(), photo_field(p, |p| &p.image_url));
            o.insert("thumbnailUrl".into(), photo_field(p, |p| &p.thumbnail_url));
            o.insert("title".into(), photo_field(p, |p| &p.title));
            o.insert("liked".into(), Value::from(*liked));
            o.insert("sortOrder".into(), Value::from(*sort));
            Value::Object(o)
        })
        .collect();
    let mut o = Map::new();
    o.insert("id".into(), Value::from(s.id));
    o.insert("token".into(), Value::from(s.token.clone()));
    o.insert("title".into(), Value::from(s.title.clone()));
    o.insert("clientName".into(), opt_s(&s.client_name));
    o.insert("status".into(), opt_s(&s.status));
    o.insert("feedback".into(), opt_s(&s.feedback));
    o.insert("expiresAt".into(), Value::from(local_naive(s.expires_at)));
    o.insert("photos".into(), Value::Array(list));
    Ok(json_response(200, &Value::Object(o)))
}

async fn get_public(State(st): State<AppState>, Path(token): Path<String>) -> Response {
    reply(detail(&st, &token, None).await)
}

async fn get_with_password(State(st): State<AppState>, Path(token): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let password = java::json_string(p.body.get("password"))?;
        detail(&st, &token, password).await
    }
    .await)
}

async fn view(State(st): State<AppState>, Path(token): Path<String>) -> Response {
    reply(async {
        let db = db(&st)?;
        let s: Option<(i64, Option<NaiveDateTime>)> =
            sqlx::query_as("SELECT id, viewed_at FROM delivery_sets WHERE token = $1").bind(&token).fetch_optional(db).await.map_err(sql_err)?;
        if let Some((id, None)) = s {
            sqlx::query("UPDATE delivery_sets SET viewed_at = $2 WHERE id = $1").bind(id).bind(now_ms()).execute(db).await.map_err(sql_err)?;
        }
        Ok(empty(204))
    }
    .await)
}

struct Action {
    liked_photo_ids: Option<Vec<f64>>,
    feedback: Option<String>,
    password: Option<String>,
}

fn read_action(b: &Json) -> AppResult<Action> {
    Ok(Action {
        liked_photo_ids: json_long_list(b.get("likedPhotoIds"), "likedPhotoIds")?,
        feedback: java::json_string(b.get("feedback"))?,
        password: java::json_string(b.get("password"))?,
    })
}

fn validate_feedback(f: &Option<String>) -> AppResult<()> {
    if f.as_deref().is_some_and(|f| f.encode_utf16().count() > MAX_FEEDBACK) {
        return Err(AppError::status(400, format!("의견은 {MAX_FEEDBACK}자 이하로 적어 주세요")));
    }
    Ok(())
}

async fn approve(State(st): State<AppState>, Path(token): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let a = read_action(&p.body)?;
        let s = by_token(&st, &token).await?;
        verify_password(&st, &s, &token, a.password).await?;
        validate_feedback(&a.feedback)?;
        let mut tx = db(&st)?.begin().await.map_err(sql_err)?;
        if let Some(liked) = a.liked_photo_ids.filter(|l| !l.is_empty()) {
            let ids: Vec<i64> = liked.iter().map(|n| big(*n)).collect::<AppResult<_>>()?;
            sqlx::query("UPDATE delivery_set_photos SET liked = true WHERE delivery_set_id = $1 AND photo_id = ANY($2)")
                .bind(s.id)
                .bind(&ids)
                .execute(&mut *tx)
                .await
                .map_err(sql_err)?;
            sqlx::query("UPDATE delivery_set_photos SET liked = false WHERE delivery_set_id = $1 AND NOT (photo_id = ANY($2))")
                .bind(s.id)
                .bind(&ids)
                .execute(&mut *tx)
                .await
                .map_err(sql_err)?;
        }
        sqlx::query("UPDATE delivery_sets SET status = 'APPROVED', approved_at = $2, feedback = $3 WHERE id = $1")
            .bind(s.id)
            .bind(now_ms())
            .bind(&a.feedback)
            .execute(&mut *tx)
            .await
            .map_err(sql_err)?;
        tx.commit().await.map_err(sql_err)?;
        Ok(empty(204))
    }
    .await)
}

async fn reject(State(st): State<AppState>, Path(token): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let a = read_action(&p.body)?;
        let s = by_token(&st, &token).await?;
        verify_password(&st, &s, &token, a.password).await?;
        validate_feedback(&a.feedback)?;
        if s.status.as_deref() != Some("REJECTED") || s.feedback != a.feedback {
            sqlx::query("UPDATE delivery_sets SET status = 'REJECTED', feedback = $2 WHERE id = $1")
                .bind(s.id)
                .bind(&a.feedback)
                .execute(db(&st)?)
                .await
                .map_err(sql_err)?;
        }
        Ok(empty(204))
    }
    .await)
}

/// 작가 본인 세트인지 — 아니면 403 (TS findFirst id+member_id)
async fn owned(st: &AppState, headers: &HeaderMap, raw_id: &str) -> AppResult<i64> {
    let user = auth::require(st, headers).await?;
    let id = parse_id(raw_id)?;
    let found: Option<i64> = sqlx::query_scalar("SELECT id FROM delivery_sets WHERE id = $1 AND member_id = $2")
        .bind(id)
        .bind(user.id)
        .fetch_optional(db(st)?)
        .await
        .map_err(sql_err)?;
    found.ok_or_else(forbidden)
}

async fn selections(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let id = owned(&st, &headers, &raw_id).await?;
        let liked: Vec<i64> = sqlx::query_scalar(
            "SELECT photo_id FROM delivery_set_photos WHERE delivery_set_id = $1 AND liked = true ORDER BY sort_order ASC, photo_id ASC",
        )
        .bind(id)
        .fetch_all(db(&st)?)
        .await
        .map_err(sql_err)?;
        let photos = photo_map(&st, &liked).await?;
        let list: Vec<Value> = liked
            .iter()
            .map(|pid| {
                let p = photos.get(pid);
                let mut o = Map::new();
                o.insert("id".into(), Value::from(*pid));
                o.insert("thumbnailUrl".into(), photo_field(p, |p| &p.thumbnail_url));
                o.insert("imageUrl".into(), photo_field(p, |p| &p.image_url));
                o.insert("title".into(), photo_field(p, |p| &p.title));
                Value::Object(o)
            })
            .collect();
        Ok(json_response(200, &Value::Array(list)))
    }
    .await)
}

async fn remove(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let id = owned(&st, &headers, &raw_id).await?;
        let mut tx = db(&st)?.begin().await.map_err(sql_err)?;
        sqlx::query("DELETE FROM delivery_set_photos WHERE delivery_set_id = $1").bind(id).execute(&mut *tx).await.map_err(sql_err)?;
        sqlx::query("DELETE FROM delivery_sets WHERE id = $1").bind(id).execute(&mut *tx).await.map_err(sql_err)?;
        tx.commit().await.map_err(sql_err)?;
        Ok(empty(204))
    }
    .await)
}
