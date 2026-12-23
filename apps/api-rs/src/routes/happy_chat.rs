//! 해피 AI 비서 — 대화로 맡기기(2026-12-23 사용자 "A 먼저, 이어서 C", DESIGN_PROMPT_happy-chat.md).
//! 한 마디를 규칙으로 읽어 다섯 갈래로 나눈다: 모임 열기(맡기기 계획) · 할 일 확인(내가 연 모임) · 다음 날짜 묻기(끝난 모임) ·
//! 인스타 글(참여한 출사) · 도움말. 모델을 부르지 않는다 — 회원 말·이름이 밖으로 나가지 않는다. 대화는 저장하지 않는다(브라우저만).
//! 실제 일(모임 열기·확인·보내기)은 기존 경로가 하고, 여기는 "무엇을 할지"와 갈 곳(href)만 돌려준다.

use axum::Router;
use axum::extract::{Request, State};
use axum::response::Response;
use axum::routing::post;
use chrono::Duration;
use serde_json::{Value, json};

use super::gathering_agent::{board_of, clean, plan_value};
use super::gathering_helper::{self as helper, kst_label};
use super::{db, reply, split};
use crate::AppState;
use crate::ai;
use crate::auth;
use crate::error::{AppError, AppResult};
use crate::java;
use crate::response::json_response;
use crate::time::wall_clock_now;

const MAX_ITEMS: i64 = 6;

pub fn router() -> Router<AppState> {
    Router::new().route("/api/gatherings/agent/chat", post(chat))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Intent {
    Open,
    OpenAsk,
    Status,
    DatePoll,
    Insta,
    Help,
}

impl Intent {
    fn key(self) -> &'static str {
        match self {
            Intent::Open => "OPEN",
            Intent::OpenAsk => "OPEN_ASK",
            Intent::Status => "STATUS",
            Intent::DatePoll => "DATE_POLL",
            Intent::Insta => "INSTA",
            Intent::Help => "HELP",
        }
    }
}

fn has(text: &str, words: &[&str]) -> bool {
    words.iter().any(|w| text.contains(w))
}

const INSTA_WORDS: [&str; 6] = ["인스타", "캡션", "해시태그", "게시물", "피드에", "instagram"];
const DATE_WORDS: [&str; 4] = ["날짜", "언제", "날 잡", "일정"];
const ASK_WORDS: [&str; 6] = ["묻", "물어", "투표", "정하", "잡아", "골라"];
const STATUS_WORDS: [&str; 11] = ["할 일", "할일", "확인", "어때", "어떻게 돼", "상황", "진행", "챙길", "알려줘", "뭐 있", "밀린"];
const OPEN_WORDS: [&str; 9] = ["모아", "모집", "열어", "열기", "만들어", "만들기", "출사", "모임", "가자"];
const WHEN_WORDS: [&str; 14] =
    ["오늘", "내일", "모레", "이번 주", "다음 주", "주말", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일", "시"];
/// "모임 열기"처럼 내용 없이 열자는 말만 있을 때 지우는 말(긴 것 먼저)
const FILLER: [&str; 14] =
    ["만들어줘", "만들어", "만들기", "열어줘", "열어", "열기", "하고 싶어", "해줘", "모임", "출사", "새", "하나", "줘", "요"];

/// 한 마디의 갈래 — 규칙만(단위 테스트로 고정). 순서: 인스타 → 날짜 묻기 → 할 일 → 모임 열기 → 도움말
pub(crate) fn classify(raw: &str) -> Intent {
    let text = raw.to_lowercase();
    if has(&text, &INSTA_WORDS) {
        return Intent::Insta;
    }
    let next = text.contains("다음") && (text.contains("출사") || text.contains("모임"));
    if has(&text, &DATE_WORDS) && (has(&text, &ASK_WORDS) || next) && !has(&text, &WHEN_WORDS[..13]) {
        return Intent::DatePoll;
    }
    let count = text.chars().any(|c| c.is_ascii_digit()) && text.contains('명');
    let when = has(&text, &WHEN_WORDS[..13]);
    if has(&text, &STATUS_WORDS) && !count && !when {
        return Intent::Status;
    }
    if has(&text, &OPEN_WORDS) || count || when {
        let mut rest = text.clone();
        for f in FILLER {
            rest = rest.replace(f, "");
        }
        let rest: String = rest.chars().filter(|c| c.is_alphanumeric()).collect();
        return if rest.chars().count() < 2 { Intent::OpenAsk } else { Intent::Open };
    }
    Intent::Help
}

fn item(id: i64, title: &str, detail: String, action: &str, href: String) -> Value {
    json!({ "gatheringId": id, "title": title, "detail": detail, "action": action, "href": href })
}

/// 내가 연 진행 중 모임(끝난 지 7일 안 포함) — 확인할 일·질문 수
async fn status_items(db: &sqlx::PgPool, me: i64) -> AppResult<(Vec<Value>, i64)> {
    let since = wall_clock_now() - Duration::days(7);
    let ids: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM gatherings WHERE created_by = $1 AND (status IN ('RECRUITING','RECRUITMENT_CLOSED','SCHEDULED','ONGOING') \
         OR (status = 'ENDED' AND end_date_time > $2)) ORDER BY start_date_time ASC, id ASC LIMIT $3",
    )
    .bind(me)
    .bind(since)
    .bind(MAX_ITEMS)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let mut items = Vec::new();
    let mut pending = 0;
    for id in ids {
        let g = helper::load(db, id).await?;
        let b = board_of(db, &g).await?;
        let confirms = b["confirms"].as_array().map_or(0, |a| a.len() as i64);
        let questions = b["questionCount"].as_i64().unwrap_or(0);
        pending += confirms + questions;
        let detail = if confirms + questions > 0 {
            let mut parts = Vec::new();
            if confirms > 0 {
                parts.push(format!("확인할 일 {confirms}개"));
            }
            if questions > 0 {
                parts.push(format!("넘어온 질문 {questions}개"));
            }
            parts.join(" · ")
        } else if b["entrusted"].as_bool() == Some(true) {
            if b["status"] == "PAUSED" { "해피가 멈춰 있어요".into() } else { "해피가 챙기는 중".into() }
        } else {
            "해피에게 맡기지 않았어요".into()
        };
        let detail = format!("{} · {}", kst_label(g.start_date_time), detail);
        let action = if confirms + questions > 0 { "확인하기" } else { "보기" };
        items.push(item(g.id, &g.title, detail, action, format!("/gatherings/{}?tab=story", g.id)));
    }
    Ok((items, pending))
}

