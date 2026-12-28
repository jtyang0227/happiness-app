//! 핀 AI 비서 — 대화로 맡기기(2026-12-23 사용자 "A 먼저, 이어서 C", DESIGN_PROMPT_happy-chat.md).
//! 한 마디를 규칙으로 읽어 다섯 갈래로 나눈다: 모임 열기(맡기기 계획) · 할 일 확인(내가 연 모임) · 다음 날짜 묻기(끝난 모임) ·
//! 인스타 글(참여한 출사) · 도움말. 대화는 저장하지 않는다(브라우저만).
//! 실제 일(모임 열기·확인·보내기)은 기존 경로가 하고, 여기는 "무엇을 할지"와 갈 곳(href)만 돌려준다.
//!
//! 2026-12-24 Agentic 단계(사용자 "구현해서 운영에 배포"): 말 이해와 계획만 AI(Gemini)에 맡긴다. AI는 한 마디에서 할 일 목록(최대 3개)과
//! 모임 칸(날짜·시각·장소·테마·인원)·장소 후보만 JSON으로 읽고, 그 뒤 계획·실행은 지금 규칙이 그대로 한다(`normalize_understood`로 검사).
//! 보내는 것은 연락처를 가린 회원 말과 오늘 날짜뿐(이름·지난 모임·기억은 안 보냄), 키 없음·`AI_DISABLED`·실패·회원당 10분 15번 초과면 규칙만.
//! 짧은 명령(12자 이하)에서 규칙이 뜻을 읽었으면 AI를 부르지 않는다. 같은 말·같은 날은 1시간 캐시(횟수 안 셈).

use axum::Router;
use axum::extract::{Request, State};
use axum::response::Response;
use axum::routing::post;
use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime};
use serde_json::{Value, json};

use super::gathering_agent::{Slots, board_of, clean, has_count, plan_value_with, theme_of};
use super::gathering_helper::{self as helper, kst_label, slice};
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

    fn parse(s: &str) -> Option<Intent> {
        match s {
            "OPEN" => Some(Intent::Open),
            "STATUS" => Some(Intent::Status),
            "DATE_POLL" => Some(Intent::DatePoll),
            "INSTA" => Some(Intent::Insta),
            "HELP" => Some(Intent::Help),
            _ => None,
        }
    }
}

fn has(text: &str, words: &[&str]) -> bool {
    words.iter().any(|w| text.contains(w))
}

const INSTA_WORDS: [&str; 8] = ["후기 글", "후기글", "인스타", "캡션", "해시태그", "게시물", "피드에", "instagram"];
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
    let count = has_count(&text);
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

pub(super) fn has_when(text: &str) -> bool {
    has(text, &WHEN_WORDS[..13])
}

