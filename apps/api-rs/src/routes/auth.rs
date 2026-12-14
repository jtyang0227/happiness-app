//! `/api/auth/**` 중 Rust로 옮긴 경로 — TS auth/auth.controller.ts·auth.service.ts·member.service.ts와 같은 순서·상태·문구.
//!
//! 순서는 Nest와 같다: 본문 읽기(깨진 JSON 400) → 가드(401·403) → 경로 숫자(400) → 처리.
//! 소셜 로그인은 `oauth.rs`, 계정 찾기는 `recovery.rs`. 회원 조회/수정/탈퇴/검색은 아직 TS(프록시)가 처리한다.

use axum::Router;
use axum::extract::{Request, State};
use super::Path;
use axum::http::Uri;
use axum::response::Response;
use axum::routing::{get, post, put};

use super::{Parts, db, header, ip_of, ok_json, query, reply, resolve_device, split, token_response};
use crate::AppState;
use crate::auth::{self, AuthUser};
use crate::body;
use crate::error::{AppError, AppResult};
use crate::member::{self, MemberRow};
use crate::response::ErrorCode;
use crate::{audit, member_columns};

/// 같은 이메일 5회 연속 실패 시 15분 잠금 (TS LoginAttemptLimiter)
const MAX_FAILURES: i64 = 5;
const LOCK_MS: i64 = 15 * 60 * 1000;

/// 공개 계정 경로의 주소당 상한(TS auth.controller.ts) — 대량 가입·가입 여부 훑기·여러 계정 돌려 막기
const SIGNUP_PER_HOUR: i64 = 20; // 같은 와이파이(출사 현장)에서 여럿이 가입해도 막히지 않게
const CHECK_PER_10_MIN: i64 = 60;
const LOGIN_PER_10_MIN: i64 = 30;

/// TS perIp — `{kind}-ip:{주소}`가 창 안에서 limit번을 넘으면 429
async fn per_ip(st: &AppState, p: &Parts, kind: &str, limit: i64, window_seconds: i64, message: &str) -> AppResult<()> {
    let ip = ip_of(st, &p.headers, p.peer);
    if !st.limits.allow(&format!("{kind}-ip:{ip}"), limit, window_seconds).await {
        return Err(AppError::status(429, message));
    }
    Ok(())
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/auth/signup", post(signup))
        .route("/api/auth/login", post(login))
        .route("/api/auth/refresh", post(refresh))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/check-email", get(check_email))
        .route("/api/auth/check-profile-name", get(check_profile_name))
        .route("/api/auth/member/{id}/password", put(change_password))
        .route("/api/auth/member/{id}/role", put(change_role))
        .route("/api/auth/member/{id}/status", put(change_status))
}

fn locked_error(locked_ms: i64) -> AppError {
    let minutes = ((locked_ms + 59_999) / 60_000).max(1);
    AppError::status(429, format!("로그인 시도가 너무 많습니다. {minutes}분 뒤에 다시 시도해주세요."))
}

// ── 가입·가용성 ───────────────────────────────────────────────────────

async fn signup(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        per_ip(&st, &p, "signup", SIGNUP_PER_HOUR, 3600, "가입 시도가 너무 많아요. 한 시간 뒤에 다시 시도해주세요.").await?;
        let db = db(&st)?;
        let b = &p.body;
        let email_raw = body::string(b, "email")?;
        let password = body::string(b, "password")?;
        member::validate_email(email_raw.as_deref())?;
        member::validate_password(password.as_deref())?;
        let email = crate::js::trim(&email_raw.unwrap()).to_lowercase();
        if member::email_taken(db, &email).await? {
            return Err(AppError::bad_input("이미 등록된 이메일입니다."));
        }
        if !body::truthy(b, "termsAgreed") {
            return Err(AppError::bad_input("이용약관에 동의해야 합니다."));
        }
        let name = body::string(b, "name")?;
        if body::is_blank(name.as_deref()) {
            return Err(AppError::bad_input("이름은 필수입니다."));
        }
        let profile_name = member::normalize_profile_name(body::string(b, "profileName")?.as_deref())?;
        if let Some(pn) = &profile_name {
            if member::profile_name_taken(db, pn).await? {
                return Err(AppError::bad_input("이미 사용 중인 프로필 이름입니다."));
            }
        }
        let instagram_id = member::normalize_instagram_id(body::string(b, "instagramId")?.as_deref())?;
        let tel = member::normalize_tel(body::string(b, "tel")?.as_deref())?;
        let hash = member::bcrypt_hash(password.unwrap()).await?;
        let t = member::now_ms();
        let m: MemberRow = sqlx::query_as(concat!(
            "INSERT INTO members (email, password, name, tel, profile_name, instagram_id, status, authority, provider, \
             public_profile, email_notifications, created_at, updated_at) \
             VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', 'US', 'local', true, true, $7, $7) RETURNING ",
            member_columns!()
        ))
        .bind(&email)
        .bind(hash)
        .bind(crate::js::trim(&name.unwrap()))
        .bind(tel)
        .bind(profile_name)
        .bind(instagram_id)
        .bind(t)
        .fetch_one(db)
        .await?;
        Ok(ok_json(201, Some(member::to_response(&m))))
    }
    .await)
}

