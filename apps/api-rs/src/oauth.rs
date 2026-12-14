//! 소셜 로그인 공급자 — TS oauth/oauth.service.ts·apple-id-token.ts와 같은 요청·같은 오류 처리.
//!
//! - 카카오·Google·네이버: code 없음 400, 키 미설정 503, 설정 오류(invalid_client 등) 503, 그 밖의 거절 401(TS 2026-12-13 —
//!   예전 카카오·네이버는 Spring처럼 500). Google은 설정 오류 진단 로그(ID·주소·비밀값 모양)도 남긴다.
//! - Apple: id_token을 Apple 공개키(JWKS)로 RS256 서명·iss·aud·만료까지 확인한다.
//! - 기존 이메일 계정 연결은 공급자가 확인한 이메일만(카카오 is_email_verified, Google verified_email, Apple email_verified).
//!   네이버는 확인 여부를 알려 주지 않아 네이버가 직접 관리하는 `@naver.com` 주소만 쓴다(그 밖은 `{id}@naver.user`).

use std::collections::HashMap;
use std::time::{Duration, Instant};

use jsonwebtoken::{Algorithm, DecodingKey, Validation};
use serde_json::Value;
use sqlx::PgPool;
use tokio::sync::Mutex;

use crate::error::{AppError, AppResult};
use crate::member::{self, MemberRow};
use crate::member_columns;

pub const APPLE_ISSUER: &str = "https://appleid.apple.com";
const APPLE_JWKS_URL: &str = "https://appleid.apple.com/auth/keys";
/// 토큰 교환에서 이 오류면 코드가 아니라 서버 설정 문제(틀린 비밀값·등록 안 된 주소)
const GOOGLE_CONFIG_ERRORS: [&str; 3] = ["invalid_client", "unauthorized_client", "redirect_uri_mismatch"];

pub struct OAuth {
    http: reqwest::Client,
    apple: Mutex<AppleKeys>,
}

struct AppleKeys {
    keys: HashMap<String, DecodingKey>,
    fetched_at: Option<Instant>,
}

/// 공급자 HTTP 오류 — OAuth 표준 오류 코드(error)와 짧은 설명(error_description)만 남긴다(본문은 남기지 않음)
#[derive(Debug)]
pub struct OAuthHttpError {
    pub message: String,
    pub code: Option<String>,
    pub description: Option<String>,
}

impl OAuthHttpError {
    fn plain(message: impl Into<String>) -> Self {
        Self { message: message.into(), code: None, description: None }
    }
}

pub struct Cfg {
    pub id: String,
    pub secret: String,
    pub redirect: String,
}

/// 대시보드에 붙여 넣다 따라온 앞뒤 공백·줄바꿈은 지운다
pub fn cfg(prefix: &str, default_redirect: &str) -> Cfg {
    let get = |k: &str| std::env::var(format!("{prefix}_{k}")).unwrap_or_default().trim().to_string();
    let redirect = get("REDIRECT_URI");
    Cfg { id: get("CLIENT_ID"), secret: get("CLIENT_SECRET"), redirect: if redirect.is_empty() { default_redirect.into() } else { redirect } }
}

/// 설정 오류 진단용 — 공개값인 ID·주소는 그대로, 비밀값은 길이와 Google 형식(GOCSPX-) 여부만
pub fn config_shape(c: &Cfg) -> String {
    let kind = if c.secret.starts_with("GOCSPX-") { "GOCSPX" } else { "other" };
    format!("id={} redirect={} secret={}/{}자", c.id, c.redirect, kind, c.secret.encode_utf16().count())
}

/// JS 템플릿 문자열 `${v}`처럼 — 없는 값은 "undefined", null은 "null", 문자열은 따옴표 없이
pub fn js_str(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(other) => {
            if other.is_array() {
                other.as_array().unwrap().iter().map(|x| js_str(Some(x))).collect::<Vec<_>>().join(",")
            } else {
                "[object Object]".into()
            }
        }
    }
}

fn present(v: Option<&Value>) -> Option<&Value> {
    v.filter(|x| !x.is_null())
}

