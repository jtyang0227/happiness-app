//! 픽셀 전시장(2026-12-21) — 작가가 도트 방에 사진을 걸고, 방문객이 캐릭터로 걸어 다니며 본다.
//! 공개: `GET /api/portfolio/{profileName}/gallery`(공개 포트폴리오 + 공개한 전시장만, 아니면 404).
//! 로그인: `GET/PUT /api/gallery/mine`(회원당 1행 `pixel_galleries`). 응답은 래퍼 없는 JSON.
//! 배치(layout)·캐릭터(avatar)는 서버가 검증·정규화해서 저장한다 — 모르는 키는 버리고, 액자 사진은 내 사진만.

use std::collections::{HashMap, HashSet};

use axum::Router;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::routing::get;
use chrono::NaiveDateTime;
use serde_json::{Map, Value, json};
use sqlx::PgPool;

use super::{db, decode_component, photo_sale, reply, split};
use crate::AppState;
use crate::auth;
use crate::error::{AppError, AppResult};
use crate::member::{local_naive, now_ms};
use crate::photo::{self, PhotoRow};
use crate::response::json_response;
use crate::{fallback, photo_columns};

pub const MAX_FRAMES: usize = 40;
pub const MAX_RAW: usize = 64 * 1024;
pub const THEMES: [&str; 4] = ["wood", "stone", "mint", "night"];
pub const FACES: [(&str, i64, i64); 4] = [("up", 0, -1), ("down", 0, 1), ("left", -1, 0), ("right", 1, 0)];

/// 평면 한 줄 — (바닥을 깔면 true·벽으로 막으면 false, x1, y1, x2, y2) 양 끝 포함
pub type HallOp = (bool, i64, i64, i64, i64);

pub struct Hall {
    pub id: &'static str,
    pub w: i64,
    pub h: i64,
    /// 가벽 수(실제 이동식 가벽 수)
    pub partitions: usize,
    /// 처음엔 전부 벽 — 순서대로 바닥을 깔고 다시 막는다(고정 벽·기둥·창고·출입구 턱)
    pub ops: &'static [HallOp],
    /// 출입문 칸(벽이지만 액자는 못 건다)
    pub doors: &'static [(i64, i64)],
}

/// 노들갤러리 전시장 — 노들섬 누리집 평면도(2023-09)를 한 칸 1.25m로 옮겼다.
/// 1관 30×35m(고정 벽 一자·ㄷ자, 오른쪽 위 작은 방, 창고·화장실 자리 막힘, 출입문 4),
/// 2관 30×20m ㄱ자(기둥 1, 고정 ㄱ자 벽, 출입문 2).
/// 웹 `galleryLogic.ts` HALLS와 같아야 한다(두 곳 테스트가 벽 칸 수 278·173을 같이 본다).
pub const HALLS: [Hall; 2] = [
    Hall {
        id: "hall1",
        w: 26,
        h: 30,
        partitions: 14,
        ops: &[
            (true, 1, 1, 24, 28),
            (false, 17, 13, 20, 20),
            (false, 17, 21, 24, 28),
            (false, 13, 1, 16, 2),
            (false, 1, 9, 2, 12),
            (false, 23, 9, 24, 12),
            (false, 9, 27, 12, 28),
            (false, 17, 1, 17, 9),
            (false, 17, 9, 24, 9),
            (true, 19, 9, 21, 9),
            (false, 5, 9, 12, 9),
            (false, 5, 13, 12, 13),
            (false, 12, 13, 12, 21),
            (false, 5, 21, 12, 21),
        ],
        doors: &[(14, 2), (15, 2), (2, 10), (2, 11), (23, 10), (23, 11), (10, 27), (11, 27)],
    },
    Hall {
        id: "hall2",
        w: 26,
        h: 18,
        partitions: 8,
        ops: &[
            (true, 1, 1, 24, 8),
            (true, 9, 9, 24, 16),
            (false, 13, 1, 16, 2),
            (false, 13, 15, 16, 16),
            (false, 12, 9, 12, 9),
            (false, 17, 9, 21, 9),
            (false, 17, 9, 17, 12),
        ],
        doors: &[(14, 2), (15, 2), (14, 15), (15, 15)],
    },
];

