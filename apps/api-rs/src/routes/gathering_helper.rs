//! 모임 속 도우미 "핀" — TS gathering-helper.controller.ts·service.ts·gathering-helper.ts 1:1. 모두 로그인 필요.
//! 판단(누구에게·언제·무슨 문구)은 규칙, AI(Gemini)는 묻기의 규칙 밖 질문과 공유 문구 다듬기에만(`crate::ai` 안전장치).
//! 신호·더 모으기는 모임 알림으로 남고 실시간 배지 신호(`events::emit`)가 나간다.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::routing::{get, post};
use chrono::{Datelike, NaiveDateTime, Timelike};
use serde_json::{Value, json};
use std::collections::HashSet;
use std::time::Duration;

use super::gathering::{notify_many_safe, notify_post_safe};
use super::{Path, db, reply, split};
use crate::AppState;
use crate::ai;
use crate::auth::{self, parse_id};
use crate::error::{AppError, AppResult};
use crate::java;
use crate::js;
use crate::response::json_response;
use crate::time::wall_clock_now;

pub(super) const RECRUIT_NUDGE: &str = "RECRUIT_NUDGE";
const MAX_RECIPIENTS: usize = 200;
/// 지난 모임 참여자는 최근 끝난 모임 20개까지만 본다
const PAST_GATHERINGS: i64 = 20;
const WEEKDAYS: [&str; 7] = ["일", "월", "화", "수", "목", "금", "토"];
const ASK_OWNER: &str = "모임장에게 물어봐 주세요.";
const NO_ANSWER: &str = "모임 정보에는 없어요. 모임장에게 물어봐 주세요.";
const HOUR_MS: i64 = 3_600_000;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/gatherings/{id}/helper/nudge", get(nudge_preview).post(nudge_send))
        .route("/api/gatherings/{id}/helper/signals", get(signals))
        .route("/api/gatherings/{id}/helper/signal", post(signal))
        .route("/api/gatherings/{id}/helper/ask", post(ask))
        .route("/api/gatherings/{id}/helper/share", post(share))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

// ── 규칙(DB 없이) ───────────────────────────────────────────

/// 핀이 답할 때 쓰는 모임 정보 — 참여자 이름·연락처는 넣지 않는다
#[derive(sqlx::FromRow, Clone)]
pub(super) struct G {
    pub(super) id: i64,
    pub(super) title: String,
    pub(super) category: Option<String>,
    pub(super) status: String,
    pub(super) location: String,
    pub(super) location_intro: Option<String>,
    pub(super) start_date_time: NaiveDateTime,
    pub(super) end_date_time: NaiveDateTime,
    pub(super) recruitment_end_date_time: NaiveDateTime,
    pub(super) fee: Option<String>,
    pub(super) shoot_theme: Option<String>,
    pub(super) preparation_note: Option<String>,
    pub(super) description: Option<String>,
    pub(super) detail_description: Option<String>,
    pub(super) max_participants: i32,
    pub(super) min_participants: Option<i32>,
    pub(super) created_by: i64,
}

pub(super) struct Facts {
    pub(super) g: G,
    pub(super) participants: i64,
    pub(super) waiting: i64,
}

fn ms(d: NaiveDateTime) -> i64 {
    d.and_utc().timestamp_millis()
}

/// 모임 시각은 한국 시간 벽시계로 저장된다 — 그대로 읽는다
pub(super) fn kst_time(d: NaiveDateTime) -> String {
    format!("{:02}:{:02}", d.hour(), d.minute())
}

pub(super) fn kst_label(d: NaiveDateTime) -> String {
    format!("{}월 {}일({}) {}", d.month(), d.day(), WEEKDAYS[d.weekday().num_days_from_sunday() as usize], kst_time(d))
}

/// "~이에요/~예요" — 받침이 있으면 이에요(숫자는 읽는 소리 기준)
fn iyeyo(word: &str) -> String {
    let w = js::trim(word);
    let batchim = match w.chars().last() {
        Some(c) if ('\u{ac00}'..='\u{d7a3}').contains(&c) => !(c as u32 - 0xac00).is_multiple_of(28),
        Some(c) if c.is_ascii_digit() => !"2459".contains(c),
        _ => true,
    };
    format!("{w}{}", if batchim { "이에요" } else { "예요" })
}

pub(super) fn noun(f: &Facts) -> &'static str {
    if f.g.category.as_deref() == Some("PERFORMANCE") { "모임" } else { "출사" }
}

pub(super) fn first_line(s: Option<&str>) -> String {
    s.unwrap_or("").split('\n').map(js::trim).find(|x| !x.is_empty()).unwrap_or("").to_string()
}

/// `s?.trim()`이 비어 있지 않으면 그 값
fn trimmed(s: &Option<String>) -> Option<&str> {
    s.as_deref().map(js::trim).filter(|x| !x.is_empty())
}

pub(super) fn slice(s: &str, n: usize) -> String {
    js::slice_utf16_stored(s, n)
}

