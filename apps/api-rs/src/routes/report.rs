//! 신고(R5c) — TS report/ 1:1. 응답은 전부 래퍼 없는 JSON.
//! 사진·댓글 신고(회원당 10분 5건, Redis `rl:report:*` 공유), 내 신고, 관리자 목록·처리(`/api/admin/reports`, 감사 로그).

use axum::Router;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::routing::{get, post, put};
use chrono::NaiveDateTime;
use serde_json::{Map, Value};
use sqlx::PgPool;

use super::{Path, db, optional_long, prisma_skip, query, reply, require_admin_audited, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::error::{AppError, AppResult};
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::response::json_response;
use crate::safe_url;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/photos/{id}/report", post(photo_report))
        .route("/api/comments/{id}/report", post(comment_report))
        .route("/api/photos/reports/mine", get(mine))
        .route("/api/photos/reports/mine/unread-count", get(unread_count))
        .route("/api/photos/reports/mine/{id}/seen", put(mark_seen))
        .route("/api/admin/reports", get(admin_list))
        .route("/api/admin/reports/{id}", put(admin_update))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn raw(status: u16, v: &Value) -> Response {
    json_response(status, v)
}

#[derive(sqlx::FromRow)]
struct ReportRow {
    id: i64,
    comment_id: Option<i64>,
    created_at: NaiveDateTime,
    detail: Option<String>,
    evidence_url: Option<String>,
    photo_id: i64,
    reason: String,
    reporter_id: i64,
    reporter_seen: bool,
    resolution_note: Option<String>,
    resolved_at: Option<NaiveDateTime>,
    status: String,
}

macro_rules! report_columns {
    () => {
        "id, comment_id, created_at, detail, evidence_url, photo_id, reason, reporter_id, reporter_seen, resolution_note, resolved_at, status"
    };
}

fn opt_str(v: &Option<String>) -> Value {
    v.clone().map_or(Value::Null, Value::from)
}

fn to_response(r: &ReportRow) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(r.id));
    o.insert("photoId".into(), Value::from(r.photo_id));
    o.insert("reason".into(), Value::from(r.reason.clone()));
    o.insert("detail".into(), opt_str(&r.detail));
    o.insert("evidenceUrl".into(), opt_str(&r.evidence_url));
    o.insert("status".into(), Value::from(r.status.clone()));
    o.insert("resolutionNote".into(), opt_str(&r.resolution_note));
    o.insert("reporterSeen".into(), Value::from(r.reporter_seen));
    o.insert("createdAt".into(), Value::from(local_naive(r.created_at)));
    o.insert("resolvedAt".into(), r.resolved_at.map_or(Value::Null, |d| Value::from(local_naive(d))));
    Value::Object(o)
}

const REASONS: [&str; 5] = ["COPYRIGHT", "INAPPROPRIATE", "PRIVACY", "SPAM", "OTHER"];

/// 본문 칸 — `req.x` (없거나 null이면 None)
fn field<'a>(body: &'a Map<String, Value>, k: &str) -> Option<&'a Value> {
    body.get(k).filter(|v| !v.is_null())
}

/// TS validReason — 없으면 400, 글자가 아니면 `toUpperCase` TypeError(500), OTHER면 detail 필수(`detail.trim` — 글자가 아니면 500)
fn valid_reason(body: &Map<String, Value>) -> AppResult<String> {
    let bad = || AppError::status(400, "reason 은 COPYRIGHT / INAPPROPRIATE / PRIVACY / SPAM / OTHER 중 하나여야 합니다.");
    let reason = match field(body, "reason") {
        None => return Err(bad()),
        Some(Value::String(s)) => s.to_uppercase(),
        Some(_) => return Err(AppError::internal("TypeError: req.reason.toUpperCase is not a function")),
    };
    if !REASONS.contains(&reason.as_str()) {
        return Err(bad());
    }
    if reason == "OTHER" {
        let empty = match field(body, "detail") {
            None => true,
            Some(Value::String(s)) => js::trim(s).is_empty(),
            Some(_) => return Err(AppError::internal("TypeError: req.detail.trim is not a function")),
        };
        if empty {
            return Err(AppError::status(400, "reason 이 OTHER 일 때는 detail 을 반드시 입력해야 합니다."));
        }
    }
    Ok(reason)
}

