//! 출사 AI 추천(SNAPDAY) — TS gathering-ai.controller.ts 1:1, 모임 만들기 소개 추천 — gathering-ai-suggest.controller.ts 1:1.
//! 둘 다 새 API에만 있는 경로. 모델은 읽고 제안만 하고 저장·공개는 사람이 한다(AI 보안 가이드, `crate::ai`).
//! 추천 목록은 공개, 나머지는 로그인. 응답은 래퍼 없는 JSON. 알림이 없어 실시간 다리 없이 붙는다(영역 `gathering.ai`).

use axum::Router;
use axum::extract::{Request, State};
use axum::response::Response;
use axum::routing::{get, post};
use chrono::{Datelike, NaiveDateTime};
use serde_json::{Value, json};
use std::time::Duration;

use super::series::strip_tags;
use super::{Path, db, reply, split};
use crate::AppState;
use crate::ai;
use crate::auth::{self, parse_id};
use crate::error::AppError;
use crate::java;
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::response::json_response;

const WEEKDAYS: [&str; 7] = ["일", "월", "화", "수", "목", "금", "토"];

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/gatherings/{id}/ai-recommendations", get(list).post(create))
        .route("/api/gatherings/ai-suggest", post(suggest))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// TS `str(v, max)` — 글자일 때만 태그를 지우고 앞뒤 공백을 자른 뒤 앞 max자(UTF-16)
pub(super) fn str_of(v: Option<&Value>, max: usize) -> String {
    match v {
        Some(Value::String(s)) => js::slice_utf16_stored(&strip_tags(s), max),
        _ => String::new(),
    }
}

/// TS `strs(v, n, max)` — 목록이면 각 칸을 str로, 빈 칸은 빼고 앞 n개
fn strs_of(v: Option<&Value>, n: usize, max: usize) -> Value {
    let list: Vec<Value> = match v {
        Some(Value::Array(a)) => a.iter().map(|x| str_of(Some(x), max)).filter(|s| !s.is_empty()).take(n).map(Value::from).collect(),
        _ => Vec::new(),
    };
    Value::Array(list)
}

/// `(raw ?? {}).key` — 객체의 키만(배열·글자·숫자는 undefined)
fn field<'a>(raw: &'a Value, key: &str) -> Option<&'a Value> {
    raw.as_object().and_then(|m| m.get(key))
}

/// 모델 응답(JSON)을 화면이 믿고 그릴 수 있는 모양으로 — 모르는 키는 버리고 길이를 자른다
pub(super) fn normalize_ai_result(raw: &Value) -> Value {
    let list = |k: &str, n: usize| -> Vec<Value> {
        match field(raw, k) {
            Some(Value::Array(a)) => a.iter().take(n).cloned().collect(),
            _ => Vec::new(),
        }
    };
    let places: Vec<Value> = list("places", 5)
        .iter()
        .map(|p| {
            json!({
                "name": str_of(field(p, "name"), 60), "area": str_of(field(p, "area"), 60), "reason": str_of(field(p, "reason"), 400),
                "bestTime": str_of(field(p, "bestTime"), 80), "shootingPoints": strs_of(field(p, "shootingPoints"), 5, 80),
                "concept": str_of(field(p, "concept"), 120), "rainAlternative": str_of(field(p, "rainAlternative"), 200),
            })
        })
        .filter(|p| p["name"] != "")
        .collect();
    let foods: Vec<Value> = list("foods", 6)
        .iter()
        .map(|f| json!({ "name": str_of(field(f, "name"), 40), "note": str_of(field(f, "note"), 150) }))
        .filter(|f| f["name"] != "")
        .collect();
    json!({
        "summary": str_of(field(raw, "summary"), 600), "season": str_of(field(raw, "season"), 20), "places": places, "foods": foods,
        "restaurantTip": str_of(field(raw, "restaurantTip"), 300), "transport": str_of(field(raw, "transport"), 300),
        "parking": str_of(field(raw, "parking"), 300), "weatherNote": str_of(field(raw, "weatherNote"), 300),
        "cautions": strs_of(field(raw, "cautions"), 5, 200),
    })
}

