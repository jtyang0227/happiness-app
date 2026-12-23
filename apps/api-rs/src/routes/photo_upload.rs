//! 사진 올리기 3경로 — TS storage.controller.ts(`POST /api/upload/image`)·photo.controller.ts(`POST /api/photos/upload`, `/api/photos/quick`)와
//! 같은 순서·상태·본문.
//!
//! 순서는 Nest와 같다: JSON·폼 본문 파싱(깨진 본문은 인증 전에 400) → 인증(401) → multipart 해석(FileInterceptor 규칙, `crate::multipart`)
//! → 경로별 검사 → 이미지 처리 → 저장소 업로드 → DB.
//! 이미지 해석·축소·인코딩은 블로킹 스레드에서 하고, 동시에 IMAGE_CONCURRENCY개(기본 1)만 돈다 — 무료 서버 메모리 512MB를 TS와 나눠 쓰기 때문.
//!
//! TS와 다른 점: `/api/photos/upload` 변형이 EXIF 방향을 따른다(TS도 같이 고침), 사진 파일은 JPEG·PNG·GIF·WebP 내용만 해석한다
//! (TS sharp는 TIFF·AVIF 등도 읽었다).

use std::sync::Arc;

use axum::Router;
use axum::extract::{Request, State};
use axum::http::Uri;
use axum::http::header::CONTENT_TYPE;
use axum::response::Response;
use axum::routing::post;
use serde_json::{Map, Value, json};

use super::{db, long_param as to_long, query_all, reply};
use crate::AppState;
use crate::auth::{self, AuthUser};
use crate::body;
use crate::error::{AppError, AppResult};
use crate::escape::escape_html4;
use crate::imaging::{self, MAX_UPLOAD_BYTES, QuickError};
use crate::js;
use crate::multipart::{self, Form, Upload};
use crate::photo::{self, NewPhoto, photo_error, photo_ok};
use crate::response::{ErrorCode, json_response};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/upload/image", post(upload_image))
        .route("/api/photos/upload", post(photos_upload))
        .route("/api/photos/quick", post(photos_quick))
}

pub(crate) struct Input {
    pub user: AuthUser,
    pub uri: Uri,
    pub form: Form,
}

/// Nest 처리 순서대로 요청을 읽는다 — JSON·폼 본문은 인증 전에 파싱(깨지면 400), multipart는 인증 뒤에(FileInterceptor는 가드 다음).
/// multipart/form-data가 아닌 multipart/*는 busboy처럼 415, 그 밖의 Content-Type은 빈 본문.
/// 읽지 않고 끝내는 본문은 버리고 응답한다(`multipart::drain`) — Node처럼, 큰 업로드 중에도 클라이언트가 응답을 받는다.
async fn input(st: &AppState, req: Request) -> AppResult<Input> {
    input_for(st, req, "file", multipart::FILE_LIMIT, multipart::FIELD_LIMIT).await
}

/// `input` — 파일 칸 이름·크기 상한을 정해서(FileInterceptor(field, { limits: uploadLimits(file_limit, field_limit) }))
pub(crate) async fn input_for(st: &AppState, req: Request, field: &str, file_limit: usize, field_limit: usize) -> AppResult<Input> {
    let (parts, body) = req.into_parts();
    let ct = parts.headers.get(CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let kind = multipart::essence(&ct);
    if kind == "application/json" || kind == "application/x-www-form-urlencoded" {
        let fields = body::read(&parts.headers, body).await?;
        let user = auth::require(st, &parts.headers).await?;
        return Ok(Input { user, uri: parts.uri, form: Form { fields, file: None } });
    }
    let user = match auth::require(st, &parts.headers).await {
        Ok(u) => u,
        Err(e) => {
            multipart::drain(body).await;
            return Err(e);
        }
    };
    let form = if kind == "multipart/form-data" {
        multipart::parse_with(&ct, body, field, file_limit, field_limit).await?
    } else if kind.starts_with("multipart/") {
        multipart::drain(body).await;
        return Err(AppError::status(415, "Unsupported content type"));
    } else {
        multipart::drain(body).await;
        Form::default()
    };
    Ok(Input { user, uri: parts.uri, form })
}

/// 이미지 작업을 블로킹 스레드에서 — 동시 실행 수는 st.images가 정한다. 작업이 패닉하면 None
pub(crate) async fn blocking<T: Send + 'static>(st: &AppState, f: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    let permit = st.images.clone().acquire_owned().await.ok()?;
    tokio::task::spawn_blocking(move || {
        let _permit = permit;
        f()
    })
    .await
    .map_err(|e| tracing::error!("이미지 작업 실패: {e}"))
    .ok()
}