/// JS `s.slice(0, n)` — UTF-16 단위로 자른다
fn slice_utf16(s: &str, n: usize) -> String {
    let mut out = String::new();
    let mut used = 0;
    for ch in s.chars() {
        used += ch.len_utf16();
        if used > n {
            break;
        }
        out.push(ch);
    }
    out
}

impl OAuth {
    pub fn new(http: reqwest::Client) -> Self {
        Self { http, apple: Mutex::new(AppleKeys { keys: HashMap::new(), fetched_at: None }) }
    }

    /// RestTemplate처럼 4xx/5xx면 오류 — 표준 오류 코드·설명만 붙인다
    async fn fetch_json(&self, req: reqwest::RequestBuilder, url_for_log: &str) -> Result<Value, OAuthHttpError> {
        let r = req.timeout(Duration::from_secs(10)).send().await.map_err(|e| OAuthHttpError::plain(format!("fetch failed: {e}")))?;
        let status = r.status();
        let text = r.text().await.map_err(|e| OAuthHttpError::plain(format!("fetch failed: {e}")))?;
        let base = url_for_log.split('?').next().unwrap_or("");
        if !status.is_success() {
            let mut code = None;
            let mut description = None;
            if let Ok(body) = serde_json::from_str::<Value>(&text) {
                if let Some(e) = body.get("error").and_then(Value::as_str) {
                    code = oauth_code(e);
                }
                if let Some(d) = body.get("error_description").and_then(Value::as_str) {
                    let okc = |c: char| c.is_ascii_alphanumeric() || " .,'_-".contains(c);
                    if !d.is_empty() && d.chars().count() <= 100 && d.chars().all(okc) {
                        description = Some(d.to_string());
                    }
                }
            }
            let message = format!("OAuth {}{} {}", status.as_u16(), code.as_ref().map(|c| format!(" {c}")).unwrap_or_default(), base);
            return Err(OAuthHttpError { message, code, description });
        }
        serde_json::from_str(&text).map_err(|e| OAuthHttpError::plain(format!("OAuth 응답 파싱 실패: {e}")))
    }

    // ── 카카오 ──────────────────────────────────────────────────────

    /// Google과 같은 실패 규칙(TS 2026-12-13): code 없음 400, 서버 키 미설정 503, 서버 설정 오류 503, 공급자 거절 401
    pub async fn kakao(&self, db: &PgPool, code: Option<String>) -> AppResult<MemberRow> {
        let code = code.filter(|c| !crate::js::trim(c).is_empty()).ok_or_else(|| AppError::bad_input("인증 코드가 없습니다. 다시 시도해 주세요."))?;
        let c = cfg("KAKAO", "http://localhost:3000/oauth/kakao/callback");
        if c.id.is_empty() {
            return Err(AppError::status(503, "카카오 로그인이 아직 설정되지 않았습니다."));
        }
        let info = self.kakao_userinfo(&c, &code).await.map_err(|e| provider_failure("카카오", "Kakao", e))?;
        // TS `info.kakao_account ?? {}` — 객체가 아니면 아래 값은 모두 없음
        let account = present(info.get("kakao_account"));
        let get = |k: &str| account.and_then(|a| a.get(k));
        let name = get("profile")
            .and_then(|p| p.get("nickname"))
            .and_then(Value::as_str)
            .map(crate::js::trim)
            .filter(|n| !n.is_empty())
            .map(|n| slice_utf16(n, 50))
            .unwrap_or_else(|| "카카오 사용자".into());
        let id = js_str(info.get("id"));
        let email_val = get("email").and_then(Value::as_str);
        // 카카오가 확인한 이메일만 기존 계정에 연결한다
        let verified = get("is_email_verified") == Some(&Value::Bool(true)) && get("is_email_valid") != Some(&Value::Bool(false)) && email_val.is_some();
        let email = if verified { email_val.unwrap().trim().to_lowercase() } else { format!("{id}@kakao.user") };
        find_or_create(db, "kakao", &id, &email, Some(name)).await
    }

