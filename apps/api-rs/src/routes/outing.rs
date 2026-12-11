//! SNAPDAY 공휴일·월간 출사 투표(R7e) — TS outing/outing.controller.ts(HolidayController·OutingPollController) 1:1
//! (서비스는 holiday.service.ts·outing-poll.service.ts). 조회는 공개(투표 상세는 로그인 시 내 응답), 응답은 로그인 회원,
//! 공휴일 가져오기·등록·삭제와 투표 운영(만들기·고치기·날짜·마감·확정·리마인드·삭제)은 관리자. 응답은 래퍼 없는 JSON.
//! 투표 알림(모임이 아직 없어 gathering_id 0 + related_post_id = 투표 id)이 `badge` 신호를 내므로 실시간 다리(INTERNAL_TOKEN)가 있을 때만 붙는다(main.rs).
//! 10분 배치(자동 마감·마감 임박 알림)는 R8까지 TS.

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, Uri};
use axum::response::Response;
use axum::routing::{delete, get, post, put};
use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime};
use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet};

use super::gathering::{PollGathering, create_for_poll, ms, notify_post_safe};
use super::series::strip_tags;
use super::{Path, db, empty, reply, split};
use crate::AppState;
use crate::auth::{self, AuthUser, parse_id};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::escape::escape_html4;
use crate::java;
use crate::js;
use crate::member::{local_naive, now_ms};
use crate::response::json_response;

const DEFAULT_HOLIDAY_URL: &str = "https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo";
/// 투표 알림은 모임이 아직 없으므로 gathering_id 0 + related_post_id = 투표 id (웹 알림함이 type POLL_*로 투표 화면에 연결)
const POLL_GATHERING_ID: i64 = 0;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/outing/holidays", get(holiday_list).post(holiday_add))
        .route("/api/outing/holidays/import", post(holiday_import))
        .route("/api/outing/holidays/{date}", delete(holiday_remove))
        .route("/api/outing/polls", get(poll_list).post(poll_create))
        .route("/api/outing/polls/{id}", get(poll_detail).put(poll_update).delete(poll_remove))
        .route("/api/outing/polls/{id}/options", post(option_add))
        .route("/api/outing/polls/{id}/options/{option_id}", delete(option_remove))
        .route("/api/outing/polls/{id}/votes", put(vote))
        .route("/api/outing/polls/{id}/close", post(close))
        .route("/api/outing/polls/{id}/reopen", post(reopen))
        .route("/api/outing/polls/{id}/confirm", post(confirm))
        .route("/api/outing/polls/{id}/remind", post(remind))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

fn bad(message: &str) -> AppError {
    AppError::status(400, message)
}

fn require_admin(user: &AuthUser) -> AppResult<()> {
    if !user.is_admin() {
        return Err(AppError::status(403, "관리자만 할 수 있습니다."));
    }
    Ok(())
}

/// TS yearParam — `?year` 없으면 올해(UTC), 있으면 `Number(값)`(빈 값은 0, 같은 이름 둘 이상은 배열이라 NaN) → 2000~2100 정수만
fn year_param(uri: &Uri) -> AppResult<i32> {
    let vals: Vec<String> = uri
        .query()
        .map(|q| form_urlencoded::parse(q.as_bytes()).filter(|(k, _)| k == "year").map(|(_, v)| escape_html4(&v)).collect())
        .unwrap_or_default();
    let y = match vals.as_slice() {
        [] => f64::from(chrono::Utc::now().year()),
        [one] => js::str_to_number(one),
        _ => f64::NAN,
    };
    if !(y.is_finite() && y.fract() == 0.0) || y < 2000.0 || y > 2100.0 {
        return Err(bad("연도가 올바르지 않습니다."));
    }
    Ok(y as i32)
}

/// TS dateParam — `^\d{4}-\d{2}-\d{2}$`(ASCII), 실제로 있는 날짜만
fn date_param(v: &str) -> AppResult<NaiveDate> {
    let b = v.as_bytes();
    let shape = b.len() == 10 && b[4] == b'-' && b[7] == b'-' && b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit());
    if !shape {
        return Err(bad("날짜는 YYYY-MM-DD 형식이어야 합니다."));
    }
    let (y, m, d) = (v[0..4].parse::<i32>().unwrap_or(0), v[5..7].parse::<u32>().unwrap_or(0), v[8..10].parse::<u32>().unwrap_or(0));
    NaiveDate::from_ymd_opt(y, m, d).ok_or_else(|| bad("없는 날짜입니다."))
}

/// TS는 날짜를 Prisma로 PG에 글자("0000-01-01")로 넘겨 0년이면 PG가 거부(500). sqlx는 기원전 1년으로 넣어 버리므로 여기서 막는다
fn pg_date(d: NaiveDate) -> AppResult<NaiveDate> {
    if d.year() == 0 {
        return Err(AppError::internal("date/time field value out of range: 0000년"));
    }
    Ok(d)
}

fn date_str(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

/// TS strip — 태그를 지우고 JS trim, 비면 null
fn strip(s: Option<&str>) -> Option<String> {
    s.map(strip_tags).filter(|s| !s.is_empty())
}

/// getUTCDay 6 → SAT, 0 → SUN
fn day_kind_of(d: NaiveDate) -> &'static str {
    match d.weekday() {
        chrono::Weekday::Sat => "SAT",
        chrono::Weekday::Sun => "SUN",
        _ => "WEEKDAY",
    }
}

fn last_day(year: i32, month: u32) -> u32 {
    let next = if month == 12 { NaiveDate::from_ymd_opt(year + 1, 1, 1) } else { NaiveDate::from_ymd_opt(year, month + 1, 1) };
    next.and_then(|n| n.pred_opt()).map_or(28, |d| d.day())
}

/// 가드(401) → ParseIntPipe(400) — 관리자 검사·본문 변환은 그 뒤 각 처리기에서
async fn parts(st: &AppState, raw_id: &str, req: Request, with_body: bool) -> AppResult<(i64, Json, AuthUser)> {
    let p = split(req, with_body).await?;
    let user = auth::require(st, &p.headers).await?;
    let id = parse_id(raw_id)?;
    Ok((id, p.body, user))
}

// ---------- 공휴일 (TS HolidayService) ----------

#[derive(sqlx::FromRow)]
struct HolidayRow {
    holiday_date: NaiveDate,
    name: String,
    substitute: Option<bool>,
    source: String,
}

fn holiday_body(h: &HolidayRow) -> Value {
    json!({ "date": date_str(h.holiday_date), "name": h.name, "substitute": h.substitute == Some(true), "source": h.source })
}

