//! 포트폴리오 "직접 구성"(BLOCKS) sectionsJson·styleJson 검증·정규화 — TS portfolio/portfolio-layout.validator.ts 1:1.
//! 값 변환은 Jackson JsonNode.asText/asInt/asBoolean 규칙(TS as* 함수)을 따른다.
//! JS JSON.parse·JSON.stringify와 같은 결과를 내려고 글은 UTF-16 단위로 다룬다 — 외짝 서로게이트도 받아들이고,
//! 저장 글에는 JSON.stringify처럼 `\udXXX`로 쓴다(글자 수 자르기가 이모지 가운데를 가를 때 생긴다).
//! 새 블록 종류는 BLOCK_PROPS에 한 줄 + 웹 blocks/blockRegistry.js (TS 검증기도 같이).

use std::collections::{HashMap, HashSet};

use serde_json::Value;

use crate::js;

const MAX_RAW_LENGTH: usize = 20_000;
const MAX_BLOCKS: usize = 30;
/// 이 깊이부터의 객체·배열은 내용을 쓰지 않으므로(종류만 본다) 문법만 확인하고 버린다 — 깊은 중첩에도 재귀가 얕다
const BUILD_DEPTH: usize = 4;

type U16s = Vec<u16>;

#[derive(Clone, Copy)]
enum Prop {
    Text(usize),
    Enum(&'static [&'static str]),
    Int(i64, i64),
    Bool,
    Genre,
    Hex,
}

const BLOCK_PROPS: &[(&str, &[(&str, Prop)])] = &[
    ("hero", &[("tagline", Prop::Text(80)), ("align", Prop::Enum(&["left", "center"])), ("showStats", Prop::Bool)]),
    ("featuredWork", &[("title", Prop::Text(40))]),
    ("works", &[("title", Prop::Text(40))]),
    ("photos", &[("title", Prop::Text(40)), ("columns", Prop::Int(2, 4)), ("limit", Prop::Int(3, 60)), ("genre", Prop::Genre)]),
    ("text", &[("title", Prop::Text(60)), ("body", Prop::Text(2000))]),
    ("quote", &[("text", Prop::Text(300)), ("author", Prop::Text(40))]),
    ("testimonials", &[]),
    ("pricing", &[]),
    ("press", &[]),
    ("clients", &[]),
    ("gyeol", &[]),
    ("contact", &[("title", Prop::Text(40)), ("body", Prop::Text(300)), ("showBooking", Prop::Bool)]),
    ("newsletter", &[]),
];

const STYLE_PROPS: &[(&str, Prop)] = &[
    ("accent", Prop::Hex),
    ("background", Prop::Enum(&["light", "paper", "dark"])),
    ("spacing", Prop::Enum(&["compact", "normal", "airy"])),
    ("headingFont", Prop::Enum(&["sans", "serif"])),
];

/// 400 사유 — 블록 종류 이름이 들어가는 사유는 외짝 서로게이트가 있을 수 있어 UTF-16으로 둔다
#[derive(Debug)]
pub struct Bad(pub U16s);

fn bad(reason: &str) -> Bad {
    Bad(reason.encode_utf16().collect())
}

// ── JSON.parse ───────────────────────────────────────────────────────

#[derive(Debug)]
enum Jv {
    Null,
    Bool(bool),
    Num(f64),
    Str(U16s),
    Arr(Vec<Jv>),
    Obj(Vec<(U16s, Jv)>),
}

fn key_is(k: &[u16], name: &str) -> bool {
    k.iter().copied().eq(name.encode_utf16())
}

impl Jv {
    /// `obj[key]` — 객체가 아니거나 없으면 None (Object.prototype에는 여기서 읽는 이름이 없다)
    fn get(&self, key: &str) -> Option<&Jv> {
        match self {
            Jv::Obj(o) => o.iter().find(|(k, _)| key_is(k, key)).map(|(_, v)| v),
            _ => None,
        }
    }
}

