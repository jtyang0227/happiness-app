//! 모임 피드·앨범·Instagram 공유(R7c) — TS gathering-post.controller.ts 1:1 (Spring GatheringPostController·GatheringInstagramController).
//! 피드·앨범 조회는 공개, 작성·삭제·좋아요·댓글·공유는 로그인 + 참여 확정 회원(모임을 만든 사람은 신청 없이도).
//! 응답은 래퍼 없는 JSON. 새 글·좋아요·댓글 알림(`badge` 신호)을 만든다.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{delete, get, post};
use chrono::NaiveDateTime;
use serde_json::{Map, Value};

use super::gathering::{notify_many_safe, notify_post_safe};
use super::meet::sanitize;
use super::report::{page_request, spring_page};
use super::{Path, db, empty, int_param, prisma_skip, reply, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::error::{AppError, AppResult};
use crate::java;
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::response::{ErrorCode, json_response};

const TEMPLATES: [&str; 3] = ["PHOTO_ONLY", "PHOTO_PARTICIPANTS", "PHOTO_TEXT"];

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/gatherings/{id}/posts", get(feed).post(create))
        .route("/api/gatherings/{id}/album", get(album))
        .route("/api/gatherings/posts/{id}", delete(remove))
        .route("/api/gatherings/posts/{id}/like", post(like).delete(unlike))
        .route("/api/gatherings/posts/{id}/comments", post(comment))
        .route("/api/gatherings/{id}/instagram-candidates", get(candidates))
        .route("/api/gatherings/{id}/instagram-share", post(share))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// TS `throw new Error('Cannot deserialize …')` → 400 C002
fn cannot() -> AppError {
    AppError::of(ErrorCode::INVALID_INPUT)
}

fn opt(v: &Option<String>) -> Value {
    v.clone().map_or(Value::Null, Value::from)
}

#[derive(sqlx::FromRow)]
struct Gathering {
    id: i64,
    status: String,
    title: String,
}

async fn gathering(db: &sqlx::PgPool, id: i64) -> AppResult<Gathering> {
    sqlx::query_as("SELECT id, status, title FROM gatherings WHERE id = $1")
        .bind(id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?
        .ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))
}

