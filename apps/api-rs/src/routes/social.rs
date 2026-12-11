//! 팔로우·피드·댓글·차단(R5b) — TS follow/·feed/·comment/·block/ 1:1. 전부 ApiResponse 래퍼, 댓글 읽기만 공개.
//! 쿼리 숫자는 TS requiredLong(JS 숫자 — 큰 값은 정밀도를 잃고, BigInt 칸에 안 맞으면 500).

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{delete, get, post};
use chrono::NaiveDateTime;
use serde_json::{Map, Value};
use sqlx::PgPool;

use super::{Path, db, ok_json, optional_long, prisma_skip, reply, required_long};
use crate::AppState;
use crate::auth::{self, AuthUser, parse_id};
use crate::body;
use crate::error::{AppError, AppResult};
use crate::js;
use crate::member::{self, MemberRow, local_naive, now_ms};
use crate::photo::{self, PhotoRow};
use crate::{member_columns, photo_columns};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/follows", post(follow).delete(unfollow))
        .route("/api/follows/check", get(check))
        .route("/api/follows/count", get(count))
        .route("/api/follows/followers", get(followers))
        .route("/api/follows/following", get(following))
        .route("/api/feed", get(feed))
        .route("/api/photos/{id}/comments", get(comment_list).post(comment_add))
        .route("/api/comments/{id}", delete(comment_remove))
        .route("/api/blocks", get(my_blocks))
        .route("/api/blocks/{id}", post(block).delete(unblock))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// JS 숫자 → BigInt 칸 — 64비트에 안 맞으면 Prisma처럼 500
fn big(n: f64) -> AppResult<i64> {
    js::int_to_i64(n).ok_or_else(|| AppError::internal(format!("BigInt 칸에 맞지 않는 값: {n}")))
}

fn ok_empty() -> Response {
    ok_json(200, None)
}

// ---------- 팔로우 ----------

fn require_self(user: &AuthUser, follower: f64) -> AppResult<()> {
    if user.id as f64 != follower && !user.is_admin() {
        return Err(AppError::status(403, "본인 계정으로만 할 수 있습니다."));
    }
    Ok(())
}

async fn is_following(db: &PgPool, f: f64, t: f64) -> AppResult<bool> {
    let (f, t) = (big(f)?, big(t)?);
    sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = $2)")
        .bind(f)
        .bind(t)
        .fetch_one(db)
        .await
        .map_err(sql_err)
}

async fn follow(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let f = required_long(&uri, "followerId")?;
        let t = required_long(&uri, "followingId")?;
        require_self(&user, f)?;
        if f == t {
            return Err(AppError::bad_input("자기 자신을 팔로우할 수 없습니다."));
        }
        let db = db(&st)?;
        if is_following(db, f, t).await? {
            return Err(AppError::bad_input("이미 팔로우 중입니다."));
        }
        sqlx::query("INSERT INTO follows (follower_id, following_id, created_at) VALUES ($1, $2, $3)")
            .bind(big(f)?)
            .bind(big(t)?)
            .bind(now_ms())
            .execute(db)
            .await
            .map_err(sql_err)?;
        Ok(ok_empty())
    }
    .await)
}

async fn unfollow(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let f = required_long(&uri, "followerId")?;
        let t = required_long(&uri, "followingId")?;
        require_self(&user, f)?;
        let (f, t) = (big(f)?, big(t)?);
        sqlx::query("DELETE FROM follows WHERE follower_id = $1 AND following_id = $2")
            .bind(f)
            .bind(t)
            .execute(db(&st)?)
            .await
            .map_err(sql_err)?;
        Ok(ok_empty())
    }
    .await)
}

async fn check(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        auth::require(&st, &headers).await?;
        let f = required_long(&uri, "followerId")?;
        let t = required_long(&uri, "followingId")?;
        let following = is_following(db(&st)?, f, t).await?;
        let mut o = Map::new();
        o.insert("following".into(), Value::from(following));
        Ok(ok_json(200, Some(Value::Object(o))))
    }
    .await)
}

