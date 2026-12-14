//! 아이디·비밀번호 찾기 — TS recovery/account-recovery.controller.ts·service.ts와 같은 경로·문구·속도 제한(같은 Redis 키).
//! 토큰은 32바이트 난수(URL-safe Base64), DB엔 SHA-256 해시만, 30분·1회용.
//!
//! TS와 다른 점(보강): 재설정 메일 발급·발송을 응답 뒤에 처리한다 — 가입된 이메일만 메일 API를 부르느라 응답이 늦어져
//! 응답 시간으로 가입 여부를 알 수 있던 것을 막는다. 확정하면 남은 access token도 바로 끊는다(`pwdcut`).

use axum::Router;
use axum::extract::{Request, State};
use axum::http::Uri;
use axum::response::Response;
use axum::routing::{get, post};
use base64::Engine;
use chrono::{Duration as ChronoDuration, NaiveDateTime};
use serde_json::{Map, Value};
use sqlx::PgPool;

use super::{db, ip_of, ok_json, query, reply, split};
use crate::AppState;
use crate::body;
use crate::error::{AppError, AppResult};
use crate::member::{self, MemberRow};
use crate::member_columns;
use crate::response::ErrorCode;
use crate::store::sha256_hex;

pub const RESET_REQUESTED_MESSAGE: &str = "가입된 이메일이면 비밀번호 재설정 메일을 보냈습니다. 메일함(스팸함 포함)을 확인해주세요.";
const TOKEN_TTL_MINUTES: i64 = 30;
const WINDOW_10_MIN: i64 = 600;
const WINDOW_1_HOUR: i64 = 3600;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/auth/find-email", post(find_email))
        .route("/api/auth/password-reset/request", post(request_reset))
        .route("/api/auth/password-reset/verify", get(verify))
        .route("/api/auth/password-reset/confirm", post(confirm))
}

fn invalid_link() -> AppError {
    AppError::bad_input("링크가 만료되었거나 이미 사용되었습니다. 비밀번호 찾기를 다시 요청해주세요.")
}

async fn check_rate(st: &AppState, key: &str, limit: i64, window: i64, message: &str) -> AppResult<()> {
    if st.limits.allow(key, limit, window).await { Ok(()) } else { Err(AppError::status(429, message)) }
}

/// ja****@gmail.com — 로컬 파트 앞 2자(2자 이하면 1자), 별표는 최소 2개
pub fn mask_email(email: &str) -> String {
    let Some(at) = email.find('@').filter(|a| *a > 0) else {
        return "****".into();
    };
    let local: Vec<char> = email[..at].chars().collect();
    let keep = if local.len() <= 2 { 1 } else { 2 };
    let stars = (local.len() - keep).max(2);
    format!("{}{}{}", local[..keep].iter().collect::<String>(), "*".repeat(stars), &email[at..])
}

fn digits(s: &str) -> String {
    s.chars().filter(char::is_ascii_digit).collect()
}

fn tel_ok(d: &str) -> bool {
    let b = d.as_bytes();
    (b.len() == 10 || b.len() == 11) && b[0] == b'0' && b[1] == b'1'
}

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// UTC 벽시계(TS now()) — DB 값과 같은 기준
fn now() -> NaiveDateTime {
    member::now_ms()
}

// ── 아이디 찾기 ─────────────────────────────────────────────────────

async fn find_email(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let ip = ip_of(&st, &p.headers, p.peer);
        check_rate(&st, &format!("find-email:{ip}"), 5, WINDOW_10_MIN, "아이디 찾기를 너무 많이 시도했습니다. 10분 뒤에 다시 시도해주세요.").await?;
        let name = body::string(&p.body, "name")?;
        let tel = body::string(&p.body, "tel")?;
        let (Some(name), Some(tel)) = (name.filter(|n| !n.trim().is_empty()), tel.filter(|t| !t.trim().is_empty())) else {
            return Err(AppError::bad_input("이름과 휴대폰 번호를 입력해주세요."));
        };
        let d = digits(&tel);
        if !tel_ok(&d) {
            return Err(AppError::bad_input("올바른 휴대폰 번호 형식이 아닙니다. (예: 010-1234-5678)"));
        }
        let rows = sqlx::query_as::<_, MemberRow>(concat!("SELECT ", member_columns!(), " FROM members WHERE name = $1 ORDER BY id ASC"))
            .bind(name.trim())
            .fetch_all(db(&st)?)
            .await?;
        let accounts: Vec<Value> = rows
            .iter()
            .filter(|m| m.status == "ACTIVE" && digits(&m.tel) == d)
            .map(|m| {
                let mut o = Map::new();
                o.insert("maskedEmail".into(), Value::from(mask_email(&m.email)));
                o.insert("provider".into(), Value::from(m.provider.clone().unwrap_or_else(|| "local".into())));
                o.insert("joinedAt".into(), Value::from(m.created_at.format("%Y.%m.%d").to_string()));
                Value::Object(o)
            })
            .collect();
        Ok(ok_json(200, Some(serde_json::json!({ "accounts": accounts }))))
    }
    .await)
}

