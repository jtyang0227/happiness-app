//! TS audit/audit.service.ts (= Spring AuditLogService) — security_audit_log에 비동기로 남기고, 실패해도 요청은 막지 않는다.

use sqlx::PgPool;

use crate::member::now_ms;

pub fn mask_email(email: &str) -> String {
    let Some((local, rest)) = email.split_once('@') else { return "***".into() };
    // JS split('@')의 두 번째 조각 — '@'가 더 있으면 그 앞까지만
    let domain = rest.split('@').next().unwrap_or("");
    let head = if local.encode_utf16().count() > 2 { format!("{}***", local.chars().take(2).collect::<String>()) } else { "***".into() };
    format!("{head}@{domain}")
}

fn write(db: &PgPool, member_id: Option<i64>, action: &'static str, detail: String, ip: String, success: bool) {
    let db = db.clone();
    tokio::spawn(async move {
        let r = sqlx::query(
            "INSERT INTO security_audit_log (created_at, member_id, action_type, action_detail, ip_address, success) VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(now_ms())
        .bind(member_id)
        .bind(action)
        .bind(detail)
        .bind(ip)
        .bind(success)
        .execute(&db)
        .await;
        if let Err(e) = r {
            tracing::error!("[AUDIT] 감사 로그 저장 실패: {e}");
        }
    });
}

pub fn login_failure(db: &PgPool, email: &str, ip: &str) {
    let masked = mask_email(email);
    tracing::warn!("[SECURITY] 로그인 실패 - email={masked}, ip={ip}");
    write(db, None, "LOGIN_FAILURE", format!("email={masked}"), ip.to_string(), false);
}

pub fn login_success(db: &PgPool, member_id: i64, ip: &str) {
    write(db, Some(member_id), "LOGIN_SUCCESS", format!("ip={ip}"), ip.to_string(), true);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_like_audit_service() {
        assert_eq!(mask_email("user@test.com"), "us***@test.com");
        assert_eq!(mask_email("ab@test.com"), "***@test.com");
        assert_eq!(mask_email("nope"), "***");
    }
}
