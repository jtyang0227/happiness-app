//! TS auth/jwt.service.ts (= Spring JwtTokenProvider)와 같은 토큰 — 같은 비밀키 바이트·알고리즘·클레임이라
//! Rust·TS 어느 쪽이 발급했든 양쪽에서 통한다(전환·되돌리기에 로그아웃 없음).

use jsonwebtoken::errors::ErrorKind;
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey, Header, Validation, decode, encode};
use serde_json::{Map, Value};
use std::collections::HashSet;

pub const DEV_DEFAULT_SECRET: &str = "happiness-app-dev-secret-key-must-be-at-least-256-bits-long-for-hs256";

#[derive(Clone)]
pub struct Jwt {
    enc: EncodingKey,
    dec: DecodingKey,
    alg: Algorithm,
    validation: Validation,
    pub issuer: String,
    pub access_ttl_ms: i64,
    pub refresh_ttl_ms: i64,
}

#[derive(Debug, Clone)]
pub struct Claims {
    pub sub: String,
    pub email: Option<String>,
    pub typ: Option<String>,
    pub role: Option<String>,
    pub jti: Option<String>,
    pub iat: Option<i64>,
    pub exp: Option<i64>,
}

impl Claims {
    pub fn member_id(&self) -> Option<i64> {
        self.sub.trim().parse::<i64>().ok()
    }