/// 키워드 → 답. TS 정규식의 ` ?`(빈칸 하나 또는 없음)는 두 모양을 모두 적었다 — 묻기 전에 공백은 한 칸으로 모은다
const RULES: [(&str, &[&str]); 8] = [
    ("END", &["끝", "언제까지", "종료", "마치"]),
    ("RECRUIT", &["마감", "모집"]),
    ("PREP", &["준비물", "챙겨", "챙길", "가져가", "가져와", "들고", "준비"]),
    ("FEE", &["회비", "참가비", "비용", "얼마", "가격", "돈", "무료", "유료"]),
    ("COUNT", &["인원", "몇명", "몇 명", "정원", "자리", "대기", "사람"]),
    ("PLACE", &["장소", "어디", "위치", "모이", "집합", "만나", "주소", "가는길", "가는 길", "오시는"]),
    ("THEME", &["테마", "주제", "뭐찍", "뭐 찍", "무엇을찍", "무엇을 찍", "컨셉"]),
    ("TIME", &["몇시", "몇 시", "시간", "언제", "시작", "일시", "날짜", "며칠", "무슨요일", "무슨 요일"]),
];

fn rule_text(key: &str, f: &Facts) -> String {
    let g = &f.g;
    match key {
        "END" => format!("끝나는 시각은 {}.", iyeyo(&kst_label(g.end_date_time))),
        "RECRUIT" => {
            if g.status == "RECRUITING" {
                format!("모집 마감은 {}. 지금 {}/{}명이에요.", iyeyo(&kst_label(g.recruitment_end_date_time)), f.participants, g.max_participants)
            } else {
                format!("모집은 끝났어요. 참여 {}명으로 진행해요.", f.participants)
            }
        }
        "PREP" => match trimmed(&g.preparation_note) {
            Some(p) => format!("준비 안내: {p}"),
            None => format!("모임 정보에 준비물은 적혀 있지 않아요. {ASK_OWNER}"),
        },
        "FEE" => match trimmed(&g.fee) {
            Some(_) => format!("참가비는 {}.", iyeyo(g.fee.as_deref().unwrap_or(""))),
            None => format!("모임 정보에 참가비는 적혀 있지 않아요. {ASK_OWNER}"),
        },
        "COUNT" => {
            let mut parts = vec![format!("지금 참여 {}명, 정원 {}명이에요.", f.participants, g.max_participants)];
            if f.waiting > 0 {
                parts.push(format!("대기 {}명.", f.waiting));
            }
            if let Some(m) = g.min_participants.filter(|m| *m != 0) {
                parts.push(format!("최소 {m}명이 모이면 진행해요."));
            }
            parts.join(" ")
        }
        "PLACE" => {
            let intro = first_line(g.location_intro.as_deref());
            format!("장소는 {}.{}", iyeyo(&g.location), if intro.is_empty() { String::new() } else { format!(" {}", slice(&intro, 120)) })
        }
        "THEME" => match trimmed(&g.shoot_theme) {
            Some(_) => format!("테마는 {}.", iyeyo(g.shoot_theme.as_deref().unwrap_or(""))),
            None => format!("모임 정보에 테마는 적혀 있지 않아요. {ASK_OWNER}"),
        },
        _ => format!("{}에 시작해서 {}에 끝나요.", kst_label(g.start_date_time), kst_time(g.end_date_time)),
    }
}

/// 규칙으로 답할 수 있으면 답, 아니면 None(→ AI 또는 모름). 걸린 것 최대 2개를 위 순서대로(끝·마감이 걸리면 "시간" 답은 뺀다)
fn rule_answer(question: &str, f: &Facts) -> Option<String> {
    let q = ai::collapse_spaces(question);
    let mut hit: Vec<&str> = RULES.iter().filter(|(_, words)| words.iter().any(|w| q.contains(w))).map(|(k, _)| *k).collect();
    if hit.iter().any(|k| *k == "END" || *k == "RECRUIT") {
        hit.retain(|k| *k != "TIME");
    }
    if hit.is_empty() {
        return None;
    }
    Some(hit.iter().take(2).map(|k| rule_text(k, f)).collect::<Vec<_>>().join(" "))
}

/// AI에게 줄 자료 — 화면에 이미 공개된 모임 정보만
fn facts_text(f: &Facts) -> String {
    let g = &f.g;
    let opt = |label: &str, v: &Option<String>| v.as_deref().filter(|s| !s.is_empty()).map(|s| format!("{label}: {s}")).unwrap_or_default();
    let min = g.min_participants.filter(|m| *m != 0).map(|m| format!(" / 최소 {m}")).unwrap_or_default();
    let waiting = if f.waiting != 0 { format!(" / 대기 {}", f.waiting) } else { String::new() };
    let lines = [
        format!("제목: {}", g.title),
        format!("종류: {}", if g.category.as_deref() == Some("PERFORMANCE") { "공연·전시 함께 보기" } else { "사진 출사" }),
        format!("상태: {}", g.status),
        format!("시작: {}", kst_label(g.start_date_time)),
        format!("끝: {}", kst_label(g.end_date_time)),
        format!("모집 마감: {}", kst_label(g.recruitment_end_date_time)),
        format!("장소: {}", g.location),
        opt("장소 소개", &g.location_intro),
        format!("인원: 참여 {} / 정원 {}{min}{waiting}", f.participants, g.max_participants),
        opt("참가비", &g.fee),
        opt("테마", &g.shoot_theme),
        opt("준비 안내", &g.preparation_note),
        opt("소개", &g.description),
        opt("상세", &g.detail_description),
    ];
    slice(&lines.into_iter().filter(|l| !l.is_empty()).collect::<Vec<_>>().join("\n"), 4000)
}

