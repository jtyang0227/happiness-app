//! Spring ApiResponse / TS common/api-response.ts 와 같은 모양, Spring ErrorCode 표 (TS common/app-error.ts)

use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use serde_json::{Map, Value, json};

use crate::time::local_date_time;

#[derive(Clone, Copy, Debug)]
pub struct ErrorCode {
    pub status: u16,
    pub code: &'static str,
    pub message: &'static str,
}

#[allow(dead_code)]
impl ErrorCode {
    pub const INTERNAL_SERVER_ERROR: Self = Self { status: 500, code: "C001", message: "서버 내부 오류가 발생했습니다." };
    pub const INVALID_INPUT: Self = Self { status: 400, code: "C002", message: "잘못된 입력값입니다." };
    pub const NOT_FOUND: Self = Self { status: 404, code: "C004", message: "요청한 리소스를 찾을 수 없습니다." };
    pub const UNAUTHORIZED: Self = Self { status: 401, code: "A001", message: "인증이 필요합니다." };
    pub const INVALID_TOKEN: Self = Self { status: 401, code: "A002", message: "유효하지 않은 토큰입니다." };
    pub const EXPIRED_TOKEN: Self = Self { status: 401, code: "A003", message: "만료된 토큰입니다." };
    pub const INVALID_REFRESH_TOKEN: Self = Self { status: 401, code: "A004", message: "유효하지 않은 리프레시 토큰입니다." };
    pub const LOGIN_FAILED: Self = Self { status: 401, code: "A005", message: "이메일 또는 비밀번호가 올바르지 않습니다." };
    pub const ACCOUNT_LOCKED: Self = Self { status: 423, code: "A006", message: "계정이 잠겼습니다. 잠시 후 다시 시도해주세요." };
    pub const FORBIDDEN: Self = Self { status: 403, code: "B001", message: "접근 권한이 없습니다." };
    pub const TOO_MANY_REQUESTS: Self = Self { status: 429, code: "R001", message: "요청이 너무 많습니다. 잠시 후 다시 시도해주세요." };
    pub const MEMBER_NOT_FOUND: Self = Self { status: 404, code: "M001", message: "사용자를 찾을 수 없습니다." };
    pub const FILE_SIZE_EXCEEDED: Self = Self { status: 400, code: "F002", message: "파일 크기가 초과되었습니다." };
}

fn now() -> String {
    local_date_time(chrono::Utc::now())
}

/// 성공 본문 — data가 null이면 키를 뺀다 (@JsonInclude NON_NULL)
#[allow(dead_code)]
pub fn ok(data: Option<Value>) -> Value {
    let mut m = Map::new();
    m.insert("success".into(), Value::Bool(true));
    m.insert("code".into(), Value::from("200"));
    m.insert("message".into(), Value::from("성공"));
    if let Some(d) = data.filter(|d| !d.is_null()) {
        m.insert("data".into(), d);
    }
    m.insert("timestamp".into(), Value::from(now()));
    Value::Object(m)
}

pub fn fail_body(code: &str, message: &str) -> Value {
    json!({ "success": false, "code": code, "message": message, "timestamp": now() })
}

/// Express res.status(n).json(...)과 같은 Content-Type
pub fn json_response(status: u16, body: &Value) -> Response {
    let mut res = (StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR), body.to_string()).into_response();
    res.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json; charset=utf-8"));
    res
}

pub fn fail(e: ErrorCode) -> Response {
    json_response(e.status, &fail_body(e.code, e.message))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ok_omits_null_data() {
        let v = ok(None);
        assert_eq!(v["success"], true);
        assert!(v.get("data").is_none());
        assert_eq!(ok(Some(json!({"a":1})))["data"]["a"], 1);
        assert!(ok(Some(Value::Null)).get("data").is_none());
    }

    #[test]
    fn fail_shape() {
        let v = fail_body("R001", "x");
        assert_eq!(v["success"], false);
        assert_eq!(v["code"], "R001");
        assert!(v["timestamp"].as_str().unwrap().contains('T'));
    }
}
