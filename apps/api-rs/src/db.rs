//! PostgreSQL — TS(Prisma)와 같은 DATABASE_URL. 스키마 주인은 계속 Prisma 마이그레이션이고 여기서는 읽고 쓰기만 한다.
//!
//! Prisma 전용 쿼리 파라미터(schema·pgbouncer·connection_limit 등)는 sqlx가 모르므로 바꿔 준다.
//! sslmode=require는 libpq 의미(암호화만, 인증서 검증 안 함) — TS database-url.ts가 맞춘 동작과 같다.

use sqlx::postgres::{PgConnectOptions, PgPool, PgPoolOptions};
use std::str::FromStr;
use std::time::Duration;

pub struct DbUrl {
    pub opts: PgConnectOptions,
    pub max_connections: u32,
}

/// `default_max` — 주소에 `connection_limit`가 없을 때 연결 상한(main.rs: TS 없이 돌면 10 = TS pg.Pool 기본, TS와 함께면 5)
pub fn parse(raw: &str, default_max: u32) -> Result<DbUrl, String> {
    let (base, query) = raw.split_once('?').unwrap_or((raw, ""));
    let mut keep: Vec<(String, String)> = Vec::new();
    let mut schema: Option<String> = None;
    let mut pgbouncer = false;
    let mut max_connections = default_max;
    for (k, v) in form_urlencoded::parse(query.as_bytes()) {
        match k.as_ref() {
            "schema" => schema = Some(v.into_owned()).filter(|s| !s.is_empty()),
            "pgbouncer" => pgbouncer = v == "true",
            "connection_limit" => {
                if let Ok(n) = v.parse::<u32>() {
                    max_connections = n.clamp(1, 50);
                }
            }
            "sslmode" | "sslrootcert" | "application_name" => keep.push((k.into_owned(), v.into_owned())),
            // pool_timeout·connect_timeout·socket_timeout·uselibpqcompat 등 — sqlx에 해당 없음
            _ => {}
        }
    }
    let url = if keep.is_empty() {
        base.to_string()
    } else {
        let q: String = form_urlencoded::Serializer::new(String::new()).extend_pairs(keep.iter()).finish();
        format!("{base}?{q}")
    };
    let mut opts = PgConnectOptions::from_str(&url).map_err(|e| format!("DATABASE_URL 형식 오류: {e}"))?;
    if let Some(s) = schema.filter(|s| s != "public") {
        opts = opts.options([("search_path", s.as_str())]);
    }
    if pgbouncer {
        // 트랜잭션 풀러 — 이름 붙은 prepared statement를 남기지 않는다
        opts = opts.statement_cache_capacity(0);
    }
    // 주소에 sslmode가 없으면 sqlx 기본(prefer) — 로컬 개발 DB는 SSL 없이, 운영(Supabase)은 주소에 require가 있다
    Ok(DbUrl { opts, max_connections })
}

/// 연결은 첫 쿼리 때 맺는다 — DB가 잠깐 안 돼도 서버(앞단·프록시)는 뜬다
pub fn pool(raw: &str, default_max: u32) -> Result<PgPool, String> {
    let u = parse(raw, default_max)?;
    Ok(PgPoolOptions::new()
        .max_connections(u.max_connections)
        .acquire_timeout(Duration::from_secs(10))
        .idle_timeout(Some(Duration::from_secs(300)))
        .connect_lazy_with(u.opts))
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::postgres::PgSslMode;

    #[test]
    fn strips_prisma_params() {
        let u = parse("postgresql://u:p@h:5432/db?schema=admin&pgbouncer=true&connection_limit=3&sslmode=require", 5).unwrap();
        assert_eq!(u.max_connections, 3);
        assert!(matches!(u.opts.get_ssl_mode(), PgSslMode::Require));
        assert_eq!(u.opts.get_database(), Some("db"));
        let plain = parse("postgresql://happy:happy@localhost:5432/happiness", 5).unwrap();
        assert_eq!(plain.max_connections, 5);
        assert_eq!(parse("postgresql://happy:happy@localhost:5432/happiness", 10).unwrap().max_connections, 10);
        assert_eq!(plain.opts.get_host(), "localhost");
    }
}
