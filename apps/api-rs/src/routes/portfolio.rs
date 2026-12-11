//! 포트폴리오 경로(R4c) — TS portfolio/portfolio.controller.ts 1:1.
//! 공개(래퍼 없는 JSON): 작가 포트폴리오(사진·작업·팔로우 수·예약 받는 중), 템플릿 설정.
//! 로그인: 템플릿·"직접 구성" 저장(본인·관리자) — 구성·스타일 검증은 crate::layout.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::Uri;
use axum::response::Response;
use axum::routing::{get, put};
use serde_json::{Map, Value, json};
use sqlx::{PgPool, Postgres, QueryBuilder};

use super::{db, reply, split};
use crate::AppState;
use crate::auth;
use crate::error::{AppError, AppResult};
use crate::layout::{self, Bad};
use crate::member::{self, MemberRow, now_ms};
use crate::photo::{self, PhotoRow};
use crate::response::{fail_body, json_response};
use crate::{member_columns, photo_columns, proxy};

const TEMPLATES: [&str; 9] = ["SCRL", "EDITORIAL", "FILM", "SPLIT", "MOSAIC", "MAGAZINE", "MINIMAL", "DARK_ROOM", "BLOCKS"];
const NOT_FOUND: &str = "포트폴리오를 찾을 수 없습니다.";

#[derive(sqlx::FromRow)]
struct PortfolioMember {
    #[sqlx(flatten)]
    m: MemberRow,
    portfolio_template: Option<String>,
    portfolio_style_json: Option<String>,
    portfolio_sections_json: Option<String>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/portfolio/{profile_name}", get(portfolio))
        .route("/api/portfolio/{profile_name}/config", get(config))
        .route("/api/portfolio/{profile_name}/template", put(update_template))
}

