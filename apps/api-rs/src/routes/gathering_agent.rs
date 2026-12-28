//! 핀 에이전트 "맡기기 + 진행표" — TS gathering-agent.ts·gathering-agent.service.ts·gathering-agent.controller.ts 1:1. 모두 로그인 필요.
//! 한 줄 → 계획(규칙, 지난 모임 기억) → 모임 열기 → 단계(첫 알림 확인·다시 모으기·질문 넘기기·마감·전날 안내·마무리·다시 열기 제안).
//! 표를 늘리지 않는다: 맡긴 일 = 모임장 알림 한 줄(AGENT_JOB, 늘 읽음, related_post_id = 설정 비트), 한 일 = AGENT_DONE(단계 번호),
//! 확인 요청 = AGENT_ASK(단계마다 한 번), 넘긴 질문 = AGENT_QUESTION. 모델을 부르지 않는다.
//! 시각은 한국 시간 벽시계를 UTC 필드에 담은 밀리초(JS Date와 같은 단위)로 계산한다. 영역은 `gathering.helper`.

use axum::Router;
use axum::extract::{Request, State};
use axum::response::Response;
use axum::routing::{get, post};
use chrono::{DateTime, Datelike, Duration, NaiveDate, NaiveDateTime, Timelike};
use regex::Regex;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::LazyLock;

use super::gathering::{create_for_agent, notify_many_safe, notify_post_safe, notify_safe};
use super::gathering_helper::{self as helper, Facts, G, RECRUIT_NUDGE, first_line, kst_label, kst_time, slice};
use super::{Path, db, reply, split};
use crate::AppState;
use crate::ai;
use crate::auth::{self, parse_id};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::java;
use crate::js;
use crate::member::now_ms;
use crate::response::json_response;
use crate::time::{local_date_time, wall_clock_now};

const HOUR: i64 = 3_600_000;
const DAY: i64 = 24 * HOUR;
const WEEKDAYS: [&str; 7] = ["일", "월", "화", "수", "목", "금", "토"];

pub(super) const AGENT_JOB: &str = "AGENT_JOB";
const AGENT_DONE: &str = "AGENT_DONE";
const AGENT_ASK: &str = "AGENT_ASK";
const AGENT_QUESTION: &str = "AGENT_QUESTION";
const RECRUIT_AGAIN: &str = "RECRUIT_AGAIN";
const GATHERING_WRAP: &str = "GATHERING_WRAP";
/// 전날 안내는 기존 리마인더와 같은 종류 — 받은 사람에게 기본 리마인더가 또 가지 않게
const DAY_REMINDER: &str = "GATHERING_REMINDER_DAY";

const AUTO_MARK: &str = " · 핀이 알아서";
const NEXT_PREVIEW: &str = "지난 정보로 새 모임 폼을 채워 둘게요. 날짜만 고르면 돼요.";
const ENTRUST_STATUSES: [&str; 4] = ["RECRUITING", "RECRUITMENT_CLOSED", "SCHEDULED", "ONGOING"];
const ACTIVE: [&str; 3] = ["RECRUITING", "RECRUITMENT_CLOSED", "SCHEDULED"];
const AGENT_MAX_RECIPIENTS: usize = 200;
const BY_HAPPY: &str = " (핀이 대신 보냄)";
const OWNER_STOPPED: &str = "모임장 계정을 쓸 수 없어 핀이 멈췄어요.";
const NO_ONE: &str = "보낼 사람이 없어요.";

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/gatherings/agent/plan", post(plan))
        .route("/api/gatherings/agent", post(start))
        .route("/api/gatherings/{id}/agent", get(board).post(entrust).put(update))
        .route("/api/gatherings/{id}/agent/confirm", post(confirm))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

// ── 시각(밀리초) ───────────────────────────────────────────

fn nd(t: i64) -> NaiveDateTime {
    DateTime::from_timestamp_millis(t).map_or(NaiveDateTime::MIN, |d| d.naive_utc())
}

fn ms(d: NaiveDateTime) -> i64 {
    d.and_utc().timestamp_millis()
}

/// 벽시계 날짜(00:00)
fn day_of(t: i64) -> i64 {
    t - t.rem_euclid(DAY)
}

fn dow(t: i64) -> i64 {
    nd(t).weekday().num_days_from_sunday() as i64
}

fn label(t: i64) -> String {
    kst_label(nd(t))
}

/// JS `Date.UTC(y, mo, da)` — 날이 넘치면 다음 달로(2월 30일 → 3월 2일)
fn utc_date(y: i32, mo: i64, da: i64) -> i64 {
    let first = NaiveDate::from_ymd_opt(y, mo as u32 + 1, 1).unwrap_or(NaiveDate::MIN);
    ms((first + Duration::days(da - 1)).and_hms_opt(0, 0, 0).unwrap_or(NaiveDateTime::MIN))
}

fn local(t: i64) -> String {
    local_date_time(nd(t).and_utc())
}

// ── 단계·설정 비트 ───────────────────────────────────────────

/// 기록에 쓰는 단계 번호 — 바꾸지 않는다(DB에 남는다)
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Step {
    FirstNudge,
    RecruitAgain,
    DayBefore,
    Wrap,
    Next,
}

impl Step {
    const ALL: [Step; 5] = [Step::FirstNudge, Step::RecruitAgain, Step::DayBefore, Step::Wrap, Step::Next];

    fn code(self) -> i64 {
        match self {
            Step::FirstNudge => 1,
            Step::RecruitAgain => 2,
            Step::DayBefore => 3,
            Step::Wrap => 4,
            Step::Next => 5,
        }
    }

    fn key(self) -> &'static str {
        match self {
            Step::FirstNudge => "FIRST_NUDGE",
            Step::RecruitAgain => "RECRUIT_AGAIN",
            Step::DayBefore => "DAY_BEFORE",
            Step::Wrap => "WRAP",
            Step::Next => "NEXT",
        }
    }

    fn from_key(k: &str) -> Option<Step> {
        Step::ALL.into_iter().find(|s| s.key() == k)
    }

    fn from_code(c: i64) -> Option<Step> {
        Step::ALL.into_iter().find(|s| s.code() == c)
    }

    fn skip_bit(self) -> i64 {
        1 << (8 + self.code())
    }
}

#[derive(Clone, Debug, PartialEq)]
struct Flags {
    /// 다시 모으기를 묻지 않고 해도 되는지
    recruit_again: bool,
    /// 전날 안내를 묻지 않고 보내도 되는지
    day_before: bool,
    paused: bool,
    finished: bool,
    /// 모임장이 "안 함"을 고른 단계(Step::ALL 순서)
    skipped: Vec<Step>,
}

fn encode_flags(f: &Flags) -> i64 {
    let mut n = 0;
    if f.recruit_again {
        n |= 1;
    }
    if f.day_before {
        n |= 2;
    }
    if f.paused {
        n |= 4;
    }
    if f.finished {
        n |= 8;
    }
    for s in &f.skipped {
        n |= s.skip_bit();
    }
    n
}

/// TS decodeFlags — `Number(v)`의 비트 연산은 32비트 정수로
fn decode_flags(v: Option<i64>) -> Flags {
    let n = v.unwrap_or(0) as i32 as i64;
    Flags {
        recruit_again: n & 1 != 0,
        day_before: n & 2 != 0,
        paused: n & 4 != 0,
        finished: n & 8 != 0,
        skipped: Step::ALL.into_iter().filter(|s| n & s.skip_bit() != 0).collect(),
    }
}

// ── 지난 모임 기억 ───────────────────────────────────────────

/// 내가 연 지난 모임에서 계산한 기억(저장하지 않는다)
#[derive(Debug, Default)]
struct Memory {
    weekday: Option<i64>,
    hour: Option<i64>,
    minute: Option<i64>,
    duration_hours: Option<i64>,
    max_participants: Option<i64>,
    location: Option<String>,
    count: usize,
}

struct Past {
    start: i64,
    end: i64,
    max: i64,
    location: String,
}

/// JS Math.round
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

fn hours_between(start: i64, end: i64) -> i64 {
    js_round((end - start) as f64 / HOUR as f64).max(1.0) as i64
}

/// 가장 많이 나온 값(같으면 최근 것) — list는 최근 순
fn mode<T>(list: &[T], key: impl Fn(&T) -> String) -> Option<&T> {
    let mut counts: Vec<(String, usize, usize)> = Vec::new();
    for (i, v) in list.iter().enumerate() {
        let k = key(v);
        match counts.iter_mut().find(|c| c.0 == k) {
            Some(c) => c.1 += 1,
            None => counts.push((k, 1, i)),
        }
    }
    let mut best: Option<&(String, usize, usize)> = None;
    for c in &counts {
        if best.is_none_or(|b| c.1 > b.1 || (c.1 == b.1 && c.2 < b.2)) {
            best = Some(c);
        }
    }
    best.map(|b| &list[b.2])
}

fn memory_from(past: &[Past]) -> Memory {
    if past.is_empty() {
        return Memory::default();
    }
    let wd = mode(past, |g| dow(g.start).to_string());
    let tm = mode(past, |g| format!("{}:{}", nd(g.start).hour(), nd(g.start).minute()));
    let dur = mode(past, |g| hours_between(g.start, g.end).to_string());
    let max = mode(past, |g| g.max.to_string());
    let loc = mode(past, |g| js::trim(&g.location).to_string());
    Memory {
        weekday: wd.map(|g| dow(g.start)),
        hour: tm.map(|g| nd(g.start).hour() as i64),
        minute: tm.map(|g| nd(g.start).minute() as i64),
        duration_hours: dur.map(|g| hours_between(g.start, g.end).min(12)),
        max_participants: max.map(|g| g.max),
        location: loc.map(|g| slice(js::trim(&g.location), 60)),
        count: past.len(),
    }
}

/// "토요일 19:00에 자주 열어요" 같은 기억 문장 — 3번 이상 열었을 때만
fn memory_lines(m: &Memory) -> Vec<String> {
    if m.count < 3 {
        return Vec::new();
    }
    let mut out = Vec::new();
    if let (Some(wd), Some(h)) = (m.weekday, m.hour) {
        out.push(format!("{}요일 {h:02}:{:02}에 자주 열어요", WEEKDAYS[wd as usize], m.minute.unwrap_or(0)));
    }
    if let Some(n) = m.max_participants {
        out.push(format!("보통 {n}명으로 모아요"));
    }
    if let Some(l) = m.location.as_deref().filter(|l| !l.is_empty()) {
        out.push(format!("자주 가는 곳: {l}"));
    }
    out
}

// ── 한 줄 해석 ───────────────────────────────────────────

/// JS 정규식 `\s`
const WS: &str = r"[\t\n\x0B\x0C\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]";

fn re(p: String) -> Regex {
    Regex::new(&p).expect("agent regex")
}