async fn holiday_list(State(st): State<AppState>, uri: Uri) -> Response {
    reply(
        async {
            let year = year_param(&uri)?;
            let (from, to) = (NaiveDate::from_ymd_opt(year, 1, 1).unwrap(), NaiveDate::from_ymd_opt(year, 12, 31).unwrap());
            let rows: Vec<HolidayRow> = sqlx::query_as(
                "SELECT holiday_date, name, substitute, source FROM public_holidays WHERE holiday_date >= $1 AND holiday_date <= $2 ORDER BY holiday_date",
            )
            .bind(from)
            .bind(to)
            .fetch_all(db(&st)?)
            .await
            .map_err(sql_err)?;
            Ok(json_response(200, &Value::Array(rows.iter().map(holiday_body).collect())))
        }
        .await,
    )
}

/// JS 참·거짓 (JSON 값)
fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|f| f != 0.0),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// 객체의 키 — JS 속성 읽기처럼 객체가 아니면 없음(undefined)
fn prop<'a>(v: Option<&'a Value>, key: &str) -> Option<&'a Value> {
    v.and_then(|v| v.as_object()).and_then(|o| o.get(key))
}

#[derive(Debug, PartialEq)]
struct ParsedHoliday {
    /// None = JS Invalid Date (TS는 저장할 때 Prisma 오류 → 500)
    date: Option<NaiveDate>,
    name: String,
    substitute: bool,
}

/// TS parseHolidayResponse — 공공데이터포털 특일 정보 응답(JSON)을 공휴일 목록으로. items는 빈 글자·객체 하나·배열 셋 다 온다.
/// resultCode가 있고 '00'이 아니면 오류 문구(Err), isHoliday=Y만, 이름에 "대체"가 있으면 대체공휴일
fn parse_holiday_response(json: &Value) -> Result<Vec<ParsedHoliday>, String> {
    let res = prop(Some(json), "response");
    let header = prop(res, "header");
    if let Some(code) = prop(header, "resultCode").filter(|c| !c.is_null())
        && code.as_str() != Some("00")
    {
        let msg = prop(header, "resultMsg").filter(|m| !m.is_null()).map(js::string_of).unwrap_or_default();
        return Err(js::trim(&format!("공휴일 API 오류: {} {msg}", js::string_of(code))).to_string());
    }
    let items = prop(prop(res, "body"), "items");
    if !truthy(items) || items.is_some_and(Value::is_string) {
        return Ok(Vec::new());
    }
    let item = prop(items, "item");
    let raw: Vec<&Value> = match item {
        Some(Value::Array(a)) => a.iter().collect(),
        Some(v) if truthy(Some(v)) => vec![v],
        _ => Vec::new(),
    };
    let mut out = Vec::new();
    for it in raw {
        if prop(Some(it), "isHoliday").and_then(Value::as_str) != Some("Y") {
            continue;
        }
        let locdate = prop(Some(it), "locdate").filter(|v| !v.is_null());
        let date_name = prop(Some(it), "dateName");
        let Some(locdate) = locdate else { continue };
        if !truthy(date_name) {
            continue;
        }
        let d = js::string_of(locdate);
        if d.len() != 8 || !d.bytes().all(|b| b.is_ascii_digit()) {
            continue;
        }
        let name = js::slice_utf16_stored(js::trim(&js::string_of(date_name.unwrap_or(&Value::Null))), 50);
        out.push(ParsedHoliday { substitute: name.contains("대체"), date: iso_date_like_v8(&d), name });
    }
    Ok(out)
}

/// `new Date("YYYY-MM-DDT00:00:00Z")` — V8은 달 1~12·날 1~31이면 받아서 넘치는 날은 다음 달로(2월 30일 → 3월 2일), 그 밖은 Invalid Date
fn iso_date_like_v8(d: &str) -> Option<NaiveDate> {
    let (y, m, day) = (d[0..4].parse::<i32>().ok()?, d[4..6].parse::<u32>().ok()?, d[6..8].parse::<u32>().ok()?);
    if !(1..=12).contains(&m) || !(1..=31).contains(&day) {
        return None;
    }
    NaiveDate::from_ymd_opt(y, m, 1).map(|first| first + Duration::days(i64::from(day) - 1))
}

/// 공휴일 API 한 달 — Node fetch처럼 리디렉트를 따라가고, 응답 읽기까지 10초. 실패 사유(주소·키는 넣지 않는다)
async fn fetch_month(client: &reqwest::Client, url: &str) -> Result<Value, String> {
    let work = async {
        let r = client.get(url).send().await.map_err(|e| e.without_url().to_string())?;
        if !r.status().is_success() {
            return Err(format!("HTTP {}", r.status().as_u16()));
        }
        let bytes = r.bytes().await.map_err(|e| e.without_url().to_string())?;
        // Response.json() — UTF-8로 풀고(깨진 바이트는 U+FFFD) 맨 앞 BOM은 버린다
        let text = String::from_utf8_lossy(&bytes);
        serde_json::from_str::<Value>(text.strip_prefix('\u{FEFF}').unwrap_or(&text)).map_err(|e| e.to_string())
    };
    match tokio::time::timeout(std::time::Duration::from_secs(10), work).await {
        Ok(r) => r,
        Err(_) => Err("The operation was aborted due to timeout".into()),
    }
}

async fn holiday_import(State(st): State<AppState>, uri: Uri, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            require_admin(&user)?;
            let year = year_param(&uri)?;
            let db = db(&st)?;
            let key = std::env::var("HOLIDAY_API_KEY").unwrap_or_default();
            if key.is_empty() {
                return Err(AppError::status(
                    503,
                    "공휴일 API 키(HOLIDAY_API_KEY)가 설정되지 않았습니다. 관리자 화면에서 공휴일을 직접 등록하거나 서버에 키를 설정해 주세요.",
                ));
            }
            let base = std::env::var("HOLIDAY_API_URL").ok().filter(|v| !v.is_empty()).unwrap_or_else(|| DEFAULT_HOLIDAY_URL.to_string());
            // Node fetch처럼 리디렉트는 20번까지 따라간다(st.outbound는 안 따라감)
            let client = reqwest::Client::builder()
                .connect_timeout(std::time::Duration::from_secs(10))
                .redirect(reqwest::redirect::Policy::limited(20))
                .build()
                .map_err(|e| AppError::internal(e.without_url()))?;
            let mut found: Vec<ParsedHoliday> = Vec::new();
            for m in 1..=12 {
                // 공공데이터포털 서비스키는 이미 인코딩된 값으로 발급되는 경우가 많아 그대로 붙인다
                let url = format!("{base}?serviceKey={key}&solYear={year}&solMonth={m:02}&_type=json&numOfRows=50");
                let json = match fetch_month(&client, &url).await {
                    Ok(j) => j,
                    Err(e) => {
                        tracing::warn!("[HOLIDAY] {year}-{m} 가져오기 실패: {e}");
                        return Err(AppError::status(
                            502,
                            format!("공휴일 API 호출에 실패했습니다({year}년 {m}월). 잠시 후 다시 시도하거나 직접 등록해 주세요."),
                        ));
                    }
                };
                found.extend(parse_holiday_response(&json).map_err(|msg| AppError::status(502, msg))?);
            }
            for h in &found {
                let Some(date) = h.date else { return Err(AppError::internal(format!("Invalid Date: {}", h.name))) };
                let date = pg_date(date)?;
                sqlx::query(
                    "INSERT INTO public_holidays (holiday_date, name, substitute, source, created_at) VALUES ($1, $2, $3, 'API', $4) \
                     ON CONFLICT (holiday_date) DO UPDATE SET name = EXCLUDED.name, substitute = EXCLUDED.substitute, source = 'API'",
                )
                .bind(date)
                .bind(&h.name)
                .bind(h.substitute.then_some(true))
                .bind(now_ms())
                .execute(db)
                .await
                .map_err(sql_err)?;
            }
            tracing::info!("[HOLIDAY] {year}년 공휴일 {}건 가져옴", found.len());
            Ok(json_response(201, &json!({ "year": year, "imported": found.len() })))
        }
        .await,
    )
}