// ---------- POST /api/upload/image ----------

async fn upload_image(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let Input { form, uri, .. } = input(&st, req).await?;
            let Some(file) = form.file else {
                return Err(AppError::internal("Required part 'file' is not present."));
            };
            // TS `folder ?? 'photos'` — 여러 번 오면 Express가 배열로 주고 정규식은 "a,b"로 본다(쉼표라 400)
            let all = query_all(&uri, "folder");
            let folder = if all.is_empty() { "photos".to_string() } else { all.join(",") };
            if !folder_ok(&folder) {
                return Ok(json_response(400, &json!({ "error": "유효하지 않은 folder 값입니다." })));
            }
            // TS StorageError → 전역 처리기가 500 C001(Spring과 같음)
            let url = store_image(&st, file, &folder).await.map_err(|e| AppError::internal(e))?;
            Ok(json_response(200, &json!({ "url": url, "status": "success" })))
        }
        .await,
    )
}

/// 영문·숫자·`_`·`-` 1~40자만 — 저장소 경로에 그대로 들어간다(TS 2026-12-13)
fn folder_ok(f: &str) -> bool {
    (1..=40).contains(&f.len()) && f.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// TS StorageService.uploadImage — 선언 형식 검사 → 실제 내용(매직 바이트) 검사 → 긴 변 2048 축소(JPEG·PNG) → `{folder}/{uuid}.{ext}`
async fn store_image(st: &AppState, file: Upload, folder: &str) -> Result<String, String> {
    if file.data.is_empty() {
        return Err("파일이 비어있습니다.".into());
    }
    if file.data.len() > MAX_UPLOAD_BYTES {
        return Err("파일 크기는 20MB를 초과할 수 없습니다.".into());
    }
    if !imaging::allowed_mime(&file.mimetype) {
        return Err("허용되지 않는 파일 형식입니다. (JPEG, PNG, WebP, GIF만 허용)".into());
    }
    let kind = imaging::detect(&file.data).ok_or("이미지 파일이 아닙니다. (JPEG, PNG, WebP, GIF만 허용)")?;
    // 작은 파일이라도 화소가 지나치게 많으면(디코딩 폭탄) 저장하지 않는다 — 줄이기에 실패하면 원본이 그대로 저장돼
    // 보는 사람 브라우저가 수 GB를 디코딩하게 된다. 머리만 읽는다
    if imaging::too_many_pixels(&file.data, kind) {
        return Err("사진 해상도가 너무 큽니다. (1억 2천만 화소 이하만 가능)".into());
    }
    let original = Arc::new(file.data);
    let input = original.clone();
    // 줄이지 못하면(기준 안 PNG·GIF·WebP·결과가 더 큼·해석 실패) 원본 그대로 — TS shrinkUpload와 같다
    let shrunk = blocking(st, move || imaging::shrink_upload(&input, kind)).await.flatten();
    let bytes = shrunk.unwrap_or_else(|| Arc::try_unwrap(original).unwrap_or_else(|a| (*a).clone()));
    let key = format!("{folder}/{}.{}", uuid::Uuid::new_v4(), kind.ext());
    st.storage.upload_bytes(bytes, &key, kind.mime()).await
}

// ---------- POST /api/photos/upload ----------

/// JS Number → BigInt 컬럼 값. i64 범위를 벗어나면 DB 오류와 같은 자리(500)로
fn to_i64(n: f64) -> Result<i64, String> {
    if n.fract() == 0.0 && (-9_223_372_036_854_775_808.0..9_223_372_036_854_775_808.0).contains(&n) {
        Ok(n as i64)
    } else {
        Err(format!("memberId 값이 범위를 벗어났습니다: {}", js::number_to_string(n)))
    }
}

async fn photos_upload(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let Input { user, form, .. } = input(&st, req).await?;
            // 폼 값은 Spring XSS 필터처럼 이스케이프한다(JSON 본문 값도 String()으로 바꾼 뒤 같게 — TS와 같음)
            let b: Map<String, Value> = form.fields.iter().map(|(k, v)| (k.clone(), Value::from(escape_html4(&js::string_of(v))))).collect();
            let field = |k: &str| b.get(k).and_then(Value::as_str).map(str::to_string);
            let member_id = to_long(&field("memberId").ok_or_else(|| AppError::of(ErrorCode::INVALID_INPUT))?)?;
            let Some(title) = field("title") else { return Err(AppError::of(ErrorCode::INVALID_INPUT)) };
            let Some(file) = form.file else {
                return Err(AppError::internal("Required part 'file' is not present."));
            };
            let grid = match field("gridColSpan") {
                Some(g) => to_long(&g)?,
                None => 6.0,
            };
            if (user.id as f64) != member_id && !user.is_admin() {
                return Ok(photo_error(403, "본인 명의로만 사진을 등록할 수 있습니다."));
            }
            let saved = store_variants(&st, file, member_id, title, grid, &field).await;
            Ok(match saved {
                Ok(p) => photo_ok("사진이 업로드되었습니다.", photo::to_response(&p)),
                Err(msg) => photo_error(500, &format!("사진 업로드 중 오류: {msg}")),
            })
        }
        .await,
    )
}