/// AI 없이 읽을 때의 할 일 목록 — 날짜와 인원이 있는 모임 말에 인스타 글 부탁이 붙으면 두 가지로 읽는다
fn rule_tasks(raw: &str, rule: Intent) -> Vec<Intent> {
    let text = raw.to_lowercase();
    let opens = has(&text, &["열고", "열어", "모아", "모집", "만들고"]);
    if rule == Intent::Insta && opens && has_when(&text) && has_count(&text) {
        return vec![Intent::Open, Intent::Insta];
    }
    vec![rule]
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
            if b["status"] == "PAUSED" { "핀이 멈춰 있어요".into() } else { "핀이 챙기는 중".into() }
        } else {
            "핀에게 맡기지 않았어요".into()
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

/// AI가 읽은 한 마디(검사한 값)
#[derive(Clone, Debug, PartialEq)]
pub(super) struct Understood {
    pub tasks: Vec<Intent>,
    pub slots: Slots,
    pub place_ideas: Vec<String>,
    pub question: String,
    pub reply: String,
}

/// AI가 쓴 글 — 태그·링크·구분자를 지우고 한 줄로, n자(UTF-16)까지
fn tidy(v: Option<&Value>, n: usize) -> String {
    let raw = v.and_then(Value::as_str).unwrap_or("");
    let t = ai::collapse_spaces(&ai::remove_urls(&ai::remove_tags(raw)));
    let t: String = t.chars().filter(|c| !matches!(c, '<' | '>' | '{' | '}')).collect();
    slice(crate::js::trim(&t), n)
}

fn int(v: Option<&Value>) -> Option<i64> {
    let n = v.and_then(|x| x.as_i64().or_else(|| x.as_f64().map(|f| f as i64)).or_else(|| x.as_str().and_then(|s| s.trim().parse().ok())))?;
    (n > 0).then_some(n)
}

/// AI JSON → 검사한 값. 쓸 수 없으면 None(규칙으로 돌아간다). `now`는 벽시계(한국 시간)
pub(super) fn normalize_understood(v: &Value, now: NaiveDateTime) -> Option<Understood> {
    let mut tasks: Vec<Intent> = Vec::new();
    for t in v.get("tasks").and_then(Value::as_array).into_iter().flatten() {
        let key = t.as_str().or_else(|| t.get("intent").and_then(Value::as_str)).unwrap_or("");
        if let Some(i) = Intent::parse(key.trim().to_uppercase().as_str())
            && !tasks.contains(&i)
        {
            tasks.push(i);
        }
    }
    if tasks.len() > 1 {
        tasks.retain(|t| *t != Intent::Help);
    }
    tasks.truncate(3);
    let question = tidy(v.get("question"), 100);
    let reply = tidy(v.get("reply"), 120);
    if tasks.is_empty() {
        if question.is_empty() {
            return None;
        }
        tasks.push(Intent::Help);
    }
    let mut slots = Slots::default();
    let mut place_ideas = Vec::new();
    if tasks.contains(&Intent::Open)
        && let Some(o) = v.get("open").filter(|o| o.is_object())
    {
        let today = now.date();
        if let Some(d) = o.get("date").and_then(Value::as_str).and_then(|s| NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").ok())
            && d >= today
            && d <= today + Duration::days(366)
        {
            slots.date = Some(d.and_hms_opt(0, 0, 0).map_or(0, |x| x.and_utc().timestamp_millis()));
            slots.date_sure = o.get("dateSure").and_then(Value::as_bool).unwrap_or(false);
        }
        if let Some((h, m)) = o.get("time").and_then(Value::as_str).and_then(|s| s.trim().split_once(':'))
            && let (Ok(h), Ok(m)) = (h.parse::<i64>(), m.parse::<i64>())
            && (0..24).contains(&h)
            && (0..60).contains(&m)
        {
            slots.time = Some((h, m));
        }
        let loc = tidy(o.get("location"), 40);
        // 연락처·주소 번지처럼 숫자가 많은 값은 장소로 쓰지 않는다
        if loc.chars().filter(|c| c.is_ascii_digit()).count() < 3 {
            slots.location = loc;
        }
        slots.theme = theme_of(&tidy(o.get("theme"), 20));
        slots.max = int(o.get("maxParticipants")).filter(|n| (2..=100).contains(n));
        slots.min = int(o.get("minParticipants")).filter(|n| *n <= slots.max.unwrap_or(100));
        if slots.location.is_empty() {
            for p in o.get("placeIdeas").and_then(Value::as_array).into_iter().flatten() {
                let idea = tidy(Some(p), 20);
                if !idea.is_empty() && !idea.chars().any(|c| c.is_ascii_digit()) && !place_ideas.contains(&idea) {
                    place_ideas.push(idea);
                }
                if place_ideas.len() == 3 {
                    break;
                }
            }
        }
    }
    Some(Understood { tasks, slots, place_ideas, question, reply })
}

const WEEKDAYS: [&str; 7] = ["월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"];

/// 같은 말·같은 날이면 1시간 동안 다시 부르지 않는다(횟수도 안 셈) — 회원과 무관한 값만 담는다
static UNDERSTAND_CACHE: ai::OrderedCache<Value> = ai::OrderedCache::new(300, 3_600_000);

/// AI에게 한 마디를 읽힌다. 못 쓰면 None
async fn understand(st: &AppState, me: i64, text: &str) -> Option<Understood> {
    let key = ai::key()?;
    let now = wall_clock_now();
    let cache_key = format!("{}|{text}", now.date());
    let raw = match UNDERSTAND_CACHE.get(&cache_key) {
        Some(v) => v,
        None => {
            if !st.limits.allow(&format!("agent-chat-ai:{me}"), 15, 600).await {
                return None;
            }
            let today = format!("{} {} {}", now.format("%Y-%m-%d"), WEEKDAYS[now.weekday().num_days_from_monday() as usize], now.format("%H:%M"));
            let user_text = format!("{}\n{}", ai::untrusted("오늘", &today), ai::untrusted("회원 말", &ai::redact_pii(text)));
            let v = helper::gemini_chat(st, &key, ai::HAPPY_SYSTEM, &user_text, "핀 대화 이해").await?;
            UNDERSTAND_CACHE.set(cache_key, v.clone());
            v
        }
    };
    normalize_understood(&raw, now)
}

/// 할 일 하나를 지금 규칙대로 한다 → (답, 항목, 계획)
async fn run(db: &sqlx::PgPool, me: i64, intent: Intent, text: &str, slots: Option<&Slots>, ideas: &[String]) -> AppResult<(String, Vec<Value>, Value)> {
    Ok(match intent {
        Intent::Open => {
            let plan = plan_value_with(db, me, text, slots, ideas).await?;
            let missing = plan["questions"].as_array().is_some_and(|q| !q.is_empty());
            let has_ideas = plan["placeIdeas"].as_array().is_some_and(|q| !q.is_empty());
            let r = if missing && has_ideas {
                "계획을 세워 봤어요. 장소만 정하면 바로 열 수 있어요. 아래 후보에서 골라도 돼요."
            } else if missing {
                "계획을 세워 봤어요. 장소만 정하면 바로 열 수 있어요."
            } else {
                "계획을 세워 봤어요. 짐작한 칸만 확인하고 열어 주세요."
            };
            (r.into(), Vec::new(), plan)
        }
        Intent::OpenAsk => (OPEN_ASK_REPLY.into(), Vec::new(), Value::Null),
        Intent::Status => {
            let (items, pending) = status_items(db, me).await?;
            let r = if items.is_empty() {
                "지금 진행 중인 내 모임이 없어요. 한 줄로 모임을 열어 볼까요?".to_string()
            } else if pending > 0 {
                format!("확인할 일이 {pending}개 있어요. 눌러서 바로 처리해 주세요.")
            } else {
                "지금 확인할 일은 없어요. 나머지는 핀이 챙기고 있어요.".to_string()
            };
            (r, items, Value::Null)
        }
        Intent::DatePoll => {
            let items = date_poll_items(db, me).await?;
            let r = if items.is_empty() {
                "최근 30일 안에 끝난 내 모임이 없어요. 날짜 묻기는 모임이 끝난 뒤에 할 수 있어요."
            } else {
                "어느 모임의 다음 날짜를 물어볼까요? 지난번과 같은 요일·시각으로 후보를 골라 둘게요."
            };
            (r.into(), items, Value::Null)
        }
        Intent::Insta => {
            let items = insta_items(db, me).await?;
            let r = if items.is_empty() {
                "사진이 올라온 최근 출사가 없어요. 출사 피드에 사진을 올리면 인스타 글을 만들어 드릴게요."
            } else {
                "어느 출사로 글을 만들까요? 베스트 포토 순서로 사진을 고르고 캡션·태그를 채워 둘게요."
            };
            (r.into(), items, Value::Null)
        }
        Intent::Help => (HELP_REPLY.into(), Vec::new(), Value::Null),
    })
}

/// POST /api/gatherings/agent/chat {text} → {intent, reply, plan?, items[], tasks[], source}
async fn chat(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let text = clean(java::json_string(p.body.get("text"))?);
            if !(1..=200).contains(&ai::len16(&text)) {
                return Err(AppError::status(400, "핀에게 할 말을 200자 안으로 적어 주세요."));
            }
            if !st.limits.allow(&format!("agent-chat:{}", user.id), 40, 600).await {
                return Err(AppError::status(429, "잠시 후 다시 말해 주세요."));
            }
            let out = answer(&st, user.id, &text).await?;
            Ok(json_response(200, &out))
        }
        .await,
    )
}

