//! multipart/form-data 읽기 — TS(Nest FileInterceptor = multer 2 + busboy 1.6, Nest 기본 제한)와 같은 규칙.
//! 규칙은 TS 서버에 직접 요청을 보내 잰 값이다:
//! - 파일 칸은 `file` 하나만(다른 이름·두 번째 파일 → 400 C002), 20MB 초과 → 400 F002(정확히 20MB는 통과).
//!   예매 공지 읽기는 `image`·6MB(`parse_with`)
//! - 상한(TS common/upload-limits.ts, 2026-12-13): 파일 파트 1개(이름이 없어 건너뛰는 파일 파트도 센다), 글자 칸 20개,
//!   파트(건너뛴 것 포함) 25개, 글자 칸 하나 64KB(예매 공지는 128KB) — 넘으면 400 C002(정확히 상한은 통과)
//! - 글자 칸 이름이 없으면 400, 칸 이름 길이 제한은 없다
//! - Content-Disposition이 없거나 form-data가 아닌 파트는 건너뛴다(파트 수에는 들어간다)
//! - filename(filename* 우선)이 비어 있지 않거나 Content-Type이 application/octet-stream이면 파일, 아니면 글자 칸
//!   (filename=""인 이미지는 글자 칸이 된다), 파일 이름이 경로만 남으면(`dir/`) 그 파일은 건너뛴다
//! - 같은 이름의 글자 칸이 여럿이면 배열(TS req.body와 같음), 칸 이름의 %0A·%0D·%22는 되돌린다
//! - 경계(boundary)가 없거나 본문이 중간에 끊기면 400 C002
//!
//! 프레임(경계·헤더 줄)은 multer 크레이트(unsafe 없음)가 나누고, Content-Disposition·Content-Type 해석은 busboy와 같은 규칙으로 직접 한다.
//! TS와 다른 점(더 엄격): 본문 전체 상한 = 파일 상한 + 4MB(F002), 칸 이름의 대괄호(`a[b]`)를 객체로 풀지 않고 글자 그대로 둔다,
//! 헤더가 하나도 없는 파트는 건너뛰지 않고 400.

use axum::body::{Body, Bytes};
use axum::http::header::{CONTENT_DISPOSITION, CONTENT_TYPE};
use serde_json::Value;

use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::response::ErrorCode;

pub const FILE_LIMIT: usize = 20 * 1024 * 1024;
/// 글자 칸 하나의 기본 상한(TS uploadLimits fieldSize 기본값)
pub const FIELD_LIMIT: usize = 64 * 1024;
const FILES_LIMIT: usize = 1;
const FIELDS_LIMIT: usize = 20;
const PARTS_LIMIT: usize = 25;
/// 본문 전체 상한 = 파일 상한 + 이만큼(글자 칸·경계)
const EXTRA_BODY: usize = 4 * 1024 * 1024;

pub struct Upload {
    pub data: Vec<u8>,
    /// 파트 Content-Type의 `type/subtype`(소문자), 없으면 text/plain — TS file.mimetype
    pub mimetype: String,
}

#[derive(Default)]
pub struct Form {
    /// 글자 칸(같은 이름이 여럿이면 배열) — JSON·폼 본문이면 그 객체
    pub fields: Json,
    pub file: Option<Upload>,
}

fn bad() -> AppError {
    AppError::of(ErrorCode::INVALID_INPUT)
}

/// Content-Type 헤더 전체 → `type/subtype` 소문자 (요청 분기용)
pub fn essence(content_type: &str) -> String {
    content_type.split(';').next().unwrap_or("").trim().to_ascii_lowercase()
}

#[cfg(test)]
pub async fn parse(content_type: &str, body: Body) -> AppResult<Form> {
    parse_with(content_type, body, "file", FILE_LIMIT, FIELD_LIMIT).await
}

