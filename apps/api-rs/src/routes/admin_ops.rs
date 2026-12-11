//! 운영 화면 — TS admin-ops.controller.ts(`/api/admin/ops/**`, WM·SA, 감사 로그).
//! 숫자 12개와 문의·예약·모임 목록. 고객 연락처는 가려서 보낸다(원문 열람 기능은 없다).

use std::collections::HashMap;

use axum::Router;
use axum::extract::{Request, State};
use axum::http::Uri;
use axum::response::Response;
use axum::routing::get;
use chrono::{NaiveDate, NaiveDateTime};
use serde_json::{Value, json};
use sqlx::PgPool;

use super::analytics::since;
use super::booking::local_date;
use super::{db, ok_json, prisma_skip, query_all, reply, require_admin_audited, split};
use crate::AppState;
use crate::error::{AppError, AppResult};
use crate::js;
use crate::member::{local_naive, mask_email, mask_tel};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/admin/ops/stats", get(stats))
        .route("/api/admin/ops/inquiries", get(inquiries))
        .route("/api/admin/ops/bookings", get(bookings))
        .route("/api/admin/ops/gatherings", get(gatherings))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// TS `paging` — `Number.parseInt(page ?? '0', 10) || 0`(배열이면 쉼표로 이은 글자), 0 이상 / size 1~100, 0·NaN이면 20
struct Paging {
    p: f64,
    s: f64,
    skip: i64,
    take: i64,
}

fn paging(uri: &Uri) -> AppResult<Paging> {
    let read = |name: &str, dflt: &str| {
        let vals = query_all(uri, name);
        let n = if vals.is_empty() { js::parse_int10(dflt) } else { js::parse_int10(&vals.join(",")) };
        // JS `x || d` — NaN과 0은 거짓
        if n.is_nan() || n == 0.0 { None } else { Some(n) }
    };
    let p = read("page", "0").unwrap_or(0.0).max(0.0);
    let s = read("size", "20").unwrap_or(20.0).max(1.0).min(100.0);
    // Prisma findMany는 skip·take를 64비트로 바꾼 뒤 아래 32비트만 쓴다
    Ok(Paging { p, s, skip: prisma_skip(p * s)?, take: prisma_skip(s)? })
}

/// `where = status ? { status } : {}` — 빈 글자는 거르지 않음, 같은 이름이 둘 이상이면 Prisma가 배열을 거절(500)
fn status_filter(uri: &Uri) -> AppResult<Option<String>> {
    let vals = query_all(uri, "status");
    match vals.as_slice() {
        [] => Ok(None),
        [v] if v.is_empty() => Ok(None),
        [v] => Ok(Some(v.clone())),
        _ => Err(AppError::internal("PrismaClientValidationError: status에 배열")),
    }
}

/// 회원 id → 이름(없는 회원은 빠짐)
async fn member_names(db: &PgPool, ids: Vec<i64>) -> AppResult<HashMap<i64, String>> {
    let mut uniq = ids;
    uniq.sort_unstable();
    uniq.dedup();
    if uniq.is_empty() {
        return Ok(HashMap::new());
    }
    let rows: Vec<(i64, String)> =
        sqlx::query_as("SELECT id, name FROM members WHERE id = ANY($1)").bind(&uniq).fetch_all(db).await.map_err(sql_err)?;
    Ok(rows.into_iter().collect())
}

fn page_body(content: Vec<Value>, pg: &Paging, total: i64) -> Value {
    json!({ "content": content, "page": js::num(pg.p), "size": js::num(pg.s), "total": total })
}

// ── 숫자 ───────────────────────────────────────────────────────────

