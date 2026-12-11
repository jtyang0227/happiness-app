//! TS storage.service.ts uploadBytes — Supabase Storage에 파일 하나를 올리고 공개 주소를 돌려준다.
//! 값은 TS와 같은 환경 변수(SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY·SUPABASE_BUCKET, 기본 images).
//! 오류 문구도 TS와 같다(응답에는 "사진 업로드 중 오류: …"로 실릴 수 있다 — 비밀값은 담기지 않는다).

use crate::js::encode_uri_component;

/// 업로드한 파일은 이름이 UUID라 바뀌지 않는다 — 1년 캐시 (TS IMMUTABLE_CACHE_CONTROL)
const IMMUTABLE_CACHE_CONTROL: &str = "public, max-age=31536000, immutable";

pub struct Storage {
    http: reqwest::Client,
    url: String,
    key: String,
    bucket: String,
}

impl Storage {
    pub fn from_env(http: reqwest::Client) -> Self {
        let bucket = std::env::var("SUPABASE_BUCKET").ok().filter(|b| !b.is_empty()).unwrap_or_else(|| "images".into());
        Storage {
            http,
            url: std::env::var("SUPABASE_URL").unwrap_or_default(),
            key: std::env::var("SUPABASE_SERVICE_ROLE_KEY").unwrap_or_default(),
            bucket,
        }
    }

    pub async fn upload_bytes(&self, bytes: Vec<u8>, object_key: &str, content_type: &str) -> Result<String, String> {
        let target = format!(
            "{}/storage/v1/object/{}/{}",
            self.url,
            encode_uri_component(&self.bucket),
            encode_uri_component(object_key)
        );
        // fetch처럼: 주소가 틀리면 "Failed to parse URL from …", 연결 실패는 "fetch failed"
        let parsed = reqwest::Url::parse(&target).map_err(|_| format!("Failed to parse URL from {target}"))?;
        let r = self
            .http
            .post(parsed)
            .timeout(std::time::Duration::from_secs(120))
            .header("Authorization", format!("Bearer {}", self.key))
            .header("Content-Type", content_type)
            .header("x-upsert", "true")
            .header("Cache-Control", IMMUTABLE_CACHE_CONTROL)
            .body(bytes)
            .send()
            .await
            .map_err(|e| {
                tracing::warn!("Supabase 연결 실패: {e}");
                "fetch failed".to_string()
            })?;
        if !r.status().is_success() {
            let text = r.text().await.unwrap_or_default();
            return Err(format!("Supabase 업로드 실패: {text}"));
        }
        let public = format!("{}/storage/v1/object/public/{}/{}", self.url, self.bucket, object_key);
        tracing::info!("Supabase upload success: {public}");
        Ok(public)
    }
}
