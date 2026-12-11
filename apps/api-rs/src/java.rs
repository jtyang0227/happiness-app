//! TS common/json-body.ts의 Java 흉내 도구 — `javaToString`·`javaIntValue`·`javaTrim`·`isBlank`(Java String.isBlank).
//! 컨트롤러가 JSON 본문 값을 Spring처럼 글자·정수로 바꿀 때 쓴다.

use serde_json::{Map, Value};

use crate::error::{AppError, AppResult};
use crate::js;
use crate::response::ErrorCode;

/// JS 객체 키 순서(Object.entries) — 배열 첨자 모양 키(0 ≤ n < 2³²−1, 앞자리 0 없음)가 먼저 숫자 순, 나머지는 넣은 순서
pub fn js_entries(m: &Map<String, Value>) -> Vec<(&String, &Value)> {
    let index = |k: &str| -> Option<u64> {
        if k.is_empty() || k.len() > 10 || !k.bytes().all(|b| b.is_ascii_digit()) || (k.len() > 1 && k.starts_with('0')) {
            return None;
        }
        k.parse::<u64>().ok().filter(|n| *n < u32::MAX as u64)
    };
    let mut nums: Vec<(u64, &String, &Value)> = Vec::new();
    let mut rest: Vec<(&String, &Value)> = Vec::new();
    for (k, v) in m {
        match index(k) {
            Some(n) => nums.push((n, k, v)),
            None => rest.push((k, v)),
        }
    }
    nums.sort_by_key(|x| x.0);
    nums.into_iter().map(|(_, k, v)| (k, v)).chain(rest).collect()
}

/// javaToString — null은 'null', 배열 `[a, b]`, 객체 `{k=v, …}`(Java Map.toString 모양), 그 밖은 JS String(v)
pub fn to_string(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => js::number_to_string(n.as_f64().unwrap_or(f64::NAN)),
        Value::Array(a) => format!("[{}]", a.iter().map(to_string).collect::<Vec<_>>().join(", ")),
        Value::Object(m) => format!("{{{}}}", js_entries(m).into_iter().map(|(k, x)| format!("{k}={}", to_string(x))).collect::<Vec<_>>().join(", ")),
    }
}

/// `^[+-]?\d+$` (JS — \d는 ASCII 숫자만)
pub fn is_int_text(s: &str) -> bool {
    let d = s.strip_prefix(['+', '-']).unwrap_or(s);
    !d.is_empty() && d.bytes().all(|b| b.is_ascii_digit())
}

/// BigInt.asIntN(32, BigInt(x)) — 정수인 f64의 아래 32비트를 부호 있는 수로
fn as_int_n32(x: f64) -> i32 {
    let bits = x.to_bits();
    let neg = bits >> 63 == 1;
    let exp = ((bits >> 52) & 0x7ff) as i32;
    let frac = bits & ((1u64 << 52) - 1);
    let mant = if exp == 0 { frac } else { frac | (1u64 << 52) };
    let shift = exp - 1075; // 값 = mant × 2^shift
    let low: u32 = if shift >= 32 {
        0
    } else if shift >= 0 {
        ((mant as u128) << shift) as u32
    } else {
        (mant >> (-shift).min(63)) as u32
    };
    (if neg { low.wrapping_neg() } else { low }) as i32
}

/// javaIntValue — 숫자면 intValue(실수는 버림·포화, 범위 밖 정수는 아래 32비트), 아니면 Integer.parseInt(실패 시 400 C002 `For input string: "…"`)
pub fn int_value(v: &Value) -> AppResult<i32> {
    if let Value::Number(n) = v {
        let x = n.as_f64().unwrap_or(f64::NAN);
        if x.is_nan() {
            return Ok(0);
        }
        if x.fract() != 0.0 {
            return Ok(x.trunc().clamp(i32::MIN as f64, i32::MAX as f64) as i32);
        }
        if (i32::MIN as f64..=i32::MAX as f64).contains(&x) {
            return Ok(x as i32);
        }
        return Ok(as_int_n32(x));
    }
    let s = to_string(v);
    match is_int_text(&s).then(|| s.parse::<f64>().ok()).flatten() {
        Some(n) if (i32::MIN as f64..=i32::MAX as f64).contains(&n) => Ok(n as i32),
        _ => Err(AppError::of_msg(ErrorCode::INVALID_INPUT, format!("For input string: \"{s}\""))),
    }
}