async fn stats(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let week_ago = since(7)?;
        let row: (i64, i64, i64, i64, i64, i64, i64, i64, i64, i64, i64, i64) = sqlx::query_as(concat!(
            "SELECT (SELECT count(*) FROM members), ",
            "(SELECT count(*) FROM members WHERE created_at >= $1::timestamp), ",
            "(SELECT count(*) FROM members WHERE status = 'SUSPENDED'), ",
            "(SELECT count(*) FROM photos), ",
            "(SELECT count(*) FROM photos WHERE created_at >= $1::timestamp), ",
            "(SELECT count(*) FROM inquiries), ",
            "(SELECT count(*) FROM inquiries WHERE is_read = false), ",
            "(SELECT count(*) FROM bookings), ",
            "(SELECT count(*) FROM bookings WHERE status = 'REQUESTED'), ",
            "(SELECT count(*) FROM gatherings), ",
            "(SELECT count(*) FROM gatherings WHERE status = 'RECRUITING'), ",
            "(SELECT count(*) FROM reports WHERE status = 'PENDING')"
        ))
        .bind(&week_ago)
        .fetch_one(db(&st)?)
        .await
        .map_err(sql_err)?;
        Ok(ok_json(
            200,
            Some(json!({
                "members": row.0,
                "newMembers": row.1,
                "suspended": row.2,
                "photos": row.3,
                "newPhotos": row.4,
                "inquiries": row.5,
                "unreadInquiries": row.6,
                "bookings": row.7,
                "requestedBookings": row.8,
                "gatherings": row.9,
                "recruiting": row.10,
                "pendingReports": row.11,
            })),
        ))
    }
    .await)
}

// ── 문의 ───────────────────────────────────────────────────────────

#[derive(sqlx::FromRow)]
struct InquiryRow {
    id: i64,
    receiver_member_id: i64,
    sender_name: String,
    sender_email: String,
    shoot_type: Option<String>,
    shoot_date: Option<String>,
    budget: Option<String>,
    message: String,
    is_read: bool,
    created_at: NaiveDateTime,
}

async fn inquiries(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        let user = require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let pg = paging(&uri)?;
        let db = db(&st)?;
        let total: i64 = sqlx::query_scalar("SELECT count(*) FROM inquiries").fetch_one(db).await.map_err(sql_err)?;
        let rows: Vec<InquiryRow> = sqlx::query_as(concat!(
            "SELECT id, receiver_member_id, sender_name, sender_email, shoot_type, shoot_date, budget, message, is_read, created_at ",
            "FROM inquiries ORDER BY created_at DESC LIMIT $1 OFFSET $2"
        ))
        .bind(pg.take)
        .bind(pg.skip)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let names = member_names(db, rows.iter().map(|r| r.receiver_member_id).collect()).await?;
        tracing::info!(target: "AdminOps", "[ADMIN] inquiries viewed page={} by memberId={}", js::num(pg.p), user.id);
        let content = rows
            .iter()
            .map(|r| {
                json!({
                    "id": r.id,
                    "receiverMemberId": r.receiver_member_id,
                    "receiverName": names.get(&r.receiver_member_id),
                    "senderName": r.sender_name,
                    "senderEmail": mask_email(&r.sender_email),
                    "shootType": r.shoot_type,
                    "shootDate": r.shoot_date,
                    "budget": r.budget,
                    "message": r.message,
                    "isRead": r.is_read,
                    "createdAt": local_naive(r.created_at),
                })
            })
            .collect();
        Ok(ok_json(200, Some(page_body(content, &pg, total))))
    }
    .await)
}

// ── 예약 ───────────────────────────────────────────────────────────

#[derive(sqlx::FromRow)]
struct BookingRow {
    id: i64,
    member_id: i64,
    client_name: String,
    client_phone: Option<String>,
    client_email: Option<String>,
    shoot_date: NaiveDate,
    shoot_time: Option<String>,
    shoot_type: Option<String>,
    status: Option<String>,
    created_at: NaiveDateTime,
}

