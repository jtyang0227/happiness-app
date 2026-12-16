//! 어드민 관리 화면(2026-12-16) — 스프링 어드민(happiness-admin)에만 있던 기능을 앱 `/admin`으로.
//! 회원 상세·댓글·사람 태그·시스템/통계·접속 기록·공지(공지/배너/팝업). 모두 `/api/admin/**`(WM·SA, 감사 로그),
//! 공개는 `GET /api/notices/active` 하나. 고객 연락처는 admin_ops처럼 가려서 보낸다.

use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::Instant;

use axum::Router;
use axum::extract::{Request, State};
use axum::http::Uri;
use axum::response::Response;
use axum::routing::{delete, get, put};
use chrono::{NaiveDate, NaiveDateTime};
use serde_json::{Value, json};
use sqlx::PgPool;

use super::{Path, db, ok_json, query, reply, require_admin_audited, split};
use crate::AppState;
use crate::body;
use crate::error::{AppError, AppResult};
use crate::js;
use crate::member::{local_naive, mask_email, mask_tel, now_ms};
use crate::response::ErrorCode;

static STARTED: OnceLock<Instant> = OnceLock::new();

macro_rules! comment_filter {
    () => {
        "($1::text IS NULL OR c.content ILIKE $1 OR c.member_name ILIKE $1)"
    };
}
macro_rules! audit_filter {
    () => {
        "($1::text IS NULL OR action_type = $1) AND ($2::bigint IS NULL OR member_id = $2) AND ($3::text IS NULL OR action_detail LIKE $3)"
    };
}
/// created_at은 UTC 벽시계로 저장된다 → 한국 날짜
macro_rules! day_expr {
    () => {
        "(created_at + interval '9 hours')::date"
    };
}

async fn daily(
    db: &PgPool,
    since: NaiveDateTime,
    sql: &'static str,
) -> AppResult<HashMap<NaiveDate, i64>> {
    let rows: Vec<(NaiveDate, i64)> = sqlx::query_as(sql)
        .bind(since)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    Ok(rows.into_iter().collect())
}

