//! 포트폴리오 신뢰 신호(R4d) — TS showcase/showcase.controllers.ts + newsletter.controller.ts 1:1.
//! 추천사·언론·수상·촬영 패키지·클라이언트 브랜드·뉴스레터. 공개 GET `/member/{id}`, 나머지는 로그인 회원 기준. 래퍼 없는 JSON.
//! 삭제는 남의 것·없는 것도 조용히 204. 본문 값은 Spring처럼 글자·정수로 바꾼다(java.rs).

use axum::Router;
use axum::extract::{Request, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use chrono::NaiveDateTime;
use serde_json::{Value, json};
use sqlx::postgres::PgRow;
use sqlx::{PgPool, Postgres, QueryBuilder};

use super::{Path, db, decode_component, ip_of, reply, split};
use crate::AppState;
use crate::auth::{self, AuthUser};
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::java;
use crate::member::{local_naive, now_ms};
use crate::proxy;
use crate::response::json_response;
use crate::safe_url;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/testimonials", post(testimonial_create))
        .route("/api/testimonials/member/{member_id}", get(testimonial_list))
        .route("/api/testimonials/{id}", put(testimonial_update).delete(testimonial_remove))
        .route("/api/press", post(press_create))
        .route("/api/press/member/{member_id}", get(press_list))
        .route("/api/press/{id}", delete(press_remove))
        .route("/api/press/achievements", post(achievement_create))
        .route("/api/press/achievements/{id}", delete(achievement_remove))
        .route("/api/pricing", post(pricing_create))
        .route("/api/pricing/member/{member_id}", get(pricing_list))
        .route("/api/pricing/my", get(pricing_mine))
        .route("/api/pricing/{id}", put(pricing_update).delete(pricing_remove))
        .route("/api/brands", post(brand_create))
        .route("/api/brands/member/{member_id}", get(brand_list))
        .route("/api/brands/{id}", put(brand_update).delete(brand_remove))
        .route("/api/newsletter/subscribe/{member_id}", post(subscribe))
        .route("/api/newsletter/unsubscribe/{token}", get(unsubscribe))
        .route("/api/newsletter/subscribers", get(subscribers))
}

// ---------- 공통 ----------

fn empty(status: u16) -> Response {
    StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR).into_response()
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

/// `b[k] == null ? null : javaToString(b[k])`
fn str_of(b: &Json, k: &str) -> Option<String> {
    b.get(k).filter(|v| !v.is_null()).map(java::to_string)
}

/// `b[k] == null ? 0 : javaIntValue(b[k])`
fn num(b: &Json, k: &str) -> AppResult<i32> {
    match b.get(k) {
        None | Some(Value::Null) => Ok(0),
        Some(v) => java::int_value(v),
    }
}

/// `b.price != null ? num(b, 'price') : null`
fn num_or_null(b: &Json, k: &str) -> AppResult<Option<i32>> {
    match b.get(k) {
        None | Some(Value::Null) => Ok(None),
        Some(v) => java::int_value(v).map(Some),
    }
}

fn is_true(b: &Json, k: &str) -> bool {
    matches!(b.get(k), Some(Value::Bool(true)))
}

/// Spring은 NOT NULL 컬럼에 null을 저장하면 처리하지 않은 예외(500)
fn required(v: Option<String>, column: &str) -> AppResult<String> {
    v.ok_or_else(|| AppError::internal(format!("not-null property references a null value: {column}")))
}

/// 고칠 칸 하나 — UPDATE에 넣을 값
enum Set {
    Text(Option<String>),
    Int(Option<i32>),
    Long(Option<i64>),
    Bool(bool),
}