/// 모임을 만든 사람은 참여 신청이 없어도 자기 출사 피드에 쓸 수 있다(2026-12-04 사용자 결정)
async fn require_participating(
    db: &sqlx::PgPool,
    gathering_id: i64,
    member_id: i64,
    missing: &str,
    not_confirmed: &str,
) -> AppResult<()> {
    let created_by: Option<i64> =
        sqlx::query_scalar("SELECT created_by FROM gatherings WHERE id = $1")
            .bind(gathering_id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
    if created_by == Some(member_id) {
        return Ok(());
    }
    let status: Option<String> = sqlx::query_scalar("SELECT status FROM gathering_participants WHERE gathering_id = $1 AND member_id = $2 LIMIT 1")
        .bind(gathering_id)
        .bind(member_id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?;
    match status.as_deref() {
        None => Err(AppError::status(403, missing)),
        Some("PARTICIPATING") => Ok(()),
        Some(_) => Err(AppError::status(403, not_confirmed)),
    }
}

const ACTION_MISSING: &str = "모임 참여자만 이 기능을 사용할 수 있습니다.";
const ACTION_NOT_CONFIRMED: &str = "참여 확정된 회원만 이 기능을 사용할 수 있습니다.";

async fn require_feed_action(
    db: &sqlx::PgPool,
    gathering_id: i64,
    member_id: i64,
) -> AppResult<()> {
    let g = gathering(db, gathering_id).await?;
    if g.status != "ONGOING" && g.status != "ENDED" {
        return Err(AppError::status(
            400,
            "진행 중이거나 종료된 모임에서만 좋아요/댓글을 사용할 수 있습니다.",
        ));
    }
    require_participating(db, g.id, member_id, ACTION_MISSING, ACTION_NOT_CONFIRMED).await
}

#[derive(sqlx::FromRow)]
struct PostRow {
    id: i64,
    gathering_id: i64,
    member_id: i64,
    member_name: String,
    member_avatar_url: Option<String>,
    content: Option<String>,
    hashtags: Option<String>,
    wants_feedback: Option<bool>,
    created_at: NaiveDateTime,
}

macro_rules! post_cols {
    () => {
        "id, gathering_id, member_id, member_name, member_avatar_url, content, hashtags, wants_feedback, created_at"
    };
}

async fn find_post(db: &sqlx::PgPool, id: i64) -> AppResult<PostRow> {
    sqlx::query_as(concat!(
        "SELECT ",
        post_cols!(),
        " FROM gathering_posts WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(db)
    .await
    .map_err(sql_err)?
    .ok_or_else(|| AppError::status(404, "게시물을 찾을 수 없습니다."))
}

#[derive(sqlx::FromRow)]
struct PhotoRow {
    id: i64,
    gathering_post_id: i64,
    image_url: String,
    caption: Option<String>,
    sort_order: i32,
    created_at: NaiveDateTime,
}

macro_rules! photo_cols {
    () => {
        "id, gathering_post_id, image_url, caption, sort_order, created_at"
    };
}

#[derive(sqlx::FromRow)]
struct CommentRow {
    id: i64,
    gathering_post_id: i64,
    member_id: i64,
    member_name: String,
    member_avatar_url: Option<String>,
    content: String,
    created_at: NaiveDateTime,
}

macro_rules! comment_cols {
    () => {
        "id, gathering_post_id, member_id, member_name, member_avatar_url, content, created_at"
    };
}

fn comment_body(c: &CommentRow) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(c.id));
    o.insert("gatheringPostId".into(), Value::from(c.gathering_post_id));
    o.insert("memberId".into(), Value::from(c.member_id));
    o.insert("memberName".into(), Value::from(c.member_name.clone()));
    o.insert("memberAvatarUrl".into(), opt(&c.member_avatar_url));
    o.insert("content".into(), Value::from(c.content.clone()));
    o.insert("createdAt".into(), Value::from(local_naive(c.created_at)));
    Value::Object(o)
}

fn post_body(
    p: &PostRow,
    photos: &[&PhotoRow],
    like_count: usize,
    comments: &[&CommentRow],
    liked_by_me: bool,
) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(p.id));
    o.insert("gatheringId".into(), Value::from(p.gathering_id));
    o.insert("memberId".into(), Value::from(p.member_id));
    o.insert("memberName".into(), Value::from(p.member_name.clone()));
    o.insert("memberAvatarUrl".into(), opt(&p.member_avatar_url));
    o.insert("content".into(), opt(&p.content));
    o.insert("hashtags".into(), opt(&p.hashtags));
    o.insert(
        "wantsFeedback".into(),
        Value::Bool(p.wants_feedback == Some(true)),
    );
    o.insert(
        "photos".into(),
        Value::Array(
            photos
                .iter()
                .map(|x| {
                    let mut ph = Map::new();
                    ph.insert("id".into(), Value::from(x.id));
                    ph.insert("imageUrl".into(), Value::from(x.image_url.clone()));
                    ph.insert("caption".into(), opt(&x.caption));
                    ph.insert("sortOrder".into(), Value::from(x.sort_order));
                    Value::Object(ph)
                })
                .collect(),
        ),
    );
    o.insert("likeCount".into(), Value::from(like_count));
    o.insert("commentCount".into(), Value::from(comments.len()));
    o.insert(
        "comments".into(),
        Value::Array(comments.iter().map(|c| comment_body(c)).collect()),
    );
    o.insert("likedByMe".into(), Value::Bool(liked_by_me));
    o.insert("createdAt".into(), Value::from(local_naive(p.created_at)));
    Value::Object(o)
}