    async fn kakao_userinfo(&self, c: &Cfg, code: &str) -> Result<Value, OAuthHttpError> {
        // Serializer는 Send가 아니라 await 전에 글자로 끝낸다
        let form = {
            let mut f = form_urlencoded::Serializer::new(String::new());
            f.append_pair("grant_type", "authorization_code")
                .append_pair("client_id", &c.id)
                .append_pair("redirect_uri", &c.redirect)
                .append_pair("code", code);
            if !c.secret.is_empty() {
                f.append_pair("client_secret", &c.secret); // 카카오는 Client Secret을 켜 둔 앱만 필요
            }
            f.finish()
        };
        let url = "https://kauth.kakao.com/oauth/token";
        let token = self
            .fetch_json(self.http.post(url).header("Content-type", "application/x-www-form-urlencoded;charset=utf-8").body(form), url)
            .await?;
        let access = required(token.get("access_token"))?;
        let me = "https://kapi.kakao.com/v2/user/me";
        let info = self
            .fetch_json(
                self.http
                    .get(me)
                    .header("Authorization", format!("Bearer {}", js_str(Some(access))))
                    .header("Content-type", "application/x-www-form-urlencoded;charset=utf-8"),
                me,
            )
            .await?;
        required(info.get("id"))?;
        Ok(info)
    }

    // ── Google (운영 중) ─────────────────────────────────────────────