/// Java String.trim — U+0020 이하만 자른다
pub fn trim(s: &str) -> &str {
    s.trim_matches(|c: char| c <= '\u{20}')
}

/// Java Character.isWhitespace
pub fn is_ws(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\u{0B}' | '\u{0C}' | '\r' | '\u{1C}'..='\u{1F}' | ' ' | '\u{1680}' | '\u{2000}'..='\u{2006}' | '\u{2008}'..='\u{200A}' | '\u{2028}' | '\u{2029}' | '\u{205F}' | '\u{3000}')
}

/// Java String.isBlank
pub fn is_blank(s: &str) -> bool {
    s.chars().all(is_ws)
}

// ---------- Jackson DTO 필드 변환 (TS json-body.ts) ----------
// 바꿀 수 없으면 TS는 `Cannot deserialize …` 오류 → 전역 필터가 400 C002 (Spring HttpMessageNotReadable 처리와 같게)

fn cannot() -> AppError {
    AppError::of(ErrorCode::INVALID_INPUT)
}

fn present(v: Option<&Value>) -> Option<&Value> {
    v.filter(|v| !v.is_null())
}

/// jsonLong — 숫자는 버림(JS 수 그대로, -0 포함), 글자는 JS trim 뒤 빈 글자면 null·정수 모양이면 Number(), 그 밖은 400
pub fn json_long(v: Option<&Value>) -> AppResult<Option<f64>> {
    match present(v) {
        None => Ok(None),
        Some(Value::Number(n)) => Ok(Some(n.as_f64().unwrap_or(f64::NAN).trunc())),
        Some(Value::String(s)) => {
            let t = js::trim(s);
            if t.is_empty() {
                Ok(None)
            } else if is_int_text(t) {
                Ok(Some(js::str_to_number(t)))
            } else {
                Err(cannot())
            }
        }
        Some(_) => Err(cannot()),
    }
}

/// jsonString — 숫자·불리언은 글자로(JS String()), 객체·배열은 400
pub fn json_string(v: Option<&Value>) -> AppResult<Option<String>> {
    match present(v) {
        None => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.clone())),
        Some(x @ (Value::Number(_) | Value::Bool(_))) => Ok(Some(js::string_of(x))),
        Some(_) => Err(cannot()),
    }
}

/// jsonInt — Integer 범위 밖이면 400
pub fn json_int(v: Option<&Value>) -> AppResult<Option<f64>> {
    let n = json_long(v)?;
    if let Some(x) = n
        && !(-2147483648.0..=2147483647.0).contains(&x)
    {
        return Err(cannot());
    }
    Ok(n)
}

/// jsonPrimitiveInt — 없거나 null이면 0
pub fn json_primitive_int(v: Option<&Value>) -> AppResult<f64> {
    Ok(json_int(v)?.unwrap_or(0.0))
}

/// jsonPrimitiveBool — 없거나 null이면 false, 글자 "true"/"false"/""(trim), 정수는 != 0
pub fn json_primitive_bool(v: Option<&Value>) -> AppResult<bool> {
    match present(v) {
        None => Ok(false),
        Some(Value::Bool(b)) => Ok(*b),
        Some(Value::Number(n)) => {
            let x = n.as_f64().unwrap_or(f64::NAN);
            if x.is_finite() && x.fract() == 0.0 { Ok(x != 0.0) } else { Err(cannot()) }
        }
        Some(Value::String(s)) => match js::trim(s) {
            "true" => Ok(true),
            "false" | "" => Ok(false),
            _ => Err(cannot()),
        },
        Some(_) => Err(cannot()),
    }
}

