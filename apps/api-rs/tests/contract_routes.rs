//! packages/api-contract/routes.d.ts의 경로가 Rust 라우터에 실제로 있는지 확인한다.
//! 클라이언트는 이 표에 있는 경로만 타입 있게 부를 수 있으므로, 여기서 서버 쪽까지 막으면
//! "없는 경로 호출"(예: 예전 bookingApi.getMyBookings()의 /booking/my)이 테스트에서 잡힌다.
//!
//! 서버·DB 없이 소스를 정적으로 읽는다: `.route("/api/x/{id}", get(a).post(b))`의 경로와 메서드.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

const METHODS: [&str; 5] = ["get", "post", "put", "patch", "delete"];

fn manifest() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

/// `{id}`·`:id` 칸은 이름과 상관없이 `*`로 맞춘다.
fn norm(path: &str) -> String {
    let parts: Vec<&str> = path
        .split('/')
        .filter(|s| !s.is_empty())
        .map(|s| if s.starts_with(':') || (s.starts_with('{') && s.ends_with('}')) { "*" } else { s })
        .collect();
    format!("/{}", parts.join("/"))
}

fn rust_files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(dir).unwrap() {
        let p = entry.unwrap().path();
        if p.is_dir() {
            rust_files(&p, out);
        } else if p.extension().is_some_and(|e| e == "rs") {
            out.push(p);
        }
    }
}

/// `.route("경로", …)`의 두 번째 인자(짝 맞는 괄호까지)에서 `get(`·`post(` 같은 메서드를 찾는다.
fn routes_in(src: &str, out: &mut BTreeSet<String>) {
    let mut rest = src;
    while let Some(i) = rest.find(".route(\"") {
        rest = &rest[i + ".route(\"".len()..];
        let Some(end) = rest.find('"') else { break };
        let path = norm(&rest[..end]);
        let after = &rest[end + 1..];
        let mut depth = 1usize;
        let mut close = after.len();
        for (j, c) in after.char_indices() {
            match c {
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 {
                        close = j;
                        break;
                    }
                }
                _ => {}
            }
        }
        let expr = &after[..close];
        let bytes = expr.as_bytes();
        for m in METHODS {
            let needle = format!("{m}(");
            let mut from = 0;
            while let Some(k) = expr[from..].find(&needle) {
                let at = from + k;
                let prev = if at == 0 { b' ' } else { bytes[at - 1] };
                if !(prev.is_ascii_alphanumeric() || prev == b'_') {
                    out.insert(format!("{} {}", m.to_uppercase(), path));
                }
                from = at + needle.len();
            }
        }
        rest = after;
    }
}

fn server_routes() -> BTreeSet<String> {
    let mut files = Vec::new();
    rust_files(&manifest().join("src"), &mut files);
    let mut out = BTreeSet::new();
    for f in files {
        routes_in(&fs::read_to_string(f).unwrap(), &mut out);
    }
    out
}

fn contract_keys(iface: &str) -> Vec<String> {
    let src = fs::read_to_string(manifest().join("../../packages/api-contract/routes.d.ts")).unwrap();
    let start = src.find(&format!("export interface {iface} {{")).expect(iface);
    let body = &src[start..start + src[start..].find("\n}").unwrap()];
    body.lines()
        .filter_map(|l| {
            let l = l.trim_start();
            let rest = l.strip_prefix('\'')?;
            let key = &rest[..rest.find('\'')?];
            let (method, path) = key.split_once(' ')?;
            (method.chars().all(|c| c.is_ascii_uppercase()) && path.starts_with('/')).then(|| key.to_string())
        })
        .collect()
}

#[test]
fn scan_works() {
    let app = server_routes();
    assert!(app.contains("GET /api/booking"));
    assert!(app.contains("PUT /api/booking/*/checklist"));
    assert!(app.contains("DELETE /api/series/*"));
    assert!(!app.contains("GET /api/booking/my"));
}

#[test]
fn every_contract_route_exists() {
    let app = server_routes();
    let keys = contract_keys("ApiRoutes");
    assert!(keys.len() > 50, "경로 표를 못 읽음: {}", keys.len());
    let missing: Vec<&String> = keys
        .iter()
        .filter(|k| {
            let (method, path) = k.split_once(' ').unwrap();
            !app.contains(&format!("{method} {}", norm(&format!("/api{path}"))))
        })
        .collect();
    assert!(missing.is_empty(), "서버에 없는 계약 경로: {missing:?}");
}
