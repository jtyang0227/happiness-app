//! 핀 답장 초안(2026-12-24) — 새 문의·예약 요청에 보낼 답장을 규칙으로만 만든다.
//! 모델을 부르지 않는다(문의 본문·예약 메모·이름은 서버 밖으로 보내지 않는다). 저장도 발송도 하지 않는다 — 고쳐서 보내는 건 회원.
//! 핀이 모르는 것은 지어내지 않고 "[… 적어 주세요]" 칸으로 남긴다.

use axum::Router;
use axum::extract::State;
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::get;
use chrono::{Datelike, Duration, NaiveDate};
use regex::Regex;
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use super::booking::{find_av, parse_time_slots, parse_weekdays};
use super::gathering_helper::frontend_base;
use super::{Path, db, query, reply};
use crate::AppState;
use crate::auth::{self, parse_id};
use crate::error::{AppError, AppResult};
use crate::response::json_response;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/inquiry/{id}/reply-draft", get(inquiry_draft))
        .route("/api/booking/{key}/reply-draft", get(booking_draft))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

// ---------- 날짜 읽기 ----------

/// 해가 안 적힌 월·일 → 오늘부터 가장 가까운 날
fn upcoming(month: u32, day: u32, today: NaiveDate) -> Option<NaiveDate> {
    // 2월 29일처럼 몇 해 뒤에야 있는 날은 1년 안에 없으면 버린다
    (0..=1).filter_map(|n| NaiveDate::from_ymd_opt(today.year() + n, month, day)).find(|d| *d >= today)
}

/// 글에서 날짜 — 최대 3개, 적힌 순서. `slash`는 "2/13"도 날짜로 볼지(날짜 칸에서만)
fn read_dates(text: &str, slash: bool, today: NaiveDate) -> Vec<NaiveDate> {
    static RE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?P<y>20\d{2})\s*(?:년|[-./])\s*(?P<ym>\d{1,2})\s*(?:월|[-./])\s*(?P<yd>\d{1,2})|(?P<m>\d{1,2})\s*월\s*(?P<d>\d{1,2})\s*(?:일|[~,])|(?P<sm>\d{1,2})/(?P<sd>\d{1,2})|(?P<only>\d{1,2})\s*일",
        )
        .unwrap()
    });
    let mut out: Vec<NaiveDate> = Vec::new();
    // 바로 앞에 읽은 날짜와 그 끝 — "13일이나 14일"의 14일은 앞 달을 따른다
    let mut last: Option<(NaiveDate, usize)> = None;
    for c in RE.captures_iter(text) {
        let whole = c.get(0).unwrap();
        // "3일간"·"3일 동안"은 날짜가 아니라 길이
        let after = text[whole.end()..].trim_start();
        if after.starts_with("동안") || text[whole.end()..].starts_with('간') {
            continue;
        }
        let n = |k: &str| c.name(k).and_then(|m| m.as_str().parse::<u32>().ok());
        let date = if let (Some(y), Some(m), Some(d)) = (n("y"), n("ym"), n("yd")) {
            NaiveDate::from_ymd_opt(y as i32, m, d)
        } else if let (Some(m), Some(d)) = (n("m"), n("d")) {
            upcoming(m, d, today)
        } else if let (Some(m), Some(d)) = (n("sm"), n("sd")) {
            if slash { upcoming(m, d, today) } else { None }
        } else if let (Some(d), Some((prev, end))) = (n("only"), last) {
            let gap = &text[end..whole.start()];
            let close = gap.chars().count() <= 6 && !gap.contains('박') && !gap.contains('.') && !gap.contains('\n');
            if close { NaiveDate::from_ymd_opt(prev.year(), prev.month(), d) } else { None }
        } else {
            None
        };
        let Some(date) = date else { continue };
        last = Some((date, whole.end()));
        if !out.contains(&date) {
            out.push(date);
        }
        if out.len() == 3 {
            break;
        }
    }
    out
}

/// 날짜는 없고 달만 있을 때 — "2월 중순" → 그 달
fn read_month(text: &str, today: NaiveDate) -> Option<(i32, u32)> {
    static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(\d{1,2})\s*월").unwrap());
    let m: u32 = RE.captures(text)?[1].parse().ok()?;
    if !(1..=12).contains(&m) {
        return None;
    }
    Some((if m >= today.month() { today.year() } else { today.year() + 1 }, m))
}

fn day_text(d: NaiveDate, today: NaiveDate) -> String {
    let w = ["월", "화", "수", "목", "금", "토", "일"][d.weekday().num_days_from_monday() as usize];
    let year = if (d - today).num_days() > 300 { format!("{}년 ", d.year()) } else { String::new() };
    format!("{year}{}월 {}일({w})", d.month(), d.day())
}

fn days_text(days: &[NaiveDate], today: NaiveDate) -> String {
    days.iter().map(|d| day_text(*d, today)).collect::<Vec<_>>().join(", ")
}

// ---------- 예약 달력 ----------

struct Cal {
    today: NaiveDate,
    /// 가용 시간을 저장한 적이 있나 — 없으면 "비어 있다"고 말하지 않는다
    set: bool,
    /// 예약을 받는 중인가
    open: bool,
    weekdays: HashSet<i64>,
    slots: Vec<String>,
    blocked: HashSet<NaiveDate>,
    /// 오늘부터의 예약 (id, 날짜, 시간, 상태)
    rows: Vec<(i64, NaiveDate, Option<String>, Option<String>)>,
}