static TAG: LazyLock<Regex> = LazyLock::new(|| re("<[^>]*>".into()));
static MD: LazyLock<Regex> = LazyLock::new(|| re(format!("([0-9]{{1,2}}){WS}*월{WS}*([0-9]{{1,2}}){WS}*일")));
static WD: LazyLock<Regex> = LazyLock::new(|| re("(일|월|화|수|목|금|토)요일".into()));
static NEXT_WEEK: LazyLock<Regex> = LazyLock::new(|| re(format!("다음{WS}*주|담주|다음주")));
static THIS_WEEK: LazyLock<Regex> = LazyLock::new(|| re(format!("이번{WS}*주|이번주|금주")));
static TIME_K: LazyLock<Regex> = LazyLock::new(|| {
    re(format!("(오전|오후|아침|점심|낮|저녁|밤|새벽)?{WS}*([0-9]{{1,2}}){WS}*시(?:{WS}*(반|([0-9]{{1,2}}){WS}*분))?"))
});
static RANGE: LazyLock<Regex> = LazyLock::new(|| re(format!("([0-9]{{1,3}}){WS}*[~\\-]{WS}*([0-9]{{1,3}}){WS}*명")));
static ONE: LazyLock<Regex> = LazyLock::new(|| re(format!("([0-9]{{1,3}}){WS}*명")));
/// "네 명"·"열두 사람" — 앞이 낱말 처음일 때만
static KO_COUNT: LazyLock<Regex> = LazyLock::new(|| re(format!("(^|{WS}|,)({KO_NUM}){WS}*(명|사람|분)")));
/// "저녁 일곱 시"·"네 시 반" — "두 시간"은 뺀다
static KO_HOUR: LazyLock<Regex> = LazyLock::new(|| re(format!("(^|{WS}|,|전|후|침|심|낮|녁|밤|벽)({KO_NUM}){WS}*시($|[^간작])")));
/// "나까지 넷이"·"넷이서"
static KO_GROUP: LazyLock<Regex> = LazyLock::new(|| re(format!("([나저]?까지{WS}*)?(둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열)(이서|이(?:$|{WS}|,))")));
static HOURS_LONG: LazyLock<Regex> = LazyLock::new(|| re(format!("[0-9]{{1,2}}{WS}*시간(?:{WS}*(?:동안|정도|쯤))?")));
static MIN_MAX: LazyLock<Regex> = LazyLock::new(|| re(format!("최소{WS}*([0-9]{{1,3}}){WS}*명?[,~]?{WS}*최대{WS}*([0-9]{{1,3}}){WS}*명")));
static MIN_ONLY: LazyLock<Regex> = LazyLock::new(|| re(format!("최소{WS}*([0-9]{{1,3}}){WS}*명|([0-9]{{1,3}}){WS}*명{WS}*이상")));
/// "3일 뒤"·"2주 후"
static AFTER: LazyLock<Regex> = LazyLock::new(|| re(format!("([0-9]{{1,2}}){WS}*(일|주일|주){WS}*(뒤|후)")));
/// "1월 셋째 주 토요일"
static NTH_WEEK: LazyLock<Regex> =
    LazyLock::new(|| re(format!("([0-9]{{1,2}}){WS}*월{WS}*(첫|둘|셋|넷)(?:번?째)?{WS}*주{WS}*(일|월|화|수|목|금|토)요일")));
static WEEK_WORD: LazyLock<Regex> = LazyLock::new(|| re(format!("(다음|이번|담|금){WS}*주")));
static SPLIT: LazyLock<Regex> = LazyLock::new(|| re(format!("(?:{WS}|[,.!?~·])+")));
static NOT_LN: LazyLock<Regex> = LazyLock::new(|| re(r"[^\p{L}\p{N}]".into()));

const THEMES: [&str; 20] = [
    "야경", "일몰", "노을", "일출", "해돋이", "매직아워", "골든아워", "인물", "포트레이트", "스냅", "풍경", "벚꽃", "단풍", "설경", "야간", "골목", "거리", "바다", "필름",
    "꽃",
];
const FILLER: &[&str] = &[
    "출사", "모임", "모아", "모아줘", "모아요", "모집", "모집해", "모집해줘", "해줘", "해주세요", "열어", "열어줘", "열어주세요", "만들어", "만들어줘", "만들어주세요",
    "가요", "갈래요", "가자", "같이", "함께", "우리", "좀", "사람", "사람들", "분", "분들", "명", "정도", "쯤", "줘", "주세요", "하고", "하는", "할", "찍기",
    "찍으러", "찍어요", "사진", "촬영", "에", "의", "으로", "로", "와", "과", "랑", "이랑", "및", "그리고", "해서", "하면", "있는", "가는",
];

/// 이 말로 시작하면 장소가 아니다(찍을·찍고, 싶은데, 구해줘, 퇴근하고 …)
const NOT_PLACE: &[&str] = &[
    "찍", "싶", "구해", "구하", "구함", "모으", "모을", "모읍", "가려", "가고", "가보", "퇴근", "출근", "열고", "열려", "열게", "열자", "만들", "하려", "할까", "할게", "친구", "둘이", "셋이", "혼자", "나까지",
    "저까지", "최대", "최소", "선착순",
];
/// 장소 말고 찍을 것·꾸미는 말
const SUBJECTS: &[&str] = &["불꽃", "물안개", "안개", "카메라", "은하수", "별", "갈", "만", "까지", "부터", "경", "건데", "거야", "하나", "새", "인스타", "글도", "글", "써줘"];

fn is_filler(w: &str) -> bool {
    FILLER.contains(&w) || SUBJECTS.contains(&w) || NOT_PLACE.iter().any(|p| w.starts_with(p))
}

/// 테마·찍을 것·군말만 붙여 쓴 낱말인가("야경출사", "필름카메라")
fn only_known(w: &str) -> bool {
    w.is_empty() || THEMES.iter().chain(SUBJECTS).chain(FILLER).any(|k| w.strip_prefix(k).is_some_and(only_known))
}

/// "한강야경" → "한강" — 뒤에 붙은 테마를 뗀다(앞이 두 글자 이상 남을 때)
fn strip_theme(w: &str) -> String {
    let head = THEMES.iter().filter_map(|t| w.strip_suffix(t)).filter(|h| h.chars().count() >= 2).min_by_key(|h| h.len());
    head.unwrap_or(w).to_string()
}

const KO_NUM: &str = "열한|열두|열둘|열다섯|열여섯|열|스무|스물|한|두|세|네|다섯|여섯|일곱|여덟|아홉|둘|셋|넷";

fn ko_num(w: &str) -> i64 {
    match w {
        "한" => 1,
        "두" | "둘" => 2,
        "세" | "셋" => 3,
        "네" | "넷" => 4,
        "다섯" => 5,
        "여섯" => 6,
        "일곱" => 7,
        "여덟" => 8,
        "아홉" => 9,
        "열" => 10,
        "열한" => 11,
        "열두" | "열둘" => 12,
        "열다섯" => 15,
        "열여섯" => 16,
        _ => 20,
    }
}

/// 한글로 쓴 숫자를 아라비아 숫자로 — "네 명" → "4명", "오후 네 시" → "오후 4시", "나까지 넷이" → "4명"
pub(super) fn digits(text: &str) -> String {
    let t = KO_COUNT.replace_all(text, |c: &regex::Captures| format!("{}{}명", &c[1], ko_num(&c[2])));
    let t = KO_HOUR.replace_all(&t, |c: &regex::Captures| format!("{} {}시{}", &c[1], ko_num(&c[2]), &c[3]));
    if ONE.is_match(&t) {
        return t.into_owned();
    }
    KO_GROUP.replace(&t, |c: &regex::Captures| format!("{}명 ", ko_num(&c[2]))).into_owned()
}

/// 인원과 날짜가 다 있는 말인가 — 모임을 열자는 말로 볼 만한지
pub(super) fn has_count(text: &str) -> bool {
    ONE.is_match(&digits(text))
}

const GUESS_DATE: &str = "date";
const GUESS_TIME: &str = "time";
const GUESS_LOCATION: &str = "location";
const GUESS_COUNT: &str = "count";

#[derive(Debug)]
struct Draft {
    title: String,
    location: String,
    start: i64,
    end: i64,
    recruit_end: i64,
    max: i64,
    min: Option<i64>,
    theme: Option<&'static str>,
    description: String,
    /// 한 줄에 없어서 핀이 짐작한 칸
    guessed: Vec<&'static str>,
    /// 짐작도 못 한 칸 — 모임장이 채워야 맡길 수 있다
    missing: Vec<&'static str>,
}

/// `(?<![\d:])(\d{1,2})\/(\d{1,2})(?![\d:])` — 정규식 크레이트에 뒤돌아보기가 없어 손으로. 가장 왼쪽 일치
fn slash_date(text: &str) -> Option<(String, String, String)> {
    let c: Vec<char> = text.chars().collect();
    let d = |i: usize| c.get(i).is_some_and(|x| x.is_ascii_digit());
    let stop = |i: usize| c.get(i).is_some_and(|x| x.is_ascii_digit() || *x == ':');
    for i in 0..c.len() {
        if i > 0 && stop(i - 1) {
            continue;
        }
        let a_len = if d(i) && d(i + 1) && c.get(i + 2) == Some(&'/') {
            2
        } else if d(i) && c.get(i + 1) == Some(&'/') {
            1
        } else {
            continue;
        };
        let j = i + a_len + 1;
        let b_len = if d(j) && d(j + 1) && !stop(j + 2) {
            2
        } else if d(j) && !stop(j + 1) {
            1
        } else {
            continue;
        };
        let s = |from: usize, n: usize| c[from..from + n].iter().collect::<String>();
        return Some((s(i, a_len + 1 + b_len), s(i, a_len), s(j, b_len)));
    }
    None
}

/// `(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)` — 손으로, JS 되돌아가기 순서대로
fn colon_time(text: &str) -> Option<(String, i64, i64)> {
    let c: Vec<char> = text.chars().collect();
    let d = |i: usize| c.get(i).is_some_and(|x| x.is_ascii_digit());
    let tail = |j: usize| {
        c.get(j) == Some(&':') && c.get(j + 1).is_some_and(|x| ('0'..='5').contains(x)) && d(j + 2) && !d(j + 3)
    };
    for i in 0..c.len() {
        if i > 0 && d(i - 1) {
            continue;
        }
        let first = c[i];
        let mut cands: Vec<usize> = Vec::new();
        if (first == '0' || first == '1') && d(i + 1) {
            cands.push(2);
        }
        if d(i) {
            cands.push(1);
        }
        if first == '2' && c.get(i + 1).is_some_and(|x| ('0'..='3').contains(x)) {
            cands.push(2);
        }
        for n in cands {
            if tail(i + n) {
                let s: String = c[i..i + n + 3].iter().collect();
                let h: i64 = c[i..i + n].iter().collect::<String>().parse().ok()?;
                let m: i64 = c[i + n + 1..i + n + 3].iter().collect::<String>().parse().ok()?;
                return Some((s, h, m));
            }
        }
    }
    None
}

