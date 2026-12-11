//! 요청 본문 — TS(Express json·urlencoded 파서 + common/json-body.ts)와 같은 결과.
//! JSON(100KB까지, 객체·배열만)과 폼을 객체로 읽고, 그 외 Content-Type이나 빈 본문은 빈 객체로 본다.
//! 깨진 JSON → 400 C002, 100KB 초과 → 400 F002 (TS exception.filter.ts).

use axum::body::Body;
use axum::http::HeaderMap;
use serde_json::{Map, Value};

use crate::error::{AppError, AppResult};
use crate::response::ErrorCode;

const LIMIT: usize = 100 * 1024;

pub type Json = Map<String, Value>;

/// (JSON인지, 폼인지) — Content-Type 본체만 본다
fn kind(headers: &HeaderMap) -> (bool, bool) {
    let ct = headers
        .get(axum::http::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|v| v.split(';').next().unwrap_or("").trim().to_ascii_lowercase())
        .unwrap_or_default();
    (ct == "application/json", ct == "application/x-www-form-urlencoded")
}

pub async fn read(headers: &HeaderMap, body: Body) -> AppResult<Json> {
    let (is_json, is_form) = kind(headers);
    if !is_json && !is_form {
        return Ok(Map::new());
    }
    // 넘으면 남은 본문을 버린 뒤 F002 — 응답 전에 연결을 끊지 않는다(Node와 같음)
    let bytes = crate::multipart::collect(body, LIMIT).await?;
    parse(is_form, &bytes)
}

/// 본문 전체를 값으로 — 배열 본문이 필요한 경로(사진 순서)용. 본문이 없거나 JSON·폼이 아니면 None(Express 5의 req.body undefined),
/// 빈 JSON은 빈 객체(body-parser가 `{}`), 폼은 객체
pub async fn read_value(headers: &HeaderMap, body: Body) -> AppResult<Option<Value>> {
    let (is_json, is_form) = kind(headers);
    if !is_json && !is_form {
        return Ok(None);
    }
    let bytes = crate::multipart::collect(body, LIMIT).await?;
    if is_form {
        return Ok(Some(Value::Object(parse(true, &bytes)?)));
    }
    if decode(&bytes).is_empty() {
        return Ok(Some(Value::Object(Map::new())));
    }
    json_value(&bytes).map(Some)
}

/// body-parser가 읽은 글자 — iconv-lite처럼 맨 앞 BOM 하나를 떼고, 깨진 UTF-8 바이트는 U+FFFD로 바꾼다
fn decode(bytes: &[u8]) -> std::borrow::Cow<'_, str> {
    String::from_utf8_lossy(bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes))
}

/// body-parser strict JSON — 빈 본문만 `{}`, 공백뿐이거나 첫 글자가 `{`·`[`가 아니면 400 C002.
/// 짝 없는 서로게이트(`"\ud800"`)는 JSON.parse가 받아 주므로 U+FFFD로 바꿔 읽는다(DB에 넣으면 TS도 U+FFFD)
fn json_value(bytes: &[u8]) -> AppResult<Value> {
    let text = decode(bytes);
    if text.is_empty() {
        return Ok(Value::Object(Map::new()));
    }
    let trimmed = text.trim_start_matches([' ', '\t', '\n', '\r']);
    if !trimmed.starts_with('{') && !trimmed.starts_with('[') {
        return Err(AppError::of(ErrorCode::INVALID_INPUT));
    }
    crate::ai::parse_json(&text).ok_or_else(|| AppError::of(ErrorCode::INVALID_INPUT))
}

fn parse(is_form: bool, bytes: &[u8]) -> AppResult<Json> {
    if is_form {
        let mut m = Map::new();
        for (k, v) in form_urlencoded::parse(decode(bytes).as_bytes()) {
            m.insert(k.into_owned(), Value::from(v.into_owned()));
        }
        return Ok(m);
    }
    match json_value(bytes)? {
        Value::Object(m) => Ok(m),
        _ => Ok(Map::new()),
    }
}

/// Rust가 맡은 경로 앞 — Express body-parser는 라우팅 전에 **모든** 요청(GET·DELETE 포함)의 JSON·폼 본문을 읽어서,
/// 깨진 JSON이면 핸들러가 본문을 쓰지 않아도 400 C002, 100KB를 넘으면 400 F002다. 같은 검사를 하고 본문은 그대로 넘긴다.
/// (multipart 등 그 밖의 Content-Type은 손대지 않는다 — 업로드 경로가 직접 읽는다)
pub async fn precheck(req: axum::extract::Request, next: axum::middleware::Next) -> axum::response::Response {
    let (parts, body) = req.into_parts();
    match check(&parts.headers, body).await {
        Ok(body) => next.run(axum::extract::Request::from_parts(parts, body)).await,
        Err(res) => res,
    }
}

