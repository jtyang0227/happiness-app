//! 촬영 문의(R6a) — TS inquiry/inquiry.controller.ts 1:1. 응답은 래퍼 없는 JSON.
//! 등록은 공개(작가 알림 메일·운영 노션·분석 이벤트·실시간 배지), 수신함·읽음·삭제는 수신자 본인·관리자.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{delete, get, post, put};
use chrono::NaiveDateTime;
use serde_json::{Map, Value, json};
use std::collections::HashMap;

use super::{Path, db, empty, ip_of, reply, required_long, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::events;
use crate::java;
use crate::js;
use crate::member::{local_naive, mask_email, now_ms};
use crate::notion::InquiryRecord;
use crate::response::json_response;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/inquiry", post(create))
        .route("/api/inquiry/inbox", get(inbox))
        .route("/api/inquiry/inbox/unread-count", get(unread_count))
        .route("/api/inquiry/{id}/read", put(mark_read))
        .route("/api/inquiry/{id}", delete(remove))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// JS 수 → BIGINT (Prisma BigInt 범위 밖이면 500)
fn big(n: f64) -> AppResult<i64> {
    js::int_to_i64(n).ok_or_else(|| AppError::internal("RangeError: BigInt 범위 밖"))
}

#[derive(sqlx::FromRow)]
struct InquiryRow {
    id: i64,
    budget: Option<String>,
    created_at: NaiveDateTime,
    is_read: bool,
    message: String,
    receiver_member_id: i64,
    sender_email: String,
    sender_name: String,
    shoot_date: Option<String>,
    shoot_type: Option<String>,
    source_series_id: Option<i64>,
}

macro_rules! inquiry_columns {
    () => {
        "id, budget, created_at, is_read, message, receiver_member_id, sender_email, sender_name, shoot_date, shoot_type, source_series_id"
    };
}

fn opt(v: &Option<String>) -> Value {
    v.clone().map_or(Value::Null, Value::from)
}

fn to_response(i: &InquiryRow, title: Option<&String>) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(i.id));
    o.insert("receiverMemberId".into(), Value::from(i.receiver_member_id));
    o.insert("senderName".into(), Value::from(i.sender_name.clone()));
    o.insert("senderEmail".into(), Value::from(i.sender_email.clone()));
    o.insert("shootType".into(), opt(&i.shoot_type));
    o.insert("shootDate".into(), opt(&i.shoot_date));
    o.insert("budget".into(), opt(&i.budget));
    o.insert("message".into(), Value::from(i.message.clone()));
    o.insert("sourceSeriesId".into(), i.source_series_id.map_or(Value::Null, Value::from));
    o.insert("sourceSeriesTitle".into(), title.map_or(Value::Null, |t| Value::from(t.clone())));
    o.insert("isRead".into(), Value::from(i.is_read));
    o.insert("createdAt".into(), Value::from(local_naive(i.created_at)));
    Value::Object(o)
}

/// 공개 폼 남용 막기 — 같은 주소에서 10분에 5번, 작가 한 명에게 가는 알림 메일은 하루 20통(문의는 계속 저장)
const IP_LIMIT: i64 = 5;
const IP_WINDOW_SECONDS: i64 = 600;
const MAIL_PER_ARTIST_DAY: i64 = 20;

/// TS EMAIL_RE `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`
fn email_ok(e: &str) -> bool {
    let mut parts = e.splitn(2, '@');
    let (Some(local), Some(domain)) = (parts.next(), parts.next()) else { return false };
    let clean = |s: &str| !s.chars().any(|c| c == '@' || js::is_space(c));
    if local.is_empty() || !clean(local) || !clean(domain) {
        return false;
    }
    let chars: Vec<char> = domain.chars().collect();
    (1..chars.len().saturating_sub(1)).any(|i| chars[i] == '.')
}

