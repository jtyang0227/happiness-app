//! TS ops/notion-sync.service.ts — 예약·문의를 운영자 노션 DB로 옮긴다(단방향, 앱 → 노션).
//! - NOTION_TOKEN과 대상 DB ID가 없으면 아무것도 하지 않는다(기본 꺼짐)
//! - 사용자 요청을 막지 않는다: 기다리지 않고(spawn), 실패는 경고 로그만
//! - 고객 이름은 가리고, 연락처는 OPS_NOTION_INCLUDE_CONTACT=true일 때만

use chrono::NaiveDateTime;
use serde_json::{Map, Value, json};
use std::time::Duration;

use crate::js;

const NOTION_API: &str = "https://api.notion.com/v1";
const NOTION_VERSION: &str = "2022-06-28";

#[derive(Clone)]
pub struct Notion {
    http: reqwest::Client,
}

fn env(name: &str) -> Option<String> {
    std::env::var(name).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

/// JS `s.slice(0, n)` (UTF-16) — 서로게이트 쌍 가운데서 잘리면 그 반쪽은 버린다
fn slice16(s: &str, n: usize) -> String {
    let mut out = String::new();
    let mut used = 0;
    for c in s.chars() {
        let w = c.len_utf16();
        if used + w > n {
            break;
        }
        used += w;
        out.push(c);
    }
    out
}

fn text(s: Option<&str>) -> Value {
    match s.filter(|s| !s.is_empty()) {
        Some(s) => json!({ "rich_text": [{ "text": { "content": slice16(s, 2000) } }] }),
        None => json!({ "rich_text": [] }),
    }
}

fn title(s: &str) -> Value {
    json!({ "title": [{ "text": { "content": slice16(s, 200) } }] })
}

fn select(s: Option<&str>) -> Value {
    match s.filter(|s| !s.is_empty()) {
        Some(s) => json!({ "select": { "name": s.replace(',', " ") } }),
        None => json!({ "select": null }),
    }
}

fn date(d: Option<String>) -> Value {
    match d.filter(|d| !d.is_empty()) {
        Some(d) => json!({ "date": { "start": d } }),
        None => json!({ "date": null }),
    }
}

fn num(n: Option<f64>) -> Value {
    json!({ "number": n.map(js::num) })
}

/// "김민수" → "김*수", "이준" → "이*", 영문 "John" → "J**n"
pub fn mask_name(name: Option<&str>) -> String {
    let chars: Vec<char> = js::trim(name.unwrap_or("")).chars().collect();
    match chars.len() {
        0 => "(이름 없음)".into(),
        1 => "*".into(),
        2 => format!("{}*", chars[0]),
        n => format!("{}{}{}", chars[0], "*".repeat(n - 2), chars[n - 1]),
    }
}

fn shoot_type_label(t: Option<&str>) -> Option<String> {
    let t = t.filter(|t| !t.is_empty())?;
    Some(
        match t {
            "WEDDING" => "웨딩",
            "SNAP" => "스냅",
            "PROFILE" => "프로필",
            "MATERNITY" => "만삭",
            "NEWBORN" => "신생아",
            "COMMERCIAL" => "상업",
            "CUSTOM" => "협의",
            other => other,
        }
        .to_string(),
    )
}

fn local_date(d: NaiveDateTime) -> String {
    d.format("%Y-%m-%d").to_string()
}

/// 문의 한 줄 (inquiries)
pub struct InquiryRecord {
    pub id: i64,
    pub receiver_member_id: i64,
    pub sender_name: String,
    pub sender_email: String,
    pub shoot_type: Option<String>,
    pub shoot_date: Option<String>,
    pub budget: Option<String>,
    pub message: String,
    pub created_at: NaiveDateTime,
}

pub fn inquiry_properties(i: &InquiryRecord, include_contact: bool) -> Map<String, Value> {
    let ty = shoot_type_label(i.shoot_type.as_deref());
    // message.replace(/\s+/g, ' ').trim()
    let mut summary = String::new();
    let mut in_space = false;
    for c in i.message.chars() {
        if js::is_space(c) {
            if !in_space {
                summary.push(' ');
            }
            in_space = true;
        } else {
            summary.push(c);
            in_space = false;
        }
    }
    let summary = js::trim(&summary).to_string();
    let summary = if summary.encode_utf16().count() > 200 { format!("{}…", slice16(&summary, 200)) } else { summary };
    let want = i.shoot_date.as_deref().filter(|d| {
        let b = d.as_bytes();
        b.len() == 10 && b[4] == b'-' && b[7] == b'-' && b.iter().enumerate().all(|(k, c)| k == 4 || k == 7 || c.is_ascii_digit())
    });
    let mut p = Map::new();
    p.insert("제목".into(), title(&format!("{} · {}", mask_name(Some(&i.sender_name)), ty.as_deref().unwrap_or("문의"))));
    p.insert("문의 ID".into(), num(Some(i.id as f64)));
    p.insert("출처".into(), select(Some("앱")));
    p.insert("처리 상태".into(), select(Some("새 문의")));
    p.insert("작가 회원 ID".into(), num(Some(i.receiver_member_id as f64)));
    p.insert("촬영 종류".into(), text(ty.as_deref()));
    p.insert("희망 날짜".into(), date(want.map(String::from)));
    p.insert("예산".into(), text(i.budget.as_deref()));
    p.insert("요약".into(), text(Some(&summary)));
    p.insert("접수일".into(), date(Some(local_date(i.created_at))));
    if include_contact {
        p.insert("연락처".into(), text(Some(&i.sender_email)));
    }
    p
}

/// 예약 한 줄 (bookings) — 날짜 칸은 'YYYY-MM-DD'
pub struct BookingRecord {
    pub id: i64,
    pub member_id: i64,
    pub client_name: String,
    pub client_phone: Option<String>,
    pub client_email: Option<String>,
    pub status: Option<String>,
    pub shoot_date: Option<String>,
    pub shoot_time: Option<String>,
    pub shoot_type: Option<String>,
    pub delivery_deadline: Option<String>,
    pub deposit_amount: Option<i32>,
    pub deposit_status: Option<String>,
    pub balance_amount: Option<i32>,
    pub balance_status: Option<String>,
    pub memo: Option<String>,
    pub reject_reason: Option<String>,
    pub created_at: NaiveDateTime,
}

fn status_label(s: Option<&str>) -> Option<String> {
    let s = s?;
    Some(
        match s {
            "REQUESTED" => "요청",
            "CONFIRMED" => "확정",
            "REJECTED" => "거절",
            "CANCELLED" => "취소",
            other => other,
        }
        .to_string(),
    )
}

fn payment_label(s: Option<&str>) -> Option<&'static str> {
    match s? {
        "PENDING" => Some("미수"),
        "RECEIVED" => Some("수금"),
        _ => None,
    }
}

