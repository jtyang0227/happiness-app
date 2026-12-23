//! 다음 출사 날짜 투표 — 해피가 끝난 모임 참여자에게 다음 날짜를 묻는다(2026-12-16 사용자 A안, DESIGN_PROMPT_next-outing-date-vote.md).
//! 모임장이 후보 2~4개와 마감을 정하면 참여자에게 알림, 참여자는 후보마다 가능/어려워요, 마감 뒤 모임장에게 결과 알림(배치),
//! 모임장이 "이 날로 열기"로 새 모임을 만들면 그 날 가능하다고 한 사람에게 먼저 알린다. 판단은 모두 규칙, 모델 호출 없음.
//! 표: gathering_date_options(후보, closes_at은 모임마다 같은 값)·gathering_date_votes(후보마다 한 사람 한 줄).

use axum::Router;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::routing::{get, post};
use chrono::{Duration, NaiveDateTime};
use serde_json::{Value, json};
use std::collections::HashSet;

use super::gathering::{notify_many_safe, notify_post_safe};
use super::gathering_helper::{find, kst_label};
use super::{Path, db, reply, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::error::{AppError, AppResult};
use crate::java;
use crate::member::{local_naive, now_ms};
use crate::response::json_response;
use crate::time::wall_clock_now;

pub(super) const DATE_POLL_OPEN: &str = "DATE_POLL_OPEN";
pub(super) const DATE_POLL_CLOSED: &str = "DATE_POLL_CLOSED";
pub(super) const DATE_POLL_OPENED: &str = "DATE_POLL_OPENED";
const AVAILABLE: &str = "AVAILABLE";
const UNAVAILABLE: &str = "UNAVAILABLE";
const MIN_OPTIONS: usize = 2;
const MAX_OPTIONS: usize = 4;
/// 후보는 오늘부터 120일 안
const MAX_DAYS_AHEAD: i64 = 120;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/gatherings/{id}/date-poll", get(poll_get).put(poll_set))
        .route("/api/gatherings/{id}/date-poll/vote", post(poll_vote))
        .route("/api/gatherings/{id}/date-poll/open", post(poll_open))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn bad(m: &str) -> AppError {
    AppError::status(400, m)
}

// ── 규칙(DB 없이) ───────────────────────────────────────────

/// 후보 하나와 그 후보의 응답 수
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Opt {
    pub(super) id: i64,
    pub(super) starts_at: NaiveDateTime,
    pub(super) available: i64,
    pub(super) unavailable: i64,
}

/// 가장 많이 "가능"한 후보 — 같으면 빠른 날짜. 가능이 0명이면 없음
pub(super) fn best(options: &[Opt]) -> Option<&Opt> {
    options.iter().filter(|o| o.available > 0).max_by(|a, b| a.available.cmp(&b.available).then(b.starts_at.cmp(&a.starts_at)))
}

/// 후보·마감 검사. 후보는 정렬해서 돌려준다
pub(super) fn check_options(mut starts: Vec<NaiveDateTime>, closes_at: NaiveDateTime, now: NaiveDateTime) -> Result<Vec<NaiveDateTime>, &'static str> {
    starts.sort();
    starts.dedup();
    if !(MIN_OPTIONS..=MAX_OPTIONS).contains(&starts.len()) {
        return Err("날짜 후보는 서로 다른 2~4개로 정해 주세요.");
    }
    if closes_at <= now {
        return Err("마감은 지금보다 뒤로 정해 주세요.");
    }
    if starts[0] <= closes_at {
        return Err("마감은 가장 빠른 후보 날짜보다 앞서야 해요.");
    }
    if *starts.last().unwrap() > now + Duration::days(MAX_DAYS_AHEAD) {
        return Err("후보 날짜는 120일 안에서 골라 주세요.");
    }
    Ok(starts)
}

/// 마감 기본값 — 사흘 뒤 밤 9시, 가장 빠른 후보보다 늦으면 그 후보 하루 전 밤 9시
pub(super) fn default_closes_at(first: NaiveDateTime, now: NaiveDateTime) -> NaiveDateTime {
    let at21 = |d: NaiveDateTime| d.date().and_hms_opt(21, 0, 0).unwrap();
    let three = at21(now + Duration::days(3));
    if three < first { three } else { at21(first - Duration::days(1)) }
}