/// 날짜 말 → 날짜(벽시계 00:00). 못 읽으면 None. 쓴 글자는 used에
fn parse_date(text: &str, now: i64, used: &mut Vec<String>) -> Option<i64> {
    let today = day_of(now);
    for (w, n) in [("오늘", 0), ("내일", 1), ("모레", 2), ("글피", 3)] {
        if text.contains(w) {
            used.push(w.to_string());
            return Some(today + n * DAY);
        }
    }
    for (w, n) in [("이틀", 2), ("사흘", 3), ("나흘", 4), ("일주일", 7), ("열흘", 10), ("보름", 15)] {
        for tail in [" 뒤", " 후", "뒤", "후"] {
            let all = format!("{w}{tail}");
            if text.contains(&all) {
                used.push(all);
                return Some(today + n * DAY);
            }
        }
    }
    if let Some(c) = AFTER.captures(text) {
        used.push(c[0].to_string());
        let n = c[1].parse::<i64>().unwrap_or(0) * if &c[2] == "일" { 1 } else { 7 };
        return Some(today + n * DAY);
    }
    for (w, mo, da) in [("새해 첫날", 0, 1), ("크리스마스", 11, 25)] {
        if text.contains(w) {
            used.push(w.to_string());
            let d = utc_date(nd(today).year(), mo, da);
            return Some(if d < today { utc_date(nd(today).year() + 1, mo, da) } else { d });
        }
    }
    if let Some(c) = NTH_WEEK.captures(text) {
        let mo = c[1].parse::<i64>().unwrap_or(0) - 1;
        if (0..=11).contains(&mo) {
            used.push(c[0].to_string());
            let nth = ["첫", "둘", "셋", "넷"].iter().position(|w| *w == &c[2]).unwrap_or(0) as i64;
            let target = WEEKDAYS.iter().position(|w| *w == &c[3]).unwrap_or(0) as i64;
            // 그 달 N번째 그 요일
            let at = |y: i32| {
                let first = utc_date(y, mo, 1);
                first + ((target - dow(first) + 7) % 7 + nth * 7) * DAY
            };
            let y = nd(today).year();
            return Some(if at(y) < today { at(y + 1) } else { at(y) });
        }
    }
    let md = MD.captures(text).map(|c| (c[0].to_string(), c[1].to_string(), c[2].to_string())).or_else(|| slash_date(text));
    if let Some((all, a, b)) = md {
        used.push(all);
        let mo = a.parse::<i64>().unwrap_or(0) - 1;
        let da = b.parse::<i64>().unwrap_or(0);
        if !(0..=11).contains(&mo) || !(1..=31).contains(&da) {
            return None;
        }
        let y = nd(today).year();
        let mut d = utc_date(y, mo, da);
        if nd(d).month0() as i64 != mo {
            return None;
        }
        if d < today {
            d = utc_date(y + 1, mo, da);
        }
        return Some(d);
    }
    let wdm = WD.captures(text);
    let target = match &wdm {
        Some(c) => WEEKDAYS.iter().position(|w| *w == &c[1]).unwrap_or(0) as i64,
        None if text.contains("주말") => 6,
        None => return None,
    };
    used.push(wdm.as_ref().map_or_else(|| "주말".to_string(), |c| c[0].to_string()));
    // 주는 월요일부터. "이번 주 토요일" = 이번 주(지났으면 다음 주), "다음 주 토요일" = 다음 주, 그냥 "토요일" = 다가오는(오늘 제외)
    let monday_idx = |d: i64| (d + 6) % 7;
    if let Some(m) = NEXT_WEEK.find(text) {
        used.push(m.as_str().to_string());
        let monday = today + (7 - monday_idx(dow(today))) * DAY;
        return Some(monday + monday_idx(target) * DAY);
    }
    let this_week = THIS_WEEK.find(text);
    if let Some(m) = this_week {
        used.push(m.as_str().to_string());
    }
    let mut diff = (target - dow(today) + 7) % 7;
    if diff == 0 {
        diff = if this_week.is_some() { 0 } else { 7 };
    }
    Some(today + diff * DAY)
}

/// 시각 말 → (h, m, sure). sure=false면 오전/오후를 짐작
fn parse_time(text: &str, used: &mut Vec<String>) -> Option<(i64, i64, bool)> {
    if let Some((all, h, m)) = colon_time(text) {
        used.push(all);
        return Some((h, m, true));
    }
    if text.contains("정오") {
        used.push("정오".to_string());
        return Some((12, 0, true));
    }
    let k = TIME_K.captures(text)?;
    used.push(k[0].to_string());
    let mut h: i64 = k[2].parse().unwrap_or(0);
    let m = match (k.get(3).map(|x| x.as_str()), k.get(4)) {
        (Some("반"), _) => 30,
        (_, Some(x)) => x.as_str().parse::<i64>().unwrap_or(0).min(59),
        _ => 0,
    };
    if h > 24 {
        return None;
    }
    let mer = k.get(1).map(|x| x.as_str());
    if matches!(mer, Some("오후" | "저녁" | "밤" | "낮")) {
        if h < 12 {
            h += 12;
        }
        if mer == Some("낮") && h > 17 {
            h -= 12;
        }
    }
    if matches!(mer, Some("오전" | "아침" | "새벽")) && h == 12 {
        h = 0;
    }
    if mer == Some("점심") && h <= 5 {
        h += 12;
    }
    if h == 24 {
        h = 0;
    }
    // 오전·오후 없이 1~6시는 오후로 짐작(사진 모임에서 새벽 3시는 드물다)
    let sure = mer.is_some() || h >= 13 || h == 0;
    // "퇴근하고 7시"·"7시 한강 야경"은 저녁
    let evening = ["퇴근", "야경", "야간", "노을", "일몰"].iter().any(|w| text.contains(w));
    if mer.is_none() && ((1..=6).contains(&h) || evening && (7..=11).contains(&h)) {
        h += 12;
    }
    Some((h, m, sure))
}

/// 테마로 짐작하는 시작 시각
fn theme_time(theme: Option<&str>) -> Option<(i64, i64)> {
    let t = theme?;
    let has = |ws: &[&str]| ws.iter().any(|w| t.contains(w));
    if has(&["야경", "야간"]) {
        return Some((19, 0));
    }
    if has(&["일몰", "노을", "매직아워", "골든아워"]) {
        return Some((17, 0));
    }
    if has(&["일출", "해돋이"]) {
        return Some((6, 0));
    }
    None
}

/// 낱말 끝 조사 — JS `w.replace(/(에서|에서의|으로|에)$/, (s, _p, off) => (off >= 2 ? '' : s))`: 끝에 맞는 가장 긴 것 하나
fn strip_particle(w: &str) -> String {
    for suf in ["에서의", "에서", "으로", "에"] {
        if let Some(head) = w.strip_suffix(suf) {
            return if ai::len16(head) >= 2 { head.to_string() } else { w.to_string() };
        }
    }
    w.to_string()
}

/// "다음 주 토요일 한강 야경 출사, 6명 모아줘" → 모임 초안. now는 벽시계 밀리초.
/// 한 줄에 없는 칸은 기억(지난 모임) → 기본값 순으로 채우고 guessed에 적는다.
fn parse_goal(raw: &str, now: i64, memory: &Memory) -> Draft {
    let text = digits(&slice(js::trim(&ai::collapse_spaces(&TAG.replace_all(raw, " "))), 200));
    let text = HOURS_LONG.replace_all(&text, " ").into_owned();
    let mut used: Vec<String> = Vec::new();
    let mut guessed: Vec<&'static str> = Vec::new();
    let mut missing: Vec<&'static str> = Vec::new();

    let theme = THEMES.into_iter().find(|t| text.contains(t));

    let date = match parse_date(&text, now, &mut used) {
        Some(d) => d,
        None => {
            guessed.push(GUESS_DATE);
            let today = day_of(now);
            let target = memory.weekday.unwrap_or(6);
            let mut diff = (target - dow(today) + 7) % 7;
            if diff < 2 {
                diff += 7; // 적어도 이틀 뒤 — 모을 시간이 있게
            }
            today + diff * DAY
        }
    };

    let (h, m) = match parse_time(&text, &mut used) {
        Some((h, m, sure)) => {
            if !sure {
                guessed.push(GUESS_TIME);
            }
            (h, m)
        }
        None => {
            guessed.push(GUESS_TIME);
            theme_time(theme).unwrap_or_else(|| memory.hour.map_or((10, 0), |h| (h, memory.minute.unwrap_or(0))))
        }
    };
    let mut start = date + h * HOUR + m * 60_000;
    // 이미 지난 시각이면 다음 주 같은 시각(짐작 표시)
    if start <= now + HOUR {
        start += 7 * DAY;
        if !guessed.contains(&GUESS_DATE) {
            guessed.push(GUESS_DATE);
        }
    }

    let mut min: Option<i64> = None;
    let range = RANGE.captures(&text);
    let one = ONE.captures(&text);
    let min_max = MIN_MAX.captures(&text);
    let least = MIN_ONLY.captures(&text);
    let mut max = if let Some(r) = range.or(min_max) {
        used.push(r[0].to_string());
        let a: i64 = r[1].parse().unwrap_or(0);
        let b: i64 = r[2].parse().unwrap_or(0);
        min = Some(a.min(b).max(1));
        a.max(b)
    } else if let Some(m) = least {
        // 최소만 말했으면 정원은 짐작
        used.push(m[0].to_string());
        let n: i64 = m.get(1).or(m.get(2)).and_then(|x| x.as_str().parse().ok()).unwrap_or(0);
        min = Some(n.max(1));
        guessed.push(GUESS_COUNT);
        memory.max_participants.unwrap_or(6).max(n)
    } else if let Some(o) = one {
        used.push(o[0].to_string());
        o[1].parse().unwrap_or(0)
    } else {
        guessed.push(GUESS_COUNT);
        memory.max_participants.unwrap_or(6)
    };
    max = max.clamp(2, 100);
    if let Some(n) = min
        && n > max
    {
        min = Some(max);
    }

    // 장소 = 쓴 말(날짜·시각·인원)을 지우고, 테마·군말이 아닌 낱말. "…에서"가 있으면 거기까지
    let mut rest = text.clone();
    for u in &used {
        rest = rest.replacen(u.as_str(), " ", 1);
    }
    let rest = WD.replace_all(&rest, " ");
    let rest = WEEK_WORD.replace_all(&rest, " ");
    let mut words: Vec<String> = Vec::new();
    for raw in SPLIT.split(&rest) {
        let w = NOT_LN.replace_all(&strip_particle(raw), "").into_owned();
        let w = strip_theme(&w);
        if !w.is_empty() && !is_filler(&w) && !only_known(&w) && !w.chars().all(|c| c.is_ascii_digit()) {
            words.push(w);
            if raw.ends_with("에서") {
                break;
            }
        }
    }
    let mut location = js::trim(&slice(&words.iter().take(4).cloned().collect::<Vec<_>>().join(" "), 60)).to_string();
    if location.is_empty() {
        match memory.location.as_deref().filter(|l| !l.is_empty()) {
            Some(l) => {
                location = l.to_string();
                guessed.push(GUESS_LOCATION);
            }
            None => missing.push(GUESS_LOCATION),
        }
    }

    let short = theme.is_some_and(|t| ["야경", "야간", "일몰", "노을", "일출", "해돋이"].iter().any(|w| t.contains(w)));
    let duration_h = if short { 2 } else { memory.duration_hours.unwrap_or(3) };
    let end = start + duration_h * HOUR;
    let recruit_end = default_recruit_end(start, now);
    let (title, description) = compose(&location, theme, start);
    Draft { title, location, start, end, recruit_end, max, min, theme, description, guessed, missing }
}

/// 제목·소개 — 장소·테마·시작으로 만든다(규칙 계획과 AI 계획이 같이 쓴다)
fn compose(location: &str, theme: Option<&str>, start: i64) -> (String, String) {
    let title_parts: Vec<&str> = [location, theme.unwrap_or(""), "출사"].into_iter().filter(|s| !s.is_empty()).collect();
    let title = slice(&title_parts.join(" "), 60);
    let description = slice(
        &format!(
            "{}에 {}에서 {} 같이 찍어요. 처음 오셔도 괜찮아요.",
            label(start),
            if location.is_empty() { "정한 곳" } else { location },
            theme.map_or_else(|| "사진을".to_string(), |t| format!("{t} 사진을"))
        ),
        300,
    );
    (title, description)
}

/// 테마 낱말 → 정해 둔 테마(AI가 읽은 테마도 이 목록 안에서만 쓴다)
pub(super) fn theme_of(s: &str) -> Option<&'static str> {
    THEMES.into_iter().find(|t| s.contains(t))
}

/// AI가 회원 말에서 읽은 칸(happy_chat이 검사해 넘긴 값). None = 말하지 않음
#[derive(Clone, Debug, Default, PartialEq)]
pub(super) struct Slots {
    /// 날짜(벽시계 00:00, 밀리초)
    pub date: Option<i64>,
    /// 날짜를 정확히 말했는지 — 아니면 "핀이 짐작"으로 둔다
    pub date_sure: bool,
    pub time: Option<(i64, i64)>,
    /// 말한 장소. 빈 값 = 장소를 말하지 않았다
    pub location: String,
    pub theme: Option<&'static str>,
    pub max: Option<i64>,
    pub min: Option<i64>,
}

fn unmark(v: &mut Vec<&'static str>, k: &'static str) {
    v.retain(|x| *x != k);
}

