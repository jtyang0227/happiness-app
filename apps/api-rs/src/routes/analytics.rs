//! 분석(R6d) — TS analytics/analytics.controller.ts 1:1. `track`만 공개(방문 기록), 나머지 5개는 로그인 + 본인·관리자.
//! 응답은 래퍼 없는 JSON. 기간(daysAgo)은 TS처럼 JS Date를 Prisma adapter-pg 글자("YYYY-MM-DD HH:MM:SS.mmm")로 PG에 보낸다 —
//! JS Date 범위 밖이면 500, 0년 이하는 PG가 글자를 못 읽어 500(TS와 같다).

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{get, post};
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};

use super::{db, empty, int_param, query, reply, required_long, split};
use crate::AppState;
use crate::auth::{self, AuthUser};
use crate::error::{AppError, AppResult};
use crate::java;
use crate::js;
use crate::member::now_ms;
use crate::response::json_response;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/analytics/track", post(track))
        .route("/api/analytics/summary", get(summary))
        .route("/api/analytics/daily", get(daily))
        .route("/api/analytics/top-photos", get(top_photos))
        .route("/api/analytics/top-works", get(top_works))
        .route("/api/analytics/genre-distribution", get(genres))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// JS 수 → BIGINT (Prisma BigInt 범위 밖이면 500)
fn big(n: f64) -> AppResult<i64> {
    js::int_to_i64(n).ok_or_else(|| AppError::internal("RangeError: BigInt 범위 밖"))
}

fn verify(user: &AuthUser, member_id: f64) -> AppResult<()> {
    if member_id != user.id as f64 && !user.is_admin() {
        return Err(AppError::status(403, "접근 권한이 없습니다"));
    }
    Ok(())
}

// ---------- 기간: daysAgo → PG 글자 ----------

/// 1970-01-01부터 날 수 → (연, 월, 일) (Howard Hinnant civil_from_days)
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    (y, m as u32, d as u32)
}

/// Prisma adapter-pg formatDateTime — getUTC* 값, 연도는 String(n).padStart(4, '0'), 밀리초가 0이면 생략
fn format_date_time(ms: i64) -> String {
    let (y, m, d) = civil_from_days(ms.div_euclid(86_400_000));
    let rem = ms.rem_euclid(86_400_000);
    let year = y.to_string();
    let year = if year.len() < 4 { format!("{}{year}", "0".repeat(4 - year.len())) } else { year };
    let mut out = format!("{year}-{m:02}-{d:02} {:02}:{:02}:{:02}", rem / 3_600_000, rem / 60_000 % 60, rem / 1000 % 60);
    if rem % 1000 != 0 {
        out.push_str(&format!(".{:03}", rem % 1000));
    }
    out
}

/// TS daysAgo(days) — `new Date(Date.now() - days * 86400000)`. JS Date 범위(±8.64e15ms) 밖이면 Invalid Date → 500
pub(super) fn since(days: i64) -> AppResult<String> {
    let t = i128::from(chrono::Utc::now().timestamp_millis()) - i128::from(days) * 86_400_000;
    if t.abs() > 8_640_000_000_000_000 {
        return Err(AppError::internal("Invalid Date"));
    }
    Ok(format_date_time(t as i64))
}

/// JS Math.round — .5는 +∞ 쪽
fn js_round(x: f64) -> f64 {
    let f = x.floor();
    if x - f >= 0.5 { f + 1.0 } else { f }
}

/// Spring calcChange — 소수 둘째 자리 반올림, 이전 0이면 100/0
fn calc_change(cur: i64, prev: i64) -> f64 {
    if prev == 0 {
        return if cur > 0 { 100.0 } else { 0.0 };
    }
    js_round(((cur - prev) as f64 / prev as f64) * 10000.0) / 100.0
}

// ---------- track (공개) ----------

const TRACK_LIMIT: i64 = 60;

/// 방문자 토큰별 (횟수, 시작 초) — TS처럼 이 프로세스 안에서만. 60초가 지난 칸은 없는 칸과 같아 가끔 비운다
static RATE: LazyLock<Mutex<HashMap<String, (i64, i64)>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn check_rate(token: &str) -> AppResult<()> {
    let now_sec = chrono::Utc::now().timestamp_millis().div_euclid(1000);
    let mut m = RATE.lock().unwrap_or_else(|e| e.into_inner());
    if m.len() > 10_000 {
        m.retain(|_, (_, start)| now_sec - *start <= 60);
    }
    let st = match m.get(token) {
        Some(&(count, start)) if now_sec - start <= 60 => (count + 1, start),
        _ => (1, now_sec),
    };
    m.insert(token.to_string(), st);
    if st.0 > TRACK_LIMIT {
        return Err(AppError::status(429, "너무 많은 요청입니다. 잠시 후 다시 시도해주세요."));
    }
    Ok(())
}