async fn holiday_add(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            require_admin(&user)?;
            let b = &p.body;
            let date = java::json_local_date(b.get("date"))?;
            let name = java::json_string(b.get("name"))?.map(|n| strip_tags(&n));
            let Some(date) = date else { return Err(bad("날짜는 필수입니다.")) };
            let Some(name) = name.filter(|n| !n.is_empty()) else { return Err(bad("공휴일 이름은 필수입니다.")) };
            let substitute = java::json_bool(b.get("substitute"))? == Some(true);
            let name = js::slice_utf16_stored(&name, 50);
            let db = db(&st)?;
            let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM public_holidays WHERE holiday_date = $1)")
                .bind(date)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
            if exists {
                return Err(AppError::status(409, "이미 등록된 날짜입니다."));
            }
            let h: HolidayRow = sqlx::query_as(
                "INSERT INTO public_holidays (holiday_date, name, substitute, source, created_at) VALUES ($1, $2, $3, 'MANUAL', $4) \
                 RETURNING holiday_date, name, substitute, source",
            )
            .bind(date)
            .bind(&name)
            .bind(substitute.then_some(true))
            .bind(now_ms())
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            Ok(json_response(201, &holiday_body(&h)))
        }
        .await,
    )
}

async fn holiday_remove(State(st): State<AppState>, Path(raw): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            require_admin(&user)?;
            let date = pg_date(date_param(&raw)?)?;
            let r = sqlx::query("DELETE FROM public_holidays WHERE holiday_date = $1").bind(date).execute(db(&st)?).await.map_err(sql_err)?;
            if r.rows_affected() == 0 {
                return Err(AppError::status(404, "등록된 공휴일이 아닙니다."));
            }
            Ok(empty(204))
        }
        .await,
    )
}

// ---------- 투표 (TS OutingPollService) ----------

#[derive(sqlx::FromRow)]
struct PollRow {
    id: i64,
    poll_year: i32,
    poll_month: i32,
    title: String,
    description: Option<String>,
    region: Option<String>,
    status: String,
    starts_at: NaiveDateTime,
    ends_at: NaiveDateTime,
    min_participants: Option<i32>,
    max_participants: Option<i32>,
    confirmed_option_id: Option<i64>,
    gathering_id: Option<i64>,
    created_by: i64,
    created_at: NaiveDateTime,
}

macro_rules! poll_cols {
    () => {
        "id, poll_year, poll_month, title, description, region, status, starts_at, ends_at, min_participants, max_participants, \
         confirmed_option_id, gathering_id, created_by, created_at"
    };
}

impl PollRow {
    /// Prisma가 돌려주는 JS Date처럼 밀리초까지
    fn ms(mut self) -> Self {
        self.starts_at = ms(self.starts_at);
        self.ends_at = ms(self.ends_at);
        self.created_at = ms(self.created_at);
        self
    }

    /// 투표 중(OPEN이고 기간 안)인지
    fn voting_open(&self, at: NaiveDateTime) -> bool {
        self.status == "OPEN" && self.starts_at <= at && at < self.ends_at
    }

    fn summary(&self) -> Map<String, Value> {
        let mut m = Map::new();
        m.insert("id".into(), json!(self.id));
        m.insert("year".into(), json!(self.poll_year));
        m.insert("month".into(), json!(self.poll_month));
        m.insert("title".into(), json!(self.title));
        m.insert("description".into(), json!(self.description));
        m.insert("region".into(), json!(self.region));
        m.insert("status".into(), json!(self.status));
        m.insert("votingOpen".into(), json!(self.voting_open(now_ms())));
        m.insert("startsAt".into(), json!(local_naive(self.starts_at)));
        m.insert("endsAt".into(), json!(local_naive(self.ends_at)));
        m.insert("minParticipants".into(), json!(self.min_participants));
        m.insert("maxParticipants".into(), json!(self.max_participants));
        m.insert("confirmedOptionId".into(), json!(self.confirmed_option_id));
        m.insert("gatheringId".into(), json!(self.gathering_id));
        m.insert("createdBy".into(), json!(self.created_by));
        m.insert("createdAt".into(), json!(local_naive(self.created_at)));
        m
    }
}

async fn get_poll(db: &sqlx::PgPool, id: i64) -> AppResult<PollRow> {
    let p: Option<PollRow> =
        sqlx::query_as(concat!("SELECT ", poll_cols!(), " FROM outing_polls WHERE id = $1")).bind(id).fetch_optional(db).await.map_err(sql_err)?;
    p.map(PollRow::ms).ok_or_else(|| AppError::status(404, "출사 투표를 찾을 수 없습니다."))
}