fn mark(v: &mut Vec<&'static str>, k: &'static str) {
    if !v.contains(&k) {
        v.push(k);
    }
}

/// 규칙 초안 위에 AI가 읽은 칸을 덮는다. 맞지 않는 값(지난 시각 등)은 버리고 규칙 값을 둔다
fn apply_slots(d: &mut Draft, s: &Slots, now: i64, memory: &Memory) {
    if s.theme.is_some() && d.theme.is_none() {
        d.theme = s.theme;
    }
    let duration = d.end - d.start;
    let mut day = day_of(d.start);
    let mut at = d.start - day;
    let mut date_from_ai = false;
    // 규칙이 날짜를 정확히 읽었으면 그대로 둔다 — "다음 주 토요일" 같은 달력 셈은 AI가 자주 한 주씩 틀린다
    if let Some(dt) = s.date
        && d.guessed.contains(&GUESS_DATE)
    {
        day = dt;
        date_from_ai = true;
    }
    let mut time_from_ai = false;
    if let Some((h, m)) = s.time {
        at = h * HOUR + m * 60_000;
        time_from_ai = true;
    } else if d.guessed.contains(&GUESS_TIME)
        && let Some((h, m)) = theme_time(d.theme)
    {
        at = h * HOUR + m * 60_000;
    }
    let start = day + at;
    if start > now + HOUR {
        d.start = start;
        d.end = start + duration;
        d.recruit_end = default_recruit_end(start, now);
        if date_from_ai {
            if s.date_sure { unmark(&mut d.guessed, GUESS_DATE) } else { mark(&mut d.guessed, GUESS_DATE) }
        }
        if time_from_ai {
            unmark(&mut d.guessed, GUESS_TIME);
        }
    }
    let loc = js::trim(&s.location).to_string();
    if !loc.is_empty() {
        d.location = slice(&loc, 60);
        unmark(&mut d.guessed, GUESS_LOCATION);
        unmark(&mut d.missing, GUESS_LOCATION);
    } else if !d.guessed.contains(&GUESS_LOCATION) {
        // 규칙이 말에서 장소를 뽑았지만 AI는 장소가 없다고 읽었다 — 낱말 조각을 장소로 쓰지 않는다
        match memory.location.as_deref().filter(|l| !l.is_empty()) {
            Some(l) => {
                d.location = l.to_string();
                mark(&mut d.guessed, GUESS_LOCATION);
            }
            None => {
                d.location.clear();
                mark(&mut d.missing, GUESS_LOCATION);
            }
        }
    }
    if let Some(n) = s.max {
        d.max = n.clamp(2, 100);
        unmark(&mut d.guessed, GUESS_COUNT);
        d.min = s.min.map(|m| m.clamp(1, d.max));
    } else if let Some(m) = s.min {
        d.min = Some(m.clamp(1, d.max));
    }
    let (title, description) = compose(&d.location, d.theme, d.start);
    d.title = title;
    d.description = description;
}

/// 모집 마감 기본값 — 시작 전날 21:00(지금부터 1시간 뒤 이후일 때), 아니면 시작 2시간 전, 그것도 지났으면 지금과 시작 사이
fn default_recruit_end(start: i64, now: i64) -> i64 {
    let prev_night = day_of(start - DAY) + 21 * HOUR;
    if prev_night > now + HOUR && prev_night < start {
        return prev_night;
    }
    let two_before = start - 2 * HOUR;
    if two_before > now {
        return two_before;
    }
    now + (HOUR / 2).max((start - now) / 2)
}

/// 다음 제안 확인 요청 알림은 끝나고 이만큼 지난 뒤에만 보낸다(끝나자마자 알림이 몰리지 않게)
const NEXT_ASK_AFTER: i64 = 12 * HOUR;

// ── 진행표 ───────────────────────────────────────────

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum St {
    Done,
    Confirm,
    Due,
    Later,
    Skipped,
    Passed,
    Ongoing,
}

struct StepView {
    key: &'static str,
    state: St,
    /// 묻지 않고 해도 되는 단계인지
    auto: bool,
    label: String,
    /// 언제·왜
    when: String,
}

#[derive(Default)]
struct Records {
    /// 단계 번호 → 한 시각(AGENT_DONE, 첫 기록)
    done: HashMap<i64, i64>,
    /// 이 모임에 더 모으기를 보낸 첫 시각(헬퍼 카드로 보낸 것 포함)
    nudge_at: Option<i64>,
    /// 기본 전날 리마인더가 이미 나갔는지
    day_reminder_sent: bool,
    /// 넘긴 질문 수
    questions: i64,
}

/// 맡긴 모임의 단계들. CONFIRM = 모임장 확인 필요, DUE = 묻지 않고 해도 되는 일(배치가 한다),
/// LATER = 아직 때가 아님, PASSED = 때가 지나 안 해도 됨.
fn agent_steps(f: &Facts, flags: &Flags, rec: &Records, now: i64) -> Vec<StepView> {
    let t = now;
    let g = &f.g;
    let (start, end, recruit_end) = (ms(g.start_date_time), ms(g.end_date_time), ms(g.recruitment_end_date_time));
    let seats = f.participants < g.max_participants as i64;
    let recruiting = g.status == "RECRUITING";
    let ended = g.status == "ENDED" || end <= t;
    let skipped = |s: Step| flags.skipped.contains(&s);
    let ends = if g.category.as_deref() == Some("PERFORMANCE") { "모임이 끝나면" } else { "출사가 끝나면" };
    let done = |s: Step| rec.done.contains_key(&s.code());
    let mut out = Vec::new();
    let view = |key, state, auto, label: &str, when: String| StepView { key, state, auto, label: label.to_string(), when };

    out.push(view("OPEN", St::Done, false, "모임 열기", "맡긴 날".into()));

    // 첫 모으기 — 언제나 묻는다(처음 밖으로 보내는 일)
    let state = if done(Step::FirstNudge) || rec.nudge_at.is_some() {
        St::Done
    } else if skipped(Step::FirstNudge) {
        St::Skipped
    } else if recruiting && seats {
        St::Confirm
    } else {
        St::Passed
    };
    out.push(view("FIRST_NUDGE", state, false, "팔로워·지난 참여자에게 알리기", "모임을 연 뒤".into()));

    // 다시 모으기 — 마감 48시간 전, 자리가 남았을 때
    let due_from = recruit_end - 48 * HOUR;
    let state = if done(Step::RecruitAgain) {
        St::Done
    } else if skipped(Step::RecruitAgain) {
        St::Skipped
    } else if !recruiting || recruit_end <= t || !seats {
        St::Passed
    } else if t >= due_from {
        if flags.recruit_again { St::Due } else { St::Confirm }
    } else {
        St::Later
    };
    let when = if state == St::Later { format!("{}쯤", label(due_from)) } else { "모집 마감 48시간 전".into() };
    out.push(view("RECRUIT_AGAIN", state, flags.recruit_again, "자리가 남으면 아직 답 없는 분께 한 번 더", when));

    // 질문 답하기 — 끝나기 전까지 계속
    if !ended {
        let when = if rec.questions != 0 { format!("모르는 질문 {}개를 넘겼어요", rec.questions) } else { "모르는 건 모임장에게 넘겨요".into() };
        out.push(view("ANSWER", St::Ongoing, true, "참여자 질문에 답하기", when));
    }

    // 모집 닫기 — 기존 배치가 마감 시각에 닫는다
    let when = if recruiting { format!("{}에 자동으로", label(recruit_end)) } else { "마감했어요".into() };
    out.push(view("CLOSE", if recruiting { St::Later } else { St::Done }, true, "모집 마감", when));

    // 전날 안내 — 시작 26시간~2시간 전. 기본 리마인더가 먼저 나갔으면 안 해도 된다
    let from = start - 26 * HOUR;
    let until = start - 2 * HOUR;
    let at = done(Step::DayBefore);
    let state = if at {
        St::Done
    } else if skipped(Step::DayBefore) {
        St::Skipped
    } else if rec.day_reminder_sent || t >= until || !(ACTIVE.contains(&g.status.as_str()) || recruiting) {
        St::Passed
    } else if t >= from {
        if f.participants > 0 {
            if flags.day_before { St::Due } else { St::Confirm }
        } else {
            St::Passed
        }
    } else {
        St::Later
    };
    let when = if state == St::Passed && rec.day_reminder_sent && !at {
        "기본 안내로 대신 갔어요".into()
    } else if state == St::Later {
        format!("{}쯤", label(from))
    } else {
        "시작 하루 전".into()
    };
    out.push(view("DAY_BEFORE", state, flags.day_before, "참여자에게 전날 안내 보내기", when));

    // 마무리 — 끝난 뒤 참여자에게 고마움 + 앨범 안내(모임장이 누름)
    let state = if done(Step::Wrap) {
        St::Done
    } else if skipped(Step::Wrap) {
        St::Skipped
    } else if !ended {
        St::Later
    } else if t > end + 7 * DAY || f.participants == 0 {
        St::Passed
    } else {
        St::Confirm
    };
    out.push(view("WRAP", state, false, "끝난 뒤 고마움·앨범 안내", ends.into()));

    // 다음 제안 — 끝나면 바로 진행표에 보이고(같은 모임 다시 열기), 확인 요청 알림은 반나절 뒤에만(NEXT_ASK_AFTER)
    let state = if done(Step::Next) {
        St::Done
    } else if skipped(Step::Next) {
        St::Skipped
    } else if !ended {
        St::Later
    } else if t > end + 14 * DAY {
        St::Passed
    } else {
        St::Confirm
    };
    out.push(view("NEXT", state, false, "같은 모임 다시 열기 제안", ends.into()));
    out
}

/// 맡긴 일이 끝났는지 — 마지막 단계(다음 제안)를 했거나 건너뛰었거나 때가 지났으면
fn agent_finished(steps: &[StepView]) -> bool {
    steps.iter().find(|s| s.key == "NEXT").is_some_and(|s| matches!(s.state, St::Done | St::Skipped | St::Passed))
}

// ── 감시 규칙: 밖으로 나가는 모든 행동이 통과해야 한다 ───────────────

/// 보내면 안 되는 이유(보내도 되면 None). HOLD로 시작하면 나중에 다시 해 본다.
/// automatic = 핀이 스스로(배치) 하는 일 — 모임장이 누른 일은 밤에도 보낸다
fn agent_guard(automatic: bool, now: i64, owner_status: Option<&str>, recipients: usize, paused: bool) -> Option<String> {
    if owner_status != Some("ACTIVE") {
        return Some(OWNER_STOPPED.into());
    }
    if paused {
        return Some("핀이 멈춰 있어요.".into());
    }
    if recipients == 0 {
        return Some(NO_ONE.into());
    }
    if recipients > AGENT_MAX_RECIPIENTS {
        return Some(format!("한 번에 {AGENT_MAX_RECIPIENTS}명까지만 보낼 수 있어요."));
    }
    let h = nd(now).hour();
    if automatic && (h >= 22 || h < 8) {
        return Some("HOLD: 밤 10시~아침 8시에는 보내지 않아요.".into());
    }
    None
}

// ── 보내는 글(규칙 문구, 300자) — 끝에 핀이 대신 보냈다고 밝힌다 ───────────────

fn clip(s: &str) -> String {
    let by = ai::len16(BY_HAPPY);
    let body = if ai::len16(s) + by > 300 { format!("{}…", slice(s, 300 - by - 1)) } else { s.to_string() };
    body + BY_HAPPY
}

fn recruit_again_message(f: &Facts, creator: Option<&str>) -> String {
    let g = &f.g;
    let left = (g.max_participants as i64 - f.participants).max(0);
    let who = creator.map(js::trim).filter(|n| !n.is_empty()).map_or_else(String::new, |n| format!("{n}님의 "));
    clip(&format!(
        "{who}'{}' 자리가 {left}개 남았어요 · 모집 마감 {} · {} · {}",
        g.title,
        kst_label(g.recruitment_end_date_time),
        kst_label(g.start_date_time),
        g.location
    ))
}

