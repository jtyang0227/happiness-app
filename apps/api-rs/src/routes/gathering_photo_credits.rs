//! 출사 뒤 사진·태그 정리(A안 "해피가 한 장씩 묻기", 2026-12-21) — DESIGN_PROMPT_outing-photo-credits.md.
//! 내가 올린 출사 사진마다 "누가 나왔나"를 고르고, 표시된 사람은 "올려도 돼요/올리지 말아 주세요"를 고른다.
//! 웹이 그 결과로 인스타그램 꾸러미(사진·글·태그할 아이디)를 만든다 — 서버는 인스타그램에 아무것도 보내지 않는다.
//! 얼굴 인식은 하지 않는다(사람이 고른다). 응답은 래퍼 없는 JSON.

use std::collections::{BTreeSet, HashMap};

use axum::Router;
use axum::extract::{Request, State};
use axum::response::Response;
use axum::routing::{get, put};
use serde_json::{Value, json};

use super::gathering::notify_many_safe;
use super::{Path, db, reply, split};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::error::{AppError, AppResult};
use crate::member::now_ms;
use crate::response::json_response;

/// 사진 한 장에 표시할 수 있는 사람 수
const MAX_PEOPLE: usize = 20;
const OPEN_STATUSES: [&str; 2] = ["ONGOING", "ENDED"];

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/gatherings/{id}/photo-credits", get(overview))
        .route("/api/gatherings/{id}/photo-credits/photos/{photo_id}", put(set_people))
        .route("/api/gatherings/{id}/photo-credits/photos/{photo_id}/consent", put(set_consent))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

#[derive(sqlx::FromRow)]
struct GatheringRow {
    id: i64,
    status: String,
    title: String,
    created_by: i64,
    start_date_time: chrono::NaiveDateTime,
}

async fn load_gathering(db: &sqlx::PgPool, id: i64) -> AppResult<GatheringRow> {
    sqlx::query_as("SELECT id, status, title, created_by, start_date_time FROM gatherings WHERE id = $1")
        .bind(id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?
        .ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))
}

/// 모임을 만든 사람 + 참여 확정 회원 id(만든 사람 먼저, 나머지는 id 순)
async fn member_ids(db: &sqlx::PgPool, g: &GatheringRow) -> AppResult<Vec<i64>> {
    let mut ids: Vec<i64> = sqlx::query_scalar(
        "SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING' ORDER BY member_id ASC",
    )
    .bind(g.id)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    ids.retain(|m| *m != g.created_by);
    ids.insert(0, g.created_by);
    Ok(ids)
}

async fn require_member(db: &sqlx::PgPool, g: &GatheringRow, user_id: i64) -> AppResult<Vec<i64>> {
    let ids = member_ids(db, g).await?;
    if !ids.contains(&user_id) {
        return Err(AppError::status(403, "참여 확정된 회원만 사진을 정리할 수 있습니다."));
    }
    Ok(ids)
}

fn require_open(g: &GatheringRow) -> AppResult<()> {
    if OPEN_STATUSES.contains(&g.status.as_str()) {
        Ok(())
    } else {
        Err(AppError::status(400, "모임이 시작된 뒤에 사진을 정리할 수 있습니다."))
    }
}

#[derive(sqlx::FromRow)]
struct PhotoRow {
    id: i64,
    image_url: String,
    owner: i64,
}

#[derive(sqlx::FromRow)]
struct PersonRow {
    photo_id: i64,
    member_id: i64,
    tagged_by: i64,
    consent: String,
}