/// jsonLocalDate — "yyyy-MM-dd"(trim), 빈 글자는 null. JS Date.UTC는 0~99년을 1900년대로 바꾸므로 그 해는 틀린 날짜(400)
pub fn json_local_date(v: Option<&Value>) -> AppResult<Option<chrono::NaiveDate>> {
    match present(v) {
        None => Ok(None),
        Some(Value::String(s)) => {
            let t = js::trim(s);
            if t.is_empty() {
                return Ok(None);
            }
            let b = t.as_bytes();
            let shape = b.len() == 10 && b[4] == b'-' && b[7] == b'-' && b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit());
            if shape {
                let (y, m, d) = (t[0..4].parse::<i32>().unwrap_or(0), t[5..7].parse::<u32>().unwrap_or(0), t[8..10].parse::<u32>().unwrap_or(0));
                if y >= 100
                    && let Some(date) = chrono::NaiveDate::from_ymd_opt(y, m, d)
                {
                    return Ok(Some(date));
                }
            }
            Err(cannot())
        }
        Some(_) => Err(cannot()),
    }
}

/// jsonLocalDateTime — "yyyy-MM-ddTHH:mm[:ss[.f{1,9}]][Z]"(JS trim), 빈 글자는 null. 밀리초까지만(소수는 버림),
/// JS Date.UTC처럼 0~99년은 1900년대로 읽고 달·날·시·분·초가 맞는지 본다. 그 밖은 400
pub fn json_local_date_time(v: Option<&Value>) -> AppResult<Option<chrono::NaiveDateTime>> {
    match present(v) {
        None => Ok(None),
        Some(Value::String(s)) => {
            let t = js::trim(s);
            if t.is_empty() {
                return Ok(None);
            }
            parse_local_date_time(t).map(Some).ok_or_else(cannot)
        }
        Some(_) => Err(cannot()),
    }
}

fn parse_local_date_time(t: &str) -> Option<chrono::NaiveDateTime> {
    static PATTERN: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        regex::Regex::new(r"^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})(?::([0-9]{2})(?:\.([0-9]{1,9}))?)?Z?$").unwrap()
    });
    let m = PATTERN.captures(t)?;
    let num = |i: usize| m.get(i).map_or(0, |x| x.as_str().parse::<u32>().unwrap_or(0));
    let mut y = num(1) as i32;
    if y < 100 {
        y += 1900;
    }
    let (mo, d, h, mi, se) = (num(2), num(3), num(4), num(5), num(6));
    if h >= 24 || mi >= 60 || se >= 60 {
        return None;
    }
    let ms = m.get(7).map_or(0.0, |f| (format!("0.{}", f.as_str()).parse::<f64>().unwrap_or(0.0) * 1000.0).floor());
    chrono::NaiveDate::from_ymd_opt(y, mo, d)?.and_hms_milli_opt(h, mi, se, ms as u32)
}

/// jsonBool — Boolean 래퍼: 없거나 null·빈 글자(JS trim)면 null, 그 밖은 jsonPrimitiveBool
pub fn json_bool(v: Option<&Value>) -> AppResult<Option<bool>> {
    match present(v) {
        None => Ok(None),
        Some(Value::String(s)) if js::trim(s).is_empty() => Ok(None),
        x => json_primitive_bool(x).map(Some),
    }
}

/// JSON.stringify — 숫자는 JS 표기, 객체 키는 JS 순서(배열 첨자 모양 키가 먼저)
pub fn json_stringify(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => {
            let x = n.as_f64().unwrap_or(f64::NAN);
            if x.is_finite() { js::number_to_string(x) } else { "null".into() }
        }
        Value::String(s) => serde_json::to_string(s).unwrap_or_default(),
        Value::Array(a) => format!("[{}]", a.iter().map(json_stringify).collect::<Vec<_>>().join(",")),
        Value::Object(m) => format!(
            "{{{}}}",
            js_entries(m).into_iter().map(|(k, x)| format!("{}:{}", serde_json::to_string(k).unwrap_or_default(), json_stringify(x))).collect::<Vec<_>>().join(",")
        ),
    }
}