/// 모델 출력 `{answer, found}` → 화면에 그대로 보여도 되는 글자만. 못 찾았거나 비면 None
fn normalize_answer(raw: &Value) -> Option<String> {
    if matches!(ai::prop(Some(raw), "found"), Some(Value::Bool(false))) {
        return None;
    }
    let Some(Value::String(a)) = ai::prop(Some(raw), "answer") else { return None };
    let text = slice(js::trim(&ai::collapse_spaces(&ai::remove_urls(&ai::remove_tags(a)))), 300);
    Some(text).filter(|t| !t.is_empty())
}

/// 더 모으기를 지금 보낼 수 없는 이유(보낼 수 있으면 None)
fn nudge_block_reason(f: &Facts) -> Option<&'static str> {
    if f.g.status != "RECRUITING" {
        return Some("모집 중인 모임만 더 모을 수 있어요.");
    }
    if f.participants >= i64::from(f.g.max_participants) {
        return Some("정원이 다 찼어요.");
    }
    None
}

/// 더 모으기 알림 문구 — 규칙으로만 만든다(AI 안 씀), 300자
pub(super) fn nudge_message(f: &Facts, creator_name: Option<&str>) -> String {
    let left = (i64::from(f.g.max_participants) - f.participants).max(0);
    let who = creator_name.map(js::trim).filter(|n| !n.is_empty()).map(|n| format!("{n}님의 ")).unwrap_or_default();
    slice(&format!("{who}'{}' {}에 자리가 {left}개 남았어요 · {} · {}", f.g.title, noun(f), kst_label(f.g.start_date_time), f.g.location), 300)
}

fn signal_type(kind: &str) -> &'static str {
    if kind == "LATE" { "HELPER_LATE" } else { "HELPER_NEXT" }
}

/// 지금 이 신호를 보낼 수 있는지 — 못 보내면 이유. now는 벽시계(한국 시간)
fn signal_block_reason(kind: &str, g: &G, now: NaiveDateTime) -> Option<&'static str> {
    if kind == "NEXT" {
        return if g.status == "ENDED" { None } else { Some("모임이 끝난 뒤에 보낼 수 있어요.") };
    }
    if g.status == "ENDED" || ms(now) >= ms(g.end_date_time) {
        return Some("이미 끝난 모임이에요.");
    }
    if ms(g.start_date_time) - ms(now) > 36 * HOUR_MS {
        return Some("모임 시작 하루쯤 전부터 보낼 수 있어요.");
    }
    None
}

/// 모임장이 받는 알림 문구(300자)
fn signal_message(kind: &str, g: &G, name: Option<&str>) -> String {
    let who = name.map(js::trim).filter(|n| !n.is_empty()).map(|n| format!("{n}님")).unwrap_or_else(|| "참여자 한 분".into());
    let text = if kind == "LATE" {
        format!("{who}이 조금 늦는대요 · '{}'", g.title)
    } else {
        format!("{who}이 다음 {}도 함께하고 싶대요 · '{}'", if g.category.as_deref() == Some("PERFORMANCE") { "모임" } else { "출사" }, g.title)
    };
    slice(&text, 300)
}

// ── 앱 밖으로 보낼 문구(카톡 단톡방·메일) — 판단·사실은 규칙, AI는 다듬기만 ──

fn share_label(kind: &str) -> &'static str {
    match kind {
        "RECRUIT" => "모집 공지",
        "INFO" => "일정 안내",
        "LIVE" => "진행 중",
        _ => "끝난 뒤",
    }
}

/// 지금 보낼 수 있는 문구 종류 — 앞의 것이 지금 가장 맞는 문구
fn share_kinds(g: &G, now: NaiveDateTime) -> Vec<&'static str> {
    match g.status.as_str() {
        "ENDED" => vec!["WRAP"],
        "ONGOING" => vec!["LIVE"],
        "RECRUITING" => {
            if ms(g.start_date_time) - ms(now) <= 36 * HOUR_MS { vec!["INFO", "RECRUIT"] } else { vec!["RECRUIT", "INFO"] }
        }
        _ => vec!["INFO"],
    }
}

/// 시작일이 오늘·내일이면 그렇게 부른다(벽시계 기준)
fn day_word(start: NaiveDateTime, now: NaiveDateTime) -> Option<&'static str> {
    match (start.date() - now.date()).num_days() {
        0 => Some("오늘"),
        1 => Some("내일"),
        _ => None,
    }
}