async fn poll_list(State(st): State<AppState>, uri: Uri) -> Response {
    reply(
        async {
            let year = year_param(&uri)?;
            let db = db(&st)?;
            let polls: Vec<PollRow> = sqlx::query_as(concat!("SELECT ", poll_cols!(), " FROM outing_polls WHERE poll_year = $1 ORDER BY poll_month"))
                .bind(year)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
            if polls.is_empty() {
                return Ok(json_response(200, &json!([])));
            }
            let polls: Vec<PollRow> = polls.into_iter().map(PollRow::ms).collect();
            let ids: Vec<i64> = polls.iter().map(|p| p.id).collect();
            let voters: HashMap<i64, i64> =
                sqlx::query_as::<_, (i64, i64)>("SELECT poll_id, count(DISTINCT member_id) FROM outing_poll_votes WHERE poll_id = ANY($1) GROUP BY poll_id")
                    .bind(&ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?
                    .into_iter()
                    .collect();
            let options: HashMap<i64, i64> =
                sqlx::query_as::<_, (i64, i64)>("SELECT poll_id, count(*) FROM outing_poll_options WHERE poll_id = ANY($1) GROUP BY poll_id")
                    .bind(&ids)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?
                    .into_iter()
                    .collect();
            // `p.confirmed_option_id ?` — BigInt 0은 거짓
            let confirmed_ids: Vec<i64> = polls.iter().filter_map(|p| p.confirmed_option_id.filter(|o| *o != 0)).collect();
            let confirmed: HashMap<i64, NaiveDate> = sqlx::query_as::<_, (i64, NaiveDate)>("SELECT id, option_date FROM outing_poll_options WHERE id = ANY($1)")
                .bind(&confirmed_ids)
                .fetch_all(db)
                .await
                .map_err(sql_err)?
                .into_iter()
                .collect();
            let out: Vec<Value> = polls
                .iter()
                .map(|p| {
                    let mut m = p.summary();
                    m.insert("voterCount".into(), json!(voters.get(&p.id).copied().unwrap_or(0)));
                    m.insert("optionCount".into(), json!(options.get(&p.id).copied().unwrap_or(0)));
                    let date = p.confirmed_option_id.filter(|o| *o != 0).and_then(|o| confirmed.get(&o)).map(|d| date_str(*d));
                    m.insert("confirmedDate".into(), json!(date));
                    Value::Object(m)
                })
                .collect();
            Ok(json_response(200, &Value::Array(out)))
        }
        .await,
    )
}

/// TS detail — 후보별 가능·불가 수(모두에게 같음), 내 응답, 추천(가능 최다, 최소 인원 이상만)
async fn detail(db: &sqlx::PgPool, id: i64, member_id: Option<i64>) -> AppResult<Value> {
    let p = get_poll(db, id).await?;
    let options: Vec<(i64, NaiveDate, String, Option<String>)> =
        sqlx::query_as("SELECT id, option_date, day_kind, label FROM outing_poll_options WHERE poll_id = $1 ORDER BY option_date")
            .bind(p.id)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
    let counts: HashMap<(i64, String), i64> = sqlx::query_as::<_, (i64, String, i64)>(
        "SELECT option_id, availability, count(*) FROM outing_poll_votes WHERE poll_id = $1 GROUP BY option_id, availability",
    )
    .bind(p.id)
    .fetch_all(db)
    .await
    .map_err(sql_err)?
    .into_iter()
    .map(|(o, a, n)| ((o, a), n))
    .collect();
    let voters: i64 = sqlx::query_scalar("SELECT count(DISTINCT member_id) FROM outing_poll_votes WHERE poll_id = $1")
        .bind(p.id)
        .fetch_one(db)
        .await
        .map_err(sql_err)?;
    // `memberId ?` — 0은 거짓
    let mine: Vec<(i64, String, NaiveDateTime)> = match member_id.filter(|m| *m != 0) {
        Some(m) => sqlx::query_as("SELECT option_id, availability, updated_at FROM outing_poll_votes WHERE poll_id = $1 AND member_id = $2")
            .bind(p.id)
            .bind(m)
            .fetch_all(db)
            .await
            .map_err(sql_err)?,
        None => Vec::new(),
    };
    let mine_by: HashMap<i64, &str> = mine.iter().map(|(o, a, _)| (*o, a.as_str())).collect();
    let count = |o: i64, a: &str| counts.get(&(o, a.to_string())).copied().unwrap_or(0);
    let mut opts = Vec::with_capacity(options.len());
    let mut eligible: Vec<(i64, i64)> = Vec::new();
    for (oid, date, kind, label) in &options {
        let available = count(*oid, "AVAILABLE");
        if available > 0 && p.min_participants.is_none_or(|min| available >= i64::from(min)) {
            eligible.push((*oid, available));
        }
        opts.push(json!({
            "id": oid, "date": date_str(*date), "dayKind": kind, "label": label,
            "available": available, "unavailable": count(*oid, "UNAVAILABLE"), "mine": mine_by.get(oid),
        }));
    }
    let top = eligible.iter().map(|(_, n)| *n).max().unwrap_or(0);
    let recommended: Vec<i64> = if top > 0 { eligible.iter().filter(|(_, n)| *n == top).map(|(o, _)| *o).collect() } else { Vec::new() };
    let last_at = mine.iter().map(|(_, _, at)| ms(*at)).max();
    let mut m = p.summary();
    m.insert("voterCount".into(), json!(voters));
    m.insert("options".into(), Value::Array(opts));
    m.insert("recommended".into(), json!(recommended));
    m.insert("myRespondedAt".into(), json!(last_at.map(local_naive)));
    Ok(Value::Object(m))
}

async fn poll_detail(State(st): State<AppState>, Path(raw_id): Path<String>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::resolve(&st, &headers).await;
            let id = parse_id(&raw_id)?;
            Ok(json_response(200, &detail(db(&st)?, id, user.map(|u| u.id)).await?))
        }
        .await,
    )
}

/// TS checkCounts — 1 이상, 최소 ≤ 최대
fn check_counts(min: Option<f64>, max: Option<f64>) -> AppResult<()> {
    let int = |n: f64| n.is_finite() && n.fract() == 0.0;
    if let Some(m) = min
        && (!int(m) || m < 1.0)
    {
        return Err(bad("최소 인원은 1명 이상이어야 합니다."));
    }
    if let Some(m) = max
        && (!int(m) || m < 1.0)
    {
        return Err(bad("최대 인원은 1명 이상이어야 합니다."));
    }
    if let (Some(a), Some(b)) = (min, max)
        && a > b
    {
        return Err(bad("최소 인원이 최대 인원보다 클 수 없습니다."));
    }
    Ok(())
}

/// 대상자 = 최근 6개월 모임 참여자 ∪ 다른 투표 응답자 (처음 나온 순서, TS처럼 정렬 없이).
/// `exclude_poll`이 없으면 모든 투표 응답자 — 이번 달 모집 소식(GatheringReminderService.audience)
pub(super) async fn audience(db: &sqlx::PgPool, exclude_poll: Option<i64>) -> AppResult<Vec<i64>> {
    let since = now_ms() - Duration::milliseconds(183 * 86_400_000);
    let recent: Vec<i64> =
        sqlx::query_scalar("SELECT id FROM gatherings WHERE start_date_time >= $1").bind(since).fetch_all(db).await.map_err(sql_err)?;
    let parts: Vec<i64> = if recent.is_empty() {
        Vec::new()
    } else {
        sqlx::query_scalar("SELECT member_id FROM gathering_participants WHERE gathering_id = ANY($1) AND status = 'PARTICIPATING'")
            .bind(&recent)
            .fetch_all(db)
            .await
            .map_err(sql_err)?
    };
    let voters: Vec<i64> = match exclude_poll {
        Some(poll) => sqlx::query_scalar("SELECT member_id FROM outing_poll_votes WHERE poll_id <> $1").bind(poll).fetch_all(db).await,
        None => sqlx::query_scalar("SELECT member_id FROM outing_poll_votes").fetch_all(db).await,
    }
    .map_err(sql_err)?;
    let mut seen = HashSet::new();
    Ok(parts.into_iter().chain(voters).filter(|m| seen.insert(*m)).collect())
}

async fn non_responders(db: &sqlx::PgPool, poll_id: i64) -> AppResult<Vec<i64>> {
    let responded: HashSet<i64> = sqlx::query_scalar::<_, i64>("SELECT member_id FROM outing_poll_votes WHERE poll_id = $1")
        .bind(poll_id)
        .fetch_all(db)
        .await
        .map_err(sql_err)?
        .into_iter()
        .collect();
    Ok(audience(db, Some(poll_id)).await?.into_iter().filter(|m| !responded.contains(m)).collect())
}