pub fn router() -> Router<AppState> {
    STARTED.get_or_init(Instant::now);
    Router::new()
        .route("/api/admin/members/{id}/detail", get(member_detail))
        .route("/api/admin/comments", get(comments))
        .route("/api/admin/comments/{id}", delete(comment_delete))
        .route("/api/admin/tags", get(tags))
        .route("/api/admin/tags/{memberId}", delete(tag_delete))
        .route("/api/admin/system", get(system))
        .route("/api/admin/audit", get(audit))
        .route("/api/admin/notices", get(notice_list).post(notice_create))
        .route("/api/admin/notices/{id}", put(notice_update).delete(notice_delete))
        .route("/api/notices/active", get(notice_active))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn id_of(raw: &str) -> AppResult<i64> {
    let n = super::long_param(raw)?;
    js::int_to_i64(n)
        .filter(|v| *v > 0)
        .ok_or_else(|| AppError::of(ErrorCode::INVALID_INPUT))
}

/// page 0 이상, size 1~100(기본 20)
fn paging(uri: &Uri) -> AppResult<(i64, i64)> {
    let page = super::int_param(uri, "page", 0)?.max(0);
    let size = super::int_param(uri, "size", 20)?.clamp(1, 100);
    Ok((page, size))
}

fn page_body(content: Vec<Value>, page: i64, size: i64, total: i64) -> Value {
    json!({ "content": content, "page": page, "size": size, "total": total })
}

/// 검색어 — 앞뒤 공백 제거, 50자까지, LIKE 특수 문자는 그대로 글자로
fn search_term(uri: &Uri) -> Option<String> {
    let q = query(uri, "q")?;
    let t: String = js::trim(&q).chars().take(50).collect();
    if t.is_empty() {
        return None;
    }
    let escaped = t
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    Some(format!("%{escaped}%"))
}

async fn member_names(db: &PgPool, mut ids: Vec<i64>) -> AppResult<HashMap<i64, String>> {
    ids.sort_unstable();
    ids.dedup();
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let rows: Vec<(i64, String)> =
        sqlx::query_as("SELECT id, name FROM members WHERE id = ANY($1)")
            .bind(&ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
    Ok(rows.into_iter().collect())
}

// ── 회원 상세 ─────────────────────────────────────────────────────

#[derive(sqlx::FromRow)]
struct MemberDetailRow {
    id: i64,
    name: String,
    email: String,
    tel: String,
    profile_name: Option<String>,
    authority: String,
    status: String,
    provider: Option<String>,
    avatar_url: Option<String>,
    location: Option<String>,
    bio: Option<String>,
    public_profile: bool,
    created_at: NaiveDateTime,
}

async fn member_detail(
    State(st): State<AppState>,
    Path(raw): Path<String>,
    req: Request,
) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        let user = require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let id = id_of(&raw)?;
        let db = db(&st)?;
        let m: MemberDetailRow = sqlx::query_as(
            "SELECT id, name, email, tel, profile_name, authority, status, provider, avatar_url, location, bio, public_profile, created_at FROM members WHERE id = $1",
        )
        .bind(id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?
        .ok_or_else(|| AppError::of(ErrorCode::MEMBER_NOT_FOUND))?;

        let c: (i64, i64, i64, i64, i64, i64, i64, i64, i64, i64) = sqlx::query_as(concat!(
            "SELECT (SELECT count(*) FROM photos WHERE member_id = $1), ",
            "(SELECT count(*) FROM series WHERE member_id = $1), ",
            "(SELECT count(*) FROM inquiries WHERE receiver_member_id = $1), ",
            "(SELECT count(*) FROM bookings WHERE member_id = $1), ",
            "(SELECT count(*) FROM gatherings WHERE created_by = $1), ",
            "(SELECT count(*) FROM gathering_participants WHERE member_id = $1 AND status = 'PARTICIPATING'), ",
            "(SELECT count(*) FROM comments WHERE member_id = $1), ",
            "(SELECT count(*) FROM reports WHERE photo_id IN (SELECT id FROM photos WHERE member_id = $1)), ",
            "(SELECT count(*) FROM follows WHERE following_id = $1), ",
            "(SELECT count(*) FROM follows WHERE follower_id = $1)"
        ))
        .bind(id)
        .fetch_one(db)
        .await
        .map_err(sql_err)?;

        let photos: Vec<(i64, String, String, Option<String>, NaiveDateTime)> = sqlx::query_as(
            "SELECT id, title, image_url, thumbnail_url, created_at FROM photos WHERE member_id = $1 ORDER BY created_at DESC LIMIT 12",
        )
        .bind(id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let series: Vec<(i64, String, Option<bool>, NaiveDateTime)> =
            sqlx::query_as("SELECT id, title, draft, updated_at FROM series WHERE member_id = $1 ORDER BY updated_at DESC LIMIT 20")
                .bind(id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        let inquiries: Vec<(i64, String, Option<String>, bool, NaiveDateTime)> = sqlx::query_as(
            "SELECT id, sender_name, shoot_type, is_read, created_at FROM inquiries WHERE receiver_member_id = $1 ORDER BY created_at DESC LIMIT 10",
        )
        .bind(id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let last_login: Option<NaiveDateTime> = sqlx::query_scalar(
            "SELECT max(created_at) FROM security_audit_log WHERE member_id = $1 AND action_type = 'LOGIN_SUCCESS'",
        )
        .bind(id)
        .fetch_one(db)
        .await
        .map_err(sql_err)?;

        tracing::info!(target: "AdminManage", "[ADMIN] member detail viewed memberId={id} by memberId={}", user.id);
        Ok(ok_json(
            200,
            Some(json!({
                "member": {
                    "id": m.id,
                    "name": m.name,
                    "email": mask_email(&m.email),
                    "tel": mask_tel(&m.tel),
                    "profileName": m.profile_name,
                    "authority": m.authority,
                    "status": m.status,
                    "provider": m.provider,
                    "avatarUrl": m.avatar_url,
                    "location": m.location,
                    "bio": m.bio,
                    "publicProfile": m.public_profile,
                    "createdAt": local_naive(m.created_at),
                    "lastLoginAt": last_login.map(local_naive),
                },
                "counts": {
                    "photos": c.0, "series": c.1, "inquiries": c.2, "bookings": c.3, "gatheringsCreated": c.4,
                    "gatheringsJoined": c.5, "comments": c.6, "reportsAgainst": c.7, "followers": c.8, "following": c.9,
                },
                "photos": photos.iter().map(|r| json!({
                    "id": r.0, "title": r.1, "imageUrl": r.2, "thumbnailUrl": r.3, "createdAt": local_naive(r.4),
                })).collect::<Vec<_>>(),
                "series": series.iter().map(|r| json!({
                    "id": r.0, "title": r.1, "draft": r.2.unwrap_or(false), "updatedAt": local_naive(r.3),
                })).collect::<Vec<_>>(),
                "inquiries": inquiries.iter().map(|r| json!({
                    "id": r.0, "senderName": r.1, "shootType": r.2, "isRead": r.3, "createdAt": local_naive(r.4),
                })).collect::<Vec<_>>(),
            })),
        ))
    }
    .await)
}

// ── 댓글 ───────────────────────────────────────────────────────────

#[derive(sqlx::FromRow)]
struct CommentRow {
    id: i64,
    content: String,
    member_id: i64,
    member_name: String,
    photo_id: i64,
    parent_id: Option<i64>,
    created_at: NaiveDateTime,
    photo_title: Option<String>,
}

async fn comments(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let (page, size) = paging(&uri)?;
        let q = search_term(&uri);
        let db = db(&st)?;
        let total: i64 = sqlx::query_scalar(concat!("SELECT count(*) FROM comments c WHERE ", comment_filter!()))
            .bind(&q)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        let rows: Vec<CommentRow> = sqlx::query_as(concat!(
            "SELECT c.id, c.content, c.member_id, c.member_name, c.photo_id, c.parent_id, c.created_at, p.title AS photo_title ",
            "FROM comments c LEFT JOIN photos p ON p.id = c.photo_id WHERE ",
            comment_filter!(),
            " ORDER BY c.created_at DESC, c.id DESC LIMIT $2 OFFSET $3"
        ))
        .bind(&q)
        .bind(size)
        .bind(page * size)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let ids: Vec<i64> = rows.iter().map(|r| r.id).collect();
        let replies: HashMap<i64, i64> = if ids.is_empty() {
            HashMap::new()
        } else {
            let list: Vec<(i64, i64)> =
                sqlx::query_as("SELECT parent_id, count(*) FROM comments WHERE parent_id = ANY($1) GROUP BY parent_id")
                    .bind(&ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            list.into_iter().collect()
        };
        let content = rows
            .iter()
            .map(|r| {
                json!({
                    "id": r.id, "content": r.content, "memberId": r.member_id, "memberName": r.member_name,
                    "photoId": r.photo_id, "photoTitle": r.photo_title, "parentId": r.parent_id,
                    "replyCount": replies.get(&r.id).copied().unwrap_or(0), "createdAt": local_naive(r.created_at),
                })
            })
            .collect();
        Ok(ok_json(200, Some(page_body(content, page, size, total))))
    }
    .await)
}

async fn comment_delete(
    State(st): State<AppState>,
    Path(raw): Path<String>,
    req: Request,
) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        let user = require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let id = id_of(&raw)?;
        let db = db(&st)?;
        let mut tx = db.begin().await.map_err(sql_err)?;
        let replies = sqlx::query("DELETE FROM comments WHERE parent_id = $1").bind(id).execute(&mut *tx).await.map_err(sql_err)?;
        let gone = sqlx::query("DELETE FROM comments WHERE id = $1").bind(id).execute(&mut *tx).await.map_err(sql_err)?;
        if gone.rows_affected() == 0 {
            return Err(AppError::of(ErrorCode::NOT_FOUND));
        }
        // 이 댓글에 걸린 신고는 처리 완료로
        sqlx::query("UPDATE reports SET status = 'RESOLVED', resolved_at = $2, resolution_note = '관리자가 댓글을 삭제했습니다.' WHERE comment_id = $1 AND status = 'PENDING'")
            .bind(id)
            .bind(now_ms())
            .execute(&mut *tx)
            .await
            .map_err(sql_err)?;
        tx.commit().await.map_err(sql_err)?;
        tracing::info!(target: "AdminManage", "[ADMIN] comment deleted id={id} replies={} by memberId={}", replies.rows_affected(), user.id);
        Ok(ok_json(200, Some(json!({ "deleted": 1 + replies.rows_affected() }))))
    }
    .await)
}

