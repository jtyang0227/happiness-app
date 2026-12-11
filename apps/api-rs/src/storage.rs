//! TS storage.service.ts — Supabase Storage에 파일 하나를 올리고 공개 주소를 돌려준다(uploadBytes), 사진 변형 지우기(deletePhotoVariants),
//! 우리 버킷 주소인지 보기(isOwnPublicUrl).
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
    /// 우리 버킷 공개 주소의 앞부분 — `{url}/storage/v1/object/public/{bucket}/`
    fn public_prefix(&self) -> String {
        format!("{}/storage/v1/object/public/{}/", self.url, self.bucket)
    }

    /// TS isOwnPublicUrl — 이 서비스가 발급한 공개 주소(우리 버킷)인지. 키가 비거나 `..`이 있거나 255자(UTF-16)를 넘으면 아니다
    pub fn is_own_public_url(&self, url: &str) -> bool {
        let prefix = self.public_prefix();
        let Some(key) = url.strip_prefix(prefix.as_str()) else { return false };
        !crate::js::trim(key).is_empty() && !key.contains("..") && url.encode_utf16().count() <= 255
    }

    /// TS deleteImage — `DELETE {url}/storage/v1/object/{bucket}` 본문 `{prefixes:[key]}`
    async fn delete_image(&self, object_key: &str) -> Result<(), String> {
        let target = format!("{}/storage/v1/object/{}", self.url, self.bucket);
        let parsed = reqwest::Url::parse(&target).map_err(|_| format!("Failed to parse URL from {target}"))?;
        let body = serde_json::json!({ "prefixes": [object_key] }).to_string();
        let r = self
            .http
            .delete(parsed)
            .timeout(std::time::Duration::from_secs(120))
            .header("Authorization", format!("Bearer {}", self.key))
            .header("Content-Type", "application/json")
            .body(body)
            .send()
            .await
            .map_err(|_| "fetch failed".to_string())?;
        if !r.status().is_success() {
            let text = r.text().await.unwrap_or_default();
            return Err(format!("Supabase 삭제 실패: {text}"));
        }
        tracing::info!("Supabase delete success: {object_key}");
        Ok(())
    }

    /// TS deletePhotoVariants — 쉬운 등록(photos/{uuid}.{jpg|png})은 본 이미지 + 썸네일, `_1024.` 주소는 4단계 변형을 지운다.
    /// 다른 주소는 건너뛰고, 하나가 실패해도 나머지를 계속 지운다
    pub async fn delete_photo_variants(&self, image_url: &str) {
        let prefix = self.public_prefix();
        let Some(key1024) = image_url.strip_prefix(prefix.as_str()) else { return };
        if let Some(name) = quick_key(key1024) {
            for key in [key1024.to_string(), format!("photos/thumbs/{name}")] {
                if let Err(e) = self.delete_image(&key).await {
                    tracing::warn!("사진 삭제 실패(무시하고 계속): {key} - {e}");
                }
            }
            return;
        }
        if !key1024.contains("_1024.") {
            return;
        }
        for size in [1024, 512, 256, 128] {
            let key = key1024.replacen("_1024.", &format!("_{size}."), 1);
            if let Err(e) = self.delete_image(&key).await {
                tracing::warn!("사진 변형 삭제 실패(무시하고 계속): {key} - {e}");
            }
        }
    }
}

/// `^photos\/([0-9a-f-]{36}\.(?:jpg|png))$` — 맞으면 괄호 안 이름
fn quick_key(key: &str) -> Option<&str> {
    let name = key.strip_prefix("photos/")?;
    let (stem, ext) = (name.get(..36)?, name.get(36..)?);
    (stem.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b) || b == b'-') && (ext == ".jpg" || ext == ".png")).then_some(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quick_key_like_ts() {
        assert_eq!(quick_key("photos/0b6f5c1e-1111-4222-8333-944455556666.jpg"), Some("0b6f5c1e-1111-4222-8333-944455556666.jpg"));
        assert_eq!(quick_key("photos/0b6f5c1e-1111-4222-8333-944455556666.png"), Some("0b6f5c1e-1111-4222-8333-944455556666.png"));
        assert_eq!(quick_key("photos/0B6F5C1E-1111-4222-8333-944455556666.jpg"), None);
        assert_eq!(quick_key("photos/0b6f5c1e-1111-4222-8333-944455556666.jpeg"), None);
        assert_eq!(quick_key("photos/thumbs/0b6f5c1e-1111-4222-8333-94445555.jpg"), None);
        assert_eq!(quick_key("photos/abc_1024.jpg"), None);
        assert_eq!(quick_key("photos/가"), None);
    }
}