fn hall(room: &str) -> Option<&'static Hall> {
    HALLS.iter().find(|h| h.id == room)
}
/// 캐릭터 조각 — (키, 고를 수 있는 개수)
/// kind 0 사람 / 1~12 작은 동물, fur 동물 털 색 — 웹 `AVATAR_COUNTS`와 같아야 한다
pub const AVATAR_PARTS: [(&str, i64); 7] =
    [("kind", 13), ("fur", 8), ("hair", 6), ("hairColor", 8), ("skin", 5), ("outfit", 5), ("outfitColor", 8)];
const NOT_OPEN: &str = "아직 문을 열지 않은 전시장이에요.";

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/portfolio/{profile_name}/gallery", get(public_gallery))
        .route("/api/gallery/mine", get(mine).put(save_mine))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn bad(msg: &str) -> AppError {
    AppError::status(400, msg)
}

#[derive(sqlx::FromRow)]
struct GalleryRow {
    layout_json: Option<String>,
    avatar_json: Option<String>,
    published: bool,
    updated_at: NaiveDateTime,
}

/// 정수만(소수·문자열은 None) — JSON 숫자 1.0도 정수로 본다
fn int(v: Option<&Value>) -> Option<i64> {
    let v = v?;
    if let Some(i) = v.as_i64() {
        return Some(i);
    }
    v.as_f64().filter(|f| f.fract() == 0.0 && f.abs() < 1e15).map(|f| f as i64)
}

fn point(v: &Value, w: i64, h: i64, what: &str) -> AppResult<(i64, i64)> {
    let (Some(x), Some(y)) = (int(v.get("x")), int(v.get("y"))) else {
        return Err(bad(&format!("{what} 위치가 올바르지 않아요.")));
    };
    if x < 0 || y < 0 || x >= w || y >= h {
        return Err(bad(&format!("{what} 위치가 전시장 밖이에요.")));
    }
    Ok((x, y))
}

/// 전시장 기본 벽 — 바닥이 아닌 모든 칸(위→아래, 왼→오른 순서). 전시장 바깥·창고 자리도 들어 있다
pub fn hall_walls(hall: &Hall) -> Vec<(i64, i64)> {
    let mut floor: HashSet<(i64, i64)> = HashSet::new();
    for &(lay, x1, y1, x2, y2) in hall.ops {
        for y in y1..=y2 {
            for x in x1..=x2 {
                if lay {
                    floor.insert((x, y));
                } else {
                    floor.remove(&(x, y));
                }
            }
        }
    }
    let mut out = Vec::new();
    for y in 0..hall.h {
        for x in 0..hall.w {
            if !floor.contains(&(x, y)) {
                out.push((x, y));
            }
        }
    }
    out
}

fn list<'a>(o: &'a Map<String, Value>, key: &str, what: &str) -> AppResult<&'a [Value]> {
    match o.get(key) {
        None | Some(Value::Null) => Ok(&[]),
        Some(Value::Array(a)) => Ok(a),
        Some(_) => Err(bad(&format!("{what} 목록 형식이 올바르지 않아요."))),
    }
}