/// TS PhotoCommandService.upload — 4단계 변형을 photos/{uuid}_{size}.{ext}로 올리고 1024=imageUrl, 256=thumbnailUrl
async fn store_variants(
    st: &AppState,
    file: Upload,
    member_id: f64,
    title: String,
    grid: f64,
    field: &impl Fn(&str) -> Option<String>,
) -> Result<photo::PhotoRow, String> {
    let size = file.data.len();
    let mimetype = file.mimetype;
    let data = file.data;
    let prep = blocking(st, move || imaging::prepare_variants(&data, size, &mimetype))
        .await
        .unwrap_or_else(|| Err("이미지를 읽을 수 없습니다.".into()))?;
    let uid = uuid::Uuid::new_v4();
    let mut urls = Vec::with_capacity(4);
    for (bytes, s) in prep.files.into_iter().zip(imaging::VARIANT_SIZES) {
        urls.push(st.storage.upload_bytes(bytes, &format!("photos/{uid}_{s}.{}", prep.ext), prep.content_type).await?);
    }
    let col_span = if (1.0..=12.0).contains(&grid) { grid as i32 } else { 6 };
    let color_mood = field("colorMood").filter(|m| !js::trim(m).is_empty()).unwrap_or(prep.color.color_mood);
    let row = NewPhoto {
        member_id: to_i64(member_id)?,
        title,
        image_url: urls[0].clone(),
        thumbnail_url: urls[2].clone(),
        description: field("description"),
        image_ratio: field("imageRatio").unwrap_or_else(|| "1:1".into()),
        grid_col_span: col_span,
        dominant_color: prep.color.dominant_color,
        color_mood,
        color_palette: prep.color.color_palette,
        genre: field("genre"),
        sub_genres: field("subGenres"),
    };
    insert(st, row).await
}

async fn insert(st: &AppState, row: NewPhoto) -> Result<photo::PhotoRow, String> {
    let pool = db(st).map_err(|_| "DB 연결 없음".to_string())?;
    photo::insert(pool, row).await.map_err(|e| {
        tracing::warn!("사진 저장 실패: {e}");
        e.to_string()
    })
}

// ---------- POST /api/photos/quick ----------

const RATIOS: [&str; 7] = ["16:9", "3:2", "4:3", "1:1", "3:4", "2:3", "9:16"];

