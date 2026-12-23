-- 출사 뒤 사진·태그 정리(2026-12-21, DESIGN_PROMPT_outing-photo-credits.md). 새 표만 추가 — 기존 표는 바꾸지 않는다.
-- 모임 사진(gathering_photos.id) 한 장에 "나온 사람"을 찍은 사람이 표시하고, 나온 사람이 허락(OK)·거절(NO)한다.
CREATE TABLE IF NOT EXISTS "gathering_photo_people" (
  "id"           BIGSERIAL PRIMARY KEY,
  "gathering_id" BIGINT NOT NULL,
  "photo_id"     BIGINT NOT NULL,
  "member_id"    BIGINT NOT NULL,
  "tagged_by"    BIGINT NOT NULL,
  "consent"      VARCHAR(10) NOT NULL DEFAULT 'PENDING',
  "created_at"   TIMESTAMP(6) NOT NULL,
  "decided_at"   TIMESTAMP(6),
  CONSTRAINT "uk_gathering_photo_people" UNIQUE ("photo_id", "member_id")
);
CREATE INDEX IF NOT EXISTS "idx_gpp_gathering" ON "gathering_photo_people"("gathering_id");
CREATE INDEX IF NOT EXISTS "idx_gpp_member" ON "gathering_photo_people"("member_id");