    /// 만료까지 남은 밀리초 (TS remainingMs)
    pub fn remaining_ms(&self) -> i64 {
        self.exp.map(|e| (e * 1000 - chrono::Utc::now().timestamp_millis()).max(0)).unwrap_or(0)
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum JwtError {
    Expired,
    Invalid,
}

fn random_secret() -> String {
    let mut bytes = Vec::with_capacity(64);
    for _ in 0..4 {
        bytes.extend_from_slice(uuid::Uuid::new_v4().as_bytes());
    }
    hex::encode(bytes)
}

impl Jwt {
    pub fn new(secret: &str, issuer: &str, access_ttl_ms: i64, refresh_ttl_ms: i64, production: bool) -> Self {
        // 빈 문자열(.env 예시 그대로)도 기본값 — Spring ${JWT_SECRET:기본값}과 같은 동작
        let mut secret = if secret.is_empty() { DEV_DEFAULT_SECRET.to_string() } else { secret.to_string() };
        let weak = secret == DEV_DEFAULT_SECRET || secret.len() < 32;
        if production && weak {
            // Spring·TS와 같은 정책 — 서버는 띄우되 공개 기본값으로는 서명하지 않는다(재시작마다 로그인이 풀림)
            secret = random_secret();
            tracing::error!("[SECURITY] JWT_SECRET이 비어 있거나 공개된 기본값/32바이트 미만입니다. 임시 난수 키를 사용합니다.");
        }
        let key = secret.as_bytes();
        // jjwt Keys.hmacShaKeyFor처럼 키 길이로 알고리즘을 고른다 (64바이트↑ HS512, 48↑ HS384, 그 외 HS256)
        let alg = if key.len() >= 64 {
            Algorithm::HS512
        } else if key.len() >= 48 {
            Algorithm::HS384
        } else {
            Algorithm::HS256
        };
        // Node jsonwebtoken.verify와 같게 — 서명·만료(여유 0)·nbf만 본다. iss·aud는 확인하지 않는다
        let mut validation = Validation::new(alg);
        validation.algorithms = vec![Algorithm::HS256, Algorithm::HS384, Algorithm::HS512];
        validation.leeway = 0;
        validation.validate_exp = true;
        validation.validate_nbf = true;
        validation.validate_aud = false;
        validation.required_spec_claims = HashSet::new();
        Jwt {
            enc: EncodingKey::from_secret(key).expect("HMAC 키"),
            dec: DecodingKey::from_secret(key).expect("HMAC 키"),
            alg,
            validation,
            issuer: issuer.to_string(),
            access_ttl_ms,
            refresh_ttl_ms,
        }
    }

    fn sign(&self, member_id: i64, email: &str, typ: &str, ttl_ms: i64, role: Option<&str>) -> String {
        let now = chrono::Utc::now().timestamp();
        let mut p = Map::new();
        p.insert("jti".into(), Value::from(uuid::Uuid::new_v4().to_string()));
        p.insert("iss".into(), Value::from(self.issuer.clone()));
        p.insert("sub".into(), Value::from(member_id.to_string()));
        p.insert("email".into(), Value::from(email));
        p.insert("type".into(), Value::from(typ));
        p.insert("iat".into(), Value::from(now));
        p.insert("exp".into(), Value::from(now + ttl_ms / 1000));
        if let Some(r) = role.filter(|r| !r.is_empty()) {
            p.insert("role".into(), Value::from(r));
        }
        encode(&Header::new(self.alg), &p, &self.enc).expect("HMAC 서명은 실패하지 않는다")
    }

    pub fn access_token(&self, member_id: i64, email: &str, role: &str) -> String {
        self.sign(member_id, email, "ACCESS", self.access_ttl_ms, Some(role))
    }

    pub fn refresh_token(&self, member_id: i64, email: &str) -> String {
        self.sign(member_id, email, "REFRESH", self.refresh_ttl_ms, None)
    }

    pub fn verify(&self, token: &str) -> Result<Claims, JwtError> {
        let data = decode::<Map<String, Value>>(token, &self.dec, &self.validation).map_err(|e| match e.kind() {
            ErrorKind::ExpiredSignature => JwtError::Expired,
            _ => JwtError::Invalid,
        })?;
        let c = data.claims;
        let s = |k: &str| c.get(k).and_then(Value::as_str).map(str::to_string);
        let n = |k: &str| c.get(k).and_then(Value::as_i64);
        Ok(Claims {
            sub: match c.get("sub") {
                Some(Value::String(v)) => v.clone(),
                Some(Value::Number(v)) => v.to_string(),
                _ => String::new(),
            },
            email: s("email"),
            typ: s("type"),
            role: s("role"),
            jti: s("jti"),
            iat: n("iat"),
            exp: n("exp"),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dev_secret_is_hs512_and_round_trips() {
        let j = Jwt::new("", "happiness-app", 1_800_000, 604_800_000, false);
        assert_eq!(j.alg, Algorithm::HS512); // 기본 키 69바이트
        let t = j.access_token(7, "a@b.com", "US");
        let header = jsonwebtoken::decode_header(&t).unwrap();
        assert_eq!(header.alg, Algorithm::HS512);
        let c = j.verify(&t).unwrap();
        assert_eq!(c.member_id(), Some(7));
        assert_eq!(c.typ.as_deref(), Some("ACCESS"));
        assert_eq!(c.role.as_deref(), Some("US"));
        assert!(c.remaining_ms() > 1_700_000);
        let r = j.refresh_token(7, "a@b.com");
        assert_eq!(j.verify(&r).unwrap().role, None);
    }

    #[test]
    fn rejects_other_key_and_expired() {
        let a = Jwt::new("first-secret-key-that-is-long-enough-1234", "x", 1000, 1000, false);
        let b = Jwt::new("other-secret-key-that-is-long-enough-1234", "x", 1000, 1000, false);
        assert_eq!(b.verify(&a.access_token(1, "e", "US")).unwrap_err(), JwtError::Invalid);
        let expired = Jwt::new("first-secret-key-that-is-long-enough-1234", "x", -5000, -5000, false);
        assert_eq!(a.verify(&expired.access_token(1, "e", "US")).unwrap_err(), JwtError::Expired);
        assert_eq!(a.verify("x.y.z").unwrap_err(), JwtError::Invalid);
    }

    #[test]
    fn weak_secret_in_production_is_replaced() {
        let dev = Jwt::new("", "x", 1000, 1000, false);
        let prod = Jwt::new("", "x", 1000, 1000, true);
        assert_eq!(prod.verify(&dev.access_token(1, "e", "US")).unwrap_err(), JwtError::Invalid);
    }
}