    pub async fn google(&self, db: &PgPool, code: Option<String>) -> AppResult<MemberRow> {
        let code = code.filter(|c| !c.trim().is_empty()).ok_or_else(|| AppError::bad_input("인증 코드가 없습니다. 다시 시도해 주세요."))?;
        let c = cfg("GOOGLE", "http://localhost:3000/oauth/google/callback");
        if c.id.is_empty() || c.secret.is_empty() {
            return Err(AppError::status(503, "Google 로그인이 아직 설정되지 않았습니다."));
        }
        let info = match self.google_userinfo(&c, &code).await {
            Ok(v) => v,
            Err(e) => {
                let reason = e.code.as_deref();
                // 서버 설정이 틀린 경우(비밀값·주소)는 다시 눌러도 안 되므로 구분해 알린다 — 값 자체는 로그에 남기지 않는다
                if let Some(r) = reason.filter(|r| GOOGLE_CONFIG_ERRORS.contains(r)) {
                    let detail = e.description.as_ref().map(|d| format!(" \"{d}\"")).unwrap_or_default();
                    tracing::error!("[OAUTH] Google 설정 오류 - {r}{detail} ({})", config_shape(&c));
                    return Err(AppError::status(503, "Google 로그인 설정에 문제가 있어요. 운영자에게 알려 주세요."));
                }
                tracing::warn!("[OAUTH] Google 인증 실패 - {}", e.message);
                if reason == Some("invalid_grant") {
                    return Err(AppError::status(401, "인증 코드가 만료됐거나 이미 사용됐어요. 다시 시도해 주세요."));
                }
                return Err(AppError::status(401, "Google 인증에 실패했습니다. 다시 시도해 주세요."));
            }
        };
        let provider_id = js_str(info.get("id"));
        let email_val = info.get("email").and_then(Value::as_str);
        let verified = info.get("verified_email") == Some(&Value::Bool(true)) && email_val.is_some_and(|e| e.contains('@'));
        let email = if verified { email_val.unwrap().trim().to_lowercase() } else { format!("{provider_id}@google.user") };
        let name = info
            .get("name")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|n| !n.is_empty())
            .map(|n| slice_utf16(n, 50))
            .unwrap_or_else(|| "Google 사용자".into());
        let m = find_or_create(db, "google", &provider_id, &email, Some(name)).await?;
        tracing::info!("[OAUTH] Google 로그인 - memberId={}", m.id);
        Ok(m)
    }

    async fn google_userinfo(&self, c: &Cfg, code: &str) -> Result<Value, OAuthHttpError> {
        let form = form_urlencoded::Serializer::new(String::new())
            .append_pair("grant_type", "authorization_code")
            .append_pair("client_id", &c.id)
            .append_pair("client_secret", &c.secret)
            .append_pair("redirect_uri", &c.redirect)
            .append_pair("code", code)
            .finish();
        let url = "https://oauth2.googleapis.com/token";
        let token = self.fetch_json(self.http.post(url).header("Content-Type", "application/x-www-form-urlencoded").body(form), url).await?;
        let access = required(token.get("access_token"))?;
        let ui = "https://www.googleapis.com/oauth2/v2/userinfo";
        let info = self.fetch_json(self.http.get(ui).header("Authorization", format!("Bearer {}", js_str(Some(access)))), ui).await?;
        required(info.get("id"))?;
        Ok(info)
    }

    // ── 네이버 ──────────────────────────────────────────────────────

    /// 카카오·Google과 같은 실패 규칙(TS 2026-12-13). 네이버는 토큰 오류도 HTTP 200 + {error}로 준다
    pub async fn naver(&self, db: &PgPool, code: Option<String>, state: Option<Value>) -> AppResult<MemberRow> {
        let code = code.filter(|c| !crate::js::trim(c).is_empty()).ok_or_else(|| AppError::bad_input("인증 코드가 없습니다. 다시 시도해 주세요."))?;
        let c = cfg("NAVER", "http://localhost:3000/oauth/naver/callback");
        if c.id.is_empty() || c.secret.is_empty() {
            return Err(AppError::status(503, "네이버 로그인이 아직 설정되지 않았습니다."));
        }
        let res = self.naver_userinfo(&c, &code, state).await.map_err(|e| provider_failure("네이버", "Naver", e))?;
        let provider_id = js_str(res.get("id"));
        let email = naver_email(res.get("email"), &provider_id);
        let name = if res.get("name").is_some() {
            js_str(res.get("name"))
        } else if res.get("nickname").is_some() {
            js_str(res.get("nickname"))
        } else {
            "네이버 사용자".into()
        };
        find_or_create(db, "naver", &provider_id, &email, Some(name)).await
    }

    async fn naver_userinfo(&self, c: &Cfg, code: &str, state: Option<Value>) -> Result<Value, OAuthHttpError> {
        let query = {
            let mut q = form_urlencoded::Serializer::new(String::new());
            q.append_pair("grant_type", "authorization_code")
                .append_pair("client_id", &c.id)
                .append_pair("client_secret", &c.secret)
                .append_pair("redirect_uri", &c.redirect)
                .append_pair("code", code);
            // TS `state != null && state.trim() !== ''` — 글자가 아니면 TypeError(공급자 실패로 401)
            match state {
                None | Some(Value::Null) => {}
                Some(Value::String(s)) => {
                    if !crate::js::trim(&s).is_empty() {
                        q.append_pair("state", &s);
                    }
                }
                Some(_) => return Err(OAuthHttpError::plain("state.trim is not a function")),
            }
            q.finish()
        };
        let url = format!("https://nid.naver.com/oauth2.0/token?{query}");
        let token = self.fetch_json(self.http.get(&url), &url).await?;
        if let Some(Value::String(e)) = token.get("error") {
            return Err(OAuthHttpError { message: format!("OAuth naver token {e}"), code: oauth_code(e), description: None });
        }
        let access = required(token.get("access_token"))?;
        let me = "https://openapi.naver.com/v1/nid/me";
        let root = self.fetch_json(self.http.get(me).header("Authorization", format!("Bearer {}", js_str(Some(access)))), me).await?;
        let res = required(root.get("response"))?.clone();
        required(res.get("id"))?;
        Ok(res)
    }

    // ── Apple ───────────────────────────────────────────────────────

    /// id_token 검증 후 회원. 어떤 실패든 Err(호출하는 쪽이 ?error=apple_login_failed로 보낸다)
    pub async fn apple(&self, db: &PgPool, id_token: Option<String>, user_json: Option<String>) -> Result<MemberRow, String> {
        let id_token = id_token.filter(|t| !t.trim().is_empty()).ok_or("Apple id_token이 없습니다.")?;
        let client_id = std::env::var("APPLE_CLIENT_ID").unwrap_or_default().trim().to_string();
        if client_id.is_empty() {
            tracing::warn!("[OAUTH] Apple 로그인 요청 거절 - APPLE_CLIENT_ID 미설정");
            return Err("Apple 로그인이 설정되지 않았습니다.".into());
        }
        let claims = match self.verify_apple(id_token.trim(), &client_id).await {
            Ok(c) => c,
            Err(e) => {
                tracing::warn!("[OAUTH] Apple id_token 거절 - {e}");
                return Err(e);
            }
        };
        let provider_id = js_str(claims.get("sub"));
        let email = if apple_email_verified(&claims) {
            claims["email"].as_str().unwrap().trim().to_lowercase()
        } else {
            format!("{provider_id}@privaterelay.appleid.com")
        };
        let mut name = "Apple 사용자".to_string();
        if let Some(u) = user_json.filter(|u| !u.trim().is_empty()) {
            if let Ok(v) = serde_json::from_str::<Value>(&u) {
                if let Some(n) = v.get("name").filter(|n| js_truthy(n)) {
                    let part = |k: &str| present(n.get(k)).map(|x| js_str(Some(x))).unwrap_or_default();
                    let full = format!("{} {}", part("firstName"), part("lastName")).trim().to_string();
                    if !full.is_empty() {
                        name = full;
                    }
                }
            }
        }
        find_or_create(db, "apple", &provider_id, &email, Some(name)).await.map_err(|e| e.message)
    }

    /// 서명·iss·aud·exp가 맞으면 클레임
    pub async fn verify_apple(&self, id_token: &str, audience: &str) -> Result<Value, String> {
        let header = jsonwebtoken::decode_header(id_token).map_err(|_| "Apple id_token 형식 오류".to_string())?;
        let kid = header.kid.filter(|k| !k.is_empty()).ok_or("Apple id_token 형식 오류")?;
        if header.alg != Algorithm::RS256 {
            return Err("Apple id_token 형식 오류".into());
        }
        let key = self.apple_key(&kid).await?.ok_or("Apple 공개키를 찾지 못함")?;
        let mut v = Validation::new(Algorithm::RS256);
        v.leeway = 0;
        v.validate_nbf = true;
        v.set_issuer(&[APPLE_ISSUER]);
        v.set_audience(&[audience]);
        let data = jsonwebtoken::decode::<Value>(id_token, &key, &v).map_err(|e| format!("Apple id_token 검증 실패: {e}"))?;
        match data.claims.get("sub").and_then(Value::as_str) {
            Some(s) if !s.is_empty() => Ok(data.claims),
            _ => Err("Apple id_token에 sub가 없음".into()),
        }
    }

    /// Apple JWKS — 1시간 캐시, 모르는 kid가 와도 5분에 한 번만 다시 받는다(가짜 kid로 매번 Apple을 부르게 못 하게)
    async fn apple_key(&self, kid: &str) -> Result<Option<DecodingKey>, String> {
        let mut g = self.apple.lock().await;
        let age = g.fetched_at.map(|t| t.elapsed()).unwrap_or(Duration::MAX);
        if age > Duration::from_secs(3600) || (!g.keys.contains_key(kid) && age > Duration::from_secs(300)) {
            let r = self.http.get(APPLE_JWKS_URL).timeout(Duration::from_secs(5)).send().await.map_err(|e| format!("Apple JWKS {e}"))?;
            if !r.status().is_success() {
                return Err(format!("Apple JWKS {}", r.status().as_u16()));
            }
            let body: Value = r.json().await.map_err(|e| format!("Apple JWKS {e}"))?;
            g.keys = parse_jwks(&body);
            g.fetched_at = Some(Instant::now());
        }
        Ok(g.keys.get(kid).cloned())
    }

    #[cfg(test)]
    pub async fn set_apple_keys(&self, body: &Value) {
        let mut g = self.apple.lock().await;
        g.keys = parse_jwks(body);
        g.fetched_at = Some(Instant::now());
    }
}