// ── 사람 태그(사진에 붙은 회원 태그) ──────────────────────────────

async fn tags(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let q = search_term(&uri);
        let db = db(&st)?;
        let rows: Vec<(i64, String, i64, i64, NaiveDateTime)> = sqlx::query_as(
            "SELECT member_id, max(member_name), count(*), count(DISTINCT photo_id), max(created_at) FROM photo_tags \
             WHERE ($1::text IS NULL OR member_name ILIKE $1) GROUP BY member_id ORDER BY count(*) DESC, max(created_at) DESC LIMIT 500",
        )
        .bind(&q)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let names = member_names(db, rows.iter().map(|r| r.0).collect()).await?;
        let total_tags: i64 = sqlx::query_scalar("SELECT count(*) FROM photo_tags").fetch_one(db).await.map_err(sql_err)?;
        let list: Vec<Value> = rows
            .iter()
            .map(|r| {
                json!({
                    "memberId": r.0, "name": r.1, "currentName": names.get(&r.0), "memberExists": names.contains_key(&r.0),
                    "tagCount": r.2, "photoCount": r.3, "lastUsedAt": local_naive(r.4),
                })
            })
            .collect();
        Ok(ok_json(200, Some(json!({ "tags": list, "totalTags": total_tags }))))
    }
    .await)
}