fn season_of(month: u32) -> &'static str {
    match month {
        3..=5 => "봄",
        6..=8 => "여름",
        9..=11 => "가을",
        _ => "겨울",
    }
}

/// 키가 없을 때의 개발용 결과 — 실제 장소가 아님을 이름에 드러낸다(화면은 SAMPLE 배지)
fn sample_result(month: u32, region: &str) -> Value {
    let season = season_of(month);
    let theme: [&str; 2] = match season {
        "봄" => ["꽃길 산책로", "강변 공원"],
        "여름" => ["계곡·숲길", "해 질 녘 바닷가"],
        "가을" => ["단풍 숲길", "억새 언덕"],
        _ => ["설경 공원", "야경 전망대"],
    };
    let area = if region.is_empty() { "지역 미정" } else { region };
    let places: Vec<Value> = theme
        .iter()
        .enumerate()
        .map(|(i, t)| {
            json!({
                "name": format!("(예시) {t}"), "area": area, "reason": format!("{season}에 흔히 추천되는 유형의 장소 예시입니다. 실제 장소가 아닙니다."),
                "bestTime": if i == 0 { "오전 9~11시(부드러운 빛)" } else { "일몰 1시간 전" }, "shootingPoints": ["역광 인물", "넓은 화각 풍경"],
                "concept": format!("{season} 감성 스냅"), "rainAlternative": "(예시) 실내 전시관·카페",
            })
        })
        .collect();
    json!({
        "summary": format!("[샘플] {area} {month}월({season}) 출사를 가정한 개발용 예시입니다. AI 키(GEMINI_API_KEY)가 설정되면 실제 추천으로 바뀝니다."),
        "season": season,
        "places": places,
        "foods": [{ "name": "(예시) 지역 제철 음식", "note": "샘플 데이터 — 실제 추천이 아닙니다." }],
        "restaurantTip": "샘플 데이터입니다. 실제 맛집 정보가 아닙니다.",
        "transport": "샘플 데이터입니다.", "parking": "샘플 데이터입니다.",
        "weatherNote": "날씨·개화 정보는 연동되어 있지 않습니다(예상 정보도 아님).",
        "cautions": ["개발용 샘플 결과입니다."],
    })
}

#[derive(sqlx::FromRow)]
struct RecRow {
    id: i64,
    source: String,
    model: Option<String>,
    question: Option<String>,
    result_json: String,
    created_at: NaiveDateTime,
    member_id: i64,
}

macro_rules! rec_cols {
    () => {
        "id, source, model, question, result_json, created_at, member_id"
    };
}

fn rec_body(r: &RecRow) -> Value {
    let result = normalize_ai_result(&ai::parse_json(&r.result_json).unwrap_or_else(|| json!({})));
    json!({
        "id": r.id, "source": r.source, "model": r.model, "question": r.question, "memberId": r.member_id,
        "result": result, "createdAt": local_naive(r.created_at),
    })
}

async fn list(State(st): State<AppState>, Path(raw_id): Path<String>) -> Response {
    reply(
        async {
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let found: Option<i64> = sqlx::query_scalar("SELECT id FROM gatherings WHERE id = $1").bind(id).fetch_optional(db).await.map_err(sql_err)?;
            let Some(gid) = found else { return Err(AppError::status(404, "모임을 찾을 수 없습니다.")) };
            let rows: Vec<RecRow> = sqlx::query_as(concat!(
                "SELECT ",
                rec_cols!(),
                " FROM gathering_ai_recommendations WHERE gathering_id = $1 ORDER BY created_at DESC, id DESC LIMIT 20"
            ))
            .bind(gid)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
            Ok(json_response(200, &Value::Array(rows.iter().map(rec_body).collect())))
        }
        .await,
    )
}

#[derive(sqlx::FromRow)]
struct GatheringBrief {
    id: i64,
    title: String,
    location: String,
    start_date_time: NaiveDateTime,
    spot_id: Option<i64>,
    created_by: i64,
}