async fn member_name_avatar(
    db: &sqlx::PgPool,
    member_id: i64,
) -> AppResult<(String, Option<String>)> {
    sqlx::query_as("SELECT name, avatar_url FROM members WHERE id = $1")
        .bind(member_id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?
        .ok_or_else(|| AppError::status(404, "사용자를 찾을 수 없습니다."))
}

// ---------- 처리기 ----------

/// GET /api/gatherings/{id}/posts — 공개, 진행 중·끝난 모임만. 최신순, size 최대 50
async fn feed(
    State(st): State<AppState>,
    Path(raw_id): Path<String>,
    uri: Uri,
    headers: HeaderMap,
) -> Response {
    reply(
        async {
            let me = auth::resolve(&st, &headers).await.map(|u| u.id);
            let id = parse_id(&raw_id)?;
            let page = int_param(&uri, "page", 0)?;
            let size = int_param(&uri, "size", 20)?.min(50);
            page_request(page as f64, size as f64)?;
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            if g.status != "ONGOING" && g.status != "ENDED" {
                return Err(AppError::status(400, "진행 중이거나 종료된 모임의 피드만 조회할 수 있습니다."));
            }
            let (skip, take) = (prisma_skip((page * size) as f64)?, prisma_skip(size as f64)?);
            let posts: Vec<PostRow> = sqlx::query_as(concat!("SELECT ", post_cols!(), " FROM gathering_posts WHERE gathering_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3"))
            .bind(g.id)
            .bind(take)
            .bind(skip)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
            let total: i64 = sqlx::query_scalar("SELECT count(*) FROM gathering_posts WHERE gathering_id = $1")
                .bind(g.id)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
            let ids: Vec<i64> = posts.iter().map(|p| p.id).collect();
            let (photos, likes, comments): (Vec<PhotoRow>, Vec<(i64, i64)>, Vec<CommentRow>) = if ids.is_empty() {
                (vec![], vec![], vec![])
            } else {
                (
                    sqlx::query_as(concat!("SELECT ", photo_cols!(), " FROM gathering_photos WHERE gathering_post_id = ANY($1) ORDER BY sort_order ASC, id ASC"))
                        .bind(&ids)
                        .fetch_all(db)
                        .await
                        .map_err(sql_err)?,
                    sqlx::query_as("SELECT gathering_post_id, member_id FROM gathering_post_likes WHERE gathering_post_id = ANY($1)")
                        .bind(&ids)
                        .fetch_all(db)
                        .await
                        .map_err(sql_err)?,
                    sqlx::query_as(concat!("SELECT ", comment_cols!(), " FROM gathering_post_comments WHERE gathering_post_id = ANY($1) ORDER BY created_at ASC, id ASC"))
                    .bind(&ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?,
                )
            };
            let content = posts
                .iter()
                .map(|p| {
                    let pl: Vec<&(i64, i64)> = likes.iter().filter(|l| l.0 == p.id).collect();
                    let ph: Vec<&PhotoRow> = photos.iter().filter(|x| x.gathering_post_id == p.id).collect();
                    let cs: Vec<&CommentRow> = comments.iter().filter(|c| c.gathering_post_id == p.id).collect();
                    let liked = me.is_some_and(|m| pl.iter().any(|l| l.1 == m));
                    post_body(p, &ph, pl.len(), &cs, liked)
                })
                .collect();
            Ok(json_response(200, &spring_page(content, page as f64, size as f64, total)))
        }
        .await,
    )
}

/// GET /api/gatherings/{id}/album — 공개, 끝난 모임만. 사진은 올린 순서
async fn album(State(st): State<AppState>, Path(raw_id): Path<String>) -> Response {
    reply(
        async {
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            if g.status != "ENDED" {
                return Err(AppError::status(400, "종료된 모임의 앨범만 조회할 수 있습니다."));
            }
            let post_ids: Vec<i64> = sqlx::query_scalar("SELECT id FROM gathering_posts WHERE gathering_id = $1")
                .bind(g.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
            let photos: Vec<PhotoRow> = if post_ids.is_empty() {
                vec![]
            } else {
                sqlx::query_as(concat!("SELECT ", photo_cols!(), " FROM gathering_photos WHERE gathering_post_id = ANY($1) ORDER BY created_at ASC, id ASC"))
                    .bind(&post_ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?
            };
            let participant_count: i64 =
                sqlx::query_scalar("SELECT count(*) FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING'")
                    .bind(g.id)
                    .fetch_one(db)
                    .await
                    .map_err(sql_err)?;
            let mut o = Map::new();
            o.insert("gatheringId".into(), Value::from(g.id));
            o.insert("title".into(), Value::from(g.title));
            o.insert("photoCount".into(), Value::from(photos.len()));
            o.insert("postCount".into(), Value::from(post_ids.len()));
            o.insert("participantCount".into(), Value::from(participant_count));
            o.insert(
                "photos".into(),
                Value::Array(
                    photos
                        .iter()
                        .map(|p| {
                            let mut x = Map::new();
                            x.insert("imageUrl".into(), Value::from(p.image_url.clone()));
                            x.insert("caption".into(), opt(&p.caption));
                            x.insert("postId".into(), Value::from(p.gathering_post_id));
                            x.insert("createdAt".into(), Value::from(local_naive(p.created_at)));
                            Value::Object(x)
                        })
                        .collect(),
                ),
            );
            Ok(json_response(200, &Value::Object(o)))
        }
        .await,
    )
}

struct PhotoInput {
    image_url: Option<String>,
    caption: Option<String>,
    sort_order: Option<f64>,
}

/// POST /api/gatherings/{id}/posts — 진행 중인 모임, 참여 확정 회원. 내용이나 사진 하나는 있어야 한다
async fn create(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let gathering_id = parse_id(&raw_id)?;
            let b = &p.body;
            let content = java::json_string(b.get("content"))?;
            let hashtags = java::json_string(b.get("hashtags"))?;
            let wants_feedback = java::json_bool(b.get("wantsFeedback"))?;
            let items: Vec<PhotoInput> = match b.get("photos") {
                None | Some(Value::Null) => vec![],
                Some(Value::Array(a)) => a
                    .iter()
                    .map(|x| {
                        let o = x.as_object();
                        Ok(PhotoInput {
                            image_url: java::json_string(o.and_then(|o| o.get("imageUrl")))?,
                            caption: java::json_string(o.and_then(|o| o.get("caption")))?,
                            sort_order: java::json_int(o.and_then(|o| o.get("sortOrder")))?,
                        })
                    })
                    .collect::<AppResult<_>>()?,
                Some(_) => return Err(cannot()),
            };
            let db = db(&st)?;
            let g = gathering(db, gathering_id).await?;
            if g.status != "ONGOING" {
                return Err(AppError::status(400, "진행 중인 모임에만 게시물을 올릴 수 있습니다."));
            }
            require_participating(db, g.id, user.id, "모임 참여자만 게시물을 올릴 수 있습니다.", "참여 확정된 회원만 게시물을 올릴 수 있습니다.").await?;
            let has_content = content.as_deref().is_some_and(|c| !java::is_blank(c));
            if !has_content && items.is_empty() {
                return Err(AppError::status(400, "내용 또는 사진 중 하나 이상을 입력해야 합니다."));
            }
            let (name, avatar) = member_name_avatar(db, user.id).await?;
            let mut tx = db.begin().await.map_err(sql_err)?;
            let post: PostRow = sqlx::query_as(concat!("INSERT INTO gathering_posts (gathering_id, member_id, member_name, member_avatar_url, content, hashtags, wants_feedback, created_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ", post_cols!()))
            .bind(g.id)
            .bind(user.id)
            .bind(name)
            .bind(avatar)
            .bind(sanitize(content.as_deref()))
            .bind(sanitize(hashtags.as_deref()))
            .bind((wants_feedback == Some(true)).then_some(true))
            .bind(now_ms())
            .fetch_one(&mut *tx)
            .await
            .map_err(sql_err)?;
            let mut photos: Vec<PhotoRow> = Vec::new();
            for it in &items {
                let Some(url) = it.image_url.as_deref().filter(|u| !java::is_blank(u)) else { continue };
                photos.push(
                    sqlx::query_as(concat!("INSERT INTO gathering_photos (gathering_post_id, image_url, caption, sort_order, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING ", photo_cols!()))
                    .bind(post.id)
                    .bind(sanitize(Some(url)).unwrap_or_default())
                    .bind(sanitize(it.caption.as_deref()))
                    .bind(it.sort_order.unwrap_or(0.0) as i32)
                    .bind(now_ms())
                    .fetch_one(&mut *tx)
                    .await
                    .map_err(sql_err)?,
                );
            }
            tx.commit().await.map_err(sql_err)?;
            tracing::info!("[GATHERING_POST] 게시물 작성: gatheringId={gathering_id}, postId={}, memberId={}", post.id, user.id);
            let others: Vec<i64> =
                sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING' ORDER BY id ASC")
                    .bind(g.id)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            let message = format!("'{}'에 새 사진이 올라왔습니다.", g.title);
            let others: Vec<i64> = others.into_iter().filter(|m| *m != user.id).collect();
            notify_many_safe(&st, db, &others, g.id, "NEW_POST", &message, Some(post.id)).await;
            let refs: Vec<&PhotoRow> = photos.iter().collect();
            Ok(json_response(201, &post_body(&post, &refs, 0, &[], false)))
        }
        .await,
    )
}

/// DELETE /api/gatherings/posts/{id} — 쓴 사람만. 좋아요·댓글·사진도 함께 지운다
async fn remove(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, false).await?;
            let user = auth::require(&st, &p.headers).await?;
            let post_id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let found: Option<i64> = sqlx::query_scalar(
                "SELECT id FROM gathering_posts WHERE id = $1 AND member_id = $2 LIMIT 1",
            )
            .bind(post_id)
            .bind(user.id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
            let Some(id) = found else {
                return Err(AppError::status(
                    403,
                    "게시물을 찾을 수 없거나 삭제 권한이 없습니다.",
                ));
            };
            let mut tx = db.begin().await.map_err(sql_err)?;
            for q in [
                "DELETE FROM gathering_post_likes WHERE gathering_post_id = $1",
                "DELETE FROM gathering_post_comments WHERE gathering_post_id = $1",
                // 사진·태그 정리(누가 나왔나·허락) — 사진보다 먼저
                "DELETE FROM gathering_photo_people WHERE photo_id IN (SELECT id FROM gathering_photos WHERE gathering_post_id = $1)",
                "DELETE FROM gathering_photos WHERE gathering_post_id = $1",
                "DELETE FROM gathering_posts WHERE id = $1",
            ] {
                sqlx::query(q)
                    .bind(id)
                    .execute(&mut *tx)
                    .await
                    .map_err(sql_err)?;
            }
            tx.commit().await.map_err(sql_err)?;
            tracing::info!(
                "[GATHERING_POST] 게시물 삭제: postId={post_id}, deletedBy={}",
                user.id
            );
            Ok(empty(204))
        }
        .await,
    )
}

