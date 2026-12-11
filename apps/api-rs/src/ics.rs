//! TS common/ics.ts — iCalendar(RFC 5545) 파일 만들기(일정 관리 "캘린더에 추가"·구독 주소).
//! 모임·예약·약속 시각은 한국 시간 벽시계로 저장돼 있어(UTC 아님) TZID=Asia/Seoul로 그대로 쓴다 — NaiveDateTime 숫자 그대로.

use chrono::{Datelike, Duration, NaiveDateTime, Timelike};

pub struct IcsEvent {
    pub uid: String,
    pub title: String,
    /// 벽시계 값(한국 시간 숫자)
    pub start: NaiveDateTime,
    pub end: NaiveDateTime,
    pub all_day: bool,
    pub location: Option<String>,
    pub description: Option<String>,
    pub url: Option<String>,
    /// 시간 있는 일정의 알림(분 전). None·0이면 알림 없음
    pub alarm_minutes: Option<i64>,
}

fn date(d: &NaiveDateTime) -> String {
    format!("{}{:02}{:02}", d.year(), d.month(), d.day())
}

fn date_time(d: &NaiveDateTime) -> String {
    format!("{}T{:02}{:02}{:02}", date(d), d.hour(), d.minute(), d.second())
}

/// TEXT 값 이스케이프: `\` `,` 줄바꿈. TS는 `;`도 바꾸려 했지만 `'\;'`가 JS에선 그냥 `;`라 그대로 둔다(같게)
pub fn escape_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        match c {
            '\\' => out.push_str("\\\\"),
            ',' => out.push_str("\\,"),
            '\r' => {
                if it.peek() == Some(&'\n') {
                    it.next();
                }
                out.push_str("\\n");
            }
            '\n' => out.push_str("\\n"),
            _ => out.push(c),
        }
    }
    out
}

/// 75바이트(UTF-8) 넘는 줄 접기 — 글자 단위로 자른다(이어지는 줄은 앞의 공백 1바이트 포함해 74)
pub fn fold(line: &str) -> String {
    let mut out: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut bytes = 0;
    for ch in line.chars() {
        let b = ch.len_utf8();
        let limit = if out.is_empty() { 75 } else { 74 };
        if bytes + b > limit {
            out.push(std::mem::take(&mut cur));
            bytes = 0;
        }
        cur.push(ch);
        bytes += b;
    }
    out.push(cur);
    out.join("\r\n ")
}

const VTIMEZONE: [&str; 10] = [
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Seoul",
    "X-LIC-LOCATION:Asia/Seoul",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0900",
    "TZOFFSETTO:+0900",
    "TZNAME:KST",
    "DTSTART:19700101T000000",
    "END:STANDARD",
    "END:VTIMEZONE",
];