/// jsonDouble — 숫자 또는 숫자 글자(trim, Number()가 유한할 때)
pub fn json_double(v: Option<&Value>) -> AppResult<Option<f64>> {
    match present(v) {
        None => Ok(None),
        Some(Value::Number(n)) => Ok(Some(n.as_f64().unwrap_or(f64::NAN))),
        Some(Value::String(s)) => {
            let t = js::trim(s);
            if t.is_empty() {
                return Ok(None);
            }
            let n = js::str_to_number(t);
            if n.is_finite() { Ok(Some(n)) } else { Err(cannot()) }
        }
        Some(_) => Err(cannot()),
    }
}

/// jsonStringList — 배열이 아니면 400, 요소는 jsonString(null 요소는 null로 남는다)
pub fn json_string_list(v: Option<&Value>) -> AppResult<Option<Vec<Option<String>>>> {
    match present(v) {
        None => Ok(None),
        Some(Value::Array(a)) => a.iter().map(|x| json_string(Some(x))).collect::<AppResult<Vec<_>>>().map(Some),
        Some(_) => Err(cannot()),
    }
}

/// Java String.split(sep) — 끝의 빈 조각은 버린다
pub fn java_split(s: &str, sep: &str) -> Vec<String> {
    let mut parts: Vec<String> = s.split(sep).map(String::from).collect();
    while parts.len() > 1 && parts.last().is_some_and(|p| p.is_empty()) {
        parts.pop();
    }
    if parts.len() == 1 && parts[0].is_empty() && !s.is_empty() {
        return Vec::new();
    }
    parts
}