/// 파일 칸 이름·크기 상한을 정해서 — FileInterceptor(field, { limits: uploadLimits(file_limit, field_limit) }). 본문 전체 상한은 파일 상한 + 4MB
pub async fn parse_with(content_type: &str, body: Body, file_field: &str, file_limit: usize, field_limit: usize) -> AppResult<Form> {
    let boundary = multer::parse_boundary(content_type).map_err(|_| bad())?;
    let bytes = collect(body, file_limit + EXTRA_BODY).await?;
    let stream = futures_util::stream::once(async move { Ok::<Bytes, std::convert::Infallible>(bytes) });
    let mut mp = multer::Multipart::new(stream, boundary);
    let mut form = Form::default();
    let mut parts = 0usize;
    let mut files = 0usize;
    let mut fields = 0usize;
    while let Some(mut field) = mp.next_field().await.map_err(|_| bad())? {
        parts += 1;
        if parts > PARTS_LIMIT {
            return Err(bad());
        }
        let Some(disp) = field.headers().get(CONTENT_DISPOSITION).and_then(|v| parse_disposition(v.as_bytes())) else {
            continue;
        };
        if disp.kind != "form-data" {
            continue;
        }
        let name = disp.get("name").filter(|n| !n.is_empty()).map(decode_name);
        let filename = disp.get("filename*").filter(|f| !f.is_empty()).or_else(|| disp.get("filename").filter(|f| !f.is_empty())).map(basename);
        let mimetype = field.headers().get(CONTENT_TYPE).and_then(|v| parse_content_type(v.as_bytes())).unwrap_or_else(|| "text/plain".into());
        let is_file = mimetype == "application/octet-stream" || filename.is_some();
        // busboy는 이름을 보기 전에 파일·글자 칸 수를 센다(이름 없는 파일 파트도 한 개)
        if is_file {
            files += 1;
            if files > FILES_LIMIT {
                return Err(bad());
            }
        } else {
            fields += 1;
            if fields > FIELDS_LIMIT {
                return Err(bad());
            }
        }
        let Some(name) = name else { return Err(bad()) };
        if is_file {
            if filename.as_deref().is_none_or(str::is_empty) {
                continue;
            }
            if name != file_field || form.file.is_some() {
                return Err(bad());
            }
            let data = read_limited(&mut field, file_limit).await?.ok_or_else(|| AppError::of(ErrorCode::FILE_SIZE_EXCEEDED))?;
            form.file = Some(Upload { data, mimetype });
        } else {
            let data = read_limited(&mut field, field_limit).await?.ok_or_else(bad)?;
            if name.matches('[').count() > 32 || exceeds_array_index(&name, 1000.0) {
                return Err(bad());
            }
            append(&mut form.fields, name, String::from_utf8_lossy(&data).into_owned());
        }
    }
    Ok(form)
}

/// 버릴 본문 상한·시간 — 이보다 크거나 느리면 그냥 연결을 끊는다
const DRAIN_CAP: usize = 64 * 1024 * 1024;
const DRAIN_SECS: u64 = 30;

/// 본문을 상한까지 모은다. 넘으면 남은 본문을 버리고 400 F002, 보내다 끊기면 400 C002
pub async fn collect(body: Body, limit: usize) -> AppResult<Bytes> {
    use axum::body::HttpBody;
    use futures_util::StreamExt;
    // Content-Length만큼 미리 잡는다 — 두 배씩 늘리며 옮겨 담으면 큰 사진 하나에 잠깐 세 배까지 쓴다(부하 시험에서 발견)
    let hint = body.size_hint().exact().map_or(0, |n| usize::try_from(n).unwrap_or(usize::MAX).min(limit));
    let mut stream = body.into_data_stream();
    let mut out: Vec<u8> = Vec::with_capacity(hint);
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|_| bad())?;
        if out.len() + chunk.len() > limit {
            drop(out);
            discard(stream, chunk.len()).await;
            return Err(AppError::of(ErrorCode::FILE_SIZE_EXCEEDED));
        }
        out.extend_from_slice(&chunk);
    }
    Ok(Bytes::from(out))
}

/// 읽지 않은 본문을 버린다 — Node처럼. 그러지 않으면 응답 뒤 연결이 끊겨 아직 보내던 클라이언트가 응답 대신 EPIPE를 받는다
pub async fn drain(body: Body) {
    discard(body.into_data_stream(), 0).await;
}

async fn discard(mut stream: axum::body::BodyDataStream, mut seen: usize) {
    use futures_util::StreamExt;
    let _ = tokio::time::timeout(std::time::Duration::from_secs(DRAIN_SECS), async {
        while let Some(Ok(chunk)) = stream.next().await {
            seen += chunk.len();
            if seen > DRAIN_CAP {
                break;
            }
        }
    })
    .await;
}