/// POST /api/gatherings/posts/{id}/like — 진행 중·끝난 모임의 참여 확정 회원, 한 번만
async fn like(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, false).await?;
            let user = auth::require(&st, &p.headers).await?;
            let post_id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let post = find_post(db, post_id).await?;
            require_feed_action(db, post.gathering_id, user.id).await?;
            let liked: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM gathering_post_likes WHERE gathering_post_id = $1 AND member_id = $2)")
                .bind(post.id)
                .bind(user.id)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
            if liked {
                return Err(AppError::status(409, "이미 좋아요를 눌렀습니다."));
            }
            sqlx::query("INSERT INTO gathering_post_likes (gathering_post_id, member_id, created_at) VALUES ($1, $2, $3)")
                .bind(post.id)
                .bind(user.id)
                .bind(now_ms())
                .execute(db)
                .await
                .map_err(sql_err)?;
            if post.member_id != user.id {
                notify_post_safe(&st, db, post.member_id, post.gathering_id, "NEW_LIKE", "회원님의 게시물에 좋아요를 받았습니다.", Some(post.id)).await;
            }
            Ok(empty(200))
        }
        .await,
    )
}

/// DELETE /api/gatherings/posts/{id}/like
async fn unlike(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, false).await?;
            let user = auth::require(&st, &p.headers).await?;
            let post_id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let post = find_post(db, post_id).await?;
            require_feed_action(db, post.gathering_id, user.id).await?;
            let n = sqlx::query(
                "DELETE FROM gathering_post_likes WHERE gathering_post_id = $1 AND member_id = $2",
            )
            .bind(post.id)
            .bind(user.id)
            .execute(db)
            .await
            .map_err(sql_err)?
            .rows_affected();
            if n == 0 {
                return Err(AppError::status(404, "좋아요 기록이 없습니다."));
            }
            Ok(empty(200))
        }
        .await,
    )
}

