//! 무드보드(R5c) — TS moodboard/ 1:1. 래퍼 없는 JSON, 남의 보드는 404. 공유 보기(`/shared/{token}`)만 공개.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, put};
use chrono::NaiveDateTime;
use serde_json::{Map, Value};
use sqlx::PgPool;

use super::series::strip_tags;
use super::{Path, db, query, reply, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::error::{AppError, AppResult};
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::photo::{self, PhotoRow};
use crate::photo_columns;
use crate::response::json_response;

const MAX_BOARDS: i64 = 30;
const MAX_ITEMS: i64 = 500;
const NAME_MAX: usize = 50;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/moodboards", get(my_boards).post(create))
        .route("/api/moodboards/shared/{token}", get(shared))
        .route("/api/moodboards/{id}", get(detail).put(rename).delete(remove))
        .route("/api/moodboards/{id}/share", put(share))
        .route("/api/moodboards/{id}/photos", axum::routing::post(add_photo))
        .route("/api/moodboards/{id}/photos/{photo_id}", delete(remove_photo))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn raw(status: u16, v: &Value) -> Response {
    json_response(status, v)
}

#[derive(sqlx::FromRow)]
struct Board {
    id: i64,
    member_id: i64,
    name: String,
    share_token: Option<String>,
    updated_at: NaiveDateTime,
}

/// TS cleanName — `String(raw)`에서 태그를 지우고 JS trim, 비면 400, UTF-16 50자 넘으면 400
fn clean_name(raw: Option<&Value>) -> AppResult<String> {
    let name = match raw.filter(|v| !v.is_null()) {
        None => String::new(),
        Some(v) => strip_tags(&js::string_of(v)),
    };
    if name.is_empty() {
        return Err(AppError::status(400, "보드 이름을 입력해 주세요."));
    }
    if name.encode_utf16().count() > NAME_MAX {
        return Err(AppError::status(400, "보드 이름은 50자 이내로 입력해 주세요."));
    }
    Ok(name)
}

async fn my_board(db: &PgPool, id: i64, me: i64) -> AppResult<Board> {
    sqlx::query_as("SELECT id, member_id, name, share_token, updated_at FROM moodboards WHERE id = $1 AND member_id = $2 LIMIT 1")
        .bind(id)
        .bind(me)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?
        .ok_or_else(|| AppError::status(404, "보드를 찾을 수 없습니다."))
}

/// 담긴 사진(최근 담은 순), 지워진 사진은 건너뜀
async fn board_photos(db: &PgPool, board_id: i64) -> AppResult<Vec<Value>> {
    let items: Vec<i64> =
        sqlx::query_scalar("SELECT photo_id FROM moodboard_items WHERE moodboard_id = $1 ORDER BY created_at DESC, id DESC")
            .bind(board_id)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
    let photos: Vec<PhotoRow> = sqlx::query_as(concat!("SELECT ", photo_columns!(), " FROM photos WHERE id = ANY($1)"))
        .bind(&items)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let by_id: std::collections::HashMap<i64, &PhotoRow> = photos.iter().map(|p| (p.id, p)).collect();
    Ok(items.iter().filter_map(|i| by_id.get(i)).map(|p| photo::to_response(p)).collect())
}

async fn my_boards(State(st): State<AppState>, uri: Uri, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let photo_id = query(&uri, "photoId").map(|v| super::long_param(&v)).transpose()?;
        let db = db(&st)?;
        let boards: Vec<Board> = sqlx::query_as(
            "SELECT id, member_id, name, share_token, updated_at FROM moodboards WHERE member_id = $1 ORDER BY updated_at DESC, id DESC",
        )
        .bind(user.id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let board_ids: Vec<i64> = boards.iter().map(|b| b.id).collect();
        let items: Vec<(i64, i64)> = if board_ids.is_empty() {
            vec![]
        } else {
            sqlx::query_as("SELECT moodboard_id, photo_id FROM moodboard_items WHERE moodboard_id = ANY($1) ORDER BY created_at DESC, id DESC")
                .bind(&board_ids)
                .fetch_all(db)
                .await
                .map_err(sql_err)?
        };
        let mut by_board: std::collections::HashMap<i64, Vec<i64>> = std::collections::HashMap::new();
        for (b, p) in &items {
            by_board.entry(*b).or_default().push(*p);
        }
        let preview_ids: Vec<i64> = by_board.values().flat_map(|l| l.iter().take(3).copied()).collect();
        let thumbs: Vec<(i64, Option<String>, String)> = sqlx::query_as("SELECT id, thumbnail_url, image_url FROM photos WHERE id = ANY($1)")
            .bind(&preview_ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
        let thumb: std::collections::HashMap<i64, String> = thumbs.into_iter().map(|(id, t, i)| (id, t.unwrap_or(i))).collect();
        let empty = Vec::new();
        let list: Vec<Value> = boards
            .iter()
            .map(|b| {
                let l = by_board.get(&b.id).unwrap_or(&empty);
                let mut o = Map::new();
                o.insert("id".into(), Value::from(b.id));
                o.insert("name".into(), Value::from(b.name.clone()));
                o.insert("itemCount".into(), Value::from(l.len()));
                o.insert("previewPhotos".into(), Value::Array(l.iter().take(3).filter_map(|p| thumb.get(p)).map(|t| Value::from(t.clone())).collect()));
                if let Some(pid) = photo_id {
                    // Number(photo_id) === photoId (JS 숫자 비교)
                    o.insert("containsPhoto".into(), Value::Bool(l.iter().any(|p| *p as f64 == pid)));
                }
                o.insert("updatedAt".into(), Value::from(local_naive(b.updated_at)));
                Value::Object(o)
            })
            .collect();
        Ok(raw(200, &Value::Array(list)))
    }
    .await)
}

async fn create(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let name = clean_name(p.body.get("name"))?;
        let db = db(&st)?;
        let n: i64 = sqlx::query_scalar("SELECT count(*) FROM moodboards WHERE member_id = $1").bind(user.id).fetch_one(db).await.map_err(sql_err)?;
        if n >= MAX_BOARDS {
            return Err(AppError::status(400, "보드는 최대 30개까지 만들 수 있어요."));
        }
        let t = now_ms();
        let (id, name): (i64, String) =
            sqlx::query_as("INSERT INTO moodboards (member_id, name, created_at, updated_at) VALUES ($1, $2, $3, $3) RETURNING id, name")
                .bind(user.id)
                .bind(&name)
                .bind(t)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
        let mut o = Map::new();
        o.insert("id".into(), Value::from(id));
        o.insert("name".into(), Value::from(name));
        Ok(raw(201, &Value::Object(o)))
    }
    .await)
}