struct Parser<'a> {
    s: &'a str,
    b: &'a [u8],
    i: usize,
}

type Pr<T> = Result<T, ()>;

impl<'a> Parser<'a> {
    fn new(s: &'a str) -> Self {
        Parser { s, b: s.as_bytes(), i: 0 }
    }

    fn peek(&self) -> Option<u8> {
        self.b.get(self.i).copied()
    }

    /// JSON 공백은 넷뿐(JS JSON.parse)
    fn ws(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.i += 1;
        }
    }

    fn eat(&mut self, c: u8) -> Pr<()> {
        if self.peek() == Some(c) {
            self.i += 1;
            Ok(())
        } else {
            Err(())
        }
    }

    fn document(mut self) -> Pr<Jv> {
        let v = self.value(0)?;
        self.ws();
        if self.i == self.b.len() { Ok(v) } else { Err(()) }
    }

    fn value(&mut self, depth: usize) -> Pr<Jv> {
        self.ws();
        match self.peek() {
            Some(b'{') if depth >= BUILD_DEPTH => {
                self.skip_container()?;
                Ok(Jv::Obj(Vec::new()))
            }
            Some(b'[') if depth >= BUILD_DEPTH => {
                self.skip_container()?;
                Ok(Jv::Arr(Vec::new()))
            }
            Some(b'{') => {
                self.i += 1;
                let mut o: Vec<(U16s, Jv)> = Vec::new();
                let mut at: HashMap<U16s, usize> = HashMap::new();
                self.ws();
                if self.peek() == Some(b'}') {
                    self.i += 1;
                    return Ok(Jv::Obj(o));
                }
                loop {
                    self.ws();
                    let k = self.string()?;
                    self.ws();
                    self.eat(b':')?;
                    let v = self.value(depth + 1)?;
                    // 같은 이름이 또 오면 값만 바뀐다(자리는 처음 그대로)
                    match at.get(&k) {
                        Some(&idx) => o[idx].1 = v,
                        None => {
                            at.insert(k.clone(), o.len());
                            o.push((k, v));
                        }
                    }
                    self.ws();
                    match self.peek() {
                        Some(b',') => self.i += 1,
                        Some(b'}') => {
                            self.i += 1;
                            return Ok(Jv::Obj(o));
                        }
                        _ => return Err(()),
                    }
                }
            }
            Some(b'[') => {
                self.i += 1;
                let mut a = Vec::new();
                self.ws();
                if self.peek() == Some(b']') {
                    self.i += 1;
                    return Ok(Jv::Arr(a));
                }
                loop {
                    a.push(self.value(depth + 1)?);
                    self.ws();
                    match self.peek() {
                        Some(b',') => self.i += 1,
                        Some(b']') => {
                            self.i += 1;
                            return Ok(Jv::Arr(a));
                        }
                        _ => return Err(()),
                    }
                }
            }
            _ => self.scalar(),
        }
    }

    fn scalar(&mut self) -> Pr<Jv> {
        match self.peek() {
            Some(b'"') => Ok(Jv::Str(self.string()?)),
            Some(b't') => self.literal("true", Jv::Bool(true)),
            Some(b'f') => self.literal("false", Jv::Bool(false)),
            Some(b'n') => self.literal("null", Jv::Null),
            Some(b'-' | b'0'..=b'9') => self.number(),
            _ => Err(()),
        }
    }

    fn literal(&mut self, word: &str, v: Jv) -> Pr<Jv> {
        if self.b[self.i..].starts_with(word.as_bytes()) {
            self.i += word.len();
            Ok(v)
        } else {
            Err(())
        }
    }

    fn digits(&mut self) -> usize {
        let start = self.i;
        while matches!(self.peek(), Some(b'0'..=b'9')) {
            self.i += 1;
        }
        self.i - start
    }

    /// `-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?` — 넘치면 Infinity (JS와 같음)
    fn number(&mut self) -> Pr<Jv> {
        let start = self.i;
        if self.peek() == Some(b'-') {
            self.i += 1;
        }
        match self.peek() {
            Some(b'0') => self.i += 1,
            Some(b'1'..=b'9') => {
                self.digits();
            }
            _ => return Err(()),
        }
        if self.peek() == Some(b'.') {
            self.i += 1;
            if self.digits() == 0 {
                return Err(());
            }
        }
        if matches!(self.peek(), Some(b'e' | b'E')) {
            self.i += 1;
            if matches!(self.peek(), Some(b'+' | b'-')) {
                self.i += 1;
            }
            if self.digits() == 0 {
                return Err(());
            }
        }
        self.s[start..self.i].parse::<f64>().map(Jv::Num).map_err(|_| ())
    }

    fn hex4(&mut self) -> Pr<u16> {
        let h = self.b.get(self.i..self.i + 4).ok_or(())?;
        let s = std::str::from_utf8(h).map_err(|_| ())?;
        if !s.bytes().all(|c| c.is_ascii_hexdigit()) {
            return Err(());
        }
        self.i += 4;
        u16::from_str_radix(s, 16).map_err(|_| ())
    }

    fn string(&mut self) -> Pr<U16s> {
        self.eat(b'"')?;
        let mut out = Vec::new();
        loop {
            let c = self.peek().ok_or(())?;
            match c {
                b'"' => {
                    self.i += 1;
                    return Ok(out);
                }
                b'\\' => {
                    self.i += 1;
                    let e = self.peek().ok_or(())?;
                    self.i += 1;
                    out.push(match e {
                        b'"' => 0x22,
                        b'\\' => 0x5C,
                        b'/' => 0x2F,
                        b'b' => 0x08,
                        b'f' => 0x0C,
                        b'n' => 0x0A,
                        b'r' => 0x0D,
                        b't' => 0x09,
                        b'u' => self.hex4()?,
                        _ => return Err(()),
                    });
                }
                0..=0x1F => return Err(()),
                0x20..=0x7F => {
                    out.push(c as u16);
                    self.i += 1;
                }
                _ => {
                    let ch = self.s[self.i..].chars().next().ok_or(())?;
                    self.i += ch.len_utf8();
                    let mut buf = [0u16; 2];
                    out.extend_from_slice(ch.encode_utf16(&mut buf));
                }
            }
        }
    }

    /// 깊은 곳의 객체·배열 — 반복문으로 문법만 확인 (V8 JSON.parse처럼 깊이 제한 없음)
    fn skip_container(&mut self) -> Pr<()> {
        #[derive(PartialEq, Clone, Copy)]
        enum St {
            ValueOrClose,
            KeyOrClose,
            CommaOrClose,
            Value,
            Key,
        }
        let mut stack: Vec<bool> = Vec::new(); // true = 객체
        let open_obj = self.peek() == Some(b'{');
        self.i += 1;
        stack.push(open_obj);
        let mut st = if open_obj { St::KeyOrClose } else { St::ValueOrClose };
        loop {
            self.ws();
            let c = self.peek().ok_or(())?;
            let mut closed = false;
            match st {
                St::ValueOrClose | St::Value => {
                    if st == St::ValueOrClose && c == b']' {
                        self.i += 1;
                        closed = true;
                    } else if c == b'[' {
                        self.i += 1;
                        stack.push(false);
                        st = St::ValueOrClose;
                    } else if c == b'{' {
                        self.i += 1;
                        stack.push(true);
                        st = St::KeyOrClose;
                    } else {
                        self.scalar()?;
                        st = St::CommaOrClose;
                    }
                }
                St::KeyOrClose | St::Key => {
                    if st == St::KeyOrClose && c == b'}' {
                        self.i += 1;
                        closed = true;
                    } else {
                        self.string()?;
                        self.ws();
                        self.eat(b':')?;
                        st = St::Value;
                    }
                }
                St::CommaOrClose => {
                    let obj = *stack.last().ok_or(())?;
                    if c == b',' {
                        self.i += 1;
                        st = if obj { St::Key } else { St::Value };
                    } else if (obj && c == b'}') || (!obj && c == b']') {
                        self.i += 1;
                        closed = true;
                    } else {
                        return Err(());
                    }
                }
            }
            if closed {
                stack.pop();
                if stack.is_empty() {
                    return Ok(());
                }
                st = St::CommaOrClose;
            }
        }
    }
}