/// `prisma.x.update({ where: { id }, data })` — 보낸 칸만, 고친 행을 돌려준다
async fn update_row<R>(db: &PgPool, table: &str, cols: &str, id: i64, sets: Vec<(&str, Set)>) -> AppResult<R>
where
    R: for<'r> sqlx::FromRow<'r, PgRow> + Send + Unpin,
{
    let mut qb: QueryBuilder<Postgres> = QueryBuilder::new("UPDATE ");
    qb.push(table).push(" SET ");
    for (i, (col, v)) in sets.into_iter().enumerate() {
        if i > 0 {
            qb.push(", ");
        }
        qb.push(col).push(" = ");
        match v {
            Set::Text(x) => qb.push_bind(x),
            Set::Int(x) => qb.push_bind(x),
            Set::Long(x) => qb.push_bind(x),
            Set::Bool(x) => qb.push_bind(x),
        };
    }
    qb.push(" WHERE id = ").push_bind(id).push(format!(" RETURNING {cols}"));
    qb.build_query_as::<R>().fetch_one(db).await.map_err(sql_err)
}

async fn delete_own(st: &AppState, table: &str, raw_id: &str, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(st, &p.headers).await?;
            let id = auth::parse_id(raw_id)?;
            let mut qb: QueryBuilder<Postgres> = QueryBuilder::new("DELETE FROM ");
            qb.push(table).push(" WHERE id = ").push_bind(id).push(" AND member_id = ").push_bind(user.id);
            qb.build()
                .execute(db(st)?)
                .await
                .map_err(sql_err)?;
            Ok(empty(204))
        }
        .await,
    )
}

// ---------- 추천사 ----------

macro_rules! t_cols {
    () => {
        "id, client_name, client_role, content, created_at, display_order, featured, member_id, series_id, shoot_date"
    };
}
const T_COLS: &str = t_cols!();

#[derive(sqlx::FromRow)]
struct Testimonial {
    id: i64,
    client_name: String,
    client_role: Option<String>,
    content: String,
    created_at: NaiveDateTime,
    display_order: i32,
    featured: bool,
    member_id: i64,
    series_id: Option<i64>,
    shoot_date: Option<String>,
}

fn testimonial_json(t: &Testimonial) -> Value {
    json!({
        "id": t.id, "clientName": t.client_name, "clientRole": t.client_role, "content": t.content, "shootDate": t.shoot_date,
        "featured": t.featured, "displayOrder": t.display_order, "seriesId": t.series_id, "createdAt": local_naive(t.created_at),
    })
}

/// 연결할 작업 — 비었으면 null, 숫자가 아니면 400, 본인 작업이 아니면 400 (64비트를 넘는 값은 Prisma 오류 → 500)
async fn resolve_series_id(db: &PgPool, b: &Json, user: &AuthUser) -> AppResult<Option<i64>> {
    let v = match b.get("seriesId") {
        None | Some(Value::Null) => return Ok(None),
        Some(v) => v,
    };
    let text = java::to_string(v);
    if java::is_blank(&text) {
        return Ok(None);
    }
    let x = match v {
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN).trunc(),
        _ => {
            if !java::is_int_text(&text) {
                return Err(AppError::status(400, "잘못된 작업입니다."));
            }
            text.parse::<f64>().map_err(AppError::internal)?
        }
    };
    // BigInt(id)가 int8에 들어가지 않으면 Prisma가 거부한다
    if !(x >= -9_223_372_036_854_775_808.0 && x < 9_223_372_036_854_775_808.0) {
        return Err(AppError::internal(format!("seriesId out of range: {x}")));
    }
    let id = x as i64;
    let owner: Option<i64> = sqlx::query_scalar("SELECT member_id FROM series WHERE id = $1").bind(id).fetch_optional(db).await.map_err(sql_err)?;
    if owner != Some(user.id) {
        return Err(AppError::status(400, "본인 작업만 연결할 수 있습니다."));
    }
    Ok(Some(id))
}

async fn testimonial_list(State(st): State<AppState>, Path(raw): Path<String>) -> Response {
    reply(
        async {
            let member_id = auth::parse_id(&raw)?;
            let rows: Vec<Testimonial> = sqlx::query_as(concat!("SELECT ", t_cols!(), " FROM testimonials WHERE member_id = $1 ORDER BY display_order ASC, created_at DESC, id DESC"))
            .bind(member_id)
            .fetch_all(db(&st)?)
            .await
            .map_err(sql_err)?;
            Ok(json_response(200, &Value::Array(rows.iter().map(testimonial_json).collect())))
        }
        .await,
    )
}