pub fn booking_properties(b: &BookingRecord, include_contact: bool) -> Map<String, Value> {
    let ty = shoot_type_label(b.shoot_type.as_deref());
    let who = mask_name(Some(&b.client_name));
    let mut p = Map::new();
    p.insert("고객".into(), title(&match &ty {
        Some(t) => format!("{who} · {t}"),
        None => who,
    }));
    p.insert("예약 ID".into(), num(Some(b.id as f64)));
    // STATUS_LABEL[b.status ?? ''] ?? b.status
    p.insert("상태".into(), select(status_label(b.status.as_deref()).as_deref()));
    p.insert("촬영일".into(), date(b.shoot_date.clone()));
    p.insert("촬영 시간".into(), text(b.shoot_time.as_deref()));
    p.insert("촬영 종류".into(), select(ty.as_deref()));
    p.insert("작가 회원 ID".into(), num(Some(b.member_id as f64)));
    p.insert("납품 기한".into(), date(b.delivery_deadline.clone()));
    p.insert("계약금".into(), num(b.deposit_amount.map(f64::from)));
    p.insert("계약금 상태".into(), select(payment_label(b.deposit_status.as_deref())));
    p.insert("잔금".into(), num(b.balance_amount.map(f64::from)));
    p.insert("잔금 상태".into(), select(payment_label(b.balance_status.as_deref())));
    p.insert("메모".into(), text(b.memo.as_deref()));
    p.insert("거절 사유".into(), text(b.reject_reason.as_deref()));
    p.insert("접수일".into(), date(Some(local_date(b.created_at))));
    if include_contact {
        let joined = [b.client_phone.as_deref(), b.client_email.as_deref()].into_iter().flatten().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" / ");
        p.insert("연락처".into(), text(Some(&joined)));
    }
    p
}

impl Notion {
    pub fn new(http: reqwest::Client) -> Self {
        Self { http }
    }