/// decodeURIComponent — `%` 뒤가 16진 두 자리가 아니거나 UTF-8이 깨지면 None
fn decode_component(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let h = b.get(i + 1..i + 3)?;
            let hex = std::str::from_utf8(h).ok().filter(|t| t.bytes().all(|c| c.is_ascii_hexdigit()))?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// `:profileName` 자리(경로 네 번째 조각). 풀 수 없으면 None → TS로 넘겨 같은 응답을 받게 한다
fn profile_name(uri: &Uri) -> Option<String> {
    uri.path().split('/').nth(3).and_then(decode_component)
}

/// 본문 없는 상태 응답 (TS EmptyResponseError)
fn empty(status: u16) -> Response {
    axum::response::IntoResponse::into_response(axum::http::StatusCode::from_u16(status).unwrap_or(axum::http::StatusCode::INTERNAL_SERVER_ERROR))
}

fn raw(status: u16, v: &Value) -> Response {
    json_response(status, v)
}

async fn find(db: &PgPool, profile_name: &str) -> AppResult<Option<PortfolioMember>> {
    Ok(sqlx::query_as::<_, PortfolioMember>(concat!(
        "SELECT ",
        member_columns!(),
        ", portfolio_template, portfolio_style_json, portfolio_sections_json FROM members WHERE profile_name = $1 LIMIT 1"
    ))
    .bind(profile_name)
    .fetch_optional(db)
    .await?)
}

/// 검증기 400 — 사유에 외짝 서로게이트가 있으면 JSON.stringify처럼 `\udXXX`로 쓴다
fn bad_response(b: Bad) -> Response {
    match String::from_utf16(&b.0) {
        Ok(msg) => axum::response::IntoResponse::into_response(AppError::status(400, msg)),
        Err(_) => {
            let mut quoted = String::new();
            layout::quote_units(&mut quoted, &b.0);
            let body = fail_body("400", "").to_string().replacen("\"message\":\"\"", &format!("\"message\":{quoted}"), 1);
            let mut res = axum::response::IntoResponse::into_response((axum::http::StatusCode::BAD_REQUEST, body));
            res.headers_mut().insert(axum::http::header::CONTENT_TYPE, axum::http::HeaderValue::from_static("application/json; charset=utf-8"));
            res
        }
    }
}

async fn portfolio(State(st): State<AppState>, req: Request) -> Response {
    let Some(name) = profile_name(req.uri()) else { return proxy::forward(State(st), req).await };
    reply(
        async {
            let db = db(&st)?;
            let Some(pm) = find(db, &name).await? else { return Ok(empty(404)) };
            let m = pm.m;
            if !m.public_profile {
                return Ok(raw(403, &json!({ "status": "private", "message": "비공개 포트폴리오입니다." })));
            }
            let photos_q = sqlx::query_as::<_, PhotoRow>(concat!(
                "SELECT ",
                photo_columns!(),
                " FROM photos WHERE member_id = $1 ORDER BY created_at DESC, id DESC"
            ))
            .bind(m.id)
            .fetch_all(db);
            let followers_q = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM follows WHERE following_id = $1").bind(m.id).fetch_one(db);
            let following_q = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM follows WHERE follower_id = $1").bind(m.id).fetch_one(db);
            let avail_q = sqlx::query_scalar::<_, Option<bool>>("SELECT is_active FROM booking_availability WHERE member_id = $1 LIMIT 1")
                .bind(m.id)
                .fetch_optional(db);
            let (rows, followers, following, avail) = tokio::try_join!(photos_q, followers_q, following_q, avail_q)?;
            let series = super::series::public_list(db, m.id).await?;

            let total_likes: i64 = rows.iter().map(|p| p.likes_count as i64).sum();
            let photos: Vec<Value> = rows.iter().map(photo::to_response).collect();
            let photo_count = photos.len();
            let mut o = Map::new();
            o.insert("member".into(), member::without_contact(member::to_response(&m)));
            o.insert("photos".into(), Value::Array(photos));
            o.insert("photoCount".into(), Value::from(photo_count));
            o.insert("series".into(), Value::Array(series));
            o.insert("followerCount".into(), Value::from(followers));
            o.insert("followingCount".into(), Value::from(following));
            o.insert("totalLikes".into(), Value::from(total_likes));
            o.insert("acceptingBookings".into(), Value::from(avail.flatten() == Some(true)));
            Ok(raw(200, &Value::Object(o)))
        }
        .await,
    )
}

async fn config(State(st): State<AppState>, req: Request) -> Response {
    let Some(name) = profile_name(req.uri()) else { return proxy::forward(State(st), req).await };
    reply(
        async {
            let Some(pm) = find(db(&st)?, &name).await? else { return Err(AppError::status(404, NOT_FOUND)) };
            Ok(raw(
                200,
                &json!({
                    "template": pm.portfolio_template.as_deref().unwrap_or("EDITORIAL"),
                    "styleJson": pm.portfolio_style_json,
                    "sectionsJson": pm.portfolio_sections_json,
                }),
            ))
        }
        .await,
    )
}

async fn update_template(State(st): State<AppState>, req: Request) -> Response {
    let Some(name) = profile_name(req.uri()) else { return proxy::forward(State(st), req).await };
    reply(
        async {
            let parts = split(req, true).await?;
            let user = auth::require(&st, &parts.headers).await?;
            let body = parts.body;
            let db = db(&st)?;
            let Some(pm) = find(db, &name).await? else { return Err(AppError::status(404, NOT_FOUND)) };
            if !user.is_admin() && pm.m.id != user.id {
                return Ok(raw(403, &json!({ "message": "본인의 포트폴리오만 수정할 수 있습니다." })));
            }

            let template = match body.get("template") {
                None | Some(Value::Null) => None,
                // Spring은 (String) 캐스트 — 문자열이 아니면 ClassCastException(500)
                Some(Value::String(t)) => {
                    if !TEMPLATES.contains(&t.as_str()) {
                        return Ok(raw(400, &json!({ "message": "유효하지 않은 템플릿입니다." })));
                    }
                    Some(t.clone())
                }
                Some(_) => return Err(AppError::internal("TypeError: template is not a String")),
            };
            let style = if body.contains_key("styleJson") {
                match layout::normalize_style(layout::as_json_text(body.get("styleJson")).as_deref()) {
                    Ok(v) => Some(v),
                    Err(b) => return Ok(bad_response(b)),
                }
            } else {
                None
            };
            let sections = if body.contains_key("sectionsJson") {
                match layout::normalize_sections(layout::as_json_text(body.get("sectionsJson")).as_deref()) {
                    Ok(v) => Some(v),
                    Err(b) => return Ok(bad_response(b)),
                }
            } else {
                None
            };

            // Hibernate @PreUpdate처럼 실제로 바뀐 값이 있을 때만 저장(updated_at 갱신)
            let changed = template.as_ref().is_some_and(|t| pm.portfolio_template.as_ref() != Some(t))
                || style.as_ref().is_some_and(|s| *s != pm.portfolio_style_json)
                || sections.as_ref().is_some_and(|s| *s != pm.portfolio_sections_json);
            let (tpl, sec, sty) = if changed {
                let mut qb = QueryBuilder::<Postgres>::new("UPDATE members SET updated_at = ");
                qb.push_bind(now_ms());
                if let Some(t) = &template {
                    qb.push(", portfolio_template = ").push_bind(t.clone());
                }
                if let Some(s) = &style {
                    qb.push(", portfolio_style_json = ").push_bind(s.clone());
                }
                if let Some(s) = &sections {
                    qb.push(", portfolio_sections_json = ").push_bind(s.clone());
                }
                qb.push(" WHERE id = ").push_bind(pm.m.id);
                qb.push(" RETURNING portfolio_template, portfolio_sections_json, portfolio_style_json");
                qb.build_query_as::<(Option<String>, Option<String>, Option<String>)>().fetch_one(db).await?
            } else {
                (pm.portfolio_template, pm.portfolio_sections_json, pm.portfolio_style_json)
            };
            Ok(raw(200, &json!({ "status": "success", "template": tpl, "sectionsJson": sec, "styleJson": sty })))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_like_decode_uri_component() {
        assert_eq!(decode_component("a%2Fb%20c+d").as_deref(), Some("a/b c+d"));
        assert_eq!(decode_component("%ED%95%9C").as_deref(), Some("한"));
        assert_eq!(decode_component("%ZZ"), None);
        assert_eq!(decode_component("%E0%A4"), None);
        assert_eq!(decode_component("%ED%A0%80"), None);
        assert_eq!(decode_component("50%"), None);
    }
}