/// 상한을 넘으면 Ok(None)
async fn read_limited(field: &mut multer::Field<'_>, limit: usize) -> AppResult<Option<Vec<u8>>> {
    let mut out = Vec::new();
    while let Some(chunk) = field.chunk().await.map_err(|_| bad())? {
        if out.len() + chunk.len() > limit {
            return Ok(None);
        }
        out.extend_from_slice(&chunk);
    }
    Ok(Some(out))
}

/// append-field — 같은 이름은 배열로
fn append(m: &mut Json, name: String, value: String) {
    match m.get_mut(&name) {
        None => {
            m.insert(name, Value::from(value));
        }
        Some(Value::Array(a)) => a.push(Value::from(value)),
        Some(old) => {
            let first = old.take();
            *old = Value::Array(vec![first, Value::from(value)]);
        }
    }
}

/// multer decodeFormDataName — 브라우저가 칸 이름에 넣는 %0A·%0D·%22만 되돌린다
fn decode_name(s: String) -> String {
    if !s.contains('%') {
        return s;
    }
    let b = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let rep = match (b[i + 1].to_ascii_uppercase(), b[i + 2].to_ascii_uppercase()) {
                (b'0', b'A') => Some(b'\n'),
                (b'0', b'D') => Some(b'\r'),
                (b'2', b'2') => Some(b'"'),
                _ => None,
            };
            if let Some(c) = rep {
                out.push(c);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    // ASCII 세 바이트를 ASCII 한 바이트로만 바꾸므로 UTF-8은 그대로 유효하다
    String::from_utf8(out).unwrap_or_default()
}

/// busboy basename — 마지막 `/`·`\` 뒤, `.`·`..`는 빈 이름
fn basename(p: String) -> String {
    let tail = match p.rfind(['/', '\\']) {
        Some(i) => p[i + 1..].to_string(),
        None => p,
    };
    if tail == "." || tail == ".." { String::new() } else { tail }
}

/// multer exceedsArrayIndexLimit — 대괄호 경로 모양(`a[1][x]`, 끝에 `[]` 허용)일 때만 `[숫자]`가 상한을 넘는지 본다
fn exceeds_array_index(name: &str, limit: f64) -> bool {
    let Some(open) = name.find('[') else { return false };
    if open == 0 {
        return false;
    }
    let mut rest = &name[open..];
    while !rest.is_empty() {
        if rest == "[]" {
            break;
        }
        if !rest.starts_with('[') {
            return false;
        }
        match rest[1..].find(']') {
            Some(close) if close > 0 => rest = &rest[close + 2..],
            _ => return false,
        }
    }
    let b = name.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'[' {
            let start = i + 1;
            let mut j = start;
            while j < b.len() && b[j].is_ascii_digit() {
                j += 1;
            }
            if j > start && j < b.len() && b[j] == b']' {
                if name[start..j].parse::<f64>().is_ok_and(|n| n > limit) {
                    return true;
                }
                i = j + 1;
                continue;
            }
        }
        i += 1;
    }
    false
}

struct Disposition {
    kind: String,
    params: Vec<(String, String)>,
}

impl Disposition {
    fn get(&self, key: &str) -> Option<String> {
        self.params.iter().find(|(k, _)| k == key).map(|(_, v)| v.clone())
    }
}

fn is_token(c: u8) -> bool {
    c.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&c)
}

fn is_qdtext(c: u8) -> bool {
    c == b'\t' || ((0x20..=0x7e).contains(&c) && c != b'"' && c != b'\\') || c >= 0x80
}

fn is_charset(c: u8) -> bool {
    c.is_ascii_alphanumeric() || b"!#$%&+-^_`{}~".contains(&c)
}

fn is_ext_value(c: u8) -> bool {
    c.is_ascii_alphanumeric() || b"!#$&+-.^_`|~".contains(&c)
}

/// 헤더 바이트를 busboy처럼 latin1 글자로
fn latin1(b: &[u8]) -> String {
    b.iter().map(|&c| c as char).collect()
}

fn hex(c: u8) -> Option<u8> {
    (c as char).to_digit(16).map(|d| d as u8)
}