#[derive(Debug, Default, PartialEq)]
struct QuickMeta {
    title: Option<String>,
    description: Option<String>,
    genre: Option<String>,
    color_mood: Option<String>,
    image_ratio: Option<String>,
}

/// TS parseQuickMeta — 비어 있지 않은 글자면 JSON 객체여야 한다(아니면 400), 글자가 아니면(없음·배열) 빈 정보.
/// 각 칸은 글자만, JS trim 뒤 비면 없음, UTF-16 단위로 자른다. 모르는 비율은 버린다(서버가 계산)
fn parse_quick_meta(raw: Option<&Value>) -> Result<QuickMeta, ()> {
    let mut o = Map::new();
    if let Some(Value::String(s)) = raw
        && !js::trim(s).is_empty()
    {
        match serde_json::from_str::<Value>(s) {
            Ok(Value::Object(m)) => o = m,
            _ => return Err(()),
        }
    }
    let text = |k: &str, max: usize| match o.get(k) {
        Some(Value::String(v)) => Some(js::trim(v)).filter(|t| !t.is_empty()).map(|t| js::slice_utf16_stored(t, max)),
        _ => None,
    };
    Ok(QuickMeta {
        title: text("title", 255),
        description: text("description", 3000),
        genre: text("genre", 20),
        color_mood: text("colorMood", 30),
        image_ratio: text("imageRatio", 10).filter(|r| RATIOS.contains(&r.as_str())),
    })
}

/// TS nearestRatio — 가로·세로 로그 비가 가장 가까운 비율(동점은 앞의 것)
fn nearest_ratio(w: u32, h: u32) -> &'static str {
    if w == 0 || h == 0 {
        return "1:1";
    }
    let target = (w as f64 / h as f64).ln();
    let mut best = "1:1";
    let mut best_diff = f64::INFINITY;
    for r in RATIOS {
        let (a, b) = r.split_once(':').expect("비율");
        let d = ((a.parse::<f64>().unwrap() / b.parse::<f64>().unwrap()).ln() - target).abs();
        if d < best_diff - 1e-9 {
            best = r;
            best_diff = d;
        }
    }
    best
}

/// TS wallClockNow + fallbackTitle — 한국 벽시계(기본 +540분, APP_WALL_CLOCK_OFFSET_MINUTES) 날짜로 "YYYY.MM.DD 사진"
fn fallback_title(now: chrono::DateTime<chrono::Utc>) -> String {
    let offset = std::env::var("APP_WALL_CLOCK_OFFSET_MINUTES")
        .ok()
        .filter(|r| !r.is_empty())
        .and_then(|r| js::trim(&r).parse::<f64>().ok())
        .filter(|n| n.is_finite())
        .unwrap_or(540.0);
    let wall = now + chrono::Duration::milliseconds((offset * 60_000.0) as i64);
    format!("{} 사진", wall.format("%Y.%m.%d"))
}

async fn photos_quick(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let Input { user, form, .. } = input(&st, req).await?;
            let Some(file) = form.file else { return Ok(photo_error(400, "사진 파일이 필요합니다.")) };
            let Ok(meta) = parse_quick_meta(form.fields.get("meta")) else {
                return Ok(photo_error(400, "사진 정보 형식이 올바르지 않습니다."));
            };
            let data = file.data;
            let prep = match blocking(&st, move || imaging::prepare_quick(&data)).await {
                Some(Ok(p)) => p,
                Some(Err(QuickError(status, message))) => return Ok(photo_error(status, message)),
                None => return Ok(photo_error(400, "이미지를 읽을 수 없습니다.")),
            };
            Ok(match store_quick(&st, &user, meta, prep).await {
                Ok(p) => photo_ok("사진이 등록되었습니다.", photo::to_response(&p)),
                Err(msg) => photo_error(500, &format!("사진 업로드 중 오류: {msg}")),
            })
        }
        .await,
    )
}

