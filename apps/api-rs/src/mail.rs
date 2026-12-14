//! TS mail/mail.service.ts — 메일은 Resend HTTPS API로만 보낸다(Render Free는 SMTP 포트를 막아 운영도 이 경로).
//! MAIL_HOST가 없으면 보내지 않고 false(요청은 실패시키지 않음). MAIL_HOST가 Resend가 아닌 SMTP 서버면
//! 이 모듈을 쓰는 영역(계정 찾기)을 Rust에 붙이지 않고 TS(nodemailer)가 처리하게 둔다 — `Mail::smtp_only()`.
//! 발송 상한은 TS와 같은 키(`rl:mail:day:*`, `rl:mail:month:*`)를 같이 센다.

use std::sync::Arc;
use std::time::Duration;

use crate::limits::SharedLimit;

#[derive(Clone)]
pub struct Mail {
    http: reqwest::Client,
    limits: Arc<SharedLimit>,
}

fn env(name: &str) -> String {
    std::env::var(name).unwrap_or_default()
}

fn positive_int(name: &str, fallback: i64) -> i64 {
    env(name).trim().parse::<i64>().ok().filter(|n| *n > 0).unwrap_or(fallback)
}

fn host() -> String {
    env("MAIL_HOST")
}

fn use_resend() -> bool {
    host().to_lowercase() == "smtp.resend.com"
}

fn daily_limit() -> i64 {
    positive_int("MAIL_DAILY_LIMIT", 100)
}

fn monthly_limit() -> i64 {
    positive_int("MAIL_MONTHLY_LIMIT", 3000)
}

impl Mail {
    pub fn new(http: reqwest::Client, limits: Arc<SharedLimit>) -> Self {
        Self { http, limits }
    }

    /// Resend가 아닌 SMTP 서버가 설정돼 있는지 — 그러면 메일 쓰는 영역은 TS에 둔다
    pub fn smtp_only() -> bool {
        !host().is_empty() && !use_resend()
    }

    fn from() -> String {
        let f = env("MAIL_FROM");
        if f.is_empty() { "noreply@happiness.app".into() } else { f }
    }

    pub async fn send(&self, to: &str, subject: &str, html: &str, tag: &str) -> bool {
        if !use_resend() {
            tracing::warn!("[{tag}] 메일 서버 미설정(MAIL_HOST) — 메일을 보내지 못했습니다.");
            return false;
        }
        let key = env("MAIL_PASSWORD");
        if key.is_empty() {
            tracing::warn!("[{tag}] MAIL_PASSWORD(Resend API 키)가 없어 메일을 보내지 못했습니다.");
            return false;
        }
        if !self.within_quota(tag).await {
            tracing::warn!("[{tag}] 메일 발송 상한(하루 {}통·한 달 {}통)에 닿아 보내지 않았습니다.", daily_limit(), monthly_limit());
            return false;
        }
        let body = serde_json::json!({ "from": Self::from(), "to": [to], "subject": subject, "html": html });
        let res = self
            .http
            .post("https://api.resend.com/emails")
            .bearer_auth(key)
            .json(&body)
            .timeout(Duration::from_secs(15))
            .send()
            .await;
        match res {
            Ok(r) if r.status().is_success() => true,
            Ok(r) => {
                let status = r.status().as_u16();
                let text: String = r.text().await.unwrap_or_default().chars().take(300).collect();
                tracing::warn!("[{tag}] 메일 발송 실패(Resend {status}): {text}");
                false
            }
            Err(e) => {
                tracing::warn!("[{tag}] 메일 발송 실패(Resend): {e}");
                false
            }
        }
    }

    /// 오늘(UTC)·이번 달 발송 수를 하나 올리고 상한 안인지 — 실패한 발송도 한 통으로 센다(보수적).
    /// 재설정 메일이 아니면 먼저 "남겨 둘 몫(1/5)을 뺀 상한"을 따로 센다(넘으면 전체 수는 올리지 않는다, TS 2026-12-13)
    async fn within_quota(&self, tag: &str) -> bool {
        let now = chrono::Utc::now();
        let day = now.format("%Y-%m-%d").to_string();
        let month = now.format("%Y-%m").to_string();
        if !RESERVED_TAGS.contains(&tag) {
            if !self.limits.allow(&format!("mail:day-other:{day}"), daily_limit() - reserve(daily_limit()), 25 * 60 * 60).await {
                return false;
            }
            if !self.limits.allow(&format!("mail:month-other:{month}"), monthly_limit() - reserve(monthly_limit()), 32 * 24 * 60 * 60).await {
                return false;
            }
        }
        if !self.limits.allow(&format!("mail:day:{day}"), daily_limit(), 25 * 60 * 60).await {
            return false;
        }
        self.limits.allow(&format!("mail:month:{month}"), monthly_limit(), 32 * 24 * 60 * 60).await
    }
}

/// 한도에 몫을 남겨 두는 메일 — 계정을 되찾는 메일(공개 문의 폼 같은 다른 메일이 한도를 다 써도 나가게)
const RESERVED_TAGS: [&str; 1] = ["password-reset"];

/// TS reserve — Math.floor(limit / 5)
fn reserve(limit: i64) -> i64 {
    limit.div_euclid(5)
}
