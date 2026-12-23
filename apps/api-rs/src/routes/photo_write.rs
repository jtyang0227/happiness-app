//! 사진 쓰기 경로(R5a) — TS photo/photo.controller.ts의 쓰기 + photo-command.service.ts 1:1.
//! 등록·수정·삭제·순서, 태그 추가·삭제, 좋아요·저장(취소 포함), 공유. AI 태그(`POST /{id}/auto-tags`)는 autotag.rs.
//! 응답은 `{data?, message, status:'success'}`, 오류는 `{message, status:'error'}`(ApiResponse 아님).
//! TS는 본문 값을 검사 없이 Prisma에 넘기므로, 타입이 틀린 값(글자 칸에 숫자 등)은 저장 직전 500 C001 — 같은 지점에서 같은 결과를 낸다.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{delete, post, put};
use serde_json::{Value, json};
use sqlx::{PgPool, Postgres, QueryBuilder};

use super::series::{Val, bool_val, int_val, push_val, text_val};
use super::{Path, db, query, reply, required_long, split};
use crate::AppState;
use crate::auth::{self, AuthUser};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::js;
use crate::member::now_ms;
use crate::photo::{self, PhotoRow, photo_error};
use crate::photo_columns;
use crate::response::{ErrorCode, json_response};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/photos", post(create))
        .route("/api/photos/reorder", put(reorder))
        .route("/api/photos/{id}", put(update).delete(remove))
        .route("/api/photos/{id}/tags", post(add_tag))
        .route("/api/photos/{id}/tags/{tag_id}", delete(remove_tag))
        .route("/api/photos/{id}/likes", post(like).delete(unlike))
        .route("/api/photos/{id}/saves", post(save).delete(unsave))
        .route("/api/photos/{id}/shares", post(share))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// TS ok(message) / ok(message, data)
fn done(status: u16, message: &str, data: Option<Value>) -> Response {
    match data {
        Some(d) => json_response(status, &json!({ "data": d, "message": message, "status": "success" })),
        None => json_response(status, &json!({ "message": message, "status": "success" })),
    }
}

fn type_error(what: &str) -> AppError {
    AppError::internal(format!("TypeError: {what}"))
}

fn big_int_err() -> AppError {
    AppError::internal("BigInt 변환 실패")
}

fn present<'a>(m: &'a Json, key: &str) -> Option<&'a Value> {
    m.get(key).filter(|v| !v.is_null())
}

/// TS selfOrAdmin — `user.id === Number(ownerId) || isAdmin(user)`
pub(crate) fn self_or_admin(user: &AuthUser, owner: f64) -> bool {
    user.id as f64 == owner || user.is_admin()
}

/// TS blank — null·undefined는 빈 값, 글자가 아니면 `.trim()`이 없어 TypeError(500)
fn blank(v: Option<&Value>, name: &str) -> AppResult<bool> {
    match v {
        None => Ok(true),
        Some(Value::String(s)) => Ok(js::trim(s).is_empty()),
        Some(_) => Err(type_error(&format!("{name}.trim is not a function"))),
    }
}

/// gridColSpan 범위 검사 — JS 비교(`x >= 1 && x <= 12`)는 값을 숫자로 바꿔 본다. 통과한 값이 숫자가 아니면 Prisma가 거부(Invalid)
fn col_span(v: &Value) -> Option<Val> {
    let n = js::to_number(v);
    (1.0..=12.0).contains(&n).then(|| int_val(v))
}

pub(crate) async fn photo_or_404(db: &PgPool, id: i64) -> AppResult<Result<PhotoRow, Response>> {
    match photo::by_id(db, id).await.map_err(sql_err)? {
        Some(p) => Ok(Ok(p)),
        None => Ok(Err(photo_error(404, "사진을 찾을 수 없습니다."))),
    }
}

// ---------- 등록 ----------