fn day_before_message(f: &Facts) -> String {
    let g = &f.g;
    let intro = first_line(g.location_intro.as_deref());
    let prep = first_line(g.preparation_note.as_deref());
    let mut parts = vec![
        format!("'{}' {} – {}", g.title, kst_label(g.start_date_time), kst_time(g.end_date_time)),
        format!("{}{}", g.location, if intro.is_empty() { String::new() } else { format!("({})", slice(&intro, 60)) }),
    ];
    if !prep.is_empty() {
        parts.push(format!("준비물: {}", slice(&prep, 60)));
    }
    parts.push("늦으면 앱에서 \"조금 늦어요\"를 눌러 주세요".into());
    clip(&parts.join(" · "))
}

fn wrap_message(f: &Facts) -> String {
    clip(&format!("'{}' 함께해 주셔서 고마워요. 찍은 사진은 모임 앨범에 올리고 베스트 3장도 골라 주세요", f.g.title))
}

/// 넘긴 질문 알림 — 질문은 120자까지만, 묻는 사람 이름은 넣지 않는다
fn question_message(title: &str, question: &str) -> String {
    let q = slice(js::trim(&ai::collapse_spaces(question)), 120);
    slice(&format!("'{title}' 참여자 질문을 핀이 몰라 넘겨요: \"{q}\" — 모임 정보에 적어 두면 핀이 다음부터 답해요."), 300)
}

// ── DB ───────────────────────────────────────────

/// 맡긴 일(AGENT_JOB) 한 줄
struct Job {
    id: i64,
    message: String,
    related: Option<i64>,
    created_at: NaiveDateTime,
}

async fn past_of(db: &sqlx::PgPool, member_id: i64) -> AppResult<Memory> {
    let rows: Vec<(NaiveDateTime, NaiveDateTime, i32, String)> = sqlx::query_as(
        "SELECT start_date_time, end_date_time, max_participants, location FROM gatherings WHERE created_by = $1 ORDER BY start_date_time DESC LIMIT 20",
    )
    .bind(member_id)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let past: Vec<Past> =
        rows.into_iter().map(|(s, e, max, location)| Past { start: ms(s), end: ms(e), max: max as i64, location }).collect();
    Ok(memory_from(&past))
}

async fn job_of(db: &sqlx::PgPool, g: &G) -> AppResult<Option<Job>> {
    let row: Option<(i64, String, Option<i64>, NaiveDateTime)> = sqlx::query_as(
        "SELECT id, message, related_post_id, created_at FROM gathering_notifications \
         WHERE gathering_id = $1 AND member_id = $2 AND type = $3 ORDER BY id ASC LIMIT 1",
    )
    .bind(g.id)
    .bind(g.created_by)
    .bind(AGENT_JOB)
    .fetch_optional(db)
    .await
    .map_err(sql_err)?;
    Ok(row.map(|(id, message, related, created_at)| Job { id, message, related, created_at }))
}

async fn member_status(db: &sqlx::PgPool, id: i64) -> AppResult<Option<String>> {
    sqlx::query_scalar("SELECT status FROM members WHERE id = $1").bind(id).fetch_optional(db).await.map_err(sql_err)
}

async fn own(db: &sqlx::PgPool, id: i64, member_id: i64) -> AppResult<G> {
    let g = helper::load(db, id).await?;
    if g.created_by != member_id {
        return Err(AppError::status(403, "모임을 만든 사람만 핀에게 맡길 수 있어요."));
    }
    Ok(g)
}

async fn create_job(st: &AppState, db: &sqlx::PgPool, g: &G, goal: Option<&str>, recruit_again: bool, day_before: bool) -> AppResult<()> {
    // 두 번 눌러도 한 줄만 — 짧은 틈을 잠근다
    if !st.limits.allow(&format!("agent-job:{}", g.id), 1, 60).await || job_of(db, g).await?.is_some() {
        return Err(AppError::status(409, "이미 핀에게 맡긴 모임이에요."));
    }
    let flags = Flags { recruit_again, day_before, paused: false, finished: false, skipped: Vec::new() };
    let message = slice(goal.map(js::trim).filter(|s| !s.is_empty()).unwrap_or(&g.title), 300);
    sqlx::query(
        "INSERT INTO gathering_notifications (member_id, gathering_id, type, message, related_post_id, is_read, created_at) \
         VALUES ($1, $2, $3, $4, $5, true, $6)",
    )
    .bind(g.created_by)
    .bind(g.id)
    .bind(AGENT_JOB)
    .bind(message)
    .bind(encode_flags(&flags))
    .bind(now_ms())
    .execute(db)
    .await
    .map_err(sql_err)?;
    Ok(())
}

async fn save_flags(db: &sqlx::PgPool, job: &Job, flags: &Flags) -> AppResult<()> {
    sqlx::query("UPDATE gathering_notifications SET related_post_id = $1, is_read = true WHERE id = $2")
        .bind(encode_flags(flags))
        .bind(job.id)
        .execute(db)
        .await
        .map_err(sql_err)?;
    Ok(())
}

struct Full {
    base: Records,
    /// AGENT_DONE 기록(related_post_id, message, created_at) — id 순
    logs: Vec<(Option<i64>, String, NaiveDateTime)>,
    nudge_count: i64,
}

async fn records(db: &sqlx::PgPool, g: &G) -> AppResult<Full> {
    let logs: Vec<(Option<i64>, String, NaiveDateTime)> = sqlx::query_as(
        "SELECT related_post_id, message, created_at FROM gathering_notifications \
         WHERE gathering_id = $1 AND member_id = $2 AND type = $3 ORDER BY id ASC",
    )
    .bind(g.id)
    .bind(g.created_by)
    .bind(AGENT_DONE)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    let first_nudge: Option<NaiveDateTime> =
        sqlx::query_scalar("SELECT created_at FROM gathering_notifications WHERE gathering_id = $1 AND type = $2 ORDER BY id ASC LIMIT 1")
            .bind(g.id)
            .bind(RECRUIT_NUDGE)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
    let nudge_count = helper::sent_count(db, g.id).await?;
    let day_count: i64 = sqlx::query_scalar("SELECT count(*) FROM gathering_notifications WHERE gathering_id = $1 AND type = $2")
        .bind(g.id)
        .bind(DAY_REMINDER)
        .fetch_one(db)
        .await
        .map_err(sql_err)?;
    let questions: i64 =
        sqlx::query_scalar("SELECT count(*) FROM gathering_notifications WHERE gathering_id = $1 AND member_id = $2 AND type = $3")
            .bind(g.id)
            .bind(g.created_by)
            .bind(AGENT_QUESTION)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
    let mut done = HashMap::new();
    for (related, _, at) in &logs {
        if let Some(r) = related {
            done.entry(*r).or_insert(ms(*at));
        }
    }
    Ok(Full {
        base: Records { done, nudge_at: first_nudge.map(ms), day_reminder_sent: day_count > 0, questions },
        logs,
        nudge_count,
    })
}

fn can_entrust(g: &G) -> bool {
    ENTRUST_STATUSES.contains(&g.status.as_str())
        || (g.status == "ENDED" && ms(g.end_date_time) > ms(wall_clock_now()) - 7 * DAY)
}