/// Spring HtmlUtils.htmlEscape
pub fn html_escape(s: &str) -> String {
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn json_fields_like_ts() {
        assert_eq!(json_long(Some(&json!(" +12 "))).unwrap(), Some(12.0));
        assert_eq!(json_long(Some(&json!("  "))).unwrap(), None);
        assert_eq!(json_long(Some(&json!(-1.7))).unwrap(), Some(-1.0));
        assert!(json_long(Some(&json!("1.5"))).is_err());
        assert!(json_long(Some(&json!([1]))).is_err());
        assert_eq!(json_string(Some(&json!(1e21))).unwrap().as_deref(), Some("1e+21"));
        assert_eq!(json_string(Some(&json!(false))).unwrap().as_deref(), Some("false"));
        assert!(json_int(Some(&json!(2147483648u64))).is_err());
        assert!(json_primitive_bool(Some(&json!(1.5))).is_err());
        assert!(json_primitive_bool(Some(&json!(2))).unwrap());
        assert!(!json_primitive_bool(Some(&json!(" "))).unwrap());
        assert!(json_local_date(Some(&json!("0099-01-01"))).is_err());
        assert!(json_local_date(Some(&json!("2026-02-30"))).is_err());
        assert_eq!(json_local_date(Some(&json!(" 2026-02-28 "))).unwrap().unwrap().to_string(), "2026-02-28");
        assert_eq!(json_double(Some(&json!("0x10"))).unwrap(), Some(16.0));
        assert_eq!(java_split("a,b,,", ","), vec!["a", "b"]);
        assert_eq!(java_split("", ","), vec![""]);
        assert!(java_split(",,", ",").is_empty());
        assert_eq!(html_escape("<a href='x'>&\"</a>"), "&lt;a href=&#39;x&#39;&gt;&amp;&quot;&lt;/a&gt;");
    }

    #[test]
    fn to_string_like_java() {
        assert_eq!(to_string(&json!(null)), "null");
        assert_eq!(to_string(&json!(2025)), "2025");
        assert_eq!(to_string(&json!(1.5)), "1.5");
        assert_eq!(to_string(&json!(1e21)), "1e+21");
        assert_eq!(to_string(&json!(true)), "true");
        assert_eq!(to_string(&json!([1, null, "a", [2]])), "[1, null, a, [2]]");
        let o: Value = serde_json::from_str(r#"{"b":1,"10":2,"2":3,"01":4,"4294967295":5,"a":{"x":null}}"#).unwrap();
        assert_eq!(to_string(&o), "{2=3, 10=2, b=1, 01=4, 4294967295=5, a={x=null}}");
    }

    #[test]
    fn int_value_like_java() {
        assert_eq!(int_value(&json!(1.9)).unwrap(), 1);
        assert_eq!(int_value(&json!(-1.9)).unwrap(), -1);
        assert_eq!(int_value(&json!(3e9)).unwrap(), -1294967296);
        assert_eq!(int_value(&json!(4294967296u64)).unwrap(), 0);
        assert_eq!(int_value(&json!(2147483648.5)).unwrap(), i32::MAX);
        assert_eq!(int_value(&json!(-1e30)).unwrap(), 0);
        assert_eq!(int_value(&json!(1e20)).unwrap(), 1661992960);
        assert_eq!(int_value(&json!(-3e9)).unwrap(), 1294967296);
        assert_eq!(int_value(&json!("+12")).unwrap(), 12);
        assert_eq!(int_value(&json!("007")).unwrap(), 7);
        for bad in [json!(" 5"), json!("1.0"), json!("2147483648"), json!(true), json!({}), json!([])] {
            let e = int_value(&bad).unwrap_err();
            assert_eq!(e.code, "C002");
            assert_eq!(e.message, format!("For input string: \"{}\"", to_string(&bad)));
        }
    }

    #[test]
    fn local_date_time_like_js() {
        let f = |s: &str| json_local_date_time(Some(&json!(s))).map(|d| d.map(|d| d.to_string()));
        assert_eq!(f(" 2026-12-11T10:00 ").unwrap().as_deref(), Some("2026-12-11 10:00:00"));
        assert_eq!(f("2026-12-11T10:00:05.123456Z").unwrap().as_deref(), Some("2026-12-11 10:00:05.123"));
        assert_eq!(f("2026-12-11T10:00:05.9999").unwrap().as_deref(), Some("2026-12-11 10:00:05.999"));
        assert_eq!(f("0050-01-02T00:00").unwrap().as_deref(), Some("1950-01-02 00:00:00"));
        assert_eq!(f("  ").unwrap(), None);
        for bad in ["0000-02-29T00:00", "2026-02-30T00:00", "2026-01-01T24:00", "2026-01-01T10:60", "2026-01-01T10:00:60", "2026-01-01 10:00", "2026-01-01T10:00:00.", "2026-01-01T10:00x", "２026-01-01T10:00"] {
            assert!(f(bad).is_err(), "{bad}");
        }
        assert!(json_local_date_time(Some(&json!(5))).is_err());
        assert_eq!(json_bool(Some(&json!(" "))).unwrap(), None);
        assert_eq!(json_bool(Some(&json!("true"))).unwrap(), Some(true));
        assert_eq!(json_bool(Some(&json!(0))).unwrap(), Some(false));
        let o: Value = serde_json::from_str(r#"{"b":1.0,"2":[true,null,"x\u0001"],"a":{"1":1e21}}"#).unwrap();
        assert_eq!(json_stringify(&o), r#"{"2":[true,null,"x\u0001"],"b":1,"a":{"1":1e+21}}"#);
    }

    #[test]
    fn blank_and_trim() {
        assert!(is_blank("") && is_blank(" \t\u{3000}\u{1F}") && !is_blank("\u{A0}") && !is_blank("\u{2007}"));
        assert_eq!(trim("\u{1}  a b \u{20}"), "a b");
        assert_eq!(trim("\u{A0}a"), "\u{A0}a");
    }
}