/// Prisma 글자 칸 — 없거나 null이면 null, 글자가 아니면 검증 오류(500)
fn text_field(body: &Map<String, Value>, k: &str) -> AppResult<Option<String>> {
    match field(body, k) {
        None => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.clone())),
        Some(_) => Err(AppError::internal(format!("Prisma 검증 오류: {k}는 String이어야 합니다"))),
    }
}

async fn check_rate(st: &AppState, member_id: i64) -> AppResult<()> {
    if !st.limits.allow(&format!("report:{member_id}"), 5, 600).await {
        return Err(AppError::status(429, "너무 많은 신고를 제출했습니다. 10분 후에 다시 시도해주세요."));
    }
    Ok(())
}

async fn insert(
    db: &PgPool,
    photo_id: i64,
    comment_id: Option<i64>,
    reporter_id: i64,
    reason: &str,
    detail: Option<String>,
    evidence_url: Option<String>,
) -> AppResult<ReportRow> {
    sqlx::query_as(concat!(
        "INSERT INTO reports (photo_id, comment_id, reporter_id, reason, detail, evidence_url, status, reporter_seen, created_at) \
         VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', false, $7) RETURNING ",
        report_columns!()
    ))
    .bind(photo_id)
    .bind(comment_id)
    .bind(reporter_id)
    .bind(reason)
    .bind(detail)
    .bind(evidence_url)
    .bind(now_ms())
    .fetch_one(db)
    .await
    .map_err(sql_err)
}

async fn photo_report(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let photo_id = parse_id(&raw_id)?;
        let reason = valid_reason(&p.body)?;
        // 횟수 제한에 세기 전에 — 화면에서 링크로 열린다(TS normalizeHttpUrl, 12-12 master)
        let evidence = safe_url::normalize_http_url(field(&p.body, "evidenceUrl"), "증거 링크", 500)?;
        let db = db(&st)?;
        let exists: bool =
            sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM photos WHERE id = $1)").bind(photo_id).fetch_one(db).await.map_err(sql_err)?;
        if !exists {
            return Err(AppError::status(404, "사진을 찾을 수 없습니다."));
        }
        check_rate(&st, user.id).await?;
        let detail = text_field(&p.body, "detail")?;
        let saved = insert(db, photo_id, None, user.id, &reason, detail, evidence).await?;
        tracing::info!(target: "ReportService", "[ADMIN] 신고 접수 — reportId={} photoId={photo_id} reporterId={} reason={reason}", saved.id, user.id);
        Ok(raw(201, &to_response(&saved)))
    }
    .await)
}

/// 댓글 신고 — 사진 id는 댓글의 사진, evidenceUrl은 저장하지 않는다(Spring과 같음)
async fn comment_report(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let comment_id = parse_id(&raw_id)?;
        let reason = valid_reason(&p.body)?;
        let db = db(&st)?;
        let c: Option<(i64, i64, i64)> = sqlx::query_as("SELECT id, photo_id, member_id FROM comments WHERE id = $1")
            .bind(comment_id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
        let Some((cid, photo_id, author)) = c else {
            return Err(AppError::status(404, "댓글을 찾을 수 없습니다."));
        };
        if author == user.id {
            return Err(AppError::status(400, "본인 댓글은 신고할 수 없습니다."));
        }
        check_rate(&st, user.id).await?;
        let detail = text_field(&p.body, "detail")?;
        let saved = insert(db, photo_id, Some(cid), user.id, &reason, detail, None).await?;
        tracing::info!(target: "ReportService", "[ADMIN] 댓글 신고 접수 — reportId={} commentId={comment_id} reporterId={} reason={reason}", saved.id, user.id);
        Ok(raw(201, &to_response(&saved)))
    }
    .await)
}

async fn mine(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let rows: Vec<ReportRow> =
            sqlx::query_as(concat!("SELECT ", report_columns!(), " FROM reports WHERE reporter_id = $1 ORDER BY created_at DESC, id DESC"))
                .bind(user.id)
                .fetch_all(db(&st)?)
                .await
                .map_err(sql_err)?;
        Ok(raw(200, &Value::Array(rows.iter().map(to_response).collect())))
    }
    .await)
}