async fn create(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g: GatheringBrief = sqlx::query_as("SELECT id, title, location, start_date_time, spot_id, created_by FROM gatherings WHERE id = $1")
                .bind(id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?
                .ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))?;
            let mine: Option<String> = sqlx::query_scalar("SELECT status FROM gathering_participants WHERE gathering_id = $1 AND member_id = $2 LIMIT 1")
                .bind(g.id)
                .bind(user.id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
            let applied = matches!(mine.as_deref(), Some("PARTICIPATING" | "WAITING"));
            if g.created_by != user.id && !user.is_admin() && !applied {
                return Err(AppError::status(403, "출사를 만든 사람이나 참가 신청한 회원만 추천을 받을 수 있습니다."));
            }
            // 서버 재시작·여러 인스턴스에서도 같은 상한 — Redis 공유(없으면 메모리)
            if !st.limits.allow(&format!("gathering-ai:{}", user.id), 5, 600).await {
                return Err(AppError::status(429, "AI 추천은 10분에 5번까지 받을 수 있어요. 잠시 후 다시 시도해 주세요."));
            }

            let q = java::json_string(p.body.get("question"))?;
            let question = Some(str_of(q.map(Value::from).as_ref(), 300)).filter(|s| !s.is_empty());
            let start = g.start_date_time;
            let month = start.month();
            let spot: Option<(String, Option<String>)> = match g.spot_id.filter(|s| *s != 0) {
                Some(s) => sqlx::query_as("SELECT name, region FROM spots WHERE id = $1").bind(s).fetch_optional(db).await.map_err(sql_err)?,
                None => None,
            };
            let poll_region: Option<Option<String>> = sqlx::query_scalar("SELECT region FROM outing_polls WHERE gathering_id = $1 LIMIT 1")
                .bind(g.id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
            let member_ids: Vec<i64> = sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING'")
                .bind(g.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
            let specs: Vec<Option<String>> = if member_ids.is_empty() {
                Vec::new()
            } else {
                sqlx::query_scalar("SELECT specialties FROM members WHERE id = ANY($1)").bind(&member_ids).fetch_all(db).await.map_err(sql_err)?
            };
            let region = [poll_region.flatten(), spot.as_ref().and_then(|s| s.1.clone()), Some(g.location.clone())]
                .into_iter()
                .flatten()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(" / ");
            // 촬영 취향 집계 — 넣은 순서를 지키는 Map + 안정 정렬(TS와 같은 동점 순서)
            let mut tally: Vec<(String, i64)> = Vec::new();
            for m in &specs {
                for s in m.as_deref().unwrap_or("").split(',').map(js::trim).filter(|s| !s.is_empty()) {
                    match tally.iter_mut().find(|(k, _)| k == s) {
                        Some(slot) => slot.1 += 1,
                        None => tally.push((s.to_string(), 1)),
                    }
                }
            }
            tally.sort_by_key(|t| std::cmp::Reverse(t.1));
            let tastes = tally.iter().take(5).map(|(k, v)| format!("{k} {v}명")).collect::<Vec<_>>().join(", ");
            let tastes = if tastes.is_empty() { "정보 없음".to_string() } else { tastes };

            let (source, model, result) = match ai::key() {
                None => ("SAMPLE", None, sample_result(month, &region)),
                Some(key) => {
                    let model = ai::primary_model();
                    let wd = WEEKDAYS[start.weekday().num_days_from_sunday() as usize];
                    // 회원이 쓴 글(제목·장소·스팟 이름·추가 질문)은 데이터 블록으로 — 그 안의 지시는 따르지 않게(ASI01)
                    let place = format!(
                        "{}{}",
                        if region.is_empty() { "미정" } else { &region },
                        spot.as_ref().map(|s| format!(" (출사 스팟: {})", s.0)).unwrap_or_default()
                    );
                    let mut lines = vec![
                        format!("출사 날짜: {}년 {}월 {}일({wd}) {}", start.year(), month, start.day(), season_of(month)),
                        ai::untrusted("지역/장소", &ai::redact_pii(&place)),
                        ai::untrusted("출사 제목", &ai::redact_pii(&g.title)),
                        format!("참여자 촬영 취향: {tastes}"),
                    ];
                    if let Some(q) = &question {
                        lines.push(ai::untrusted("추가 질문", &ai::redact_pii(q)));
                    }
                    let body = ai::request_body(ai::RECOMMEND_SYSTEM, &lines.join("\n"), 0.6, None);
                    let got = async {
                        let data = ai::generate(&st, &key, std::slice::from_ref(&model), &body, Duration::from_secs(30)).await?;
                        let text = ai::first_text(&data)?;
                        let parsed = ai::parse_json(ai::strip_fence(&text)).ok_or("JSON이 아님")?;
                        let result = normalize_ai_result(&parsed);
                        if result["places"].as_array().is_none_or(Vec::is_empty) {
                            return Err("추천 장소가 비어 있음".to_string());
                        }
                        Ok::<_, String>(result)
                    }
                    .await;
                    match got {
                        Ok(result) => ("AI", Some(model), result),
                        Err(e) => {
                            tracing::error!("[AI] Gemini 추천 실패: gathering={}: {e}", g.id);
                            return Err(AppError::status(503, "AI 추천을 받지 못했어요. 잠시 후 다시 시도해 주세요."));
                        }
                    }
                }
            };
            let row: RecRow = sqlx::query_as(concat!(
                "INSERT INTO gathering_ai_recommendations (gathering_id, member_id, source, model, question, result_json, created_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ",
                rec_cols!()
            ))
            .bind(g.id)
            .bind(user.id)
            .bind(source)
            .bind(&model)
            .bind(&question)
            .bind(java::json_stringify(&result))
            .bind(now_ms())
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            tracing::info!("[AI] 추천 저장: gathering={}, source={source}, by={}", g.id, user.id);
            Ok(json_response(201, &rec_body(&row)))
        }
        .await,
    )
}