/// 화면 전체에 필요한 것 — participants / myPhotos / aboutMe
async fn payload(db: &sqlx::PgPool, g: &GatheringRow, ids: &[i64], user_id: i64) -> AppResult<Value> {
    let members: Vec<(i64, String, Option<String>, Option<String>)> =
        sqlx::query_as("SELECT id, name, avatar_url, instagram_id FROM members WHERE id = ANY($1)")
            .bind(ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
    let by_id: HashMap<i64, &(i64, String, Option<String>, Option<String>)> = members.iter().map(|m| (m.0, m)).collect();
    let insta = |v: &Option<String>| v.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(|s| s.trim_start_matches('@').to_string());
    let person = |id: i64| -> Value {
        match by_id.get(&id) {
            Some((_, name, avatar, ig)) => json!({ "memberId": id, "name": name, "avatarUrl": avatar, "instagramId": insta(ig) }),
            None => json!({ "memberId": id, "name": "탈퇴한 회원", "avatarUrl": null, "instagramId": null }),
        }
    };
    let participants: Vec<Value> = ids.iter().filter(|id| by_id.contains_key(id)).map(|id| person(*id)).collect();

    // 이 모임에 올라온 사진(게시물 순서·사진 순서)
    let photos: Vec<PhotoRow> = sqlx::query_as(
        "SELECT ph.id, ph.image_url, p.member_id AS owner FROM gathering_photos ph \
         JOIN gathering_posts p ON p.id = ph.gathering_post_id \
         WHERE p.gathering_id = $1 ORDER BY p.created_at ASC, ph.sort_order ASC, ph.id ASC",
    )
    .bind(g.id)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let people: Vec<PersonRow> = sqlx::query_as(
        "SELECT photo_id, member_id, tagged_by, consent FROM gathering_photo_people WHERE gathering_id = $1 ORDER BY id ASC",
    )
    .bind(g.id)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let mut people_by_photo: HashMap<i64, Vec<&PersonRow>> = HashMap::new();
    for r in &people {
        people_by_photo.entry(r.photo_id).or_default().push(r);
    }

    let my_photos: Vec<Value> = photos
        .iter()
        .filter(|ph| ph.owner == user_id)
        .map(|ph| {
            let list: Vec<Value> = people_by_photo
                .get(&ph.id)
                .map(|v| v.iter().map(|r| json!({ "memberId": r.member_id, "consent": r.consent })).collect())
                .unwrap_or_default();
            json!({ "photoId": ph.id, "imageUrl": ph.image_url, "people": list })
        })
        .collect();

    let photo_by_id: HashMap<i64, &PhotoRow> = photos.iter().map(|p| (p.id, p)).collect();
    let about_me: Vec<Value> = people
        .iter()
        .filter(|r| r.member_id == user_id && r.tagged_by != user_id)
        .filter_map(|r| photo_by_id.get(&r.photo_id).map(|ph| (r, ph)))
        .map(|(r, ph)| json!({ "photoId": ph.id, "imageUrl": ph.image_url, "takenBy": person(r.tagged_by), "consent": r.consent }))
        .collect();

    Ok(json!({
        "gatheringId": g.id,
        "title": g.title,
        "status": g.status,
        "startDateTime": crate::member::local_naive(g.start_date_time),
        "participants": participants,
        "myPhotos": my_photos,
        "aboutMe": about_me,
    }))
}

/// GET /api/gatherings/{id}/photo-credits — 참여 확정 회원·만든 사람만
async fn overview(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, false).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = load_gathering(db, id).await?;
            let ids = require_member(db, &g, user.id).await?;
            Ok(json_response(200, &payload(db, &g, &ids, user.id).await?))
        }
        .await,
    )
}

/// 숫자 배열만(중복 제거, 순서 유지). 아니면 400
fn parse_member_ids(v: Option<&Value>) -> AppResult<Vec<i64>> {
    let Some(Value::Array(a)) = v else {
        return Err(AppError::status(400, "memberIds는 숫자 배열이어야 합니다."));
    };
    let mut seen = BTreeSet::new();
    let mut out = vec![];
    for x in a {
        let n = x.as_i64().filter(|n| *n > 0).ok_or_else(|| AppError::status(400, "memberIds는 숫자 배열이어야 합니다."))?;
        if seen.insert(n) {
            out.push(n);
        }
    }
    if out.len() > MAX_PEOPLE {
        return Err(AppError::status(400, format!("한 사진에는 {MAX_PEOPLE}명까지 표시할 수 있습니다.")));
    }
    Ok(out)
}