#[derive(Debug, PartialEq, Clone, Copy)]
enum Day {
    Free,
    Taken,
    Past,
    /// 가용 시간을 정하지 않아 알 수 없음
    Unknown,
}

fn holds(status: &Option<String>) -> bool {
    matches!(status.as_deref(), Some("CONFIRMED" | "REQUESTED"))
}

impl Cal {
    /// 그 날 아직 고를 수 있는 시간. 거절·취소한 예약의 시간도 예약 신청에서는 막히므로 뺀다
    fn free_slots(&self, d: NaiveDate) -> Vec<String> {
        let used: Vec<&str> = self.rows.iter().filter(|r| r.1 == d).filter_map(|r| r.2.as_deref()).collect();
        self.slots.iter().filter(|s| !used.contains(&s.as_str())).cloned().collect()
    }

    fn day(&self, d: NaiveDate) -> Day {
        if d < self.today {
            return Day::Past;
        }
        let held = self.rows.iter().filter(|r| r.1 == d && holds(&r.3)).count();
        if self.blocked.contains(&d) {
            return Day::Taken;
        }
        if !self.set || !self.open {
            return if held > 0 { Day::Taken } else { Day::Unknown };
        }
        let weekday = d.weekday().number_from_monday() as i64;
        if self.weekdays.contains(&weekday) && held < self.slots.len() && !self.free_slots(d).is_empty() { Day::Free } else { Day::Taken }
    }

    fn free_in(&self, from: NaiveDate, to: NaiveDate) -> Vec<NaiveDate> {
        from.iter_days().take_while(|d| *d <= to).filter(|d| self.day(*d) == Day::Free).collect()
    }

    /// 그 날에서 3주 안의 빈 날 — 가까운 순 3개를 날짜순으로
    fn near(&self, d: NaiveDate) -> Vec<NaiveDate> {
        let mut days = self.free_in(d - Duration::days(21), d + Duration::days(21));
        days.retain(|x| *x != d);
        days.sort_by_key(|x| ((*x - d).num_days().abs(), *x));
        days.truncate(3);
        days.sort();
        days
    }
}

async fn calendar(db: &sqlx::PgPool, member_id: i64) -> AppResult<Cal> {
    let today = crate::time::wall_clock_now().date();
    let av = find_av(db, member_id).await?;
    let blocked: Vec<NaiveDate> = sqlx::query_scalar("SELECT blocked_date FROM booking_blocked_dates WHERE member_id = $1 AND blocked_date >= $2")
        .bind(member_id)
        .bind(today)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    let rows = sqlx::query_as("SELECT id, shoot_date, shoot_time, status FROM bookings WHERE member_id = $1 AND shoot_date >= $2 ORDER BY id")
        .bind(member_id)
        .bind(today)
        .fetch_all(db)
        .await
        .map_err(sql_err)?;
    Ok(Cal {
        today,
        set: av.is_some(),
        open: av.as_ref().is_none_or(|a| a.is_active),
        weekdays: parse_weekdays(av.as_ref().and_then(|a| a.weekdays.as_deref())),
        slots: parse_time_slots(av.as_ref().and_then(|a| a.time_slots.as_deref())),
        blocked: blocked.into_iter().collect(),
        rows,
    })
}

// ---------- 돈 ----------

fn won(n: i64) -> String {
    if n >= 10_000 && n % 10_000 == 0 {
        return format!("{}만 원", comma(n / 10_000));
    }
    format!("{}원", comma(n))
}

fn comma(n: i64) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(c);
    }
    out
}

/// "70만 원"·"50~70만원"·"700,000원" → 가장 큰 금액(원). 단위가 없으면 1만 이상만 원으로 본다
fn read_budget(text: &str) -> Option<i64> {
    static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(\d[\d,]*)\s*(백만|만|원)?").unwrap());
    RE.captures_iter(text)
        .filter_map(|c| {
            let n: i64 = c[1].replace(',', "").parse().ok()?;
            let v = match c.get(2).map(|m| m.as_str()) {
                Some("백만") => n.checked_mul(1_000_000)?,
                Some("만") => n.checked_mul(10_000)?,
                _ => n,
            };
            (10_000..=1_000_000_000).contains(&v).then_some(v)
        })
        .max()
}

#[derive(sqlx::FromRow, Clone, Debug, PartialEq)]
struct Package {
    name: String,
    price: Option<i32>,
    price_label: Option<String>,
}

/// 문의 폼의 촬영 종류 → 가격표 이름에서 찾을 말
const TYPE_WORDS: [(&str, &[&str]); 6] = [
    ("결혼식", &["웨딩", "결혼", "본식"]),
    ("제품촬영", &["제품", "상업"]),
    ("인물/프로필", &["프로필", "인물"]),
    ("풍경", &["풍경"]),
    ("행사/이벤트", &["행사", "이벤트"]),
    ("가족", &["가족", "돌잔치"]),
];

