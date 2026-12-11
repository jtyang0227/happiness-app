//! AI 어시스턴트 챗봇(R8c) — TS assistant/assistant.controller.ts 1:1. 응답은 래퍼 없는 JSON(`{reply}` 또는 `{error}`).
//! 공개 `POST /api/assistant/chat`(포트폴리오 방문객, IP당 60초 10번), 로그인 `POST /api/assistant/chat/workspace`(회원당 60초 20번) — 둘 다 Redis 공유 `rl:assistant-*`.
//! 대화는 저장하지 않는다(요청마다 history). 안전장치는 `crate::ai`(시스템 프롬프트 끝 AI_SAFETY_RULES, 연락처 가림, AI_DISABLED) — GUIDE_ai-agent-security.md.

use axum::Router;
use axum::extract::{Request, State};
use axum::response::Response;
use axum::routing::post;
use serde_json::{Value, json};
use std::time::Duration;

use super::{ip_of, reply, split};
use crate::AppState;
use crate::ai;
use crate::auth;
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::java;
use crate::js;
use crate::response::{ErrorCode, json_response};

const MAX_HISTORY_TURNS: usize = 20;
const MAX_MESSAGE_LENGTH: usize = 2000;
/// 이전 대화 전체 글자 상한(UTF-16) — 넘으면 오래된 턴부터 버린다
const MAX_HISTORY_CHARS: usize = 12000;
const FALLBACK_REPLY: &str = "죄송해요, 지금은 답변을 드리기 어려워요. 다시 한번 말씀해주시겠어요?";
const FAILED: &str = "AI 응답 생성에 실패했습니다. 잠시 후 다시 시도해주세요.";

const PORTFOLIO_SYSTEM_PROMPT: &str = concat!(
    "당신은 사진작가 포트폴리오 갤러리 서비스 'Happiness'의 방문객 응대 도우미입니다.\n",
    "방문객이 포트폴리오를 둘러보다가 촬영 문의, 예약 절차, 서비스 이용 방법 등을\n",
    "물어보면 친절하고 간결하게 한국어로 답변하세요.\n",
    "\n",
    "지켜야 할 것:\n",
    "- 특정 작가의 실제 사진, 가격, 예약 가능 일정 등 구체적인 데이터는 알지 못합니다.\n",
    "  그런 질문에는 \"정확한 정보는 포트폴리오 페이지의 문의하기 또는 예약 버튼을\n",
    "  이용해 작가에게 직접 문의해주세요\"라고 안내하세요.\n",
    "- 답변은 3~4문장 이내로 간결하게 작성하세요.\n",
    "- 서비스와 무관한 질문(코딩, 시사, 개인정보 등)에는 정중히 답변을 거절하세요.\n",
);

const WORKSPACE_SYSTEM_PROMPT: &str = concat!(
    "당신은 사진작가 포트폴리오 갤러리 서비스 'Happiness'의 사용법을 안내하는\n",
    "도우미입니다. 로그인한 작가 회원이 사진 등록, 시리즈 관리, 촬영 예약, 납품,\n",
    "약속(미팅) 기능 등 앱 사용법을 물어보면 친절하고 간결하게 한국어로 답변하세요.\n",
    "\n",
    "지켜야 할 것:\n",
    "- 로그인한 사용자의 실제 사진, 통계, 예약 데이터는 알지 못합니다. 구체적인\n",
    "  본인 데이터에 대한 질문에는 \"프로필 페이지의 해당 메뉴에서 확인하실 수\n",
    "  있어요\"처럼 안내하세요.\n",
    "- 답변은 3~4문장 이내로 간결하게 작성하세요.\n",
    "- 서비스와 무관한 질문에는 정중히 답변을 거절하세요.\n",
);

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/assistant/chat", post(chat_public))
        .route("/api/assistant/chat/workspace", post(chat_workspace))
}

fn too_many() -> AppError {
    AppError::raw(429, json!({ "error": "잠시 후 다시 시도해주세요." }))
}

/// 사용자에게 보여도 되는 사유 — 503 {error}
fn unavailable(message: impl Into<String>) -> AppError {
    AppError::raw(503, json!({ "error": message.into() }))
}

async fn chat_public(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let ip = ip_of(&st, &p.headers, p.peer);
            if !st.limits.allow(&format!("assistant-ip:{ip}"), 10, 60).await {
                return Err(too_many());
            }
            answer(&st, &system_prompt(PORTFOLIO_SYSTEM_PROMPT), &p.body).await
        }
        .await,
    )
}

async fn chat_workspace(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            if !st.limits.allow(&format!("assistant-member:{}", user.id), 20, 60).await {
                return Err(too_many());
            }
            answer(&st, &system_prompt(WORKSPACE_SYSTEM_PROMPT), &p.body).await
        }
        .await,
    )
}

/// TS 템플릿 `...세요.\n${AI_SAFETY_RULES}`
fn system_prompt(head: &str) -> String {
    format!("{head}{}", ai::AI_SAFETY_RULES)
}

struct Turn {
    role: Option<String>,
    content: Option<String>,
}

