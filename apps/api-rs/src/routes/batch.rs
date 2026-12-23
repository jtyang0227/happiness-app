//! 배치(R8d) — TS batch.service.ts의 @Cron 7개를 같은 일정·같은 쿼리로.
//! 일정은 UTC(운영 TZ=UTC). 켜는 조건은 `BATCH_ENABLED`가 없거나 정확히 "true"일 때(DB가 없으면 서버가 시작하지 않는다).
//! 한 작업의 앞 실행이 길어지면 겹쳐 돌리지 않고 다음 정각으로 넘어간다.
//! 지금 바로 한 번 돌리기(운영 점검·계약 테스트): `happiness-api-rs batch <작업|all>` — BATCH_ENABLED와 상관없이 돈다.

use chrono::{DateTime, Datelike, Duration, Timelike, Utc};

use super::{gathering, outing};
use crate::AppState;
use crate::error::AppError;
use crate::member::now_ms;

/// 예전 TS run-batch.mjs와 같은 이름·순서
pub const JOBS: [&str; 7] = ["deliveries", "bookings", "meets", "gatherings", "outing-polls", "gathering-reminders", "monthly-digest"];

/// TS BatchService.enabled — BATCH_ENABLED가 없거나 정확히 "true"
pub fn enabled() -> bool {
    std::env::var_os("BATCH_ENABLED").is_none_or(|v| v == "true")
}

/// 초·분 간격·시·일만 쓰는 cron(`초 분 시 일 * *`) — TS @Cron 일곱 개가 쓰는 모양만
#[derive(Clone, Copy, Debug)]
struct Cron {
    sec: u32,
    /// 분이 이 수의 배수일 때(`0` = 60, `*/5` = 5)
    min_step: u32,
    hour: Option<u32>,
    day: Option<u32>,
}

impl Cron {
    fn matches(&self, t: DateTime<Utc>) -> bool {
        t.minute() % self.min_step == 0 && self.hour.is_none_or(|h| t.hour() == h) && self.day.is_none_or(|d| t.day() == d)
    }

    /// `after`보다 뒤(같은 시각 제외)의 첫 실행 시각
    fn next_after(&self, after: DateTime<Utc>) -> DateTime<Utc> {
        let minute = after.with_nanosecond(0).and_then(|t| t.with_second(0)).unwrap_or(after);
        let mut c = minute + Duration::seconds(i64::from(self.sec));
        if c <= after {
            c += Duration::minutes(1);
        }
        while !self.matches(c) {
            c += Duration::minutes(1);
        }
        c
    }
}

const fn cron(sec: u32, min_step: u32, hour: Option<u32>, day: Option<u32>) -> Cron {
    Cron { sec, min_step, hour, day }
}

/// TS @Cron 표현식 그대로 — 주석의 문자열이 batch.service.ts의 값
const SCHEDULE: [(&str, Cron); 7] = [
    ("deliveries", cron(0, 60, None, None)),           // '0 0 * * * *'
    ("bookings", cron(0, 60, Some(2), None)),          // '0 0 2 * * *'
    ("meets", cron(0, 60, Some(3), None)),             // '0 0 3 * * *'
    ("gatherings", cron(0, 5, None, None)),            // '0 */5 * * * *'
    ("gathering-reminders", cron(30, 5, None, None)),  // '30 */5 * * * *'
    ("monthly-digest", cron(0, 60, Some(1), Some(1))), // '0 0 1 1 * *'
    ("outing-polls", cron(0, 10, None, None)),         // '0 */10 * * * *'
];

/// 서버와 함께 도는 일정 — 작업마다 하나의 태스크
pub fn spawn(st: &AppState) {
    for (name, c) in SCHEDULE {
        let st = st.clone();
        tokio::spawn(async move {
            let mut last = Utc::now();
            loop {
                let next = c.next_after(last.max(Utc::now()));
                // 벽시계가 맞춰져도 늦지 않게 길어도 1분씩 자고 다시 본다
                loop {
                    let now = Utc::now();
                    if now >= next {
                        break;
                    }
                    let wait = (next - now).to_std().unwrap_or_default().min(std::time::Duration::from_secs(60));
                    tokio::time::sleep(wait).await;
                }
                last = next;
                run(&st, name).await;
            }
        });
    }
    tracing::info!(target: "BatchService", "배치 일정 시작(UTC): {}", JOBS.join(", "));
}