async fn check_email(State(st): State<AppState>, uri: Uri, req: Request) -> Response {
    reply(async {
        let p = split(req, false).await?;
        per_ip(&st, &p, "check", CHECK_PER_10_MIN, 600, "확인 요청이 너무 많아요. 잠시 후 다시 시도해주세요.").await?;
        let email = query(&uri, "email").unwrap_or_default();
        let available = member::email_format_ok(&email) && !member::email_taken(db(&st)?, &crate::js::trim(&email).to_lowercase()).await?;
        Ok(ok_json(200, Some(serde_json::json!({ "available": available }))))
    }
    .await)
}

async fn check_profile_name(State(st): State<AppState>, uri: Uri, req: Request) -> Response {
    reply(async {
        let p = split(req, false).await?;
        per_ip(&st, &p, "check", CHECK_PER_10_MIN, 600, "확인 요청이 너무 많아요. 잠시 후 다시 시도해주세요.").await?;
        let name = query(&uri, "name").unwrap_or_default();
        let available = match member::normalize_profile_name(Some(&name))? {
            None => false,
            Some(n) => !member::profile_name_taken(db(&st)?, &n).await?,
        };
        Ok(ok_json(200, Some(serde_json::json!({ "available": available }))))
    }
    .await)
}

// ── 로그인·재발급·로그아웃 ─────────────────────────────────────────────

async fn login(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        // TS(2026-12-13): 이메일이 글자가 아니거나 비면 400, 비밀번호가 글자가 아니면 400 → 주소당 제한 → 로그인
        let email_raw = match p.body.get("email") {
            Some(serde_json::Value::String(e)) if !crate::js::trim(e).is_empty() => e.clone(),
            _ => return Err(AppError::of_msg(ErrorCode::INVALID_INPUT, "이메일을 입력해주세요.")),
        };
        let password = match p.body.get("password") {
            None | Some(serde_json::Value::Null) => String::new(),
            Some(serde_json::Value::String(pw)) => pw.clone(),
            Some(_) => return Err(AppError::of(ErrorCode::INVALID_INPUT)),
        };
        per_ip(&st, &p, "login", LOGIN_PER_10_MIN, 600, "로그인 시도가 너무 많습니다. 10분 뒤에 다시 시도해주세요.").await?;
        let db = db(&st)?;
        let ip = ip_of(&st, &p.headers, p.peer);
        let device = resolve_device(body::string(&p.body, "deviceId")?, header(&p.headers, "x-device-id"));
        let email = crate::js::trim(&email_raw).to_lowercase();
        let key = format!("login:{email}");

        let locked = st.limits.locked_ms(&key).await;
        if locked > 0 {
            return Err(locked_error(locked));
        }

        let found = member::by_email(db, &email).await?;
        // 계정이 없거나 소셜 계정이어도 같은 비용의 비교 — 응답 시간으로 가입 여부를 알 수 없게
        let hash = match found.as_ref().and_then(|m| m.password.clone()) {
            Some(h) => h,
            None => st.dummy_hash().await?,
        };
        let matches = member::bcrypt_verify(password, hash).await;
        let m = match found {
            Some(m) if m.password.is_some() && matches => m,
            _ => {
                let left = st.limits.failure(&key, MAX_FAILURES, LOCK_MS).await;
                audit::login_failure(db, &email_raw, &ip);
                if left == 0 {
                    return Err(locked_error(LOCK_MS));
                }
                // 잠기기 직전 2번은 미리 알려 준다(없는 계정도 똑같이 세므로 가입 여부는 드러나지 않는다)
                if left <= 2 {
                    return Err(AppError::of_msg(
                        ErrorCode::LOGIN_FAILED,
                        format!("이메일 또는 비밀번호가 올바르지 않습니다. {left}번 더 틀리면 {}분 동안 로그인이 잠겨요.", LOCK_MS / 60_000),
                    ));
                }
                return Err(AppError::of(ErrorCode::LOGIN_FAILED));
            }
        };
        st.limits.clear(&key).await;
        if m.status == "SUSPENDED" {
            return Err(AppError::of(ErrorCode::ACCOUNT_LOCKED));
        }
        let access = st.jwt.access_token(m.id, &m.email, &m.authority);
        let refresh = st.jwt.refresh_token(m.id, &m.email);
        st.store.save_refresh(m.id, &device, &refresh, st.jwt.refresh_ttl_ms).await;
        audit::login_success(db, m.id, &ip);
        tracing::info!("[AUTH] 로그인 성공 - memberId={}, role={}, device={}", m.id, m.authority, device);
        Ok(ok_json(200, Some(token_response(&st, &m, access, refresh))))
    }
    .await)
}