async fn count(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        auth::require(&st, &headers).await?;
        let id = big(required_long(&uri, "memberId")?)?;
        let db = db(&st)?;
        let followers: i64 =
            sqlx::query_scalar("SELECT count(*) FROM follows WHERE following_id = $1").bind(id).fetch_one(db).await.map_err(sql_err)?;
        let followings: i64 =
            sqlx::query_scalar("SELECT count(*) FROM follows WHERE follower_id = $1").bind(id).fetch_one(db).await.map_err(sql_err)?;
        let mut o = Map::new();
        o.insert("followerCount".into(), Value::from(followers));
        o.insert("followingCount".into(), Value::from(followings));
        Ok(ok_json(200, Some(Value::Object(o))))
    }
    .await)
}

async fn followers(st: State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    member_list(st, headers, uri, "SELECT follower_id FROM follows WHERE following_id = $1 ORDER BY id").await
}

async fn following(st: State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    member_list(st, headers, uri, "SELECT following_id FROM follows WHERE follower_id = $1 ORDER BY id").await
}

/// 팔로우 기록 순서 그대로, 탈퇴한 회원은 빠진다. 연락처는 지운다(withoutContact)
async fn member_list(State(st): State<AppState>, headers: HeaderMap, uri: Uri, sql: &'static str) -> Response {
    reply(async {
        auth::require(&st, &headers).await?;
        let id = big(required_long(&uri, "memberId")?)?;
        let db = db(&st)?;
        let ids: Vec<i64> = sqlx::query_scalar(sql).bind(id).fetch_all(db).await.map_err(sql_err)?;
        let members: Vec<MemberRow> = sqlx::query_as(concat!("SELECT ", member_columns!(), " FROM members WHERE id = ANY($1)"))
            .bind(&ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
        let by_id: std::collections::HashMap<i64, &MemberRow> = members.iter().map(|m| (m.id, m)).collect();
        let list: Vec<Value> =
            ids.iter().filter_map(|i| by_id.get(i)).map(|m| member::without_contact(member::to_response(m))).collect();
        Ok(ok_json(200, Some(Value::Array(list))))
    }
    .await)
}

// ---------- 피드 ----------

/// 팔로우한 사람들의 사진 최신순 — 본인(관리자) 피드만, size 1~50
async fn feed(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let member_id = required_long(&uri, "memberId")?;
        let page = optional_long(&uri, "page", 0.0)?;
        let size = optional_long(&uri, "size", 20.0)?;
        if user.id as f64 != member_id && !user.is_admin() {
            return Err(AppError::status(403, "본인 피드만 볼 수 있습니다."));
        }
        let page = page.max(0.0);
        let size = size.clamp(1.0, 50.0);
        let db = db(&st)?;
        let ids: Vec<i64> = sqlx::query_scalar("SELECT following_id FROM follows WHERE follower_id = $1 ORDER BY id")
            .bind(big(member_id)?)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
        if ids.is_empty() {
            return Ok(ok_json(200, Some(Value::Array(vec![]))));
        }
        let rows: Vec<PhotoRow> = sqlx::query_as(concat!(
            "SELECT ",
            photo_columns!(),
            " FROM photos WHERE member_id = ANY($1) ORDER BY created_at DESC, id DESC OFFSET $2 LIMIT $3"
        ))
        .bind(&ids)
        .bind(prisma_skip(page * size)?)
        .bind(size as i64)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let mut list: Vec<Value> = rows.iter().map(photo::to_response).collect();
        photo::attach_members(db, &mut list).await.map_err(sql_err)?;
        Ok(ok_json(200, Some(Value::Array(list))))
    }
    .await)
}

// ---------- 댓글 ----------

#[derive(sqlx::FromRow)]
struct CommentRow {
    id: i64,
    photo_id: i64,
    member_id: i64,
    member_name: String,
    member_avatar_url: Option<String>,
    content: String,
    parent_id: Option<i64>,
    created_at: NaiveDateTime,
}

macro_rules! comment_columns {
    () => {
        "id, photo_id, member_id, member_name, member_avatar_url, content, parent_id, created_at"
    };
}

fn comment_response(c: &CommentRow) -> Map<String, Value> {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(c.id));
    o.insert("photoId".into(), Value::from(c.photo_id));
    o.insert("memberId".into(), Value::from(c.member_id));
    o.insert("memberName".into(), Value::from(c.member_name.clone()));
    o.insert("memberAvatarUrl".into(), c.member_avatar_url.clone().map_or(Value::Null, Value::from));
    o.insert("content".into(), Value::from(c.content.clone()));
    o.insert("parentId".into(), c.parent_id.map_or(Value::Null, Value::from));
    o.insert("createdAt".into(), Value::from(local_naive(c.created_at)));
    o.insert("replies".into(), Value::Array(vec![]));
    o
}