/// 규칙 문구(제목, 본문). 참여자 이름·연락처는 넣지 않는다. link는 모임 화면 주소
fn share_text(kind: &str, f: &Facts, link: &str, now: NaiveDateTime) -> (String, String) {
    let g = &f.g;
    let n = noun(f);
    let when = format!("{} – {}", kst_label(g.start_date_time), kst_time(g.end_date_time));
    let prep = first_line(g.preparation_note.as_deref());
    let mut lines: Vec<String> = Vec::new();
    let subject = match kind {
        "RECRUIT" => {
            let subject = format!("[{}] {n} 함께해요", g.title);
            let left = (i64::from(g.max_participants) - f.participants).max(0);
            lines.extend([
                subject.clone(),
                when,
                format!("장소: {}", g.location),
                format!("인원: {}/{}명{}", f.participants, g.max_participants, if left != 0 { format!(" · {left}자리 남았어요") } else { " · 정원 참(대기 가능)".into() }),
                format!("모집 마감: {}", kst_label(g.recruitment_end_date_time)),
            ]);
            if let Some(t) = trimmed(&g.shoot_theme) {
                lines.push(format!("테마: {t}"));
            }
            if let Some(fee) = trimmed(&g.fee) {
                lines.push(format!("참가비: {fee}"));
            }
            if !prep.is_empty() {
                lines.push(format!("준비물: {prep}"));
            }
            lines.push(format!("신청: {link}"));
            subject
        }
        "INFO" => {
            let subject = format!("[{}] {}{n} 안내", g.title, day_word(g.start_date_time, now).map(|d| format!("{d} ")).unwrap_or_default());
            let intro = first_line(g.location_intro.as_deref());
            lines.extend([
                subject.clone(),
                when,
                format!("장소: {}{}", g.location, if intro.is_empty() { String::new() } else { format!(" ({})", slice(&intro, 80)) }),
            ]);
            if !prep.is_empty() {
                lines.push(format!("준비물: {prep}"));
            }
            if let Some(fee) = trimmed(&g.fee) {
                lines.push(format!("참가비: {fee}"));
            }
            lines.extend([format!("참여 {}명", f.participants), "늦으면 앱에서 \"조금 늦어요\"를 눌러 주세요.".into(), format!("자세히: {link}")]);
            subject
        }
        "LIVE" => {
            let subject = format!("[{}] 지금 {n} 중", g.title);
            lines.extend([subject.clone(), format!("{}에 끝나요 · {}", kst_time(g.end_date_time), g.location), "찍은 사진은 모임 피드에 바로 올려 주세요.".into(), link.to_string()]);
            subject
        }
        _ => {
            let subject = format!("[{}] 함께해 주셔서 고마워요", g.title);
            lines.extend([subject.clone(), "사진은 모임 앨범에 모아 두었어요. 베스트 3장도 골라 주세요.".into(), format!("앨범: {link}/album")]);
            subject
        }
    };
    (slice(&subject, 120), slice(&lines.join("\n"), 800))
}

/// `[ \t]+` → 빈칸 하나
fn collapse_blanks(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev = false;
    for c in s.chars() {
        let blank = c == ' ' || c == '\t';
        if !(blank && prev) {
            out.push(if blank { ' ' } else { c });
        }
        prev = blank;
    }
    out
}

/// AI가 다듬은 문구 → 보낼 수 있는 글자만. 링크는 모델 것을 지우고 우리가 붙이며, 사실(must_keep)이 빠지면 None(→ 규칙 문구)
fn normalize_share_text(raw: &Value, must_keep: &[String], link: &str) -> Option<String> {
    let Some(Value::String(t)) = ai::prop(Some(raw), "text") else { return None };
    let joined = collapse_blanks(&ai::remove_urls(&ai::remove_tags(t))).split('\n').map(js::trim).filter(|l| !l.is_empty()).collect::<Vec<_>>().join("\n");
    let body = js::trim(&slice(&joined, 600)).to_string();
    if body.is_empty() || must_keep.iter().any(|k| !body.contains(k.as_str())) {
        return None;
    }
    Some(format!("{body}\n{link}"))
}

/// 다듬기에서 반드시 남아야 하는 사실
fn share_must_keep(kind: &str, g: &G) -> Vec<String> {
    match kind {
        "WRAP" => Vec::new(),
        "LIVE" => vec![kst_time(g.end_date_time)],
        _ => vec![kst_time(g.start_date_time)],
    }
}

// ── DB ───────────────────────────────────────────────────

macro_rules! g_cols {
    () => {
        "id, title, category, status, location, location_intro, start_date_time, end_date_time, recruitment_end_date_time, \
         fee, shoot_theme, preparation_note, description, detail_description, max_participants, min_participants, created_by"
    };
}

pub(super) async fn find(db: &sqlx::PgPool, id: i64) -> AppResult<Option<G>> {
    sqlx::query_as(concat!("SELECT ", g_cols!(), " FROM gatherings WHERE id = $1")).bind(id).fetch_optional(db).await.map_err(sql_err)
}

pub(super) async fn load(db: &sqlx::PgPool, id: i64) -> AppResult<G> {
    find(db, id).await?.ok_or_else(|| AppError::status(404, "모임을 찾을 수 없습니다."))
}

pub(super) async fn facts(db: &sqlx::PgPool, g: G) -> AppResult<Facts> {
    let counts: Vec<(String, i64)> = sqlx::query_as(
        "SELECT status, count(*) FROM gathering_participants WHERE gathering_id = $1 AND status IN ('PARTICIPATING', 'WAITING') GROUP BY status",
    )
    .bind(g.id)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let n = |s: &str| counts.iter().find(|c| c.0 == s).map_or(0, |c| c.1);
    Ok(Facts { participants: n("PARTICIPATING"), waiting: n("WAITING"), g })
}