// ── JSON.stringify ───────────────────────────────────────────────────

/// JSON.stringify의 문자열 따옴표 — 제어 문자는 \u00xx, 외짝 서로게이트는 \udxxx (소문자)
pub fn quote_units(out: &mut String, s: &[u16]) {
    out.push('"');
    let mut i = 0;
    while i < s.len() {
        let u = s[i];
        match u {
            0x22 => out.push_str("\\\""),
            0x5C => out.push_str("\\\\"),
            0x08 => out.push_str("\\b"),
            0x0C => out.push_str("\\f"),
            0x0A => out.push_str("\\n"),
            0x0D => out.push_str("\\r"),
            0x09 => out.push_str("\\t"),
            0..=0x1F => out.push_str(&format!("\\u{u:04x}")),
            0xD800..=0xDBFF if matches!(s.get(i + 1), Some(0xDC00..=0xDFFF)) => {
                let c = 0x10000 + (((u as u32) - 0xD800) << 10) + ((s[i + 1] as u32) - 0xDC00);
                out.push(char::from_u32(c).unwrap_or('\u{FFFD}'));
                i += 1;
            }
            0xD800..=0xDFFF => out.push_str(&format!("\\u{u:04x}")),
            _ => out.push(char::from_u32(u as u32).unwrap_or('\u{FFFD}')),
        }
        i += 1;
    }
    out.push('"');
}