/// 최상위 댓글(작성순) + 각자의 답글. 부모가 최상위 댓글이 아닌 답글은 빠진다
async fn comment_list(State(st): State<AppState>, Path(id): Path<String>) -> Response {
    reply(async {
        let photo_id = parse_id(&id)?;
        let all: Vec<CommentRow> = sqlx::query_as(concat!(
            "SELECT ",
            comment_columns!(),
            " FROM comments WHERE photo_id = $1 ORDER BY created_at ASC, id ASC"
        ))
        .bind(photo_id)
        .fetch_all(db(&st)?)
        .await
        .map_err(sql_err)?;
        let mut top: Vec<Map<String, Value>> = Vec::new();
        let mut index = std::collections::HashMap::new();
        for c in all.iter().filter(|c| c.parent_id.is_none()) {
            index.insert(c.id, top.len());
            top.push(comment_response(c));
        }
        for c in all.iter() {
            let Some(i) = c.parent_id.and_then(|p| index.get(&p)) else { continue };
            if let Some(Value::Array(r)) = top[*i].get_mut("replies") {
                r.push(Value::Object(comment_response(c)));
            }
        }
        Ok(ok_json(200, Some(Value::Array(top.into_iter().map(Value::Object).collect()))))
    }
    .await)
}

/// 작성자는 로그인 회원 — 요청의 memberId·memberName은 무시
async fn comment_add(State(st): State<AppState>, Path(id): Path<String>, req: Request) -> Response {
    reply(async {
        let (parts, b) = req.into_parts();
        let user = auth::require(&st, &parts.headers).await?;
        let photo_id = parse_id(&id)?;
        let body = body::read_value(&parts.headers, b).await?.unwrap_or(Value::Object(Map::new()));
        let field = |k: &str| body.as_object().and_then(|o| o.get(k)).filter(|v| !v.is_null());
        let content = match field("content") {
            None => return Err(AppError::bad_input("댓글 내용을 입력해주세요.")),
            Some(Value::String(s)) => s.clone(),
            Some(_) => return Err(AppError::internal("TypeError: req.content.trim is not a function")),
        };
        if js::trim(&content).is_empty() {
            return Err(AppError::bad_input("댓글 내용을 입력해주세요."));
        }
        if content.encode_utf16().count() > 500 {
            return Err(AppError::bad_input("댓글은 500자 이하로 작성해주세요."));
        }
        let db = db(&st)?;
        let parent_id = match field("parentId") {
            None => None,
            Some(v) => {
                let pid = js::big_int(v).ok_or_else(|| AppError::internal("BigInt 변환 실패"))?;
                let parent: Option<i64> =
                    sqlx::query_scalar("SELECT photo_id FROM comments WHERE id = $1").bind(pid).fetch_optional(db).await.map_err(sql_err)?;
                if parent != Some(photo_id) {
                    return Err(AppError::bad_input("답글을 달 댓글을 찾을 수 없습니다."));
                }
                Some(pid)
            }
        };
        let Some(author) = member::by_id(db, user.id).await? else {
            return Err(AppError::bad_input("회원을 찾을 수 없습니다."));
        };
        let c: CommentRow = sqlx::query_as(concat!(
            "INSERT INTO comments (photo_id, member_id, member_name, member_avatar_url, content, parent_id, created_at) \
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ",
            comment_columns!()
        ))
        .bind(photo_id)
        .bind(author.id)
        .bind(&author.name)
        .bind(&author.avatar_url)
        .bind(js::trim(&content))
        .bind(parent_id)
        .bind(now_ms())
        .fetch_one(db)
        .await
        .map_err(sql_err)?;
        Ok(ok_json(200, Some(Value::Object(comment_response(&c)))))
    }
    .await)
}