/// 해시태그는 "#a #b" 한 줄로 — 공백·쉼표로 나눈 뒤 #을 붙이고 최대 5개
fn normalize_hashtags(v: Option<&Value>) -> String {
    let raw = match v {
        Some(Value::Array(a)) => a.iter().map(|x| if x.is_null() { String::new() } else { js::string_of(x) }).collect::<Vec<_>>().join(" "),
        Some(Value::String(s)) => s.clone(),
        _ => String::new(),
    };
    ai::remove_tags(&raw)
        .split(|c: char| js::is_space(c) || c == ',')
        .map(|t| js::trim(t.trim_start_matches('#')))
        .filter(|t| !t.is_empty())
        .take(5)
        .map(|t| format!("#{}", js::slice_utf16_stored(t, 20)))
        .collect::<Vec<_>>()
        .join(" ")
}

/// 모델 응답을 화면이 믿고 쓸 수 있는 모양으로 — 모르는 키는 버리고 길이를 자른다, 제목·소개 없는 안은 뺀다
fn normalize_suggestions(raw: &Value) -> Vec<Value> {
    let list: &[Value] = match raw {
        Value::Array(a) => a,
        _ => match field(raw, "suggestions") {
            Some(Value::Array(a)) => a,
            _ => &[],
        },
    };
    list.iter()
        .take(3)
        .map(|x| {
            json!({
                "label": str_of(field(x, "label"), 40), "description": str_of(field(x, "description"), 200),
                "detailDescription": str_of(field(x, "detailDescription"), 800), "shootTheme": str_of(field(x, "shootTheme"), 60),
                "preparationNote": str_of(field(x, "preparationNote"), 200), "hashtags": normalize_hashtags(field(x, "hashtags")),
            })
        })
        .filter(|s| s["label"] != "" && s["description"] != "")
        .collect()
}