/// 작업 하나 — 이름이 없으면 false. 오류는 TS처럼 로그만(다음 실행에서 다시)
pub async fn run(st: &AppState, name: &str) -> bool {
    if !JOBS.contains(&name) {
        return false;
    }
    let Some(db) = st.db.as_ref() else {
        tracing::error!(target: "BatchService", "DATABASE_URL이 없어 배치 {name}을(를) 건너뜁니다");
        return true;
    };
    match name {
        "deliveries" => {
            // DeliverySetService.cleanupExpiredSets — 만료 세트 삭제(사진 연결 행은 Spring처럼 남는다)
            tracing::info!(target: "BatchService", "Cleaning up expired delivery sets...");
            if let Err(e) = sqlx::query("DELETE FROM delivery_sets WHERE expires_at < $1").bind(now_ms()).execute(db).await {
                tracing::error!(target: "BatchService", "Delivery cleanup 실행 중 오류: {}", AppError::internal(e).message);
            }
        }
        "bookings" => {
            // BookingBatchService — 지난 REQUESTED 예약 취소 + 30일 지난 차단 날짜 삭제 (날짜는 UTC 오늘)
            let r = async {
                let t = Utc::now().date_naive();
                let expired = sqlx::query("UPDATE bookings SET status = 'CANCELLED' WHERE status = 'REQUESTED' AND shoot_date < $1")
                    .bind(t)
                    .execute(db)
                    .await?
                    .rows_affected();
                let cleaned = sqlx::query("DELETE FROM booking_blocked_dates WHERE blocked_date < $1")
                    .bind(t - Duration::days(30))
                    .execute(db)
                    .await?
                    .rows_affected();
                Ok::<_, sqlx::Error>((expired, cleaned))
            }
            .await;
            match r {
                Ok((expired, cleaned)) => tracing::info!(target: "BatchService", "Booking batch: {expired} REQUESTED 예약 만료, {cleaned} 차단 날짜 정리"),
                Err(e) => tracing::error!(
                    target: "BatchService",
                    "Booking batch 실행 중 오류 발생 — 다음 실행에서 재시도됩니다: {}",
                    AppError::internal(e).message
                ),
            }
        }
        "meets" => {
            // MeetBatchService — 확정일이 지난 CONFIRMED 약속을 COMPLETED로
            let r = sqlx::query("UPDATE meets SET status = 'COMPLETED' WHERE status = 'CONFIRMED' AND confirmed_date < $1")
                .bind(Utc::now().date_naive())
                .execute(db)
                .await;
            match r {
                Ok(r) => tracing::info!(target: "BatchService", "Meet batch: {} 약속 자동 완료 처리", r.rows_affected()),
                Err(e) => tracing::error!(
                    target: "BatchService",
                    "Meet batch 실행 중 오류 발생 — 다음 실행에서 재시도됩니다: {}",
                    AppError::internal(e).message
                ),
            }
        }
        "gatherings" => {
            if let Err(e) = gathering::batch_transition(st, db).await {
                tracing::error!(target: "BatchService", "Gathering batch 실행 중 오류 발생 — 다음 실행에서 재시도됩니다: {}", e.message);
            }
        }
        "gathering-reminders" => {
            // 맡긴 모임의 자동 단계(다시 모으기·전날 안내)를 기본 리마인더보다 먼저 — 받은 사람에게 기본 전날 안내가 또 가지 않게
            if let Err(e) = super::gathering_agent::run_due(st, db).await {
                tracing::error!(target: "BatchService", "Happy agent batch 실행 중 오류: {}", e.message);
            }
            if let Err(e) = super::gathering_date_poll::run_due(st, db).await {
                tracing::error!(target: "BatchService", "Date poll batch 실행 중 오류: {}", e.message);
            }
            if let Err(e) = gathering::batch_send_reminders(st, db).await {
                tracing::error!(target: "BatchService", "Gathering reminder batch 실행 중 오류 — 다음 실행에서 재시도됩니다: {}", e.message);
            }
        }
        "monthly-digest" => {
            if let Err(e) = gathering::batch_monthly_digest(st, db).await {
                tracing::error!(target: "BatchService", "Monthly gathering digest 실행 중 오류: {}", e.message);
            }
        }
        _ => {
            if let Err(e) = outing::run_batch(st, db).await {
                tracing::error!(target: "BatchService", "Outing poll batch 실행 중 오류 — 다음 실행에서 재시도됩니다: {}", e.message);
            }
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn at(y: i32, mo: u32, d: u32, h: u32, mi: u32, s: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(y, mo, d, h, mi, s).unwrap()
    }

    fn of(name: &str) -> Cron {
        SCHEDULE.iter().find(|(n, _)| *n == name).unwrap().1
    }

    #[test]
    fn schedule_like_ts_cron() {
        let t = at(2026, 12, 31, 23, 57, 10);
        assert_eq!(of("deliveries").next_after(t), at(2027, 1, 1, 0, 0, 0));
        assert_eq!(of("bookings").next_after(t), at(2027, 1, 1, 2, 0, 0));
        assert_eq!(of("meets").next_after(t), at(2027, 1, 1, 3, 0, 0));
        assert_eq!(of("gatherings").next_after(t), at(2027, 1, 1, 0, 0, 0));
        assert_eq!(of("gathering-reminders").next_after(t), at(2027, 1, 1, 0, 0, 30));
        assert_eq!(of("monthly-digest").next_after(t), at(2027, 1, 1, 1, 0, 0));
        assert_eq!(of("outing-polls").next_after(t), at(2027, 1, 1, 0, 0, 0));
        // 정각 그 자체는 건너뛰고 다음
        assert_eq!(of("gatherings").next_after(at(2026, 12, 11, 10, 5, 0)), at(2026, 12, 11, 10, 10, 0));
        assert_eq!(of("gathering-reminders").next_after(at(2026, 12, 11, 10, 5, 0)), at(2026, 12, 11, 10, 5, 30));
        assert_eq!(of("gathering-reminders").next_after(at(2026, 12, 11, 10, 5, 30)), at(2026, 12, 11, 10, 10, 30));
        assert_eq!(of("outing-polls").next_after(at(2026, 12, 11, 10, 5, 0)), at(2026, 12, 11, 10, 10, 0));
        assert_eq!(of("outing-polls").next_after(at(2026, 12, 11, 10, 10, 0)), at(2026, 12, 11, 10, 20, 0));
        assert_eq!(of("monthly-digest").next_after(at(2026, 12, 1, 1, 0, 0)), at(2027, 1, 1, 1, 0, 0));
        assert_eq!(of("monthly-digest").next_after(at(2027, 2, 1, 0, 59, 59)), at(2027, 2, 1, 1, 0, 0));
        assert_eq!(of("bookings").next_after(at(2026, 12, 11, 2, 0, 0)), at(2026, 12, 12, 2, 0, 0));
        // 1초 아래 조각도 지난 것으로
        let ns = at(2026, 12, 11, 10, 4, 59) + Duration::milliseconds(999);
        assert_eq!(of("gatherings").next_after(ns), at(2026, 12, 11, 10, 5, 0));
    }

    #[test]
    fn enabled_like_ts() {
        // 환경 변수는 테스트끼리 공유하므로 이 테스트에서만 바꾼다
        unsafe { std::env::remove_var("BATCH_ENABLED") };
        assert!(enabled());
        unsafe { std::env::set_var("BATCH_ENABLED", "true") };
        assert!(enabled());
        for v in ["false", "TRUE", " true", "1", ""] {
            unsafe { std::env::set_var("BATCH_ENABLED", v) };
            assert!(!enabled(), "{v:?}");
        }
        unsafe { std::env::remove_var("BATCH_ENABLED") };
    }
}