async fn track(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let b = &p.body;
        let event_type = java::json_string(b.get("eventType"))?;
        let target_type = java::json_string(b.get("targetType"))?;
        let target_id = java::json_long(b.get("targetId"))?;
        let member_id = java::json_long(b.get("memberId"))?;
        let visitor = java::json_string(b.get("visitorToken"))?;
        let (Some(member_id), Some(event_type)) = (member_id, event_type) else { return Ok(empty(200)) };
        if java::is_blank(&event_type) {
            return Ok(empty(200));
        }
        let db = db(&st)?;
        // 작업·사진 조회는 실제 작가에게만 기록 — 남의 조회수 부풀리기 차단
        let owner_sql = match target_type.as_deref() {
            Some("SERIES") => Some("SELECT member_id FROM series WHERE id = $1"),
            Some("PHOTO") => Some("SELECT member_id FROM photos WHERE id = $1"),
            _ => None,
        };
        if let Some(sql) = owner_sql {
            let owner: Option<i64> = match target_id {
                None => None,
                Some(t) => sqlx::query_scalar(sql).bind(big(t)?).fetch_optional(db).await.map_err(sql_err)?,
            };
            if owner.is_none_or(|o| o as f64 != member_id) {
                return Ok(empty(200));
            }
        }
        if let Some(v) = &visitor {
            check_rate(v)?;
        }
        let target = target_id.map(big).transpose()?;
        sqlx::query(
            "INSERT INTO analytics_events (event_type, target_type, target_id, member_id, visitor_token, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(&event_type)
        .bind(&target_type)
        .bind(target)
        .bind(big(member_id)?)
        .bind(&visitor)
        .bind(now_ms())
        .execute(db)
        .await
        .map_err(|e| {
            tracing::warn!("Failed to track analytics event: {e}");
            AppError::internal("Transaction silently rolled back because it has been marked as rollback-only")
        })?;
        Ok(empty(200))
    }
    .await)
}

// ---------- 본인·관리자 ----------

async fn count_since(db: &sqlx::PgPool, member: i64, event: &str, since: &str) -> AppResult<i64> {
    sqlx::query_scalar("SELECT COUNT(*) FROM analytics_events WHERE member_id = $1 AND event_type = $2 AND created_at >= $3::timestamp")
        .bind(member)
        .bind(event)
        .bind(since)
        .fetch_one(db)
        .await
        .map_err(sql_err)
}

async fn summary(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let member_id = required_long(&uri, "memberId")?;
        let period = int_param(&uri, "period", 7)?;
        verify(&user, member_id)?;
        let id = big(member_id)?;
        let cur = since(period)?;
        let prev = since(period * 2)?;
        let db = db(&st)?;
        let pv = count_since(db, id, "PORTFOLIO_VIEW", &cur).await?;
        let pv2 = count_since(db, id, "PORTFOLIO_VIEW", &prev).await? - pv;
        let phv = count_since(db, id, "PHOTO_VIEW", &cur).await?;
        let phv2 = count_since(db, id, "PHOTO_VIEW", &prev).await? - phv;
        let iq = count_since(db, id, "INQUIRY_SENT", &cur).await?;
        let iq2 = count_since(db, id, "INQUIRY_SENT", &prev).await? - iq;
        let (likes, saves): (i64, i64) = sqlx::query_as(
            "SELECT COALESCE(SUM(likes_count), 0)::bigint, COALESCE(SUM(saves_count), 0)::bigint FROM photos WHERE member_id = $1",
        )
        .bind(id)
        .fetch_one(db)
        .await
        .map_err(sql_err)?;
        let mut o = Map::new();
        let mut put = |k: &str, v: Value| {
            o.insert(k.into(), v);
        };
        put("portfolioViews", pv.into());
        put("portfolioViewsPrev", pv2.into());
        put("portfolioViewsChange", js::num(calc_change(pv, pv2)));
        put("photoViews", phv.into());
        put("photoViewsPrev", phv2.into());
        put("photoViewsChange", js::num(calc_change(phv, phv2)));
        put("totalLikes", likes.into());
        put("totalLikesPrev", 0.into());
        put("totalLikesChange", 0.into());
        put("totalSaves", saves.into());
        put("totalSavesPrev", 0.into());
        put("totalSavesChange", 0.into());
        put("inquiryCount", iq.into());
        put("inquiryCountPrev", iq2.into());
        put("inquiryCountChange", js::num(calc_change(iq, iq2)));
        put("period", period.into());
        Ok(json_response(200, &Value::Object(o)))
    }
    .await)
}

