//! Spring LocalDateTime JSON과 같은 모양 — TS common/time.ts localDateTime(). 시간대 표시 없음, 소수 초 끝의 0은 지운다.

use chrono::{DateTime, Utc};

pub fn local_date_time(d: DateTime<Utc>) -> String {
    let s = d.format("%Y-%m-%dT%H:%M:%S%.3f").to_string();
    let (sec, frac) = s.split_once('.').unwrap_or((&s, ""));
    let trimmed = frac.trim_end_matches('0');
    if trimmed.is_empty() { sec.to_string() } else { format!("{sec}.{trimmed}") }
}

/// TS wallClockNow — 지금 + APP_WALL_CLOCK_OFFSET_MINUTES(JS Number, 비었거나 NaN이면 540분). 모임 시각처럼 한국 벽시계로 저장된 값과 비교할 때.
/// JS Date처럼 밀리초 단위(소수 밀리초는 버린다)
pub fn wall_clock_now() -> chrono::NaiveDateTime {
    let offset = std::env::var("APP_WALL_CLOCK_OFFSET_MINUTES")
        .ok()
        .filter(|r| !r.is_empty())
        .map(|r| crate::js::str_to_number(&r))
        .filter(|n| !n.is_nan())
        .unwrap_or(540.0);
    let ms = (Utc::now().timestamp_millis() as f64 + offset * 60000.0).trunc() as i64;
    DateTime::from_timestamp_millis(ms).map_or_else(|| Utc::now().naive_utc(), |d| d.naive_utc())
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