// ── 재설정 요청 ─────────────────────────────────────────────────────

/// 가입 여부를 호출자에게 알리지 않는다 — 오류는 입력 형식·속도 제한뿐, 응답 시간도 같게(발급·발송은 응답 뒤)
async fn request_reset(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let ip = ip_of(&st, &p.headers, p.peer);
        check_rate(&st, &format!("reset-ip:{ip}"), 5, WINDOW_10_MIN, "재설정 요청을 너무 많이 했습니다. 10분 뒤에 다시 시도해주세요.").await?;
        let email = body::string(&p.body, "email")?.filter(|e| !e.trim().is_empty()).ok_or_else(|| AppError::bad_input("이메일을 입력해주세요."))?;
        let normalized = email.trim().to_lowercase();
        let key = format!("reset-email:{normalized}");
        // 이 제한은 가입 여부와 상관없이 똑같이 걸리므로 알려 줘도 가입 여부가 새지 않는다
        if !st.limits.allow(&key, 3, WINDOW_1_HOUR).await {
            tracing::info!("[password-reset] per-email limit reached");
            let seconds = 60.max((st.limits.window_remaining_ms(&key).await + 999) / 1000);
            let mut e = AppError::status(429, format!("같은 이메일로는 1시간에 3번까지 보낼 수 있어요. 약 {}분 뒤에 다시 보내 주세요.", (seconds + 59) / 60));
            e.retry_after_seconds = Some(seconds);
            return Err(e);
        }
        let db = db(&st)?.clone();
        let st2 = st.clone();
        tokio::spawn(async move {
            match member::by_email(&db, &normalized).await {
                Ok(Some(m)) if m.status == "ACTIVE" => {
                    if let Err(e) = issue_and_send(&st2, &db, &m).await {
                        tracing::error!("[password-reset] 발급 실패 memberId={}: {}", m.id, e.message);
                    }
                }
                Ok(_) => {}
                Err(e) => tracing::error!("[password-reset] 회원 조회 실패: {}", e.message),
            }
        });
        Ok(ok_json(200, Some(serde_json::json!({ "message": RESET_REQUESTED_MESSAGE }))))
    }
    .await)
}

fn random_token() -> String {
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).expect("OS 난수");
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b)
}

async fn issue_and_send(st: &AppState, db: &PgPool, m: &MemberRow) -> AppResult<()> {
    if m.password.is_none() {
        st.mail.send(&m.email, "[Happiness] 로그인 방법 안내", &social_account_html(m.provider.as_deref()), "password-reset").await;
        return Ok(());
    }
    let t = now();
    let raw = random_token();
    let mut tx = db.begin().await?;
    sqlx::query("UPDATE password_reset_tokens SET used_at = $1 WHERE member_id = $2 AND used_at IS NULL")
        .bind(t)
        .bind(m.id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO password_reset_tokens (member_id, token_hash, expires_at, created_at) VALUES ($1, $2, $3, $4)")
        .bind(m.id)
        .bind(sha256_hex(&raw))
        .bind(t + ChronoDuration::minutes(TOKEN_TTL_MINUTES))
        .bind(t)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    let configured = std::env::var("FRONTEND_URL").ok().filter(|v| !v.is_empty());
    let base = configured.unwrap_or_else(|| if st.cfg.production { "https://happiness.io.kr".into() } else { "http://localhost:3000".into() });
    let link = format!("{}/reset-password?token={raw}", base.trim_end_matches('/'));
    let sent = st.mail.send(&m.email, "[Happiness] 비밀번호 재설정 안내", &reset_html(&link), "password-reset").await;
    if !sent && !st.cfg.production {
        // 개발 환경에서만 — 운영 로그에는 토큰을 남기지 않는다
        tracing::info!("[password-reset][dev] 메일 서버 없음 — 재설정 링크: {link}");
    }
    Ok(())
}

// ── 확인·확정 ──────────────────────────────────────────────────────

struct ResetToken {
    id: i64,
    member_id: i64,
}

async fn usable_token(db: &PgPool, raw: Option<&str>) -> AppResult<ResetToken> {
    let raw = raw.filter(|r| !r.trim().is_empty() && utf16_len(r) <= 100).ok_or_else(invalid_link)?;
    let row: Option<(i64, i64, NaiveDateTime, Option<NaiveDateTime>)> =
        sqlx::query_as("SELECT id, member_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = $1")
            .bind(sha256_hex(raw))
            .fetch_optional(db)
            .await?;
    match row {
        Some((id, member_id, expires_at, None)) if expires_at > chrono::Utc::now().naive_utc() => Ok(ResetToken { id, member_id }),
        _ => Err(invalid_link()),
    }
}

async fn verify(State(st): State<AppState>, uri: Uri) -> Response {
    reply(async {
        // token 파라미터가 아예 없으면 TS 전역 필터가 `Required request parameter …` 오류를 400 C002로 바꾼다
        let token = query(&uri, "token").ok_or_else(|| AppError::of(ErrorCode::INVALID_INPUT))?;
        let db = db(&st)?;
        let t = usable_token(db, Some(&token)).await?;
        let m = member::by_id(db, t.member_id).await?.ok_or_else(invalid_link)?;
        Ok(ok_json(200, Some(serde_json::json!({ "valid": true, "maskedEmail": mask_email(&m.email) }))))
    }
    .await)
}

async fn confirm(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let ip = ip_of(&st, &p.headers, p.peer);
        check_rate(&st, &format!("reset-confirm:{ip}"), 10, WINDOW_10_MIN, "재설정을 너무 많이 시도했습니다. 10분 뒤에 다시 시도해주세요.").await?;
        let new_password = body::string(&p.body, "newPassword")?.filter(|pw| utf16_len(pw) >= 8).ok_or_else(|| AppError::bad_input("비밀번호는 8자 이상이어야 합니다."))?;
        let db = db(&st)?;
        let token = body::string(&p.body, "token")?;
        let t = usable_token(db, token.as_deref()).await?;
        let m = member::by_id(db, t.member_id).await?.ok_or_else(invalid_link)?;
        let hash = member::bcrypt_hash(new_password).await?;
        let now = now();
        let mut tx = db.begin().await?;
        sqlx::query("UPDATE members SET password = $1, updated_at = $2 WHERE id = $3").bind(hash).bind(now).bind(m.id).execute(&mut *tx).await?;
        sqlx::query("UPDATE password_reset_tokens SET used_at = $1 WHERE id = $2").bind(now).bind(t.id).execute(&mut *tx).await?;
        tx.commit().await?;
        // 모든 기기 로그아웃 + 남은 access token도 바로 끊기
        st.store.delete_all_refresh(m.id, None).await;
        st.store.revoke_access_before(m.id, None, st.jwt.access_ttl_ms).await;
        // 새 비밀번호로 바로 로그인 — 로그인 잠금 풀기
        st.limits.clear(&format!("login:{}", m.email.trim().to_lowercase())).await;
        tracing::info!("[password-reset] memberId={} password changed via reset link", m.id);
        Ok(ok_json(200, None))
    }
    .await)
}

