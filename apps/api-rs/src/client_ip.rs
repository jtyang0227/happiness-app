//! TS common/client-ip.ts (= Spring ClientIp) — APP_CLIENT_IP_HEADER → X-Forwarded-For → 소켓 주소.
//! APP_TRUSTED_PROXY_HOPS=N이면 X-Forwarded-For의 오른쪽에서 N번째, 아니면 첫 값.

use axum::http::HeaderMap;
use std::net::IpAddr;

use crate::escape::escape_html4;

pub fn resolve(headers: &HeaderMap, peer: Option<IpAddr>, trusted_header: Option<&str>, hops: usize) -> String {
    if let Some(h) = trusted_header {
        if let Some(v) = header_str(headers, h).map(|v| escape_html4(&v).trim().to_string()).filter(|v| !v.is_empty()) {
            return v;
        }
    }
    // TS는 헤더 값을 escapeHtml4로 바꾼 뒤 읽는다(xss-query.middleware header()) — 감사 로그·속도 제한 키가 같게
    if let Some(fwd) = header_str(headers, "x-forwarded-for").map(|v| escape_html4(&v)).filter(|v| !v.trim().is_empty()) {
        let parts: Vec<&str> = fwd.split(',').collect();
        if hops > 0 {
            let v = parts[parts.len().saturating_sub(hops)].trim();
            if !v.is_empty() {
                return v.to_string();
            }
        }
        return parts[0].trim().to_string();
    }
    peer.map(|p| p.to_string()).unwrap_or_default()
}

/// Express req.headers[name] — 같은 이름이 여러 번 오면 ", "로 이어 붙인다 (Node http 규칙, set-cookie 제외)
pub fn header_str<'a>(headers: &'a HeaderMap, name: &str) -> Option<std::borrow::Cow<'a, str>> {
    let mut values = headers.get_all(name).iter().filter_map(|v| v.to_str().ok());
    let first = values.next()?;
    let rest: Vec<&str> = values.collect();
    if rest.is_empty() {
        Some(std::borrow::Cow::Borrowed(first))
    } else {
        let mut s = first.to_string();
        for r in rest {
            s.push_str(", ");
            s.push_str(r);
        }
        Some(std::borrow::Cow::Owned(s))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    fn h(pairs: &[(&'static str, &'static str)]) -> HeaderMap {
        let mut m = HeaderMap::new();
        for (k, v) in pairs {
            m.append(*k, HeaderValue::from_static(v));
        }
        m
    }

    #[test]
    fn first_forwarded_value_without_hops() {
        let m = h(&[("x-forwarded-for", "1.1.1.1, 2.2.2.2")]);
        assert_eq!(resolve(&m, None, None, 0), "1.1.1.1");
    }

    #[test]
    fn right_side_with_hops() {
        let m = h(&[("x-forwarded-for", "spoofed, 1.1.1.1, 9.9.9.9")]);
        assert_eq!(resolve(&m, None, None, 1), "9.9.9.9");
        assert_eq!(resolve(&m, None, None, 2), "1.1.1.1");
        assert_eq!(resolve(&m, None, None, 10), "spoofed");
    }

    #[test]
    fn trusted_header_wins_then_peer() {
        let m = h(&[("cf-connecting-ip", "5.5.5.5"), ("x-forwarded-for", "1.1.1.1")]);
        assert_eq!(resolve(&m, None, Some("CF-Connecting-IP"), 0), "5.5.5.5");
        let peer: IpAddr = "127.0.0.1".parse().unwrap();
        assert_eq!(resolve(&HeaderMap::new(), Some(peer), None, 0), "127.0.0.1");
    }

    #[test]
    fn repeated_header_joined_like_node() {
        let m = h(&[("x-forwarded-for", "1.1.1.1"), ("x-forwarded-for", "2.2.2.2")]);
        assert_eq!(resolve(&m, None, None, 1), "2.2.2.2");
    }
}