async fn tag_delete(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        let user = require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let member_id = id_of(&raw)?;
        let gone = sqlx::query("DELETE FROM photo_tags WHERE member_id = $1").bind(member_id).execute(db(&st)?).await.map_err(sql_err)?;
        if gone.rows_affected() == 0 {
            return Err(AppError::of(ErrorCode::NOT_FOUND));
        }
        tracing::info!(target: "AdminManage", "[ADMIN] tags deleted taggedMemberId={member_id} count={} by memberId={}", gone.rows_affected(), user.id);
        Ok(ok_json(200, Some(json!({ "deleted": gone.rows_affected() }))))
    }
    .await)
}

// ── 시스템·통계 ───────────────────────────────────────────────────

async fn system(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let db = db(&st)?;

        let t0 = Instant::now();
        let size: Option<i64> = sqlx::query_scalar("SELECT pg_database_size(current_database())").fetch_one(db).await.ok();
        let db_ms = t0.elapsed().as_millis() as i64;

        let redis_configured = st.store.conn().is_some();
        let redis_ok = match st.store.conn() {
            Some(mut c) => {
                tokio::time::timeout(std::time::Duration::from_secs(2), redis::cmd("PING").query_async::<String>(&mut c))
                    .await
                    .is_ok_and(|r| r.is_ok())
            }
            None => false,
        };

        let tables: (i64, i64, i64, i64, i64, i64, i64, i64) = sqlx::query_as(concat!(
            "SELECT (SELECT count(*) FROM members), (SELECT count(*) FROM photos), (SELECT count(*) FROM series), ",
            "(SELECT count(*) FROM comments), (SELECT count(*) FROM gatherings), (SELECT count(*) FROM bookings), ",
            "(SELECT count(*) FROM inquiries), (SELECT count(*) FROM security_audit_log)"
        ))
        .fetch_one(db)
        .await
        .map_err(sql_err)?;

        let day_ago = now_ms() - chrono::Duration::hours(24);
        let last24: (i64, i64, i64) = sqlx::query_as(concat!(
            "SELECT count(*) FILTER (WHERE action_type = 'LOGIN_SUCCESS'), count(*) FILTER (WHERE action_type = 'LOGIN_FAILURE'), ",
            "count(*) FILTER (WHERE action_type = 'ADMIN_API') FROM security_audit_log WHERE created_at >= $1"
        ))
        .bind(day_ago)
        .fetch_one(db)
        .await
        .map_err(sql_err)?;

        // 최근 14일(한국 날짜) — created_at은 UTC 벽시계로 저장된다
        let since = now_ms() - chrono::Duration::days(15);
        let signups = daily(db, since, concat!("SELECT ", day_expr!(), " AS d, count(*) FROM members WHERE created_at >= $1 GROUP BY d")).await?;
        let photos = daily(db, since, concat!("SELECT ", day_expr!(), " AS d, count(*) FROM photos WHERE created_at >= $1 GROUP BY d")).await?;
        let gatherings = daily(db, since, concat!("SELECT ", day_expr!(), " AS d, count(*) FROM gatherings WHERE created_at >= $1 GROUP BY d")).await?;
        let logins = daily(
            db,
            since,
            concat!("SELECT ", day_expr!(), " AS d, count(*) FROM security_audit_log WHERE created_at >= $1 AND action_type = 'LOGIN_SUCCESS' GROUP BY d"),
        )
        .await?;
        let today = (chrono::Utc::now() + chrono::Duration::hours(9)).date_naive();
        let days: Vec<Value> = (0..14)
            .rev()
            .map(|i| {
                let d = today - chrono::Duration::days(i);
                json!({
                    "date": d.format("%Y-%m-%d").to_string(),
                    "signups": signups.get(&d).copied().unwrap_or(0),
                    "photos": photos.get(&d).copied().unwrap_or(0),
                    "gatherings": gatherings.get(&d).copied().unwrap_or(0),
                    "logins": logins.get(&d).copied().unwrap_or(0),
                })
            })
            .collect();

        let commit: String = std::env::var("RENDER_GIT_COMMIT").unwrap_or_default().chars().take(7).collect();
        Ok(ok_json(
            200,
            Some(json!({
                "commit": if commit.is_empty() { Value::Null } else { Value::from(commit) },
                "uptimeSeconds": STARTED.get().map(|s| s.elapsed().as_secs()).unwrap_or(0),
                "database": { "ok": size.is_some(), "latencyMs": db_ms, "sizeBytes": size },
                "redis": { "configured": redis_configured, "ok": redis_ok },
                "mailConfigured": std::env::var("MAIL_HOST").is_ok_and(|v| !v.trim().is_empty()),
                "aiConfigured": std::env::var("GEMINI_API_KEY").is_ok_and(|v| !v.trim().is_empty()),
                "tables": {
                    "members": tables.0, "photos": tables.1, "series": tables.2, "comments": tables.3,
                    "gatherings": tables.4, "bookings": tables.5, "inquiries": tables.6, "auditLogs": tables.7,
                },
                "last24h": { "loginSuccess": last24.0, "loginFailure": last24.1, "adminActions": last24.2 },
                "daily": days,
            })),
        ))
    }
    .await)
}