/// PUT /api/gatherings/{id}/photo-credits/photos/{photoId} {memberIds} — 사진 올린 사람만. 보낸 목록으로 바꾼다.
/// 새로 표시된 사람은 "올려도 될까요" 대기(PENDING), 나 자신은 바로 OK. 새로 표시된 사람에게만 알림(PHOTO_TAGGED).
async fn set_people(State(st): State<AppState>, Path((raw_id, raw_photo)): Path<(String, String)>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let photo_id = parse_id(&raw_photo)?;
            let wanted = parse_member_ids(p.body.get("memberIds"))?;
            let db = db(&st)?;
            let g = load_gathering(db, id).await?;
            let ids = require_member(db, &g, user.id).await?;
            require_open(&g)?;
            let owner: Option<i64> = sqlx::query_scalar(
                "SELECT p.member_id FROM gathering_photos ph JOIN gathering_posts p ON p.id = ph.gathering_post_id \
                 WHERE ph.id = $1 AND p.gathering_id = $2",
            )
            .bind(photo_id)
            .bind(g.id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
            if owner != Some(user.id) {
                return Err(AppError::status(404, "내가 올린 이 모임 사진을 찾을 수 없습니다."));
            }
            if let Some(bad) = wanted.iter().find(|m| !ids.contains(m)) {
                return Err(AppError::status(400, format!("이 모임 참여자가 아닌 회원입니다: {bad}")));
            }
            let existing: Vec<i64> = sqlx::query_scalar("SELECT member_id FROM gathering_photo_people WHERE photo_id = $1")
                .bind(photo_id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
            let added: Vec<i64> = wanted.iter().copied().filter(|m| !existing.contains(m)).collect();
            let now = now_ms();
            let mut tx = db.begin().await.map_err(sql_err)?;
            sqlx::query("DELETE FROM gathering_photo_people WHERE photo_id = $1 AND NOT (member_id = ANY($2))")
                .bind(photo_id)
                .bind(&wanted)
                .execute(&mut *tx)
                .await
                .map_err(sql_err)?;
            for m in &added {
                sqlx::query(
                    "INSERT INTO gathering_photo_people (gathering_id, photo_id, member_id, tagged_by, consent, created_at, decided_at) \
                     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (photo_id, member_id) DO NOTHING",
                )
                .bind(g.id)
                .bind(photo_id)
                .bind(m)
                .bind(user.id)
                .bind(if *m == user.id { "OK" } else { "PENDING" })
                .bind(now)
                .bind((*m == user.id).then_some(now))
                .execute(&mut *tx)
                .await
                .map_err(sql_err)?;
            }
            tx.commit().await.map_err(sql_err)?;

            // 같은 사람이 같은 모임에서 여러 장 표시해도 안 읽은 알림은 하나만
            let others: Vec<i64> = added.into_iter().filter(|m| *m != user.id).collect();
            if !others.is_empty() {
                let already: Vec<i64> = sqlx::query_scalar(
                    "SELECT member_id FROM gathering_notifications WHERE gathering_id = $1 AND type = 'PHOTO_TAGGED' \
                     AND related_post_id = $2 AND is_read = false AND member_id = ANY($3)",
                )
                .bind(g.id)
                .bind(user.id)
                .bind(&others)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
                let targets: Vec<i64> = others.into_iter().filter(|m| !already.contains(m)).collect();
                if !targets.is_empty() {
                    let name: String = sqlx::query_scalar("SELECT name FROM members WHERE id = $1")
                        .bind(user.id)
                        .fetch_optional(db)
                        .await
                        .map_err(sql_err)?
                        .unwrap_or_else(|| "참여자".into());
                    let msg = format!("{name}님이 출사 사진에 회원님을 표시했어요. 올려도 되는지 알려 주세요.");
                    notify_many_safe(&st, db, &targets, g.id, "PHOTO_TAGGED", &msg, Some(user.id)).await;
                }
            }
            tracing::info!("[PHOTO_CREDITS] gatheringId={}, photoId={photo_id}, by={}, people={}", g.id, user.id, wanted.len());
            Ok(json_response(200, &payload(db, &g, &ids, user.id).await?))
        }
        .await,
    )
}

/// PUT /api/gatherings/{id}/photo-credits/photos/{photoId}/consent {consent: OK|NO} — 표시된 본인만
async fn set_consent(State(st): State<AppState>, Path((raw_id, raw_photo)): Path<(String, String)>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let photo_id = parse_id(&raw_photo)?;
            let consent = match p.body.get("consent").and_then(Value::as_str) {
                Some(c @ ("OK" | "NO")) => c.to_string(),
                _ => return Err(AppError::status(400, "consent는 OK 또는 NO여야 합니다.")),
            };
            let db = db(&st)?;
            let g = load_gathering(db, id).await?;
            let ids = require_member(db, &g, user.id).await?;
            let updated = sqlx::query(
                "UPDATE gathering_photo_people SET consent = $1, decided_at = $2 WHERE gathering_id = $3 AND photo_id = $4 AND member_id = $5",
            )
            .bind(&consent)
            .bind(now_ms())
            .bind(g.id)
            .bind(photo_id)
            .bind(user.id)
            .execute(db)
            .await
            .map_err(sql_err)?
            .rows_affected();
            if updated == 0 {
                return Err(AppError::status(404, "나를 표시한 사진을 찾을 수 없습니다."));
            }
            tracing::info!("[PHOTO_CREDITS] consent gatheringId={}, photoId={photo_id}, member={}, consent={consent}", g.id, user.id);
            Ok(json_response(200, &payload(db, &g, &ids, user.id).await?))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn member_ids_dedupe_and_limit() {
        assert_eq!(parse_member_ids(Some(&json!([3, 1, 3]))).unwrap(), vec![3, 1]);
        assert!(parse_member_ids(Some(&json!("1"))).is_err());
        assert!(parse_member_ids(Some(&json!([0]))).is_err());
        assert!(parse_member_ids(None).is_err());
        let many: Vec<i64> = (1..=21).collect();
        assert!(parse_member_ids(Some(&json!(many))).is_err());
        assert_eq!(parse_member_ids(Some(&json!([]))).unwrap(), Vec::<i64>::new());
    }
}