fn open_message(title: &str, closes_at: NaiveDateTime) -> String {
    format!("'{}' 다음 출사, 언제가 좋아요? {}까지 가능한 날을 알려 주세요.", super::gathering_helper::slice(title, 40), kst_label(closes_at))
}

fn closed_message(title: &str, b: Option<&Opt>) -> String {
    let t = super::gathering_helper::slice(title, 40);
    match b {
        Some(o) => format!("'{t}' 날짜 투표가 끝났어요. {}이 {}명으로 가장 많아요. 이 날로 다음 출사를 열까요?", kst_label(o.starts_at), o.available),
        None => format!("'{t}' 날짜 투표가 끝났어요. 가능한 날을 고른 사람이 없어요."),
    }
}

fn opened_message(title: &str, start: NaiveDateTime) -> String {
    format!("가능하다고 한 {} 출사가 열렸어요. '{}' 자리를 먼저 잡아 보세요.", kst_label(start), super::gathering_helper::slice(title, 40))
}

// ── DB ─────────────────────────────────────────────────

async fn options(db: &sqlx::PgPool, gid: i64) -> AppResult<(Vec<Opt>, Option<NaiveDateTime>)> {
    let rows: Vec<(i64, NaiveDateTime, NaiveDateTime, i64, i64)> = sqlx::query_as(
        "SELECT o.id, o.starts_at, o.closes_at, \
           (SELECT count(*) FROM gathering_date_votes v WHERE v.option_id = o.id AND v.availability = 'AVAILABLE'), \
           (SELECT count(*) FROM gathering_date_votes v WHERE v.option_id = o.id AND v.availability = 'UNAVAILABLE') \
         FROM gathering_date_options o WHERE o.gathering_id = $1 ORDER BY o.starts_at ASC",
    )
    .bind(gid)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let closes = rows.first().map(|r| r.2);
    Ok((rows.into_iter().map(|r| Opt { id: r.0, starts_at: r.1, available: r.3, unavailable: r.4 }).collect(), closes))
}

async fn participant_ids(db: &sqlx::PgPool, gid: i64) -> AppResult<Vec<i64>> {
    sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING' ORDER BY joined_at ASC")
        .bind(gid)
        .fetch_all(db)
        .await
        .map_err(sql_err)
}

/// 이 투표로 이미 연 다음 모임 — 열 때 모임장에게 남긴 기록 알림(related_post_id = 투표한 모임)
async fn opened_id(db: &sqlx::PgPool, gid: i64, creator: i64) -> AppResult<Option<i64>> {
    sqlx::query_scalar("SELECT gathering_id FROM gathering_notifications WHERE type = $1 AND related_post_id = $2 AND member_id = $3 ORDER BY id DESC LIMIT 1")
        .bind(DATE_POLL_OPENED)
        .bind(gid)
        .bind(creator)
        .fetch_optional(db)
        .await
        .map_err(sql_err)
}

async fn view(db: &sqlx::PgPool, gid: i64, me: i64) -> AppResult<Value> {
    let g = find(db, gid).await?.ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))?;
    let (opts, closes) = options(db, g.id).await?;
    let members = participant_ids(db, g.id).await?;
    let is_creator = g.created_by == me;
    let joined = members.contains(&me);
    if !is_creator && !joined {
        return Err(AppError::status(403, "이 모임 참여자만 볼 수 있어요."));
    }
    let now = wall_clock_now();
    let exists = !opts.is_empty();
    let closed = closes.is_some_and(|c| c <= now);
    let mine: Vec<(i64, String)> = sqlx::query_as("SELECT option_id, availability FROM gathering_date_votes WHERE gathering_id = $1 AND member_id = $2")
        .bind(g.id)
        .bind(me)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let responded: HashSet<i64> = sqlx::query_scalar::<_, i64>("SELECT DISTINCT member_id FROM gathering_date_votes WHERE gathering_id = $1")
        .bind(g.id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?
        .into_iter()
        .filter(|m| members.contains(m))
        .collect();
    let opened = if is_creator && exists { opened_id(db, g.id, g.created_by).await? } else { None };
    let b = best(&opts).map(|o| o.id);
    let list: Vec<Value> = opts
        .iter()
        .map(|o| {
            let m = mine.iter().find(|x| x.0 == o.id).map(|x| x.1.clone());
            json!({ "id": o.id, "startsAt": local_naive(o.starts_at), "available": o.available, "unavailable": o.unavailable, "mine": m })
        })
        .collect();
    Ok(json!({
        "exists": exists,
        "options": list,
        "closesAt": closes.map(local_naive),
        "closed": closed,
        "memberCount": members.len(),
        "askCount": members.iter().filter(|m| **m != g.created_by).count(),
        "respondedCount": responded.len(),
        "isCreator": is_creator,
        "canVote": exists && !closed && joined,
        "canCreate": is_creator && !exists && g.status == "ENDED",
        "bestOptionId": b,
        "openedGatheringId": opened,
    }))
}