/// 이 문의에 말해도 되는 가격 — 종류가 맞는 것 먼저, 없으면 종류를 말하지 않는 것만(제품 문의에 웨딩 가격을 권하지 않는다)
fn fitting(packages: &[Package], shoot_type: Option<&str>) -> Vec<Package> {
    let has = |p: &Package, words: &[&str]| words.iter().any(|w| p.name.contains(w));
    if let Some((_, words)) = TYPE_WORDS.iter().find(|t| Some(t.0) == shoot_type) {
        let same: Vec<Package> = packages.iter().filter(|p| has(p, words)).cloned().collect();
        if !same.is_empty() {
            return same;
        }
    }
    packages.iter().filter(|p| !TYPE_WORDS.iter().any(|t| has(p, t.1))).cloned().collect()
}

fn price_text(p: &Package) -> String {
    match (p.price, p.price_label.as_deref().map(str::trim).filter(|s| !s.is_empty())) {
        (Some(n), _) if n > 0 => format!("{}({}부터)", p.name, won(n as i64)),
        (_, Some(label)) => format!("{}({label})", p.name),
        _ => p.name.clone(),
    }
}

/// 비용 문단과 "핀이 확인한 것" 한 줄. 할 말이 없으면 None
fn price_part(budget: Option<&str>, asked: bool, packages: &[Package]) -> (Option<String>, Option<String>) {
    let budget = budget.map(str::trim).filter(|s| !s.is_empty());
    let max = budget.and_then(read_budget);
    let mut priced: Vec<&Package> = packages.iter().filter(|p| p.price.is_some_and(|n| n > 0)).collect();
    priced.sort_by_key(|p| p.price);
    if let (Some(max), Some(cheapest)) = (max, priced.first()) {
        return match priced.iter().rev().find(|p| p.price.unwrap() as i64 <= max) {
            Some(p) => (
                Some(format!("말씀해 주신 예산이면 {} 패키지가 맞을 것 같아요.", price_text(p))),
                Some(format!("예산 {} 안의 패키지: {}", won(max), price_text(p))),
            ),
            None => (
                Some(format!("촬영 비용은 {}부터예요({}). [예산에 맞출 수 있는지 적어 주세요]", won(cheapest.price.unwrap() as i64), cheapest.name)),
                Some(format!("예산 {}보다 가격표가 높아요. 가장 낮은 금액은 {}이에요.", won(max), won(cheapest.price.unwrap() as i64))),
            ),
        };
    }
    if budget.is_none() && !asked {
        return (None, None);
    }
    if packages.is_empty() {
        let fact = if budget.is_some() { "이 촬영에 맞는 가격표가 없어 예산과 비교하지 못했어요." } else { "이 촬영에 맞는 가격표가 없어요." };
        return (Some("촬영 비용은 [비용을 적어 주세요]".into()), Some(fact.into()));
    }
    let list: Vec<String> = packages.iter().take(3).map(price_text).collect();
    (Some(format!("촬영 비용은 이래요.\n{}", list.iter().map(|l| format!("- {l}")).collect::<Vec<_>>().join("\n"))), Some(format!("가격표에서 {}개를 넣었어요.", list.len())))
}

// ---------- 물어본 것 ----------

const TOPICS: [(&str, &[&str]); 9] = [
    ("원본 파일", &["원본"]),
    ("사진 장수", &["몇 장", "몇장", "장수"]),
    ("보정", &["보정"]),
    ("사진 받는 날", &["언제 받", "얼마나 걸", "납품", "받아볼 수", "받아 볼 수"]),
    ("촬영 장소", &["장소", "어디서", "출장", "스튜디오"]),
    ("예약금", &["예약금", "계약금"]),
    ("취소·환불", &["취소", "환불"]),
    ("헤어·메이크업·의상", &["헤어", "메이크업", "의상", "드레스"]),
    ("촬영 시간", &["몇 시간", "소요"]),
];
const PRICE_WORDS: [&str; 6] = ["비용", "가격", "얼마", "견적", "금액", "예산"];
const DATE_WORDS: [&str; 5] = ["가능한 날", "일정", "날짜", "예약 가능", "촬영 가능"];

struct Asked {
    price: bool,
    topics: Vec<&'static str>,
    /// 핀이 무슨 질문인지 모르는 문장
    others: Vec<String>,
}

fn read_questions(message: &str) -> Asked {
    static SENTENCE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[^.!?\n]+[.!?]*").unwrap());
    static ASKING: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\?|(나요|까요|가요|은지|는지|한지|궁금|알려|문의드|어떻게 되)").unwrap());
    let mut asked = Asked { price: false, topics: Vec::new(), others: Vec::new() };
    for s in SENTENCE.find_iter(message) {
        let s = s.as_str().trim();
        if !ASKING.is_match(s) {
            continue;
        }
        let mut known = false;
        // "얼마나 걸리나요"의 "얼마"는 값이 아니다
        if PRICE_WORDS.iter().any(|w| s.replace("얼마나", "").contains(w)) {
            asked.price = true;
            known = true;
        }
        for (name, words) in TOPICS {
            if words.iter().any(|w| s.contains(w)) {
                known = true;
                if !asked.topics.contains(&name) {
                    asked.topics.push(name);
                }
            }
        }
        known |= DATE_WORDS.iter().any(|w| s.contains(w)) || (s.contains("가능") && !read_dates(s, false, NaiveDate::from_ymd_opt(2024, 1, 1).unwrap()).is_empty());
        if !known && s.chars().count() >= 5 && asked.others.len() < 3 {
            let short: String = s.chars().take(40).collect();
            // 대괄호는 "적어 주세요" 칸 표시라 손님 글에서는 뺀다
            asked.others.push(short.replace(['[', ']'], ""));
        }
    }
    asked
}

