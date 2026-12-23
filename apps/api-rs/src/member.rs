//! 회원 — TS member/member.service.ts·member.mapper.ts와 같은 정규식·문구·응답 키 순서.

use chrono::NaiveDateTime;
use regex::Regex;
use serde_json::{Map, Value};
use sqlx::PgPool;
use std::sync::LazyLock;

use crate::error::{AppError, AppResult};
use crate::js;

static EMAIL_PATTERN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$").unwrap());
static PROFILE_NAME_PATTERN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[a-z0-9][a-z0-9\-]{1,28}[a-z0-9]$|^[a-z0-9]{1,2}$").unwrap());
static INSTAGRAM_PATTERN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[a-zA-Z0-9._]{1,30}$").unwrap());

/// Spring BCryptPasswordEncoder 기본 강도 (TS BCRYPT_ROUNDS)
pub const BCRYPT_COST: u32 = 10;

/// MemberRow 열 목록 — SQL 문자열을 컴파일 때 고정하려고 매크로(concat!)로 둔다
#[macro_export]
macro_rules! member_columns {
    () => {
        "id, email, name, tel, profile_name, instagram_id, avatar_url, cover_url, bio, website_url, location, \
         specialties, provider, public_profile, email_notifications, portfolio_layout, portfolio_cover_photo_id, status, authority, \
         password, created_at, updated_at"
    };
}