async fn daily(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let member_id = required_long(&uri, "memberId")?;
        let period = int_param(&uri, "period", 30)?;
        verify(&user, member_id)?;
        let id = big(member_id)?;
        let since = since(period)?;
        let rows: Vec<(Option<String>, i64)> = sqlx::query_as(
            "SELECT to_char(created_at, 'YYYY-MM-DD') AS d, COUNT(*) AS cnt FROM analytics_events \
             WHERE member_id = $1 AND event_type = 'PORTFOLIO_VIEW' AND created_at >= $2::timestamp GROUP BY d ORDER BY d",
        )
        .bind(id)
        .bind(&since)
        .fetch_all(db(&st)?)
        .await
        .map_err(sql_err)?;
        let out: Vec<Value> = rows
            .into_iter()
            .map(|(d, c)| {
                let mut o = Map::new();
                o.insert("date".into(), d.map_or(Value::Null, Value::from));
                o.insert("count".into(), c.into());
                Value::Object(o)
            })
            .collect();
        Ok(json_response(200, &Value::Array(out)))
    }
    .await)
}

#[derive(sqlx::FromRow)]
struct PhotoRow {
    id: i64,
    title: String,
    thumbnail_url: Option<String>,
    image_url: String,
    likes_count: i32,
    saves_count: i32,
    shares_count: i32,
}

macro_rules! photo_columns {
    () => {
        "id, title, thumbnail_url, image_url, likes_count, saves_count, shares_count"
    };
}

macro_rules! top_by {
    ($field:literal) => {
        concat!(
            "SELECT ",
            photo_columns!(),
            " FROM photos WHERE member_id = $1 ORDER BY ",
            $field,
            " DESC, created_at DESC, id DESC LIMIT $2"
        )
    };
}

fn top_photo(p: &PhotoRow, metric: &str, count: i64) -> Value {
    let mut o = Map::new();
    o.insert("photoId".into(), p.id.into());
    o.insert("title".into(), p.title.clone().into());
    o.insert("thumbnailUrl".into(), p.thumbnail_url.clone().unwrap_or_else(|| p.image_url.clone()).into());
    o.insert("count".into(), count.into());
    o.insert("metric".into(), metric.into());
    o.insert("likesCount".into(), p.likes_count.into());
    o.insert("savesCount".into(), p.saves_count.into());
    o.insert("sharesCount".into(), p.shares_count.into());
    Value::Object(o)
}

async fn top_photos(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let member_id = required_long(&uri, "memberId")?;
        let metric = query(&uri, "metric").unwrap_or_else(|| "views".into());
        let limit = int_param(&uri, "limit", 5)?.clamp(1, 20);
        verify(&user, member_id)?;
        let id = big(member_id)?;
        let db = db(&st)?;
        let m = metric.to_lowercase();
        if m != "views" {
            let sql = match m.as_str() {
                "saves" => top_by!("saves_count"),
                "shares" => top_by!("shares_count"),
                _ => top_by!("likes_count"),
            };
            let rows: Vec<PhotoRow> = sqlx::query_as(sql).bind(id).bind(limit).fetch_all(db).await.map_err(sql_err)?;
            let out: Vec<Value> = rows
                .iter()
                .map(|p| {
                    let c = match m.as_str() {
                        "saves" => p.saves_count,
                        "shares" => p.shares_count,
                        _ => p.likes_count,
                    };
                    (p, c)
                })
                .filter(|(_, c)| *c > 0)
                .map(|(p, c)| top_photo(p, &m, i64::from(c)))
                .collect();
            return Ok(json_response(200, &Value::Array(out)));
        }
        let groups: Vec<(Option<i64>, i64)> = sqlx::query_as(
            "SELECT target_id, COUNT(*) FROM analytics_events WHERE member_id = $1 AND target_type = 'PHOTO' AND event_type = 'PHOTO_VIEW' \
             GROUP BY target_id ORDER BY COUNT(target_id) DESC, target_id ASC LIMIT $2",
        )
        .bind(id)
        .bind(limit)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let ids: Vec<i64> = groups.iter().filter_map(|g| g.0).collect();
        let photos: Vec<PhotoRow> = if ids.is_empty() {
            Vec::new()
        } else {
            sqlx::query_as(concat!("SELECT ", photo_columns!(), " FROM photos WHERE id = ANY($1)"))
                .bind(&ids)
                .fetch_all(db)
                .await
                .map_err(sql_err)?
        };
        let by_id: HashMap<i64, &PhotoRow> = photos.iter().map(|p| (p.id, p)).collect();
        let out: Vec<Value> = groups
            .iter()
            .filter_map(|(t, c)| t.and_then(|t| by_id.get(&t)).map(|p| top_photo(p, "views", *c)))
            .collect();
        Ok(json_response(200, &Value::Array(out)))
    }
    .await)
}