async fn create(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let b = &p.body;
        let Some(member) = present(b, "memberId") else { return Ok(photo_error(400, "memberId는 필수입니다.")) };
        if !self_or_admin(&user, js::to_number(member)) {
            return Ok(photo_error(403, "본인 명의로만 사진을 등록할 수 있습니다."));
        }
        if blank(present(b, "title"), "title")? {
            return Ok(photo_error(400, "사진 제목은 필수입니다."));
        }
        if blank(present(b, "imageUrl"), "imageUrl")? {
            return Ok(photo_error(400, "이미지 URL은 필수입니다."));
        }
        // 사진 주소는 납품 화면에서 내려받기 링크(<a href>)가 된다 — javascript:·data: 주소를 막는다(길이는 DB 열 255자)
        let image_url = b.get("imageUrl").and_then(Value::as_str).unwrap_or_default();
        if crate::safe_url::has_non_http_scheme(image_url) {
            return Ok(photo_error(400, "이미지 주소는 http 또는 https 주소여야 합니다."));
        }
        if image_url.encode_utf16().count() > 255 {
            return Ok(photo_error(400, "이미지 주소는 255자 이하여야 합니다."));
        }
        let col = present(b, "gridColSpan").and_then(col_span).unwrap_or(Val::Int(6));
        // 객체 리터럴 순서대로 — member_id의 BigInt 변환이 먼저 실패한다
        let member_id = js::big_int(member).ok_or_else(big_int_err)?;
        let s = |k: &str| b.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
        let thumb = match b.get("thumbnailUrl") {
            Some(Value::String(t)) if st.storage.is_own_public_url(t) => Some(t.clone()),
            _ => None,
        };
        let text = |k: &str, default: Option<&str>| match present(b, k) {
            None => Val::Text(default.map(str::to_string)),
            Some(v) => text_val(v),
        };
        let fields: Vec<(&str, Val)> = vec![
            ("description", text("description", None)),
            ("image_ratio", text("imageRatio", Some("1:1"))),
            ("grid_col_span", col),
            ("color_mood", text("colorMood", None)),
            ("genre", text("genre", None)),
            ("sub_genres", text("subGenres", None)),
            ("camera_model", text("cameraModel", None)),
            ("lens_model", text("lensModel", None)),
            ("aperture", text("aperture", None)),
            ("shutter_speed", text("shutterSpeed", None)),
            ("focal_length", text("focalLength", None)),
            ("pan_type", text("panType", Some("EDITORIAL"))),
            ("magazine_caption", text("magazineCaption", None)),
            ("image_right", present(b, "imageRight").map(bool_val).unwrap_or(Val::Bool(Some(false)))),
        ];
        // iso는 Int? — 값이 없으면 null
        let iso = match present(b, "iso").map(int_val) {
            None => None,
            Some(Val::Int(i)) => Some(i),
            Some(_) => return Err(AppError::internal("Prisma 값 오류: iso")),
        };
        if let Some((k, _)) = fields.iter().find(|(_, v)| *v == Val::Invalid) {
            return Err(AppError::internal(format!("Prisma 값 오류: {k}")));
        }
        let now = now_ms();
        let mut qb = QueryBuilder::<Postgres>::new(
            "INSERT INTO photos (member_id, title, image_url, thumbnail_url, likes_count, saves_count, shares_count, created_at, updated_at",
        );
        for (k, _) in &fields {
            qb.push(", ").push(*k);
        }
        qb.push(", iso) VALUES (").push_bind(member_id).push(", ").push_bind(s("title")).push(", ").push_bind(s("imageUrl")).push(", ").push_bind(thumb);
        qb.push(", 0, 0, 0, ").push_bind(now).push(", ").push_bind(now);
        for (_, v) in &fields {
            qb.push(", ");
            push_val(&mut qb, v);
        }
        qb.push(", ").push_bind(iso);
        qb.push(concat!(") RETURNING ", photo_columns!()));
        let saved = qb.build_query_as::<PhotoRow>().fetch_one(db(&st)?).await.map_err(sql_err)?;
        Ok(done(201, "사진이 등록되었습니다.", Some(photo::to_response(&saved))))
    }
    .await)
}

// ---------- 수정 ----------

