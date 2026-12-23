//! 회원 계정 경로(R8a) — TS auth/auth.controller.ts의 회원 조회·프로필 수정·통계·탈퇴·관리자 목록·검색 + member.service.ts 1:1.
//! (가입·로그인·비밀번호·역할·정지는 `auth.rs`)
//!
//! TS는 본문 값을 타입 검사 없이 쓴다 — 글자 칸에 숫자가 오면 `.trim()`이 없어 그 자리에서 500,
//! 불리언 칸에 다른 값이 오면 저장할 때 Prisma가 거부해 500. 같은 지점에서 같은 결과를 낸다.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{get, put};
use serde_json::Value;

use super::{Path, db, ok_json, query_all, reply, split};
use crate::AppState;
use crate::auth;
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::js;
use crate::member::{self, MemberRow};
use crate::safe_url;
use crate::member_columns;
use crate::response::{ErrorCode, json_response};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/auth/member/{id}", get(get_member).delete(delete_account))
        .route("/api/auth/member/{id}/profile", put(update_profile))
        .route("/api/auth/member/{id}/stats", get(stats))
        .route("/api/auth/members", get(all_members))
        .route("/api/auth/members/search", get(search))
}

fn type_error(what: &str) -> AppError {
    AppError::internal(format!("TypeError: {what}.trim is not a function"))
}

/// `req.x != null`이면 글자 — 글자가 아니면 `.trim()`에서 TypeError(500)
fn text(b: &Json, key: &str) -> AppResult<Option<String>> {
    match b.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.clone())),
        Some(_) => Err(type_error(key)),
    }
}

/// TS blankToNull — 앞뒤 공백을 지우고, 비면 null
fn blank_to_null(v: &str) -> Option<String> {
    let t = js::trim(v);
    (!t.is_empty()).then(|| t.to_string())
}

// ── 조회 ─────────────────────────────────────────────────────────────

async fn get_member(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = auth::parse_id(&raw)?;
            let m = member::find_or_throw(db(&st)?, id).await?;
            let r = member::to_response(&m);
            Ok(ok_json(200, Some(if user.id == id || user.is_admin() { r } else { member::without_contact(r) })))
        }
        .await,
    )
}

/// Spring처럼 인증만 확인 — 남의 통계도 볼 수 있지만, 받은 문의 수는 본인·관리자만(남에게는 null). 회원이 없어도 0으로 200
async fn stats(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = auth::parse_id(&raw)?;
            let (photos, likes, saves, shares, inquiries, unread): (i64, i64, i64, i64, i64, i64) = sqlx::query_as(
                "SELECT (SELECT COUNT(*) FROM photos WHERE member_id = $1),
                        (SELECT COALESCE(SUM(likes_count), 0)::bigint FROM photos WHERE member_id = $1),
                        (SELECT COALESCE(SUM(saves_count), 0)::bigint FROM photos WHERE member_id = $1),
                        (SELECT COALESCE(SUM(shares_count), 0)::bigint FROM photos WHERE member_id = $1),
                        (SELECT COUNT(*) FROM inquiries WHERE receiver_member_id = $1),
                        (SELECT COUNT(*) FROM inquiries WHERE receiver_member_id = $1 AND is_read = false)",
            )
            .bind(id)
            .fetch_one(db(&st)?)
            .await?;
            let mine = user.id == id || user.is_admin();
            let mut o = serde_json::Map::new();
            o.insert("photoCount".into(), Value::from(photos));
            o.insert("totalLikes".into(), Value::from(likes));
            o.insert("totalSaves".into(), Value::from(saves));
            o.insert("totalShares".into(), Value::from(shares));
            o.insert("inquiryCount".into(), if mine { Value::from(inquiries) } else { Value::Null });
            o.insert("unreadInquiryCount".into(), if mine { Value::from(unread) } else { Value::Null });
            Ok(ok_json(200, Some(Value::Object(o))))
        }
        .await,
    )
}