// ── 경로 ─────────────────────────────────────────────────

/// GET …/date-poll — 이 모임 참여자·모임장만(403). 누가 골랐는지는 보내지 않고 수만
async fn poll_get(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            Ok(json_response(200, &view(db(&st)?, id, user.id).await?))
        }
        .await,
    )
}

/// PUT …/date-poll {options:["2026-12-27T17:00", …], closesAt?} — 모임장만, 끝난 모임만, 응답이 생기면 못 바꿈(409).
/// 처음 열 때만 참여자에게 알린다. options를 비우면 투표를 지운다(응답 전만)
async fn poll_set(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let mut starts: Vec<NaiveDateTime> = Vec::new();
            match p.body.get("options") {
                None | Some(Value::Null) => {}
                Some(Value::Array(a)) => {
                    for v in a {
                        let Some(d) = java::json_local_date_time(Some(v))? else { return Err(bad("후보 날짜를 입력해 주세요.")) };
                        starts.push(d);
                    }
                }
                Some(_) => return Err(bad("options는 배열이어야 합니다.")),
            }
            let closes_in = java::json_local_date_time(p.body.get("closesAt"))?;
            let db = db(&st)?;
            let g = find(db, id).await?.ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))?;
            if g.created_by != user.id {
                return Err(AppError::status(403, "모임을 만든 사람만 날짜를 물어볼 수 있어요."));
            }
            if g.status != "ENDED" {
                return Err(bad("끝난 모임에서만 다음 날짜를 물어볼 수 있어요."));
            }
            let votes: i64 =
                sqlx::query_scalar("SELECT count(*) FROM gathering_date_votes WHERE gathering_id = $1").bind(g.id).fetch_one(db).await.map_err(sql_err)?;
            if votes > 0 {
                return Err(AppError::status(409, "이미 응답이 있어 후보를 바꿀 수 없어요."));
            }
            let had: i64 =
                sqlx::query_scalar("SELECT count(*) FROM gathering_date_options WHERE gathering_id = $1").bind(g.id).fetch_one(db).await.map_err(sql_err)?;
            let now = wall_clock_now();
            let checked = if starts.is_empty() {
                None
            } else {
                let mut sorted = starts.clone();
                sorted.sort();
                let closes = closes_in.unwrap_or_else(|| default_closes_at(sorted[0], now));
                Some((check_options(starts, closes, now).map_err(bad)?, closes))
            };
            let mut tx = db.begin().await.map_err(sql_err)?;
            sqlx::query("DELETE FROM gathering_date_options WHERE gathering_id = $1").bind(g.id).execute(&mut *tx).await.map_err(sql_err)?;
            if let Some((list, closes)) = &checked {
                for s in list {
                    sqlx::query("INSERT INTO gathering_date_options (gathering_id, starts_at, closes_at, created_at) VALUES ($1, $2, $3, $4)")
                        .bind(g.id)
                        .bind(s)
                        .bind(closes)
                        .bind(now_ms())
                        .execute(&mut *tx)
                        .await
                        .map_err(sql_err)?;
                }
            }
            tx.commit().await.map_err(sql_err)?;
            // 처음 열 때 한 번만 알린다(후보를 고쳐도 다시 보내지 않는다)
            let notified: i64 = sqlx::query_scalar("SELECT count(*) FROM gathering_notifications WHERE gathering_id = $1 AND type = $2")
                .bind(g.id)
                .bind(DATE_POLL_OPEN)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
            if let Some((_, closes)) = &checked
                && had == 0
                && notified == 0
                && st.limits.allow(&format!("date-poll-open:{}", g.id), 1, 3600).await
            {
                let to: Vec<i64> = participant_ids(db, g.id).await?.into_iter().filter(|m| *m != g.created_by).collect();
                notify_many_safe(&st, db, &to, g.id, DATE_POLL_OPEN, &open_message(&g.title, *closes), None).await;
                tracing::info!("[DATE_POLL] 열기 gathering={} {}명에게 알림", g.id, to.len());
            }
            Ok(json_response(200, &view(db, g.id, user.id).await?))
        }
        .await,
    )
}