/// 지금 값과 다른지(TS `p[k] !== v`) — 소수 숫자는 저장값과 같아 보여도 다르다(호출하는 쪽이 따로 표시)
fn differs(p: &PhotoRow, k: &str, v: &Val) -> bool {
    let text = |cur: &Option<String>| match v {
        Val::Text(t) => t != cur,
        _ => true,
    };
    let int = |cur: Option<i32>| match v {
        Val::Int(i) => cur != Some(*i),
        _ => true,
    };
    match k {
        "title" => text(&Some(p.title.clone())),
        "description" => text(&p.description),
        "image_ratio" => text(&Some(p.image_ratio.clone())),
        "grid_col_span" => int(Some(p.grid_col_span)),
        "color_mood" => text(&p.color_mood),
        "genre" => text(&p.genre),
        "sub_genres" => text(&p.sub_genres),
        "camera_model" => text(&p.camera_model),
        "lens_model" => text(&p.lens_model),
        "aperture" => text(&p.aperture),
        "shutter_speed" => text(&p.shutter_speed),
        "iso" => int(p.iso),
        "focal_length" => text(&p.focal_length),
        "pan_type" => text(&p.pan_type),
        "magazine_caption" => text(&p.magazine_caption),
        "image_right" => !matches!(v, Val::Bool(b) if *b == p.image_right),
        "display_order" => int(p.display_order),
        _ => true,
    }
}

/// TS saveIfChanged — 바뀐 값이 있을 때만 저장하고 updated_at 갱신. `forced`는 소수처럼 JS 비교로는 늘 다른 값이 있을 때
async fn save_if_changed(db: &PgPool, p: PhotoRow, d: &[(&'static str, Val)], forced: bool) -> AppResult<PhotoRow> {
    if !forced && !d.iter().any(|(k, v)| differs(&p, k, v)) {
        return Ok(p);
    }
    if let Some((k, _)) = d.iter().find(|(_, v)| *v == Val::Invalid) {
        return Err(AppError::internal(format!("Prisma 값 오류: {k}")));
    }
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE photos SET ");
    for (k, v) in d {
        qb.push(*k).push(" = ");
        push_val(&mut qb, v);
        qb.push(", ");
    }
    qb.push("updated_at = ").push_bind(now_ms()).push(" WHERE id = ").push_bind(p.id).push(concat!(" RETURNING ", photo_columns!()));
    qb.build_query_as::<PhotoRow>().fetch_one(db).await.map_err(sql_err)
}

fn is_fraction(v: &Value) -> bool {
    v.as_f64().is_some_and(|n| v.is_number() && n.fract() != 0.0)
}

async fn update(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = auth::parse_id(&raw)?;
        let db = db(&st)?;
        let row = match photo_or_404(db, id).await? {
            Ok(r) => r,
            Err(resp) => return Ok(resp),
        };
        if !self_or_admin(&user, row.member_id as f64) {
            return Ok(photo_error(403, "본인 사진만 수정할 수 있습니다."));
        }
        let b = &p.body;
        let mut d: Vec<(&'static str, Val)> = Vec::new();
        let mut forced = false;
        if !blank(present(b, "title"), "title")? {
            d.push(("title", text_val(present(b, "title").unwrap_or(&Value::Null))));
        }
        let plain = |d: &mut Vec<(&'static str, Val)>, key: &str, col: &'static str| {
            if let Some(v) = present(b, key) {
                d.push((col, text_val(v)));
            }
        };
        plain(&mut d, "description", "description");
        plain(&mut d, "imageRatio", "image_ratio");
        if let Some(v) = present(b, "gridColSpan")
            && let Some(val) = col_span(v)
        {
            forced |= is_fraction(v);
            d.push(("grid_col_span", val));
        }
        if !blank(present(b, "colorMood"), "colorMood")? {
            d.push(("color_mood", text_val(present(b, "colorMood").unwrap_or(&Value::Null))));
        }
        for (key, col) in [("genre", "genre"), ("subGenres", "sub_genres")] {
            if let Some(v) = present(b, key) {
                let Value::String(s) = v else { return Err(type_error(&format!("{key}.trim is not a function"))) };
                d.push((col, Val::Text((!js::trim(s).is_empty()).then(|| s.clone()))));
            }
        }
        plain(&mut d, "cameraModel", "camera_model");
        plain(&mut d, "lensModel", "lens_model");
        plain(&mut d, "aperture", "aperture");
        plain(&mut d, "shutterSpeed", "shutter_speed");
        if let Some(v) = present(b, "iso") {
            forced |= is_fraction(v);
            d.push(("iso", int_val(v)));
        }
        plain(&mut d, "focalLength", "focal_length");
        if !blank(present(b, "panType"), "panType")? {
            d.push(("pan_type", text_val(present(b, "panType").unwrap_or(&Value::Null))));
        }
        plain(&mut d, "magazineCaption", "magazine_caption");
        if let Some(v) = present(b, "imageRight") {
            d.push(("image_right", bool_val(v)));
        }
        let saved = save_if_changed(db, row, &d, forced).await?;
        Ok(done(200, "사진이 수정되었습니다.", Some(photo::to_response(&saved))))
    }
    .await)
}

// ---------- 순서 ----------

/// 본문이 배열이어야 한다(아니면 TS `JSON parse error` → 500). 본인 사진(관리자는 모두)만 바꾸고 나머지·잘못된 항목은 건너뛴다.
/// 항목마다 따로 저장한다 — 중간에 범위를 벗어난 값이 오면 앞의 항목은 저장된 채 500(TS와 같음)
async fn reorder(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let peer_headers = req.headers().clone();
        let (_, body) = req.into_parts();
        let value = crate::body::read_value(&peer_headers, body).await?;
        let user = auth::require(&st, &peer_headers).await?;
        let Some(Value::Array(items)) = value else { return Err(AppError::internal("JSON parse error: expected array")) };
        let db = db(&st)?;
        for item in &items {
            let (Some(id), Some(order)) = (item.get("id").filter(|v| v.is_number()), item.get("displayOrder").filter(|v| v.is_number())) else {
                continue;
            };
            let id = js::int_to_i64(id.as_f64().unwrap_or(f64::NAN).trunc()).ok_or_else(big_int_err)?;
            let Some(p) = photo::by_id(db, id).await.map_err(sql_err)? else { continue };
            if !self_or_admin(&user, p.member_id as f64) {
                continue;
            }
            let order = order.as_f64().unwrap_or(f64::NAN).trunc();
            let val = if (f64::from(i32::MIN)..=f64::from(i32::MAX)).contains(&order) { Val::Int(order as i32) } else { Val::Invalid };
            save_if_changed(db, p, &[("display_order", val)], false).await?;
        }
        Ok(done(200, "순서가 저장되었습니다.", None))
    }
    .await)
}