// ---------- 문의 답장 ----------

struct Inquiry<'a> {
    me: &'a str,
    name: &'a str,
    shoot_type: Option<&'a str>,
    shoot_date: Option<&'a str>,
    budget: Option<&'a str>,
    message: &'a str,
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn fact(label: &str, text: impl Into<String>) -> Value {
    json!({ "label": label, "text": text.into() })
}

/// 날짜 문단과 확인한 것
fn date_part(q: &Inquiry, cal: &Cal) -> (String, String) {
    let today = cal.today;
    let field = q.shoot_date.unwrap_or("");
    let mut dates = read_dates(field, true, today);
    if dates.is_empty() {
        dates = read_dates(q.message, false, today);
    }
    dates.retain(|d| cal.day(*d) != Day::Past);
    if dates.is_empty() {
        let month = read_month(field, today).or_else(|| read_month(q.message, today));
        let (from, to) = match month {
            Some((y, m)) => {
                let first = NaiveDate::from_ymd_opt(y, m, 1).unwrap();
                (first.max(today + Duration::days(1)), first + chrono::Months::new(1) - Duration::days(1))
            }
            None => (today + Duration::days(1), today + Duration::days(45)),
        };
        let free: Vec<NaiveDate> = cal.free_in(from, to).into_iter().take(3).collect();
        let when = month.map_or("가까운 날 중에는".to_string(), |(_, m)| format!("{m}월에는"));
        return if free.is_empty() {
            ("원하시는 촬영 날짜를 알려 주시면 일정을 확인해 볼게요.".into(), "문의에서 정확한 날짜를 찾지 못했어요.".into())
        } else {
            (
                format!("원하시는 촬영 날짜를 알려 주시겠어요? {when} {}이 비어 있어요.", days_text(&free, today)),
                format!("정확한 날짜가 없어요. {when} {}이 비어 있어요.", days_text(&free, today)),
            )
        };
    }
    let of = |k: Day| dates.iter().copied().filter(|d| cal.day(*d) == k).collect::<Vec<_>>();
    let (free, taken, unknown) = (of(Day::Free), of(Day::Taken), of(Day::Unknown));
    let mut text: Vec<String> = Vec::new();
    let mut facts: Vec<String> = Vec::new();
    if !taken.is_empty() {
        text.push(format!("아쉽지만 {}은 촬영이 어려워요.", days_text(&taken, today)));
        facts.push(format!("{}은 예약을 받을 수 없는 날이에요.", days_text(&taken, today)));
    }
    if !free.is_empty() {
        let slots = if free.len() == 1 { cal.free_slots(free[0]) } else { Vec::new() };
        let hours = if slots.is_empty() { String::new() } else { format!(" 시간은 {} 중에 고르실 수 있어요.", slots.join(", ")) };
        text.push(format!("{}은 지금 예약이 비어 있어요.{hours}", days_text(&free, today)));
        facts.push(format!("{}은 비어 있어요.", days_text(&free, today)));
    }
    if !unknown.is_empty() {
        text.push(format!("{}은 [촬영할 수 있는지 적어 주세요]", days_text(&unknown, today)));
        let why = if cal.set { "예약 받기가 꺼져 있어" } else { "가용 시간을 정하지 않아" };
        facts.push(format!("{}에 잡힌 예약은 없어요. {why} 가능한 날인지는 확인하지 못했어요.", days_text(&unknown, today)));
    }
    if free.is_empty() && unknown.is_empty() {
        let mut near = cal.near(taken[0]);
        near.retain(|d| !taken.contains(d));
        if near.is_empty() {
            text.push("대신 [가능한 날짜를 적어 주세요]".into());
            if cal.set && cal.open {
                facts.push("앞뒤 3주 안에 빈 날이 없어요.".into());
            }
        } else {
            text.push(format!("가까운 날로는 {}이 비어 있어요.", days_text(&near, today)));
            facts.push(format!("가까운 빈 날은 {}이에요.", days_text(&near, today)));
        }
    }
    (text.join(" "), facts.join(" "))
}

fn compose_inquiry(q: &Inquiry, cal: &Cal, packages: &[Package], link: Option<&str>) -> (String, Vec<Value>) {
    let asked = read_questions(q.message);
    let mut paragraphs = vec![format!("안녕하세요, {}님. {}입니다.\n촬영 문의 주셔서 감사해요.", one_line(q.name), one_line(q.me))];
    let mut facts = Vec::new();

    let (text, f) = date_part(q, cal);
    paragraphs.push(text);
    facts.push(fact("날짜", f));

    let (text, f) = price_part(q.budget, asked.price, &fitting(packages, q.shoot_type));
    paragraphs.extend(text);
    facts.extend(f.map(|f| fact("비용", f)));

    let mut answers: Vec<String> = asked.topics.iter().map(|t| format!("- {t}: [답을 적어 주세요]")).collect();
    answers.extend(asked.others.iter().map(|s| format!("- \"{s}\": [답을 적어 주세요]")));
    if !answers.is_empty() {
        paragraphs.push(format!("물어보신 내용도 말씀드릴게요.\n{}", answers.join("\n")));
        let names: Vec<String> = asked.topics.iter().map(|t| t.to_string()).chain(asked.others.iter().map(|s| format!("\"{s}\""))).collect();
        facts.push(fact("질문", format!("{}. 답은 직접 적어 주세요.", names.join(", "))));
    }
    if let Some(link) = link {
        paragraphs.push(format!("아래 주소에서 날짜와 시간을 바로 고르실 수도 있어요.\n{link}"));
    }
    paragraphs.push("궁금한 점이 더 있으면 편하게 알려 주세요.".into());
    (paragraphs.join("\n\n"), facts)
}