// ── 접속 기록(security_audit_log) ─────────────────────────────────

#[derive(sqlx::FromRow)]
struct AuditRow {
    id: i64,
    created_at: NaiveDateTime,
    member_id: Option<i64>,
    role: Option<String>,
    action_type: String,
    action_detail: Option<String>,
    ip_address: Option<String>,
    success: bool,
}

/// IPv4는 마지막 칸, IPv6는 뒤 절반을 가린다
fn mask_ip(ip: &str) -> String {
    if ip.contains(':') {
        let parts: Vec<&str> = ip.split(':').collect();
        let keep = parts.len().div_ceil(2);
        return format!("{}:****", parts[..keep].join(":"));
    }
    match ip.rsplit_once('.') {
        Some((head, _)) => format!("{head}.*"),
        None => "*".into(),
    }
}

/// "GET /api/admin/members/12/detail" → 12 (회원 정보를 본 기록)
fn target_member(detail: &str) -> Option<i64> {
    let rest = detail.split("/api/admin/members/").nth(1)?;
    rest.split(['/', '?']).next()?.parse().ok()
}

async fn audit(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let (page, size) = paging(&uri)?;
        let kind = query(&uri, "type").filter(|t| ["LOGIN_SUCCESS", "LOGIN_FAILURE", "ADMIN_API"].contains(&t.as_str()));
        let member = match query(&uri, "memberId").filter(|v| !v.is_empty()) {
            Some(v) => Some(id_of(&v)?),
            None => None,
        };
        // 이 회원의 정보를 본 관리자 기록 — action_detail에 /api/admin/members/{id} 가 들어 있다
        let target = match query(&uri, "target").filter(|v| !v.is_empty()) {
            Some(v) => Some(format!("%/api/admin/members/{}%", id_of(&v)?)),
            None => None,
        };
        let db = db(&st)?;
        let total: i64 = sqlx::query_scalar(concat!("SELECT count(*) FROM security_audit_log WHERE ", audit_filter!()))
            .bind(&kind)
            .bind(member)
            .bind(&target)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        let rows: Vec<AuditRow> = sqlx::query_as(concat!(
            "SELECT id, created_at, member_id, role, action_type, action_detail, ip_address, success FROM security_audit_log WHERE ",
            audit_filter!(),
            " ORDER BY created_at DESC, id DESC LIMIT $4 OFFSET $5"
        ))
        .bind(&kind)
        .bind(member)
        .bind(&target)
        .bind(size)
        .bind(page * size)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let mut ids: Vec<i64> = rows.iter().filter_map(|r| r.member_id).collect();
        ids.extend(rows.iter().filter_map(|r| r.action_detail.as_deref().and_then(target_member)));
        let names = member_names(db, ids).await?;
        let content = rows
            .iter()
            .map(|r| {
                let tgt = r.action_detail.as_deref().and_then(target_member);
                json!({
                    "id": r.id, "createdAt": local_naive(r.created_at), "memberId": r.member_id,
                    "memberName": r.member_id.and_then(|m| names.get(&m)), "role": r.role, "actionType": r.action_type,
                    "actionDetail": r.action_detail, "ipAddress": r.ip_address.as_deref().map(mask_ip), "success": r.success,
                    "targetMemberId": tgt, "targetMemberName": tgt.and_then(|t| names.get(&t)),
                })
            })
            .collect();
        Ok(ok_json(200, Some(page_body(content, page, size, total))))
    }
    .await)
}