fn parse_jwks(body: &Value) -> HashMap<String, DecodingKey> {
    let mut next = HashMap::new();
    for k in body.get("keys").and_then(Value::as_array).into_iter().flatten() {
        let (Some(kid), Some("RSA"), Some(n), Some(e)) =
            (k.get("kid").and_then(Value::as_str), k.get("kty").and_then(Value::as_str), k.get("n").and_then(Value::as_str), k.get("e").and_then(Value::as_str))
        else {
            continue;
        };
        if let Ok(key) = DecodingKey::from_rsa_components(n, e) {
            next.insert(kid.to_string(), key);
        }
    }
    next
}

fn js_truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

/// Apple은 true 또는 "true"로 보낸다
pub fn apple_email_verified(c: &Value) -> bool {
    let v = c.get("email_verified");
    (v == Some(&Value::Bool(true)) || v.and_then(Value::as_str) == Some("true"))
        && c.get("email").and_then(Value::as_str).is_some_and(|e| e.contains('@'))
}

/// 네이버는 이메일 확인 여부를 주지 않는다 — 네이버가 직접 관리하는 @naver.com 주소만 쓰고, 그 밖은 자리표시 주소
pub fn naver_email(v: Option<&Value>, provider_id: &str) -> String {
    // TS `/^[^@\s]+@naver\.com$/` — 앞부분에 @·공백이 없어야 한다
    let email = v.and_then(Value::as_str).map(|e| crate::js::trim(e).to_lowercase()).unwrap_or_default();
    match email.strip_suffix("@naver.com") {
        Some(local) if !local.is_empty() && !local.chars().any(|c| c == '@' || crate::js::is_space(c)) => email,
        _ => format!("{provider_id}@naver.user"),
    }
}