/// 배치 검증·정규화(version 2). 기본 벽·격자는 room으로 서버가 만든다(보낸 walls·grid는 버림).
/// 돌려주는 값은 저장할 JSON(벽 없이 — 읽을 때 `expand_layout`이 채운다)과 액자 사진 id들
pub fn normalize_layout(v: &Value) -> AppResult<(Value, Vec<i64>)> {
    let Some(o) = v.as_object() else { return Err(bad("전시장 배치 형식이 올바르지 않아요.")) };
    if serde_json::to_string(v).map(|s| s.len()).unwrap_or(usize::MAX) > MAX_RAW {
        return Err(bad("전시장 배치가 너무 커요."));
    }
    let room = o.get("room").and_then(Value::as_str).unwrap_or("");
    let Some(hall) = hall(room) else {
        return Err(bad("전시장을 골라 주세요."));
    };
    let (room, w, h, max_parts) = (hall.id, hall.w, hall.h, hall.partitions);
    let theme = match o.get("theme") {
        None | Some(Value::Null) => "wood".to_string(),
        Some(Value::String(t)) if THEMES.contains(&t.as_str()) => t.clone(),
        Some(_) => return Err(bad("바닥 색이 올바르지 않아요.")),
    };
    let walls: HashSet<(i64, i64)> = hall_walls(hall).into_iter().collect();

    let raw_parts = list(o, "partitions", "가벽")?;
    if raw_parts.len() > max_parts {
        return Err(bad(&format!("가벽은 {max_parts}개까지 놓을 수 있어요.")));
    }
    let mut solid = walls.clone();
    let mut partitions = Vec::new();
    for pv in raw_parts {
        let (x, y) = point(pv, w, h, "가벽")?;
        let dir = pv.get("dir").and_then(Value::as_str).unwrap_or("");
        let second = match dir {
            "h" => (x + 1, y),
            "v" => (x, y + 1),
            _ => return Err(bad("가벽 방향이 올바르지 않아요.")),
        };
        for t in [(x, y), second] {
            if t.0 >= w || t.1 >= h || walls.contains(&t) {
                return Err(bad("가벽은 전시장 벽 안쪽 빈 칸에만 놓을 수 있어요."));
            }
            if !solid.insert(t) {
                return Err(bad("가벽끼리 겹칠 수 없어요."));
            }
        }
        partitions.push(json!({ "x": x, "y": y, "dir": dir }));
    }

    let Some(spawn_v) = o.get("spawn").filter(|s| s.is_object()) else { return Err(bad("시작 자리를 정해 주세요.")) };
    let spawn = point(spawn_v, w, h, "시작 자리")?;
    if solid.contains(&spawn) {
        return Err(bad("시작 자리는 벽이 아닌 칸이어야 해요."));
    }

    let raw_frames = list(o, "frames", "액자")?;
    if raw_frames.len() > MAX_FRAMES {
        return Err(bad("액자는 40개까지 걸 수 있어요."));
    }
    let mut frames = Vec::new();
    let mut photo_ids = Vec::new();
    let mut seen: HashSet<(i64, i64, &str)> = HashSet::new();
    for fv in raw_frames {
        let (x, y) = point(fv, w, h, "액자")?;
        if !solid.contains(&(x, y)) {
            return Err(bad("액자는 벽이나 가벽에만 걸 수 있어요."));
        }
        if hall.doors.contains(&(x, y)) {
            return Err(bad("출입문에는 액자를 걸 수 없어요."));
        }
        let face = fv.get("face").and_then(Value::as_str).unwrap_or("");
        let Some(&(face, dx, dy)) = FACES.iter().find(|(f, _, _)| *f == face) else {
            return Err(bad("액자 방향이 올바르지 않아요."));
        };
        let (sx, sy) = (x + dx, y + dy);
        if sx < 0 || sy < 0 || sx >= w || sy >= h || solid.contains(&(sx, sy)) {
            return Err(bad("액자 앞에 설 자리가 있어야 해요."));
        }
        if !seen.insert((x, y, face)) {
            return Err(bad("같은 자리에 액자를 두 번 걸 수 없어요."));
        }
        // photoId 0 = 기본 그림(사진을 걸기 전 자리) — 내 사진 검사 대상이 아니다
        let Some(pid) = int(fv.get("photoId")).filter(|p| *p >= 0) else { return Err(bad("액자에 걸 사진을 골라 주세요.")) };
        if pid > 0 {
            photo_ids.push(pid);
        }
        frames.push(json!({ "x": x, "y": y, "face": face, "photoId": pid }));
    }

    let out = json!({
        "version": 2,
        "room": room,
        "theme": theme,
        "partitions": partitions,
        "frames": frames,
        "spawn": { "x": spawn.0, "y": spawn.1 },
    });
    Ok((out, photo_ids))
}

/// 저장된 배치에 전시장 틀(격자·기본 벽)을 채워 돌려준다. 예전(version 1) 배치는 그대로
pub fn expand_layout(mut v: Value) -> Value {
    let room = v.get("room").and_then(Value::as_str).unwrap_or("").to_string();
    if let (Some(hall), Some(o)) = (hall(&room), v.as_object_mut()) {
        o.insert("grid".into(), json!({ "w": hall.w, "h": hall.h }));
        o.insert("walls".into(), Value::Array(hall_walls(hall).iter().map(|(x, y)| json!({ "x": x, "y": y })).collect()));
        o.entry("partitions").or_insert_with(|| json!([]));
    }
    v
}