async fn participants(db: &sqlx::PgPool, g: &G) -> AppResult<Vec<i64>> {
    let all: Vec<i64> = sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = $1 AND status = 'PARTICIPATING'")
        .bind(g.id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    Ok(all.into_iter().filter(|m| *m != g.created_by).collect())
}

/// 단계 하나의 받는 사람·보낼 글
struct Action {
    to: Vec<i64>,
    text: String,
    kind: Option<&'static str>,
    label: &'static str,
}

async fn action(db: &sqlx::PgPool, g: &G, step: Step, f: &Facts) -> AppResult<Action> {
    let owner = helper::member_name(db, g.created_by).await?;
    Ok(match step {
        Step::FirstNudge => Action {
            to: helper::recipients(db, g).await?,
            text: helper::nudge_message(f, owner.as_deref()),
            kind: Some(RECRUIT_NUDGE),
            label: "알리기",
        },
        Step::RecruitAgain => Action {
            to: helper::recipients(db, g).await?,
            text: recruit_again_message(f, owner.as_deref()),
            kind: Some(RECRUIT_AGAIN),
            label: "한 번 더 알리기",
        },
        Step::DayBefore => {
            Action { to: participants(db, g).await?, text: day_before_message(f), kind: Some(DAY_REMINDER), label: "안내 보내기" }
        }
        Step::Wrap => Action { to: participants(db, g).await?, text: wrap_message(f), kind: Some(GATHERING_WRAP), label: "고마움 보내기" },
        Step::Next => {
            // "다음에도 갈래요"를 누른 사람 수를 함께 보여 준다(핀 카드의 모임장 안내를 진행표가 대신하므로)
            let want: i64 = sqlx::query_scalar(
                "SELECT count(DISTINCT related_post_id) FROM gathering_notifications WHERE gathering_id = $1 AND member_id = $2 AND type = 'HELPER_NEXT'",
            )
            .bind(g.id)
            .bind(g.created_by)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            let text = if want > 0 { format!("{NEXT_PREVIEW} 다음에도 오고 싶다는 분이 {want}명 있어요.") } else { NEXT_PREVIEW.into() };
            Action { to: Vec::new(), text, kind: None, label: "새 모임 열기" }
        }
    })
}

fn done_text(step: Step, n: usize) -> String {
    match step {
        Step::FirstNudge => format!("팔로워·지난 참여자 {n}명에게 알렸어요"),
        Step::RecruitAgain => format!("아직 답 없는 {n}명에게 한 번 더 알렸어요"),
        Step::DayBefore => format!("참여자 {n}명에게 전날 안내를 보냈어요"),
        Step::Wrap => format!("참여자 {n}명에게 고마움·앨범 안내를 보냈어요"),
        Step::Next => "같은 모임 다시 열기를 시작했어요".into(),
    }
}

async fn log_done(db: &sqlx::PgPool, g: &G, step: Step, n: usize, automatic: bool) -> AppResult<()> {
    // 자동으로 한 일은 읽지 않음으로 남겨 모임장 배지에 보이게, 직접 누른 일은 읽음
    let message = slice(&format!("'{}' {}{}", g.title, done_text(step, n), if automatic { AUTO_MARK } else { "" }), 300);
    sqlx::query(
        "INSERT INTO gathering_notifications (member_id, gathering_id, type, message, related_post_id, is_read, created_at) \
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(g.created_by)
    .bind(g.id)
    .bind(AGENT_DONE)
    .bind(message)
    .bind(step.code())
    .bind(!automatic)
    .bind(now_ms())
    .execute(db)
    .await
    .map_err(sql_err)?;
    Ok(())
}

/// 한 단계를 실행한다. automatic=true(배치)는 감시 규칙의 밤 시간 보류를 따른다. 보낸 수, 보류면 None
async fn run(st: &AppState, db: &sqlx::PgPool, g: &G, step: Step, flags: &Flags, automatic: bool) -> AppResult<Option<usize>> {
    let f = helper::facts(db, g.clone()).await?;
    let a = action(db, g, step, &f).await?;
    let owner = member_status(db, g.created_by).await?;
    if step != Step::Next {
        let reason = agent_guard(automatic, ms(wall_clock_now()), owner.as_deref(), a.to.len(), flags.paused);
        match reason.as_deref() {
            Some(r) if r.starts_with("HOLD") => return Ok(None),
            Some(NO_ONE) => {
                // 받을 사람이 없으면 보낼 일도 없다 — 했다고 적고 넘어간다(같은 확인을 다시 묻지 않게)
                log_done(db, g, step, 0, automatic).await?;
                return Ok(Some(0));
            }
            Some(r) => return Err(AppError::status(409, r)),
            None => {}
        }
    } else if owner.as_deref() != Some("ACTIVE") {
        return Err(AppError::status(409, OWNER_STOPPED));
    }
    if !st.limits.allow(&format!("agent-run:{}:{}", g.id, step.key()), 1, 3600).await {
        return Err(AppError::status(409, "방금 처리했어요."));
    }
    if let Some(kind) = a.kind {
        notify_many_safe(st, db, &a.to, g.id, kind, &a.text, None).await;
    }
    log_done(db, g, step, a.to.len(), automatic).await?;
    tracing::info!("[AGENT] {} gathering={} {}명{}", step.key(), g.id, a.to.len(), if automatic { " (자동)" } else { "" });
    Ok(Some(a.to.len()))
}

/// 화면에 보이는 한국 시각(created_at은 UTC로 저장된다)
fn kst_at(d: NaiveDateTime) -> String {
    label(ms(d) + 9 * HOUR)
}

pub(super) async fn board_of(db: &sqlx::PgPool, g: &G) -> AppResult<Value> {
    let job = job_of(db, g).await?;
    let memory = past_of(db, g.created_by).await?;
    let owner = member_status(db, g.created_by).await?;
    let mem = memory_lines(&memory);
    let Some(job) = job else {
        return Ok(json!({
            "entrusted": false, "canEntrust": can_entrust(g), "status": null, "stoppedReason": null, "goal": null,
            "auto": { "recruitAgain": true, "dayBefore": true }, "confirms": [], "done": [], "todo": [], "memory": mem, "questionCount": 0,
        }));
    };
    let flags = decode_flags(job.related);
    let f = helper::facts(db, g.clone()).await?;
    let rec = records(db, g).await?;
    let steps = agent_steps(&f, &flags, &rec.base, ms(wall_clock_now()));
    let finished = flags.finished || agent_finished(&steps);
    let stopped = owner.as_deref() != Some("ACTIVE");
    let status = if finished {
        "DONE"
    } else if flags.paused {
        "PAUSED"
    } else {
        "ACTIVE"
    };

    let mut confirms = Vec::new();
    if status == "ACTIVE" && !stopped {
        for s in steps.iter().filter(|s| s.state == St::Confirm) {
            let Some(step) = Step::from_key(s.key) else { continue };
            let a = action(db, g, step, &f).await?;
            let action_label = if step == Step::Next || a.to.is_empty() { a.label.to_string() } else { format!("{}명에게 {}", a.to.len(), a.label) };
            confirms.push(json!({
                "step": step.key(), "title": s.label, "preview": a.text, "recipientCount": a.to.len(), "actionLabel": action_label,
            }));
        }
    }

    let mut done = vec![json!({ "step": "OPEN", "text": "모임을 열고 핀에게 맡겼어요", "at": kst_at(job.created_at), "automatic": false })];
    if let Some(at) = rec.base.nudge_at
        && !rec.base.done.contains_key(&Step::FirstNudge.code())
    {
        done.push(json!({
            "step": "FIRST_NUDGE", "text": format!("팔로워·지난 참여자 {}명에게 알렸어요", rec.nudge_count),
            "at": label(at + 9 * HOUR), "automatic": false,
        }));
    }
    let title_head = format!("'{}' ", g.title);
    for (related, message, at) in &rec.logs {
        let Some(step) = related.and_then(Step::from_code) else { continue };
        let automatic = message.ends_with(AUTO_MARK);
        let text = message.replacen(&title_head, "", 1).replacen(AUTO_MARK, "", 1);
        done.push(json!({ "step": step.key(), "text": text, "at": kst_at(*at), "automatic": automatic }));
    }

    let todo: Vec<Value> = if status == "DONE" {
        Vec::new()
    } else {
        steps
            .iter()
            .filter(|s| matches!(s.state, St::Later | St::Due | St::Ongoing))
            .map(|s| {
                let mode = if s.auto || s.key == "CLOSE" || s.key == "ANSWER" { "AUTO" } else { "ASK" };
                json!({ "step": s.key, "label": s.label, "when": s.when, "mode": mode })
            })
            .collect()
    };

    Ok(json!({
        "entrusted": true, "canEntrust": false, "status": status, "stoppedReason": if stopped { Some(OWNER_STOPPED) } else { None },
        // 이미 연 모임을 맡기면 목표가 제목과 같다 — 같은 글을 두 번 보여 주지 않는다
        "goal": if job.message == g.title { None } else { Some(&job.message) }, "auto": { "recruitAgain": flags.recruit_again, "dayBefore": flags.day_before },
        "confirms": confirms, "done": done, "todo": todo, "memory": mem, "questionCount": rec.base.questions,
    }))
}

// ── 질문 넘기기(묻기에서) ───────────────────────────────────

/// 핀이 답을 몰랐을 때(묻기 NONE) — 맡긴 모임이고 묻는 사람이 참여·대기 중이면 모임장에게 질문을 넘긴다.
/// 묻는 사람 이름·id는 남기지 않는다. 모임당 하루 10개, 한 사람 하루 3개. 실패는 넘기지 않은 것으로
pub(super) async fn forward_question(st: &AppState, db: &sqlx::PgPool, id: i64, asker: i64, question: &str) -> bool {
    match try_forward(st, db, id, asker, question).await {
        Ok(b) => b,
        Err(e) => {
            tracing::warn!("[AGENT] 질문 넘기기 실패 gathering={id}: {}", e.message);
            false
        }
    }
}

async fn try_forward(st: &AppState, db: &sqlx::PgPool, id: i64, asker: i64, question: &str) -> AppResult<bool> {
    let Some(g) = helper::find(db, id).await? else { return Ok(false) };
    if g.created_by == asker || g.status == "ENDED" {
        return Ok(false);
    }
    let Some(job) = job_of(db, &g).await? else { return Ok(false) };
    let flags = decode_flags(job.related);
    if flags.paused || flags.finished {
        return Ok(false);
    }
    let member: Option<i64> = sqlx::query_scalar(
        "SELECT id FROM gathering_participants WHERE gathering_id = $1 AND member_id = $2 AND status IN ('PARTICIPATING', 'WAITING') LIMIT 1",
    )
    .bind(g.id)
    .bind(asker)
    .fetch_optional(db)
    .await
    .map_err(sql_err)?;
    if member.is_none() {
        return Ok(false);
    }
    if !st.limits.allow(&format!("agent-q:{}:{asker}", g.id), 3, 86_400).await {
        return Ok(false);
    }
    if !st.limits.allow(&format!("agent-q:{}", g.id), 10, 86_400).await {
        return Ok(false);
    }
    notify_safe(st, db, g.created_by, g.id, AGENT_QUESTION, &question_message(&g.title, question)).await;
    tracing::info!("[AGENT] 질문 넘김 gathering={}", g.id);
    Ok(true)
}

// ── 배치(5분, gathering-reminders 안에서 기본 리마인더보다 먼저) ───────────────

/// 맡긴 모임마다 때가 된 자동 단계를 하고, 확인이 필요한 단계는 모임장에게 한 번 알린다
pub(super) async fn run_due(st: &AppState, db: &sqlx::PgPool) -> AppResult<()> {
    let jobs: Vec<(i64, i64, i64, String, Option<i64>, NaiveDateTime)> = sqlx::query_as(
        "SELECT id, gathering_id, member_id, message, related_post_id, created_at FROM gathering_notifications \
         WHERE type = $1 ORDER BY id DESC LIMIT 1000",
    )
    .bind(AGENT_JOB)
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    for (id, gathering_id, member_id, message, related, created_at) in jobs {
        let job = Job { id, message, related, created_at };
        if let Err(e) = run_job(st, db, &job, gathering_id, member_id).await {
            tracing::error!("[AGENT] 배치 실패 job={}: {}", job.id, e.message);
        }
    }
    Ok(())
}

async fn run_job(st: &AppState, db: &sqlx::PgPool, job: &Job, gathering_id: i64, member_id: i64) -> AppResult<()> {
    let flags = decode_flags(job.related);
    if flags.paused || flags.finished {
        return Ok(());
    }
    let Some(g) = helper::find(db, gathering_id).await? else { return Ok(()) };
    if g.created_by != member_id {
        return Ok(());
    }
    let f = helper::facts(db, g.clone()).await?;
    let rec = records(db, &g).await?;
    let steps = agent_steps(&f, &flags, &rec.base, ms(wall_clock_now()));
    if agent_finished(&steps) {
        return save_flags(db, job, &Flags { finished: true, ..flags }).await;
    }
    run_steps(st, db, &g, &steps, &flags).await
}

async fn run_steps(st: &AppState, db: &sqlx::PgPool, g: &G, steps: &[StepView], flags: &Flags) -> AppResult<()> {
    if member_status(db, g.created_by).await?.as_deref() != Some("ACTIVE") {
        return Ok(()); // 정지·탈퇴한 모임장의 일은 멈춘다
    }
    let night = agent_guard(true, ms(wall_clock_now()), Some("ACTIVE"), 1, false).is_some_and(|r| r.starts_with("HOLD"));
    for s in steps {
        let Some(step) = Step::from_key(s.key) else { continue };
        if s.state == St::Due {
            if let Err(e) = run(st, db, g, step, flags, true).await {
                tracing::warn!("[AGENT] {} 건너뜀 gathering={}: {}", step.key(), g.id, e.message);
            }
        } else if s.state == St::Confirm && !night && !(step == Step::Next && ms(wall_clock_now()) < ms(g.end_date_time) + NEXT_ASK_AFTER) {
            let asked: i64 = sqlx::query_scalar(
                "SELECT count(*) FROM gathering_notifications WHERE gathering_id = $1 AND member_id = $2 AND type = $3 AND related_post_id = $4",
            )
            .bind(g.id)
            .bind(g.created_by)
            .bind(AGENT_ASK)
            .bind(step.code())
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            if asked == 0 {
                let msg = slice(&format!("'{}' 핀이 확인을 기다려요: {}", g.title, s.label), 300);
                notify_post_safe(st, db, g.created_by, g.id, AGENT_ASK, &msg, Some(step.code())).await;
            }
        }
    }
    Ok(())
}

// ── 경로 ───────────────────────────────────────────

/// 컨트롤러 clean — 태그 지우고 공백 한 칸, 앞뒤 공백 없이
pub(super) fn clean(s: Option<String>) -> String {
    js::trim(&ai::collapse_spaces(&ai::remove_tags(&s.unwrap_or_default()))).to_string()
}

/// TS readAuto — partial이면 없는 값은 그대로 둔다
fn read_auto(v: Option<&Value>, partial: bool) -> AppResult<(Option<bool>, Option<bool>)> {
    let o = match v {
        None | Some(Value::Null) => {
            if partial {
                return Ok((None, None));
            }
            return Err(AppError::status(400, "auto가 필요해요."));
        }
        Some(Value::Object(o)) => o,
        Some(_) => return Err(AppError::status(400, "auto 형식이 맞지 않아요.")),
    };
    let recruit_again = java::json_bool(o.get("recruitAgain"))?;
    let day_before = java::json_bool(o.get("dayBefore"))?;
    if !partial && (recruit_again.is_none() || day_before.is_none()) {
        return Err(AppError::status(400, "auto.recruitAgain·dayBefore가 필요해요."));
    }
    Ok((recruit_again, day_before))
}

/// 한 줄 → 계획 JSON(저장 안 함) — plan과 핀 대화(happy_chat)가 같이 쓴다. text는 이미 다듬어 길이를 검사한 값
pub(super) async fn plan_value(db: &sqlx::PgPool, member_id: i64, text: &str) -> AppResult<Value> {
    plan_value_with(db, member_id, text, None, &[]).await
}

/// AI가 읽은 칸(`slots`)이 있으면 규칙 초안 위에 덮고, 장소를 못 정했으면 AI가 낸 장소 후보(`ideas`)를 같이 돌려준다
pub(super) async fn plan_value_with(db: &sqlx::PgPool, member_id: i64, text: &str, slots: Option<&Slots>, ideas: &[String]) -> AppResult<Value> {
            let memory = past_of(db, member_id).await?;
            let now = ms(wall_clock_now());
            let mut d = parse_goal(text, now, &memory);
            if let Some(s) = slots {
                apply_slots(&mut d, s, now, &memory);
            }
            let ideas: Vec<&String> = if d.location.is_empty() { ideas.iter().collect() } else { Vec::new() };
            let steps = json!([
                { "key": "OPEN", "label": "모임 열기", "when": "맡기면 바로", "mode": "DONE" },
                { "key": "FIRST_NUDGE", "label": "팔로워·지난 참여자에게 알리기", "when": "연 뒤 확인을 받고", "mode": "ASK" },
                { "key": "RECRUIT_AGAIN", "label": "자리가 남으면 한 번 더 알리기", "when": "모집 마감 48시간 전", "mode": "AUTO" },
                { "key": "ANSWER", "label": "참여자 질문에 답하기(모르면 넘겨요)", "when": "모임 끝까지", "mode": "AUTO" },
                { "key": "CLOSE", "label": "모집 마감", "when": label(d.recruit_end), "mode": "AUTO" },
                { "key": "DAY_BEFORE", "label": "참여자에게 전날 안내", "when": "시작 하루 전", "mode": "AUTO" },
                { "key": "WRAP", "label": "끝난 뒤 고마움·앨범 안내", "when": "끝나면 확인을 받고", "mode": "ASK" },
                { "key": "NEXT", "label": "같은 모임 다시 열기 제안", "when": "끝나면 확인을 받고", "mode": "ASK" },
            ]);
            let questions: Vec<&str> = if !d.missing.contains(&GUESS_LOCATION) {
                Vec::new()
            } else if ideas.is_empty() {
                vec!["어디서 모일까요? 장소를 적어 주세요."]
            } else {
                vec!["어디서 모일까요? 핀이 고른 후보에서 골라도 돼요."]
            };
            Ok(json!({
                    "draft": {
                        "title": d.title, "location": d.location, "startDateTime": local(d.start), "endDateTime": local(d.end),
                        "recruitmentEndDateTime": local(d.recruit_end), "maxParticipants": d.max, "minParticipants": d.min,
                        "shootTheme": d.theme, "description": d.description, "guessed": d.guessed, "missing": d.missing,
                    },
                    "steps": steps, "memory": memory_lines(&memory), "questions": questions, "placeIdeas": ideas,
                }))
}

/// POST /api/gatherings/agent/plan — 규칙만 쓰고 저장하지 않는다
async fn plan(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let text = clean(java::json_string(p.body.get("text"))?);
            if !(2..=200).contains(&ai::len16(&text)) {
                return Err(AppError::status(400, "하고 싶은 모임을 2~200자로 적어 주세요."));
            }
            if !st.limits.allow(&format!("agent-plan:{}", user.id), 30, 600).await {
                return Err(AppError::status(429, "잠시 후 다시 적어 주세요."));
            }
            let db = db(&st)?;
            Ok(json_response(200, &plan_value(db, user.id, &text).await?))
        }
        .await,
    )
}