// ---------- 삭제 ----------

/// 좋아요·저장·무드보드 항목·스팟 연결·공유·태그를 한 번에 지우고, 저장소 변형을 지운 뒤 사진을 지운다.
/// 댓글·신고·시리즈 연결은 TS처럼 남긴다(알려진 갭)
async fn remove(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = auth::parse_id(&raw)?;
        let db = db(&st)?;
        let p = match photo_or_404(db, id).await? {
            Ok(r) => r,
            Err(resp) => return Ok(resp),
        };
        if !self_or_admin(&user, p.member_id as f64) {
            return Ok(photo_error(403, "본인 사진만 삭제할 수 있습니다."));
        }
        let mut tx = db.begin().await.map_err(sql_err)?;
        for table in ["photo_likes", "photo_saves", "moodboard_items", "photo_spots", "photo_shares", "photo_tags"] {
            let mut qb = QueryBuilder::<Postgres>::new("DELETE FROM ");
            qb.push(table).push(" WHERE photo_id = ").push_bind(p.id);
            qb.build().execute(&mut *tx).await.map_err(sql_err)?;
        }
        tx.commit().await.map_err(sql_err)?;
        st.storage.delete_photo_variants(&p.image_url).await;
        sqlx::query("DELETE FROM photos WHERE id = $1").bind(p.id).execute(db).await.map_err(sql_err)?;
        Ok(done(200, "사진이 삭제되었습니다.", None))
    }
    .await)
}

// ---------- 태그 ----------

/// `@RequestParam Double` — 없으면 null, 빈 글자·숫자가 아니면 400 C002. Infinity는 그대로(Prisma가 저장), -0은 0(pg가 글자로 보냄)
fn to_double(uri: &Uri, name: &str) -> AppResult<Option<f64>> {
    let Some(v) = query(uri, name) else { return Ok(None) };
    let n = js::str_to_number(&v);
    if js::trim(&v).is_empty() || n.is_nan() {
        return Err(AppError::of(ErrorCode::INVALID_INPUT));
    }
    Ok(Some(if n == 0.0 { 0.0 } else { n }))
}