async fn testimonial_create(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let db = db(&st)?;
            let b = &p.body;
            let client_name = str_of(b, "clientName");
            let client_role = str_of(b, "clientRole");
            let content = str_of(b, "content");
            let shoot_date = str_of(b, "shootDate");
            let featured = is_true(b, "featured");
            let display_order = num(b, "displayOrder")?;
            let series_id = resolve_series_id(db, b, &user).await?;
            let client_name = required(client_name, "clientName")?;
            let content = required(content, "content")?;
            let t: Testimonial = sqlx::query_as(concat!("INSERT INTO testimonials (member_id, client_name, client_role, content, shoot_date, featured, display_order, series_id, created_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ", t_cols!()))
            .bind(user.id)
            .bind(client_name)
            .bind(client_role)
            .bind(content)
            .bind(shoot_date)
            .bind(featured)
            .bind(display_order)
            .bind(series_id)
            .bind(now_ms())
            .fetch_one(db)
            .await
            .map_err(sql_err)?;
            Ok(json_response(201, &testimonial_json(&t)))
        }
        .await,
    )
}

async fn testimonial_update(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = auth::parse_id(&raw)?;
            let db = db(&st)?;
            let b = &p.body;
            let t: Option<Testimonial> =
                sqlx::query_as(concat!("SELECT ", t_cols!(), " FROM testimonials WHERE id = $1")).bind(id).fetch_optional(db).await.map_err(sql_err)?;
            let t = match t {
                Some(t) if t.member_id == user.id => t,
                _ => return Err(AppError::status(404, "추천사를 찾을 수 없습니다.")),
            };
            let mut d = Vec::new();
            if b.contains_key("clientName") {
                d.push(("client_name", Set::Text(Some(required(str_of(b, "clientName"), "clientName")?))));
            }
            if b.contains_key("clientRole") {
                d.push(("client_role", Set::Text(str_of(b, "clientRole"))));
            }
            if b.contains_key("content") {
                d.push(("content", Set::Text(Some(required(str_of(b, "content"), "content")?))));
            }
            if b.contains_key("shootDate") {
                d.push(("shoot_date", Set::Text(str_of(b, "shootDate"))));
            }
            if b.contains_key("featured") {
                d.push(("featured", Set::Bool(is_true(b, "featured"))));
            }
            if b.contains_key("displayOrder") {
                d.push(("display_order", Set::Int(Some(num(b, "displayOrder")?))));
            }
            if b.contains_key("seriesId") {
                d.push(("series_id", Set::Long(resolve_series_id(db, b, &user).await?)));
            }
            let t = if d.is_empty() { t } else { update_row::<Testimonial>(db, "testimonials", T_COLS, t.id, d).await? };
            Ok(json_response(200, &testimonial_json(&t)))
        }
        .await,
    )
}

async fn testimonial_remove(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    delete_own(&st, "testimonials", &raw, req).await
}

// ---------- 언론·수상 ----------

macro_rules! p_cols {
    () => {
        "id, publication, title, url, published_date, logo_url, display_order"
    };
}
macro_rules! a_cols {
    () => {
        "id, type, title, organizer, location, year_month, url, display_order"
    };
}

#[derive(sqlx::FromRow)]
struct Press {
    id: i64,
    publication: String,
    title: Option<String>,
    url: Option<String>,
    published_date: Option<String>,
    logo_url: Option<String>,
    display_order: i32,
}

#[derive(sqlx::FromRow)]
struct Achievement {
    id: i64,
    #[sqlx(rename = "type")]
    kind: String,
    title: String,
    organizer: Option<String>,
    location: Option<String>,
    year_month: Option<String>,
    url: Option<String>,
    display_order: i32,
}

fn press_json(p: &Press) -> Value {
    json!({
        "id": p.id, "publication": p.publication, "title": p.title, "url": p.url, "publishedDate": p.published_date,
        "logoUrl": p.logo_url, "displayOrder": p.display_order,
    })
}