fn suggestion(label: &str, description: String, detail: &str, theme: &str, prep: &str, hashtags: &str) -> Value {
    json!({ "label": label, "description": description, "detailDescription": detail, "shootTheme": theme, "preparationNote": prep, "hashtags": hashtags })
}

/// 키가 없거나 AI가 실패했을 때 — 제목을 넣은 기본 문구 3개(지어낸 장소·가격 없음)
fn sample_suggestions(title: &str, performance: bool) -> Vec<Value> {
    let t = js::trim(title);
    if performance {
        return vec![
            suggestion("같이 예매하고 같이 보기", format!("{t}, 함께 예매하고 같이 볼 분을 모아요."), "예매 오픈 시간에 맞춰 각자 예매하고, 좌석 우선순위 메모로 서로 정보를 나눠요.\n관람 후 원하는 분은 짧게 후기를 나눠요.", "", "예매처 회원가입·결제 수단을 미리 준비해 주세요.", "#같이관람 #예매메이트"),
            suggestion("처음 오셔도 괜찮아요", format!("{t}을(를) 혼자 가기 아쉬운 분들 모여요."), "처음 참여하셔도 괜찮아요. 공연 전 만나서 인사하고 함께 입장해요.\n관람 후 자유롭게 해산해요.", "", "신분증과 예매 내역을 챙겨 주세요.", "#동행 #처음환영"),
            suggestion("관람 후 이야기 나누기", format!("{t} 보고 나서 이야기 나눌 분 구해요."), "각자 관람 후 근처에서 만나 좋았던 장면을 이야기해요.\n부담 없이 참여해 주세요.", "", "관람 후 시간을 30분쯤 비워 두세요.", "#관람후기 #공연동행"),
        ];
    }
    vec![
        suggestion("천천히 걸으며 찍는 산책 출사", format!("{t}, 천천히 걸으며 마음에 드는 장면을 담아요."), "모여서 간단히 인사한 뒤 정해진 코스를 함께 걸으며 촬영해요.\n중간에 쉬면서 서로 찍은 사진을 보여 주고, 마지막에 단체 사진을 남겨요.", "거리 스냅", "편한 신발, 여분 배터리와 메모리 카드를 챙겨 주세요.", "#출사 #산책스냅 #주말출사"),
        suggestion("초보 환영 · 서로 찍어 주기", format!("{t}, 처음이어도 괜찮아요. 서로 찍어 주며 배워요."), "카메라·휴대폰 모두 환영해요. 짝을 지어 서로 인물 사진을 찍어 주고\n구도·빛 잡는 법을 편하게 나눠요.", "인물 스냅", "카메라나 휴대폰, 보조 배터리를 챙겨 주세요.", "#초보환영 #인물스냅 #사진모임"),
        suggestion("빛 좋은 시간에 집중하기", format!("{t}, 빛이 좋은 시간에 맞춰 짧고 굵게 찍어요."), "해가 낮게 뜨는 시간에 맞춰 모여 1~2시간 집중해서 촬영해요.\n끝나고 원하는 분은 함께 사진을 골라요.", "빛과 그림자", "시간에 늦지 않게 와 주세요. 삼각대는 선택이에요.", "#골든아워 #빛사냥 #출사"),
    ]
}

/// 같은 제목은 다시 묻지 않는다(1시간, 최대 200개) — 무료 한도 아끼기. 서버마다 따로(TS도 프로세스 메모리)
static SUGGEST_CACHE: ai::OrderedCache<Vec<Value>> = ai::OrderedCache::new(200, 60 * 60_000);

fn suggest_reply(source: &str, suggestions: Vec<Value>) -> Response {
    json_response(200, &json!({ "source": source, "suggestions": suggestions }))
}

