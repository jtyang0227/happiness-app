//! TS auth/auth.guard.ts (= Spring JwtAuthenticationFilter + 인가 규칙).
//! Bearer 토큰 → 서명·만료 → 로그아웃·일괄 무효화 확인 → ACCESS 타입 → 토큰의 이메일로 회원을 다시 읽어 최신 권한·정지 여부를 쓴다.

use axum::http::HeaderMap;

use crate::AppState;
use crate::error::{AppError, AppResult};
use crate::response::ErrorCode;

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub id: i64,
    #[allow(dead_code)]
    pub email: String,
    /// WM | SA | US — Spring Authority
    pub authority: String,
    /// 이 요청의 access token jti — 비밀번호 변경 때 지금 기기의 토큰만 남기려고
    pub jti: Option<String>,
}

impl AuthUser {
    pub fn is_admin(&self) -> bool {
        crate::member::is_admin_authority(&self.authority)
    }
}

/// Authorization 헤더의 Bearer 토큰 원문 (Node는 같은 헤더가 여러 번 오면 첫 값만 쓴다)
pub fn bearer(headers: &HeaderMap) -> Option<&str> {
    headers.get(axum::http::header::AUTHORIZATION)?.to_str().ok()?.strip_prefix("Bearer ")
}

/// 토큰이 있으면 사용자를 채운다. 어떤 실패든 None(비로그인과 같음)
pub async fn resolve(st: &AppState, headers: &HeaderMap) -> Option<AuthUser> {
    let token = bearer(headers)?;
    let claims = st.jwt.verify(token).ok()?;
    // 로그아웃·비밀번호 변경 전에 발급된 토큰
    if st.store.is_access_revoked(&claims).await {
        return None;
    }
    if claims.typ.as_deref() != Some("ACCESS") {
        return None;
    }
    let email = claims.email?;
    let db = st.db.as_ref()?;
    let row: (i64, String, String, String) =
        sqlx::query_as("SELECT id, email, authority, status FROM members WHERE email = $1").bind(&email).fetch_optional(db).await.ok()??;
    // 정지된 회원은 남은 access token으로도 쓰지 못하게 한다(공개 경로는 비로그인처럼)
    if row.3 == "SUSPENDED" {
        return None;
    }
    Some(AuthUser { id: row.0, email: row.1, authority: row.2, jti: claims.jti })
}

/// 공개가 아닌 경로 — 사용자가 없으면 401 A001
pub async fn require(st: &AppState, headers: &HeaderMap) -> AppResult<AuthUser> {
    resolve(st, headers).await.ok_or_else(|| AppError::of(ErrorCode::UNAUTHORIZED))
}

/// @Roles('WM','SA') — 사용자가 없으면 401, 역할이 맞지 않으면 403 B001
pub async fn require_admin(st: &AppState, headers: &HeaderMap) -> AppResult<AuthUser> {
    let u = require(st, headers).await?;
    if !u.is_admin() {
        return Err(AppError::of(ErrorCode::FORBIDDEN));
    }
    Ok(u)
}

/// Nest ParseIntPipe — `^-?\d+$`(ASCII)가 아니면 400 C002 (가드 다음에 실행된다).
/// 값은 TS처럼 JS 숫자(parseInt)로 반올림한 것 — 2^53 아래는 그대로다.
/// 반올림 값이 BIGINT 밖(9223372036854775296~)이면 400 — TS는 그 값을 DB에 넣다가 500이 난다(알려진 차이).
pub fn parse_id(raw: &str) -> AppResult<i64> {
    let digits = raw.strip_prefix('-').unwrap_or(raw);
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return Err(AppError::of(ErrorCode::INVALID_INPUT));
    }
    let as_js = raw.parse::<f64>().unwrap_or(f64::INFINITY);
    if !(-9_223_372_036_854_775_808.0..9_223_372_036_854_775_808.0).contains(&as_js) {
        return Err(AppError::of(ErrorCode::INVALID_INPUT));
    }
    Ok(as_js as i64)
}

pub fn verify_self_or_admin(user: &AuthUser, id: i64) -> AppResult<()> {
    if user.id != id && !user.is_admin() {
        return Err(AppError::of(ErrorCode::FORBIDDEN));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_id_like_parse_int_pipe() {
        assert_eq!(parse_id("12").unwrap(), 12);
        assert_eq!(parse_id("-3").unwrap(), -3);
        assert!(parse_id("1a").is_err());
        assert!(parse_id("").is_err());
        assert!(parse_id("-").is_err());
        assert!(parse_id("١٢").is_err());
        assert_eq!(parse_id("-0").unwrap(), 0);
        assert_eq!(parse_id("9007199254740993").unwrap(), 9007199254740992);
        assert_eq!(parse_id("9223372036854775295").unwrap(), 9223372036854774784);
        assert!(parse_id("9223372036854775296").is_err());
        assert!(parse_id("9223372036854775807").is_err());
        assert_eq!(parse_id("-9223372036854775809").unwrap(), i64::MIN);
        assert!(parse_id("-9223372036854777000").is_err());
    }
}
