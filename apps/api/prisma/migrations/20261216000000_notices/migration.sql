-- 공지·배너·팝업(앱 /admin에서 관리, 2026-12-16 사용자 승인). 새 표만 추가 — 기존 표는 바꾸지 않는다.
-- starts_at·ends_at은 한국 시간 벽시계(모임 시각과 같은 규칙), null = 제한 없음.
CREATE TABLE IF NOT EXISTS "notices" (
  "id"         BIGSERIAL PRIMARY KEY,
  "kind"       VARCHAR(10) NOT NULL,
  "title"      VARCHAR(100) NOT NULL,
  "body"       TEXT,
  "link_url"   VARCHAR(500),
  "active"     BOOLEAN NOT NULL DEFAULT TRUE,
  "starts_at"  TIMESTAMP(6),
  "ends_at"    TIMESTAMP(6),
  "created_by" BIGINT NOT NULL,
  "created_at" TIMESTAMP(6) NOT NULL,
  "updated_at" TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_notices_active" ON "notices"("active", "kind");