async fn refresh(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let db = db(&st)?;
        let token = body::string(&p.body, "refreshToken")?.filter(|t| !t.trim().is_empty());
        let Some(token) = token else { return Err(AppError::bad_input("리프레시 토큰은 필수입니다.")) };
        let device = resolve_device(body::string(&p.body, "deviceId")?, header(&p.headers, "x-device-id"));
        let claims = st.jwt.verify(&token).map_err(|e| match e {
            crate::jwt::JwtError::Expired => AppError::of(ErrorCode::EXPIRED_TOKEN),
            crate::jwt::JwtError::Invalid => AppError::of(ErrorCode::INVALID_REFRESH_TOKEN),
        })?;
        if claims.typ.as_deref() == Some("ACCESS") {
            return Err(AppError::of(ErrorCode::INVALID_REFRESH_TOKEN));
        }
        let member_id = claims.member_id().ok_or_else(|| AppError::of(ErrorCode::INVALID_REFRESH_TOKEN))?;
        if !st.store.is_valid_refresh(member_id, &device, &token).await {
            tracing::warn!("[AUTH] RefreshToken 불일치 - memberId={member_id}, device={device}");
            return Err(AppError::of(ErrorCode::INVALID_REFRESH_TOKEN));
        }
        let m = member::by_id(db, member_id).await?.ok_or_else(|| AppError::of(ErrorCode::MEMBER_NOT_FOUND))?;
        // 정지된 회원은 갖고 있던 리프레시 토큰으로도 새 토큰을 받지 못한다(TS 2026-12-13)
        if m.status == "SUSPENDED" {
            st.store.delete_refresh(member_id, &device).await;
            return Err(AppError::of(ErrorCode::ACCOUNT_LOCKED));
        }
        let email = claims.email.clone().unwrap_or_else(|| m.email.clone());
        let access = st.jwt.access_token(member_id, &email, &m.authority);
        let refresh = st.jwt.refresh_token(member_id, &email);
        st.store.save_refresh(member_id, &device, &refresh, st.jwt.refresh_ttl_ms).await;
        Ok(ok_json(200, Some(token_response(&st, &m, access, refresh))))
    }
    .await)
}

async fn logout(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        auth::require(&st, &p.headers).await?;
        let device = resolve_device(body::string(&p.body, "deviceId")?, header(&p.headers, "x-device-id"));
        if let Some(raw) = auth::bearer(&p.headers) {
            // 만료·깨진 토큰은 무시 (TS·Spring과 같음)
            if let Ok(claims) = st.jwt.verify(raw) {
                st.store.blacklist(claims.jti.as_deref().unwrap_or(""), claims.remaining_ms()).await;
                if let Some(member_id) = claims.member_id() {
                    if body::truthy(&p.body, "allDevices") {
                        st.store.delete_all_refresh(member_id, None).await;
                        // 다른 기기의 access token도 바로 거절
                        st.store.revoke_access_before(member_id, None, st.jwt.access_ttl_ms).await;
                    } else {
                        st.store.delete_refresh(member_id, &device).await;
                    }
                }
            }
        }
        Ok(ok_json(200, None))
    }
    .await)
}

// ── 비밀번호·권한·상태 ────────────────────────────────────────────────

async fn change_password(State(st): State<AppState>, Path(id): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = auth::parse_id(&id)?;
        auth::verify_self_or_admin(&user, id)?;
        let db = db(&st)?;
        let m = member::find_or_throw(db, id).await?;
        let current = body::string(&p.body, "currentPassword")?;
        let matches = match (&m.password, current) {
            (Some(h), Some(c)) => member::bcrypt_verify(c, h.clone()).await,
            _ => false,
        };
        if !matches {
            return Err(AppError::bad_input("현재 비밀번호가 일치하지 않습니다."));
        }
        let new_password = body::string(&p.body, "newPassword")?;
        member::validate_password(new_password.as_deref())?;
        let hash = member::bcrypt_hash(new_password.unwrap()).await?;
        sqlx::query("UPDATE members SET password = $1, updated_at = $2 WHERE id = $3")
            .bind(hash)
            .bind(member::now_ms())
            .bind(id)
            .execute(db)
            .await?;
        // 다른 기기 로그아웃(TS 2026-12-13) — 본인이면 지금 기기만 남기고, 관리자가 바꿨으면 전부.
        // refresh token을 지우고, 이미 나간 access token도 바로 거절한다(지금 요청의 토큰만 예외)
        if user.id == id {
            let keep = resolve_device(None, header(&p.headers, "x-device-id"));
            st.store.delete_all_refresh(id, Some(&keep)).await;
            st.store.revoke_access_before(id, user.jti.as_deref(), st.jwt.access_ttl_ms).await;
        } else {
            st.store.delete_all_refresh(id, None).await;
            st.store.revoke_access_before(id, None, st.jwt.access_ttl_ms).await;
        }
        tracing::info!("[AUTH] 비밀번호 변경 - memberId={id}, by={}", user.id);
        Ok(ok_json(200, None))
    }
    .await)
}