/// stamp = 실제 UTC 지금(DTSTAMP), refresh_hours = 구독 주소용 REFRESH-INTERVAL·X-PUBLISHED-TTL
pub fn build_ics(events: &[IcsEvent], calendar_name: &str, stamp: NaiveDateTime, refresh_hours: Option<u32>) -> String {
    let mut lines: Vec<String> = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Happiness//Schedule//KO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    lines.push(format!("X-WR-CALNAME:{}", escape_text(calendar_name)));
    lines.push("X-WR-TIMEZONE:Asia/Seoul".into());
    if let Some(h) = refresh_hours.filter(|h| *h > 0) {
        lines.push(format!("REFRESH-INTERVAL;VALUE=DURATION:PT{h}H"));
        lines.push(format!("X-PUBLISHED-TTL:PT{h}H"));
    }
    lines.extend(VTIMEZONE.iter().map(|s| s.to_string()));
    let dtstamp = format!("{}Z", date_time(&stamp));
    for e in events {
        lines.push("BEGIN:VEVENT".into());
        lines.push(format!("UID:{}", e.uid));
        lines.push(format!("DTSTAMP:{dtstamp}"));
        if e.all_day {
            let mut end_day = e.end.date();
            if end_day <= e.start.date() {
                end_day += Duration::days(1);
            }
            lines.push(format!("DTSTART;VALUE=DATE:{}", date(&e.start)));
            lines.push(format!("DTEND;VALUE=DATE:{}", date(&end_day.and_time(chrono::NaiveTime::MIN))));
        } else {
            lines.push(format!("DTSTART;TZID=Asia/Seoul:{}", date_time(&e.start)));
            lines.push(format!("DTEND;TZID=Asia/Seoul:{}", date_time(&e.end)));
        }
        lines.push(format!("SUMMARY:{}", escape_text(&e.title)));
        if let Some(l) = e.location.as_deref().filter(|l| !l.is_empty()) {
            lines.push(format!("LOCATION:{}", escape_text(l)));
        }
        let desc = [e.description.as_deref(), e.url.as_deref()].into_iter().flatten().filter(|s| !s.is_empty()).collect::<Vec<_>>().join("\n\n");
        if !desc.is_empty() {
            lines.push(format!("DESCRIPTION:{}", escape_text(&desc)));
        }
        if let Some(u) = e.url.as_deref().filter(|u| !u.is_empty()) {
            lines.push(format!("URL:{u}"));
        }
        if let Some(m) = e.alarm_minutes.filter(|m| !e.all_day && *m != 0) {
            lines.push("BEGIN:VALARM".into());
            lines.push("ACTION:DISPLAY".into());
            lines.push(format!("DESCRIPTION:{}", escape_text(&e.title)));
            lines.push(format!("TRIGGER:-PT{m}M"));
            lines.push("END:VALARM".into());
        }
        lines.push("END:VEVENT".into());
    }
    lines.push("END:VCALENDAR".into());
    lines.iter().map(|l| fold(l)).collect::<Vec<_>>().join("\r\n") + "\r\n"
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    fn at(y: i32, m: u32, d: u32, h: u32, mi: u32, s: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(y, m, d).unwrap().and_hms_opt(h, mi, s).unwrap()
    }

    // TS test/unit/ics.test.ts와 같은 경우
    #[test]
    fn escapes_like_ts() {
        assert_eq!(escape_text("a,b;c\\d\ne"), "a\\,b;c\\\\d\\ne");
        assert_eq!(escape_text("x\r\ny\rz"), "x\\ny\\nz");
    }

    #[test]
    fn folds_without_cutting_hangul() {
        let line = format!("SUMMARY:{}", "가".repeat(60));
        let folded = fold(&line);
        let parts: Vec<&str> = folded.split("\r\n").collect();
        assert!(parts.len() > 1);
        for p in &parts {
            assert!(p.len() <= 75);
        }
        let joined: String = parts.iter().enumerate().map(|(i, p)| if i > 0 { &p[1..] } else { p }).collect();
        assert_eq!(joined, line);
        assert_eq!(fold(""), "");
    }

    #[test]
    fn all_day_and_timed() {
        let ev = |uid: &str, title: &str, start, end, all_day, alarm, loc: Option<&str>| IcsEvent {
            uid: uid.into(),
            title: title.into(),
            start,
            end,
            all_day,
            location: loc.map(String::from),
            description: None,
            url: None,
            alarm_minutes: alarm,
        };
        let ics = build_ics(
            &[
                ev("a", "종일", at(2027, 1, 31, 0, 0, 0), at(2027, 1, 31, 0, 0, 0), true, None, None),
                ev("b", "출사", at(2027, 1, 31, 10, 0, 0), at(2027, 1, 31, 12, 0, 0), false, Some(60), Some("반포, 한강")),
            ],
            "cal",
            at(2026, 11, 29, 1, 2, 3),
            None,
        );
        assert!(ics.contains("DTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201"));
        assert!(ics.contains("DTSTART;TZID=Asia/Seoul:20270131T100000\r\nDTEND;TZID=Asia/Seoul:20270131T120000"));
        assert!(ics.contains("LOCATION:반포\\, 한강"));
        assert!(ics.contains("DTSTAMP:20261129T010203Z"));
        assert_eq!(ics.matches("BEGIN:VALARM").count(), 1);
        assert!(ics.ends_with("END:VCALENDAR\r\n"));
    }
}
