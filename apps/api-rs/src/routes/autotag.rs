//! 사진 AI 태그 제안(R8a) — TS photo-command.service.ts suggestTags + auto-tag.service.ts(Spring AutoTagService) 1:1.
//! 제목·설명 키워드(최대 6) + 색 분위기 태그, 앞에 Google Vision 라벨(GOOGLE_VISION_API_KEY가 있을 때). 저장하지 않고 제안만 돌려준다.

use axum::Router;
use axum::extract::State;
use axum::http::{HeaderMap, header};
use axum::response::Response;
use axum::routing::post;
use serde_json::{Value, json};
use std::sync::LazyLock;
use std::time::Duration;

use super::{Path, db, reply};
use crate::AppState;
use crate::ai;
use crate::auth;
use crate::js;
use crate::photo::{self, photo_error};
use crate::response::json_response;

pub fn router() -> Router<AppState> {
    Router::new().route("/api/photos/{id}/auto-tags", post(auto_tags))
}

async fn auto_tags(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = auth::parse_id(&raw)?;
            let Some(p) = photo::by_id(db(&st)?, id).await? else {
                return Ok(photo_error(404, "사진을 찾을 수 없습니다."));
            };
            if user.id != p.member_id && !user.is_admin() {
                return Ok(photo_error(403, "내 사진에만 쓸 수 있습니다."));
            }
            let mut tags = unique(analyze_with_vision(&p.image_url).await);
            for t in suggest(Some(&p.title), p.description.as_deref(), p.color_mood.as_deref()) {
                push_unique(&mut tags, t);
            }
            tags.truncate(10);
            Ok(json_response(200, &json!({ "data": tags, "status": "success" })))
        }
        .await,
    )
}

fn push_unique(set: &mut Vec<String>, v: String) {
    if !set.contains(&v) {
        set.push(v);
    }
}

/// JS `new Set(list)` — 처음 나온 순서
fn unique(list: Vec<String>) -> Vec<String> {
    let mut out = Vec::with_capacity(list.len());
    for v in list {
        push_unique(&mut out, v);
    }
    out
}

fn mood_tags(mood: &str) -> &'static [&'static str] {
    match mood {
        "WARM" => &["따뜻한", "황금빛", "노을", "여름", "일몰"],
        "COOL" => &["청량한", "시원한", "겨울", "블루", "새벽"],
        "NATURAL" => &["자연", "초록", "숲", "자연광", "맑은"],
        "VIBRANT" => &["활기찬", "생동감", "컬러풀", "선명한"],
        "MUTED" => &["차분한", "파스텔", "소프트", "은은한"],
        "ROMANTIC" => &["로맨틱", "핑크", "감성", "봄", "따뜻한"],
        "DRAMATIC" => &["강렬한", "대비", "어두운", "무거운"],
        "ENERGETIC" => &["역동적인", "생동감", "선명한", "스포티"],
        "SERENE" => &["고요한", "평화로운", "미니멀", "여백"],
        "CLEAN" => &["깔끔한", "화이트", "밝은", "심플"],
        "MONOCHROME" => &["흑백", "모노크롬", "클래식", "필름"],
        _ => &[],
    }
}

const STOP_WORDS: [&str; 43] = [
    "의", "가", "이", "은", "는", "을", "를", "에", "에서", "로", "으로", "과", "와", "도", "만", "까지", "부터", "한", "하다", "이다", "있다", "없다",
    "그", "저", "것", "수", "들", "a", "the", "an", "is", "are", "was", "were", "in", "on", "at", "to", "for", "of", "and", "or", "it",
];
const STOP_WORDS_2: [&str; 3] = ["this", "that", "with"];

fn is_stop_word(w: &str) -> bool {
    STOP_WORDS.contains(&w) || STOP_WORDS_2.contains(&w)
}

/// `/[\s,.!?;:()/[\]]+/`의 한 글자
fn is_separator(c: char) -> bool {
    js::is_space(c) || ",.!?;:()/[]".contains(c)
}

/// 제목·설명 키워드(2글자 이상, 불용어 제외, 최대 6) + 색 분위기 태그, 최대 10
fn suggest(title: Option<&str>, description: Option<&str>, color_mood: Option<&str>) -> Vec<String> {
    let text = format!("{} {}", title.unwrap_or(""), description.unwrap_or(""));
    let mut result: Vec<String> = Vec::new();
    for w in text.split(is_separator) {
        if w.encode_utf16().count() >= 2 && !is_stop_word(&w.to_lowercase()) {
            push_unique(&mut result, w.to_string());
        }
        if result.len() >= 6 {
            break;
        }
    }
    if let Some(mood) = color_mood {
        for t in mood_tags(&mood.to_uppercase()) {
            push_unique(&mut result, (*t).to_string());
        }
    }
    result.truncate(10);
    result
}

/// 테스트 전용 — 루프백 주소일 때만 Vision 대신 가짜 서버로(진짜 Vision을 부르지 않게)
fn vision_base() -> String {
    std::env::var("GOOGLE_VISION_BASE_URL")
        .ok()
        .map(|v| v.trim_end_matches('/').to_string())
        .filter(|v| v.starts_with("http://127.0.0.1:") || v.starts_with("http://localhost:"))
        .unwrap_or_else(|| "https://vision.googleapis.com".into())
}