/// OAuth 표준 오류 코드 — TS `/^[a-z_]{1,40}$/`에 맞을 때만
fn oauth_code(e: &str) -> Option<String> {
    (!e.is_empty() && e.len() <= 40 && e.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')).then(|| e.to_string())
}

/// TS required — 없거나 null이면 파싱 실패
fn required(v: Option<&Value>) -> Result<&Value, OAuthHttpError> {
    present(v).ok_or_else(|| OAuthHttpError::plain("OAuth 응답 파싱 실패"))
}

/// 토큰 교환에서 이 오류면 코드가 아니라 서버 설정 문제 — 카카오·네이버도 같은 표준 코드
const CONFIG_ERRORS: [&str; 3] = GOOGLE_CONFIG_ERRORS;

/// TS providerFailure — 서버 설정 오류(다시 눌러도 안 됨)만 503, 나머지는 401. 비밀값은 로그에 남기지 않는다
fn provider_failure(label: &str, tag: &str, e: OAuthHttpError) -> AppError {
    let reason = e.code.as_deref();
    if let Some(r) = reason.filter(|r| CONFIG_ERRORS.contains(r)) {
        tracing::error!("[OAUTH] {tag} 설정 오류 - {r}");
        return AppError::status(503, &format!("{label} 로그인 설정에 문제가 있어요. 운영자에게 알려 주세요."));
    }
    tracing::warn!("[OAUTH] {tag} 인증 실패 - {}", e.message);
    if reason == Some("invalid_grant") {
        return AppError::status(401, "인증 코드가 만료됐거나 이미 사용됐어요. 다시 시도해 주세요.");
    }
    AppError::status(401, &format!("{label} 인증에 실패했습니다. 다시 시도해 주세요."))
}

/// 공급자 id로 찾고, 없으면 이메일로 찾고(이메일은 위에서 확인된 것만 들어온다), 없으면 만든다
pub async fn find_or_create(db: &PgPool, provider: &str, provider_id: &str, email: &str, name: Option<String>) -> AppResult<MemberRow> {
    let by_provider = sqlx::query_as::<_, MemberRow>(concat!(
        "SELECT ",
        member_columns!(),
        " FROM members WHERE provider = $1 AND provider_id = $2 ORDER BY id LIMIT 1"
    ))
    .bind(provider)
    .bind(provider_id)
    .fetch_optional(db)
    .await?;
    if let Some(m) = by_provider {
        return Ok(m);
    }
    if let Some(m) = member::by_email(db, email).await? {
        return Ok(m);
    }
    let t = member::now_ms();
    let m = sqlx::query_as::<_, MemberRow>(concat!(
        "INSERT INTO members (email, name, tel, password, status, authority, provider, provider_id, \
         public_profile, email_notifications, created_at, updated_at) \
         VALUES ($1, $2, '', NULL, 'ACTIVE', 'US', $3, $4, true, true, $5, $5) RETURNING ",
        member_columns!()
    ))
    .bind(email)
    .bind(name)
    .bind(provider)
    .bind(provider_id)
    .bind(t)
    .fetch_one(db)
    .await?;
    Ok(m)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn js_str_like_template_literal() {
        assert_eq!(js_str(None), "undefined");
        assert_eq!(js_str(Some(&json!(null))), "null");
        assert_eq!(js_str(Some(&json!(12345678901u64))), "12345678901");
        assert_eq!(js_str(Some(&json!("abc"))), "abc");
    }

    #[test]
    fn naver_only_naver_dot_com() {
        assert_eq!(naver_email(Some(&json!(" Me@Naver.com ")), "n1"), "me@naver.com");
        assert_eq!(naver_email(Some(&json!("victim@gmail.com")), "n1"), "n1@naver.user");
        assert_eq!(naver_email(Some(&json!("@naver.com")), "n1"), "n1@naver.user");
        assert_eq!(naver_email(None, "n1"), "n1@naver.user");
    }

    #[test]
    fn apple_verified_flag() {
        assert!(apple_email_verified(&json!({"email": "a@b.c", "email_verified": "true"})));
        assert!(apple_email_verified(&json!({"email": "a@b.c", "email_verified": true})));
        assert!(!apple_email_verified(&json!({"email": "a@b.c", "email_verified": "false"})));
        assert!(!apple_email_verified(&json!({"email": "a@b.c"})));
    }

    /// 테스트 전용 RSA 키(tests/fixtures) — 실제 Apple 키가 아니다
    const TEST_DER: &[u8] = include_bytes!("../tests/fixtures/apple-test-key.der");
    const TEST_N: &str = include_str!("../tests/fixtures/apple-test-key.n");

    fn sign(claims: &Value, kid: &str) -> String {
        let mut h = jsonwebtoken::Header::new(Algorithm::RS256);
        h.kid = Some(kid.into());
        jsonwebtoken::encode(&h, claims, &jsonwebtoken::EncodingKey::from_rsa_der(TEST_DER)).unwrap()
    }

    #[tokio::test]
    async fn apple_signature_iss_aud_exp() {
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
        let o = OAuth::new(reqwest::Client::new());
        o.set_apple_keys(&json!({"keys": [{"kty": "RSA", "kid": "k1", "n": TEST_N.trim(), "e": "AQAB", "alg": "RS256"}]})).await;
        let exp = chrono::Utc::now().timestamp() + 600;
        let good = json!({"iss": APPLE_ISSUER, "aud": "com.happiness.web", "sub": "apple-1", "exp": exp, "email": "a@b.c", "email_verified": "true"});
        let c = o.verify_apple(&sign(&good, "k1"), "com.happiness.web").await.unwrap();
        assert_eq!(c["sub"], "apple-1");
        // 대상(aud)·발급자·만료·sub가 틀리면 거절
        assert!(o.verify_apple(&sign(&good, "k1"), "other.app").await.is_err());
        let mut bad_iss = good.clone();
        bad_iss["iss"] = json!("https://evil.example");
        assert!(o.verify_apple(&sign(&bad_iss, "k1"), "com.happiness.web").await.is_err());
        let mut expired = good.clone();
        expired["exp"] = json!(exp - 1200);
        assert!(o.verify_apple(&sign(&expired, "k1"), "com.happiness.web").await.is_err());
        let mut no_sub = good.clone();
        no_sub["sub"] = json!("");
        assert!(o.verify_apple(&sign(&no_sub, "k1"), "com.happiness.web").await.is_err());
        // 서명을 바꾸면 거절, 서명 없는 토큰(alg none)도 거절
        let t = sign(&good, "k1");
        let tampered = format!("{}x", &t[..t.len() - 1]);
        assert!(o.verify_apple(&tampered, "com.happiness.web").await.is_err());
        use base64::Engine;
        let b = |v: &Value| base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(v.to_string());
        let none = format!("{}.{}.sig", b(&json!({"alg": "none", "kid": "k1"})), b(&good));
        assert!(o.verify_apple(&none, "com.happiness.web").await.is_err());
    }

    #[test]
    fn google_name_cut() {
        assert_eq!(slice_utf16("가나다", 2), "가나");
        assert_eq!(config_shape(&Cfg { id: "x".into(), secret: "GOCSPX-abc".into(), redirect: "r".into() }), "id=x redirect=r secret=GOCSPX/10자");
    }
}
