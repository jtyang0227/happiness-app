//! 사진 판매 정보(2026-12-23) — 전시장에서 보여 줄 가격·크기·판매 여부(`photo_sales`, 적은 사진만 1행).
//! 읽기·쓰기는 사진 주인·관리자만. 다른 사람에게는 열어 둔 전시장 응답(`pixel_gallery.rs`)에서만 보인다.
//! 결제는 없다 — 관람객은 작가 인스타그램으로 문의한다.

use std::collections::HashMap;

use axum::Router;
use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::routing::get;
use serde_json::{Value, json};
use sqlx::PgPool;

use super::photo_write::{photo_or_404, self_or_admin};
use super::series::strip_tags;
use super::{Path, db, reply, split};
use crate::AppState;
use crate::auth;
use crate::body::Json;
use crate::error::{AppError, AppResult};
use crate::member::now_ms;
use crate::photo::photo_error;
use crate::response::json_response;

const MAX_PRICE: i64 = 999_999_999;
const MAX_SIZE: usize = 30;

pub fn router() -> Router<AppState> {
    Router::new().route("/api/photos/{id}/sale", get(read).put(write))
}

fn sql_err(e: sqlx::Error) -> AppError {
    AppError::internal(e)
}

#[derive(Debug, Default, PartialEq, sqlx::FromRow)]
struct Sale {
    price: Option<i32>,
    sold: bool,
    size: Option<String>,
}

impl Sale {
    fn json(&self) -> Value {
        json!({ "price": self.price, "sold": self.sold, "size": self.size })
    }
}

fn done(sale: &Sale) -> Response {
    json_response(200, &json!({ "data": sale.json(), "status": "success" }))
}

/// 본문 검사 — 빠졌거나 null인 칸은 비운 것으로 본다(통째로 바꾸는 저장). 가격 0은 안 적은 것
fn parse(b: &Json) -> Result<Sale, &'static str> {
    let price = match b.get("price") {
        None | Some(Value::Null) => None,
        Some(v) => match v.as_i64().filter(|n| (0..=MAX_PRICE).contains(n)) {
            Some(0) => None,
            Some(n) => Some(n as i32),
            None => return Err("가격은 0원부터 999,999,999원까지 숫자로 적어 주세요."),
        },
    };
    let sold = match b.get("sold") {
        None | Some(Value::Null) => false,
        Some(Value::Bool(v)) => *v,
        Some(_) => return Err("판매 여부가 올바르지 않아요."),
    };
    let size = match b.get("size") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => Some(strip_tags(s)).filter(|s| !s.is_empty()),
        Some(_) => return Err("크기는 글자로 적어 주세요."),
    };
    if size.as_ref().is_some_and(|s| s.chars().count() > MAX_SIZE) {
        return Err("크기는 30자까지 적을 수 있어요.");
    }
    Ok(Sale { price, sold, size })
}

async fn read(State(st): State<AppState>, headers: HeaderMap, Path(raw): Path<String>) -> Response {
    reply(async {
        let user = auth::require(&st, &headers).await?;
        let id = auth::parse_id(&raw)?;
        let db = db(&st)?;
        let photo = match photo_or_404(db, id).await? {
            Ok(p) => p,
            Err(resp) => return Ok(resp),
        };
        if !self_or_admin(&user, photo.member_id as f64) {
            return Ok(photo_error(403, "본인 사진의 판매 정보만 볼 수 있습니다."));
        }
        let sale: Option<Sale> = sqlx::query_as("SELECT price, sold, size FROM photo_sales WHERE photo_id = $1")
            .bind(id)
            .fetch_optional(db)
            .await
            .map_err(sql_err)?;
        Ok(done(&sale.unwrap_or_default()))
    }
    .await)
}

async fn write(State(st): State<AppState>, Path(raw): Path<String>, req: Request) -> Response {
    reply(async {
        let p = split(req, true).await?;
        let user = auth::require(&st, &p.headers).await?;
        let id = auth::parse_id(&raw)?;
        let db = db(&st)?;
        let photo = match photo_or_404(db, id).await? {
            Ok(p) => p,
            Err(resp) => return Ok(resp),
        };
        if !self_or_admin(&user, photo.member_id as f64) {
            return Ok(photo_error(403, "본인 사진만 수정할 수 있습니다."));
        }
        let sale = match parse(&p.body) {
            Ok(s) => s,
            Err(msg) => return Ok(photo_error(400, msg)),
        };
        if sale == Sale::default() {
            sqlx::query("DELETE FROM photo_sales WHERE photo_id = $1").bind(id).execute(db).await.map_err(sql_err)?;
        } else {
            sqlx::query(
                "INSERT INTO photo_sales (photo_id, price, sold, size, updated_at) VALUES ($1, $2, $3, $4, $5) \
                 ON CONFLICT (photo_id) DO UPDATE SET price = $2, sold = $3, size = $4, updated_at = $5",
            )
            .bind(id)
            .bind(sale.price)
            .bind(sale.sold)
            .bind(&sale.size)
            .bind(now_ms())
            .execute(db)
            .await
            .map_err(sql_err)?;
        }
        Ok(done(&sale))
    }
    .await)
}

/// 공개 전시장 사진에 `sale`을 붙인다 — 적은 사진에만
pub(crate) async fn attach(db: &PgPool, photos: &mut [Value]) -> AppResult<()> {
    let ids: Vec<i64> = photos.iter().filter_map(|p| p.get("id").and_then(Value::as_i64)).collect();
    if ids.is_empty() {
        return Ok(());
    }
    let rows: Vec<(i64, Option<i32>, bool, Option<String>)> =
        sqlx::query_as("SELECT photo_id, price, sold, size FROM photo_sales WHERE photo_id = ANY($1)")
            .bind(&ids)
            .fetch_all(db)
            .await
            .map_err(sql_err)?;
    let by_id: HashMap<i64, Sale> = rows.into_iter().map(|(id, price, sold, size)| (id, Sale { price, sold, size })).collect();
    for p in photos.iter_mut() {
        if let Some(sale) = p.get("id").and_then(Value::as_i64).and_then(|id| by_id.get(&id)) {
            p["sale"] = sale.json();
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn body(v: Value) -> Json {
        v.as_object().unwrap().clone()
    }

    #[test]
    fn parse_keeps_valid_and_clears_blank() {
        let s = parse(&body(json!({ "price": 250000, "sold": true, "size": " <b>50×70cm</b> " }))).unwrap();
        assert_eq!(s, Sale { price: Some(250_000), sold: true, size: Some("50×70cm".into()) });
        assert_eq!(parse(&body(json!({ "price": 0, "size": "  " }))).unwrap(), Sale::default());
        assert_eq!(parse(&body(json!({}))).unwrap(), Sale::default());
    }

    #[test]
    fn parse_rejects_bad_values() {
        for v in [
            json!({ "price": -1 }),
            json!({ "price": 1_000_000_000 }),
            json!({ "price": 10.5 }),
            json!({ "price": "3만원" }),
            json!({ "sold": "yes" }),
            json!({ "size": 50 }),
            json!({ "size": "가".repeat(31) }),
        ] {
            assert!(parse(&body(v.clone())).is_err(), "{v}");
        }
        assert!(parse(&body(json!({ "size": "가".repeat(30) }))).is_ok());
    }
}