/// 문의 폼의 촬영 종류 → 예약 화면 코드 (웹 constants/shootTypes.ts BOOKING_CODE_BY_SHOOT_TYPE과 같게)
fn booking_code(shoot_type: Option<&str>) -> Option<&'static str> {
    match shoot_type? {
        "결혼식" => Some("WEDDING"),
        "인물/프로필" => Some("PROFILE"),
        "제품촬영" => Some("COMMERCIAL"),
        _ => None,
    }
}

async fn guard(st: &AppState, member_id: i64) -> AppResult<()> {
    if st.limits.allow(&format!("reply-draft:{member_id}"), 60, 600).await {
        return Ok(());
    }
    Err(AppError::status(429, "답장 초안은 10분에 60번까지 만들 수 있어요. 잠시 후 다시 열어 주세요."))
}

async fn me(db: &sqlx::PgPool, member_id: i64) -> AppResult<(String, Option<String>)> {
    sqlx::query_as("SELECT name, profile_name FROM members WHERE id = $1").bind(member_id).fetch_one(db).await.map_err(sql_err)
}

#[derive(sqlx::FromRow)]
struct InquiryRow {
    receiver_member_id: i64,
    sender_name: String,
    sender_email: String,
    shoot_type: Option<String>,
    shoot_date: Option<String>,
    budget: Option<String>,
    message: String,
}

async fn inquiry_draft(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        guard(&st, user.id).await?;
        let row: Option<InquiryRow> =
            sqlx::query_as("SELECT receiver_member_id, sender_name, sender_email, shoot_type, shoot_date, budget, message FROM inquiries WHERE id = $1")
                .bind(id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
        // 받은 사람만 — 관리자도 남의 답장은 쓰지 않는다. 없는 것과 남의 것을 구분해 주지 않는다
        let row = row.filter(|r| r.receiver_member_id == user.id).ok_or_else(|| AppError::status(404, "문의를 찾을 수 없어요."))?;
        let (name, profile) = me(db, user.id).await?;
        let cal = calendar(db, user.id).await?;
        let packages: Vec<Package> =
            sqlx::query_as("SELECT name, price, price_label FROM pricing_packages WHERE member_id = $1 AND active ORDER BY display_order, id LIMIT 30")
                .bind(user.id)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
        let link = profile.filter(|_| cal.open).map(|p| {
            let code = booking_code(row.shoot_type.as_deref()).map_or(String::new(), |c| format!("?shootType={c}"));
            format!("{}/booking/{p}{code}", frontend_base(&st))
        });
        let q = Inquiry {
            me: &name,
            name: &row.sender_name,
            shoot_type: row.shoot_type.as_deref(),
            shoot_date: row.shoot_date.as_deref(),
            budget: row.budget.as_deref(),
            message: &row.message,
        };
        let (body, facts) = compose_inquiry(&q, &cal, &packages, link.as_deref());
        tracing::info!("[REPLY-DRAFT] 문의 id={id} by={}", user.id);
        Ok(json_response(
            200,
            &json!({ "to": row.sender_email, "subject": format!("[촬영 문의 답장] {}", one_line(&name)), "body": body, "facts": facts, "kind": Value::Null, "kinds": [] }),
        ))
    }
    .await)
}

// ---------- 예약 답장 ----------

const CONFIRMED: (&str, &str) = ("CONFIRMED", "확정 안내");
const OTHER_DATE: (&str, &str) = ("OTHER_DATE", "다른 날 제안");
const DECLINE: (&str, &str) = ("DECLINE", "거절 인사");

/// 지금 상태에서 보낼 수 있는 답장 — 확정 전에는 "확정됐어요"를 내지 않는다
fn kinds_of(status: Option<&str>) -> &'static [(&'static str, &'static str)] {
    match status {
        Some("CONFIRMED") => &[CONFIRMED],
        Some("REQUESTED") | None => &[OTHER_DATE, DECLINE],
        Some("REJECTED") => &[DECLINE, OTHER_DATE],
        _ => &[],
    }
}

#[derive(sqlx::FromRow)]
struct BookingRow {
    id: i64,
    client_name: String,
    client_email: Option<String>,
    shoot_date: NaiveDate,
    shoot_time: Option<String>,
    shoot_type: Option<String>,
    status: Option<String>,
    deposit_amount: Option<i32>,
    deposit_status: Option<String>,
}

fn type_label(code: Option<&str>) -> String {
    let label = match code {
        Some("WEDDING") => "웨딩 ",
        Some("SNAP") => "스냅 ",
        Some("PROFILE") => "프로필 ",
        Some("MATERNITY") => "만삭 ",
        Some("NEWBORN") => "신생아 ",
        Some("COMMERCIAL") => "상업 ",
        _ => "",
    };
    format!("{label}촬영")
}