/// busboy parseDisposition — 형식이 틀리면 None(그 파트는 건너뛴다)
fn parse_disposition(s: &[u8]) -> Option<Disposition> {
    if s.is_empty() {
        return None;
    }
    let mut i = 0;
    while i < s.len() && is_token(s[i]) {
        i += 1;
    }
    let kind = latin1(&s[..i]).to_lowercase();
    let mut params = Vec::new();
    if i < s.len() {
        parse_params(s, i, &mut params, true)?;
    }
    Some(Disposition { kind, params })
}

/// busboy parseContentType → `type/subtype` 소문자, 형식이 틀리면 None(text/plain으로 본다)
fn parse_content_type(s: &[u8]) -> Option<String> {
    let mut i = 0;
    while i < s.len() && is_token(s[i]) {
        i += 1;
    }
    if i == 0 || i == s.len() || s[i] != b'/' {
        return None;
    }
    let kind = latin1(&s[..i]).to_lowercase();
    i += 1;
    let sub_start = i;
    while i < s.len() && is_token(s[i]) {
        i += 1;
    }
    if i == sub_start {
        return None;
    }
    let sub = latin1(&s[sub_start..i]).to_lowercase();
    if i < s.len() {
        parse_params(s, i, &mut Vec::new(), false)?;
    }
    Some(format!("{kind}/{sub}"))
}

fn skip_ws(s: &[u8], mut i: usize) -> usize {
    while i < s.len() && (s[i] == b' ' || s[i] == b'\t') {
        i += 1;
    }
    i
}

