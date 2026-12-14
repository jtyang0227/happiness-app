//! TS common/safe-url.ts normalizeHttpUrl — 회원이 적는 링크(웹사이트·기사·수상·신고 증거)는 화면에서 <a href>로 열리므로 http(s)만.
//! `javascript:`·`data:`는 400, 스킴 없이 "mysite.com"이면 https://를 붙인다. 빈 값은 None(비우기).
//! 주소 해석은 Node `new URL`과 같은 WHATWG 규칙(url 크레이트) — 스킴만 보고, 저장하는 값은 손대지 않은 입력이다.

use serde_json::Value;

use crate::error::{AppError, AppResult};
use crate::js;

/// label은 받침 없는 말로 끝낸다("웹사이트 주소", "기사 링크") — 조사가 TS 문구와 같다
pub fn normalize_http_url(raw: Option<&Value>, label: &str, max: usize) -> AppResult<Option<String>> {
    let s = match raw {
        None | Some(Value::Null) => return Ok(None),
        Some(Value::String(s)) => s,
        Some(_) => return Err(AppError::bad_input(format!("{label}가 올바른 주소가 아닙니다."))),
    };
    let v = js::trim(s);
    if v.is_empty() {
        return Ok(None);
    }
    // 정규식 /[\u0000- \u007f]/ — 제어 문자·공백
    if v.chars().any(|c| c <= ' ' || c == '\u{7f}') {
        return Err(AppError::bad_input(format!("{label}에 공백이나 줄바꿈을 넣을 수 없습니다.")));
    }
    let value = if has_scheme(v) { v.to_string() } else { format!("https://{}", v.trim_start_matches('/')) };
    let Ok(parsed) = url::Url::parse(&value) else {
        return Err(AppError::bad_input(format!("{label}가 올바른 주소가 아닙니다.")));
    };
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err(AppError::bad_input(format!("{label}는 http:// 또는 https://로 시작하는 주소만 쓸 수 있습니다.")));
    }
    if value.encode_utf16().count() > max {
        return Err(AppError::bad_input(format!("{label}는 {max}자 이하여야 합니다.")));
    }
    Ok(Some(value))
}

/// /^[a-z][a-z0-9+-]*:/i — "mysite.com:8080"을 스킴으로 읽지 않게 점은 넣지 않는다(i 플래그는 ASCII만 접는다)
fn has_scheme(v: &str) -> bool {
    let b = v.as_bytes();
    if !b.first().is_some_and(u8::is_ascii_alphabetic) {
        return false;
    }
    let rest = b[1..].iter().position(|c| !(c.is_ascii_alphanumeric() || *c == b'+' || *c == b'-'));
    rest.is_some_and(|i| b[1 + i] == b':')
}

/// TS hasNonHttpScheme — 저장된 값을 바꾸지 않고 "http(s)가 아닌 스킴"만 거른다(사진 주소처럼 상대 경로·스킴 없는 옛 값도 받는 칸).
/// 브라우저는 주소의 탭·줄바꿈·앞 공백을 지우고 읽으므로("java\tscript:") 제어 문자·공백을 모두 지운 뒤 스킴을 본다.
pub fn has_non_http_scheme(raw: &str) -> bool {
    let cleaned: String = raw.chars().filter(|c| !(*c <= ' ' || *c == '\u{7f}')).collect();
    let b = cleaned.as_bytes();
    if !b.first().is_some_and(u8::is_ascii_alphabetic) {
        return false;
    }
    let Some(i) = b[1..].iter().position(|c| !(c.is_ascii_alphanumeric() || matches!(c, b'+' | b'.' | b'-'))) else { return false };
    if b[1 + i] != b':' {
        return false;
    }
    let scheme = cleaned[..1 + i].to_ascii_lowercase();
    scheme != "http" && scheme != "https"
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn run(v: Value) -> Result<Option<String>, String> {
        normalize_http_url(Some(&v), "기사 링크", 500).map_err(|e| e.message)
    }

    #[test]
    fn non_http_scheme() {
        assert!(has_non_http_scheme("javascript:alert(1)"));
        assert!(has_non_http_scheme(" java\tscript:alert(1)"));
        assert!(has_non_http_scheme("data:image/png;base64,AA"));
        assert!(has_non_http_scheme("a.b+c-d:x"));
        assert!(!has_non_http_scheme("HTTPS://a.com"));
        assert!(!has_non_http_scheme("/photos/a.jpg"));
        assert!(!has_non_http_scheme("photos/a.jpg"));
        assert!(!has_non_http_scheme("1abc:x"));
        assert!(!has_non_http_scheme("abc"));
    }

    #[test]
    fn http_only() {
        assert_eq!(run(json!("https://a.com/x")), Ok(Some("https://a.com/x".into())));
        assert_eq!(run(json!("HTTP://A.com")), Ok(Some("HTTP://A.com".into())));
        assert_eq!(run(json!("  mysite.com  ")), Ok(Some("https://mysite.com".into())));
        assert_eq!(run(json!("//cdn.a.com/p")), Ok(Some("https://cdn.a.com/p".into())));
        assert_eq!(run(json!("mysite.com:8080/p")), Ok(Some("https://mysite.com:8080/p".into())));
        assert_eq!(run(json!("   ")), Ok(None));
        assert_eq!(run(Value::Null), Ok(None));
        assert_eq!(normalize_http_url(None, "x", 10).map_err(|e| e.message), Ok(None));
        assert_eq!(run(json!("javascript:alert(1)")), Err("기사 링크는 http:// 또는 https://로 시작하는 주소만 쓸 수 있습니다.".into()));
        assert_eq!(run(json!("data:text/html,hi")), Err("기사 링크는 http:// 또는 https://로 시작하는 주소만 쓸 수 있습니다.".into()));
        assert_eq!(run(json!("localhost:3000")), Err("기사 링크는 http:// 또는 https://로 시작하는 주소만 쓸 수 있습니다.".into()));
        assert_eq!(run(json!("https://a .com")), Err("기사 링크에 공백이나 줄바꿈을 넣을 수 없습니다.".into()));
        assert_eq!(run(json!("java\nscript:x")), Err("기사 링크에 공백이나 줄바꿈을 넣을 수 없습니다.".into()));
        assert_eq!(run(json!(5)), Err("기사 링크가 올바른 주소가 아닙니다.".into()));
        assert_eq!(run(json!("https://")), Err("기사 링크가 올바른 주소가 아닙니다.".into()));
        let long = format!("https://a.com/{}", "가".repeat(486));
        assert_eq!(run(json!(long)), Ok(Some(long.clone())));
        assert_eq!(run(json!(format!("{long}나"))), Err("기사 링크는 500자 이하여야 합니다.".into()));
    }
}