/// @Roles('WM','SA') — 연락처는 가려서(us***@test.com), id 순
async fn all_members(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            auth::require_admin(&st, &headers).await?;
            let rows = sqlx::query_as::<_, MemberRow>(concat!("SELECT ", member_columns!(), " FROM members ORDER BY id"))
                .fetch_all(db(&st)?)
                .await?;
            let list: Vec<Value> = rows.iter().map(|m| member::masked_contact(member::to_response(m))).collect();
            Ok(ok_json(200, Some(Value::Array(list))))
        }
        .await,
    )
}

/// 래퍼 없는 배열. q가 없거나 둘 이상(배열)이면 500, size는 `Number.parseInt`(둘 이상이면 쉼표로 이은 글자) — NaN이면 500.
/// 이름·프로필명 부분 일치(대소문자 무시, Prisma contains처럼 `%`·`_`는 그대로), id 순, 1~30건
async fn search(State(st): State<AppState>, headers: HeaderMap, uri: Uri) -> Response {
    reply(
        async {
            auth::require(&st, &headers).await?;
            let q = query_all(&uri, "q");
            if q.is_empty() {
                // TS `Required request parameter q is not present` → 전역 필터가 400 C002
                return Err(AppError::of(ErrorCode::INVALID_INPUT));
            }
            let sizes = query_all(&uri, "size");
            let n = if sizes.is_empty() { 10.0 } else { js::parse_int10(&sizes.join(",")) };
            if n.is_nan() {
                return Err(AppError::internal("size is not a number"));
            }
            if q.len() > 1 {
                return Err(AppError::internal("TypeError: q.trim is not a function"));
            }
            let term = js::trim(&q[0]);
            if term.is_empty() {
                return Ok(json_response(200, &Value::Array(vec![])));
            }
            let take = n.min(30.0).max(1.0) as i64;
            let rows = sqlx::query_as::<_, MemberRow>(concat!(
                "SELECT ",
                member_columns!(),
                " FROM members WHERE name ILIKE $1 OR profile_name ILIKE $1 ORDER BY id LIMIT $2"
            ))
            .bind(format!("%{term}%"))
            .bind(take)
            .fetch_all(db(&st)?)
            .await?;
            let list: Vec<Value> = rows.iter().map(|m| member::without_contact(member::to_response(m))).collect();
            Ok(json_response(200, &Value::Array(list)))
        }
        .await,
    )
}

// ── 프로필 수정 ─────────────────────────────────────────────────────

