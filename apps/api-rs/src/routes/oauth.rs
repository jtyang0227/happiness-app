//! `/api/auth/oauth/**` — TS oauth/oauth.controller.ts와 같은 경로·응답. 공급자 호출은 `crate::oauth`.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use serde_json::Value;

use super::{Parts, db, header as req_header, ip_of, issue_for_oauth, ok_json, reply, split};
use crate::AppState;
use crate::body;
use crate::error::{AppError, AppResult};
use crate::escape::escape_html4;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/auth/oauth/kakao", post(kakao))
        .route("/api/auth/oauth/google", post(google))
        .route("/api/auth/oauth/naver", post(naver))
        .route("/api/auth/oauth/apple/callback", post(apple))
}

/// TS `if (!code || !code.trim())` — 거짓 값은 없음(400), 글자가 아닌 참 값은 TypeError(500)
fn code_of(p: &Parts, key: &str) -> AppResult<Option<String>> {
    match p.body.get(key) {
        None | Some(Value::Null) | Some(Value::Bool(false)) => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.clone())),
        Some(Value::Number(n)) if n.as_f64() == Some(0.0) => Ok(None),
        Some(_) => Err(AppError::internal(format!("TypeError: {key}.trim is not a function"))),
    }
}

/// 소셜 로그인은 주소당 10분 30번(TS oauth.controller.ts OAUTH_PER_10_MIN) — 남의 계정 연결을 돌려 보는 것 막기
const OAUTH_PER_10_MIN: i64 = 30;

async fn limit(st: &AppState, p: &Parts) -> AppResult<()> {
    if !st.limits.allow(&format!("oauth-ip:{}", ip_of(st, &p.headers, p.peer)), OAUTH_PER_10_MIN, 600).await {
        return Err(AppError::status(429, "로그인 시도가 너무 많습니다. 10분 뒤에 다시 시도해주세요."));
    }
    Ok(())
}

async fn kakao(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        limit(&st, &p).await?;
        let m = st.oauth.kakao(db(&st)?, code_of(&p, "code")?).await?;
        Ok(ok_json(200, Some(issue_for_oauth(&st, &m, req_header(&p.headers, "x-device-id")).await?)))
    }
    .await)
}

async fn google(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        limit(&st, &p).await?;
        let m = st.oauth.google(db(&st)?, code_of(&p, "code")?).await?;
        Ok(ok_json(200, Some(issue_for_oauth(&st, &m, req_header(&p.headers, "x-device-id")).await?)))
    }
    .await)
}

async fn naver(State(st): State<AppState>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        limit(&st, &p).await?;
        let m = st.oauth.naver(db(&st)?, code_of(&p, "code")?, p.body.get("state").cloned()).await?;
        Ok(ok_json(200, Some(issue_for_oauth(&st, &m, req_header(&p.headers, "x-device-id")).await?)))
    }
    .await)
}

/// TS appleResultUrl — 토큰을 쿼리가 아니라 # 뒤에 싣는다(# 뒤는 브라우저가 서버로 보내지 않아 접근 기록·Referer에 안 남는다)
fn apple_result_url(base: &str, access: &str, refresh: &str, member_id: &str) -> String {
    let q = form_urlencoded::Serializer::new(String::new())
        .append_pair("accessToken", access)
        .append_pair("refreshToken", refresh)
        .append_pair("memberId", member_id)
        .finish();
    format!("{}#{q}", base.split('#').next().unwrap_or(""))
}