/// 내가 연, 끝난 지 30일 안 모임 — 날짜 투표가 있는지
async fn date_poll_items(db: &sqlx::PgPool, me: i64) -> AppResult<Vec<Value>> {
    let since = wall_clock_now() - Duration::days(30);
    let rows: Vec<(i64, String, chrono::NaiveDateTime, bool)> = sqlx::query_as(
        "SELECT g.id, g.title, g.start_date_time, EXISTS (SELECT 1 FROM gathering_date_options o WHERE o.gathering_id = g.id) \
         FROM gatherings g WHERE g.created_by = $1 AND g.status = 'ENDED' AND g.end_date_time > $2 \
         ORDER BY g.end_date_time DESC, g.id DESC LIMIT $3",
    )
    .bind(me)
    .bind(since)
    .bind(MAX_ITEMS)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    Ok(rows
        .into_iter()
        .map(|(id, title, start, polled)| {
            let (detail, action) = if polled { ("날짜 묻는 중", "결과 보기") } else { ("후보 날짜를 골라 뒀어요", "날짜 묻기") };
            item(id, &title, format!("{} · {detail}", kst_label(start)), action, format!("/gatherings/{id}?tab=story"))
        })
        .collect())
}

/// 내가 참여한 진행 중·끝난 지 60일 안 출사 중 사진이 있는 것
async fn insta_items(db: &sqlx::PgPool, me: i64) -> AppResult<Vec<Value>> {
    let since = wall_clock_now() - Duration::days(60);
    let rows: Vec<(i64, String, chrono::NaiveDateTime, i64)> = sqlx::query_as(
        "SELECT g.id, g.title, g.start_date_time, \
           (SELECT count(*) FROM gathering_photos ph JOIN gathering_posts po ON po.id = ph.gathering_post_id WHERE po.gathering_id = g.id) AS n \
         FROM gatherings g JOIN gathering_participants p ON p.gathering_id = g.id AND p.member_id = $1 AND p.status = 'PARTICIPATING' \
         WHERE (g.status = 'ONGOING' OR (g.status = 'ENDED' AND g.end_date_time > $2)) \
         ORDER BY g.start_date_time DESC, g.id DESC LIMIT $3",
    )
    .bind(me)
    .bind(since)
    .bind(MAX_ITEMS)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    Ok(rows
        .into_iter()
        .filter(|r| r.3 > 0)
        .map(|(id, title, start, n)| item(id, &title, format!("{} · 사진 {n}장", kst_label(start)), "글 만들기", format!("/gatherings/{id}/insta")))
        .collect())
}