fn achievement_json(a: &Achievement) -> Value {
    json!({
        "id": a.id, "type": a.kind, "title": a.title, "organizer": a.organizer, "location": a.location, "yearMonth": a.year_month,
        "url": a.url, "displayOrder": a.display_order,
    })
}

async fn press_list(State(st): State<AppState>, Path(raw): Path<String>) -> Response {
    reply(
        async {
            let member_id = auth::parse_id(&raw)?;
            let db = db(&st)?;
            let press: Vec<Press> =
                sqlx::query_as(concat!("SELECT ", p_cols!(), " FROM press_features WHERE member_id = $1 ORDER BY display_order ASC, created_at DESC, id DESC"))
                    .bind(member_id)
                    .fetch_all(db)
                    .await
                    .map_err(sql_err)?;
            // PostgreSQL ORDER BY … DESC는 NULL이 먼저
            let achievements: Vec<Achievement> = sqlx::query_as(concat!("SELECT ", a_cols!(), " FROM achievements WHERE member_id = $1 ORDER BY year_month DESC NULLS FIRST, display_order ASC, id ASC"))
            .bind(member_id)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
            Ok(json_response(
                200,
                &json!({ "press": press.iter().map(press_json).collect::<Vec<_>>(), "achievements": achievements.iter().map(achievement_json).collect::<Vec<_>>() }),
            ))
        }
        .await,
    )
}

async fn press_create(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let b = &p.body;
            let publication = str_of(b, "publication");
            let title = str_of(b, "title");
            let url = safe_url::normalize_http_url(b.get("url"), "기사 링크", 500)?;
            let published_date = str_of(b, "publishedDate");
            let logo_url = str_of(b, "logoUrl");
            let display_order = num(b, "displayOrder")?;
            let publication = required(publication, "publication")?;
            let row: Press = sqlx::query_as(concat!("INSERT INTO press_features (member_id, publication, title, url, published_date, logo_url, display_order, created_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ", p_cols!()))
            .bind(user.id)
            .bind(publication)
            .bind(title)
            .bind(url)
            .bind(published_date)
            .bind(logo_url)
            .bind(display_order)
            .bind(now_ms())
            .fetch_one(db(&st)?)
            .await
            .map_err(sql_err)?;
            Ok(json_response(201, &press_json(&row)))
        }
        .await,
    )
}

async fn press_remove(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    delete_own(&st, "press_features", &raw, req).await
}

async fn achievement_create(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let b = &p.body;
            let kind = str_of(b, "type");
            let title = str_of(b, "title");
            let organizer = str_of(b, "organizer");
            let location = str_of(b, "location");
            let year_month = str_of(b, "yearMonth");
            let url = safe_url::normalize_http_url(b.get("url"), "수상·전시 링크", 500)?;
            let display_order = num(b, "displayOrder")?;
            let kind = required(kind, "type")?;
            let title = required(title, "title")?;
            let row: Achievement = sqlx::query_as(concat!("INSERT INTO achievements (member_id, type, title, organizer, location, year_month, url, display_order, created_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ", a_cols!()))
            .bind(user.id)
            .bind(kind)
            .bind(title)
            .bind(organizer)
            .bind(location)
            .bind(year_month)
            .bind(url)
            .bind(display_order)
            .bind(now_ms())
            .fetch_one(db(&st)?)
            .await
            .map_err(sql_err)?;
            Ok(json_response(201, &achievement_json(&row)))
        }
        .await,
    )
}

async fn achievement_remove(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    delete_own(&st, "achievements", &raw, req).await
}

// ---------- 촬영 패키지 ----------

macro_rules! pr_cols {
    () => {
        "id, name, price, price_label, description, features, featured, display_order, active, member_id"
    };
}
const PR_COLS: &str = pr_cols!();

#[derive(sqlx::FromRow)]
struct Pricing {
    id: i64,
    name: String,
    price: Option<i32>,
    price_label: Option<String>,
    description: Option<String>,
    features: Option<String>,
    featured: bool,
    display_order: i32,
    active: bool,
    member_id: i64,
}

fn pricing_json(p: &Pricing) -> Value {
    json!({
        "id": p.id, "name": p.name, "price": p.price, "priceLabel": p.price_label, "description": p.description, "features": p.features,
        "featured": p.featured, "displayOrder": p.display_order, "active": p.active,
    })
}