// ── 공지·배너·팝업 ────────────────────────────────────────────────

const KINDS: [&str; 3] = ["NOTICE", "BANNER", "POPUP"];

#[derive(sqlx::FromRow)]
struct NoticeRow {
    id: i64,
    kind: String,
    title: String,
    body: Option<String>,
    link_url: Option<String>,
    active: bool,
    starts_at: Option<NaiveDateTime>,
    ends_at: Option<NaiveDateTime>,
    created_by: i64,
    created_at: NaiveDateTime,
    updated_at: NaiveDateTime,
}

macro_rules! notice_cols {
    () => {
        "id, kind, title, body, link_url, active, starts_at, ends_at, created_by, created_at, updated_at"
    };
}

/// 시작·끝은 한국 시간 벽시계 그대로("2026-12-20T09:00")
fn wall(d: NaiveDateTime) -> String {
    d.format("%Y-%m-%dT%H:%M").to_string()
}

fn notice_json(r: &NoticeRow, admin: bool) -> Value {
    let mut v = json!({
        "id": r.id, "kind": r.kind, "title": r.title, "body": r.body, "linkUrl": r.link_url,
        "startsAt": r.starts_at.map(wall), "endsAt": r.ends_at.map(wall), "updatedAt": local_naive(r.updated_at),
    });
    if admin {
        v["active"] = Value::from(r.active);
        v["createdBy"] = Value::from(r.created_by);
        v["createdAt"] = Value::from(local_naive(r.created_at));
    }
    v
}

fn parse_wall(raw: Option<String>, label: &str) -> AppResult<Option<NaiveDateTime>> {
    let Some(s) = raw
        .map(|s| js::trim(&s).to_string())
        .filter(|s| !s.is_empty())
    else {
        return Ok(None);
    };
    for f in ["%Y-%m-%dT%H:%M", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M"] {
        if let Ok(d) = NaiveDateTime::parse_from_str(&s, f) {
            return Ok(Some(d));
        }
    }
    Err(AppError::bad_input(format!(
        "{label} 형식이 올바르지 않습니다."
    )))
}