/// 한 마디 → 핀 답 JSON(검사·횟수 제한은 부르는 쪽이 한다). 핀 길잡이(`happy_guide`)도 모임 일은 여기로 넘긴다
pub(crate) async fn answer(st: &AppState, me: i64, text: &str) -> AppResult<Value> {
    let db = db(st)?;
    let rule = classify(text);
    // 짧은 명령을 규칙이 읽었으면 AI를 부르지 않는다(빠르고, 말이 밖으로 안 나간다)
    let quick = rule != Intent::Help && ai::len16(text) <= 12;
    let understood = if quick { None } else { understand(st, me, text).await };
    let source = if understood.is_some() { "AI" } else { "RULE" };
    let mut replies: Vec<String> = Vec::new();
    let mut items: Vec<Value> = Vec::new();
    let mut plan = Value::Null;
    let tasks: Vec<Intent> = match &understood {
        Some(u) => u.tasks.clone(),
        None => rule_tasks(text, rule),
    };
    for &t in &tasks {
        if t == Intent::Help
            && let Some(u) = &understood
        {
            // 모르는 말이면 AI가 되묻는 말, 인사·잡담이면 AI 답 + 할 수 있는 일
            replies.push(if !u.question.is_empty() {
                u.question.clone()
            } else if !u.reply.is_empty() {
                format!("{} {HELP_REPLY}", u.reply)
            } else {
                HELP_REPLY.into()
            });
            continue;
        }
        let (r, its, pl) = match &understood {
            Some(u) => run(db, me, t, text, Some(&u.slots), &u.place_ideas).await?,
            None => run(db, me, t, text, None, &[]).await?,
        };
        replies.push(r);
        items.extend(its);
        if !pl.is_null() {
            plan = pl;
        }
    }
    items.truncate(MAX_ITEMS as usize * 2);
    let keys: Vec<&str> = tasks.iter().map(|t| t.key()).collect();
    tracing::info!("[HAPPY_CHAT] intent={} source={source} by={} items={}", keys.join(","), me, items.len());
    Ok(json!({ "intent": keys[0], "reply": replies.join("\n"), "plan": plan, "items": items, "tasks": keys, "source": source }))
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

    fn now() -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 12, 24).unwrap().and_hms_opt(8, 0, 0).unwrap()
    }

    #[test]
    fn reads_ai_tasks_and_slots() {
        let v = json!({
            "tasks": ["OPEN", "INSTA", "OPEN", "HELP", "DELETE_ALL"],
            "open": { "date": "2027-01-02", "dateSure": false, "time": "15:00", "location": "", "theme": "바다 풍경",
                      "maxParticipants": 6, "minParticipants": 4, "placeIdeas": ["강릉 안목해변", "부산 다대포 <b>해변</b>", "주소 123-45", "강릉 안목해변"] },
            "question": "", "reply": "다음 달 바다 출사를 계획할게요. https://x.example"
        });
        let u = normalize_understood(&v, now()).unwrap();
        assert_eq!(u.tasks, vec![Intent::Open, Intent::Insta]);
        assert!(u.slots.date.is_some() && !u.slots.date_sure);
        assert_eq!(u.slots.time, Some((15, 0)));
        assert!(matches!(u.slots.theme, Some("바다") | Some("풍경")));
        assert_eq!((u.slots.max, u.slots.min), (Some(6), Some(4)));
        assert_eq!(u.place_ideas, vec!["강릉 안목해변".to_string(), "부산 다대포 해변".to_string()]);
        assert!(!u.reply.contains("http"));
    }

    #[test]
    fn drops_bad_ai_values() {
        // 지난 날짜·1년 넘는 날짜·이상한 시각·인원은 버린다
        for date in ["2026-12-01", "2028-03-01", "내일"] {
            let v = json!({ "tasks": ["OPEN"], "open": { "date": date, "time": "25:00", "maxParticipants": 500, "location": "010-1234-5678" } });
            let u = normalize_understood(&v, now()).unwrap();
            assert_eq!(u.slots.date, None);
            assert_eq!(u.slots.time, None);
            assert_eq!(u.slots.max, None);
            assert_eq!(u.slots.location, "");
        }
        // 할 일이 없고 되물을 말도 없으면 규칙으로
        assert_eq!(normalize_understood(&json!({ "tasks": [] }), now()), None);
        assert_eq!(normalize_understood(&json!("x"), now()), None);
        // 되물을 말만 있으면 도움말로 되묻는다
        let u = normalize_understood(&json!({ "tasks": [], "question": "어떤 모임을 열까요?" }), now()).unwrap();
        assert_eq!((u.tasks, u.question.as_str()), (vec![Intent::Help], "어떤 모임을 열까요?"));
        // 장소를 말했으면 후보를 받지 않는다
        let u = normalize_understood(&json!({ "tasks": ["OPEN"], "open": { "location": "성수동", "placeIdeas": ["강릉"] } }), now()).unwrap();
        assert!(u.place_ideas.is_empty());
    }
}