async fn bookings(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        let user = require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let pg = paging(&uri)?;
        let status = status_filter(&uri)?;
        let db = db(&st)?;
        let total: i64 = sqlx::query_scalar("SELECT count(*) FROM bookings WHERE ($1::text IS NULL OR status = $1)")
            .bind(&status)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        let rows: Vec<BookingRow> = sqlx::query_as(concat!(
            "SELECT id, member_id, client_name, client_phone, client_email, shoot_date, shoot_time, shoot_type, status, created_at ",
            "FROM bookings WHERE ($1::text IS NULL OR status = $1) ORDER BY created_at DESC LIMIT $2 OFFSET $3"
        ))
        .bind(&status)
        .bind(pg.take)
        .bind(pg.skip)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let names = member_names(db, rows.iter().map(|r| r.member_id).collect()).await?;
        tracing::info!(target: "AdminOps", "[ADMIN] bookings viewed page={} by memberId={}", js::num(pg.p), user.id);
        let content = rows
            .iter()
            .map(|r| {
                json!({
                    "id": r.id,
                    "memberId": r.member_id,
                    "photographerName": names.get(&r.member_id),
                    "clientName": r.client_name,
                    "clientPhone": r.client_phone.as_deref().map(mask_tel),
                    "clientEmail": r.client_email.as_deref().map(mask_email),
                    "shootDate": local_date(r.shoot_date),
                    "shootTime": r.shoot_time,
                    "shootType": r.shoot_type,
                    "status": r.status,
                    "createdAt": local_naive(r.created_at),
                })
            })
            .collect();
        Ok(ok_json(200, Some(page_body(content, &pg, total))))
    }
    .await)
}

// ── 모임 ───────────────────────────────────────────────────────────

#[derive(sqlx::FromRow)]
struct GatheringRow {
    id: i64,
    title: String,
    category: Option<String>,
    location: String,
    status: String,
    start_date_time: NaiveDateTime,
    max_participants: i32,
    created_by: i64,
    created_at: NaiveDateTime,
}

async fn gatherings(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let (method, uri) = (req.method().clone(), req.uri().clone());
        let p = split(req, false).await?;
        require_admin_audited(&st, &method, &uri, &p.headers, p.peer).await?;
        let pg = paging(&uri)?;
        let status = status_filter(&uri)?;
        let db = db(&st)?;
        let total: i64 = sqlx::query_scalar("SELECT count(*) FROM gatherings WHERE ($1::text IS NULL OR status = $1)")
            .bind(&status)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        let rows: Vec<GatheringRow> = sqlx::query_as(concat!(
            "SELECT id, title, category, location, status, start_date_time, max_participants, created_by, created_at ",
            "FROM gatherings WHERE ($1::text IS NULL OR status = $1) ORDER BY start_date_time DESC LIMIT $2 OFFSET $3"
        ))
        .bind(&status)
        .bind(pg.take)
        .bind(pg.skip)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let names = member_names(db, rows.iter().map(|r| r.created_by).collect()).await?;
        let ids: Vec<i64> = rows.iter().map(|r| r.id).collect();
        let counts: HashMap<i64, i64> = if ids.is_empty() {
            HashMap::new()
        } else {
            let list: Vec<(i64, i64)> = sqlx::query_as(
                "SELECT gathering_id, count(*) FROM gathering_participants WHERE gathering_id = ANY($1) AND status = 'PARTICIPATING' GROUP BY gathering_id",
            )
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
                    "id": r.id,
                    "title": r.title,
                    "category": r.category,
                    "location": r.location,
                    "status": r.status,
                    "startDateTime": local_naive(r.start_date_time),
                    "maxParticipants": r.max_participants,
                    "participantCount": counts.get(&r.id).copied().unwrap_or(0),
                    "createdBy": r.created_by,
                    "creatorName": names.get(&r.created_by),
                    "createdAt": local_naive(r.created_at),
                })
            })
            .collect();
        Ok(ok_json(200, Some(page_body(content, &pg, total))))
    }
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pg(q: &str) -> (f64, f64, i64, i64) {
        let uri: Uri = format!("/x?{q}").parse().unwrap();
        let p = paging(&uri).unwrap();
        (p.p, p.s, p.skip, p.take)
    }

    #[test]
    fn paging_like_ts() {
        assert_eq!(pg(""), (0.0, 20.0, 0, 20));
        assert_eq!(pg("page=2&size=10"), (2.0, 10.0, 20, 10));
        assert_eq!(pg("size=0"), (0.0, 20.0, 0, 20)); // 0 || 20
        assert_eq!(pg("size=-3&page=-1"), (0.0, 1.0, 0, 1));
        assert_eq!(pg("size=500"), (0.0, 100.0, 0, 100));
        assert_eq!(pg("page=1&page=9&size=3x"), (1.0, 3.0, 3, 3)); // "1,9" → 1
        assert_eq!(pg("page=abc"), (0.0, 20.0, 0, 20));
    }
}