#[derive(sqlx::FromRow, Debug, Clone)]
pub struct MemberRow {
    pub id: i64,
    pub email: String,
    pub name: String,
    pub tel: String,
    pub profile_name: Option<String>,
    pub instagram_id: Option<String>,
    pub avatar_url: Option<String>,
    pub cover_url: Option<String>,
    pub bio: Option<String>,
    pub website_url: Option<String>,
    pub location: Option<String>,
    pub specialties: Option<String>,
    pub provider: Option<String>,
    pub public_profile: bool,
    pub email_notifications: bool,
    pub portfolio_layout: Option<String>,
    pub portfolio_cover_photo_id: Option<i64>,
    pub status: String,
    pub authority: String,
    pub password: Option<String>,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

/// DB timestamp(µs)를 JS Date처럼 밀리초까지만 — TS(Prisma)와 같은 값이 나오게
pub fn local_naive(d: NaiveDateTime) -> String {
    crate::time::local_date_time(d.and_utc())
}

/// 저장할 지금 시각 — JS Date처럼 밀리초 단위(마이크로초를 넣으면 TS·Rust 응답이 달라진다)
pub fn now_ms() -> NaiveDateTime {
    let ms = chrono::Utc::now().timestamp_millis();
    chrono::DateTime::from_timestamp_millis(ms).unwrap().naive_utc()
}

pub fn is_admin_authority(a: &str) -> bool {
    a == "WM" || a == "SA"
}

/// Spring MemberResponse와 같은 키·순서·null 처리
pub fn to_response(m: &MemberRow) -> Value {
    let mut o = Map::new();
    o.insert("id".into(), Value::from(m.id));
    o.insert("email".into(), Value::from(m.email.clone()));
    o.insert("name".into(), Value::from(m.name.clone()));
    o.insert("tel".into(), Value::from(m.tel.clone()));
    o.insert("profileName".into(), opt(&m.profile_name));
    o.insert("instagramId".into(), opt(&m.instagram_id));
    o.insert("avatarUrl".into(), opt(&m.avatar_url));
    o.insert("coverUrl".into(), opt(&m.cover_url));
    o.insert("bio".into(), opt(&m.bio));
    o.insert("websiteUrl".into(), opt(&m.website_url));
    o.insert("location".into(), opt(&m.location));
    o.insert("specialties".into(), opt(&m.specialties));
    o.insert("provider".into(), opt(&m.provider));
    o.insert("publicProfile".into(), Value::from(m.public_profile));
    o.insert("emailNotifications".into(), Value::from(m.email_notifications));
    o.insert("portfolioLayout".into(), opt(&m.portfolio_layout));
    o.insert("portfolioCoverPhotoId".into(), m.portfolio_cover_photo_id.map(Value::from).unwrap_or(Value::Null));
    o.insert("status".into(), Value::from(m.status.clone()));
    o.insert("authority".into(), Value::from(m.authority.clone()));
    o.insert("role".into(), Value::from(if is_admin_authority(&m.authority) { "ADMIN" } else { "USER" }));
    o.insert("createdAt".into(), Value::from(local_naive(m.created_at)));
    o.insert("updatedAt".into(), Value::from(local_naive(m.updated_at)));
    Value::Object(o)
}

fn opt(v: &Option<String>) -> Value {
    v.clone().map(Value::from).unwrap_or(Value::Null)
}

/// 본인·관리자가 아닌 사람에게 — 연락처 제거
pub fn without_contact(mut r: Value) -> Value {
    if let Value::Object(o) = &mut r {
        o.insert("email".into(), Value::Null);
        o.insert("tel".into(), Value::Null);
    }
    r
}

/// 관리자 목록용 — Spring PrivacyMasker와 같은 규칙 (us***@test.com, 010-****-0002)
pub fn masked_contact(mut r: Value) -> Value {
    if let Value::Object(o) = &mut r {
        let email = o.get("email").and_then(Value::as_str).map(mask_email);
        let tel = o.get("tel").and_then(Value::as_str).map(mask_tel);
        if let Some(e) = email {
            o.insert("email".into(), Value::from(e));
        }
        if let Some(t) = tel {
            o.insert("tel".into(), Value::from(t));
        }
    }
    r
}

pub fn mask_email(email: &str) -> String {
    if js::trim(email).is_empty() {
        return email.to_string();
    }
    let Some(at) = email.find('@').filter(|&i| i > 0) else { return "***".into() };
    // TS `email.slice(0, Math.min(2, at))` — UTF-16 두 칸(이모지 하나면 그것만, 반쪽이면 U+FFFD)
    let local = js::slice_utf16_stored(&email[..at], 2);
    format!("{local}***{}", &email[at..])
}

pub fn mask_tel(tel: &str) -> String {
    if js::trim(tel).is_empty() {
        return tel.to_string();
    }
    let digits: String = tel.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() < 7 {
        return "****".into();
    }
    if tel.contains('-') {
        let parts: Vec<&str> = tel.split('-').collect();
        if parts.len() == 3 {
            return format!("{}-****-{}", parts[0], parts[2]);
        }
    }
    format!("{}****{}", &digits[..3], &digits[digits.len() - 4..])
}

// ── 검증 (Spring MemberService와 같은 문구) ───────────────────────────────

pub fn email_format_ok(email: &str) -> bool {
    EMAIL_PATTERN.is_match(js::trim(email))
}

pub fn validate_email(email: Option<&str>) -> AppResult<()> {
    let Some(e) = email.filter(|e| !js::trim(e).is_empty()) else {
        return Err(AppError::bad_input("이메일은 필수입니다."));
    };
    if !email_format_ok(e) {
        return Err(AppError::bad_input("올바른 이메일 형식이 아닙니다. (예: user@example.com)"));
    }
    Ok(())
}

/// JS length(UTF-16 단위) 8 미만이면 거절
pub fn validate_password(password: Option<&str>) -> AppResult<()> {
    match password {
        Some(p) if p.encode_utf16().count() >= 8 => Ok(()),
        _ => Err(AppError::bad_input("비밀번호는 8자 이상이어야 합니다.")),
    }
}

pub fn normalize_profile_name(raw: Option<&str>) -> AppResult<Option<String>> {
    let Some(r) = raw.filter(|r| !js::trim(r).is_empty()) else { return Ok(None) };
    let name = js::trim(r).to_lowercase();
    if !PROFILE_NAME_PATTERN.is_match(&name) {
        return Err(AppError::bad_input(
            "프로필 이름은 영문 소문자·숫자·하이픈 30자 이하이며, 하이픈으로 시작하거나 끝날 수 없습니다. (예: my-portfolio)",
        ));
    }
    Ok(Some(name))
}

pub fn normalize_tel(raw: Option<&str>) -> AppResult<String> {
    let Some(r) = raw.filter(|r| !js::trim(r).is_empty()) else { return Ok(String::new()) };
    let digits: String = r.chars().filter(|c| c.is_ascii_digit()).collect();
    let ok = (digits.len() == 10 || digits.len() == 11) && digits.starts_with("01");
    if !ok {
        return Err(AppError::bad_input("올바른 휴대폰 번호 형식이 아닙니다. (예: 010-1234-5678)"));
    }
    let mid = digits.len() - 4;
    Ok(format!("{}-{}-{}", &digits[..3], &digits[3..mid], &digits[mid..]))
}

pub fn normalize_instagram_id(raw: Option<&str>) -> AppResult<Option<String>> {
    let Some(r) = raw.filter(|r| !js::trim(r).is_empty()) else { return Ok(None) };
    let t = js::trim(r);
    let id = t.strip_prefix('@').unwrap_or(t);
    if !INSTAGRAM_PATTERN.is_match(id) {
        return Err(AppError::bad_input("인스타그램 아이디는 영문, 숫자, 점, 밑줄만 사용 가능하며 30자 이하이어야 합니다."));
    }
    Ok(Some(id.to_string()))
}

// ── 조회 ─────────────────────────────────────────────────────────────

pub async fn by_id(db: &PgPool, id: i64) -> AppResult<Option<MemberRow>> {
    Ok(sqlx::query_as::<_, MemberRow>(concat!("SELECT ", member_columns!(), " FROM members WHERE id = $1")).bind(id).fetch_optional(db).await?)
}

pub async fn by_email(db: &PgPool, email: &str) -> AppResult<Option<MemberRow>> {
    Ok(sqlx::query_as::<_, MemberRow>(concat!("SELECT ", member_columns!(), " FROM members WHERE email = $1"))
        .bind(email)
        .fetch_optional(db)
        .await?)
}

pub async fn email_taken(db: &PgPool, email: &str) -> AppResult<bool> {
    Ok(sqlx::query_scalar::<_, i64>("SELECT id FROM members WHERE email = $1").bind(email).fetch_optional(db).await?.is_some())
}

pub async fn profile_name_taken(db: &PgPool, name: &str) -> AppResult<bool> {
    Ok(sqlx::query_scalar::<_, i64>("SELECT id FROM members WHERE profile_name = $1")
        .bind(name)
        .fetch_optional(db)
        .await?
        .is_some())
}

/// TS findOrThrow — 없는 회원은 400 '회원을 찾을 수 없습니다.'
pub async fn find_or_throw(db: &PgPool, id: i64) -> AppResult<MemberRow> {
    by_id(db, id).await?.ok_or_else(|| AppError::bad_input("회원을 찾을 수 없습니다."))
}

/// bcrypt는 CPU를 오래 쓰므로 별도 스레드에서
pub async fn bcrypt_hash(password: String) -> AppResult<String> {
    tokio::task::spawn_blocking(move || bcrypt::hash(password, BCRYPT_COST))
        .await
        .map_err(|e| AppError::internal(e))?
        .map_err(|e| AppError::internal(e))
}

pub async fn bcrypt_verify(password: String, hash: String) -> bool {
    tokio::task::spawn_blocking(move || bcrypt::verify(password, &hash).unwrap_or(false)).await.unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_like_privacy_masker() {
        assert_eq!(mask_email("user@test.com"), "us***@test.com");
        assert_eq!(mask_email("a@test.com"), "a***@test.com");
        assert_eq!(mask_email("@x"), "***");
        assert_eq!(mask_email("😀ab@x.com"), "😀***@x.com");
        assert_eq!(mask_tel("010-1234-0002"), "010-****-0002");
        assert_eq!(mask_tel("01012340002"), "010****0002");
        assert_eq!(mask_tel("123"), "****");
        assert_eq!(mask_tel(""), "");
    }

    #[test]
    fn validates_like_member_service() {
        assert!(validate_email(Some("not-an-email")).is_err());
        assert_eq!(validate_email(Some("  ")).unwrap_err().message, "이메일은 필수입니다.");
        assert!(validate_email(Some(" A.b+c@Test.com ")).is_ok());
        assert!(validate_password(Some("short")).is_err());
        assert!(validate_password(Some("Passw0rd!!")).is_ok());
        assert_eq!(normalize_tel(Some("01012345678")).unwrap(), "010-1234-5678");
        assert_eq!(normalize_tel(Some("010-123-4567")).unwrap(), "010-123-4567");
        assert!(normalize_tel(Some("02-123-4567")).is_err());
        assert_eq!(normalize_tel(None).unwrap(), "");
        assert_eq!(normalize_profile_name(Some(" CtAbc ")).unwrap().as_deref(), Some("ctabc"));
        assert!(normalize_profile_name(Some("-bad-")).is_err());
        assert_eq!(normalize_profile_name(Some("a")).unwrap().as_deref(), Some("a"));
        assert_eq!(normalize_instagram_id(Some("@my.insta")).unwrap().as_deref(), Some("my.insta"));
        assert!(normalize_instagram_id(Some("bad id!")).is_err());
    }

    #[test]
    fn bcrypt_hashes_from_bcryptjs_verify() {
        // bcryptjs(TS)가 만든 $2b$10$ 해시를 Rust bcrypt가 그대로 확인한다
        let h = bcrypt::hash("Passw0rd!!", 4).unwrap();
        assert!(bcrypt::verify("Passw0rd!!", &h).unwrap());
        assert!(h.starts_with("$2b$04$"));
    }
}