async fn poll_create(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            require_admin(&user)?;
            let b = &p.body;
            let year = java::json_int(b.get("year"))?;
            let month = java::json_int(b.get("month"))?;
            let (Some(year), Some(month)) = (year, month) else { return Err(bad("연도와 월은 필수입니다.")) };
            let title = java::json_string(b.get("title"))?;
            let description = java::json_string(b.get("description"))?;
            let region = java::json_string(b.get("region"))?;
            let starts_at = java::json_local_date_time(b.get("startsAt"))?;
            let ends_at = java::json_local_date_time(b.get("endsAt"))?;
            let min = java::json_int(b.get("minParticipants"))?;
            let max = java::json_int(b.get("maxParticipants"))?;
            if !(year.fract() == 0.0) || !(2024.0..=2100.0).contains(&year) {
                return Err(bad("연도가 올바르지 않습니다."));
            }
            if !(month.fract() == 0.0) || !(1.0..=12.0).contains(&month) {
                return Err(bad("월은 1~12 사이여야 합니다."));
            }
            let (year, month) = (year as i32, month as u32);
            let db = db(&st)?;
            let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM outing_polls WHERE poll_year = $1 AND poll_month = $2)")
                .bind(year)
                .bind(month as i32)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
            if exists {
                return Err(AppError::status(409, format!("{year}년 {month}월 출사 투표가 이미 있습니다.")));
            }
            check_counts(min, max)?;
            let at = now_ms();
            let first_of_month = NaiveDate::from_ymd_opt(year, month, 1).unwrap().and_hms_opt(0, 0, 0).unwrap();
            let starts_at = starts_at.unwrap_or(at);
            let ends_at = ends_at.unwrap_or(if first_of_month > at { first_of_month } else { at + Duration::milliseconds(7 * 86_400_000) });
            if !(starts_at < ends_at) {
                return Err(bad("투표 시작 시각은 마감 시각보다 이전이어야 합니다."));
            }
            let title = strip(title.as_deref()).map(|t| js::slice_utf16_stored(&t, 100)).unwrap_or_else(|| format!("{year}년 {month}월 출사"));
            let poll_id: i64 = sqlx::query_scalar(
                "INSERT INTO outing_polls (poll_year, poll_month, title, description, region, status, starts_at, ends_at, min_participants, \
                 max_participants, created_by, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, 'OPEN', $6, $7, $8, $9, $10, $11, $11) RETURNING id",
            )
            .bind(year)
            .bind(month as i32)
            .bind(&title)
            .bind(strip(description.as_deref()))
            .bind(strip(region.as_deref()).map(|r| js::slice_utf16_stored(&r, 50)))
            .bind(starts_at)
            .bind(ends_at)
            .bind(min.map(|m| m as i32))
            .bind(max.map(|m| m as i32))
            .bind(user.id)
            .bind(at)
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            // 후보: 그 달의 토·일 + 등록된 공휴일 (이름이 빈 공휴일은 TS처럼 공휴일로 치지 않는다)
            let last = last_day(year, month);
            let from = NaiveDate::from_ymd_opt(year, month, 1).unwrap();
            let to = NaiveDate::from_ymd_opt(year, month, last).unwrap();
            let holidays: HashMap<NaiveDate, String> =
                sqlx::query_as::<_, (NaiveDate, String)>("SELECT holiday_date, name FROM public_holidays WHERE holiday_date >= $1 AND holiday_date <= $2")
                    .bind(from)
                    .bind(to)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?
                    .into_iter()
                    .collect();
            let (mut dates, mut kinds, mut labels) = (Vec::new(), Vec::new(), Vec::<Option<String>>::new());
            for d in 1..=last {
                let date = NaiveDate::from_ymd_opt(year, month, d).unwrap();
                let holiday = holidays.get(&date);
                let is_holiday = holiday.is_some_and(|h| !h.is_empty());
                let kind = day_kind_of(date);
                if is_holiday || kind != "WEEKDAY" {
                    dates.push(date);
                    kinds.push(if is_holiday { "HOLIDAY" } else { kind });
                    labels.push(holiday.cloned());
                }
            }
            if !dates.is_empty() {
                sqlx::query(
                    "INSERT INTO outing_poll_options (poll_id, option_date, day_kind, label, created_at) \
                     SELECT $1, d, k, l, $5 FROM UNNEST($2::date[], $3::text[], $4::text[]) WITH ORDINALITY AS t(d, k, l, n) ORDER BY n",
                )
                .bind(poll_id)
                .bind(&dates)
                .bind(&kinds)
                .bind(&labels)
                .bind(at)
                .execute(db)
                .await
                .map_err(sql_err)?;
            }
            tracing::info!("[OUTING_POLL] 생성: id={poll_id} {year}-{month}, 후보 {}개, by={}", dates.len(), user.id);
            let msg = format!("{title} 투표가 시작됐어요. 가능한 날짜를 알려 주세요.");
            for m in audience(db, Some(poll_id)).await? {
                notify_post_safe(&st, db, m, POLL_GATHERING_ID, "POLL_OPENED", &msg, Some(poll_id)).await;
            }
            Ok(json_response(201, &detail(db, poll_id, Some(user.id)).await?))
        }
        .await,
    )
}

async fn poll_update(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let (id, b, user) = parts(&st, &raw_id, req, true).await?;
            require_admin(&user)?;
            let has = |k: &str| b.contains_key(k);
            let title = java::json_string(b.get("title"))?;
            let description = if has("description") { Some(java::json_string(b.get("description"))?) } else { None };
            let region = if has("region") { Some(java::json_string(b.get("region"))?) } else { None };
            let ends_at = java::json_local_date_time(b.get("endsAt"))?;
            let min_in = if has("minParticipants") { Some(java::json_int(b.get("minParticipants"))?) } else { None };
            let max_in = if has("maxParticipants") { Some(java::json_int(b.get("maxParticipants"))?) } else { None };
            let db = db(&st)?;
            let p = get_poll(db, id).await?;
            if p.status == "CONFIRMED" {
                return Err(bad("확정된 투표는 수정할 수 없습니다."));
            }
            let min = min_in.unwrap_or(p.min_participants.map(f64::from));
            let max = max_in.unwrap_or(p.max_participants.map(f64::from));
            check_counts(min, max)?;
            if let Some(e) = ends_at
                && !(p.starts_at < e)
            {
                return Err(bad("마감 시각은 투표 시작 시각 이후여야 합니다."));
            }
            let title = match &title {
                Some(t) => strip(Some(t)).map(|t| js::slice_utf16_stored(&t, 100)).unwrap_or_else(|| p.title.clone()),
                None => p.title.clone(),
            };
            let description = match description {
                Some(d) => strip(d.as_deref()),
                None => p.description.clone(),
            };
            let region = match region {
                Some(r) => strip(r.as_deref()).map(|r| js::slice_utf16_stored(&r, 50)),
                None => p.region.clone(),
            };
            sqlx::query(
                "UPDATE outing_polls SET title = $2, description = $3, region = $4, ends_at = COALESCE($5, ends_at), \
                 closing_notified = CASE WHEN $5::timestamp IS NULL THEN closing_notified ELSE NULL END, \
                 min_participants = $6, max_participants = $7, updated_at = $8 WHERE id = $1",
            )
            .bind(p.id)
            .bind(&title)
            .bind(&description)
            .bind(&region)
            .bind(ends_at)
            .bind(min.map(|m| m as i32))
            .bind(max.map(|m| m as i32))
            .bind(now_ms())
            .execute(db)
            .await
            .map_err(sql_err)?;
            Ok(json_response(200, &detail(db, id, None).await?))
        }
        .await,
    )
}