async fn add_tag(State(st): State<AppState>, headers: HeaderMap, uri: Uri, Path(raw): Path<String>) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let photo_id = auth::parse_id(&raw)?;
        let member = required_long(&uri, "memberId")?;
        let (x, y) = (to_double(&uri, "positionX")?, to_double(&uri, "positionY")?);
        let db = db(&st)?;
        let p = match photo_or_404(db, photo_id).await? {
            Ok(r) => r,
            Err(resp) => return Ok(resp),
        };
        if !self_or_admin(&user, p.member_id as f64) {
            return Ok(photo_error(403, "내 사진에만 태그할 수 있습니다."));
        }
        let member_id = js::int_to_i64(member).ok_or_else(big_int_err)?;
        let name: Option<String> = sqlx::query_scalar("SELECT name FROM members WHERE id = $1").bind(member_id).fetch_optional(db).await.map_err(sql_err)?;
        let Some(name) = name else { return Ok(photo_error(404, "태그할 회원을 찾을 수 없습니다.")) };
        let dup: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM photo_tags WHERE photo_id = $1 AND member_id = $2")
            .bind(p.id)
            .bind(member_id)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
        if dup > 0 {
            return Ok(photo_error(400, "이미 태그된 사용자입니다."));
        }
        sqlx::query("INSERT INTO photo_tags (photo_id, member_id, member_name, positionx, positiony, created_at) VALUES ($1, $2, $3, $4, $5, $6)")
            .bind(p.id)
            .bind(member_id)
            .bind(name)
            .bind(x)
            .bind(y)
            .bind(now_ms())
            .execute(db)
            .await
            .map_err(sql_err)?;
        Ok(done(201, "사용자가 태그되었습니다.", None))
    }
    .await)
}

async fn remove_tag(State(st): State<AppState>, headers: HeaderMap, Path((raw, raw_tag)): Path<(String, String)>) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let photo_id = auth::parse_id(&raw)?;
        let tag_id = auth::parse_id(&raw_tag)?;
        let db = db(&st)?;
        let p = photo::by_id(db, photo_id).await.map_err(sql_err)?;
        let tag: Option<(i64, i64, i64)> =
            sqlx::query_as("SELECT id, photo_id, member_id FROM photo_tags WHERE id = $1").bind(tag_id).fetch_optional(db).await.map_err(sql_err)?;
        let (Some(p), Some((tag_id, tag_photo, tag_member))) = (p, tag) else { return Ok(photo_error(404, "태그를 찾을 수 없습니다.")) };
        if tag_photo != photo_id {
            return Ok(photo_error(404, "태그를 찾을 수 없습니다."));
        }
        if user.id != p.member_id && user.id != tag_member && !user.is_admin() {
            return Ok(photo_error(403, "이 태그를 지울 권한이 없습니다."));
        }
        sqlx::query("DELETE FROM photo_tags WHERE id = $1").bind(tag_id).execute(db).await.map_err(sql_err)?;
        Ok(done(200, "태그가 제거되었습니다.", None))
    }
    .await)
}

// ---------- 좋아요·저장 ----------

#[derive(Clone, Copy)]
enum Kind {
    Like,
    Save,
}