async fn unread_count(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let n: i64 = sqlx::query_scalar("SELECT count(*) FROM reports WHERE reporter_id = $1 AND status <> 'PENDING' AND reporter_seen = false")
            .bind(user.id)
            .fetch_one(db(&st)?)
            .await
            .map_err(sql_err)?;
        let mut o = Map::new();
        o.insert("count".into(), Value::from(n));
        Ok(raw(200, &Value::Object(o)))
    }
    .await)
}

async fn mark_seen(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        let found: Option<i64> = sqlx::query_scalar("SELECT id FROM reports WHERE id = $1 AND reporter_id = $2 LIMIT 1")
            .bind(id)
            .bind(user.id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
        let Some(found) = found else { return Err(AppError::status(404, "신고를 찾을 수 없습니다.")) };
        sqlx::query("UPDATE reports SET reporter_seen = true WHERE id = $1").bind(found).execute(db).await.map_err(sql_err)?;
        let mut o = Map::new();
        o.insert("message".into(), Value::from("확인 처리되었습니다."));
        Ok(raw(200, &Value::Object(o)))
    }
    .await)
}

// ---------- 관리자 ----------

/// TS toAdmin — 사진·신고자·댓글을 한 번씩 모아 읽는다
async fn to_admin(db: &PgPool, rows: &[ReportRow]) -> AppResult<Vec<Value>> {
    let photo_ids: Vec<i64> = rows.iter().map(|r| r.photo_id).collect();
    let member_ids: Vec<i64> = rows.iter().map(|r| r.reporter_id).collect();
    let comment_ids: Vec<i64> = rows.iter().filter_map(|r| r.comment_id).collect();
    let photos: Vec<(i64, String, Option<String>)> = sqlx::query_as("SELECT id, title, thumbnail_url FROM photos WHERE id = ANY($1)")
        .bind(&photo_ids)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let members: Vec<(i64, String, String)> = sqlx::query_as("SELECT id, name, email FROM members WHERE id = ANY($1)")
        .bind(&member_ids)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let comments: Vec<(i64, String, String)> = sqlx::query_as("SELECT id, content, member_name FROM comments WHERE id = ANY($1)")
        .bind(&comment_ids)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let photo: std::collections::HashMap<i64, &(i64, String, Option<String>)> = photos.iter().map(|x| (x.0, x)).collect();
    let member: std::collections::HashMap<i64, &(i64, String, String)> = members.iter().map(|x| (x.0, x)).collect();
    let comment: std::collections::HashMap<i64, &(i64, String, String)> = comments.iter().map(|x| (x.0, x)).collect();
    Ok(rows
        .iter()
        .map(|r| {
            let p = photo.get(&r.photo_id);
            let m = member.get(&r.reporter_id);
            let c = r.comment_id.and_then(|id| comment.get(&id));
            let mut ph = Map::new();
            ph.insert("id".into(), Value::from(r.photo_id));
            ph.insert("title".into(), Value::from(p.map_or("(사진 없음)".to_string(), |p| p.1.clone())));
            ph.insert("thumbnailUrl".into(), p.and_then(|p| p.2.clone()).map_or(Value::Null, Value::from));
            let mut o = Map::new();
            o.insert("id".into(), Value::from(r.id));
            o.insert("photo".into(), Value::Object(ph));
            o.insert("reason".into(), Value::from(r.reason.clone()));
            o.insert("detail".into(), opt_str(&r.detail));
            o.insert("evidenceUrl".into(), opt_str(&r.evidence_url));
            o.insert("reporterName".into(), Value::from(m.map_or("(알 수 없음)".to_string(), |m| m.1.clone())));
            o.insert("reporterEmail".into(), Value::from(m.map_or(String::new(), |m| m.2.clone())));
            o.insert("reportedAt".into(), Value::from(local_naive(r.created_at)));
            o.insert("status".into(), Value::from(r.status.clone()));
            o.insert("resolutionNote".into(), opt_str(&r.resolution_note));
            o.insert("commentId".into(), r.comment_id.map_or(Value::Null, Value::from));
            o.insert("commentContent".into(), c.map_or(Value::Null, |c| Value::from(c.1.clone())));
            o.insert("commentAuthorName".into(), c.map_or(Value::Null, |c| Value::from(c.2.clone())));
            Value::Object(o)
        })
        .collect())
}

fn unsorted() -> Value {
    let mut o = Map::new();
    o.insert("empty".into(), Value::Bool(true));
    o.insert("sorted".into(), Value::Bool(false));
    o.insert("unsorted".into(), Value::Bool(true));
    Value::Object(o)
}