/// 받는 사람: 모임장 팔로워 ∪ 모임장이 연 끝난 모임 참여자 − 이 모임에 응답한 사람 − 모임장 − 서로 차단. 최대 200명
pub(super) async fn recipients(db: &sqlx::PgPool, g: &G) -> AppResult<Vec<i64>> {
    let creator = g.created_by;
    let followers: Vec<i64> = sqlx::query_scalar("SELECT follower_id FROM follows WHERE following_id = $1 ORDER BY created_at DESC")
        .bind(creator)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let past: Vec<i64> = sqlx::query_scalar("SELECT id FROM gatherings WHERE created_by = $1 AND status = 'ENDED' AND id <> $2 ORDER BY start_date_time DESC LIMIT $3")
        .bind(creator)
        .bind(g.id)
        .bind(PAST_GATHERINGS)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let answered: Vec<i64> = sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = $1")
        .bind(g.id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let blocks: Vec<(i64, i64)> = sqlx::query_as("SELECT blocker_id, blocked_id FROM member_blocks WHERE blocker_id = $1 OR blocked_id = $1")
        .bind(creator)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let past_members: Vec<i64> = if past.is_empty() {
        Vec::new()
    } else {
        sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = ANY($1) AND status = 'PARTICIPATING' ORDER BY joined_at DESC")
            .bind(&past)
            .fetch_all(db)
            .await
            .map_err(sql_err)?
    };
    let mut skip: HashSet<i64> = answered.into_iter().collect();
    skip.insert(creator);
    for (blocker, blocked) in blocks {
        skip.insert(if blocker == creator { blocked } else { blocker });
    }
    let mut out: Vec<i64> = Vec::new();
    for m in followers.into_iter().chain(past_members) {
        if skip.contains(&m) || out.contains(&m) {
            continue;
        }
        out.push(m);
        if out.len() >= MAX_RECIPIENTS {
            break;
        }
    }
    Ok(out)
}

async fn own(db: &sqlx::PgPool, id: i64, member_id: i64) -> AppResult<G> {
    let g = load(db, id).await?;
    if g.created_by != member_id {
        return Err(AppError::status(403, "모임을 만든 사람만 더 모을 수 있어요."));
    }
    Ok(g)
}

pub(super) async fn sent_count(db: &sqlx::PgPool, gid: i64) -> AppResult<i64> {
    sqlx::query_scalar("SELECT count(*) FROM gathering_notifications WHERE gathering_id = $1 AND type = $2")
        .bind(gid)
        .bind(RECRUIT_NUDGE)
        .fetch_one(db)
        .await
        .map_err(sql_err)
}

pub(super) async fn member_name(db: &sqlx::PgPool, id: i64) -> AppResult<Option<String>> {
    sqlx::query_scalar("SELECT name FROM members WHERE id = $1").bind(id).fetch_optional(db).await.map_err(sql_err)
}

/// 참여자 → 모임장 신호. 따로 표를 두지 않고 모임장에게 간 알림을 기록으로 쓴다
/// (gathering_id = 모임, member_id = 모임장, related_post_id = 보낸 회원). 늦어요는 지금 참여 중인 사람만 센다
async fn read_signals(db: &sqlx::PgPool, g: &G, member_id: i64) -> AppResult<Value> {
    let rows: Vec<(String, i64)> = sqlx::query_as(
        "SELECT type, related_post_id FROM gathering_notifications \
         WHERE gathering_id = $1 AND member_id = $2 AND type IN ('HELPER_LATE', 'HELPER_NEXT') AND related_post_id IS NOT NULL ORDER BY created_at ASC",
    )
    .bind(g.id)
    .bind(g.created_by)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let ids = |t: &str| {
        let mut v: Vec<i64> = Vec::new();
        for (_, m) in rows.iter().filter(|r| r.0 == t) {
            if !v.contains(m) {
                v.push(*m);
            }
        }
        v
    };
    let participating: HashSet<i64> = sqlx::query_scalar::<_, i64>("SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING'")
        .bind(g.id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?
        .into_iter()
        .collect();
    let late: Vec<i64> = ids("HELPER_LATE").into_iter().filter(|m| participating.contains(m)).collect();
    let next = ids("HELPER_NEXT");
    let is_creator = g.created_by == member_id;
    let mut names: Vec<(i64, String)> = Vec::new();
    if is_creator && (!late.is_empty() || !next.is_empty()) {
        let all: Vec<i64> = late.iter().chain(next.iter()).copied().collect();
        names = sqlx::query_as("SELECT id, name FROM members WHERE id = ANY($1)").bind(&all).fetch_all(db).await.map_err(sql_err)?;
    }
    let named = |list: &[i64]| -> Vec<String> {
        if !is_creator {
            return Vec::new();
        }
        list.iter().filter_map(|m| names.iter().find(|n| n.0 == *m).map(|n| n.1.clone())).filter(|n| !n.is_empty()).collect()
    };
    Ok(json!({
        "lateCount": late.len(), "nextCount": next.len(), "lateNames": named(&late), "nextNames": named(&next),
        "myLate": late.contains(&member_id), "myNext": next.contains(&member_id),
    }))
}

pub(super) fn frontend_base(st: &AppState) -> String {
    let base = std::env::var("FRONTEND_URL").ok().filter(|v| !v.is_empty());
    let base = base.unwrap_or_else(|| if st.cfg.production { "https://happiness.io.kr".into() } else { "http://localhost:3000".into() });
    base.trim_end_matches('/').to_string()
}

/// Gemini JSON 한 번(모델 2개까지). 실패하면 None — 호출한 쪽이 규칙 결과로 돌아간다
pub(super) async fn gemini(st: &AppState, key: &str, system: &str, user_text: &str, temperature: f64, what: &str) -> Option<Value> {
    gemini_within(st, key, system, user_text, temperature, what, &ai::models_with_fallback(), Duration::from_secs(15)).await
}

/// 대화창에서 기다리는 핀 — 한 번에 7초까지만 기다리고 한 번 더 묻는다. 15초를 한 번 기다리던 때보다 늦지 않고, 가끔 늦는 답을 살린다
pub(super) async fn gemini_chat(st: &AppState, key: &str, system: &str, user_text: &str, what: &str) -> Option<Value> {
    let mut models = ai::models_with_fallback();
    if models.len() == 1 {
        models.push(models[0].clone());
    }
    gemini_within(st, key, system, user_text, 0.2, what, &models, Duration::from_secs(7)).await
}

#[allow(clippy::too_many_arguments)]
async fn gemini_within(
    st: &AppState,
    key: &str,
    system: &str,
    user_text: &str,
    temperature: f64,
    what: &str,
    models: &[String],
    timeout: Duration,
) -> Option<Value> {
    // Gemini 3은 생각 토큰도 출력 상한에 들어간다 — 512면 JSON이 중간에 잘렸다
    let body = ai::request_body(system, user_text, temperature, Some(2048));
    let got = async {
        let data = ai::generate(st, key, models, &body, timeout).await?;
        let text = ai::joined_text(&data)?;
        ai::parse_json(ai::strip_fence(&text)).ok_or_else(|| "JSON이 아님".to_string())
    }
    .await;
    match got {
        Ok(Value::Null) => None,
        Ok(v) => Some(v),
        Err(e) => {
            tracing::warn!("[AI] {what} 실패 → 규칙: {e}");
            None
        }
    }
}

/// 다듬은 문구 캐시 — 같은 모임·종류·초안이면 1시간 동안 다시 부르지 않는다(횟수도 안 셈). 서버마다 따로(TS도 프로세스 메모리)
static POLISH_CACHE: ai::OrderedCache<String> = ai::OrderedCache::new(200, 3_600_000);

// ── 경로 ─────────────────────────────────────────────────

/// GET …/helper/nudge — 모임장만. 보내기 전에 받는 사람 수와 문구를 그대로 보여 준다
async fn nudge_preview(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = own(db, id, user.id).await?;
            let sent = sent_count(db, g.id).await?;
            let list = recipients(db, &g).await?;
            let creator = member_name(db, g.created_by).await?;
            let f = facts(db, g).await?;
            let already = sent > 0;
            let reason = nudge_block_reason(&f).or(if already {
                Some("이미 한 번 알렸어요.")
            } else if list.is_empty() {
                Some("아직 알릴 사람이 없어요. 팔로워나 지난 모임 참여자가 생기면 보낼 수 있어요.")
            } else {
                None
            });
            Ok(json_response(
                200,
                &json!({
                    "canSend": reason.is_none(), "alreadySent": already, "sentCount": sent, "recipientCount": list.len(),
                    "message": nudge_message(&f, creator.as_deref()), "reason": reason,
                }),
            ))
        }
        .await,
    )
}