/// 공개 — 토큰이 UTF-16 32자가 아니면 조회하지 않고 404
async fn shared(State(st): State<AppState>, Path(token): Path<String>) -> Response {
    reply(async {
        let db = db(&st)?;
        let b: Option<Board> = if token.encode_utf16().count() != 32 {
            None
        } else {
            sqlx::query_as("SELECT id, member_id, name, share_token, updated_at FROM moodboards WHERE share_token = $1")
                .bind(&token)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?
        };
        let Some(b) = b else { return Err(AppError::status(404, "공유가 끝났거나 없는 보드예요.")) };
        let mut photos = board_photos(db, b.id).await?;
        photo::attach_members(db, &mut photos).await.map_err(sql_err)?;
        let owner: Option<String> =
            sqlx::query_scalar("SELECT name FROM members WHERE id = $1").bind(b.member_id).fetch_optional(db).await.map_err(sql_err)?;
        let mut o = Map::new();
        o.insert("name".into(), Value::from(b.name));
        o.insert("ownerName".into(), owner.map_or(Value::Null, Value::from));
        o.insert("photos".into(), Value::Array(photos));
        Ok(raw(200, &Value::Object(o)))
    }
    .await)
}

async fn detail(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        let b = my_board(db, id, user.id).await?;
        let photos = board_photos(db, b.id).await?;
        let mut o = Map::new();
        o.insert("id".into(), Value::from(b.id));
        o.insert("name".into(), Value::from(b.name));
        o.insert("shareToken".into(), b.share_token.map_or(Value::Null, Value::from));
        o.insert("photos".into(), Value::Array(photos));
        Ok(raw(200, &Value::Object(o)))
    }
    .await)
}

/// {"enabled":true} → 토큰 발급(있으면 유지), 그 밖 → 삭제(이전 링크 즉시 무효)
async fn share(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        let b = my_board(db, id, user.id).await?;
        let enabled = p.body.get("enabled") == Some(&Value::Bool(true));
        let token = match (&b.share_token, enabled) {
            (None, true) => Some(uuid::Uuid::new_v4().simple().to_string()),
            (t, true) => t.clone(),
            (_, false) => None,
        };
        if token != b.share_token {
            sqlx::query("UPDATE moodboards SET share_token = $1, updated_at = $2 WHERE id = $3")
                .bind(&token)
                .bind(now_ms())
                .bind(b.id)
                .execute(db)
                .await
                .map_err(sql_err)?;
        }
        let mut o = Map::new();
        o.insert("id".into(), Value::from(b.id));
        o.insert("shareToken".into(), token.map_or(Value::Null, Value::from));
        Ok(raw(200, &Value::Object(o)))
    }
    .await)
}