async fn pricing_rows(st: &AppState, member_id: i64, only_active: bool) -> AppResult<Response> {
    let sql = if only_active {
        concat!("SELECT ", pr_cols!(), " FROM pricing_packages WHERE member_id = $1 AND active = true ORDER BY display_order ASC, id ASC")
    } else {
        concat!("SELECT ", pr_cols!(), " FROM pricing_packages WHERE member_id = $1 ORDER BY display_order ASC, id ASC")
    };
    let rows: Vec<Pricing> = sqlx::query_as(sql)
        .bind(member_id)
        .fetch_all(db(st)?)
        .await
        .map_err(sql_err)?;
    Ok(json_response(200, &Value::Array(rows.iter().map(pricing_json).collect())))
}

async fn pricing_list(State(st): State<AppState>, Path(raw): Path<String>) -> Response {
    reply(
        async {
            let member_id = auth::parse_id(&raw)?;
            pricing_rows(&st, member_id, true).await
        }
        .await,
    )
}

async fn pricing_mine(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            pricing_rows(&st, user.id, false).await
        }
        .await,
    )
}

async fn pricing_create(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let b = &p.body;
            let name = str_of(b, "name");
            let price = num_or_null(b, "price")?;
            let price_label = str_of(b, "priceLabel");
            let description = str_of(b, "description");
            let features = str_of(b, "features");
            let featured = is_true(b, "featured");
            let display_order = num(b, "displayOrder")?;
            let active = matches!(b.get("active"), None | Some(Value::Null)) || is_true(b, "active");
            let name = required(name, "name")?;
            let row: Pricing = sqlx::query_as(concat!("INSERT INTO pricing_packages (member_id, name, price, price_label, description, features, featured, display_order, active, created_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING ", pr_cols!()))
            .bind(user.id)
            .bind(name)
            .bind(price)
            .bind(price_label)
            .bind(description)
            .bind(features)
            .bind(featured)
            .bind(display_order)
            .bind(active)
            .bind(now_ms())
            .fetch_one(db(&st)?)
            .await
            .map_err(sql_err)?;
            Ok(json_response(201, &pricing_json(&row)))
        }
        .await,
    )
}

async fn pricing_update(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = auth::parse_id(&raw)?;
            let db = db(&st)?;
            let b = &p.body;
            let row: Option<Pricing> =
                sqlx::query_as(concat!("SELECT ", pr_cols!(), " FROM pricing_packages WHERE id = $1")).bind(id).fetch_optional(db).await.map_err(sql_err)?;
            let row = match row {
                Some(r) if r.member_id == user.id => r,
                _ => return Err(AppError::status(404, "패키지를 찾을 수 없습니다.")),
            };
            let mut d = Vec::new();
            if b.contains_key("name") {
                d.push(("name", Set::Text(Some(required(str_of(b, "name"), "name")?))));
            }
            if b.contains_key("price") {
                d.push(("price", Set::Int(num_or_null(b, "price")?)));
            }
            if b.contains_key("priceLabel") {
                d.push(("price_label", Set::Text(str_of(b, "priceLabel"))));
            }
            if b.contains_key("description") {
                d.push(("description", Set::Text(str_of(b, "description"))));
            }
            if b.contains_key("features") {
                d.push(("features", Set::Text(str_of(b, "features"))));
            }
            if b.contains_key("featured") {
                d.push(("featured", Set::Bool(is_true(b, "featured"))));
            }
            if b.contains_key("displayOrder") {
                d.push(("display_order", Set::Int(Some(num(b, "displayOrder")?))));
            }
            if b.contains_key("active") {
                d.push(("active", Set::Bool(is_true(b, "active"))));
            }
            let row = if d.is_empty() { row } else { update_row::<Pricing>(db, "pricing_packages", PR_COLS, row.id, d).await? };
            Ok(json_response(200, &pricing_json(&row)))
        }
        .await,
    )
}

async fn pricing_remove(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    delete_own(&st, "pricing_packages", &raw, req).await
}

