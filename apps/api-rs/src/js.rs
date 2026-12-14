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

/// JS `Number("…")`(StringToNumber) — 앞뒤 공백을 자르고, 빈 글자는 0, 10진(부호·소수·지수)·`Infinity`·0x/0o/0b(부호 없음). 그 밖은 NaN
pub fn str_to_number(s: &str) -> f64 {
    let t = trim(s);
    if t.is_empty() {
        return 0.0;
    }
    let lower2 = t.get(..2).map(str::to_ascii_lowercase);
    for (p, r) in [("0x", 16u32), ("0o", 8), ("0b", 2)] {
        if lower2.as_deref() == Some(p) {
            let d = &t[2..];
            if d.is_empty() || !d.chars().all(|c| c.is_digit(r)) {
                return f64::NAN;
            }
            return match u128::from_str_radix(d, r) {
                Ok(n) => n as f64,
                Err(_) => d.chars().fold(0.0, |acc, c| acc * f64::from(r) + f64::from(c.to_digit(r).unwrap_or(0))),
            };
        }
    }
    let (neg, body) = match t.as_bytes()[0] {
        b'+' => (false, &t[1..]),
        b'-' => (true, &t[1..]),
        _ => (false, t),
    };
    let v = if body == "Infinity" {
        f64::INFINITY
    } else if decimal_literal(body) {
        body.parse::<f64>().unwrap_or(f64::NAN)
    } else {
        return f64::NAN;
    };
    if neg { -v } else { v }
}

/// JS `parseFloat` — 앞 공백을 건너뛰고 10진 앞부분(부호·소수·지수, `Infinity`)만 읽는다. 숫자가 없으면 NaN
pub fn parse_float(s: &str) -> f64 {
    let t = s.trim_start_matches(is_space);
    let (neg, body) = match t.as_bytes().first() {
        Some(b'+') => (false, &t[1..]),
        Some(b'-') => (true, &t[1..]),
        _ => (false, t),
    };
    let v = if body.starts_with("Infinity") {
        f64::INFINITY
    } else {
        let b = body.as_bytes();
        let int_digits = b.iter().take_while(|c| c.is_ascii_digit()).count();
        let mut end = int_digits;
        let mut frac_digits = 0;
        if b.get(end) == Some(&b'.') {
            frac_digits = b[end + 1..].iter().take_while(|c| c.is_ascii_digit()).count();
            if int_digits > 0 || frac_digits > 0 {
                end += 1 + frac_digits;
            }
        }
        if int_digits == 0 && frac_digits == 0 {
            return f64::NAN;
        }
        if matches!(b.get(end), Some(b'e' | b'E')) {
            let mut j = end + 1;
            if matches!(b.get(j), Some(b'+' | b'-')) {
                j += 1;
            }
            let exp = b[j.min(b.len())..].iter().take_while(|c| c.is_ascii_digit()).count();
            if exp > 0 {
                end = j + exp;
            }
        }
        let lit = &body[..end];
        let lit = if lit.starts_with('.') { format!("0{lit}") } else { lit.to_string() };
        lit.replace(".e", ".0e").replace(".E", ".0E").trim_end_matches('.').parse::<f64>().unwrap_or(f64::NAN)
    };
    if neg { -v } else { v }
}

/// `(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?` 전체와 같은지
fn decimal_literal(s: &str) -> bool {
    let b = s.as_bytes();
    let mut i = 0;
    let int_digits = b.iter().take_while(|c| c.is_ascii_digit()).count();
    i += int_digits;
    let mut frac_digits = 0;
    if b.get(i) == Some(&b'.') {
        i += 1;
        frac_digits = b[i..].iter().take_while(|c| c.is_ascii_digit()).count();
        i += frac_digits;
    }
    if int_digits == 0 && frac_digits == 0 {
        return false;
    }
    if matches!(b.get(i), Some(b'e' | b'E')) {
        i += 1;
        if matches!(b.get(i), Some(b'+' | b'-')) {
            i += 1;
        }
        let exp = b[i..].iter().take_while(|c| c.is_ascii_digit()).count();
        if exp == 0 {
            return false;
        }
        i += exp;
    }
    i == b.len()
}