/// Express `res.redirect(302, url)` — Location은 encodeurl, 본문은 `res.format`처럼 Accept로 고른다
/// (없거나 글자·모두 허용이면 글자, text/html이 앞서면 HTML, 둘 다 아니면 빈 본문). Vary에 Accept가 붙는다.
fn redirect(req_headers: &HeaderMap, location: &str) -> Response {
    let address = encode_url(location);
    let accept: Vec<String> = req_headers.get_all(header::ACCEPT).iter().map(|v| v.as_bytes().iter().map(|&b| b as char).collect()).collect();
    let accept = if accept.is_empty() { None } else { Some(accept.join(", ")) };
    let (ctype, body) = match pick_redirect_type(accept.as_deref()) {
        Some(0) => (Some("text/plain; charset=utf-8"), format!("Found. Redirecting to {address}")),
        Some(_) => (
            Some("text/html; charset=utf-8"),
            format!("<!DOCTYPE html><head><title>Found</title></head><body><p>Found. Redirecting to {}</p></body>", escape_html(&address)),
        ),
        None => (None, String::new()),
    };
    let mut r = (StatusCode::FOUND, body).into_response();
    let h = r.headers_mut();
    h.remove(header::CONTENT_TYPE);
    if let Some(c) = ctype {
        h.insert(header::CONTENT_TYPE, HeaderValue::from_static(c));
    }
    // express cors가 늘 Vary: Origin을 먼저 두고 res.format이 Accept를 덧붙인다
    h.insert(header::VARY, HeaderValue::from_static("Origin, Accept"));
    if let Ok(v) = HeaderValue::from_str(&address) {
        h.insert(header::LOCATION, v);
    }
    r
}

/// encodeurl 2 — 허용 글자 밖(공백·따옴표·`<>`·`{}`·제어 문자·한글 등)과 뒤에 16진 두 자리가 없는 `%`만 UTF-8 퍼센트 인코딩
fn encode_url(url: &str) -> String {
    let chars: Vec<char> = url.chars().collect();
    let mut out = String::new();
    for (i, &c) in chars.iter().enumerate() {
        let keep = match c {
            '%' => chars.get(i + 1).is_some_and(char::is_ascii_hexdigit) && chars.get(i + 2).is_some_and(char::is_ascii_hexdigit),
            '\x21' | '\x23'..='\x3B' | '\x3D' | '\x3F'..='\x5F' | '\x61'..='\x7A' | '\x7C' | '\x7E' => true,
            _ => false,
        };
        if keep {
            out.push(c);
        } else {
            let mut buf = [0u8; 4];
            for b in c.encode_utf8(&mut buf).bytes() {
                out.push_str(&format!("%{b:02X}"));
            }
        }
    }
    out
}

/// escape-html
fn escape_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

/// `req.accepts(['text', 'html'])`(accepts 2·negotiator 1.1·content-type 2.1의 너그러운 파서) — 0 = text/plain, 1 = text/html, None = 둘 다 아님
fn pick_redirect_type(accept: Option<&str>) -> Option<usize> {
    let h: Vec<char> = match accept {
        None => return Some(0),
        Some("") => return Some(0),
        Some(a) => a.chars().collect(),
    };
    let specs = parse_accept(&h);
    let prio = |sub: &str, idx: f64| {
        let mut pr = (-1.0f64, 0.0f64, 0.0f64, idx); // (o, q, s, i)
        for sp in &specs {
            if let Some(x) = specify(sub, sp, idx) {
                if js_or(js_or(pr.2 - x.2, pr.1 - x.1), pr.0 - x.0) < 0.0 {
                    pr = x;
                }
            }
        }
        pr
    };
    let (text, html) = (prio("plain", 0.0), prio("html", 1.0));
    let ok = |p: &(f64, f64, f64, f64)| p.1 > 0.0;
    match (ok(&text), ok(&html)) {
        (false, false) => None,
        (true, false) => Some(0),
        (false, true) => Some(1),
        (true, true) => {
            // compareSpecs(text, html) > 0이면 html이 앞
            let c = js_or(js_or(js_or(js_or(html.1 - text.1, html.2 - text.2), text.0 - html.0), text.3 - html.3), 0.0);
            Some(if c > 0.0 { 1 } else { 0 })
        }
    }
}

/// JS `a || b` (숫자) — 0과 NaN은 거짓
fn js_or(a: f64, b: f64) -> f64 {
    if a != 0.0 && !a.is_nan() { a } else { b }
}