/// 기록 테이블 + 사진 카운터(+updated_at). 올릴 때는 `+ 1`, 내릴 때는 읽은 값에서 1을 뺀 값(0 아래로는 안 감)
async fn toggle(st: &AppState, headers: &HeaderMap, uri: &Uri, raw: &str, kind: Kind, on: bool) -> AppResult<Response> {
    let user = auth::require(st, headers).await?;
    let photo_id = auth::parse_id(raw)?;
    let member = required_long(uri, "memberId")?;
    if !self_or_admin(&user, member) {
        return Ok(photo_error(403, "본인 계정으로만 할 수 있습니다."));
    }
    let db = db(st)?;
    let p = match photo_or_404(db, photo_id).await? {
        Ok(r) => r,
        Err(resp) => return Ok(resp),
    };
    let member_id = js::int_to_i64(member).ok_or_else(big_int_err)?;
    let (table, counter, current) = match kind {
        Kind::Like => ("photo_likes", "likes_count", p.likes_count),
        Kind::Save => ("photo_saves", "saves_count", p.saves_count),
    };
    let mut qb = QueryBuilder::<Postgres>::new("SELECT COUNT(*) FROM ");
    qb.push(table).push(" WHERE photo_id = ").push_bind(p.id).push(" AND member_id = ").push_bind(member_id);
    let exists = qb.build_query_scalar::<i64>().fetch_one(db).await.map_err(sql_err)? > 0;
    let msg = |like: &'static str, save: &'static str| match kind {
        Kind::Like => like,
        Kind::Save => save,
    };
    let now = now_ms();
    if on {
        if exists {
            return Ok(photo_error(400, msg("이미 좋아요한 사진입니다.", "이미 저장한 사진입니다.")));
        }
        let mut qb = QueryBuilder::<Postgres>::new("INSERT INTO ");
        qb.push(table).push(" (photo_id, member_id, created_at) VALUES (").push_bind(p.id).push(", ").push_bind(member_id).push(", ").push_bind(now).push(")");
        qb.build().execute(db).await.map_err(sql_err)?;
        let mut qb = QueryBuilder::<Postgres>::new("UPDATE photos SET ");
        qb.push(counter).push(" = ").push(counter).push(" + 1, updated_at = ").push_bind(now).push(" WHERE id = ").push_bind(p.id);
        qb.build().execute(db).await.map_err(sql_err)?;
        return Ok(done(201, msg("좋아요가 추가되었습니다.", "사진이 저장되었습니다."), None));
    }
    if !exists {
        return Ok(photo_error(400, msg("좋아요 기록이 없습니다.", "저장 기록이 없습니다.")));
    }
    let mut qb = QueryBuilder::<Postgres>::new("DELETE FROM ");
    qb.push(table).push(" WHERE photo_id = ").push_bind(p.id).push(" AND member_id = ").push_bind(member_id);
    qb.build().execute(db).await.map_err(sql_err)?;
    let mut qb = QueryBuilder::<Postgres>::new("UPDATE photos SET ");
    qb.push(counter).push(" = ").push_bind((current - 1).max(0)).push(", updated_at = ").push_bind(now).push(" WHERE id = ").push_bind(p.id);
    qb.build().execute(db).await.map_err(sql_err)?;
    Ok(done(200, msg("좋아요가 취소되었습니다.", "저장이 취소되었습니다."), None))
}

async fn like(State(st): State<AppState>, headers: HeaderMap, uri: Uri, Path(raw): Path<String>) -> Response {
    reply(toggle(&st, &headers, &uri, &raw, Kind::Like, true).await)
}

async fn unlike(State(st): State<AppState>, headers: HeaderMap, uri: Uri, Path(raw): Path<String>) -> Response {
    reply(toggle(&st, &headers, &uri, &raw, Kind::Like, false).await)
}

async fn save(State(st): State<AppState>, headers: HeaderMap, uri: Uri, Path(raw): Path<String>) -> Response {
    reply(toggle(&st, &headers, &uri, &raw, Kind::Save, true).await)
}

async fn unsave(State(st): State<AppState>, headers: HeaderMap, uri: Uri, Path(raw): Path<String>) -> Response {
    reply(toggle(&st, &headers, &uri, &raw, Kind::Save, false).await)
}

// ---------- 공유 ----------

async fn share(State(st): State<AppState>, headers: HeaderMap, uri: Uri, Path(raw): Path<String>) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let photo_id = auth::parse_id(&raw)?;
        let member = required_long(&uri, "memberId")?;
        let Some(platform) = query(&uri, "platform") else { return Err(AppError::of(ErrorCode::INVALID_INPUT)) };
        if !self_or_admin(&user, member) {
            return Ok(photo_error(403, "본인 계정으로만 할 수 있습니다."));
        }
        let db = db(&st)?;
        let p = match photo_or_404(db, photo_id).await? {
            Ok(r) => r,
            Err(resp) => return Ok(resp),
        };
        let member_id = js::int_to_i64(member).ok_or_else(big_int_err)?;
        let now = now_ms();
        sqlx::query("INSERT INTO photo_shares (photo_id, member_id, platform, created_at) VALUES ($1, $2, $3, $4)")
            .bind(p.id)
            .bind(member_id)
            .bind(platform)
            .bind(now)
            .execute(db)
            .await
            .map_err(sql_err)?;
        sqlx::query("UPDATE photos SET shares_count = shares_count + 1, updated_at = $1 WHERE id = $2").bind(now).bind(p.id).execute(db).await.map_err(sql_err)?;
        Ok(done(201, "사진이 공유되었습니다.", None))
    }
    .await)
}
