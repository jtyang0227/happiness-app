//! TS common/app-error.ts + exception.filter.ts — 응답 code까지 정해진 오류. 처리 못 한 오류는 500 C001 + `[ERROR] Unhandled exception` 로그.

use axum::response::{IntoResponse, Response};
use serde_json::Value;

use crate::response::{ErrorCode, fail_body, json_response};

#[derive(Debug)]
pub struct AppError {
    pub status: u16,
    pub code: String,
    pub message: String,
    /// 429 등에서 다시 시도할 수 있을 때까지 남은 초 — 있으면 본문에 retryAfterSeconds로 실린다
    pub retry_after_seconds: Option<i64>,
    /// TS `EmptyResponseError`(Some(None) — 본문 없음)·`RawBodyError`(Some(Some(v)) — 그 JSON 그대로)
    pub raw: Option<Box<Option<Value>>>,
}

pub type AppResult<T> = Result<T, AppError>;

impl AppError {
    pub fn of(e: ErrorCode) -> Self {
        Self { status: e.status, code: e.code.into(), message: e.message.into(), retry_after_seconds: None, raw: None }
    }

    pub fn of_msg(e: ErrorCode, message: impl Into<String>) -> Self {
        Self { status: e.status, code: e.code.into(), message: message.into(), retry_after_seconds: None, raw: None }
    }

    /// Spring IllegalArgumentException → 400 C002 + 사유
    pub fn bad_input(message: impl Into<String>) -> Self {
        Self::of_msg(ErrorCode::INVALID_INPUT, message)
    }

    /// Spring ResponseStatusException(status, reason) → code는 상태 숫자 문자열
    pub fn status(status: u16, reason: impl Into<String>) -> Self {
        Self { status, code: status.to_string(), message: reason.into(), retry_after_seconds: None, raw: None }
    }

    /// 본문 없는 상태 응답 — TS `EmptyResponseError`
    pub fn empty(status: u16) -> Self {
        Self { status, code: String::new(), message: String::new(), retry_after_seconds: None, raw: Some(Box::new(None)) }
    }

    /// 래퍼 없는 JSON 오류 — TS `RawBodyError`
    pub fn raw(status: u16, body: Value) -> Self {
        Self { status, code: String::new(), message: String::new(), retry_after_seconds: None, raw: Some(Box::new(Some(body))) }
    }

    /// 예상하지 못한 오류 — 원인은 로그에만, 응답은 500 C001. `at`은 이 함수를 부른(또는 `?`를 쓴) 코드 줄.
    /// `.map_err(sql_err)`로 온 오류는 그 파일의 `sql_err` 줄이 찍힌다 — 요청 경로(observe.rs)와 함께 보면 함수까지 좁혀진다
    #[track_caller]
    pub fn internal(cause: impl std::fmt::Display) -> Self {
        let at = std::panic::Location::caller();
        tracing::error!(at = %format_args!("{}:{}", at.file(), at.line()), "[ERROR] Unhandled exception {cause}");
        Self::of(ErrorCode::INTERNAL_SERVER_ERROR)
    }
}

impl From<sqlx::Error> for AppError {
    #[track_caller]
    fn from(e: sqlx::Error) -> Self {
        Self::internal(format!("DB: {e}"))
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        match self.raw.map(|b| *b) {
            Some(None) => {
                return axum::http::StatusCode::from_u16(self.status)
                    .unwrap_or(axum::http::StatusCode::INTERNAL_SERVER_ERROR)
                    .into_response();
            }
            Some(Some(v)) => return json_response(self.status, &v),
            None => {}
        }
        let mut body = fail_body(&self.code, &self.message);
        if let (Some(s), Value::Object(m)) = (self.retry_after_seconds, &mut body) {
            m.insert("retryAfterSeconds".into(), Value::from(s));
        }
        json_response(self.status, &body)
    }
}