/// 캐릭터 검증 — 빠진 조각은 0, 범위를 벗어나면 400, 모르는 키는 버린다
pub fn normalize_avatar(v: &Value) -> AppResult<Value> {
    let Some(o) = v.as_object() else { return Err(bad("캐릭터 모양이 올바르지 않아요.")) };
    let mut out = Map::new();
    for (key, n) in AVATAR_PARTS {
        let i = match o.get(key) {
            None | Some(Value::Null) => 0,
            Some(x) => int(Some(x)).ok_or_else(|| bad("캐릭터 모양이 올바르지 않아요."))?,
        };
        if !(0..n).contains(&i) {
            return Err(bad("캐릭터 모양이 올바르지 않아요."));
        }
        out.insert(key.into(), Value::from(i));
    }
    Ok(Value::Object(out))
}

fn parse_json(s: &Option<String>) -> Value {
    s.as_deref().and_then(|t| serde_json::from_str(t).ok()).unwrap_or(Value::Null)
}

/// 배치의 액자 사진 — 이 회원의 사진만, 액자 순서대로(같은 사진은 한 번)
async fn frame_photos(db: &PgPool, member_id: i64, layout: &Value) -> AppResult<Vec<Value>> {
    let mut ids: Vec<i64> = layout
        .get("frames")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|f| f.get("photoId").and_then(Value::as_i64)).filter(|i| *i > 0).collect())
        .unwrap_or_default();
    let mut seen = HashSet::new();
    ids.retain(|i| seen.insert(*i));
    if ids.is_empty() {
        return Ok(vec![]);
    }
    let rows: Vec<PhotoRow> = sqlx::query_as(concat!("SELECT ", photo_columns!(), " FROM photos WHERE id = ANY($1) AND member_id = $2"))
        .bind(&ids)
        .bind(member_id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let by_id: HashMap<i64, &PhotoRow> = rows.iter().map(|p| (p.id, p)).collect();
    Ok(ids.iter().filter_map(|i| by_id.get(i)).map(|p| photo::to_response(p)).collect())
}

/// 지워졌거나 남의 것이 된 사진의 액자는 응답에서 뺀다(저장된 배치는 그대로). 기본 그림(photoId 0)은 남긴다
fn drop_missing_frames(layout: &mut Value, photos: &[Value]) {
    let have: HashSet<i64> = photos.iter().filter_map(|p| p.get("id").and_then(Value::as_i64)).collect();
    if let Some(frames) = layout.get_mut("frames").and_then(Value::as_array_mut) {
        frames.retain(|f| f.get("photoId").and_then(Value::as_i64).is_some_and(|i| i == 0 || have.contains(&i)));
    }
}

/// 실제 사진이 걸린 액자 수 — 기본 그림(photoId 0)은 세지 않는다
fn photo_frame_count(layout: &Value) -> usize {
    layout
        .get("frames")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter(|f| f.get("photoId").and_then(Value::as_i64).is_some_and(|i| i > 0)).count())
        .unwrap_or(0)
}

async fn load(db: &PgPool, member_id: i64) -> AppResult<Option<GalleryRow>> {
    sqlx::query_as("SELECT layout_json, avatar_json, published, updated_at FROM pixel_galleries WHERE member_id = $1")
        .bind(member_id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)
}

/// 공개 포트폴리오에 "픽셀 전시장" 입구를 보일지 — 표가 아직 없는 서버(배포 순서 실수)에서도 포트폴리오는 열리게 false로 둔다
pub async fn is_open(db: &PgPool, member_id: i64) -> bool {
    let q = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM pixel_galleries WHERE member_id = $1 AND published AND layout_json IS NOT NULL)",
    )
    .bind(member_id)
    .fetch_one(db)
    .await;
    match q {
        Ok(v) => v,
        Err(e) => {
            tracing::warn!("[GALLERY] 전시장 확인 실패 memberId={member_id}: {e}");
            false
        }
    }
}

async fn mine_body(db: &PgPool, member_id: i64) -> AppResult<Value> {
    let row = load(db, member_id).await?;
    let Some(r) = row else {
        return Ok(json!({ "layout": null, "avatar": null, "published": false, "updatedAt": null, "photos": [] }));
    };
    let layout = expand_layout(parse_json(&r.layout_json));
    let mut photos = if layout.is_null() { vec![] } else { frame_photos(db, member_id, &layout).await? };
    photo_sale::attach(db, &mut photos).await?;
    Ok(json!({
        "layout": layout,
        "avatar": parse_json(&r.avatar_json),
        "published": r.published,
        "updatedAt": local_naive(r.updated_at),
        "photos": photos,
    }))
}