/// 요청 본문의 값을 JSON.stringify — 숫자는 JS Number 표기(1.0 → 1)
pub fn js_stringify(v: &Value) -> String {
    let mut out = String::new();
    write_value(&mut out, v);
    out
}

fn write_value(out: &mut String, v: &Value) {
    match v {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&js::number_to_string(n.as_f64().unwrap_or(f64::NAN))),
        Value::String(s) => out.push_str(&serde_json::to_string(s).unwrap_or_default()),
        Value::Array(a) => {
            out.push('[');
            for (i, x) in a.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_value(out, x);
            }
            out.push(']');
        }
        Value::Object(o) => {
            out.push('{');
            for (i, (k, x)) in o.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&serde_json::to_string(k).unwrap_or_default());
                out.push(':');
                write_value(out, x);
            }
            out.push('}');
        }
    }
}

/// TS asJsonText — 없음·null은 null, 문자열은 그대로, 그 외는 직렬화(형식 검사는 아래 검증기가 한다)
pub fn as_json_text(v: Option<&Value>) -> Option<String> {
    match v {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => Some(s.clone()),
        Some(other) => Some(js_stringify(other)),
    }
}

// ── 값 변환(Jackson as*) ─────────────────────────────────────────────

fn units(s: &str) -> U16s {
    s.encode_utf16().collect()
}

/// JsonNode.asText(def) — 문자열·숫자·불리언은 글자로, 객체·배열은 "", null/없음은 def
fn as_text(v: Option<&Jv>, def: &str) -> U16s {
    match v {
        None | Some(Jv::Null) => units(def),
        Some(Jv::Str(s)) => s.clone(),
        Some(Jv::Num(n)) => units(&js::number_to_string(*n)),
        Some(Jv::Bool(b)) => units(if *b { "true" } else { "false" }),
        Some(Jv::Arr(_) | Jv::Obj(_)) => Vec::new(),
    }
}