fn compose_booking(b: &BookingRow, me: &str, kind: &str, cal: &Cal, link: Option<&str>) -> (String, Vec<Value>) {
    let today = cal.today;
    let day = day_text(b.shoot_date, today);
    let time = b.shoot_time.as_deref().map(str::trim).filter(|t| !t.is_empty()).map_or(String::new(), |t| format!(" {t}"));
    let what = type_label(b.shoot_type.as_deref());
    let hello = format!("안녕하세요, {}님. {}입니다.", one_line(&b.client_name), one_line(me));
    let mut p = vec![hello];
    let mut facts = vec![fact("요청", format!("{day}{time} {what}"))];
    match kind {
        "CONFIRMED" => {
            p.push(format!("{day}{time} {what} 예약이 확정됐어요."));
            p.push("촬영 장소: [장소를 적어 주세요]".into());
            if b.deposit_status.as_deref() != Some("RECEIVED")
                && let Some(n) = b.deposit_amount.filter(|n| *n > 0)
            {
                p.push(format!("계약금은 {}이에요. [입금 방법을 적어 주세요]", won(n as i64)));
                facts.push(fact("계약금", format!("{}, 아직 받지 않았다고 되어 있어요.", won(n as i64))));
            }
            p.push("궁금한 점이 있으면 편하게 알려 주세요. 그날 뵐게요.".into());
        }
        "OTHER_DATE" => {
            p.push(format!("{day}{time} {what} 예약을 요청해 주셔서 감사해요."));
            let near = if b.shoot_date >= today { cal.near(b.shoot_date) } else { cal.free_in(today + Duration::days(1), today + Duration::days(45)).into_iter().take(3).collect() };
            if near.is_empty() {
                p.push("아쉽지만 그날은 촬영이 어려워요. 대신 [가능한 날짜를 적어 주세요]".into());
                let why = if !cal.set {
                    "가용 시간을 정하지 않아 빈 날을 찾지 못했어요."
                } else if !cal.open {
                    "예약 받기가 꺼져 있어 빈 날을 찾지 못했어요."
                } else {
                    "앞뒤 3주 안에 빈 날이 없어요."
                };
                facts.push(fact("날짜", why));
            } else {
                let list = near
                    .iter()
                    .map(|d| format!("- {} {}", day_text(*d, today), cal.free_slots(*d).join(", ")))
                    .collect::<Vec<_>>()
                    .join("\n");
                p.push(format!("아쉽지만 그날은 촬영이 어려워요. 가까운 날로는 이때가 비어 있어요.\n{list}"));
                facts.push(fact("날짜", format!("가까운 빈 날은 {}이에요.", days_text(&near, today))));
            }
            match link {
                Some(l) => p.push(format!("괜찮은 날이 있으면 답장을 주시거나, 아래 주소에서 바로 골라 주세요.\n{l}")),
                None => p.push("괜찮은 날이 있으면 답장을 주세요.".into()),
            }
        }
        _ => {
            p.push(format!("{day}{time} {what} 예약을 요청해 주셔서 감사해요."));
            p.push("아쉽지만 이번에는 촬영을 맡기 어려울 것 같아요.".into());
            p.push("다음에 좋은 기회로 뵐 수 있으면 좋겠어요. 감사합니다.".into());
        }
    }
    // 같은 날 다른 예약 — 확정할지 거절할지 정할 때 본다
    let mut same: HashMap<&str, usize> = HashMap::new();
    for r in cal.rows.iter().filter(|r| r.0 != b.id && r.1 == b.shoot_date && holds(&r.3)) {
        *same.entry(r.3.as_deref().unwrap_or("")).or_default() += 1;
    }
    if !same.is_empty() && kind != "CONFIRMED" {
        let parts: Vec<String> =
            [("CONFIRMED", "확정"), ("REQUESTED", "대기")].iter().filter_map(|(k, l)| same.get(k).map(|n| format!("{l} {n}건"))).collect();
        facts.push(fact("같은 날", format!("다른 예약 {}이 있어요.", parts.join(", "))));
    }
    (p.join("\n\n"), facts)
}