    fn include_contact() -> bool {
        std::env::var("OPS_NOTION_INCLUDE_CONTACT").map(|v| v == "true").unwrap_or(false)
    }

    /// 문의 생성 후 — 처리 상태는 운영자가 노션에서 바꾸므로 이미 있으면 덮어쓰지 않는다
    pub fn inquiry_created(&self, i: &InquiryRecord) {
        let (Some(token), Some(db)) = (env("NOTION_TOKEN"), env("NOTION_INQUIRY_DB_ID")) else { return };
        let props = inquiry_properties(i, Self::include_contact());
        let (http, id) = (self.http.clone(), i.id);
        tokio::spawn(async move {
            if let Err(e) = upsert(&http, &token, &db, "문의 ID", id, props, true).await {
                tracing::warn!(target: "NotionSyncService", "[Notion] 문의 {id} 동기화 실패 (문의는 저장됨): {e}");
            }
        });
    }

    /// 예약 생성·상태 변경 후
    pub fn booking_changed(&self, b: &BookingRecord) {
        let (Some(token), Some(db)) = (env("NOTION_TOKEN"), env("NOTION_BOOKING_DB_ID")) else { return };
        let props = booking_properties(b, Self::include_contact());
        let (http, id) = (self.http.clone(), b.id);
        tokio::spawn(async move {
            if let Err(e) = upsert(&http, &token, &db, "예약 ID", id, props, false).await {
                tracing::warn!(target: "NotionSyncService", "[Notion] 예약 {id} 동기화 실패 (예약은 저장됨): {e}");
            }
        });
    }
}

async fn call(http: &reqwest::Client, token: &str, method: reqwest::Method, path: &str, body: Value) -> Result<Value, String> {
    let kind = path.split('/').nth(1).unwrap_or("").to_string();
    let res = http
        .request(method.clone(), format!("{NOTION_API}{path}"))
        .bearer_auth(token)
        .header("Notion-Version", NOTION_VERSION)
        .json(&body)
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("Notion {method} {kind} → {}", res.status().as_u16()));
    }
    res.json::<Value>().await.map_err(|e| e.to_string())
}

async fn upsert(http: &reqwest::Client, token: &str, db: &str, key_prop: &str, key: i64, props: Map<String, Value>, create_only: bool) -> Result<(), String> {
    let found = call(http, token, reqwest::Method::POST, &format!("/databases/{db}/query"), json!({
        "filter": { "property": key_prop, "number": { "equals": key } }, "page_size": 1,
    }))
    .await?;
    if let Some(page) = found.get("results").and_then(|r| r.get(0)).and_then(|p| p.get("id")).and_then(Value::as_str) {
        if !create_only {
            call(http, token, reqwest::Method::PATCH, &format!("/pages/{page}"), json!({ "properties": props })).await?;
        }
        return Ok(());
    }
    call(http, token, reqwest::Method::POST, "/pages", json!({ "parent": { "database_id": db }, "properties": props })).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_like_ts() {
        assert_eq!(mask_name(Some("김민수")), "김*수");
        assert_eq!(mask_name(Some("이준")), "이*");
        assert_eq!(mask_name(Some(" John ")), "J**n");
        assert_eq!(mask_name(Some("")), "(이름 없음)");
        assert_eq!(mask_name(Some("😀a😀")), "😀*😀");
    }

    #[test]
    fn inquiry_summary_and_date() {
        let i = InquiryRecord {
            id: 7,
            receiver_member_id: 3,
            sender_name: "홍길동".into(),
            sender_email: "a@b.c".into(),
            shoot_type: Some("SNAP".into()),
            shoot_date: Some("2026-12-31".into()),
            budget: None,
            message: "  안녕\n\n  하세요  ".into(),
            created_at: chrono::NaiveDate::from_ymd_opt(2026, 12, 11).unwrap().and_hms_opt(23, 0, 0).unwrap(),
        };
        let p = inquiry_properties(&i, false);
        assert_eq!(p["제목"]["title"][0]["text"]["content"], "홍*동 · 스냅");
        assert_eq!(p["요약"]["rich_text"][0]["text"]["content"], "안녕 하세요");
        assert_eq!(p["희망 날짜"]["date"]["start"], "2026-12-31");
        assert_eq!(p["예산"]["rich_text"], json!([]));
        assert!(p.get("연락처").is_none());
    }
}