/// POST …/date-poll/vote {optionId, availability AVAILABLE|UNAVAILABLE} — 참여자만, 마감 전만. 같은 후보는 고쳐 쓴다
async fn poll_vote(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let option_id = match p.body.get("optionId") {
                Some(Value::Number(n)) => n.as_i64().ok_or_else(|| bad("후보 id가 올바르지 않습니다."))?,
                _ => return Err(bad("응답할 후보를 골라 주세요.")),
            };
            let availability = match java::json_string(p.body.get("availability"))?.as_deref() {
                Some(a @ (AVAILABLE | UNAVAILABLE)) => a.to_string(),
                _ => return Err(bad("availability는 AVAILABLE 또는 UNAVAILABLE이에요.")),
            };
            let db = db(&st)?;
            let g = find(db, id).await?.ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))?;
            if !participant_ids(db, g.id).await?.contains(&user.id) {
                return Err(AppError::status(403, "이 모임 참여자만 답할 수 있어요."));
            }
            let opt: Option<(i64, NaiveDateTime)> = sqlx::query_as("SELECT id, closes_at FROM gathering_date_options WHERE id = $1 AND gathering_id = $2")
                .bind(option_id)
                .bind(g.id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
            let Some((oid, closes)) = opt else { return Err(AppError::status(404, "날짜 후보를 찾을 수 없습니다.")) };
            if closes <= wall_clock_now() {
                return Err(bad("투표가 마감됐어요."));
            }
            sqlx::query(
                "INSERT INTO gathering_date_votes (gathering_id, option_id, member_id, availability, updated_at) VALUES ($1, $2, $3, $4, $5) \
                 ON CONFLICT (option_id, member_id) DO UPDATE SET availability = EXCLUDED.availability, updated_at = EXCLUDED.updated_at",
            )
            .bind(g.id)
            .bind(oid)
            .bind(user.id)
            .bind(&availability)
            .bind(now_ms())
            .execute(db)
            .await
            .map_err(sql_err)?;
            Ok(json_response(200, &view(db, g.id, user.id).await?))
        }
        .await,
    )
}

/// POST …/date-poll/open {optionId, gatheringId} — 모임장이 그 날로 새 모임(모집 중, 본인이 연)을 만든 뒤.
/// 그 날 "가능"이라고 한 참여자에게 먼저 알리고, 모임장에게 기록 알림을 남긴다. 투표 하나에 한 번(409)
async fn poll_open(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let num = |k: &str| match p.body.get(k) {
                Some(Value::Number(n)) => n.as_i64().ok_or_else(|| bad("id가 올바르지 않습니다.")),
                _ => Err(bad("optionId와 gatheringId가 필요해요.")),
            };
            let (option_id, next_id) = (num("optionId")?, num("gatheringId")?);
            let db = db(&st)?;
            let g = find(db, id).await?.ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))?;
            if g.created_by != user.id {
                return Err(AppError::status(403, "모임을 만든 사람만 열 수 있어요."));
            }
            let next = find(db, next_id).await?.ok_or_else(|| AppError::status(404, "새 모임을 찾을 수 없습니다."))?;
            if next.created_by != user.id || next.id == g.id {
                return Err(AppError::status(403, "내가 연 새 모임만 이어 붙일 수 있어요."));
            }
            if next.status != "RECRUITING" {
                return Err(bad("모집 중인 새 모임만 이어 붙일 수 있어요."));
            }
            let opt: Option<NaiveDateTime> = sqlx::query_scalar("SELECT starts_at FROM gathering_date_options WHERE id = $1 AND gathering_id = $2")
                .bind(option_id)
                .bind(g.id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
            let Some(start) = opt else { return Err(AppError::status(404, "날짜 후보를 찾을 수 없습니다.")) };
            if opened_id(db, g.id, g.created_by).await?.is_some() || !st.limits.allow(&format!("date-poll-opened:{}", g.id), 1, 3600).await {
                return Err(AppError::status(409, "이 투표로는 이미 다음 모임을 열었어요."));
            }
            let members = participant_ids(db, g.id).await?;
            let yes: Vec<i64> = sqlx::query_scalar::<_, i64>("SELECT member_id FROM gathering_date_votes WHERE option_id = $1 AND availability = 'AVAILABLE'")
                .bind(option_id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?
                .into_iter()
                .filter(|m| *m != g.created_by && members.contains(m))
                .collect();
            notify_many_safe(&st, db, &yes, next.id, DATE_POLL_OPENED, &opened_message(&next.title, start), Some(g.id)).await;
            let receipt = format!("'{}'을 열고 그 날 가능하다고 한 {}명에게 먼저 알렸어요.", super::gathering_helper::slice(&next.title, 40), yes.len());
            notify_post_safe(&st, db, g.created_by, next.id, DATE_POLL_OPENED, &receipt, Some(g.id)).await;
            tracing::info!("[DATE_POLL] 다음 모임 열기 from={} to={} {}명", g.id, next.id, yes.len());
            Ok(json_response(200, &json!({ "notified": yes.len(), "gatheringId": next.id })))
        }
        .await,
    )
}