/// Node fetch처럼 리디렉트는 20번까지 따라가고, 응답이 없으면 300초 뒤 포기(undici 기본값)
static VISION: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .read_timeout(Duration::from_secs(300))
        .redirect(reqwest::redirect::Policy::limited(20))
        .build()
        .expect("Vision 클라이언트")
});

/// 응답 본문 상한 — TS는 다 읽는다(라벨 응답은 수 KB라 넘을 일이 없다, 알려진 차이)
const VISION_BODY_LIMIT: usize = 4 * 1024 * 1024;

/// 라벨 점수 0.75 이상의 설명 최대 8개. 키가 없거나, 호출·읽기·해석에 실패하면 빈 목록
async fn analyze_with_vision(image_url: &str) -> Vec<String> {
    let Some(key) = std::env::var("GOOGLE_VISION_API_KEY").ok().filter(|k| !js::trim(k).is_empty()) else { return vec![] };
    if js::trim(image_url).is_empty() {
        return vec![];
    }
    let body = json!({
        "requests": [{
            "image": { "source": { "imageUri": image_url } },
            "features": [{ "type": "LABEL_DETECTION", "maxResults": 8 }, { "type": "IMAGE_PROPERTIES", "maxResults": 3 }],
        }],
    });
    let sent = VISION
        .post(format!("{}/v1/images:annotate?key={key}", vision_base()))
        .header(header::CONTENT_TYPE, "application/json")
        .body(body.to_string())
        .send()
        .await;
    let Ok(mut res) = sent else { return vec![] };
    if !res.status().is_success() {
        return vec![];
    }
    let mut bytes = Vec::new();
    loop {
        match res.chunk().await {
            Ok(Some(c)) => {
                if bytes.len() + c.len() > VISION_BODY_LIMIT {
                    return vec![];
                }
                bytes.extend_from_slice(&c);
            }
            Ok(None) => break,
            Err(_) => return vec![],
        }
    }
    let raw = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&bytes);
    let Some(data) = ai::parse_json(&String::from_utf8_lossy(raw)) else { return vec![] };
    labels(&data)
}

/// `data?.responses?.[0]?.labelAnnotations ?? []` → 점수 0.75 이상 → description 글자만 → 8개.
/// 배열이 아니면 `.filter`가 없어 TypeError, 원소가 null이면 `l.score`에서 TypeError — 둘 다 catch로 빈 목록
fn labels(data: &Value) -> Vec<String> {
    let list = ai::prop(ai::prop(ai::prop(Some(data), "responses"), "0"), "labelAnnotations");
    let items = match list {
        None | Some(Value::Null) => return vec![],
        Some(Value::Array(a)) => a,
        Some(_) => return vec![],
    };
    if items.iter().any(Value::is_null) {
        return vec![];
    }
    items
        .iter()
        .filter_map(Value::as_object)
        .filter(|l| l.get("score").and_then(Value::as_f64).is_some_and(|s| s >= 0.75))
        .filter_map(|l| l.get("description").and_then(Value::as_str).map(str::to_string))
        .take(8)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn suggest_like_auto_tag_service() {
        assert_eq!(
            suggest(Some("서울의 밤, 한강(야경)"), Some("The night is calm and bright"), Some("cool")),
            vec!["서울의", "한강", "야경", "night", "calm", "bright", "청량한", "시원한", "겨울", "블루"]
        );
        assert_eq!(suggest(Some(""), None, None), Vec::<String>::new());
        // 불용어는 소문자로 비교, 같은 낱말은 한 번만, 한 글자는 빼고
        assert_eq!(suggest(Some("THE 가 숲 숲길 숲길"), None, Some("ſerene")), vec!["숲길", "고요한", "평화로운", "미니멀", "여백"]);
        // 키워드 6개에서 멈춘다
        assert_eq!(suggest(Some("aa bb cc dd ee ff gg"), None, None).len(), 6);
        // U+0085는 JS \s가 아니다 — 낱말 안에 남는다
        assert_eq!(suggest(Some("ab\u{85}cd"), None, None), vec!["ab\u{85}cd"]);
    }

    #[test]
    fn labels_like_ts() {
        let d: Value = serde_json::from_str(
            r#"{"responses":[{"labelAnnotations":[{"description":"Sky","score":0.9},{"description":"Cloud","score":0.5},5,"x",{"description":3,"score":0.99},{"score":0.8},{"description":"Sea","score":0.75}]}]}"#,
        )
        .unwrap();
        assert_eq!(labels(&d), vec!["Sky", "Sea"]);
        let with_null: Value = serde_json::from_str(r#"{"responses":[{"labelAnnotations":[{"description":"Sky","score":0.9},null]}]}"#).unwrap();
        assert!(labels(&with_null).is_empty());
        let obj: Value = serde_json::from_str(r#"{"responses":{"0":{"labelAnnotations":[{"description":"A","score":1}]}}}"#).unwrap();
        assert_eq!(labels(&obj), vec!["A"]);
        assert!(labels(&json!({"responses":[{"labelAnnotations":{"0":1}}]})).is_empty());
        assert!(labels(&Value::Null).is_empty());
    }
}