async fn option_add(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let (id, b, user) = parts(&st, &raw_id, req, true).await?;
            require_admin(&user)?;
            let Some(date) = java::json_local_date(b.get("date"))? else { return Err(bad("날짜는 필수입니다.")) };
            let db = db(&st)?;
            let p = get_poll(db, id).await?;
            if p.status == "CONFIRMED" {
                return Err(bad("확정된 투표에는 날짜를 추가할 수 없습니다."));
            }
            if date.year() != p.poll_year || date.month() as i32 != p.poll_month {
                return Err(bad(&format!("{}년 {}월 날짜만 추가할 수 있습니다.", p.poll_year, p.poll_month)));
            }
            let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM outing_poll_options WHERE poll_id = $1 AND option_date = $2)")
                .bind(p.id)
                .bind(date)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
            if exists {
                return Err(AppError::status(409, "이미 후보에 있는 날짜입니다."));
            }
            let holiday: Option<String> =
                sqlx::query_scalar("SELECT name FROM public_holidays WHERE holiday_date = $1").bind(date).fetch_optional(db).await.map_err(sql_err)?;
            sqlx::query("INSERT INTO outing_poll_options (poll_id, option_date, day_kind, label, created_at) VALUES ($1, $2, $3, $4, $5)")
                .bind(p.id)
                .bind(date)
                .bind(if holiday.is_some() { "HOLIDAY" } else { day_kind_of(date) })
                .bind(&holiday)
                .bind(now_ms())
                .execute(db)
                .await
                .map_err(sql_err)?;
            Ok(json_response(201, &detail(db, id, None).await?))
        }
        .await,
    )
}

async fn option_remove(State(st): State<AppState>, Path((raw_id, raw_option)): Path<(String, String)>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let id = parse_id(&raw_id)?;
            let option_id = parse_id(&raw_option)?;
            require_admin(&user)?;
            let db = db(&st)?;
            let p = get_poll(db, id).await?;
            if p.status == "CONFIRMED" {
                return Err(bad("확정된 투표의 날짜는 지울 수 없습니다."));
            }
            let found: Option<i64> = sqlx::query_scalar("SELECT id FROM outing_poll_options WHERE id = $1 AND poll_id = $2")
                .bind(option_id)
                .bind(p.id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
            let Some(oid) = found else { return Err(AppError::status(404, "후보 날짜를 찾을 수 없습니다.")) };
            let mut tx = db.begin().await.map_err(sql_err)?;
            sqlx::query("DELETE FROM outing_poll_votes WHERE option_id = $1").bind(oid).execute(&mut *tx).await.map_err(sql_err)?;
            sqlx::query("DELETE FROM outing_poll_options WHERE id = $1").bind(oid).execute(&mut *tx).await.map_err(sql_err)?;
            tx.commit().await.map_err(sql_err)?;
            Ok(json_response(200, &detail(db, id, None).await?))
        }
        .await,
    )
}

/// 보낸 날짜만 갱신 — availability null이면 그 날짜 응답 삭제(미응답으로)
async fn vote(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let (id, b, user) = parts(&st, &raw_id, req, true).await?;
            let Some(Value::Array(raw)) = b.get("votes") else { return Err(bad("votes 목록이 필요합니다.")) };
            let mut votes: Vec<(f64, Option<String>)> = Vec::with_capacity(raw.len());
            for v in raw {
                // `(v ?? {}).optionId` — 객체가 아니면 키가 없는 것과 같다
                let o = v.as_object();
                let Some(option_id) = java::json_long(o.and_then(|o| o.get("optionId")))? else { return Err(bad("optionId가 필요합니다.")) };
                votes.push((option_id, java::json_string(o.and_then(|o| o.get("availability")))?));
            }
            let db = db(&st)?;
            let p = get_poll(db, id).await?;
            if !p.voting_open(now_ms()) {
                return Err(bad(if p.status == "CONFIRMED" { "이미 날짜가 확정된 투표입니다." } else { "투표 기간이 아닙니다." }));
            }
            if votes.is_empty() {
                return Err(bad("응답할 날짜를 골라 주세요."));
            }
            if votes.len() > 31 {
                return Err(bad("한 번에 31개 날짜까지 응답할 수 있습니다."));
            }
            let mut ids: Vec<f64> = Vec::new();
            for (o, _) in &votes {
                if !ids.contains(o) {
                    ids.push(*o);
                }
            }
            if ids.len() != votes.len() {
                return Err(bad("같은 날짜가 두 번 들어 있습니다."));
            }
            // BigInt(수) — BIGINT 밖이면 Prisma 검증 오류(500)
            let big = |n: f64| js::int_to_i64(n).ok_or_else(|| AppError::internal("RangeError: BigInt 범위 밖"));
            let big_ids = ids.iter().map(|n| big(*n)).collect::<AppResult<Vec<i64>>>()?;
            let found: i64 = sqlx::query_scalar("SELECT count(*) FROM outing_poll_options WHERE id = ANY($1) AND poll_id = $2")
                .bind(&big_ids)
                .bind(p.id)
                .fetch_one(db)
                .await
                .map_err(sql_err)?;
            if found as usize != ids.len() {
                return Err(bad("이 투표의 날짜가 아닌 항목이 있습니다."));
            }
            if votes.iter().any(|(_, a)| a.as_deref().is_some_and(|a| a != "AVAILABLE" && a != "UNAVAILABLE")) {
                return Err(bad("응답은 AVAILABLE 또는 UNAVAILABLE이어야 합니다."));
            }
            let at = now_ms();
            let mut tx = db.begin().await.map_err(sql_err)?;
            for (o, a) in &votes {
                let oid = big(*o)?;
                match a {
                    None => {
                        sqlx::query("DELETE FROM outing_poll_votes WHERE option_id = $1 AND member_id = $2")
                            .bind(oid)
                            .bind(user.id)
                            .execute(&mut *tx)
                            .await
                            .map_err(sql_err)?;
                    }
                    Some(a) => {
                        sqlx::query(
                            "INSERT INTO outing_poll_votes (poll_id, option_id, member_id, availability, updated_at) VALUES ($1, $2, $3, $4, $5) \
                             ON CONFLICT (option_id, member_id) DO UPDATE SET availability = EXCLUDED.availability, updated_at = EXCLUDED.updated_at",
                        )
                        .bind(p.id)
                        .bind(oid)
                        .bind(user.id)
                        .bind(a)
                        .bind(at)
                        .execute(&mut *tx)
                        .await
                        .map_err(sql_err)?;
                    }
                }
            }
            tx.commit().await.map_err(sql_err)?;
            Ok(json_response(200, &detail(db, id, Some(user.id)).await?))
        }
        .await,
    )
}

