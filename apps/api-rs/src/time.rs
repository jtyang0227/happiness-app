//! Spring LocalDateTime JSON과 같은 모양 — TS common/time.ts localDateTime(). 시간대 표시 없음, 소수 초 끝의 0은 지운다.

use chrono::{DateTime, Utc};

pub fn local_date_time(d: DateTime<Utc>) -> String {
    let s = d.format("%Y-%m-%dT%H:%M:%S%.3f").to_string();
    let (sec, frac) = s.split_once('.').unwrap_or((&s, ""));
    let trimmed = frac.trim_end_matches('0');
    if trimmed.is_empty() { sec.to_string() } else { format!("{sec}.{trimmed}") }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn trims_fraction_like_java() {
        let base = Utc.with_ymd_and_hms(2026, 11, 24, 3, 12, 34).unwrap();
        assert_eq!(local_date_time(base), "2026-11-24T03:12:34");
        assert_eq!(local_date_time(base + chrono::Duration::milliseconds(500)), "2026-11-24T03:12:34.5");
        assert_eq!(local_date_time(base + chrono::Duration::milliseconds(123)), "2026-11-24T03:12:34.123");
        assert_eq!(local_date_time(base + chrono::Duration::milliseconds(120)), "2026-11-24T03:12:34.12");
    }
}