/// JS `Number.parseInt(s, 10)` — 앞 공백을 건너뛰고 부호와 ASCII 숫자만 읽는다. 숫자가 없으면 NaN
pub fn parse_int10(s: &str) -> f64 {
    let t = s.trim_start_matches(is_space);
    let (neg, rest) = match t.as_bytes().first() {
        Some(b'-') => (true, &t[1..]),
        Some(b'+') => (false, &t[1..]),
        _ => (false, t),
    };
    let digits = &rest[..rest.bytes().take_while(u8::is_ascii_digit).count()];
    if digits.is_empty() {
        return f64::NAN;
    }
    let v = digits.parse::<f64>().unwrap_or(f64::INFINITY);
    if neg { -v } else { v }
}

/// JS `Number(v)` — JSON 값을 숫자로(null 0, 불리언 0/1, 배열은 쉼표로 이은 글자, 객체 NaN)
pub fn to_number(v: &serde_json::Value) -> f64 {
    use serde_json::Value;
    match v {
        Value::Null => 0.0,
        Value::Bool(b) => f64::from(u8::from(*b)),
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        Value::String(s) => str_to_number(s),
        Value::Array(_) => str_to_number(&string_of(v)),
        Value::Object(_) => f64::NAN,
    }
}

/// JS 정수 Number → BigInt 컬럼 값. 정수가 아니면(BigInt RangeError) 또는 64비트를 넘으면(Prisma 오류) None
pub fn int_to_i64(n: f64) -> Option<i64> {
    (n.fract() == 0.0 && (-9_223_372_036_854_775_808.0..9_223_372_036_854_775_808.0).contains(&n)).then_some(n as i64)
}

/// JS `BigInt("…")` — 앞뒤 공백, 빈 글자는 0, 10진(부호 가능)·0x·0o·0b. i64를 넘으면 None(Prisma도 500)
pub fn big_int_string(s: &str) -> Option<i64> {
    let t = trim(s);
    if t.is_empty() {
        return Some(0);
    }
    let radix = |p: &str| t.get(..2).filter(|h| h.eq_ignore_ascii_case(p)).map(|_| &t[2..]);
    for (p, r) in [("0x", 16), ("0o", 8), ("0b", 2)] {
        if let Some(d) = radix(p) {
            return (!d.is_empty() && d.chars().all(|c| c.is_digit(r))).then(|| i64::from_str_radix(d, r).ok()).flatten();
        }
    }
    let digits = t.strip_prefix(['+', '-']).unwrap_or(t);
    (!digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit())).then(|| t.parse::<i64>().ok()).flatten()
}

/// JS `BigInt(v)` 뒤 Prisma BigInt 칸 — 실패(SyntaxError·RangeError·TypeError·64비트 초과)는 None(→ 500)
pub fn big_int(v: &serde_json::Value) -> Option<i64> {
    use serde_json::Value;
    match v {
        Value::Number(n) => int_to_i64(n.as_f64()?),
        Value::String(s) => big_int_string(s),
        Value::Bool(b) => Some(i64::from(*b)),
        // 배열은 ToPrimitive → 쉼표로 이은 글자
        Value::Array(_) => big_int_string(&string_of(v)),
        Value::Null | Value::Object(_) => None,
    }
}

/// `String.prototype.localeCompare` — Node 기본 로케일(en-US = ICU 루트 정렬, 3단계·문장부호 무시 안 함)과 같은 순서.
/// 바이트 순서와 다르다(`a` < `A` < `b`, 문장부호 < 숫자 < 라틴 < 한글)
pub fn locale_compare(a: &str, b: &str) -> std::cmp::Ordering {
    static C: std::sync::LazyLock<icu_collator::CollatorBorrowed<'static>> =
        std::sync::LazyLock::new(|| icu_collator::CollatorBorrowed::try_new(Default::default(), Default::default()).expect("ICU 정렬 데이터"));
    C.compare(a, b)
}

