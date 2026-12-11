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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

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
    fn blank_and_trim() {
        assert!(is_blank("") && is_blank(" \t\u{3000}\u{1F}") && !is_blank("\u{A0}") && !is_blank("\u{2007}"));
        assert_eq!(trim("\u{1}  a b \u{20}"), "a b");
        assert_eq!(trim("\u{A0}a"), "\u{A0}a");
    }
}