// ── 배치 ─────────────────────────────────────────────────

/// 마감이 지난 투표 — 모임장에게 결과를 한 번 알린다(리마인더 배치 안에서)
pub async fn run_due(st: &AppState, db: &sqlx::PgPool) -> AppResult<()> {
    let due: Vec<i64> = sqlx::query_scalar(
        "SELECT DISTINCT o.gathering_id FROM gathering_date_options o \
         WHERE o.closes_at <= $1 AND o.closes_at > $2 \
           AND NOT EXISTS (SELECT 1 FROM gathering_notifications n WHERE n.gathering_id = o.gathering_id AND n.type = $3)",
    )
    .bind(wall_clock_now())
    .bind(wall_clock_now() - Duration::days(7))
    .bind(DATE_POLL_CLOSED)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    for gid in due {
        let Some(g) = find(db, gid).await? else { continue };
        let (opts, _) = options(db, gid).await?;
        notify_post_safe(st, db, g.created_by, g.id, DATE_POLL_CLOSED, &closed_message(&g.title, best(&opts)), None).await;
        tracing::info!("[DATE_POLL] 마감 알림 gathering={gid}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    fn at(m: u32, d: u32, h: u32) -> NaiveDateTime {
        let y = if m >= 12 { 2026 } else { 2027 };
        NaiveDate::from_ymd_opt(y, m, d).unwrap().and_hms_opt(h, 0, 0).unwrap()
    }

    #[test]
    fn best_picks_most_available_then_earliest() {
        let o = |id, d, a| Opt { id, starts_at: at(1, d, 17), available: a, unavailable: 0 };
        assert_eq!(best(&[o(1, 3, 2), o(2, 10, 6), o(3, 17, 6)]).map(|x| x.id), Some(2));
        assert_eq!(best(&[o(1, 3, 0), o(2, 10, 0)]), None);
    }

    #[test]
    fn check_options_rules() {
        let now = at(12, 16, 18);
        let close = at(12, 20, 21);
        assert!(check_options(vec![at(12, 27, 17)], close, now).is_err());
        assert!(check_options(vec![at(12, 27, 17), at(12, 27, 17)], close, now).is_err());
        assert!(check_options(vec![at(12, 27, 17), at(1, 3, 17)], at(12, 16, 10), now).is_err());
        assert!(check_options(vec![at(12, 19, 17), at(1, 3, 17)], close, now).is_err());
        assert_eq!(check_options(vec![at(1, 3, 17), at(12, 27, 17)], close, now).unwrap(), vec![at(12, 27, 17), at(1, 3, 17)]);
        assert!(check_options(vec![at(12, 27, 17), at(6, 1, 17)], close, now).is_err());
    }

    #[test]
    fn default_close_is_three_days_or_day_before() {
        let now = at(12, 16, 18);
        assert_eq!(default_closes_at(at(12, 27, 17), now), at(12, 19, 21));
        assert_eq!(default_closes_at(at(12, 18, 17), now), at(12, 17, 21));
    }

    #[test]
    fn messages_read_naturally() {
        let o = Opt { id: 1, starts_at: at(1, 3, 17), available: 6, unavailable: 1 };
        assert_eq!(closed_message("한강 야경 출사", Some(&o)), "'한강 야경 출사' 날짜 투표가 끝났어요. 1월 3일(일) 17:00이 6명으로 가장 많아요. 이 날로 다음 출사를 열까요?");
    }
}