/// 위 검사 — 통과하면 같은 본문을 돌려준다(JSON·폼은 읽은 바이트, 그 밖의 Content-Type은 스트림 그대로). TS 없이 도는 모드의 없는 경로(proxy.rs)도 쓴다
pub async fn check(headers: &HeaderMap, body: Body) -> Result<Body, axum::response::Response> {
    use axum::response::IntoResponse;
    let (is_json, is_form) = kind(headers);
    if !is_json && !is_form {
        return Ok(body);
    }
    let bytes = crate::multipart::collect(body, LIMIT).await.map_err(IntoResponse::into_response)?;
    parse(is_form, &bytes).map_err(IntoResponse::into_response)?;
    Ok(Body::from(bytes))
}

/// String 필드 — 숫자·불리언은 글자로 바꾸고, 객체·배열은 400 C002 (TS jsonString, Jackson 기본 변환)
pub fn string(m: &Json, key: &str) -> AppResult<Option<String>> {
    match m.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.clone())),
        Some(Value::Number(n)) => Ok(Some(n.to_string())),
        Some(Value::Bool(b)) => Ok(Some(b.to_string())),
        Some(_) => Err(AppError::of(ErrorCode::INVALID_INPUT)),
    }
}

/// JS 참·거짓 판정 (`if (body.allDevices)`)
pub fn truthy(m: &Json, key: &str) -> bool {
    match m.get(key) {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// JS String.prototype.trim() 이 빈 문자열인지 (null도 빈 값)
pub fn is_blank(s: Option<&str>) -> bool {
    s.is_none_or(|s| s.trim().is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    fn h(ct: &str) -> HeaderMap {
        let mut m = HeaderMap::new();
        m.insert(axum::http::header::CONTENT_TYPE, HeaderValue::from_str(ct).unwrap());
        m
    }

    #[tokio::test]
    async fn parses_like_express() {
        let j = read(&h("application/json; charset=utf-8"), Body::from(r#"{"a":1}"#)).await.unwrap();
        assert_eq!(j.get("a"), Some(&Value::from(1)));
        assert!(read(&h("application/json"), Body::from("")).await.unwrap().is_empty());
        assert!(read(&h("application/json"), Body::from("[1]")).await.unwrap().is_empty());
        assert_eq!(read(&h("application/json"), Body::from("{bad")).await.unwrap_err().code, "C002");
        assert_eq!(read(&h("application/json"), Body::from("\"str\"")).await.unwrap_err().code, "C002");
        assert!(read(&h("text/plain"), Body::from("{\"a\":1}")).await.unwrap().is_empty());
        let big = format!("{{\"a\":\"{}\"}}", "x".repeat(LIMIT));
        assert_eq!(read(&h("application/json"), Body::from(big)).await.unwrap_err().code, "F002");
        let f = read(&h("application/x-www-form-urlencoded"), Body::from("email=a%40b.com&x=+1")).await.unwrap();
        assert_eq!(f.get("email"), Some(&Value::from("a@b.com")));
        assert_eq!(f.get("x"), Some(&Value::from(" 1")));
        // body-parser: 공백뿐인 본문은 strict 위반(400), BOM 하나는 떼고, 깨진 UTF-8은 U+FFFD, 짝 없는 서로게이트는 받는다
        assert_eq!(read(&h("application/json"), Body::from("   ")).await.unwrap_err().code, "C002");
        assert_eq!(read(&h("application/json"), Body::from("\n")).await.unwrap_err().code, "C002");
        assert!(read(&h("application/json"), Body::from("\u{feff}")).await.unwrap().is_empty());
        assert_eq!(read(&h("application/json"), Body::from("\u{feff}{\"a\":2}")).await.unwrap().get("a"), Some(&Value::from(2)));
        assert_eq!(read(&h("application/json"), Body::from("\u{feff}\u{feff}{}")).await.unwrap_err().code, "C002");
        let bad = read(&h("application/json"), Body::from(b"{\"a\":\"x\xFFy\"}".to_vec())).await.unwrap();
        assert_eq!(bad.get("a"), Some(&Value::from("x\u{FFFD}y")));
        let lone = read(&h("application/json"), Body::from(r#"{"a":"\ud800"}"#)).await.unwrap();
        assert_eq!(lone.get("a"), Some(&Value::from("\u{FFFD}")));
        let bf = read(&h("application/x-www-form-urlencoded"), Body::from("\u{feff}bio=x")).await.unwrap();
        assert_eq!(bf.get("bio"), Some(&Value::from("x")));
        assert_eq!(read_value(&h("application/json"), Body::from(" ")).await.unwrap_err().code, "C002");
        assert_eq!(read_value(&h("application/json"), Body::from("\u{feff}[1]")).await.unwrap(), Some(serde_json::json!([1])));
    }

    #[test]
    fn coerces_like_jackson() {
        let m: Json = serde_json::from_str(r#"{"s":"x","n":12,"b":true,"o":{},"z":null,"e":""}"#).unwrap();
        assert_eq!(string(&m, "s").unwrap().as_deref(), Some("x"));
        assert_eq!(string(&m, "n").unwrap().as_deref(), Some("12"));
        assert_eq!(string(&m, "b").unwrap().as_deref(), Some("true"));
        assert_eq!(string(&m, "z").unwrap(), None);
        assert!(string(&m, "o").is_err());
        assert!(truthy(&m, "b") && truthy(&m, "n") && !truthy(&m, "e") && !truthy(&m, "z") && truthy(&m, "o"));
    }
}