/// 링크 — 앱 안 경로("/gatherings")나 http(s) 주소
fn parse_link(raw: Option<&Value>) -> AppResult<Option<String>> {
    if let Some(Value::String(s)) = raw {
        let t = js::trim(s);
        if t.starts_with('/') && !t.starts_with("//") && !t.contains('\\') {
            if t.chars().any(|c| c <= ' ') || t.encode_utf16().count() > 500 {
                return Err(AppError::bad_input("링크 주소가 올바르지 않습니다."));
            }
            return Ok(Some(t.to_string()));
        }
    }
    crate::safe_url::normalize_http_url(raw, "링크 주소", 500)
}

struct NoticeInput {
    kind: String,
    title: String,
    body: Option<String>,
    link_url: Option<String>,
    active: bool,
    starts_at: Option<NaiveDateTime>,
    ends_at: Option<NaiveDateTime>,
}

fn notice_input(b: &body::Json) -> AppResult<NoticeInput> {
    let kind = body::string(b, "kind")?.unwrap_or_default();
    if !KINDS.contains(&kind.as_str()) {
        return Err(AppError::bad_input(
            "종류는 공지·배너·팝업 중 하나여야 합니다.",
        ));
    }
    let title = js::trim(&body::string(b, "title")?.unwrap_or_default()).to_string();
    if title.is_empty() {
        return Err(AppError::bad_input("제목을 입력해 주세요."));
    }
    if title.chars().count() > 100 {
        return Err(AppError::bad_input("제목은 100자 이하여야 합니다."));
    }
    let text = body::string(b, "body")?
        .map(|s| js::trim(&s).to_string())
        .filter(|s| !s.is_empty());
    if text.as_deref().is_some_and(|s| s.chars().count() > 2000) {
        return Err(AppError::bad_input("내용은 2000자 이하여야 합니다."));
    }
    let link_url = parse_link(b.get("linkUrl"))?;
    let active = match b.get("active") {
        None | Some(Value::Null) => true,
        Some(Value::Bool(v)) => *v,
        Some(_) => return Err(AppError::of(ErrorCode::INVALID_INPUT)),
    };
    let starts_at = parse_wall(body::string(b, "startsAt")?, "시작 시각")?;
    let ends_at = parse_wall(body::string(b, "endsAt")?, "끝 시각")?;
    if let (Some(s), Some(e)) = (starts_at, ends_at)
        && e <= s
    {
        return Err(AppError::bad_input(
            "끝 시각은 시작 시각보다 뒤여야 합니다.",
        ));
    }
    Ok(NoticeInput {
        kind,
        title,
        body: text,
        link_url,
        active,
        starts_at,
        ends_at,
    })
}

async fn notice_list(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let (method, uri) = (req.method().clone(), req.uri().clone());
            let p = split(req, false).await?;
            require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
            let rows: Vec<NoticeRow> = sqlx::query_as(concat!(
                "SELECT ",
                notice_cols!(),
                " FROM notices ORDER BY id DESC LIMIT 200"
            ))
            .fetch_all(db(&st)?)
            .await
            .map_err(sql_err)?;
            Ok(ok_json(
                200,
                Some(Value::Array(
                    rows.iter().map(|r| notice_json(r, true)).collect(),
                )),
            ))
        }
        .await,
    )
}

async fn notice_create(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, true).await?;
        let user = require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let i = notice_input(&p.body)?;
        let now = now_ms();
        let row: NoticeRow = sqlx::query_as(concat!(
            "INSERT INTO notices (kind, title, body, link_url, active, starts_at, ends_at, created_by, created_at, updated_at) ",
            "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING ",
            notice_cols!()
        ))
        .bind(&i.kind)
        .bind(&i.title)
        .bind(&i.body)
        .bind(&i.link_url)
        .bind(i.active)
        .bind(i.starts_at)
        .bind(i.ends_at)
        .bind(user.id)
        .bind(now)
        .fetch_one(db(&st)?)
        .await
        .map_err(sql_err)?;
        tracing::info!(target: "AdminManage", "[ADMIN] notice created id={} kind={} by memberId={}", row.id, row.kind, user.id);
        Ok(ok_json(201, Some(notice_json(&row, true))))
    }
    .await)
}