/// JS Number(string) — 앞뒤 공백 무시, 빈 글은 0, 10진·Infinity·0x/0o/0b, 그 외 NaN
fn js_number(s: &str) -> f64 {
    let t = js::trim(s);
    if t.is_empty() {
        return 0.0;
    }
    match t {
        "Infinity" | "+Infinity" => return f64::INFINITY,
        "-Infinity" => return f64::NEG_INFINITY,
        _ => {}
    }
    let radix = |digits: &str, base: u32| -> f64 {
        if digits.is_empty() || !digits.chars().all(|c| c.is_digit(base)) {
            return f64::NAN;
        }
        digits.chars().fold(0.0, |acc, c| acc * base as f64 + c.to_digit(base).unwrap_or(0) as f64)
    };
    let lower2 = t.get(..2).map(str::to_ascii_lowercase);
    match lower2.as_deref() {
        Some("0x") => return radix(&t[2..], 16),
        Some("0o") => return radix(&t[2..], 8),
        Some("0b") => return radix(&t[2..], 2),
        _ => {}
    }
    // [+-]? (digits (. digits?)? | . digits) ([eE][+-]?digits)?
    let b = t.as_bytes();
    let mut i = 0;
    if matches!(b.first(), Some(b'+' | b'-')) {
        i += 1;
    }
    let int_start = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    let int_len = i - int_start;
    let mut frac_len = 0;
    if i < b.len() && b[i] == b'.' {
        i += 1;
        let f = i;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
        frac_len = i - f;
    }
    if int_len == 0 && frac_len == 0 {
        return f64::NAN;
    }
    if i < b.len() && (b[i] == b'e' || b[i] == b'E') {
        i += 1;
        if i < b.len() && (b[i] == b'+' || b[i] == b'-') {
            i += 1;
        }
        let e = i;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
        if i == e {
            return f64::NAN;
        }
    }
    if i != b.len() {
        return f64::NAN;
    }
    t.parse::<f64>().unwrap_or(f64::NAN)
}

/// JsonNode.asInt(def) — 숫자는 버림, 불리언 1/0, 문자열은 정수(안 되면 실수→버림) 아니면 def
fn as_int(v: Option<&Jv>, def: f64) -> f64 {
    match v {
        Some(Jv::Num(n)) => n.trunc(),
        Some(Jv::Bool(b)) => {
            if *b {
                1.0
            } else {
                0.0
            }
        }
        Some(Jv::Str(u)) => {
            let Ok(raw) = String::from_utf16(u) else { return def };
            let s = js::trim(&raw);
            let body = s.strip_prefix(['+', '-']).unwrap_or(s);
            if !body.is_empty() && body.bytes().all(|c| c.is_ascii_digit()) {
                let n = s.parse::<f64>().unwrap_or(f64::NAN);
                return if !(-2147483648.0..=2147483647.0).contains(&n) { def } else { n };
            }
            let d = js_number(s);
            if !s.is_empty() && d.is_finite() { d.trunc() } else { def }
        }
        _ => def,
    }
}

/// JsonNode.asBoolean(def) — 불리언 그대로, 정수는 !=0, 문자열 "true"/"false", 그 외 def
fn as_boolean(v: Option<&Jv>, def: bool) -> bool {
    match v {
        Some(Jv::Bool(b)) => *b,
        Some(Jv::Num(n)) => {
            if n.is_finite() && n.trunc() == *n {
                *n != 0.0
            } else {
                def
            }
        }
        Some(Jv::Str(u)) => match String::from_utf16(u).as_deref().map(js::trim) {
            Ok("true") => true,
            Ok("false") => false,
            _ => def,
        },
        _ => def,
    }
}

/// Java String.strip이 지우는 공백(TS javaStrip)
fn java_ws(u: u16) -> bool {
    matches!(u, 0x09..=0x0D | 0x1C..=0x20 | 0x1680 | 0x2000..=0x2006 | 0x2008..=0x200A | 0x2028 | 0x2029 | 0x205F | 0x3000)
}

fn java_strip(s: &[u16]) -> &[u16] {
    let mut a = 0;
    let mut b = s.len();
    while a < b && java_ws(s[a]) {
        a += 1;
    }
    while b > a && java_ws(s[b - 1]) {
        b -= 1;
    }
    &s[a..b]
}