/// Spring updateProfile — null 필드는 그대로, 빈 문자열은 비우기(이름은 빈 값 무시). 실제로 바뀐 값이 있을 때만 저장·updated_at 갱신
async fn update_profile(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = auth::parse_id(&raw)?;
            auth::verify_self_or_admin(&user, id)?;
            let db = db(&st)?;
            let m = member::find_or_throw(db, id).await?;
            let b = &p.body;
            let mut n = m.clone();
            if let Some(name) = text(b, "name")?
                && !js::trim(&name).is_empty()
            {
                n.name = js::trim(&name).to_string();
            }
            if let Some(tel) = text(b, "tel")? {
                n.tel = js::trim(&tel).to_string();
            }
            let raw_name = text(b, "profileName")?;
            match member::normalize_profile_name(raw_name.as_deref())? {
                Some(pn) if Some(&pn) != m.profile_name.as_ref() => {
                    if member::profile_name_taken(db, &pn).await? {
                        return Err(AppError::bad_input("이미 사용 중인 프로필 이름입니다."));
                    }
                    n.profile_name = Some(pn);
                }
                _ => {
                    if raw_name.as_deref().is_some_and(|r| js::trim(r).is_empty()) {
                        n.profile_name = None;
                    }
                }
            }
            if let Some(ig) = text(b, "instagramId")? {
                n.instagram_id = member::normalize_instagram_id(Some(&ig))?;
            }
            for (key, slot) in [("avatarUrl", &mut n.avatar_url), ("coverUrl", &mut n.cover_url), ("bio", &mut n.bio)] {
                if let Some(v) = text(b, key)? {
                    *slot = blank_to_null(&v);
                }
            }
            // 화면에서 링크로 열린다 — http(s)만(TS normalizeHttpUrl, 12-12 master)
            if b.get("websiteUrl").is_some_and(|v| !v.is_null()) {
                n.website_url = safe_url::normalize_http_url(b.get("websiteUrl"), "웹사이트 주소", 300)?;
            }
            for (key, slot) in [("location", &mut n.location), ("specialties", &mut n.specialties)] {
                if let Some(v) = text(b, key)? {
                    *slot = blank_to_null(&v);
                }
            }
            // 불리언이 아닌 값은 저장할 때 Prisma가 거부한다(500) — 그 앞의 검사가 먼저
            let mut bad_type = false;
            for (key, slot) in [("publicProfile", &mut n.public_profile), ("emailNotifications", &mut n.email_notifications)] {
                match b.get(key) {
                    None | Some(Value::Null) => {}
                    Some(Value::Bool(v)) => *slot = *v,
                    Some(_) => bad_type = true,
                }
            }
            if let Some(v) = text(b, "portfolioLayout")? {
                n.portfolio_layout = blank_to_null(&v);
            }
            match b.get("portfolioCoverPhotoId") {
                None | Some(Value::Null) => {}
                // BigInt(x) — 정수가 아니면 그 자리에서, 64비트를 넘으면 저장할 때 500
                Some(v) => n.portfolio_cover_photo_id = Some(js::big_int(v).ok_or_else(|| AppError::internal("BigInt 변환 실패"))?),
            }
            if bad_type {
                return Err(AppError::internal("PrismaClientValidationError: 불리언 칸에 다른 값"));
            }
            if !changed(&m, &n) {
                return Ok(ok_json(200, Some(member::to_response(&m))));
            }
            let saved = sqlx::query_as::<_, MemberRow>(concat!(
                "UPDATE members SET name = $1, tel = $2, profile_name = $3, instagram_id = $4, avatar_url = $5, cover_url = $6, bio = $7, \
                 website_url = $8, location = $9, specialties = $10, public_profile = $11, email_notifications = $12, portfolio_layout = $13, \
                 portfolio_cover_photo_id = $14, updated_at = $15 WHERE id = $16 RETURNING ",
                member_columns!()
            ))
            .bind(&n.name)
            .bind(&n.tel)
            .bind(&n.profile_name)
            .bind(&n.instagram_id)
            .bind(&n.avatar_url)
            .bind(&n.cover_url)
            .bind(&n.bio)
            .bind(&n.website_url)
            .bind(&n.location)
            .bind(&n.specialties)
            .bind(n.public_profile)
            .bind(n.email_notifications)
            .bind(&n.portfolio_layout)
            .bind(n.portfolio_cover_photo_id)
            .bind(member::now_ms())
            .bind(m.id)
            .fetch_one(db)
            .await?;
            Ok(ok_json(200, Some(member::to_response(&saved))))
        }
        .await,
    )
}

/// TS saveIfChanged — 수정할 수 있는 칸 중 하나라도 다르면
fn changed(a: &MemberRow, b: &MemberRow) -> bool {
    a.name != b.name
        || a.tel != b.tel
        || a.profile_name != b.profile_name
        || a.instagram_id != b.instagram_id
        || a.avatar_url != b.avatar_url
        || a.cover_url != b.cover_url
        || a.bio != b.bio
        || a.website_url != b.website_url
        || a.location != b.location
        || a.specialties != b.specialties
        || a.public_profile != b.public_profile
        || a.email_notifications != b.email_notifications
        || a.portfolio_layout != b.portfolio_layout
        || a.portfolio_cover_photo_id != b.portfolio_cover_photo_id
}

// ── 탈퇴 ─────────────────────────────────────────────────────────────