async fn close(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let (id, _, user) = parts(&st, &raw_id, req, false).await?;
            require_admin(&user)?;
            let db = db(&st)?;
            let p = get_poll(db, id).await?;
            if p.status != "OPEN" {
                return Err(bad("투표 중인 투표만 마감할 수 있습니다."));
            }
            sqlx::query("UPDATE outing_polls SET status = 'CLOSED', updated_at = $2 WHERE id = $1")
                .bind(p.id)
                .bind(now_ms())
                .execute(db)
                .await
                .map_err(sql_err)?;
            tracing::info!("[OUTING_POLL] 마감: id={}", p.id);
            Ok(json_response(201, &detail(db, id, None).await?))
        }
        .await,
    )
}

async fn reopen(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let (id, _, user) = parts(&st, &raw_id, req, false).await?;
            require_admin(&user)?;
            let db = db(&st)?;
            let p = get_poll(db, id).await?;
            if p.status != "CLOSED" {
                return Err(bad("마감된 투표만 다시 열 수 있습니다."));
            }
            if p.ends_at <= now_ms() {
                return Err(bad("마감 시각이 지났습니다. 마감 시각을 먼저 늦춰 주세요."));
            }
            sqlx::query("UPDATE outing_polls SET status = 'OPEN', updated_at = $2 WHERE id = $1")
                .bind(p.id)
                .bind(now_ms())
                .execute(db)
                .await
                .map_err(sql_err)?;
            Ok(json_response(201, &detail(db, id, None).await?))
        }
        .await,
    )
}

/// TS time — `^([01]\d|2[0-3]):([0-5]\d)$`(ASCII 숫자)
fn hhmm(s: Option<&str>, name: &str) -> AppResult<(u32, u32)> {
    let s = s.unwrap_or("");
    let b = s.as_bytes();
    let ok = b.len() == 5
        && b[2] == b':'
        && b.iter().enumerate().all(|(i, c)| i == 2 || c.is_ascii_digit())
        && (b[0] == b'0' || b[0] == b'1' || (b[0] == b'2' && b[1] <= b'3'))
        && b[3] <= b'5';
    if !ok {
        return Err(bad(&format!("{name}은 HH:MM 형식이어야 합니다.")));
    }
    Ok((s[0..2].parse().unwrap_or(0), s[3..5].parse().unwrap_or(0)))
}

async fn confirm(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let (id, b, user) = parts(&st, &raw_id, req, true).await?;
            require_admin(&user)?;
            let Some(option_id) = java::json_long(b.get("optionId"))? else { return Err(bad("확정할 날짜(optionId)가 필요합니다.")) };
            let title = java::json_string(b.get("title"))?;
            let location = java::json_string(b.get("location"))?;
            let start_time = java::json_string(b.get("startTime"))?;
            let end_time = java::json_string(b.get("endTime"))?;
            let max_in = java::json_int(b.get("maxParticipants"))?;
            let description = java::json_string(b.get("description"))?;
            let db = db(&st)?;
            let p = get_poll(db, id).await?;
            if p.status == "CONFIRMED" {
                return Err(AppError::status(409, "이미 확정된 투표입니다."));
            }
            let oid = js::int_to_i64(option_id).ok_or_else(|| AppError::internal("RangeError: BigInt 범위 밖"))?;
            let option: Option<(i64, NaiveDate)> = sqlx::query_as("SELECT id, option_date FROM outing_poll_options WHERE id = $1 AND poll_id = $2")
                .bind(oid)
                .bind(p.id)
                .fetch_optional(db)
                .await
                .map_err(sql_err)?;
            let Some((oid, d)) = option else { return Err(AppError::status(404, "후보 날짜를 찾을 수 없습니다.")) };
            let (sh, sm) = hhmm(start_time.as_deref(), "집합 시각")?;
            let (eh, em) = hhmm(end_time.as_deref(), "종료 시각")?;
            let start = d.and_hms_opt(sh, sm, 0).unwrap();
            let end = d.and_hms_opt(eh, em, 0).unwrap();
            if start <= now_ms() {
                return Err(bad("이미 지난 날짜·시각으로는 확정할 수 없습니다."));
            }
            // 모집 마감 = 출사 전날 18시(이미 지났으면 출사 시작 시각)
            let day_before = (d - Duration::days(1)).and_hms_opt(18, 0, 0).unwrap();
            let recruitment_end = if day_before > now_ms() { day_before } else { start };
            let available: Vec<i64> = sqlx::query_scalar("SELECT member_id FROM outing_poll_votes WHERE option_id = $1 AND availability = 'AVAILABLE'")
                .bind(oid)
                .fetch_all(db)
                .await
                .map_err(sql_err)?;
            let max = max_in.or(p.max_participants.map(f64::from)).unwrap_or_else(|| (available.len() as f64).max(10.0));
            let min = p.min_participants.map(f64::from).filter(|m| *m <= max);
            let gathering_id = create_for_poll(
                &st,
                db,
                user.id,
                PollGathering {
                    title: Some(strip(title.as_deref()).unwrap_or_else(|| p.title.clone())),
                    description: strip(description.as_deref()).or_else(|| p.description.clone()),
                    location,
                    start,
                    end,
                    max,
                    min,
                    recruitment_end,
                },
            )
            .await?;
            sqlx::query("UPDATE outing_polls SET status = 'CONFIRMED', confirmed_option_id = $2, gathering_id = $3, updated_at = $4 WHERE id = $1")
                .bind(p.id)
                .bind(oid)
                .bind(gathering_id)
                .bind(now_ms())
                .execute(db)
                .await
                .map_err(sql_err)?;
            let msg = format!("{} 날짜가 {}월 {}일로 확정됐어요. 참가 신청을 해 주세요.", p.title, d.month(), d.day());
            for m in available {
                notify_post_safe(&st, db, m, gathering_id, "POLL_CONFIRMED", &msg, Some(p.id)).await;
            }
            tracing::info!("[OUTING_POLL] 확정: id={} → gathering={gathering_id}, {}, by={}", p.id, date_str(d), user.id);
            Ok(json_response(201, &json!({ "pollId": p.id, "gatheringId": gathering_id })))
        }
        .await,
    )
}