struct AcceptSpec {
    ty: String,
    sub: String,
    params: Vec<(String, String)>,
    q: f64,
    i: f64,
}

/// negotiator `specify` — 후보는 text/<sub>, 매개변수 없음. (o, q, s, i)
fn specify(sub: &str, sp: &AcceptSpec, idx: f64) -> Option<(f64, f64, f64, f64)> {
    let mut s = 0u8;
    if sp.ty.to_lowercase() == "text" {
        s |= 4;
    } else if sp.ty != "*" {
        return None;
    }
    if sp.sub.to_lowercase() == sub {
        s |= 2;
    } else if sp.sub != "*" {
        return None;
    }
    if !sp.params.is_empty() {
        if sp.params.iter().all(|(_, v)| v == "*" || v.is_empty()) {
            s |= 1;
        } else {
            return None;
        }
    }
    Some((sp.i, sp.q, f64::from(s), idx))
}

fn skip_ows(h: &[char], mut i: usize) -> usize {
    while i < h.len() && (h[i] == ' ' || h[i] == '\t') {
        i += 1;
    }
    i
}

fn trailing_ows(h: &[char], start: usize, mut end: usize) -> usize {
    while end > start && (h[end - 1] == ' ' || h[end - 1] == '\t') {
        end -= 1;
    }
    end
}

fn skip_value(h: &[char], mut i: usize) -> usize {
    while i < h.len() && h[i] != ';' && h[i] != ',' {
        i += 1;
    }
    i
}

/// negotiator `parseAccept` + content-type `parse(header, { comma: true })` — 매개변수 이름은 소문자, 같은 이름은 먼저 것
fn parse_accept(h: &[char]) -> Vec<AcceptSpec> {
    let len = h.len();
    let (mut index, mut raw_i, mut out) = (0usize, 0usize, Vec::new());
    while index < len {
        let start = skip_ows(h, index);
        let mut i = skip_value(h, start);
        let ty: String = h[start..trailing_ows(h, start, i)].iter().collect();
        let mut params: Vec<(String, String)> = Vec::new();
        let set = |params: &mut Vec<(String, String)>, k: &str, v: String| {
            if !params.iter().any(|(pk, _)| pk == k) {
                params.push((k.to_string(), v));
            }
        };
        'parameter: while i < len {
            if h[i] == ',' {
                break;
            }
            i = skip_ows(h, i + 1);
            let key_start = i;
            while i < len {
                let c = h[i];
                if c == ',' {
                    break 'parameter;
                }
                if c == ';' {
                    continue 'parameter;
                }
                if c == '=' {
                    let key: String = h[key_start..trailing_ows(h, key_start, i)].iter().collect::<String>().to_lowercase();
                    i = skip_ows(h, i + 1);
                    if i < len && h[i] == '"' {
                        i += 1;
                        let mut value = String::new();
                        while i < len {
                            let c = h[i];
                            i += 1;
                            if c == '"' {
                                i = skip_value(h, i);
                                set(&mut params, &key, value);
                                break;
                            }
                            if c == '\\' && i < len {
                                value.push(h[i]);
                                i += 1;
                                continue;
                            }
                            value.push(c);
                        }
                        continue 'parameter;
                    }
                    let value_start = i;
                    i = skip_value(h, i);
                    let v: String = h[value_start..trailing_ows(h, value_start, i)].iter().collect();
                    set(&mut params, &key, v);
                    continue 'parameter;
                }
                i += 1;
            }
        }
        if let Some(slash) = ty.find('/') {
            let q = match params.iter().position(|(k, _)| k == "q") {
                Some(pos) => {
                    let (_, v) = params.remove(pos);
                    if v.is_empty() { 1.0 } else { crate::js::parse_float(&v) }
                }
                None => 1.0,
            };
            out.push(AcceptSpec { ty: ty[..slash].to_string(), sub: ty[slash + 1..].to_string(), params, q, i: raw_i as f64 });
        }
        raw_i += 1;
        index = i + 1;
    }
    out
}