async fn admin_target(st: &AppState, id: &str, req: Request) -> AppResult<(Parts, AuthUser, i64)> {
    let p = split(req, true).await?;
    let user = auth::require_admin(st, &p.headers).await?;
    let id = auth::parse_id(id)?;
    Ok((p, user, id))
}

#[derive(Clone, Copy)]
enum Column {
    Authority,
    Status,
}

/// Hibernate @PreUpdate처럼 실제로 바뀐 값이 있을 때만 updated_at 갱신
async fn save_column_if_changed(db: &sqlx::PgPool, m: MemberRow, column: Column, next: &str) -> AppResult<MemberRow> {
    let current = match column {
        Column::Authority => &m.authority,
        Column::Status => &m.status,
    };
    if current == next {
        return Ok(m);
    }
    let sql = match column {
        Column::Authority => concat!("UPDATE members SET authority = $1, updated_at = $2 WHERE id = $3 RETURNING ", member_columns!()),
        Column::Status => concat!("UPDATE members SET status = $1, updated_at = $2 WHERE id = $3 RETURNING ", member_columns!()),
    };
    Ok(sqlx::query_as(sql).bind(next).bind(member::now_ms()).bind(m.id).fetch_one(db).await?)
}

async fn change_role(State(st): State<AppState>, Path(id): Path<String>, req: Request) -> Response {
    reply(async {
        let (p, _user, id) = admin_target(&st, &id, req).await?;
        let db = db(&st)?;
        let m = member::find_or_throw(db, id).await?;
        let role = body::string(&p.body, "role")?;
        // "ADMIN"(대소문자 무시)이면 SA, 그 외는 US
        let authority = if role.is_some_and(|r| r.to_uppercase() == "ADMIN") { "SA" } else { "US" };
        let m = save_column_if_changed(db, m, Column::Authority, authority).await?;
        Ok(ok_json(200, Some(member::to_response(&m))))
    }
    .await)
}

async fn change_status(State(st): State<AppState>, Path(id): Path<String>, req: Request) -> Response {
    reply(async {
        let (p, user, id) = admin_target(&st, &id, req).await?;
        let next = body::string(&p.body, "status")?.map(|s| s.to_uppercase());
        let Some(next) = next.filter(|n| n == "ACTIVE" || n == "SUSPENDED") else {
            return Err(AppError::bad_input("status는 ACTIVE 또는 SUSPENDED여야 합니다."));
        };
        if id == user.id {
            return Err(AppError::bad_input("본인 계정은 정지할 수 없습니다."));
        }
        let db = db(&st)?;
        let m = member::find_or_throw(db, id).await?;
        let m = save_column_if_changed(db, m, Column::Status, &next).await?;
        if m.status == "SUSPENDED" {
            // 정지하면 refresh token 삭제(TS와 같음) — 남은 access token은 가드가 정지 상태를 보고 거절한다
            st.store.delete_all_refresh(id, None).await;
        }
        tracing::info!("[ADMIN] member status: memberId={id} status={} by memberId={}", m.status, user.id);
        Ok(ok_json(200, Some(member::masked_contact(member::to_response(&m)))))
    }
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_and_lock_message() {
        assert_eq!(resolve_device(Some("web-1".into()), Some("hdr".into())), "web-1");
        assert_eq!(resolve_device(Some("  ".into()), Some("hdr".into())), "hdr");
        assert_eq!(resolve_device(None, None), "default");
        assert_eq!(locked_error(LOCK_MS).message, "로그인 시도가 너무 많습니다. 15분 뒤에 다시 시도해주세요.");
        assert_eq!(locked_error(1).message, "로그인 시도가 너무 많습니다. 1분 뒤에 다시 시도해주세요.");
        let u: Uri = "/x?email=a%26b%40c.com&email=z&n=+1".parse().unwrap();
        assert_eq!(query(&u, "email").as_deref(), Some("a&amp;b@c.com"));
        assert_eq!(query(&u, "n").as_deref(), Some(" 1"));
    }
}