/// Spring MemberService.deleteAccount와 같은 범위·순서 — 한 트랜잭션. 팔로우·예약·납품·약속·모임 등은 남는다.
/// 없는 회원이면 아무것도 지우지 않고 성공
const DELETE_ACCOUNT: [&str; 30] = [
    "DELETE FROM photo_likes WHERE photo_id IN (SELECT id FROM photos WHERE member_id = $1)",
    "DELETE FROM photo_saves WHERE photo_id IN (SELECT id FROM photos WHERE member_id = $1)",
    // 남의 보드에 담긴 내 사진
    "DELETE FROM moodboard_items WHERE photo_id IN (SELECT id FROM photos WHERE member_id = $1)",
    "DELETE FROM photo_shares WHERE photo_id IN (SELECT id FROM photos WHERE member_id = $1)",
    "DELETE FROM photo_tags WHERE photo_id IN (SELECT id FROM photos WHERE member_id = $1)",
    "DELETE FROM series_photos WHERE photo_id IN (SELECT id FROM photos WHERE member_id = $1)",
    // 내 사진에 달린 댓글
    "DELETE FROM comments WHERE photo_id IN (SELECT id FROM photos WHERE member_id = $1)",
    // 스팟 자체는 남긴다
    "DELETE FROM photo_spots WHERE photo_id IN (SELECT id FROM photos WHERE member_id = $1)",
    "DELETE FROM photo_likes WHERE member_id = $1",
    "DELETE FROM photo_saves WHERE member_id = $1",
    "DELETE FROM series_photos WHERE series_id IN (SELECT id FROM series WHERE member_id = $1)",
    "DELETE FROM series_appreciations WHERE series_id IN (SELECT id FROM series WHERE member_id = $1)",
    // 남의 작업에 남긴 감상
    "DELETE FROM series_appreciations WHERE member_id = $1",
    "DELETE FROM moodboard_items WHERE moodboard_id IN (SELECT id FROM moodboards WHERE member_id = $1)",
    "DELETE FROM moodboards WHERE member_id = $1",
    "DELETE FROM series WHERE member_id = $1",
    "DELETE FROM photos WHERE member_id = $1",
    "DELETE FROM inquiries WHERE receiver_member_id = $1",
    "DELETE FROM password_reset_tokens WHERE member_id = $1",
    // 남의 사진에 남긴 내 댓글
    "DELETE FROM comments WHERE member_id = $1",
    "DELETE FROM member_blocks WHERE blocker_id = $1 OR blocked_id = $1",
    // 출사 투표 응답·베스트 포토 표·스토리·AI 추천 기록·캘린더 구독 주소
    "DELETE FROM outing_poll_votes WHERE member_id = $1",
    "DELETE FROM gathering_best_votes WHERE member_id = $1",
    // 다음 출사 날짜 투표 응답
    "DELETE FROM gathering_date_votes WHERE member_id = $1",
    "DELETE FROM gathering_stories WHERE member_id = $1",
    "DELETE FROM gathering_ai_recommendations WHERE member_id = $1",
    // 출사 사진 정리 — 나를 표시한 줄, 내가 표시한 줄
    "DELETE FROM gathering_photo_people WHERE member_id = $1 OR tagged_by = $1",
    "DELETE FROM calendar_feed_tokens WHERE member_id = $1",
    // 픽셀 전시장(꾸민 방·캐릭터)
    "DELETE FROM pixel_galleries WHERE member_id = $1",
    "DELETE FROM members WHERE id = $1",
];

async fn delete_account(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = auth::parse_id(&raw)?;
            auth::verify_self_or_admin(&user, id)?;
            let mut tx = db(&st)?.begin().await?;
            for sql in DELETE_ACCOUNT {
                sqlx::query(sql).bind(id).execute(&mut *tx).await?;
            }
            tx.commit().await?;
            tracing::info!("[AUTH] 회원 탈퇴 - memberId={id}, by={}", user.id);
            Ok(ok_json(200, None))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blank_to_null_like_ts() {
        assert_eq!(blank_to_null("  a b "), Some("a b".into()));
        assert_eq!(blank_to_null(" \u{FEFF}"), None);
        // U+0085는 JS 공백이 아니다
        assert_eq!(blank_to_null("\u{85}"), Some("\u{85}".into()));
    }

    #[test]
    fn text_rejects_non_strings() {
        let b: Json = serde_json::from_str(r#"{"a":"x","b":1,"c":null,"d":true}"#).unwrap();
        assert_eq!(text(&b, "a").unwrap().as_deref(), Some("x"));
        assert!(text(&b, "b").is_err());
        assert!(text(&b, "c").unwrap().is_none());
        assert!(text(&b, "d").is_err());
        assert!(text(&b, "z").unwrap().is_none());
    }
}