/// `; 이름=값` 반복 — busboy parseDispositionParams / parseContentTypeParams. extended면 `이름*=charset'lang'%XX` 해석
fn parse_params(s: &[u8], mut i: usize, out: &mut Vec<(String, String)>, extended: bool) -> Option<()> {
    let len = s.len();
    while i < len {
        i = skip_ws(s, i);
        if i == len {
            break;
        }
        if s[i] != b';' {
            return None;
        }
        i = skip_ws(s, i + 1);
        if i == len {
            return None;
        }
        let name_start = i;
        while i < len && s[i] != b'=' {
            if !is_token(s[i]) {
                return None;
            }
            i += 1;
        }
        if i == len {
            return None;
        }
        let name = &s[name_start..i];
        let value: String;
        if extended && name.last() == Some(&b'*') {
            i += 1;
            let cs_start = i;
            while i < len && s[i] != b'\'' {
                if !is_charset(s[i]) {
                    return None;
                }
                i += 1;
            }
            if i == len {
                return None;
            }
            let charset = latin1(&s[cs_start..i]).to_lowercase();
            i += 1;
            while i < len && s[i] != b'\'' {
                i += 1;
            }
            if i == len {
                return None;
            }
            i += 1;
            if i == len {
                return None;
            }
            let mut raw = Vec::new();
            while i < len {
                let c = s[i];
                if is_ext_value(c) {
                    raw.push(c);
                    i += 1;
                } else if c == b'%' {
                    let (Some(h), Some(l)) = (s.get(i + 1).and_then(|&c| hex(c)), s.get(i + 2).and_then(|&c| hex(c))) else {
                        return None;
                    };
                    raw.push((h << 4) | l);
                    i += 3;
                } else {
                    break;
                }
            }
            value = match charset.as_str() {
                "latin1" | "ascii" | "us-ascii" | "iso-8859-1" | "iso8859-1" | "iso88591" | "iso_8859-1" | "windows-1252" | "iso_8859-1:1987"
                | "cp1252" | "x-cp1252" => latin1(&raw),
                // utf-8, 그리고 드문 문자 집합은 UTF-8로 읽는다(파일 여부·이름 끝부분만 쓰므로 충분)
                _ => String::from_utf8_lossy(&raw).into_owned(),
            };
        } else {
            i += 1;
            if i == len {
                return None;
            }
            let mut v = Vec::new();
            if s[i] == b'"' {
                i += 1;
                let mut escaping = false;
                loop {
                    if i == len {
                        return None;
                    }
                    let c = s[i];
                    if c == b'\\' {
                        if escaping {
                            v.push(b'\\');
                        }
                        escaping = !escaping;
                        i += 1;
                        continue;
                    }
                    if c == b'"' {
                        if escaping {
                            v.push(b'"');
                            escaping = false;
                            i += 1;
                            continue;
                        }
                        break;
                    }
                    if escaping {
                        v.push(b'\\');
                        escaping = false;
                    }
                    if !is_qdtext(c) {
                        return None;
                    }
                    v.push(c);
                    i += 1;
                }
                i += 1;
            } else {
                let start = i;
                while i < len && is_token(s[i]) {
                    i += 1;
                }
                if i == start {
                    return None;
                }
                v.extend_from_slice(&s[start..i]);
            }
            value = latin1(&v);
        }
        let key = latin1(name).to_lowercase();
        if !out.iter().any(|(k, _)| *k == key) {
            out.push((key, value));
        }
    }
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nfake";

    fn part(h: &str, body: &[u8]) -> Vec<u8> {
        let mut v = format!("--xx\r\n{h}\r\n\r\n").into_bytes();
        v.extend_from_slice(body);
        v.extend_from_slice(b"\r\n");
        v
    }

    async fn run(parts: Vec<Vec<u8>>) -> AppResult<Form> {
        let mut b = parts.concat();
        b.extend_from_slice(b"--xx--\r\n");
        parse("multipart/form-data; boundary=xx", Body::from(b)).await
    }

    fn code(r: AppResult<Form>) -> String {
        r.err().map(|e| e.code).unwrap_or_else(|| "ok".into())
    }

    #[tokio::test]
    async fn rules_measured_on_ts() {
        let file = |h: &str| part(&format!("Content-Disposition: form-data; {h}\r\nContent-Type: image/png"), PNG);
        // 글자 칸 64KB 정확히 통과, +1 → 400
        let f = run(vec![part("Content-Disposition: form-data; name=\"t\"", &vec![b'a'; FIELD_LIMIT])]).await.unwrap();
        assert_eq!(f.fields["t"].as_str().unwrap().len(), FIELD_LIMIT);
        assert_eq!(code(run(vec![part("Content-Disposition: form-data; name=\"t\"", &vec![b'a'; FIELD_LIMIT + 1])]).await), "C002");
        // 이름 없음 → 400, 긴 이름은 괜찮다
        assert_eq!(code(run(vec![part("Content-Disposition: form-data", b"v")]).await), "C002");
        assert!(run(vec![part(&format!("Content-Disposition: form-data; name=\"{}\"", "n".repeat(150)), b"v")]).await.is_ok());
        // filename="" 이미지는 글자 칸
        let f = run(vec![file("name=\"file\"; filename=\"\"")]).await.unwrap();
        assert!(f.file.is_none() && f.fields.contains_key("file"));
        // 두 번째 파일·다른 이름 → 400
        assert_eq!(code(run(vec![file("name=\"file\"; filename=\"a.png\""), file("name=\"file\"; filename=\"b.png\"")]).await), "C002");
        assert_eq!(code(run(vec![file("name=\"other\"; filename=\"a.png\"")]).await), "C002");
        // Content-Disposition 없는 파트·attachment는 건너뜀
        let f = run(vec![part("Content-Type: text/plain", b"x"), file("name=\"file\"; filename=\"a.png\"")]).await.unwrap();
        assert_eq!(f.file.unwrap().mimetype, "image/png");
        assert!(run(vec![part("Content-Disposition: attachment; name=\"file\"; filename=\"a.png\"", PNG)]).await.unwrap().file.is_none());
        // 경로만 남는 이름·이름 없는 octet-stream은 건너뜀
        assert!(run(vec![file("name=\"file\"; filename=\"dir/\"")]).await.unwrap().file.is_none());
        assert!(run(vec![part("Content-Disposition: form-data; name=\"file\"\r\nContent-Type: application/octet-stream", PNG)]).await.unwrap().file.is_none());
        // filename*, 따옴표 없는 값, 대문자 Content-Type
        assert!(run(vec![file("name=\"file\"; filename*=UTF-8''%ED%95%9C.png")]).await.unwrap().file.is_some());
        let f = run(vec![part("Content-Disposition: form-data; name=file; filename=a.png\r\nContent-Type: IMAGE/PNG; x=1", PNG)]).await.unwrap();
        assert_eq!(f.file.unwrap().mimetype, "image/png");
        // 글자 칸 20개 통과, 21개 → 400 / 파트 25개 통과, 26개 → 400 (건너뛴 파트도 센다)
        let many = |n: usize| (0..n).map(|i| part(&format!("Content-Disposition: form-data; name=\"f{i}\""), b"v")).collect::<Vec<_>>();
        assert!(run(many(20)).await.is_ok());
        assert_eq!(code(run(many(21)).await), "C002");
        let skipped = |n: usize| (0..n).map(|_| part("Content-Type: text/plain", b"x")).collect::<Vec<_>>();
        assert!(run(skipped(25)).await.is_ok());
        assert_eq!(code(run(skipped(26)).await), "C002");
        // 이름 없어 건너뛴 파일 파트도 파일 한 개로 센다
        let nameless = part("Content-Disposition: form-data; name=\"x\"\r\nContent-Type: application/octet-stream", PNG);
        assert_eq!(code(run(vec![nameless, file("name=\"file\"; filename=\"a.png\"")]).await), "C002");
        // 대괄호 깊이·배열 번호 상한, %6C는 되돌리지 않는다
        let deep = format!("a{}", "[x]".repeat(33));
        assert_eq!(code(run(vec![part(&format!("Content-Disposition: form-data; name=\"{deep}\""), b"v")]).await), "C002");
        assert_eq!(code(run(vec![part("Content-Disposition: form-data; name=\"a[1001]\"", b"v")]).await), "C002");
        assert!(run(vec![part("Content-Disposition: form-data; name=\"a[1000]\"", b"v")]).await.is_ok());
        assert_eq!(code(run(vec![file("name=\"fi%6Ce\"; filename=\"a.png\"")]).await), "C002");
        // 같은 이름은 배열
        let f = run(vec![part("Content-Disposition: form-data; name=\"t\"", b"1"), part("Content-Disposition: form-data; name=\"t\"", b"2")]).await.unwrap();
        assert_eq!(f.fields["t"], serde_json::json!(["1", "2"]));
        // 파일 20MB 정확히 통과, +1 → F002
        let big = |n: usize| part("Content-Disposition: form-data; name=\"file\"; filename=\"a.png\"\r\nContent-Type: image/png", &vec![0xff; n]);
        assert_eq!(run(vec![big(FILE_LIMIT)]).await.unwrap().file.unwrap().data.len(), FILE_LIMIT);
        assert_eq!(code(run(vec![big(FILE_LIMIT + 1)]).await), "F002");
    }

    #[tokio::test]
    async fn broken_bodies_are_400() {
        assert_eq!(code(parse("multipart/form-data", Body::from("abc")).await), "C002");
        assert_eq!(code(parse("multipart/form-data; boundary=xx", Body::from("")).await), "C002");
        let mut b = part("Content-Disposition: form-data; name=\"t\"", b"v");
        b.truncate(b.len() - 2);
        assert_eq!(code(parse("multipart/form-data; boundary=xx", Body::from(b)).await), "C002");
        // 닫는 경계만 있는 본문은 빈 폼
        assert!(parse("multipart/form-data; boundary=xx", Body::from("--xx--\r\n")).await.unwrap().fields.is_empty());
    }

    #[test]
    fn disposition_like_busboy() {
        let d = parse_disposition(br#"form-data; name="a\"b\\c\x"; FILENAME="f.png""#).unwrap();
        assert_eq!(d.get("name").unwrap(), r#"a"b\c\x"#);
        assert_eq!(d.get("filename").unwrap(), "f.png");
        assert!(parse_disposition(b"form-data; name").is_none());
        assert!(parse_disposition(b"form-data; name=\"x").is_none());
        assert_eq!(parse_disposition(b"form-data;name=a;name=b").unwrap().get("name").unwrap(), "a");
        // multer defParamCharset latin1 — UTF-8 세 바이트가 글자 세 개가 된다
    assert_eq!(parse_disposition("form-data; filename=\"한.png\"".as_bytes()).unwrap().get("filename").unwrap().chars().count(), 7);
        assert_eq!(parse_content_type(b"text/plain; charset=utf-8").as_deref(), Some("text/plain"));
        assert!(parse_content_type(b"image").is_none());
        assert!(parse_content_type(b"image/png; bad").is_none());
        assert_eq!(basename("C:\\x\\..".into()), "");
        assert_eq!(decode_name("a%22b%0d".into()), "a\"b\r");
    }
}