/// POST …/helper/nudge — 모임장이 확인을 누른 뒤에만. 모임당 한 번(409)
async fn nudge_send(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = own(db, id, user.id).await?;
            let f = facts(db, g).await?;
            if let Some(b) = nudge_block_reason(&f) {
                return Err(AppError::status(400, b));
            }
            if sent_count(db, f.g.id).await? > 0 {
                return Err(AppError::status(409, "이 모임은 이미 한 번 알렸어요."));
            }
            let list = recipients(db, &f.g).await?;
            if list.is_empty() {
                return Ok(json_response(200, &json!({ "sent": 0 })));
            }
            // 두 번 눌러도 한 번만 — 알림 행이 쓰이기 전 짧은 틈을 잠근다
            if !st.limits.allow(&format!("recruit-nudge:{}", f.g.id), 1, 3600).await {
                return Err(AppError::status(409, "이 모임은 이미 한 번 알렸어요."));
            }
            let creator = member_name(db, f.g.created_by).await?;
            let message = nudge_message(&f, creator.as_deref());
            notify_many_safe(&st, db, &list, f.g.id, RECRUIT_NUDGE, &message, None).await;
            tracing::info!("[HELPER] 더 모으기 gathering={} by={} {}명", f.g.id, user.id, list.len());
            Ok(json_response(200, &json!({ "sent": list.len() })))
        }
        .await,
    )
}

async fn signals(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = load(db, id).await?;
            Ok(json_response(200, &read_signals(db, &g, user.id).await?))
        }
        .await,
    )
}

/// POST …/helper/signal — 이 모임 참여자만(모임장 제외), 종류마다 한 번
async fn signal(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let kind = java::json_string(p.body.get("kind"))?;
            let kind = match kind.as_deref() {
                Some(k @ ("LATE" | "NEXT")) => k.to_string(),
                _ => return Err(AppError::status(400, "kind는 LATE 또는 NEXT예요.")),
            };
            let db = db(&st)?;
            let g = load(db, id).await?;
            if g.created_by == user.id {
                return Err(AppError::status(400, "모임장은 보낼 수 없어요."));
            }
            let joined: Option<i64> = sqlx::query_scalar("SELECT id FROM gathering_participants WHERE gathering_id = $1 AND member_id = $2 AND status = 'PARTICIPATING' LIMIT 1")
                .bind(g.id)
                .bind(user.id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
            if joined.is_none() {
                return Err(AppError::status(403, "이 모임 참여자만 보낼 수 있어요."));
            }
            if let Some(b) = signal_block_reason(&kind, &g, wall_clock_now()) {
                return Err(AppError::status(400, b));
            }
            let t = signal_type(&kind);
            let sent: i64 = sqlx::query_scalar("SELECT count(*) FROM gathering_notifications WHERE gathering_id = $1 AND member_id = $2 AND type = $3 AND related_post_id = $4")
                .bind(g.id)
                .bind(g.created_by)
                .bind(t)
                .bind(user.id)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
            // 두 번 눌러도 한 번만 — 알림 행이 쓰이기 전 짧은 틈을 잠근다
            if sent == 0 && st.limits.allow(&format!("helper-signal:{}:{}:{kind}", g.id, user.id), 1, 60).await {
                let who = member_name(db, user.id).await?;
                notify_post_safe(&st, db, g.created_by, g.id, t, &signal_message(&kind, &g, who.as_deref()), Some(user.id)).await;
                tracing::info!("[HELPER] 신호 {kind} gathering={} by={}", g.id, user.id);
            }
            Ok(json_response(200, &read_signals(db, &g, user.id).await?))
        }
        .await,
    )
}