/// TS inquiryProblem — 앞뒤 공백을 뗀 값으로 필수·이메일 형식·길이(칸 길이 = DB 열 길이, 메시지는 공개 폼이라 5000자)
fn inquiry_problem(r: &InquiryRequest) -> Option<String> {
    if blank(&r.sender_name) {
        return Some("보내는 분 이름을 입력해주세요.".into());
    }
    if blank(&r.sender_email) {
        return Some("이메일을 입력해주세요.".into());
    }
    if blank(&r.message) {
        return Some("메시지를 입력해주세요.".into());
    }
    if r.receiver_member_id.is_none() {
        return Some("receiverMemberId는 필수입니다.".into());
    }
    if !email_ok(java::trim(r.sender_email.as_deref().unwrap_or(""))) {
        return Some("이메일 형식이 올바르지 않습니다.".into());
    }
    let fields: [(&Option<String>, &str, usize); 6] = [
        (&r.sender_name, "이름", 50),
        (&r.sender_email, "이메일", 100),
        (&r.shoot_type, "촬영 종류", 20),
        (&r.shoot_date, "희망 날짜", 50),
        (&r.budget, "예산", 100),
        (&r.message, "메시지", 5000),
    ];
    for (v, label, max) in fields {
        if let Some(v) = v {
            if java::trim(v).encode_utf16().count() > max {
                return Some(format!("{label}은(는) {max}자까지 입력할 수 있어요."));
            }
        }
    }
    None
}

struct InquiryRequest {
    receiver_member_id: Option<f64>,
    sender_name: Option<String>,
    sender_email: Option<String>,
    shoot_type: Option<String>,
    shoot_date: Option<String>,
    budget: Option<String>,
    message: Option<String>,
    source_series_id: Option<f64>,
}

fn read_request(b: &Json) -> AppResult<InquiryRequest> {
    Ok(InquiryRequest {
        receiver_member_id: java::json_long(b.get("receiverMemberId"))?,
        sender_name: java::json_string(b.get("senderName"))?,
        sender_email: java::json_string(b.get("senderEmail"))?,
        shoot_type: java::json_string(b.get("shootType"))?,
        shoot_date: java::json_string(b.get("shootDate"))?,
        budget: java::json_string(b.get("budget"))?,
        message: java::json_string(b.get("message"))?,
        source_series_id: java::json_long(b.get("sourceSeriesId"))?,
    })
}

fn blank(s: &Option<String>) -> bool {
    s.as_deref().is_none_or(java::is_blank)
}

fn raw_message(status: u16, message: &str) -> AppError {
    AppError::raw(status, json!({ "message": message }))
}

/// Spring InquiryEmailService.buildHtml — 공개 입력이라 모든 값을 이스케이프
fn build_html(r: &InquiryRequest) -> String {
    let esc = |v: &Option<String>| v.as_deref().map(java::html_escape).unwrap_or_default();
    let or_dash = |v: &Option<String>| v.as_deref().map_or_else(|| "—".to_string(), java::html_escape);
    format!(
        r#"<div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f9f9f9;border-radius:12px;">
  <h2 style="color:#5b6ef5;">✦ 새 촬영 문의</h2>
  <table style="width:100%;border-collapse:collapse;">
    <tr><td style="padding:8px 0;color:#666;width:100px;">보내는 분</td><td style="padding:8px 0;font-weight:700;">{}</td></tr>
    <tr><td style="padding:8px 0;color:#666;">이메일</td><td style="padding:8px 0;">{}</td></tr>
    <tr><td style="padding:8px 0;color:#666;">촬영 종류</td><td style="padding:8px 0;">{}</td></tr>
    <tr><td style="padding:8px 0;color:#666;">희망 날짜</td><td style="padding:8px 0;">{}</td></tr>
    <tr><td style="padding:8px 0;color:#666;">예산</td><td style="padding:8px 0;">{}</td></tr>
  </table>
  <div style="margin-top:16px;padding:16px;background:#fff;border-radius:8px;border-left:3px solid #5b6ef5;">
    <p style="color:#333;line-height:1.7;margin:0;">{}</p>
  </div>
  <p style="color:#999;font-size:12px;margin-top:16px;">Happiness 포트폴리오 갤러리에서 발송된 문의입니다.</p>
</div>
"#,
        esc(&r.sender_name),
        esc(&r.sender_email),
        or_dash(&r.shoot_type),
        or_dash(&r.shoot_date),
        or_dash(&r.budget),
        esc(&r.message).replace('\n', "<br>"),
    )
}