const HELP_REPLY: &str = "이런 걸 할 수 있어요. 한 줄로 모임을 열고 끝까지 챙기기, 내 모임에서 확인할 일 모아 보기, 끝난 출사의 다음 날짜 묻기, 출사 사진으로 인스타 글 만들기.";
const OPEN_ASK_REPLY: &str = "어떤 모임인지 한 줄로 알려 주세요. 언제·어디서·몇 명이면 충분해요. 예) 다음 주 토요일 성수동 출사 6명";

/// POST /api/gatherings/agent/chat {text} → {intent, reply, plan?, items[]}
async fn chat(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let text = clean(java::json_string(p.body.get("text"))?);
            if !(1..=200).contains(&ai::len16(&text)) {
                return Err(AppError::status(400, "해피에게 할 말을 200자 안으로 적어 주세요."));
            }
            if !st.limits.allow(&format!("agent-chat:{}", user.id), 40, 600).await {
                return Err(AppError::status(429, "잠시 후 다시 말해 주세요."));
            }
            let db = db(&st)?;
            let intent = classify(&text);
            let mut plan = Value::Null;
            let (reply_text, items): (String, Vec<Value>) = match intent {
                Intent::Open => {
                    plan = plan_value(db, user.id, &text).await?;
                    let missing = plan["questions"].as_array().is_some_and(|q| !q.is_empty());
                    let r = if missing {
                        "계획을 세워 봤어요. 장소만 정하면 바로 열 수 있어요."
                    } else {
                        "계획을 세워 봤어요. 짐작한 칸만 확인하고 열어 주세요."
                    };
                    (r.into(), Vec::new())
                }
                Intent::OpenAsk => (OPEN_ASK_REPLY.into(), Vec::new()),
                Intent::Status => {
                    let (items, pending) = status_items(db, user.id).await?;
                    let r = if items.is_empty() {
                        "지금 진행 중인 내 모임이 없어요. 한 줄로 모임을 열어 볼까요?".to_string()
                    } else if pending > 0 {
                        format!("확인할 일이 {pending}개 있어요. 눌러서 바로 처리해 주세요.")
                    } else {
                        "지금 확인할 일은 없어요. 나머지는 해피가 챙기고 있어요.".to_string()
                    };
                    (r, items)
                }
                Intent::DatePoll => {
                    let items = date_poll_items(db, user.id).await?;
                    let r = if items.is_empty() {
                        "최근 30일 안에 끝난 내 모임이 없어요. 날짜 묻기는 모임이 끝난 뒤에 할 수 있어요."
                    } else {
                        "어느 모임의 다음 날짜를 물어볼까요? 지난번과 같은 요일·시각으로 후보를 골라 둘게요."
                    };
                    (r.into(), items)
                }
                Intent::Insta => {
                    let items = insta_items(db, user.id).await?;
                    let r = if items.is_empty() {
                        "사진이 올라온 최근 출사가 없어요. 출사 피드에 사진을 올리면 인스타 글을 만들어 드릴게요."
                    } else {
                        "어느 출사로 글을 만들까요? 베스트 포토 순서로 사진을 고르고 캡션·태그를 채워 둘게요."
                    };
                    (r.into(), items)
                }
                Intent::Help => (HELP_REPLY.into(), Vec::new()),
            };
            tracing::info!("[HAPPY_CHAT] intent={} by={} items={}", intent.key(), user.id, items.len());
            Ok(json_response(200, &json!({ "intent": intent.key(), "reply": reply_text, "plan": plan, "items": items })))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_intents() {
        assert_eq!(classify("다음 주 토요일 성수동 출사 6명 모아줘"), Intent::Open);
        assert_eq!(classify("내일 오후 3시 서울숲 인물 스냅 4명"), Intent::Open);
        assert_eq!(classify("모임 열기"), Intent::OpenAsk);
        assert_eq!(classify("출사 만들어줘"), Intent::OpenAsk);
        assert_eq!(classify("할 일 확인"), Intent::Status);
        assert_eq!(classify("내 모임 어때?"), Intent::Status);
        assert_eq!(classify("다음 날짜 묻기"), Intent::DatePoll);
        assert_eq!(classify("다음 출사 언제 할지 물어봐줘"), Intent::DatePoll);
        assert_eq!(classify("인스타 글 써줘"), Intent::Insta);
        assert_eq!(classify("캡션 만들어줘"), Intent::Insta);
        assert_eq!(classify("안녕"), Intent::Help);
    }

    #[test]
    fn date_words_with_a_day_open_a_gathering() {
        // 날짜를 직접 말하면 묻지 않고 바로 연다
        assert_eq!(classify("다음 모임 날짜 토요일로 잡아줘 한강"), Intent::Open);
        // 숫자·인원이 있으면 확인보다 열기
        assert_eq!(classify("확인하고 6명 모아줘 한강 야경"), Intent::Open);
    }
}