fn ask_reply(g: &G, member_id: i64, answer: &str, source: &str) -> Response {
    tracing::info!("[HELPER] 묻기 gathering={} by={member_id} source={source}", g.id);
    json_response(200, &json!({ "answer": answer, "source": source }))
}

/// POST …/helper/ask — 규칙 먼저, 아니면 AI(모임 정보만 자료), 둘 다 아니면 모른다고. 저장하지 않는다
async fn ask(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let q = java::json_string(p.body.get("question"))?.unwrap_or_default();
            let question = js::trim(&ai::remove_tags(&q)).to_string();
            let len = ai::len16(&question);
            if !(2..=200).contains(&len) {
                return Err(AppError::status(400, "질문은 2~200자로 적어 주세요."));
            }
            if !st.limits.allow(&format!("gathering-helper-ask:{}", user.id), 10, 600).await {
                return Err(AppError::status(429, "핀에게는 10분에 10번까지 물어볼 수 있어요. 잠시 후 다시 물어봐 주세요."));
            }
            let db = db(&st)?;
            let f = facts(db, load(db, id).await?).await?;
            if let Some(rule) = rule_answer(&question, &f) {
                return Ok(ask_reply(&f.g, user.id, &rule, "RULE"));
            }
            let answer = match ai::key() {
                None => None,
                Some(key) => {
                    let text = format!(
                        "{}\n{}",
                        ai::untrusted("모임 정보", &ai::redact_pii(&facts_text(&f))),
                        ai::untrusted("참여자 질문", &ai::redact_pii(&question))
                    );
                    gemini(&st, &key, ai::HELPER_SYSTEM, &text, 0.2, "핀 묻기").await.and_then(|raw| normalize_answer(&raw))
                }
            };
            if let Some(a) = answer {
                return Ok(ask_reply(&f.g, user.id, &a, "AI"));
            }
            let none = ask_reply(&f.g, user.id, NO_ANSWER, "NONE");
            // 핀이 몰랐고 핀에게 맡긴 모임이면 모임장에게 넘긴다(묻는 사람 이름은 남기지 않음)
            if super::gathering_agent::forward_question(&st, db, id, user.id, &question).await {
                return Ok(json_response(
                    200,
                    &json!({ "answer": "핀이 아직 몰라서 모임장에게 질문을 넘겼어요. 답이 정해지면 모임 정보에 적혀요.", "source": "NONE", "forwarded": true }),
                ));
            }
            Ok(none)
        }
        .await,
    )
}