// ── 메일 본문 (TS와 같은 HTML) ─────────────────────────────────────

fn reset_html(link: &str) -> String {
    format!(
        r##"<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #E5E8EB;border-radius:16px;color:#191F28;">
  <h2 style="margin:0 0 12px;font-size:20px;">비밀번호 재설정</h2>
  <p style="color:#4E5968;line-height:1.7;margin:0 0 20px;">아래 버튼을 눌러 새 비밀번호를 정해주세요. 링크는 {TOKEN_TTL_MINUTES}분 동안 한 번만 쓸 수 있어요.</p>
  <a href="{link}" style="display:inline-block;padding:12px 20px;background:#3182F6;color:#ffffff;border-radius:12px;text-decoration:none;font-weight:700;">새 비밀번호 정하기</a>
  <p style="color:#8B95A1;font-size:12px;line-height:1.6;margin:20px 0 0;">직접 요청하지 않았다면 이 메일을 무시하세요. 비밀번호는 바뀌지 않습니다.</p>
</div>
"##
    )
}

fn social_account_html(provider_key: Option<&str>) -> String {
    let provider = match provider_key {
        Some("kakao") => "카카오",
        Some("google") => "Google",
        Some("naver") => "네이버",
        Some("apple") => "Apple",
        _ => "소셜",
    };
    format!(
        r##"<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #E5E8EB;border-radius:16px;color:#191F28;">
  <h2 style="margin:0 0 12px;font-size:20px;">로그인 방법 안내</h2>
  <p style="color:#4E5968;line-height:1.7;margin:0;">이 이메일은 <b>{provider}</b> 계정으로 가입되어 있어 따로 정한 비밀번호가 없어요. 로그인 화면에서 <b>{provider}로 계속하기</b>를 눌러주세요.</p>
  <p style="color:#8B95A1;font-size:12px;line-height:1.6;margin:20px 0 0;">직접 요청하지 않았다면 이 메일을 무시하세요.</p>
</div>
"##
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_like_ts() {
        assert_eq!(mask_email("jane@gmail.com"), "ja**@gmail.com");
        assert_eq!(mask_email("ab@x.com"), "a**@x.com");
        assert_eq!(mask_email("a@x.com"), "a**@x.com");
        assert_eq!(mask_email("abcdef@x.com"), "ab****@x.com");
        assert_eq!(mask_email("@x.com"), "****");
        assert_eq!(mask_email("nope"), "****");
    }

    #[test]
    fn tel_rules() {
        assert!(tel_ok(&digits("010-1234-5678")));
        assert!(tel_ok(&digits("011-123-4567")));
        assert!(!tel_ok(&digits("12345")));
        assert!(!tel_ok(&digits("020-1234-5678")));
    }

    #[test]
    fn token_is_43_url_safe_chars() {
        let t = random_token();
        assert_eq!(t.len(), 43);
        assert!(t.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'));
        assert_ne!(t, random_token());
    }
}