/// 맡기기 초안에서 모임 만들기 요청으로 넘기는 칸(TS start의 readGatheringRequest 인자) — 초보 환영은 늘 켠다
const DRAFT_KEYS: [&str; 9] = [
    "title", "location", "description", "shootTheme", "startDateTime", "endDateTime", "recruitmentEndDateTime", "maxParticipants", "minParticipants",
];

/// POST /api/gatherings/agent — 계획대로 모임을 만들고 맡긴다(하루 5번)
async fn start(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let goal = slice(&clean(java::json_string(p.body.get("goal"))?), 200);
            let Some(Value::Object(draft)) = p.body.get("draft") else { return Err(AppError::status(400, "draft가 필요해요.")) };
            let (recruit_again, day_before) = read_auto(p.body.get("auto"), false)?;
            if !st.limits.allow(&format!("agent-start:{}", user.id), 5, 86_400).await {
                return Err(AppError::status(429, "핀에게는 하루 5개까지 맡길 수 있어요."));
            }
            let mut body = Json::new();
            for k in DRAFT_KEYS {
                if let Some(v) = draft.get(k) {
                    body.insert(k.into(), v.clone());
                }
            }
            body.insert("beginnerFriendly".into(), Value::Bool(true));
            let db = db(&st)?;
            let id = create_for_agent(&st, db, user.id, &body, |start, max| {
                if let Some(s) = start
                    && ms(s) <= ms(wall_clock_now()) + HOUR
                {
                    return Err(AppError::status(400, "시작 시각은 지금부터 1시간 뒤 이후로 골라 주세요."));
                }
                if let Some(m) = max
                    && !(2.0..=100.0).contains(&m)
                {
                    return Err(AppError::status(400, "인원은 2~100명으로 정해 주세요."));
                }
                Ok(())
            })
            .await?;
            let g = helper::load(db, id).await?;
            create_job(&st, db, &g, Some(&goal), recruit_again.unwrap_or(false), day_before.unwrap_or(false)).await?;
            tracing::info!("[AGENT] 맡기기(새 모임) gathering={} by={}", g.id, user.id);
            Ok(json_response(200, &json!({ "gatheringId": g.id, "board": board_of(db, &g).await? })))
        }
        .await,
    )
}

/// GET /api/gatherings/{id}/agent — 모임장만
async fn board(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, false).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let db = db(&st)?;
            let g = own(db, id, user.id).await?;
            Ok(json_response(200, &board_of(db, &g).await?))
        }
        .await,
    )
}

/// POST /api/gatherings/{id}/agent — 이미 연 모임 맡기기
async fn entrust(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let goal = slice(&clean(java::json_string(p.body.get("goal"))?), 200);
            let (recruit_again, day_before) = read_auto(p.body.get("auto"), false)?;
            let db = db(&st)?;
            let g = own(db, id, user.id).await?;
            if !can_entrust(&g) {
                return Err(AppError::status(400, "끝난 지 일주일이 지난 모임은 맡길 수 없어요."));
            }
            let goal = Some(goal.as_str()).filter(|s| !s.is_empty());
            create_job(&st, db, &g, goal, recruit_again.unwrap_or(false), day_before.unwrap_or(false)).await?;
            tracing::info!("[AGENT] 맡기기 gathering={} by={}", g.id, user.id);
            Ok(json_response(200, &board_of(db, &g).await?))
        }
        .await,
    )
}

/// PUT /api/gatherings/{id}/agent — 멈추기·다시 맡기기·자동 범위
async fn update(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let status = java::json_string(p.body.get("status"))?;
            if status.as_deref().is_some_and(|s| s != "ACTIVE" && s != "PAUSED") {
                return Err(AppError::status(400, "status는 ACTIVE 또는 PAUSED예요."));
            }
            let (recruit_again, day_before) = read_auto(p.body.get("auto"), true)?;
            let db = db(&st)?;
            let g = own(db, id, user.id).await?;
            let Some(job) = job_of(db, &g).await? else { return Err(AppError::status(404, "핀에게 맡긴 모임이 아니에요.")) };
            let mut flags = decode_flags(job.related);
            if let Some(s) = status.as_deref() {
                flags.paused = s == "PAUSED";
            }
            if let Some(b) = recruit_again {
                flags.recruit_again = b;
            }
            if let Some(b) = day_before {
                flags.day_before = b;
            }
            save_flags(db, &job, &flags).await?;
            tracing::info!(
                "[AGENT] 설정 gathering={} paused={} auto={}/{}",
                g.id,
                flags.paused,
                flags.recruit_again,
                flags.day_before
            );
            Ok(json_response(200, &board_of(db, &g).await?))
        }
        .await,
    )
}