/// 본인 또는 관리자 — 바로 아래 답글도 함께 지운다. 예전 웹이 보내는 memberId 쿼리는 무시
async fn comment_remove(State(st): State<AppState>, Path(id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = parse_id(&id)?;
        let db = db(&st)?;
        let owner: Option<i64> =
            sqlx::query_scalar("SELECT member_id FROM comments WHERE id = $1").bind(id).fetch_optional(db).await.map_err(sql_err)?;
        let Some(owner) = owner else { return Err(AppError::bad_input("댓글을 찾을 수 없습니다.")) };
        if !user.is_admin() && owner != user.id {
            return Err(AppError::bad_input("본인의 댓글만 삭제할 수 있습니다."));
        }
        let mut tx = db.begin().await.map_err(sql_err)?;
        sqlx::query("DELETE FROM comments WHERE parent_id = $1").bind(id).execute(&mut *tx).await.map_err(sql_err)?;
        let gone = sqlx::query("DELETE FROM comments WHERE id = $1").bind(id).execute(&mut *tx).await.map_err(sql_err)?;
        if gone.rows_affected() == 0 {
            // Prisma delete — 그사이 지워졌으면 P2025(500)
            return Err(AppError::internal("삭제할 댓글이 없습니다"));
        }
        tx.commit().await.map_err(sql_err)?;
        Ok(ok_empty())
    }
    .await)
}

// ---------- 차단 ----------

/// (id, 이름, 프로필명, 아바타)
type BlockedMember = (i64, String, Option<String>, Option<String>);

async fn my_blocks(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let db = db(&st)?;
        let blocks: Vec<(i64, NaiveDateTime)> =
            sqlx::query_as("SELECT blocked_id, created_at FROM member_blocks WHERE blocker_id = $1 ORDER BY created_at DESC, id DESC")
                .bind(user.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        let ids: Vec<i64> = blocks.iter().map(|b| b.0).collect();
        let members: Vec<BlockedMember> =
            sqlx::query_as("SELECT id, name, profile_name, avatar_url FROM members WHERE id = ANY($1)")
                .bind(&ids)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        let by_id: std::collections::HashMap<i64, &BlockedMember> = members.iter().map(|m| (m.0, m)).collect();
        let list: Vec<Value> = blocks
            .iter()
            .map(|(blocked, at)| {
                let m = by_id.get(blocked);
                let mut o = Map::new();
                o.insert("memberId".into(), Value::from(*blocked));
                o.insert("name".into(), Value::from(m.map_or("(탈퇴한 회원)".to_string(), |m| m.1.clone())));
                o.insert("profileName".into(), m.and_then(|m| m.2.clone()).map_or(Value::Null, Value::from));
                o.insert("avatarUrl".into(), m.and_then(|m| m.3.clone()).map_or(Value::Null, Value::from));
                o.insert("blockedAt".into(), Value::from(local_naive(*at)));
                Value::Object(o)
            })
            .collect();
        Ok(ok_json(200, Some(Value::Array(list))))
    }
    .await)
}

async fn block(State(st): State<AppState>, Path(id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let target = parse_id(&id)?;
        if user.id == target {
            return Err(AppError::status(400, "자기 자신은 차단할 수 없습니다."));
        }
        let db = db(&st)?;
        let exists: bool =
            sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM members WHERE id = $1)").bind(target).fetch_one(db).await.map_err(sql_err)?;
        if !exists {
            return Err(AppError::status(404, "회원을 찾을 수 없습니다."));
        }
        let already: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM member_blocks WHERE blocker_id = $1 AND blocked_id = $2)")
            .bind(user.id)
            .bind(target)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        if !already {
            sqlx::query("INSERT INTO member_blocks (blocker_id, blocked_id, created_at) VALUES ($1, $2, $3)")
                .bind(user.id)
                .bind(target)
                .bind(now_ms())
                .execute(db)
                .await
                .map_err(sql_err)?;
            tracing::info!("[ADMIN] 사용자 차단 — blockerId={} blockedId={target}", user.id);
        }
        Ok(ok_empty())
    }
    .await)
}

async fn unblock(State(st): State<AppState>, Path(id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let target = parse_id(&id)?;
        sqlx::query("DELETE FROM member_blocks WHERE blocker_id = $1 AND blocked_id = $2")
            .bind(user.id)
            .bind(target)
            .execute(db(&st)?)
            .await
            .map_err(sql_err)?;
        Ok(ok_empty())
    }
    .await)
}