/// POST /api/gatherings/posts/{id}/comments — 내용 검사가 게시물 조회보다 먼저
async fn comment(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let post_id = parse_id(&raw_id)?;
            let content = java::json_string(p.body.get("content"))?;
            let Some(content) = content.filter(|c| !java::is_blank(c)) else {
                return Err(AppError::status(400, "댓글 내용을 입력해주세요."));
            };
            let db = db(&st)?;
            let post = find_post(db, post_id).await?;
            require_feed_action(db, post.gathering_id, user.id).await?;
            let (name, avatar) = member_name_avatar(db, user.id).await?;
            let c: CommentRow = sqlx::query_as(concat!("INSERT INTO gathering_post_comments (gathering_post_id, member_id, member_name, member_avatar_url, content, created_at) \
                 VALUES ($1, $2, $3, $4, $5, $6) RETURNING ", comment_cols!()))
            .bind(post.id)
            .bind(user.id)
            .bind(name)
            .bind(avatar)
            .bind(sanitize(Some(&content)).unwrap_or_default())
            .bind(now_ms())
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            if post.member_id != user.id {
                notify_post_safe(&st, db, post.member_id, post.gathering_id, "NEW_COMMENT", "회원님의 게시물에 댓글이 달렸습니다.", Some(post.id)).await;
            }
            Ok(json_response(201, &comment_body(&c)))
        }
        .await,
    )
}