#[cfg(test)]
mod tests {
    #[test]
    fn parse_float_like_js() {
        for (s, want) in [("0.5", 0.5), (" 1.5x", 1.5), ("1e-1", 0.1), ("1.e2", 100.0), (".5", 0.5), ("-.5", -0.5), ("+2", 2.0), ("1e", 1.0), ("1e+", 1.0), ("Infinityx", f64::INFINITY), ("-Infinity", f64::NEG_INFINITY), ("0x10", 0.0), ("1.", 1.0), ("\u{a0}3", 3.0)] {
            assert_eq!(super::parse_float(s), want, "{s}");
        }
        for s in ["", ".", "-", "+-1", "abc", "infinity", ".e5", "e5"] {
            assert!(super::parse_float(s).is_nan(), "{s}");
        }
    }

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

    #[test]
    fn number_like_js() {
        for (s, n) in [("12", 12.0), (" 12 ", 12.0), ("", 0.0), ("  ", 0.0), ("0x10", 16.0), ("0B11", 3.0), ("0o17", 15.0), (".5", 0.5), ("5.", 5.0),
            ("+5", 5.0), ("-5", -5.0), ("1e3", 1000.0), ("1E+3", 1000.0), ("007", 7.0), ("Infinity", f64::INFINITY), ("-Infinity", f64::NEG_INFINITY),
            ("1e400", f64::INFINITY)] {
            assert_eq!(str_to_number(s), n, "{s:?}");
        }
        for s in ["abc", "-0x10", "0x", "1e", "e3", ".", "inf", "infinity", "NaN", "1_0", "1 2", "+-1", "0x1g", "Infinityx"] {
            assert!(str_to_number(s).is_nan(), "{s:?}");
        }
        let v: serde_json::Value = serde_json::from_str(r#"[[5], [], [1,2], {}, true, null, "0x1f"]"#).unwrap();
        let got: Vec<f64> = v.as_array().unwrap().iter().map(to_number).collect();
        assert_eq!(got[0], 5.0);
        assert_eq!(got[1], 0.0);
        assert!(got[2].is_nan() && got[3].is_nan());
        assert_eq!((got[4], got[5], got[6]), (1.0, 0.0, 31.0));
        let b: Vec<Option<i64>> = serde_json::from_str::<Vec<serde_json::Value>>(r#"[5, 5.0, 5.5, "5", " 5 ", "5.0", "0x10", [7], [], [1,2], true, {}, 1e20, "-0"]"#)
            .unwrap()
            .iter()
            .map(big_int)
            .collect();
        assert_eq!(b, vec![Some(5), Some(5), None, Some(5), Some(5), None, Some(16), Some(7), Some(0), None, Some(1), None, None, Some(0)]);
    }
    #[test]
    fn locale_compare_like_node() {
        // node -e "…sort((x,y)=>x.localeCompare(y))" 결과 그대로
        let mut v = vec![
            "b", "A", "a", "B", "가", "1", "_", "-x", "x y", "xy", "Ａ", "VIP", "vip", "R석", "S석", "1층", "2층", "10층", "A구역", "a구역", "나", "가나", "ㄱ",
            "é", "e", "f", "", " ", "Z", "z", "!", "~", "０", "①", "R", "r석", "스탠딩", "플로어", "1층 A", "1층A", "αβ", "中",
        ];
        v.sort_by(|x, y| locale_compare(x, y));
        let want = [
            "", " ", "_", "-x", "!", "~", "０", "1", "①", "10층", "1층", "1층 A", "1층A", "2층", "a", "A", "Ａ", "a구역", "A구역", "b", "B", "e", "é", "f", "R",
            "r석", "R석", "S석", "vip", "VIP", "x y", "xy", "z", "Z", "αβ", "ㄱ", "가", "가나", "나", "스탠딩", "플로어", "中",
        ];
        assert_eq!(v, want);
    }
}