/// Apple form_post → 처리 후 프론트로 302. 어떤 실패든 ?error=apple_login_failed.
/// 폼 값도 TS·Spring XSS 필터처럼 이스케이프한다 — 그래서 user JSON의 따옴표가 깨져 이름은 늘 기본값(TS와 같음).
async fn apple(State(st): State<AppState>, req: Request) -> Response {
    let base = std::env::var("APPLE_FRONTEND_REDIRECT_URI").ok().filter(|v| !v.is_empty()).unwrap_or_else(|| "http://localhost:3000/oauth/apple/result".into());
    // 본문이 깨졌으면 Nest처럼 처리 전에 400
    let p = match split(req, true).await {
        Ok(p) => p,
        Err(e) => return e.into_response(),
    };
    let field = |k: &str| body::string(&p.body, k).ok().flatten().map(|v| escape_html4(&v));
    let result: Result<Value, String> = async {
        limit(&st, &p).await.map_err(|e| e.message)?;
        let db = db(&st).map_err(|e| e.message)?;
        let m = st.oauth.apple(db, field("id_token"), field("user")).await?;
        issue_for_oauth(&st, &m, req_header(&p.headers, "x-device-id")).await.map_err(|e| e.message)
    }
    .await;
    match result {
        Ok(t) => redirect(&p.headers, &apple_result_url(&base, t["accessToken"].as_str().unwrap_or(""), t["refreshToken"].as_str().unwrap_or(""), &t["member"]["id"].to_string())),
        Err(_) => redirect(&p.headers, &format!("{base}?error=apple_login_failed")),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn apple_result_like_ts() {
        // TS URLSearchParams — 공백은 +, 그 밖은 %XX, # 뒤 기존 조각은 버린다
        assert_eq!(super::apple_result_url("https://x/r#old", "a.b c", "r/+", "7"), "https://x/r#accessToken=a.b+c&refreshToken=r%2F%2B&memberId=7");
    }

    #[test]
    fn redirect_type_like_express() {
        // node: accepts({headers:{accept:h}}).types(['text','html'])
        let cases: &[(Option<&str>, Option<usize>)] = &[
            (None, Some(0)),
            (Some(""), Some(0)),
            (Some("*/*"), Some(0)),
            (Some("text/html"), Some(1)),
            (Some("text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"), Some(1)),
            (Some("application/json"), None),
            (Some("text/*"), Some(0)),
            (Some("text/plain;q=0.5, text/html;q=0.5"), Some(0)),
            (Some("text/html;q=0.5, text/plain;q=0.5"), Some(1)),
            (Some("foo"), None),
            (Some("text/html;level=1"), None),
            (Some("text/html;q=abc"), None),
            (Some("text/html;q=0"), None),
            (Some("TEXT/HTML"), Some(1)),
            (Some("text/plain, text/html"), Some(0)),
            (Some("*/*;q=0.5, text/html;q=0.4"), Some(0)),
            (Some("text/html; q=0.9, text/plain; q = 0.8"), Some(1)),
            (Some("a/b, ,text/html"), Some(1)),
            (Some("text/html;charset=\"utf-8\""), None),
            (Some("\"text/html\""), None),
            (Some("text/html;q=0.5;q=0.9"), Some(1)),
            (Some(",,,"), None),
            (Some("text/html;q=1e-1, text/plain;q=0.05"), Some(1)),
            (Some("text/;q=1"), None),
            (Some("/html"), None),
        ];
        for (h, want) in cases {
            assert_eq!(super::pick_redirect_type(*h), *want, "{h:?}");
        }
    }

    #[test]
    fn encode_url_like_encodeurl() {
        assert_eq!(super::encode_url("https://x/a b?c=\"<한>\"&d=%41%zz%"), "https://x/a%20b?c=%22%3C%ED%95%9C%3E%22&d=%41%25zz%25");
        assert_eq!(super::encode_url("a|b~[c]^`{}"), "a|b~[c]^%60%7B%7D");
    }
}