async fn booking_draft(State(st): State<AppState>, Path(raw_id): Path<String>, uri: Uri, headers: HeaderMap) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = parse_id(&raw_id)?;
        let db = db(&st)?;
        guard(&st, user.id).await?;
        let b: Option<BookingRow> = sqlx::query_as(
            "SELECT id, client_name, client_email, shoot_date, shoot_time, shoot_type, status, deposit_amount, deposit_status FROM bookings WHERE id = $1 AND member_id = $2",
        )
        .bind(id)
        .bind(user.id)
        .fetch_optional(db)
        .await
        .map_err(sql_err)?;
        let b = b.ok_or_else(|| AppError::status(404, "예약을 찾을 수 없어요."))?;
        let kinds = kinds_of(b.status.as_deref());
        let Some(first) = kinds.first() else { return Err(AppError::status(400, "취소된 예약에는 답장 초안이 없어요.")) };
        let kind = match query(&uri, "kind").filter(|k| !k.is_empty()) {
            None => first.0,
            // 확정 전 "확정 안내"처럼 지금 상태와 안 맞는 답장은 만들지 않는다
            Some(k) => kinds.iter().find(|x| x.0 == k).map(|x| x.0).ok_or_else(|| AppError::status(400, "지금 상태에서는 만들 수 없는 답장이에요."))?,
        };
        let (name, profile) = me(db, user.id).await?;
        let cal = calendar(db, user.id).await?;
        let link = profile.filter(|_| cal.open).map(|p| {
            let code = b.shoot_type.as_deref().filter(|c| !type_label(Some(c)).starts_with("촬영")).map_or(String::new(), |c| format!("?shootType={c}"));
            format!("{}/booking/{p}{code}", frontend_base(&st))
        });
        let (body, facts) = compose_booking(&b, &name, kind, &cal, link.as_deref());
        tracing::info!("[REPLY-DRAFT] 예약 id={id} kind={kind} by={}", user.id);
        let kinds: Vec<Value> = kinds.iter().map(|k| json!({ "key": k.0, "label": k.1 })).collect();
        let to = b.client_email.as_deref().map(str::trim).filter(|e| !e.is_empty());
        Ok(json_response(
            200,
            &json!({ "to": to, "subject": format!("[촬영 예약] {}", one_line(&name)), "body": body, "facts": facts, "kind": kind, "kinds": kinds }),
        ))
    }
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(y: i32, m: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, day).unwrap()
    }
    const TODAY: (i32, u32, u32) = (2026, 12, 24);
    fn today() -> NaiveDate {
        d(TODAY.0, TODAY.1, TODAY.2)
    }

    #[test]
    fn reads_dates() {
        let r = |s: &str| read_dates(s, true, today());
        assert_eq!(r("2월 13일"), [d(2027, 2, 13)]);
        assert_eq!(r("2027-02-13"), [d(2027, 2, 13)]);
        assert_eq!(r("2027.2.13 오후"), [d(2027, 2, 13)]);
        assert_eq!(r("2027년 2월 13일"), [d(2027, 2, 13)]);
        assert_eq!(r("2/13"), [d(2027, 2, 13)]);
        assert_eq!(r("12월 30일"), [d(2026, 12, 30)]);
        assert_eq!(r("2월 13일이나 14일"), [d(2027, 2, 13), d(2027, 2, 14)]);
        assert_eq!(r("2월 13~15일"), [d(2027, 2, 13), d(2027, 2, 15)]);
        // 날짜가 아닌 것
        for s in ["2월 2주차", "2월 중순", "2월 3일간", "3일 동안", "2월 31일", "", "아무 때나"] {
            assert!(r(s).is_empty(), "{s}");
        }
        assert_eq!(r("2월 13일, 2박 3일"), [d(2027, 2, 13)]);
        assert!(read_dates("사진 1/2 정도 보정", false, today()).is_empty());
        assert_eq!(read_month("2월 중순", today()), Some((2027, 2)));
        assert_eq!(read_month("13월", today()), None);
    }

    #[test]
    fn reads_budget() {
        for (s, n) in [("70만 원", 700_000), ("70만원", 700_000), ("50~70만 원", 700_000), ("700,000원", 700_000), ("1백만원", 1_000_000), ("800000", 800_000)] {
            assert_eq!(read_budget(s), Some(n), "{s}");
        }
        for s in ["협의", "", "70", "99999999999999999999만"] {
            assert_eq!(read_budget(s), None, "{s}");
        }
        assert_eq!(won(700_000), "70만 원");
        assert_eq!(won(12_345_000), "12,345,000원");
        assert_eq!(won(1_255_000), "1,255,000원");
    }

    fn cal() -> Cal {
        // 매일 10:00·14:00, 2/13은 두 건으로 참, 2/12는 쉬는 날
        Cal {
            today: today(),
            set: true,
            open: true,
            weekdays: (1..=7).collect(),
            slots: vec!["10:00".into(), "14:00".into()],
            blocked: [d(2027, 2, 12)].into(),
            rows: vec![
                (1, d(2027, 2, 13), Some("10:00".into()), Some("CONFIRMED".into())),
                (2, d(2027, 2, 13), Some("14:00".into()), Some("REQUESTED".into())),
                (3, d(2027, 2, 14), Some("10:00".into()), Some("CONFIRMED".into())),
            ],
        }
    }

    fn ask<'a>(date: Option<&'a str>, budget: Option<&'a str>, message: &'a str) -> Inquiry<'a> {
        Inquiry { me: "하늘", name: "지수", shoot_type: Some("인물/프로필"), shoot_date: date, budget, message }
    }

    fn pack(name: &str, price: i32) -> Package {
        Package { name: name.into(), price: Some(price), price_label: None }
    }

    #[test]
    fn taken_day_offers_real_free_days() {
        let (body, facts) = compose_inquiry(&ask(Some("2월 13일"), None, "프로필 사진 부탁드려요."), &cal(), &[], None);
        assert!(body.contains("2월 13일(토)은 촬영이 어려워요"), "{body}");
        // 쉬는 날(12일)은 권하지 않는다
        assert!(body.contains("2월 11일(목), 2월 14일(일), 2월 15일(월)이 비어 있어요"), "{body}");
        assert!(!body.contains("비용"), "묻지 않은 비용은 말하지 않는다: {body}");
        assert_eq!(facts.len(), 1);
    }

    #[test]
    fn free_day_lists_open_hours() {
        let (body, _) = compose_inquiry(&ask(Some("2027-02-14"), None, "안녕하세요"), &cal(), &[], Some("http://x/booking/a"));
        assert!(body.contains("2월 14일(일)은 지금 예약이 비어 있어요. 시간은 14:00 중에"), "{body}");
        assert!(body.contains("http://x/booking/a"));
    }

    #[test]
    fn never_claims_free_without_settings() {
        for (set, open) in [(false, true), (true, false)] {
            let c = Cal { set, open, ..cal() };
            let (body, _) = compose_inquiry(&ask(Some("2월 20일"), None, ""), &c, &[], None);
            assert!(!body.contains("비어 있어요"), "{body}");
            assert!(body.contains("[촬영할 수 있는지 적어 주세요]"), "{body}");
            let (body, _) = compose_inquiry(&ask(Some("2월 13일"), None, ""), &c, &[], None);
            assert!(body.contains("촬영이 어려워요") && body.contains("[가능한 날짜를 적어 주세요]"), "{body}");
        }
    }

    #[test]
    fn unclear_date_asks_back() {
        let (body, _) = compose_inquiry(&ask(Some("2월 중"), None, ""), &cal(), &[], None);
        assert!(body.contains("날짜를 알려 주시겠어요? 2월에는 2월 1일(월)"), "{body}");
        // 지난 날짜는 다시 묻는다
        let (body, _) = compose_inquiry(&ask(Some("2025-02-13"), None, ""), &cal(), &[], None);
        assert!(body.contains("날짜를 알려 주시겠어요?"), "{body}");
    }

    #[test]
    fn budget_against_price_list() {
        let list = [pack("프로필 베이직", 600_000), pack("프로필 프리미엄", 1_200_000), pack("웨딩 본식", 500_000)];
        let (t, _) = price_part(Some("70만 원"), false, &fitting(&list, Some("인물/프로필")));
        assert_eq!(t.unwrap(), "말씀해 주신 예산이면 프로필 베이직(60만 원부터) 패키지가 맞을 것 같아요.");
        let (t, f) = price_part(Some("30만 원"), false, &fitting(&list, Some("인물/프로필")));
        assert!(t.unwrap().contains("[예산에 맞출 수 있는지 적어 주세요]"));
        assert!(f.unwrap().contains("가격표가 높아요"));
        // 제품 문의에 프로필·웨딩 가격을 말하지 않는다
        assert!(fitting(&list, Some("제품촬영")).is_empty());
        let (t, _) = price_part(Some("70만 원"), false, &[]);
        assert_eq!(t.unwrap(), "촬영 비용은 [비용을 적어 주세요]");
        assert_eq!(price_part(None, false, &list), (None, None));
    }

    #[test]
    fn finds_questions() {
        let a = read_questions("2월에 찍고 싶어요. 원본 파일도 받을 수 있나요? 비용이 궁금해요. 결과물은 얼마나 걸리나요? 반려견도 같이 가도 될까요?");
        assert!(a.price);
        assert_eq!(a.topics, ["원본 파일", "사진 받는 날"]);
        assert_eq!(a.others, ["반려견도 같이 가도 될까요?"]);
        let a = read_questions("원본은 필요 없어요. 잘 부탁드려요.");
        assert!(!a.price && a.topics.is_empty() && a.others.is_empty());
        let a = read_questions("2월 13일에 촬영 가능한가요?");
        assert!(a.others.is_empty(), "날짜 문단이 답한다");
        assert_eq!(read_questions("[비밀] 어떻게 될까요?").others, ["비밀 어떻게 될까요?"]);
    }

    fn booking(status: &str) -> BookingRow {
        BookingRow {
            id: 2,
            client_name: "서연\n<b>".into(),
            client_email: None,
            shoot_date: d(2027, 2, 13),
            shoot_time: Some("14:00".into()),
            shoot_type: Some("PROFILE".into()),
            status: Some(status.into()),
            deposit_amount: Some(100_000),
            deposit_status: Some("PENDING".into()),
        }
    }

    #[test]
    fn booking_replies_follow_status() {
        let keys = |s: &str| kinds_of(Some(s)).iter().map(|k| k.0).collect::<Vec<_>>();
        assert_eq!(keys("REQUESTED"), ["OTHER_DATE", "DECLINE"]);
        assert_eq!(keys("CONFIRMED"), ["CONFIRMED"]);
        assert!(keys("CANCELLED").is_empty());

        let (body, facts) = compose_booking(&booking("REQUESTED"), "하늘", "OTHER_DATE", &cal(), None);
        assert!(body.contains("- 2월 14일(일) 14:00"), "{body}");
        assert!(!body.contains("2월 12일") && !body.contains("확정"), "{body}");
        assert!(facts.iter().any(|f| f["label"] == "같은 날" && f["text"] == "다른 예약 확정 1건이 있어요."), "{facts:?}");

        let (body, _) = compose_booking(&booking("CONFIRMED"), "하늘", "CONFIRMED", &cal(), None);
        assert!(body.contains("2월 13일(토) 14:00 프로필 촬영 예약이 확정됐어요.") && body.contains("계약금은 10만 원이에요."), "{body}");
        assert!(body.starts_with("안녕하세요, 서연 <b>님."), "이름의 줄바꿈은 편다: {body}");
        let (body, _) = compose_booking(&booking("REQUESTED"), "하늘", "DECLINE", &cal(), None);
        assert!(body.contains("맡기 어려울 것 같아요") && !body.contains('['), "{body}");
    }
}