async fn create(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let r = read_request(&p.body)?;
        if let Some(problem) = inquiry_problem(&r) {
            return Err(raw_message(400, &problem));
        }
        if !st.limits.allow(&format!("inquiry:{}", ip_of(&st, &p.headers, p.peer)), IP_LIMIT, IP_WINDOW_SECONDS).await {
            return Err(raw_message(429, "문의를 너무 자주 보냈어요. 10분 뒤에 다시 보내 주세요."));
        }
        let receiver_num = r.receiver_member_id.unwrap_or_default();
        let receiver = big(receiver_num)?;
        let db = db(&st)?;
        let artist: Option<Option<String>> =
            sqlx::query_scalar("SELECT email FROM members WHERE id = $1").bind(receiver).fetch_optional(db).await.map_err(sql_err)?;
        let Some(artist_email) = artist else {
            return Err(raw_message(404, "문의를 받을 작가를 찾을 수 없어요."));
        };
        // 출처 작업은 수신 작가의 시리즈일 때만 기록 — 아니면 조용히 버린다
        let mut source: Option<i64> = None;
        if let Some(sid) = r.source_series_id {
            let sid = big(sid)?;
            let owner: Option<i64> =
                sqlx::query_scalar("SELECT member_id FROM series WHERE id = $1").bind(sid).fetch_optional(db).await.map_err(sql_err)?;
            if owner.is_some() && js::int_to_i64(receiver_num) == owner {
                source = Some(sid);
            }
        }
        let saved: InquiryRow = sqlx::query_as(concat!(
            "INSERT INTO inquiries (receiver_member_id, sender_name, sender_email, shoot_type, shoot_date, budget, message, source_series_id, is_read, created_at) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false, $9) RETURNING ",
            inquiry_columns!()
        ))
        .bind(receiver)
        .bind(java::trim(r.sender_name.as_deref().unwrap_or("")))
        .bind(java::trim(r.sender_email.as_deref().unwrap_or("")))
        .bind(r.shoot_type.as_deref().map(java::trim))
        .bind(r.shoot_date.as_deref().map(java::trim))
        .bind(r.budget.as_deref().map(java::trim))
        .bind(java::trim(r.message.as_deref().unwrap_or("")))
        .bind(source)
        .bind(now_ms())
        .fetch_one(db)
        .await
        .map_err(sql_err)?;

        // 분석 KPI "문의" — 실패해도 문의 접수는 막지 않는다
        if let Err(e) = sqlx::query("INSERT INTO analytics_events (event_type, target_type, target_id, member_id, created_at) VALUES ('INQUIRY_SENT', $1, $2, $3, $4)")
            .bind(if source.is_some() { "SERIES" } else { "PORTFOLIO" })
            .bind(source)
            .bind(receiver)
            .bind(now_ms())
            .execute(db)
            .await
        {
            tracing::warn!(target: "InquiryController", "[Analytics] INQUIRY_SENT 기록 실패 (문의는 저장됨): {e}");
        }

        st.notion.inquiry_created(&InquiryRecord {
            id: saved.id,
            receiver_member_id: saved.receiver_member_id,
            sender_name: saved.sender_name.clone(),
            sender_email: saved.sender_email.clone(),
            shoot_type: saved.shoot_type.clone(),
            shoot_date: saved.shoot_date.clone(),
            budget: saved.budget.clone(),
            message: saved.message.clone(),
            created_at: saved.created_at,
        });
        events::emit(&st, vec![receiver], "badge", json!({ "kind": "inquiry" }));

        // 알림 메일은 작가당 하루 20통까지 — 넘으면 문의는 저장하고 메일만 건너뛴다(공유 메일 한도 보호)
        let today = chrono::Utc::now().format("%Y-%m-%d");
        if st.limits.allow(&format!("inquiry-mail:{receiver}:{today}"), MAIL_PER_ARTIST_DAY, 25 * 60 * 60).await {
            notify(&st, artist_email, &r).await;
        } else {
            tracing::warn!(target: "InquiryController", "[Inquiry] 작가 {receiver}의 오늘 알림 메일 상한({MAIL_PER_ARTIST_DAY}통) — 문의만 저장");
        }
        Ok(json_response(201, &json!({ "message": "문의가 성공적으로 접수되었습니다.", "id": saved.id })))
    }
    .await)
}

async fn notify(st: &AppState, artist_email: Option<String>, r: &InquiryRequest) {
    let host = std::env::var("MAIL_HOST").unwrap_or_default();
    let Some(to) = artist_email.filter(|e| !host.is_empty() && !java::is_blank(e)) else {
        tracing::info!(target: "InquiryController", "Mail not configured or artist email not set — inquiry saved to DB only.");
        return;
    };
    // String(req.senderName).replace(/[\r\n]+/g, ' ')
    let mut name = String::new();
    let mut prev = false;
    for c in r.sender_name.as_deref().unwrap_or("null").chars() {
        if c == '\r' || c == '\n' {
            if !prev {
                name.push(' ');
            }
            prev = true;
        } else {
            name.push(c);
            prev = false;
        }
    }
    let subject = format!("[Happiness] 새 문의가 도착했습니다 — {name}");
    if st.mail.send(&to, &subject, &build_html(r), "Inquiry").await {
        tracing::info!(target: "InquiryController", "Inquiry notification sent to {}", mask_email(&to));
    }
}