// ---------- 클라이언트 브랜드 ----------

macro_rules! b_cols {
    () => {
        "id, name, logo_url, display_order, member_id"
    };
}
const B_COLS: &str = b_cols!();

#[derive(sqlx::FromRow)]
struct Brand {
    id: i64,
    name: String,
    logo_url: Option<String>,
    display_order: i32,
    member_id: i64,
}

fn brand_json(b: &Brand) -> Value {
    json!({ "id": b.id, "name": b.name, "logoUrl": b.logo_url, "displayOrder": b.display_order })
}

async fn brand_list(State(st): State<AppState>, Path(raw): Path<String>) -> Response {
    reply(
        async {
            let member_id = auth::parse_id(&raw)?;
            let rows: Vec<Brand> =
                sqlx::query_as(concat!("SELECT ", b_cols!(), " FROM client_brands WHERE member_id = $1 ORDER BY display_order ASC, created_at ASC, id ASC"))
                    .bind(member_id)
                    .fetch_all(db(&st)?)
                    .await
                    .map_err(sql_err)?;
            Ok(json_response(200, &Value::Array(rows.iter().map(brand_json).collect())))
        }
        .await,
    )
}

async fn brand_create(State(st): State<AppState>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let b = &p.body;
            let name = required(str_of(b, "name"), "name")?;
            let logo_url = str_of(b, "logoUrl");
            let display_order = num(b, "displayOrder")?;
            let row: Brand = sqlx::query_as(concat!("INSERT INTO client_brands (member_id, name, logo_url, display_order, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING ", b_cols!()))
            .bind(user.id)
            .bind(name)
            .bind(logo_url)
            .bind(display_order)
            .bind(now_ms())
            .fetch_one(db(&st)?)
            .await
            .map_err(sql_err)?;
            Ok(json_response(201, &brand_json(&row)))
        }
        .await,
    )
}

async fn brand_update(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let user = auth::require(&st, &p.headers).await?;
            let id = auth::parse_id(&raw)?;
            let db = db(&st)?;
            let b = &p.body;
            let row: Option<Brand> =
                sqlx::query_as(concat!("SELECT ", b_cols!(), " FROM client_brands WHERE id = $1")).bind(id).fetch_optional(db).await.map_err(sql_err)?;
            let row = match row {
                Some(r) if r.member_id == user.id => r,
                _ => return Err(AppError::status(404, "브랜드를 찾을 수 없습니다.")),
            };
            let mut d = Vec::new();
            if b.contains_key("name") {
                d.push(("name", Set::Text(Some(required(str_of(b, "name"), "name")?))));
            }
            if b.contains_key("logoUrl") {
                d.push(("logo_url", Set::Text(str_of(b, "logoUrl"))));
            }
            if b.contains_key("displayOrder") {
                d.push(("display_order", Set::Int(Some(num(b, "displayOrder")?))));
            }
            let row = if d.is_empty() { row } else { update_row::<Brand>(db, "client_brands", B_COLS, row.id, d).await? };
            Ok(json_response(200, &brand_json(&row)))
        }
        .await,
    )
}

async fn brand_remove(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    delete_own(&st, "client_brands", &raw, req).await
}

// ---------- 뉴스레터 ----------

/// `/^[^@ \t\n\v\f\r]+@[^@ \t\n\v\f\r]+\.[^@ \t\n\v\f\r]+$/`
fn valid_email(s: &str) -> bool {
    let bad = |c: char| matches!(c, '@' | ' ' | '\t' | '\n' | '\u{0B}' | '\u{0C}' | '\r');
    let Some((local, domain)) = s.split_once('@') else { return false };
    if local.is_empty() || local.chars().any(bad) || domain.chars().any(bad) {
        return false;
    }
    // 점 앞뒤로 한 글자 이상
    domain.char_indices().any(|(i, c)| c == '.' && i > 0 && i + 1 < domain.len())
}

