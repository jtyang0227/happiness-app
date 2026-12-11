//! JS 내장 함수와 같은 결과를 내는 작은 도구 — TS 코드를 옮길 때 문자열 처리가 미묘하게 달라지지 않게.

/// JS encodeURIComponent
pub fn encode_uri_component(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// JS 공백(정규식 `\s`, trim이 지우는 글자) — 유니코드 공백 + BOM(U+FEFF), U+0085는 아니다
pub fn is_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{FEFF}'
}

/// JS String.prototype.trim
pub fn trim(s: &str) -> &str {
    s.trim_matches(is_space)
}

/// JS Number.prototype.toString() — 가장 짧은 자릿수, 1e21 이상·1e-7 이하는 지수 표기(`1e+21`, `1.5e-7`)
pub fn number_to_string(x: f64) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    if x == 0.0 {
        return "0".into();
    }
    if x < 0.0 {
        return format!("-{}", number_to_string(-x));
    }
    if x.is_infinite() {
        return "Infinity".into();
    }
    let e = format!("{x:e}");
    let (mant, exp) = e.split_once('e').unwrap_or((&e, "0"));
    let digits: String = mant.chars().filter(|c| *c != '.').collect();
    let k = digits.len() as i64;
    let n = exp.parse::<i64>().unwrap_or(0) + 1;
    if k <= n && n <= 21 {
        format!("{digits}{}", "0".repeat((n - k) as usize))
    } else if 0 < n && n <= 21 {
        format!("{}.{}", &digits[..n as usize], &digits[n as usize..])
    } else if -6 < n && n <= 0 {
        format!("0.{}{digits}", "0".repeat((-n) as usize))
    } else {
        let sign = if n - 1 < 0 { '-' } else { '+' };
        let rest = if k == 1 { String::new() } else { format!(".{}", &digits[1..]) };
        format!("{}{rest}e{sign}{}", &digits[..1], (n - 1).abs())
    }
}

/// JS 숫자를 JSON 값으로 — JSON.stringify처럼 정수는 소수점 없이, NaN·무한대는 null
pub fn num(x: f64) -> serde_json::Value {
    if !x.is_finite() {
        serde_json::Value::Null
    } else if x.fract() == 0.0 && x.abs() < 9_007_199_254_740_992.0 {
        serde_json::Value::from(x as i64)
    } else {
        serde_json::Value::from(x)
    }
}

/// JS `String(v)` — JSON 본문 값을 폼 값처럼 글자로 바꿀 때(배열은 쉼표로 잇고 그 안의 null은 빈 칸)
pub fn string_of(v: &serde_json::Value) -> String {
    use serde_json::Value;
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => number_to_string(n.as_f64().unwrap_or(f64::NAN)),
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().map(|x| if x.is_null() { String::new() } else { string_of(x) }).collect::<Vec<_>>().join(","),
        Value::Object(_) => "[object Object]".into(),
    }
}

/// JS `s.slice(0, n)` 뒤 UTF-8로 저장한 결과 — UTF-16 단위로 자르고, 서로게이트 쌍이 갈리면 Node처럼 U+FFFD가 된다
pub fn slice_utf16_stored(s: &str, n: usize) -> String {
    let mut out = String::new();
    let mut used = 0;
    for ch in s.chars() {
        let w = ch.len_utf16();
        if used + w > n {
            if used < n {
                out.push('\u{FFFD}');
            }
            break;
        }
        used += w;
        out.push(ch);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn like_js() {
        assert_eq!(encode_uri_component("a/b c&é"), "a%2Fb%20c%26%C3%A9");
        assert_eq!(trim("\u{FEFF} 가 \u{3000}"), "가");
        assert_eq!(trim("\u{85}a"), "\u{85}a");
        assert_eq!(slice_utf16_stored("가나다", 2), "가나");
        assert_eq!(slice_utf16_stored("a😀b", 2), "a\u{FFFD}");
        assert_eq!(slice_utf16_stored("a😀b", 3), "a😀");
        for (x, js) in [
            (5.0, "5"),
            (5.5, "5.5"),
            (1e21, "1e+21"),
            (1e20, "100000000000000000000"),
            (123456789012345680000.0, "123456789012345680000"),
            (0.000001, "0.000001"),
            (1.5e-7, "1.5e-7"),
            (-0.0, "0"),
            (-12.25, "-12.25"),
            (1.2345e25, "1.2345e+25"),
        ] {
            assert_eq!(number_to_string(x), js, "{x}");
        }
        let v: serde_json::Value = serde_json::from_str(r#"[1,null,"a",[2,3],{},true,1.0]"#).unwrap();
        assert_eq!(string_of(&v), "1,,a,2,3,[object Object],true,1");
    }
}
