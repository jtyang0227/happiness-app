//! 사진 행·응답 — TS photo/photo.mapper.ts toPhotoResponse와 같은 키 순서·값.

use chrono::NaiveDateTime;
use serde_json::{Map, Value};
use sqlx::PgPool;

use crate::js;
use crate::member::local_naive;

#[macro_export]
macro_rules! photo_columns {
    () => {
        "id, member_id, title, image_url, thumbnail_url, description, image_ratio, likes_count, saves_count, shares_count, grid_col_span, \
         dominant_color, color_mood, color_palette, display_order, camera_model, lens_model, aperture, shutter_speed, iso, focal_length, \
         genre, sub_genres, pan_type, magazine_caption, image_right, created_at, updated_at"
    };
}

#[derive(sqlx::FromRow, Debug, Clone)]
pub struct PhotoRow {
    pub id: i64,
    pub member_id: i64,
    pub title: String,
    pub image_url: String,
    pub thumbnail_url: Option<String>,
    pub description: Option<String>,
    pub image_ratio: String,
    pub likes_count: i32,
    pub saves_count: i32,
    pub shares_count: i32,
    pub grid_col_span: i32,
    pub dominant_color: Option<String>,
    pub color_mood: Option<String>,
    pub color_palette: Option<String>,
    pub display_order: Option<i32>,
    pub camera_model: Option<String>,
    pub lens_model: Option<String>,
    pub aperture: Option<String>,
    pub shutter_speed: Option<String>,
    pub iso: Option<i32>,
    pub focal_length: Option<String>,
    pub genre: Option<String>,
    pub sub_genres: Option<String>,
    pub pan_type: Option<String>,
    pub magazine_caption: Option<String>,
    pub image_right: Option<bool>,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

/// 새 사진 — 업로드 두 경로가 채우는 칸만(나머지는 DB 기본값 null, Prisma create와 같음)
pub struct NewPhoto {
    pub member_id: i64,
    pub title: String,
    pub image_url: String,
    pub thumbnail_url: String,
    pub description: Option<String>,
    pub image_ratio: String,
    pub grid_col_span: i32,
    pub dominant_color: String,
    pub color_mood: String,
    pub color_palette: String,
    pub genre: Option<String>,
    pub sub_genres: Option<String>,
}

pub async fn insert(db: &PgPool, p: NewPhoto) -> Result<PhotoRow, sqlx::Error> {
    let now = crate::member::now_ms();
    sqlx::query_as::<_, PhotoRow>(concat!(
        "INSERT INTO photos (member_id, title, image_url, thumbnail_url, description, image_ratio, grid_col_span, dominant_color, color_mood, \
         color_palette, genre, sub_genres, likes_count, saves_count, shares_count, pan_type, image_right, created_at, updated_at) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, 0, 0, 'EDITORIAL', false, $13, $13) RETURNING ",
        photo_columns!()
    ))
    .bind(p.member_id)
    .bind(p.title)
    .bind(p.image_url)
    .bind(p.thumbnail_url)
    .bind(p.description)
    .bind(p.image_ratio)
    .bind(p.grid_col_span)
    .bind(p.dominant_color)
    .bind(p.color_mood)
    .bind(p.color_palette)
    .bind(p.genre)
    .bind(p.sub_genres)
    .bind(now)
    .fetch_one(db)
    .await
}

pub async fn by_id(db: &PgPool, id: i64) -> Result<Option<PhotoRow>, sqlx::Error> {
    sqlx::query_as::<_, PhotoRow>(concat!("SELECT ", photo_columns!(), " FROM photos WHERE id = $1")).bind(id).fetch_optional(db).await
}

/// TS attachMembers — 작성자 이름·아바타·프로필명을 한 번에 채운다(N+1 방지). 없는 회원이면 null 그대로
pub async fn attach_members(db: &PgPool, list: &mut [Value]) -> Result<(), sqlx::Error> {
    let mut ids: Vec<i64> = list.iter().filter_map(|p| p.get("memberId").and_then(Value::as_i64)).collect();
    ids.sort_unstable();
    ids.dedup();
    if ids.is_empty() {
        return Ok(());
    }
    let rows: Vec<(i64, String, Option<String>, Option<String>)> =
        sqlx::query_as("SELECT id, name, avatar_url, profile_name FROM members WHERE id = ANY($1)").bind(&ids).fetch_all(db).await?;
    let by_id: std::collections::HashMap<i64, (String, Option<String>, Option<String>)> =
        rows.into_iter().map(|(id, n, a, p)| (id, (n, a, p))).collect();
    for p in list.iter_mut() {
        let Some(id) = p.get("memberId").and_then(Value::as_i64) else { continue };
        let Some((name, avatar, profile)) = by_id.get(&id) else { continue };
        if let Some(o) = p.as_object_mut() {
            o.insert("memberName".into(), Value::from(name.clone()));
            o.insert("memberAvatarUrl".into(), opt(avatar));
            o.insert("memberProfileName".into(), opt(profile));
        }
    }
    Ok(())
}

/// TS photoError — PhotoController 오류 본문 `{message, status:'error'}`(ApiResponse 아님)
pub fn photo_error(status: u16, message: &str) -> axum::response::Response {
    crate::response::json_response(status, &serde_json::json!({ "message": message, "status": "error" }))
}

pub fn photo_ok(message: &str, data: Value) -> axum::response::Response {
    crate::response::json_response(201, &serde_json::json!({ "data": data, "message": message, "status": "success" }))
}

/// Spring ImageVariantUtil.deriveUrl — `_1024.`가 든 주소만 크기별 주소로(첫 번째만)
fn derive_url(url: &str, size: u32) -> String {
    url.replacen("_1024.", &format!("_{size}."), 1)
}

/// '["FASHION","LIFESTYLE"]' → ["FASHION","LIFESTYLE"] (Spring parseSubGenres, 중복 그대로)
fn parse_sub_genres(raw: Option<&str>) -> Vec<String> {
    let Some(raw) = raw.filter(|r| !js::trim(r).is_empty()) else { return Vec::new() };
    let cleaned: String = js::trim(raw).chars().filter(|&c| c != '[' && c != ']' && c != '"' && !js::is_space(c)).collect();
    if cleaned.is_empty() { Vec::new() } else { cleaned.split(',').map(str::to_string).collect() }
}

fn opt(v: &Option<String>) -> Value {
    v.as_deref().map(Value::from).unwrap_or(Value::Null)
}

/// TS toPhotoResponse — Lombok isLiked/isSaved라 키는 liked·saved, 작성자·태그는 null
pub fn to_response(p: &PhotoRow) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(p.id));
    o.insert("memberId".into(), Value::from(p.member_id));
    o.insert("memberName".into(), Value::Null);
    o.insert("memberAvatarUrl".into(), Value::Null);
    o.insert("memberProfileName".into(), Value::Null);
    o.insert("title".into(), Value::from(p.title.as_str()));
    o.insert("imageUrl".into(), Value::from(p.image_url.as_str()));
    o.insert("thumbnailUrl".into(), opt(&p.thumbnail_url));
    o.insert("imageUrl512".into(), Value::from(derive_url(&p.image_url, 512)));
    o.insert("imageUrl128".into(), Value::from(derive_url(&p.image_url, 128)));
    o.insert("description".into(), opt(&p.description));
    o.insert("imageRatio".into(), Value::from(p.image_ratio.as_str()));
    o.insert("likesCount".into(), Value::from(p.likes_count));
    o.insert("savesCount".into(), Value::from(p.saves_count));
    o.insert("sharesCount".into(), Value::from(p.shares_count));
    o.insert("gridColSpan".into(), Value::from(p.grid_col_span));
    o.insert("dominantColor".into(), opt(&p.dominant_color));
    o.insert("colorMood".into(), opt(&p.color_mood));
    o.insert("colorPalette".into(), opt(&p.color_palette));
    o.insert("displayOrder".into(), p.display_order.map(Value::from).unwrap_or(Value::Null));
    o.insert("tags".into(), Value::Null);
    o.insert("cameraModel".into(), opt(&p.camera_model));
    o.insert("lensModel".into(), opt(&p.lens_model));
    o.insert("aperture".into(), opt(&p.aperture));
    o.insert("shutterSpeed".into(), opt(&p.shutter_speed));
    o.insert("iso".into(), p.iso.map(Value::from).unwrap_or(Value::Null));
    o.insert("focalLength".into(), opt(&p.focal_length));
    o.insert("genre".into(), opt(&p.genre));
    o.insert("subGenres".into(), Value::from(parse_sub_genres(p.sub_genres.as_deref())));
    o.insert("panType".into(), Value::from(p.pan_type.as_deref().unwrap_or("EDITORIAL")));
    o.insert("magazineCaption".into(), opt(&p.magazine_caption));
    o.insert("imageRight".into(), Value::from(p.image_right.unwrap_or(false)));
    o.insert("createdAt".into(), Value::from(local_naive(p.created_at)));
    o.insert("updatedAt".into(), Value::from(local_naive(p.updated_at)));
    o.insert("liked".into(), Value::from(false));
    o.insert("saved".into(), Value::from(false));
    Value::Object(o)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn helpers_like_ts() {
        assert_eq!(derive_url("https://x/photos/a_1024.png", 512), "https://x/photos/a_512.png");
        assert_eq!(derive_url("https://x/photos/a.png", 128), "https://x/photos/a.png");
        assert_eq!(parse_sub_genres(Some(r#"["FASHION", "LIFESTYLE"]"#)), vec!["FASHION", "LIFESTYLE"]);
        assert_eq!(parse_sub_genres(Some("  ")), Vec::<String>::new());
        assert_eq!(parse_sub_genres(Some("[]")), Vec::<String>::new());
        assert_eq!(parse_sub_genres(Some("A,,B")), vec!["A", "", "B"]);
        assert_eq!(parse_sub_genres(None), Vec::<String>::new());
    }
}