/// POST …/helper/share — 카톡·메일에 붙일 문구. 어떤 문구가 맞는지·사실은 규칙,
/// polish=true면 AI가 같은 사실로 문장만 다듬는다(사실이 빠지면 규칙 문구). 화면에 이미 공개된 모임 정보만 쓴다
async fn share(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let wanted = java::json_string(p.body.get("kind"))?;
            if wanted.as_deref().is_some_and(|k| !["RECRUIT", "INFO", "LIVE", "WRAP"].contains(&k)) {
                return Err(AppError::status(400, "kind는 RECRUIT·INFO·LIVE·WRAP 중 하나예요."));
            }
            let polish = match p.body.get("polish") {
                None | Some(Value::Null) => false,
                Some(Value::Bool(b)) => *b,
                Some(_) => return Err(AppError::status(400, "polish는 true 또는 false예요.")),
            };
            let db = db(&st)?;
            let f = facts(db, load(db, id).await?).await?;
            let kinds = share_kinds(&f.g, wall_clock_now());
            let kind = wanted.as_deref().and_then(|w| kinds.iter().copied().find(|k| *k == w)).unwrap_or(kinds[0]);
            let link = format!("{}/gatherings/{}", frontend_base(&st), f.g.id);
            let (subject, draft) = share_text(kind, &f, &link, wall_clock_now());
            let out = |text: &str, source: &str| {
                json_response(
                    200,
                    &json!({
                        "kind": kind, "kinds": kinds.iter().map(|k| json!({ "kind": k, "label": share_label(k) })).collect::<Vec<_>>(),
                        "subject": subject, "text": text, "link": link, "source": source,
                    }),
                )
            };
            if !polish {
                return Ok(out(&draft, "RULE"));
            }
            let Some(key) = ai::key() else { return Ok(out(&draft, "RULE")) };
            let ck = format!("{}:{kind}:{draft}", f.g.id);
            if let Some(hit) = POLISH_CACHE.get(&ck) {
                return Ok(out(&hit, "AI"));
            }
            if !st.limits.allow(&format!("gathering-helper-share:{}", user.id), 10, 600).await {
                return Err(AppError::status(429, "문구 다듬기는 10분에 10번까지예요. 잠시 후 다시 눌러 주세요."));
            }
            let keep_link = if kind == "WRAP" { format!("{link}/album") } else { link.clone() };
            let facts_only = js::trim(&ai::remove_urls(&draft)).to_string();
            let raw = gemini(&st, &key, ai::SHARE_SYSTEM, &ai::untrusted("초안", &ai::redact_pii(&facts_only)), 0.5, "핀 문구").await;
            let text = raw.and_then(|r| normalize_share_text(&r, &share_must_keep(kind, &f.g), &keep_link));
            tracing::info!("[HELPER] 문구 gathering={} by={} kind={kind} source={}", f.g.id, user.id, if text.is_some() { "AI" } else { "RULE" });
            let Some(text) = text else { return Ok(out(&draft, "RULE")) };
            POLISH_CACHE.set(ck, text.clone());
            Ok(out(&text, "AI"))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    fn at(y: i32, mo: u32, d: u32, h: u32, mi: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(y, mo, d).unwrap().and_hms_opt(h, mi, 0).unwrap()
    }

    fn sample() -> Facts {
        Facts {
            g: G {
                id: 7, title: "한강 야경".into(), category: None, status: "RECRUITING".into(), location: "여의도 한강공원".into(),
                location_intro: Some("\n  마포대교 아래 \n둘째 줄".into()), start_date_time: at(2026, 12, 13, 18, 0), end_date_time: at(2026, 12, 13, 21, 30),
                recruitment_end_date_time: at(2026, 12, 12, 23, 0), fee: Some(" 1만원 ".into()), shoot_theme: None, preparation_note: Some("삼각대".into()),
                description: Some(String::new()), detail_description: None, max_participants: 6, min_participants: Some(0), created_by: 1,
            },
            participants: 2,
            waiting: 1,
        }
    }

    #[test]
    fn josa_follows_last_sound() {
        assert_eq!(iyeyo("12월 13일(일) 18:00"), "12월 13일(일) 18:00이에요");
        assert_eq!(iyeyo("1만원 "), "1만원이에요");
        assert_eq!(iyeyo("야경"), "야경이에요");
        assert_eq!(iyeyo("카페"), "카페예요");
        assert_eq!(iyeyo("오후 2"), "오후 2예요");
        assert_eq!(iyeyo(""), "이에요");
    }

    #[test]
    fn rules_answer_like_ts() {
        let f = sample();
        assert_eq!(rule_answer("몇  명 모여요?", &f).unwrap(), "지금 참여 2명, 정원 6명이에요. 대기 1명.");
        assert_eq!(rule_answer("언제 끝나요", &f).unwrap(), "끝나는 시각은 12월 13일(일) 21:30이에요.");
        assert_eq!(rule_answer("어디서 모이나요? 회비는?", &f).unwrap(), "참가비는 1만원이에요. 장소는 여의도 한강공원이에요. 마포대교 아래");
        assert_eq!(rule_answer("시작 시간", &f).unwrap(), "12월 13일(일) 18:00에 시작해서 21:30에 끝나요.");
        assert!(rule_answer("날씨 어때요", &f).is_none());
    }

    #[test]
    fn facts_and_messages() {
        let f = sample();
        let t = facts_text(&f);
        assert!(t.contains("인원: 참여 2 / 정원 6 / 대기 1") && !t.contains("\n소개: ") && t.contains("장소 소개: \n  마포대교"));
        assert_eq!(nudge_message(&f, Some("  ")), "'한강 야경' 출사에 자리가 4개 남았어요 · 12월 13일(일) 18:00 · 여의도 한강공원");
        assert_eq!(signal_message("NEXT", &f.g, None), "참여자 한 분이 다음 출사도 함께하고 싶대요 · '한강 야경'");
        assert_eq!(signal_block_reason("LATE", &f.g, at(2026, 12, 11, 12, 0)), Some("모임 시작 하루쯤 전부터 보낼 수 있어요."));
        assert_eq!(signal_block_reason("LATE", &f.g, at(2026, 12, 12, 6, 0)), None);
        assert_eq!(share_kinds(&f.g, at(2026, 12, 12, 6, 0)), vec!["INFO", "RECRUIT"]);
        let (subject, text) = share_text("INFO", &f, "https://x/gatherings/7", at(2026, 12, 12, 6, 0));
        assert_eq!(subject, "[한강 야경] 내일 출사 안내");
        assert!(text.contains("장소: 여의도 한강공원 (마포대교 아래)") && text.ends_with("자세히: https://x/gatherings/7"));
    }

    #[test]
    fn normalizes_model_output() {
        assert_eq!(normalize_answer(&json!({"found": true, "answer": " <b>6시</b>에  모여요 https://evil.example/x "})).unwrap(), "6시에 모여요");
        assert!(normalize_answer(&json!({"found": false, "answer": "x"})).is_none());
        assert!(normalize_answer(&json!(["x"])).is_none());
        let keep = vec!["18:00".to_string()];
        assert_eq!(normalize_share_text(&json!({"text": "[한강]\t\t18:00 시작\n\n http://a.b 링크"}), &keep, "L").unwrap(), "[한강] 18:00 시작\n링크\nL");
        assert!(normalize_share_text(&json!({"text": "시각 없음"}), &keep, "L").is_none());
    }
}