async fn top_works(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let member_id = required_long(&uri, "memberId")?;
        let period = int_param(&uri, "period", 30)?.clamp(1, 365);
        let limit = int_param(&uri, "limit", 5)?.clamp(1, 20);
        verify(&user, member_id)?;
        let id = big(member_id)?;
        let since = since(period)?;
        let db = db(&st)?;
        let groups: Vec<(i64, i64)> = sqlx::query_as(
            "SELECT target_id, COUNT(*) FROM analytics_events WHERE member_id = $1 AND event_type = 'WORK_VIEW' AND target_type = 'SERIES' \
             AND target_id IS NOT NULL AND created_at >= $2::timestamp GROUP BY target_id ORDER BY COUNT(target_id) DESC, target_id ASC LIMIT $3",
        )
        .bind(id)
        .bind(&since)
        .bind(limit)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        if groups.is_empty() {
            return Ok(json_response(200, &Value::Array(Vec::new())));
        }
        let ids: Vec<i64> = groups.iter().map(|g| g.0).collect();
        let series: Vec<(i64, String, Option<String>)> = sqlx::query_as("SELECT id, title, cover_image_url FROM series WHERE id = ANY($1)")
            .bind(&ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
        let inquiries: Vec<(Option<i64>, i64)> = sqlx::query_as(
            "SELECT source_series_id, COUNT(*) FROM inquiries WHERE receiver_member_id = $1 AND source_series_id = ANY($2) \
             AND created_at >= $3::timestamp GROUP BY source_series_id",
        )
        .bind(id)
        .bind(&ids)
        .bind(&since)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
        let by_id: HashMap<i64, &(i64, String, Option<String>)> = series.iter().map(|s| (s.0, s)).collect();
        let iq: HashMap<i64, i64> = inquiries.into_iter().filter_map(|(s, c)| s.map(|s| (s, c))).collect();
        let out: Vec<Value> = groups
            .iter()
            .filter_map(|(t, views)| {
                let s = by_id.get(t)?;
                let mut o = Map::new();
                o.insert("seriesId".into(), s.0.into());
                o.insert("title".into(), s.1.clone().into());
                o.insert("coverImageUrl".into(), s.2.clone().map_or(Value::Null, Value::from));
                o.insert("views".into(), (*views).into());
                o.insert("inquiries".into(), iq.get(&s.0).copied().unwrap_or(0).into());
                Some(Value::Object(o))
            })
            .collect();
        Ok(json_response(200, &Value::Array(out)))
    }
    .await)
}

async fn genres(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let member_id = required_long(&uri, "memberId")?;
        verify(&user, member_id)?;
        let id = big(member_id)?;
        let rows: Vec<(Option<String>, i64)> = sqlx::query_as(
            "SELECT genre, COUNT(*) FROM photos WHERE member_id = $1 AND genre IS NOT NULL GROUP BY genre ORDER BY COUNT(genre) DESC, genre ASC",
        )
        .bind(id)
        .fetch_all(db(&st)?)
        .await
        .map_err(sql_err)?;
        let out: Vec<Value> = rows
            .into_iter()
            .map(|(g, c)| {
                let mut o = Map::new();
                o.insert("genre".into(), g.unwrap_or_else(|| "UNKNOWN".into()).into());
                o.insert("count".into(), c.into());
                Value::Object(o)
            })
            .collect();
        Ok(json_response(200, &Value::Array(out)))
    }
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn date_text_like_adapter_pg() {
        assert_eq!(format_date_time(0), "1970-01-01 00:00:00");
        assert_eq!(format_date_time(1_765_432_100_123), "2025-12-11 05:48:20.123");
        assert_eq!(format_date_time(8_640_000_000_000_000), "275760-09-13 00:00:00");
        assert_eq!(format_date_time(-8_640_000_000_000_000), "-271821-04-20 00:00:00");
        assert_eq!(format_date_time(-62_198_755_200_000), "00-1-01-01 00:00:00");
        assert_eq!(format_date_time(-62_324_985_600_000), "00-5-01-01 00:00:00");
        assert_eq!(format_date_time(-62_152_876_800_000), "0000-06-15 00:00:00");
        assert_eq!(format_date_time(-1), "1969-12-31 23:59:59.999");
    }

    #[test]
    fn change_rounds_like_js() {
        assert_eq!(calc_change(1, 3), -66.67);
        assert_eq!(calc_change(5, 0), 100.0);
        assert_eq!(calc_change(0, 0), 0.0);
        assert_eq!(calc_change(3, 3), 0.0);
        assert_eq!(js_round(-0.5), 0.0);
        assert_eq!(js_round(2.5), 3.0);
        assert_eq!(js_round(0.49999999999999994), 0.0);
    }
}