/// GET /api/gatherings/{id}/instagram-candidates — 나를 뺀 참여 확정 회원 중 인스타그램 아이디가 있는 사람(id 순)
async fn candidates(
    State(st): State<AppState>,
    Path(raw_id): Path<String>,
    req: Request,
) -> Response {
    reply(
        async {
            let p = split(req, false).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            require_participating(db, g.id, user.id, ACTION_MISSING, ACTION_NOT_CONFIRMED).await?;
            let others: Vec<i64> = sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING'")
                .bind(g.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
            let others: Vec<i64> = others.into_iter().filter(|m| *m != user.id).collect();
            if others.is_empty() {
                return Ok(json_response(200, &Value::Array(vec![])));
            }
            let members: Vec<(i64, String, Option<String>, Option<String>)> =
                sqlx::query_as("SELECT id, name, avatar_url, instagram_id FROM members WHERE id = ANY($1) ORDER BY id ASC")
                    .bind(&others)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            let list = members
                .into_iter()
                .filter(|m| m.3.as_deref().is_some_and(|i| !java::is_blank(i)))
                .map(|(id, name, avatar, insta)| {
                    let mut o = Map::new();
                    o.insert("memberId".into(), Value::from(id));
                    o.insert("name".into(), Value::from(name));
                    o.insert("avatarUrl".into(), avatar.map_or(Value::Null, Value::from));
                    o.insert("instagramId".into(), insta.map_or(Value::Null, Value::from));
                    Value::Object(o)
                })
                .collect();
            Ok(json_response(200, &Value::Array(list)))
        }
        .await,
    )
}

/// POST /api/gatherings/{id}/instagram-share — 공유 시도 기록(실제 공유 성공 여부는 서버가 알 수 없다)
async fn share(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let b = &p.body;
            let post_id = java::json_long(b.get("gatheringPostId"))?;
            let template = java::json_string(b.get("template"))?;
            let caption = java::json_string(b.get("captionText"))?;
            let tagged: Vec<Option<f64>> = match b.get("taggedMemberIds") {
                None | Some(Value::Null) => vec![],
                Some(Value::Array(a)) => a.iter().map(|x| java::json_long(Some(x))).collect::<AppResult<_>>()?,
                Some(_) => return Err(cannot()),
            };
            let db = db(&st)?;
            let g = gathering(db, id).await?;
            require_participating(db, g.id, user.id, ACTION_MISSING, ACTION_NOT_CONFIRMED).await?;
            let Some(template) = template.filter(|t| TEMPLATES.contains(&t.as_str())) else {
                return Err(AppError::status(400, "유효하지 않은 템플릿입니다. PHOTO_ONLY, PHOTO_PARTICIPANTS, PHOTO_TEXT 중 하나를 사용하세요."));
            };
            // BigInt(postId) — BIGINT 밖이면 Prisma가 거부(500)
            let post_id = match post_id {
                None => None,
                Some(n) => Some(js::int_to_i64(n).ok_or_else(|| AppError::internal(format!("gatheringPostId가 BIGINT 밖입니다: {n}")))?),
            };
            // String(x) — null은 "null"
            let tagged_text = (!tagged.is_empty())
                .then(|| tagged.iter().map(|x| x.map_or_else(|| "null".to_string(), js::number_to_string)).collect::<Vec<_>>().join(","));
            let (share_id, shared_at): (i64, NaiveDateTime) = sqlx::query_as(
                "INSERT INTO instagram_story_shares (gathering_id, member_id, gathering_post_id, template, caption_text, tagged_member_ids, shared_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, shared_at",
            )
            .bind(g.id)
            .bind(user.id)
            .bind(post_id)
            .bind(&template)
            .bind(sanitize(caption.as_deref()))
            .bind(tagged_text)
            .bind(now_ms())
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            tracing::info!("[INSTAGRAM_SHARE] gatheringId={id}, memberId={}, template={template}, taggedCount={}", user.id, tagged.len());
            let mut o = Map::new();
            o.insert("id".into(), Value::from(share_id));
            o.insert("sharedAt".into(), Value::from(local_naive(shared_at)));
            Ok(json_response(200, &Value::Object(o)))
        }
        .await,
    )
}