async fn subscribe(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    reply(
        async {
            let p = split(req, true).await?;
            let member_id = auth::parse_id(&raw)?;
            let ip = ip_of(&st, &p.headers, p.peer);
            if !st.limits.allow(&format!("newsletter:{ip}"), 5, 60).await {
                return Ok(json_response(429, &json!({ "error": "잠시 후 다시 시도해주세요." })));
            }
            let email = java::trim(&str_of(&p.body, "email").unwrap_or_default()).to_lowercase();
            if !valid_email(&email) {
                return Ok(json_response(400, &json!({ "error": "이메일 형식이 올바르지 않습니다." })));
            }
            let db = db(&st)?;
            let existing: Option<(i64, Option<NaiveDateTime>)> =
                sqlx::query_as("SELECT id, unsubscribed_at FROM newsletter_subscribers WHERE member_id = $1 AND email = $2 ORDER BY id LIMIT 1")
                    .bind(member_id)
                    .bind(&email)
                    .fetch_optional(db)
                    .await
                    .map_err(sql_err)?;
            if let Some((id, unsubscribed_at)) = existing {
                if unsubscribed_at.is_some() {
                    sqlx::query("UPDATE newsletter_subscribers SET unsubscribed_at = NULL WHERE id = $1").bind(id).execute(db).await.map_err(sql_err)?;
                    return Ok(json_response(200, &json!({ "status": "resubscribed" })));
                }
                return Ok(json_response(200, &json!({ "status": "already_subscribed" })));
            }
            sqlx::query("INSERT INTO newsletter_subscribers (member_id, email, token, subscribed_at) VALUES ($1, $2, $3, $4)")
                .bind(member_id)
                .bind(&email)
                .bind(uuid::Uuid::new_v4().simple().to_string())
                .bind(now_ms())
                .execute(db)
                .await
                .map_err(sql_err)?;
            Ok(json_response(201, &json!({ "status": "subscribed" })))
        }
        .await,
    )
}

async fn unsubscribe(State(st): State<AppState>, req: Request) -> Response {
    // `:token`(경로 다섯 번째 조각)을 풀 수 없으면 TS로 넘겨 같은 응답을 받게 한다
    let Some(token) = req.uri().path().split('/').nth(4).and_then(decode_component) else { return proxy::undecodable(State(st), req).await };
    reply(
        async {
            let db = db(&st)?;
            let id: Option<i64> =
                sqlx::query_scalar("SELECT id FROM newsletter_subscribers WHERE token = $1").bind(&token).fetch_optional(db).await.map_err(sql_err)?;
            let Some(id) = id else { return Ok(empty(404)) };
            sqlx::query("UPDATE newsletter_subscribers SET unsubscribed_at = $1 WHERE id = $2").bind(now_ms()).bind(id).execute(db).await.map_err(sql_err)?;
            Ok(json_response(200, &json!({ "status": "unsubscribed" })))
        }
        .await,
    )
}

async fn subscribers(State(st): State<AppState>, headers: HeaderMap) -> Response {
    reply(
        async {
            let user = auth::require(&st, &headers).await?;
            let rows: Vec<(i64, String, NaiveDateTime)> = sqlx::query_as(
                "SELECT id, email, subscribed_at FROM newsletter_subscribers WHERE member_id = $1 AND unsubscribed_at IS NULL ORDER BY subscribed_at DESC, id DESC",
            )
            .bind(user.id)
            .fetch_all(db(&st)?)
            .await
            .map_err(sql_err)?;
            let list: Vec<Value> = rows.iter().map(|(id, email, at)| json!({ "id": id, "email": email, "subscribedAt": local_naive(*at) })).collect();
            Ok(json_response(200, &json!({ "count": list.len(), "subscribers": list })))
        }
        .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn email_like_ts_regex() {
        for ok in ["a@b.c", "a.b@c.d.e", "x@y..z", "한@글.한", "a\u{1}@b.c"] {
            assert!(valid_email(ok), "{ok}");
        }
        for bad in ["", "a@b", "@b.c", "a@.b", "a@b.", "a@@b.c", "a@b@c.d", "a b@c.d", "a@b.c ", "a@b\t.c", "a@b.c\u{0B}"] {
            assert!(!valid_email(bad), "{bad}");
        }
    }
}