/// TS quickUpload 저장 부분 — photos/{uuid}.{ext} + photos/thumbs/{uuid}.{ext}, 작가는 로그인 회원
async fn store_quick(st: &AppState, user: &AuthUser, meta: QuickMeta, prep: imaging::Quick) -> Result<photo::PhotoRow, String> {
    let (ext, content_type) = if prep.png { ("png", "image/png") } else { ("jpg", "image/jpeg") };
    let uid = uuid::Uuid::new_v4();
    let image_url = st.storage.upload_bytes(prep.main, &format!("photos/{uid}.{ext}"), content_type).await?;
    let thumbnail_url = st.storage.upload_bytes(prep.thumb, &format!("photos/thumbs/{uid}.{ext}"), content_type).await?;
    let row = NewPhoto {
        member_id: user.id,
        title: meta.title.unwrap_or_else(|| fallback_title(chrono::Utc::now())),
        image_url,
        thumbnail_url,
        description: meta.description,
        image_ratio: meta.image_ratio.unwrap_or_else(|| nearest_ratio(prep.width, prep.height).into()),
        grid_col_span: 6,
        dominant_color: prep.color.dominant_color,
        color_mood: meta.color_mood.unwrap_or(prep.color.color_mood),
        color_palette: prep.color.color_palette,
        genre: meta.genre,
        sub_genres: None,
    };
    insert(st, row).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn to_long_like_params() {
        assert_eq!(to_long(" 12 ").unwrap(), 12.0);
        assert_eq!(to_long("+7").unwrap(), 7.0);
        assert_eq!(to_long("-3").unwrap(), -3.0);
        assert_eq!(to_long("007").unwrap(), 7.0);
        for bad in ["", "+", "1.5", "1e3", "0x10", "١٢", "5,5"] {
            assert!(to_long(bad).is_err(), "{bad}");
        }
        assert_eq!(to_long("9007199254740993").unwrap(), 9007199254740992.0);
        assert!(to_i64(1e20).is_err());
        assert_eq!(to_i64(-0.0).unwrap(), 0);
    }

    #[test]
    fn quick_meta_like_ts() {
        assert_eq!(parse_quick_meta(None).unwrap(), QuickMeta::default());
        assert_eq!(parse_quick_meta(Some(&json!("  "))).unwrap(), QuickMeta::default());
        assert_eq!(parse_quick_meta(Some(&json!(["{}"]))).unwrap(), QuickMeta::default());
        for bad in ["[1]", "null", "1", "\"x\"", "{", "nope"] {
            assert!(parse_quick_meta(Some(&json!(bad))).is_err(), "{bad}");
        }
        let m = parse_quick_meta(Some(&json!(
            r#"{"title":"  가나  ","description":"","genre":5,"colorMood":"VIBRANT","imageRatio":"5:4","x":1}"#
        )))
        .unwrap();
        assert_eq!(m.title.as_deref(), Some("가나"));
        assert_eq!(m.description, None);
        assert_eq!(m.genre, None);
        assert_eq!(m.color_mood.as_deref(), Some("VIBRANT"));
        assert_eq!(m.image_ratio, None);
        let long = format!(r#"{{"title":"{}","imageRatio":" 3:2 "}}"#, "a".repeat(300));
        let m = parse_quick_meta(Some(&json!(long))).unwrap();
        assert_eq!(m.title.unwrap().len(), 255);
        assert_eq!(m.image_ratio.as_deref(), Some("3:2"));
    }

    #[test]
    fn ratio_and_title_like_ts() {
        // TS nearestRatio로 잰 값
        assert_eq!(nearest_ratio(3000, 2000), "3:2");
        assert_eq!(nearest_ratio(1920, 1080), "16:9");
        assert_eq!(nearest_ratio(1080, 1920), "9:16");
        assert_eq!(nearest_ratio(40, 20), "16:9");
        assert_eq!(nearest_ratio(100, 100), "1:1");
        assert_eq!(nearest_ratio(0, 5), "1:1");
        let t = chrono::DateTime::parse_from_rfc3339("2026-12-11T15:30:00Z").unwrap().with_timezone(&chrono::Utc);
        assert_eq!(fallback_title(t), "2026.12.12 사진");
    }
}