async fn remind(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let (id, _, user) = parts(&st, &raw_id, req, false).await?;
            require_admin(&user)?;
            let db = db(&st)?;
            let p = get_poll(db, id).await?;
            if !p.voting_open(now_ms()) {
                return Err(bad("투표 중일 때만 리마인드를 보낼 수 있습니다."));
            }
            let targets = non_responders(db, p.id).await?;
            let msg = format!("{} 투표에 아직 응답하지 않으셨어요.", p.title);
            for m in &targets {
                notify_post_safe(&st, db, *m, POLL_GATHERING_ID, "POLL_REMIND", &msg, Some(p.id)).await;
            }
            Ok(json_response(201, &json!({ "sent": targets.len() })))
        }
        .await,
    )
}

async fn poll_remove(State(st): State<AppState>, Path(raw_id): Path<String>, req: Request) -> Response {
    reply(
        async {
            let (id, _, user) = parts(&st, &raw_id, req, false).await?;
            require_admin(&user)?;
            let db = db(&st)?;
            let p = get_poll(db, id).await?;
            if p.status == "CONFIRMED" {
                return Err(bad("확정된 투표는 삭제할 수 없습니다."));
            }
            let mut tx = db.begin().await.map_err(sql_err)?;
            sqlx::query("DELETE FROM outing_poll_votes WHERE poll_id = $1").bind(p.id).execute(&mut *tx).await.map_err(sql_err)?;
            sqlx::query("DELETE FROM outing_poll_options WHERE poll_id = $1").bind(p.id).execute(&mut *tx).await.map_err(sql_err)?;
            sqlx::query("DELETE FROM outing_polls WHERE id = $1").bind(p.id).execute(&mut *tx).await.map_err(sql_err)?;
            tx.commit().await.map_err(sql_err)?;
            tracing::info!("[OUTING_POLL] 삭제: id={}", p.id);
            Ok(empty(204))
        }
        .await,
    )
}

/// TS OutingPollService.runBatch(배치 10분, R8d) — 마감 시각 지난 OPEN 마감, 24시간 안 마감이면 미응답 대상자에게 1회 알림
pub(super) async fn run_batch(st: &AppState, db: &sqlx::PgPool) -> AppResult<()> {
    let at = now_ms();
    let closed = sqlx::query("UPDATE outing_polls SET status = 'CLOSED', updated_at = $1 WHERE status = 'OPEN' AND ends_at <= $1")
        .bind(at)
        .execute(db)
        .await
        .map_err(sql_err)?
        .rows_affected();
    let soon: Vec<(i64, String)> = sqlx::query_as(
        "SELECT id, title FROM outing_polls WHERE status = 'OPEN' AND ends_at > $1 AND ends_at <= $2 AND closing_notified IS NULL",
    )
    .bind(at)
    .bind(at + Duration::milliseconds(86_400_000))
    .fetch_all(db)
    .await
    .map_err(sql_err)?;
    for (id, title) in &soon {
        let msg = format!("{title} 투표가 24시간 안에 마감돼요.");
        for m in non_responders(db, *id).await? {
            notify_post_safe(st, db, m, POLL_GATHERING_ID, "POLL_CLOSING", &msg, Some(*id)).await;
        }
        let n = sqlx::query("UPDATE outing_polls SET closing_notified = true WHERE id = $1")
            .bind(id)
            .execute(db)
            .await
            .map_err(sql_err)?
            .rows_affected();
        if n == 0 {
            return Err(AppError::internal("Prisma P2025: 수정할 투표가 없습니다"));
        }
    }
    if closed > 0 || !soon.is_empty() {
        tracing::info!(target: "OutingPollService", "[OUTING_POLL] 배치: 자동 마감 {closed}, 마감 임박 알림 {}", soon.len());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn holiday_response_like_ts() {
        let one = json!({ "response": { "header": { "resultCode": "00" }, "body": { "items": { "item": {
            "isHoliday": "Y", "locdate": 20260301, "dateName": " 삼일절 " } } } } });
        assert_eq!(
            parse_holiday_response(&one).unwrap(),
            vec![ParsedHoliday { date: NaiveDate::from_ymd_opt(2026, 3, 1), name: "삼일절".into(), substitute: false }]
        );
        let many = json!({ "response": { "body": { "items": { "item": [
            { "isHoliday": "Y", "locdate": "20260302", "dateName": "대체공휴일" },
            { "isHoliday": "N", "locdate": 20260303, "dateName": "x" },
            { "isHoliday": "Y", "locdate": 2026030, "dateName": "짧음" },
            { "isHoliday": "Y", "locdate": [20260304], "dateName": 5 },
            null, "Y"
        ] } } } });
        let got = parse_holiday_response(&many).unwrap();
        assert_eq!(got.len(), 2);
        assert!(got[0].substitute);
        assert_eq!(got[1].name, "5");
        assert_eq!(parse_holiday_response(&json!({ "response": { "body": { "items": "" } } })).unwrap(), vec![]);
        assert_eq!(iso_date_like_v8("20260230"), NaiveDate::from_ymd_opt(2026, 3, 2));
        assert_eq!(iso_date_like_v8("20260431"), NaiveDate::from_ymd_opt(2026, 5, 1));
        assert_eq!(iso_date_like_v8("20261301"), None);
        assert_eq!(iso_date_like_v8("20260100"), None);
        assert_eq!(iso_date_like_v8("20260132"), None);
        assert_eq!(parse_holiday_response(&json!(null)).unwrap(), vec![]);
        assert_eq!(
            parse_holiday_response(&json!({ "response": { "header": { "resultCode": 30, "resultMsg": null } } })).unwrap_err(),
            "공휴일 API 오류: 30"
        );
        assert_eq!(
            parse_holiday_response(&json!({ "response": { "header": { "resultCode": "22", "resultMsg": "LIMITED" } } })).unwrap_err(),
            "공휴일 API 오류: 22 LIMITED"
        );
    }

    #[test]
    fn params_like_ts() {
        let uri = |q: &str| q.parse::<Uri>().unwrap();
        assert_eq!(year_param(&uri("/x?year=2026")).unwrap(), 2026);
        assert_eq!(year_param(&uri("/x?year=0x7EA")).unwrap(), 2026);
        assert_eq!(year_param(&uri("/x?year=%202030%20")).unwrap(), 2030);
        assert!(year_param(&uri("/x?year=")).is_err());
        assert!(year_param(&uri("/x?year=2026&year=2027")).is_err());
        assert!(year_param(&uri("/x?year=2026.5")).is_err());
        assert!(date_param("2026-02-29").is_err());
        assert!(date_param("2028-02-29").is_ok());
        assert!(date_param("２０２６-01-01").is_err());
        assert_eq!(hhmm(Some("09:05"), "집합 시각").unwrap(), (9, 5));
        assert!(hhmm(Some("24:00"), "x").is_err());
        assert!(hhmm(Some("9:05"), "x").is_err());
        assert!(hhmm(Some("23:60"), "x").is_err());
        assert!(hhmm(None, "x").is_err());
        assert_eq!(last_day(2028, 2), 29);
        assert_eq!(last_day(2026, 12), 31);
    }
}