async fn rename(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        let b = my_board(db, id, user.id).await?;
        let name = clean_name(p.body.get("name"))?;
        if name != b.name {
            sqlx::query("UPDATE moodboards SET name = $1, updated_at = $2 WHERE id = $3")
                .bind(&name)
                .bind(now_ms())
                .bind(b.id)
                .execute(db)
                .await
                .map_err(sql_err)?;
        }
        let mut o = Map::new();
        o.insert("id".into(), Value::from(b.id));
        o.insert("name".into(), Value::from(name));
        Ok(raw(200, &Value::Object(o)))
    }
    .await)
}

async fn remove(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        let b = my_board(db, id, user.id).await?;
        let mut tx = db.begin().await.map_err(sql_err)?;
        sqlx::query("DELETE FROM moodboard_items WHERE moodboard_id = $1").bind(b.id).execute(&mut *tx).await.map_err(sql_err)?;
        let gone = sqlx::query("DELETE FROM moodboards WHERE id = $1").bind(b.id).execute(&mut *tx).await.map_err(sql_err)?;
        if gone.rows_affected() == 0 {
            // Prisma delete — 그사이 지워졌으면 P2025(500)
            return Err(AppError::internal("삭제할 보드가 없습니다"));
        }
        tx.commit().await.map_err(sql_err)?;
        Ok(StatusCode::NO_CONTENT.into_response())
    }
    .await)
}

/// 멱등 — 이미 담겨 있으면 그대로 성공. 새로 담으면 보드 updated_at 갱신(최근 사용 보드가 위로)
async fn add_photo(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        let b = my_board(db, id, user.id).await?;
        // typeof raw !== 'number' → 400, 값은 Math.trunc
        let Some(Value::Number(n)) = p.body.get("photoId") else {
            return Err(AppError::status(400, "photoId가 필요합니다."));
        };
        let photo_id = n.as_f64().unwrap_or(f64::NAN).trunc();
        // BigInt(photoId)가 64비트를 넘으면 Prisma 검증 오류(500)
        let pid = js::int_to_i64(photo_id).ok_or_else(|| AppError::internal(format!("BigInt 칸에 맞지 않는 값: {photo_id}")))?;
        let exists: bool =
            sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM photos WHERE id = $1)").bind(pid).fetch_one(db).await.map_err(sql_err)?;
        if !exists {
            return Err(AppError::status(404, "사진을 찾을 수 없습니다."));
        }
        let has: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM moodboard_items WHERE moodboard_id = $1 AND photo_id = $2)")
            .bind(b.id)
            .bind(pid)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        if !has {
            let n: i64 =
                sqlx::query_scalar("SELECT count(*) FROM moodboard_items WHERE moodboard_id = $1").bind(b.id).fetch_one(db).await.map_err(sql_err)?;
            if n >= MAX_ITEMS {
                return Err(AppError::status(400, "보드 하나에는 사진을 500장까지 담을 수 있어요."));
            }
            sqlx::query("INSERT INTO moodboard_items (moodboard_id, photo_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
                .bind(b.id)
                .bind(pid)
                .bind(now_ms())
                .execute(db)
                .await
                .map_err(sql_err)?;
            sqlx::query("UPDATE moodboards SET updated_at = $1 WHERE id = $2").bind(now_ms()).bind(b.id).execute(db).await.map_err(sql_err)?;
        }
        let mut o = Map::new();
        o.insert("moodboardId".into(), Value::from(id));
        o.insert("photoId".into(), js::num(photo_id));
        o.insert("contains".into(), Value::Bool(true));
        Ok(raw(200, &Value::Object(o)))
    }
    .await)
}

/// 두 경로 값을 모두 먼저 검사한다(Nest 파이프는 핸들러 전에 전부 돈다)
async fn remove_photo(State(st): State<AppState>, Path((raw_id, raw_photo)): Path<(String, String)>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = parse_id(&raw_id)?;
        let photo_id = parse_id(&raw_photo)?;
        let db = db(&st)?;
        let b = my_board(db, id, user.id).await?;
        sqlx::query("DELETE FROM moodboard_items WHERE moodboard_id = $1 AND photo_id = $2")
            .bind(b.id)
            .bind(photo_id)
            .execute(db)
            .await
            .map_err(sql_err)?;
        let mut o = Map::new();
        o.insert("moodboardId".into(), Value::from(id));
        o.insert("photoId".into(), Value::from(photo_id));
        o.insert("contains".into(), Value::Bool(false));
        Ok(raw(200, &Value::Object(o)))
    }
    .await)
}