/// `s.replace(/<[^>]*>/g, '')` — 닫는 `>`가 없는 `<`부터는 그대로
fn strip_tags(s: &[u16]) -> U16s {
    let mut out = Vec::with_capacity(s.len());
    let mut i = 0;
    while i < s.len() {
        if s[i] == b'<' as u16 {
            match s[i + 1..].iter().position(|&c| c == b'>' as u16) {
                Some(j) => {
                    i += j + 2;
                    continue;
                }
                None => {
                    out.extend_from_slice(&s[i..]);
                    break;
                }
            }
        }
        out.push(s[i]);
        i += 1;
    }
    out
}

fn ascii(s: &[u16]) -> Option<String> {
    s.iter().all(|&u| u < 0x80).then(|| s.iter().map(|&u| u as u8 as char).collect())
}

fn hex_ok(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|c| c.is_ascii_hexdigit())
}

fn genre_ok(s: &str) -> bool {
    s.len() <= 20 && s.bytes().all(|c| c.is_ascii_uppercase() || c == b'_')
}

fn id_ok(s: &str) -> bool {
    (1..=24).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}

// ── 정규화 ───────────────────────────────────────────────────────────

enum Out {
    Str(U16s),
    Int(i64),
    Bool(bool),
}

fn normalize_props(input: Option<&Jv>, spec: &[(&'static str, Prop)]) -> Result<Vec<(&'static str, Out)>, Bad> {
    let mut out = Vec::new();
    if !matches!(input, Some(Jv::Obj(_))) {
        return Ok(out);
    }
    let input = input.unwrap_or(&Jv::Null);
    for &(key, p) in spec {
        let v = input.get(key);
        if matches!(v, None | Some(Jv::Null)) {
            continue;
        }
        let val = match p {
            Prop::Text(max) => {
                let stripped = strip_tags(&as_text(v, ""));
                let s = java_strip(&stripped);
                Out::Str(s[..s.len().min(max)].to_vec())
            }
            Prop::Int(min, max) => {
                let n = as_int(v, min as f64);
                Out::Int(n.min(max as f64).max(min as f64) as i64)
            }
            Prop::Bool => Out::Bool(as_boolean(v, false)),
            Prop::Enum(options) => {
                let s = as_text(v, "");
                if !options.iter().any(|o| key_is(&s, o)) {
                    return Err(bad(&format!("허용되지 않는 설정 값입니다: {key}")));
                }
                Out::Str(s)
            }
            Prop::Hex => {
                let s = as_text(v, "");
                match ascii(&s).filter(|t| hex_ok(t)) {
                    Some(t) => Out::Str(units(&t.to_ascii_uppercase())),
                    None => return Err(bad("색은 #RRGGBB 형식이어야 합니다.")),
                }
            }
            Prop::Genre => {
                let s = as_text(v, "");
                if !ascii(&s).is_some_and(|t| genre_ok(&t)) {
                    return Err(bad("장르 코드가 올바르지 않습니다."));
                }
                Out::Str(s)
            }
        };
        out.push((key, val));
    }
    Ok(out)
}

fn write_props(out: &mut String, props: &[(&str, Out)]) {
    for (i, (k, v)) in props.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        quote_units(out, &units(k));
        out.push(':');
        match v {
            Out::Str(s) => quote_units(out, s),
            Out::Int(n) => out.push_str(&n.to_string()),
            Out::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        }
    }
}

fn parse(raw: Option<&str>, what: &str) -> Result<Option<Jv>, Bad> {
    let Some(raw) = raw else { return Ok(None) };
    let u = units(raw);
    if java_strip(&u).is_empty() {
        return Ok(None);
    }
    if u.len() > MAX_RAW_LENGTH {
        return Err(bad(&format!("{what} 내용이 너무 큽니다.")));
    }
    match Parser::new(raw).document() {
        Ok(node @ Jv::Obj(_)) => Ok(Some(node)),
        _ => Err(bad(&format!("{what} 형식이 올바르지 않습니다."))),
    }
}

fn random_id() -> String {
    uuid::Uuid::new_v4().to_string()[..8].to_string()
}

/// null·빈 글은 "구성 없음"(null)
pub fn normalize_sections(raw: Option<&str>) -> Result<Option<String>, Bad> {
    let Some(root) = parse(raw, "구성")? else { return Ok(None) };
    let Some(Jv::Arr(blocks)) = root.get("blocks") else { return Err(bad("구성에 블록 목록(blocks)이 없습니다.")) };
    if blocks.len() > MAX_BLOCKS {
        return Err(bad(&format!("블록은 최대 {MAX_BLOCKS}개까지 둘 수 있습니다.")));
    }
    let empty = Jv::Obj(Vec::new());
    let mut out = String::from("{\"version\":1,\"blocks\":[");
    let mut ids: HashSet<String> = HashSet::new();
    for (n, b) in blocks.iter().enumerate() {
        let node = if matches!(b, Jv::Obj(_)) { b } else { &empty };
        let ty = as_text(node.get("type"), "");
        let Some(&(name, spec)) = BLOCK_PROPS.iter().find(|(name, _)| key_is(&ty, name)) else {
            let mut msg = units("알 수 없는 블록 종류입니다: ");
            msg.extend_from_slice(java_strip(&strip_tags(&ty)));
            return Err(Bad(msg));
        };
        let mut id = ascii(&as_text(node.get("id"), "")).filter(|s| id_ok(s) && !ids.contains(s)).unwrap_or_default();
        if id.is_empty() {
            id = random_id();
        }
        ids.insert(id.clone());
        let visible = node.get("visible").is_none() || as_boolean(node.get("visible"), true);
        let props = normalize_props(node.get("props"), spec)?;
        if n > 0 {
            out.push(',');
        }
        out.push_str("{\"id\":");
        quote_units(&mut out, &units(&id));
        out.push_str(",\"type\":");
        quote_units(&mut out, &units(name));
        out.push_str(",\"visible\":");
        out.push_str(if visible { "true" } else { "false" });
        out.push_str(",\"props\":{");
        write_props(&mut out, &props);
        out.push_str("}}");
    }
    out.push_str("]}");
    Ok(Some(out))
}

pub fn normalize_style(raw: Option<&str>) -> Result<Option<String>, Bad> {
    let Some(root) = parse(raw, "스타일")? else { return Ok(None) };
    let props = normalize_props(Some(&root), STYLE_PROPS)?;
    let mut out = String::from("{");
    write_props(&mut out, &props);
    if !props.is_empty() {
        out.push(',');
    }
    out.push_str("\"version\":1}");
    Ok(Some(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sec(raw: &str) -> String {
        normalize_sections(Some(raw)).map(|o| o.unwrap_or_default()).unwrap_or_else(|b| format!("ERR {}", String::from_utf16_lossy(&b.0)))
    }

    #[test]
    fn parses_like_json_parse() {
        assert!(Parser::new("{\"a\":[1,2.5e3,-0,true,null,\"\\u00e9\\ud83d\"]}").document().is_ok());
        for bad in ["{\"a\":01}", "{\"a\":1,}", "{'a':1}", "[1 2]", "{\"a\":\"\t\"}", "{\"a\":.5}", "\u{FEFF}{}", "{\"a\":1}x", "{\"a\":\"\\x\"}"] {
            assert!(Parser::new(bad).document().is_err(), "{bad}");
        }
        // 깊은 중첩도 스택을 쓰지 않고 통과
        let deep = format!("{{\"blocks\":[{}{}]}}", "[".repeat(9000), "]".repeat(9000));
        assert!(Parser::new(&deep).document().is_ok());
        assert!(Parser::new(&format!("{}{}", "[".repeat(9000), "]".repeat(8999))).document().is_err());
        assert!(matches!(Parser::new("1e400").document(), Ok(Jv::Num(n)) if n.is_infinite()));
    }

    #[test]
    fn number_like_js() {
        assert_eq!(js_number("0x1A"), 26.0);
        assert!(js_number("-0x1A").is_nan());
        assert_eq!(js_number(" 5. "), 5.0);
        assert_eq!(js_number(".5e1"), 5.0);
        assert!(js_number(".").is_nan());
        assert!(js_number("inf").is_nan());
        assert!(js_number("1_0").is_nan());
        assert_eq!(js_number("-Infinity"), f64::NEG_INFINITY);
        assert_eq!(as_int(Some(&Jv::Str(units(" 3.9 "))), 2.0), 3.0);
        assert_eq!(as_int(Some(&Jv::Str(units("99999999999"))), 2.0), 2.0);
        assert_eq!(as_int(Some(&Jv::Str(units("0x10"))), 2.0), 16.0);
        assert!(as_boolean(Some(&Jv::Num(2.0)), false));
        assert!(as_boolean(Some(&Jv::Num(1.5)), true));
        assert!(!as_boolean(Some(&Jv::Str(units(" false "))), true));
    }

    #[test]
    fn sections_normalize() {
        assert_eq!(
            sec(r#"{"blocks":[{"id":"a1","type":"photos","props":{"columns":9,"limit":"7.9","genre":"","title":" <b>제목</b> ","x":1}}]}"#),
            r#"{"version":1,"blocks":[{"id":"a1","type":"photos","visible":true,"props":{"title":"제목","columns":4,"limit":7,"genre":""}}]}"#
        );
        assert_eq!(sec(r#"{"blocks":[{"type":"x<b>y</b>"}]}"#), "ERR 알 수 없는 블록 종류입니다: xy");
        assert_eq!(sec(r#"{"blocks":[1]}"#), "ERR 알 수 없는 블록 종류입니다: ");
        assert_eq!(sec(r#"{"blocks":{}}"#), "ERR 구성에 블록 목록(blocks)이 없습니다.");
        assert_eq!(sec(r#"{"blocks":[{"type":"hero","props":{"align":"right"}}]}"#), "ERR 허용되지 않는 설정 값입니다: align");
        assert_eq!(sec("[]"), "ERR 구성 형식이 올바르지 않습니다.");
        assert_eq!(normalize_sections(Some(" \u{3000} ")).unwrap(), None);
        // 80자 자르기가 이모지를 가르면 외짝 서로게이트 → \ud83d
        let tag = format!("{}😀", "a".repeat(79));
        let s = sec(&format!(r#"{{"blocks":[{{"id":"h","type":"hero","visible":0,"props":{{"tagline":"{tag}"}}}}]}}"#));
        assert!(s.ends_with(&format!(r#""visible":false,"props":{{"tagline":"{}\ud83d"}}}}]}}"#, "a".repeat(79))), "{s}");
        // 같은 id는 새로 만든다
        let s = sec(r#"{"blocks":[{"id":"x","type":"press"},{"id":"x","type":"press"}]}"#);
        assert!(s.starts_with(r#"{"version":1,"blocks":[{"id":"x","#) && !s.ends_with(r#"{"id":"x","type":"press","visible":true,"props":{}}]}"#), "{s}");
    }

    #[test]
    fn style_normalize() {
        assert_eq!(
            normalize_style(Some(r##"{"headingFont":"serif","accent":"#a1b2c3","z":1}"##)).unwrap().unwrap(),
            r##"{"accent":"#A1B2C3","headingFont":"serif","version":1}"##
        );
        assert_eq!(normalize_style(Some("{}")).unwrap().unwrap(), r#"{"version":1}"#);
        assert!(normalize_style(Some(r#"{"accent":"red"}"#)).is_err());
        assert_eq!(as_json_text(Some(&serde_json::json!({"a": 1.0, "b": [1e21]}))).unwrap(), r#"{"a":1,"b":[1e+21]}"#);
    }
}