async fn mine(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let body = mine_body(db(&st)?, user.id).await?;
            Ok(json_response(200, &body))
        }
        .await,
    )
}

/// 보낸 칸만 바꾼다 — layout·avatar는 null이면 지우기, published는 true/false
async fn save_mine(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let db = db(&st)?;
            let current = load(db, user.id).await?;
            let mut layout_json = current.as_ref().and_then(|r| r.layout_json.clone());
            let mut avatar_json = current.as_ref().and_then(|r| r.avatar_json.clone());
            let mut published = current.as_ref().is_some_and(|r| r.published);

            if let Some(v) = p.body.get("layout") {
                if v.is_null() {
                    layout_json = None;
                } else {
                    let (norm, photo_ids) = normalize_layout(v)?;
                    let mut uniq = photo_ids.clone();
                    uniq.sort_unstable();
                    uniq.dedup();
                    if !uniq.is_empty() {
                        let owned: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM photos WHERE id = ANY($1) AND member_id = $2")
                            .bind(&uniq)
                            .bind(user.id)
                            .fetch_one(db)
                            .await
                            .map_err(sql_err)?;
                        if owned != uniq.len() as i64 {
                            return Err(bad("내 사진만 걸 수 있어요."));
                        }
                    }
                    layout_json = Some(norm.to_string());
                }
            }
            if let Some(v) = p.body.get("avatar") {
                avatar_json = if v.is_null() { None } else { Some(normalize_avatar(v)?.to_string()) };
            }
            match p.body.get("published") {
                None => {}
                Some(Value::Bool(b)) => published = *b,
                Some(_) => return Err(bad("공개 여부가 올바르지 않아요.")),
            }
            if published {
                // 기본 그림만 걸린 전시장은 열 수 없다
                let frames = layout_json
                    .as_deref()
                    .and_then(|s| serde_json::from_str::<Value>(s).ok())
                    .map(|l| photo_frame_count(&l))
                    .unwrap_or(0);
                if frames == 0 {
                    return Err(bad("내 사진을 한 장 이상 걸어야 공개할 수 있어요."));
                }
            }

            let t = now_ms();
            sqlx::query(
                "INSERT INTO pixel_galleries (member_id, layout_json, avatar_json, published, created_at, updated_at) \
                 VALUES ($1, $2, $3, $4, $5, $5) \
                 ON CONFLICT (member_id) DO UPDATE SET layout_json = $2, avatar_json = $3, published = $4, updated_at = $5",
            )
            .bind(user.id)
            .bind(&layout_json)
            .bind(&avatar_json)
            .bind(published)
            .bind(t)
            .execute(db)
            .await
            .map_err(sql_err)?;
            let body = mine_body(db, user.id).await?;
            Ok(json_response(200, &body))
        }
        .await,
    )
}

#[derive(sqlx::FromRow)]
struct Owner {
    id: i64,
    name: String,
    profile_name: Option<String>,
    avatar_url: Option<String>,
    instagram_id: Option<String>,
    public_profile: bool,
}