/// TS springPage — Spring Data PageImpl을 Jackson이 쓴 모양(키 순서까지)
pub(crate) fn spring_page(content: Vec<Value>, page: f64, size: f64, total: i64) -> Value {
    let total_pages = (total as f64 / size).ceil();
    let n = content.len();
    let mut pageable = Map::new();
    pageable.insert("pageNumber".into(), js::num(page));
    pageable.insert("pageSize".into(), js::num(size));
    pageable.insert("sort".into(), unsorted());
    pageable.insert("offset".into(), js::num(page * size));
    pageable.insert("paged".into(), Value::Bool(true));
    pageable.insert("unpaged".into(), Value::Bool(false));
    let mut o = Map::new();
    o.insert("content".into(), Value::Array(content));
    o.insert("pageable".into(), Value::Object(pageable));
    o.insert("totalPages".into(), js::num(total_pages));
    o.insert("totalElements".into(), Value::from(total));
    o.insert("last".into(), Value::Bool(page + 1.0 >= total_pages));
    o.insert("size".into(), js::num(size));
    o.insert("number".into(), js::num(page));
    o.insert("sort".into(), unsorted());
    o.insert("numberOfElements".into(), Value::from(n));
    o.insert("first".into(), Value::Bool(page == 0.0));
    o.insert("empty".into(), Value::Bool(n == 0));
    Value::Object(o)
}

/// TS pageRequest — 음수 page·1 미만 size는 400 C002(Spring 문구)
pub(crate) fn page_request(page: f64, size: f64) -> AppResult<()> {
    if page < 0.0 {
        return Err(AppError::bad_input("Page index must not be less than zero"));
    }
    if size < 1.0 {
        return Err(AppError::bad_input("Page size must not be less than one"));
    }
    Ok(())
}

async fn admin_list(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let status = query(&uri, "status");
        let page = optional_long(&uri, "page", 0.0)?;
        let size = optional_long(&uri, "size", 20.0)?;
        page_request(page, size)?;
        let filter = status.filter(|s| !js::trim(s).is_empty()).map(|s| s.to_uppercase()).filter(|s| s != "ALL");
        // Prisma findMany는 skip·take 모두 64비트로 바꾼 뒤 아래 32비트만 쓴다
        let (skip, take) = (prisma_skip(page * size)?, prisma_skip(size)?);
        let db = db(&st)?;
        let rows: Vec<ReportRow> = sqlx::query_as(concat!(
            "SELECT ",
            report_columns!(),
            " FROM reports WHERE ($1::text IS NULL OR status = $1) ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3"
        ))
        .bind(&filter)
        .bind(take)
        .bind(skip)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let total: i64 = sqlx::query_scalar("SELECT count(*) FROM reports WHERE ($1::text IS NULL OR status = $1)")
            .bind(&filter)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        let content = to_admin(db, &rows).await?;
        Ok(raw(200, &spring_page(content, page, size, total)))
    }
    .await)
}

async fn admin_update(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, true).await?;
        let user = require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        let found: Option<i64> =
            sqlx::query_scalar("SELECT id FROM reports WHERE id = $1").bind(id).fetch_optional(db).await.map_err(sql_err)?;
        let Some(found) = found else { return Err(AppError::status(404, "신고를 찾을 수 없습니다.")) };
        let status = match p.body.get("status") {
            Some(Value::String(s)) if s == "RESOLVED" || s == "DISMISSED" => s.clone(),
            _ => return Err(AppError::status(400, "status 는 RESOLVED 또는 DISMISSED 여야 합니다.")),
        };
        let note = text_field(&p.body, "resolutionNote")?;
        let saved: ReportRow = sqlx::query_as(concat!(
            "UPDATE reports SET status = $1, resolution_note = $2, resolved_at = $3 WHERE id = $4 RETURNING ",
            report_columns!()
        ))
        .bind(&status)
        .bind(note)
        .bind(now_ms())
        .bind(found)
        .fetch_one(db)
        .await
        .map_err(sql_err)?;
        tracing::info!(target: "ReportService", "[ADMIN] 신고 처리 — reportId={id} status={status} by {}", user.email);
        let mut list = to_admin(db, std::slice::from_ref(&saved)).await?;
        Ok(raw(200, &list.pop().unwrap_or(Value::Null)))
    }
    .await)
}