/// 수신함 주인 확인 — 본인·관리자가 아니면 본문 없는 403
async fn owner_id(st: &AppState, headers: &HeaderMap, uri: &Uri) -> AppResult<i64> {
    let user = auth::require(st, headers).await?;
    let id = required_long(uri, "memberId")?;
    if id != user.id as f64 && !user.is_admin() {
        return Err(AppError::empty(403));
    }
    big(id)
}

async fn inbox(State(st): State<AppState>, uri: Uri, headers: HeaderMap) -> Response {
    reply(async {
        let id = owner_id(&st, &headers, &uri).await?;
        let db = db(&st)?;
        let rows: Vec<InquiryRow> =
            sqlx::query_as(concat!("SELECT ", inquiry_columns!(), " FROM inquiries WHERE receiver_member_id = $1 ORDER BY created_at DESC, id DESC"))
                .bind(id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        let mut ids: Vec<i64> = rows.iter().filter_map(|r| r.source_series_id).collect();
        ids.sort_unstable();
        ids.dedup();
        let titles: HashMap<i64, String> = if ids.is_empty() {
            HashMap::new()
        } else {
            sqlx::query_as::<_, (i64, String)>("SELECT id, title FROM series WHERE id = ANY($1)")
                .bind(&ids)
                .fetch_all(db)
                .await
                .map_err(sql_err)?
                .into_iter()
                .collect()
        };
        let list: Vec<Value> = rows.iter().map(|r| to_response(r, r.source_series_id.and_then(|s| titles.get(&s)))).collect();
        Ok(json_response(200, &Value::Array(list)))
    }
    .await)
}

async fn unread_count(State(st): State<AppState>, uri: Uri, headers: HeaderMap) -> Response {
    reply(async {
        let id = owner_id(&st, &headers, &uri).await?;
        let n: i64 = sqlx::query_scalar("SELECT count(*) FROM inquiries WHERE receiver_member_id = $1 AND is_read = false")
            .bind(id)
            .fetch_one(db(&st)?)
            .await
            .map_err(sql_err)?;
        Ok(json_response(200, &json!({ "count": n })))
    }
    .await)
}

/// 문의 찾기 + 주인 확인 (없으면 본문 없는 404, 남의 것이면 403)
async fn load(st: &AppState, headers: &HeaderMap, raw_id: &str) -> AppResult<(i64, bool)> {
    let user = auth::require(st, headers).await?;
    let id = parse_id(raw_id)?;
    let row: Option<(i64, bool)> = sqlx::query_as("SELECT receiver_member_id, is_read FROM inquiries WHERE id = $1")
        .bind(id)
        .fetch_optional(db(st)?)
        .await
        .map_err(sql_err)?;
    let Some((receiver, is_read)) = row else { return Err(AppError::empty(404)) };
    if receiver != user.id && !user.is_admin() {
        return Err(AppError::empty(403));
    }
    Ok((receiver, is_read))
}

async fn mark_read(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let (receiver, is_read) = load(&st, &headers, &raw_id).await?;
        if !is_read {
            sqlx::query("UPDATE inquiries SET is_read = true WHERE id = $1").bind(parse_id(&raw_id)?).execute(db(&st)?).await.map_err(sql_err)?;
            events::emit(&st, vec![receiver], "badge", json!({ "kind": "inquiry" }));
        }
        Ok(json_response(200, &json!({ "message": "읽음 처리되었습니다." })))
    }
    .await)
}

async fn remove(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let (receiver, is_read) = load(&st, &headers, &raw_id).await?;
        sqlx::query("DELETE FROM inquiries WHERE id = $1").bind(parse_id(&raw_id)?).execute(db(&st)?).await.map_err(sql_err)?;
        if !is_read {
            events::emit(&st, vec![receiver], "badge", json!({ "kind": "inquiry" }));
        }
        Ok(empty(204))
    }
    .await)
}