/// 공개 — 공개 포트폴리오이고 전시장을 공개했을 때만. 연락처·이메일 없음
async fn public_gallery(State(st): State<AppState>, req: Request) -> Response {
    let Some(name) = req.uri().path().split('/').nth(3).and_then(decode_component) else { return fallback::undecodable() };
    reply(
        async {
            let db = db(&st)?;
            let owner: Option<Owner> =
                sqlx::query_as("SELECT id, name, profile_name, avatar_url, instagram_id, public_profile FROM members WHERE profile_name = $1 LIMIT 1")
                    .bind(&name)
                    .fetch_optional(db)
                    .await
                    .map_err(sql_err)?;
            let Some(owner) = owner.filter(|o| o.public_profile) else { return Err(AppError::status(404, NOT_OPEN)) };
            let row = load(db, owner.id).await?;
            let Some(r) = row.filter(|r| r.published) else { return Err(AppError::status(404, NOT_OPEN)) };
            let mut layout = expand_layout(parse_json(&r.layout_json));
            if layout.is_null() {
                return Err(AppError::status(404, NOT_OPEN));
            }
            let mut photos = frame_photos(db, owner.id, &layout).await?;
            drop_missing_frames(&mut layout, &photos);
            photo::attach_members(db, &mut photos).await.map_err(sql_err)?;
            photo_sale::attach(db, &mut photos).await?;
            Ok(json_response(
                200,
                &json!({
                    "owner": { "name": owner.name, "profileName": owner.profile_name, "avatarUrl": owner.avatar_url, "instagramId": owner.instagram_id },
                    "avatar": parse_json(&r.avatar_json),
                    "layout": layout,
                    "photos": photos,
                    "updatedAt": local_naive(r.updated_at),
                }),
            ))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> Value {
        json!({
            "version": 2,
            "room": "hall2",
            "grid": { "w": 3, "h": 3 },
            "walls": [{ "x": 5, "y": 5 }],
            "partitions": [{ "x": 5, "y": 5, "dir": "h", "extra": 1 }],
            "frames": [
                { "x": 1, "y": 0, "face": "down", "photoId": 7, "extra": 1 },
                { "x": 6, "y": 5, "face": "up", "photoId": 8 }
            ],
            "spawn": { "x": 14, "y": 14 },
            "unknown": true
        })
    }

    #[test]
    fn normalizes_and_drops_unknown_keys() {
        let (v, ids) = normalize_layout(&base()).unwrap();
        assert_eq!(ids, vec![7, 8]);
        assert_eq!(v["theme"], "wood");
        assert_eq!(v["version"], 2);
        assert!(v.get("unknown").is_none());
        assert!(v.get("walls").is_none(), "벽은 저장하지 않고 읽을 때 채운다");
        assert!(v["frames"][0].get("extra").is_none());
        assert!(v["partitions"][0].get("extra").is_none());
        let e = expand_layout(v);
        assert_eq!(e["grid"], json!({ "w": 26, "h": 18 }));
        assert_eq!(e["walls"].as_array().unwrap().len(), 173, "보낸 벽은 버리고 전시장 틀로");
        assert_eq!(expand_layout(json!({ "version": 1, "walls": [] }))["walls"], json!([]), "예전 배치는 그대로");
    }

    #[test]
    fn hall_sizes() {
        // 벽 칸 수 — 웹 galleryLogic.test.ts와 같은 숫자
        assert_eq!(hall_walls(&HALLS[0]).len(), 278);
        assert_eq!(hall_walls(&HALLS[1]).len(), 173);
        assert_eq!(HALLS.iter().map(|h| (h.w, h.h, h.partitions)).collect::<Vec<_>>(), vec![(26, 30, 14), (26, 18, 8)]);
        for h in &HALLS {
            let walls: HashSet<(i64, i64)> = hall_walls(h).into_iter().collect();
            assert!(h.doors.iter().all(|d| walls.contains(d)), "출입문은 벽 칸");
        }
        // 2관 ㄱ자 — 왼쪽 아래는 바깥, 기둥·고정 벽
        let w2: HashSet<(i64, i64)> = hall_walls(&HALLS[1]).into_iter().collect();
        assert!(w2.contains(&(4, 12)) && w2.contains(&(12, 9)) && w2.contains(&(17, 11)) && !w2.contains(&(12, 10)));
    }

    #[test]
    fn rejects_bad_layouts() {
        let mut v = base();
        v["room"] = json!("hall3");
        assert!(normalize_layout(&v).is_err(), "없는 전시장");
        let mut v = base();
        v.as_object_mut().unwrap().remove("room");
        assert!(normalize_layout(&v).is_err(), "예전 자유 방");
        let mut v = base();
        v["frames"][0]["x"] = json!(5);
        v["frames"][0]["y"] = json!(9);
        assert!(normalize_layout(&v).is_err(), "벽 아닌 칸의 액자");
        let mut v = base();
        v["frames"][0]["face"] = json!("up");
        assert!(normalize_layout(&v).is_err(), "전시장 밖을 보는 액자");
        let mut v = base();
        v["spawn"] = json!({ "x": 6, "y": 5 });
        assert!(normalize_layout(&v).is_err(), "가벽 위 시작 자리");
        let mut v = base();
        v["partitions"].as_array_mut().unwrap().push(json!({ "x": 6, "y": 4, "dir": "v" }));
        assert!(normalize_layout(&v).is_err(), "가벽끼리 겹침");
        let mut v = base();
        v["partitions"][0] = json!({ "x": 24, "y": 5, "dir": "h" });
        assert!(normalize_layout(&v).is_err(), "기본 벽에 걸친 가벽");
        let mut v = base();
        v["partitions"][0] = json!({ "x": 4, "y": 12, "dir": "h" });
        v["frames"] = json!([]);
        assert!(normalize_layout(&v).is_err(), "전시장 바깥(ㄱ자 빈 자리)의 가벽");
        let mut v = base();
        v["frames"][0] = json!({ "x": 14, "y": 15, "face": "up", "photoId": 7 });
        assert!(normalize_layout(&v).is_err(), "출입문의 액자");
        let mut v = base();
        v["frames"][0] = json!({ "x": 17, "y": 11, "face": "right", "photoId": 7 });
        assert!(normalize_layout(&v).is_ok(), "고정 벽에는 건다");
        let mut v = base();
        v["partitions"][0]["dir"] = json!("d");
        assert!(normalize_layout(&v).is_err());
        let mut v = base();
        v["partitions"] = json!((0..9).map(|i| json!({ "x": 2 + i * 2, "y": 3, "dir": "h" })).collect::<Vec<_>>());
        v["frames"] = json!([]);
        assert!(normalize_layout(&v).is_err(), "2관 가벽은 8개까지");
        let mut v = base();
        v["frames"][1]["y"] = json!(5);
        v["frames"][1]["x"] = json!(5);
        v["frames"][1]["face"] = json!("right");
        assert!(normalize_layout(&v).is_err(), "가벽 앞자리가 가벽");
        let mut v = base();
        let f = v["frames"][0].clone();
        v["frames"].as_array_mut().unwrap().push(f);
        assert!(normalize_layout(&v).is_err(), "같은 자리 두 번");
        let mut v = base();
        v["frames"][0]["photoId"] = json!("7");
        assert!(normalize_layout(&v).is_err());
        let mut v = base();
        v["frames"][0]["photoId"] = json!(-1);
        assert!(normalize_layout(&v).is_err(), "음수 사진 번호");
    }

    #[test]
    fn default_picture_frames() {
        // photoId 0 = 기본 그림 — 저장은 되고, 내 사진 검사 목록·공개 조건에는 들지 않는다
        let mut v = base();
        v["frames"][0]["photoId"] = json!(0);
        let (norm, ids) = normalize_layout(&v).unwrap();
        assert_eq!(norm["frames"][0]["photoId"], json!(0));
        assert_eq!(ids, vec![8]);
        assert_eq!(photo_frame_count(&norm), 1);
        let mut v = base();
        v["frames"][0]["photoId"] = json!(0);
        v["frames"][1]["photoId"] = json!(0);
        let (norm, ids) = normalize_layout(&v).unwrap();
        assert!(ids.is_empty());
        assert_eq!(photo_frame_count(&norm), 0);
        // 응답에서는 지워진 사진의 액자만 빠지고 기본 그림은 남는다
        let mut layout = json!({ "frames": [{ "photoId": 0 }, { "photoId": 7 }, { "photoId": 9 }] });
        drop_missing_frames(&mut layout, &[json!({ "id": 7 })]);
        assert_eq!(layout["frames"], json!([{ "photoId": 0 }, { "photoId": 7 }]));
    }

    #[test]
    fn avatar_ranges() {
        assert_eq!(
            normalize_avatar(&json!({ "hair": 5, "x": 1 })).unwrap(),
            json!({ "kind": 0, "fur": 0, "hair": 5, "hairColor": 0, "skin": 0, "outfit": 0, "outfitColor": 0 })
        );
        assert_eq!(
            normalize_avatar(&json!({ "kind": 12, "fur": 7 })).unwrap(),
            json!({ "kind": 12, "fur": 7, "hair": 0, "hairColor": 0, "skin": 0, "outfit": 0, "outfitColor": 0 })
        );
        assert!(normalize_avatar(&json!({ "kind": 13 })).is_err());
        assert!(normalize_avatar(&json!({ "fur": 8 })).is_err());
        assert!(normalize_avatar(&json!({ "hair": 6 })).is_err());
        assert!(normalize_avatar(&json!({ "skin": -1 })).is_err());
        assert!(normalize_avatar(&json!("x")).is_err());
    }
}