/// POST /api/gatherings/{id}/agent/confirm — 확인 카드에서 보내기(DO) 또는 안 함(SKIP)
async fn confirm(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = parse_id(&raw_id)?;
            let step = java::json_string(p.body.get("step"))?;
            let action_raw = java::json_string(p.body.get("action"))?;
            let Some(step) = step.as_deref().and_then(Step::from_key) else {
                let all: Vec<&str> = Step::ALL.iter().map(|s| s.key()).collect();
                return Err(AppError::status(400, format!("step은 {} 중 하나예요.", all.join("·"))));
            };
            let skip = match action_raw.as_deref() {
                Some("DO") => false,
                Some("SKIP") => true,
                _ => return Err(AppError::status(400, "action은 DO 또는 SKIP이에요.")),
            };
            let db = db(&st)?;
            let g = own(db, id, user.id).await?;
            let Some(job) = job_of(db, &g).await? else { return Err(AppError::status(404, "핀에게 맡긴 모임이 아니에요.")) };
            let mut flags = decode_flags(job.related);
            if flags.paused {
                return Err(AppError::status(409, "핀이 멈춰 있어요. 다시 맡긴 뒤 눌러 주세요."));
            }
            let f = helper::facts(db, g.clone()).await?;
            let rec = records(db, &g).await?;
            let steps = agent_steps(&f, &flags, &rec.base, ms(wall_clock_now()));
            if !steps.iter().any(|s| s.key == step.key() && matches!(s.state, St::Confirm | St::Due)) {
                return Err(AppError::status(409, "지금 할 일이 아니에요. 화면을 새로 고쳐 주세요."));
            }
            let mut sent = 0;
            let mut link: Option<String> = None;
            if skip {
                if !flags.skipped.contains(&step) {
                    flags.skipped.push(step);
                }
                save_flags(db, &job, &flags).await?;
            } else {
                sent = run(&st, db, &g, step, &flags, false).await?.unwrap_or(0);
                if step == Step::Next {
                    link = Some(format!("/gatherings/new?from={}", g.id));
                }
            }
            Ok(json_response(200, &json!({ "board": board_of(db, &g).await?, "sent": sent, "link": link })))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(y: i32, mo: u32, d: u32, h: u32, mi: u32) -> i64 {
        ms(NaiveDate::from_ymd_opt(y, mo, d).unwrap().and_hms_opt(h, mi, 0).unwrap())
    }

    /// 2027-03-24(수) 10:00 한국 시간(벽시계)
    fn now() -> i64 {
        at(2027, 3, 24, 10, 0)
    }

    fn wall(t: i64) -> String {
        let d = nd(t);
        format!("{}/{} {}:{:02}", d.month(), d.day(), d.hour(), d.minute())
    }

    fn goal(s: &str) -> Draft {
        parse_goal(s, now(), &Memory::default())
    }

    #[test]
    fn parse_next_week_night() {
        let d = goal("다음 주 토요일 한강 야경 출사, 6명 모아줘");
        assert_eq!(wall(d.start), "4/3 19:00");
        assert_eq!(d.location, "한강");
        assert_eq!(d.max, 6);
        assert_eq!(d.theme, Some("야경"));
        assert_eq!(d.title, "한강 야경 출사");
        assert_eq!(d.guessed, vec!["time"]);
        assert!(d.missing.is_empty());
        assert_eq!(wall(d.end), "4/3 21:00");
        assert_eq!(wall(d.recruit_end), "4/2 21:00");
    }

    #[test]
    fn parse_date_time_range() {
        let d = goal("4월 10일 오후 3시 반 서울숲 인물 스냅 4~8명");
        assert_eq!(wall(d.start), "4/10 15:30");
        assert_eq!(d.min, Some(4));
        assert_eq!(d.max, 8);
        assert_eq!(d.location, "서울숲");
        assert!(d.guessed.is_empty());
    }

    #[test]
    fn parse_past_date_next_year() {
        let d = goal("1/5 2시 남산");
        assert_eq!(nd(d.start).year(), 2028);
        assert_eq!(wall(d.start), "1/5 14:00");
        assert!(d.guessed.contains(&"time"));
    }

    #[test]
    fn parse_missing_location() {
        let d = goal("내일 일출 출사 해줘");
        assert_eq!(wall(d.start), "3/25 6:00");
        assert_eq!(d.missing, vec!["location"]);
        assert!(d.guessed.contains(&"time") && d.guessed.contains(&"count"));
    }

    #[test]
    fn parse_with_memory() {
        let past: Vec<Past> = (0..3)
            .map(|i| Past { start: at(2027, 2, 6 + i * 7, 19, 0), end: at(2027, 2, 6 + i * 7, 21, 0), max: 5, location: "성수동".into() })
            .collect();
        let m = memory_from(&past);
        assert_eq!(memory_lines(&m), vec!["토요일 19:00에 자주 열어요", "보통 5명으로 모아요", "자주 가는 곳: 성수동"]);
        let d = parse_goal("출사 모아줘", now(), &m);
        assert_eq!(wall(d.start), "3/27 19:00");
        assert_eq!(d.location, "성수동");
        assert_eq!(d.max, 5);
        assert_eq!(d.guessed, vec!["date", "time", "count", "location"]);
    }

    #[test]
    fn ai_date_only_fills_an_unsaid_date() {
        // 분명히 말한 날은 규칙 셈을 지키고(now = 2027-03-24 수요일), 말하지 않았거나 짐작한 날만 AI 날짜를 쓴다
        let slots = |month, day| Slots {
            date: Some(at(2027, month, day, 0, 0)),
            date_sure: true,
            location: "성수동".into(),
            ..Slots::default()
        };
        let mut d = goal("다음 주 토요일 오후 3시 성수동 6명");
        let said = d.start;
        apply_slots(&mut d, &slots(3, 27), now(), &Memory::default());
        assert_eq!(d.start, said);
        let mut d = goal("성수동에서 골목 찍을 사람 6명");
        apply_slots(&mut d, &slots(4, 10), now(), &Memory::default());
        assert_eq!(wall(d.start), "4/10 10:00");
    }

    #[test]
    fn parse_spoken_words() {
        // 한글 숫자·저녁 시각·군말 (now = 2027-03-24 수요일)
        let d = goal("모레 저녁 여덟 시 성수동에서 골목 찍을 사람 다섯 명 구해줘");
        assert_eq!((wall(d.start).as_str(), d.location.as_str(), d.max), ("3/26 20:00", "성수동", 5));
        let d = goal("금요일 퇴근하고 8시쯤 반포대교에서 야경 찍는 모임");
        assert_eq!((wall(d.start).as_str(), d.location.as_str()), ("3/26 20:00", "반포대교"));
        let d = goal("친구 둘이랑 나까지 셋이 토요일 창경궁 벚꽃 찍으러 가자");
        assert_eq!((d.location.as_str(), d.max), ("창경궁", 3));
        let d = goal("일요일 점심 1시 망원동 필름카메라 최소 2명 최대 5명");
        assert_eq!((wall(d.start).as_str(), d.location.as_str(), d.min, d.max), ("3/28 13:00", "망원동", Some(2), 5));
        let d = goal("5월 둘째 주 토요일 오전 9시 월미도 최대 8명만");
        assert_eq!((wall(d.start).as_str(), d.location.as_str(), d.max), ("5/8 9:00", "월미도", 8));
        let d = goal("열흘 뒤 한강야경 출사 2시간 정도");
        assert_eq!((wall(d.start).as_str(), d.location.as_str()), ("4/3 19:00", "한강"));
        assert_eq!(wall(goal("2주 뒤 남산").start), "4/7 10:00");
        assert_eq!(goal("토요일 양재 꽃시장 5명 이상").min, Some(5));
        assert_eq!(goal("토요일 양재 꽃시장").location, "양재 꽃시장");
    }

    #[test]
    fn parse_tags_and_length() {
        let d = goal(&format!("<b>토요일</b> 망원 {}", "가".repeat(300)));
        assert!(!d.title.contains('<'));
        assert!(ai::len16(&d.location) <= 60);
    }

    #[test]
    fn parse_details() {
        // 시각 HH:MM, 2월 30일은 못 읽음(짐작), 3자리 숫자 앞의 / 날짜는 안 읽음
        let d = goal("이번 주 금요일 19:30 을지로 골목");
        assert_eq!(wall(d.start), "3/26 19:30");
        assert_eq!(d.location, "을지로");
        let d = goal("2월 30일 낮 2시 선유도공원에서");
        assert!(d.guessed.contains(&"date"));
        assert_eq!(nd(d.start).hour(), 14);
        assert_eq!(d.location, "선유도공원");
        assert_eq!(slash_date("123/4 5/6"), Some(("5/6".into(), "5".into(), "6".into())));
        assert_eq!(slash_date("1/234"), None);
        assert_eq!(colon_time("23:30"), Some(("23:30".into(), 23, 30)));
        assert_eq!(colon_time("123:45"), None);
        assert_eq!(strip_particle("강에"), "강에");
        assert_eq!(strip_particle("한강에서의"), "한강");
    }

    #[test]
    fn recruit_end_near() {
        // 내일 새벽 모임은 오늘 밤 21시, 오늘 저녁 모임은 시작 2시간 전
        assert_eq!(default_recruit_end(at(2027, 3, 25, 6, 0), now()), at(2027, 3, 24, 21, 0));
        let tonight = at(2027, 3, 24, 19, 0);
        assert_eq!(default_recruit_end(tonight, now()), tonight - 2 * HOUR);
        assert!(default_recruit_end(at(2027, 3, 24, 11, 30), now()) > now());
    }

    #[test]
    fn flags_round_trip() {
        let f = Flags { recruit_again: true, day_before: false, paused: true, finished: false, skipped: vec![Step::Wrap, Step::Next] };
        assert_eq!(decode_flags(Some(encode_flags(&f))), f);
        assert!(decode_flags(None).skipped.is_empty());
    }

    fn base() -> Facts {
        let n = |y, mo, d, h| NaiveDate::from_ymd_opt(y, mo, d).unwrap().and_hms_opt(h, 0, 0).unwrap();
        Facts {
            g: G {
                id: 1,
                title: "한강 야경 출사".into(),
                category: None,
                status: "RECRUITING".into(),
                location: "한강".into(),
                location_intro: Some("반포대교 남단 분수대 앞".into()),
                start_date_time: n(2027, 4, 3, 19),
                end_date_time: n(2027, 4, 3, 21),
                recruitment_end_date_time: n(2027, 4, 2, 21),
                fee: None,
                shoot_theme: Some("야경".into()),
                preparation_note: Some("삼각대".into()),
                description: None,
                detail_description: None,
                max_participants: 6,
                min_participants: None,
                created_by: 1,
            },
            participants: 2,
            waiting: 0,
        }
    }

    fn flags() -> Flags {
        Flags { recruit_again: true, day_before: false, paused: false, finished: false, skipped: Vec::new() }
    }

    fn states(f: &Facts, t: i64, rec: &Records, fl: &Flags) -> HashMap<&'static str, St> {
        agent_steps(f, fl, rec, t).into_iter().map(|s| (s.key, s.state)).collect()
    }

    #[test]
    fn steps_right_after() {
        let s = states(&base(), now(), &Records::default(), &flags());
        assert_eq!(s["OPEN"], St::Done);
        assert_eq!(s["FIRST_NUDGE"], St::Confirm);
        assert_eq!(s["RECRUIT_AGAIN"], St::Later);
        assert_eq!(s["ANSWER"], St::Ongoing);
        assert_eq!(s["CLOSE"], St::Later);
        assert_eq!(s["DAY_BEFORE"], St::Later);
        assert_eq!(s["WRAP"], St::Later);
        assert_eq!(s["NEXT"], St::Later);
    }

    #[test]
    fn steps_recruit_again() {
        let t = at(2027, 4, 1, 12, 0);
        let nudged = Records { nudge_at: Some(now()), ..Default::default() };
        assert_eq!(states(&base(), t, &nudged, &flags())["RECRUIT_AGAIN"], St::Due);
        let mut full = base();
        full.participants = 6;
        assert_eq!(states(&full, t, &Records::default(), &flags())["RECRUIT_AGAIN"], St::Passed);
        let ask = Flags { recruit_again: false, ..flags() };
        assert_eq!(states(&base(), t, &Records::default(), &ask)["RECRUIT_AGAIN"], St::Confirm);
    }

    #[test]
    fn steps_day_before() {
        let t = at(2027, 4, 2, 20, 0);
        let mut f = base();
        f.g.status = "SCHEDULED".into();
        assert_eq!(states(&f, t, &Records::default(), &flags())["DAY_BEFORE"], St::Confirm);
        assert_eq!(states(&f, t, &Records::default(), &Flags { day_before: true, ..flags() })["DAY_BEFORE"], St::Due);
        let sent = Records { day_reminder_sent: true, ..Default::default() };
        assert_eq!(states(&f, t, &sent, &flags())["DAY_BEFORE"], St::Passed);
        f.participants = 0;
        assert_eq!(states(&f, t, &Records::default(), &flags())["DAY_BEFORE"], St::Passed);
    }

    #[test]
    fn steps_after_end() {
        let mut f = base();
        f.g.status = "ENDED".into();
        let s = states(&f, at(2027, 4, 3, 22, 0), &Records::default(), &flags());
        assert_eq!((s["WRAP"], s["NEXT"]), (St::Confirm, St::Confirm));
        let skip = Flags { skipped: vec![Step::Next], ..flags() };
        let steps = agent_steps(&f, &skip, &Records::default(), at(2027, 4, 4, 10, 0));
        assert!(agent_finished(&steps));
        assert!(steps.iter().all(|s| s.key != "ANSWER"));
    }

    #[test]
    fn steps_done_record() {
        let rec = Records { done: HashMap::from([(1, now())]), ..Default::default() };
        assert_eq!(states(&base(), now(), &rec, &flags())["FIRST_NUDGE"], St::Done);
    }

    #[test]
    fn guard() {
        let day = at(2027, 4, 2, 12, 0);
        assert_eq!(agent_guard(true, day, Some("ACTIVE"), 10, false), None);
        let night = at(2027, 4, 2, 23, 0);
        assert!(agent_guard(true, night, Some("ACTIVE"), 10, false).unwrap().starts_with("HOLD"));
        assert_eq!(agent_guard(false, night, Some("ACTIVE"), 10, false), None);
        assert!(agent_guard(true, day, Some("SUSPENDED"), 10, false).unwrap().contains("멈췄"));
        assert!(agent_guard(true, day, Some("ACTIVE"), 10, true).unwrap().contains("멈춰"));
        assert!(agent_guard(true, day, Some("ACTIVE"), 201, false).unwrap().contains("200명"));
        assert_eq!(agent_guard(true, day, Some("ACTIVE"), 0, false).as_deref(), Some(NO_ONE));
    }

    #[test]
    fn messages() {
        let mut long = base();
        long.g.title = "가".repeat(290);
        for m in [recruit_again_message(&base(), Some("하늘")), day_before_message(&base()), recruit_again_message(&long, None)] {
            assert!(m.ends_with(BY_HAPPY));
            assert!(ai::len16(&m) <= 300);
        }
        assert!(recruit_again_message(&base(), Some("하늘")).contains("자리가 4개"));
        assert!(day_before_message(&base()).contains("준비물: 삼각대"));
        let q = question_message("모임", &format!("주차{}", "요".repeat(200)));
        assert!(ai::len16(&q) <= 300);
        assert!(q.contains("참여자 질문"));
    }
}