/// TS reply() — 본문 해석(틀리면 400 C002) 뒤 생성, 사용자에게 보일 사유는 503 {error}
async fn answer(st: &AppState, system: &str, b: &Json) -> AppResult<Response> {
    let message = java::json_string(b.get("message"))?;
    let items: &[Value] = match b.get("history") {
        None | Some(Value::Null) => &[],
        Some(Value::Array(a)) => a,
        Some(_) => return Err(AppError::of(ErrorCode::INVALID_INPUT)),
    };
    let mut history = Vec::with_capacity(items.len());
    for h in items {
        // `(h ?? {}).role` — 객체가 아니면(글자·숫자·배열) 두 칸 모두 undefined
        let o = h.as_object();
        history.push(Turn { role: java::json_string(o.and_then(|o| o.get("role")))?, content: java::json_string(o.and_then(|o| o.get("content")))? });
    }
    let text = generate(st, system, &history, message.as_deref()).await?;
    Ok(json_response(200, &json!({ "reply": text })))
}

fn turn(role: &str, text: String) -> Value {
    json!({ "role": role, "parts": [{ "text": text }] })
}

/// TS generate() — 키는 다듬지 않은 `GEMINI_API_KEY`(Java isBlank로만 검사), 모델 하나, 30초
async fn generate(st: &AppState, system: &str, history: &[Turn], message: Option<&str>) -> AppResult<String> {
    let key = std::env::var("GEMINI_API_KEY").unwrap_or_default();
    if key.is_empty() || java::is_blank(&key) || ai::ai_disabled() {
        return Err(unavailable("AI 어시스턴트가 아직 설정되지 않았습니다. 관리자에게 문의해주세요."));
    }
    let Some(message) = message.filter(|m| !java::is_blank(m)) else { return Err(unavailable("메시지를 입력해주세요.")) };
    if ai::len16(message) > MAX_MESSAGE_LENGTH {
        return Err(unavailable(format!("메시지가 너무 깁니다. {MAX_MESSAGE_LENGTH}자 이내로 입력해주세요.")));
    }
    // 외부 모델로 보내기 전 연락처를 가리고, 턴마다·전체 길이를 자른다(최근 것부터 12,000자까지)
    let recent = &history[history.len().saturating_sub(MAX_HISTORY_TURNS)..];
    let kept: Vec<(&str, String)> = recent
        .iter()
        .filter_map(|h| {
            let c = h.content.as_deref().filter(|c| !java::is_blank(c))?;
            let role = if h.role.as_deref() == Some("model") { "model" } else { "user" };
            Some((role, ai::redact_pii(&js::slice_utf16_stored(c, MAX_MESSAGE_LENGTH))))
        })
        .collect();
    let mut total = 0;
    let mut contents: Vec<Value> = Vec::new();
    for (role, text) in kept.into_iter().rev() {
        total += ai::len16(&text);
        if total <= MAX_HISTORY_CHARS {
            contents.push(turn(role, text));
        }
    }
    contents.reverse();
    contents.push(turn("user", ai::redact_pii(message)));
    let model = ai::primary_model();
    let body = java::json_stringify(&json!({
        "contents": contents,
        "systemInstruction": { "parts": [{ "text": system }] },
        "generationConfig": { "maxOutputTokens": 1024 },
    }));
    let url = format!("{}/v1beta/models/{}:generateContent", ai::base_url(), js::encode_uri_component(&model));
    let sent = st
        .outbound
        .post(url)
        .header("Content-Type", "application/json")
        .header("x-goog-api-key", key)
        .body(body)
        .timeout(Duration::from_secs(30))
        .send()
        .await;
    let res = match sent {
        Ok(r) => r,
        Err(e) => {
            tracing::error!("Gemini API 호출 실패: {}", if e.is_timeout() { "시간 초과".to_string() } else { e.without_url().to_string() });
            return Err(unavailable(FAILED));
        }
    };
    if !res.status().is_success() {
        let status = res.status().as_u16();
        let text = res.bytes().await.map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
        tracing::error!("Gemini API 오류 응답 {status}: {}", ai::log_snippet(&text));
        return Err(unavailable(FAILED));
    }
    // res.json() — 앞 BOM을 떼고 UTF-8(깨진 바이트는 U+FFFD)로 읽어 JSON.parse. 읽기·해석이 실패하면 기본 답
    let data = match res.bytes().await {
        Ok(bytes) => {
            let raw = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&bytes);
            ai::parse_json(&String::from_utf8_lossy(raw))
        }
        Err(_) => None,
    };
    let Some(data) = data.filter(|d| !d.is_null()) else {
        tracing::error!("Gemini 응답 파싱 실패");
        return Ok(FALLBACK_REPLY.into());
    };
    let part = ai::prop(ai::prop(ai::prop(ai::prop(Some(&data), "candidates"), "0"), "content"), "parts");
    // 화면은 글자로만 그린다. 그래도 태그·과도한 길이는 잘라 둔다
    Ok(match ai::prop(ai::prop(part, "0"), "text") {
        None | Some(Value::Null) => FALLBACK_REPLY.into(),
        Some(t) => js::slice_utf16_stored(&ai::remove_tags(&js::string_of(t)), 4000),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prompts_end_with_safety_rules() {
        let p = system_prompt(PORTFOLIO_SYSTEM_PROMPT);
        assert!(p.starts_with("당신은 사진작가 포트폴리오 갤러리 서비스 'Happiness'의 방문객 응대 도우미입니다.\n"));
        assert!(p.ends_with(ai::AI_SAFETY_RULES));
        assert!(system_prompt(WORKSPACE_SYSTEM_PROMPT).contains("거절하세요.\n"));
    }
}