async fn notice_update(
    State(st): State<AppState>,
    Path(raw): Path<String>,
    req: Request,
) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, true).await?;
        let user = require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let id = id_of(&raw)?;
        let i = notice_input(&p.body)?;
        let row: NoticeRow = sqlx::query_as(concat!(
            "UPDATE notices SET kind = $2, title = $3, body = $4, link_url = $5, active = $6, starts_at = $7, ends_at = $8, updated_at = $9 ",
            "WHERE id = $1 RETURNING ",
            notice_cols!()
        ))
        .bind(id)
        .bind(&i.kind)
        .bind(&i.title)
        .bind(&i.body)
        .bind(&i.link_url)
        .bind(i.active)
        .bind(i.starts_at)
        .bind(i.ends_at)
        .bind(now_ms())
        .fetch_optional(db(&st)?)
        .await
        .map_err(sql_err)?
        .ok_or_else(|| AppError::of(ErrorCode::NOT_FOUND))?;
        tracing::info!(target: "AdminManage", "[ADMIN] notice updated id={id} by memberId={}", user.id);
        Ok(ok_json(200, Some(notice_json(&row, true))))
    }
    .await)
}

async fn notice_delete(
    State(st): State<AppState>,
    Path(raw): Path<String>,
    req: Request,
) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        let user = require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let id = id_of(&raw)?;
        let gone = sqlx::query("DELETE FROM notices WHERE id = $1").bind(id).execute(db(&st)?).await.map_err(sql_err)?;
        if gone.rows_affected() == 0 {
            return Err(AppError::of(ErrorCode::NOT_FOUND));
        }
        tracing::info!(target: "AdminManage", "[ADMIN] notice deleted id={id} by memberId={}", user.id);
        Ok(ok_json(200, None))
    }
    .await)
}

/// 공개 — 지금 보여 줄 공지·배너·팝업(켜져 있고 기간 안, 종류별 최신순, 최대 20)
async fn notice_active(State(st): State<AppState>) -> Response {
    reply(async {
        let now = crate::time::wall_clock_now();
        let rows: Vec<NoticeRow> = sqlx::query_as(concat!(
            "SELECT ",
            notice_cols!(),
            " FROM notices WHERE active = true AND (starts_at IS NULL OR starts_at <= $1) AND (ends_at IS NULL OR ends_at > $1) ORDER BY id DESC LIMIT 20"
        ))
        .bind(now)
        .fetch_all(db(&st)?)
        .await
        .map_err(sql_err)?;
        Ok(ok_json(200, Some(Value::Array(rows.iter().map(|r| notice_json(r, false)).collect()))))
    }
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_ip() {
        assert_eq!(mask_ip("203.0.113.42"), "203.0.113.*");
        assert_eq!(mask_ip("2001:db8:1:2:3:4:5:6"), "2001:db8:1:2:****");
    }

    #[test]
    fn finds_target_member() {
        assert_eq!(target_member("GET /api/admin/members/12/detail"), Some(12));
        assert_eq!(target_member("PUT /api/admin/members/7"), Some(7));
        assert_eq!(target_member("GET /api/admin/ops/stats"), None);
    }

    #[test]
    fn link_accepts_paths_and_http() {
        assert_eq!(
            parse_link(Some(&json!("/gatherings"))).unwrap().as_deref(),
            Some("/gatherings")
        );
        assert!(
            parse_link(Some(&json!("//evil.com")))
                .unwrap()
                .as_deref()
                .is_some_and(|v| v.starts_with("https://"))
        );
        assert!(parse_link(Some(&json!("javascript:alert(1)"))).is_err());
        assert_eq!(parse_link(None).unwrap(), None);
    }

    #[test]
    fn parses_wall_clock() {
        assert!(
            parse_wall(Some("2026-12-20T09:00".into()), "x")
                .unwrap()
                .is_some()
        );
        assert!(parse_wall(Some(" ".into()), "x").unwrap().is_none());
        assert!(parse_wall(Some("내일".into()), "x").is_err());
    }
}