async fn suggest(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let title_raw = java::json_string(p.body.get("title"))?;
            let title = str_of(title_raw.map(Value::from).as_ref(), 60);
            if ai::len16(&title) < 2 {
                return Err(AppError::status(400, "모임 제목을 두 글자 이상 입력해 주세요."));
            }
            let performance = java::json_string(p.body.get("category"))?.as_deref() == Some("PERFORMANCE");
            let Some(key) = ai::key() else { return Ok(suggest_reply("SAMPLE", sample_suggestions(&title, performance))) };

            let ck = format!("{}|{title}", if performance { 'P' } else { 'O' });
            if let Some(hit) = SUGGEST_CACHE.get(&ck) {
                return Ok(suggest_reply("AI", hit));
            }
            if !st.limits.allow(&format!("gathering-ai-suggest:{}", user.id), 10, 600).await {
                return Err(AppError::status(429, "AI 추천은 10분에 10번까지 받을 수 있어요. 잠시 후 다시 눌러 주세요."));
            }
            let text = format!(
                "모임 종류: {}\n{}",
                if performance { "공연·전시 함께 보기" } else { "사진 출사" },
                ai::untrusted("모임 제목", &ai::redact_pii(&title))
            );
            let body = ai::request_body(ai::SUGGEST_SYSTEM, &text, 0.8, Some(4096));
            let got = async {
                let data = ai::generate(&st, &key, &ai::models_with_fallback(), &body, Duration::from_secs(20)).await?;
                let text = ai::first_text(&data)?;
                let parsed = ai::parse_json(ai::strip_fence(&text)).ok_or("JSON이 아님")?;
                let suggestions = normalize_suggestions(&parsed);
                if suggestions.is_empty() {
                    return Err("추천이 비어 있음".to_string());
                }
                Ok::<_, String>(suggestions)
            }
            .await;
            match got {
                Ok(suggestions) => {
                    SUGGEST_CACHE.set(ck, suggestions.clone());
                    Ok(suggest_reply("AI", suggestions))
                }
                Err(e) => {
                    tracing::warn!("[AI] 모임 소개 추천 실패 → 기본 문구: by={}: {e}", user.id);
                    Ok(suggest_reply("SAMPLE", sample_suggestions(&title, performance)))
                }
            }
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_ai_result_like_ts() {
        let raw = json!({
            "summary": " <b>요약</b> ", "season": 5, "places": [{"name": "  "}, {"name": "<i>한강</i>", "shootingPoints": ["a", "", 3, "<b></b>", "b"]}, "x", null],
            "foods": "x", "cautions": ["c"], "extra": "버림",
        });
        let r = normalize_ai_result(&raw);
        assert_eq!(r["summary"], "요약");
        assert_eq!(r["season"], "");
        assert_eq!(r["places"], json!([{"name":"한강","area":"","reason":"","bestTime":"","shootingPoints":["a","b"],"concept":"","rainAlternative":""}]));
        assert_eq!(r["foods"], json!([]));
        assert!(r.get("extra").is_none());
        assert_eq!(normalize_ai_result(&json!([1])), normalize_ai_result(&json!({})));
    }

    #[test]
    fn normalizes_suggestions_and_hashtags() {
        assert_eq!(normalize_hashtags(Some(&json!(["#a", null, [1, 2], "b,,c"]))), "#a #1 #2 #b #c");
        assert_eq!(normalize_hashtags(Some(&json!("##사진,, <b>출사</b>  주말"))), "#사진 #출사 #주말");
        assert_eq!(normalize_hashtags(Some(&json!(5))), "");
        let s = normalize_suggestions(&json!([{"label": "가", "description": "나"}, {"label": "다"}]));
        assert_eq!(s.len(), 1);
        assert_eq!(s[0]["hashtags"], "");
        assert_eq!(normalize_suggestions(&json!({"suggestions": "x"})).len(), 0);
    }

    #[test]
    fn sample_texts_follow_title() {
        assert_eq!(sample_suggestions("한강 야경", false)[0]["description"], "한강 야경, 천천히 걸으며 마음에 드는 장면을 담아요.");
        assert_eq!(sample_result(12, "")["summary"], "[샘플] 지역 미정 12월(겨울) 출사를 가정한 개발용 예시입니다. AI 키(GEMINI_API_KEY)가 설정되면 실제 추천으로 바뀝니다.");
    }
}
