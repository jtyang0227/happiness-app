-- 다음 출사 날짜 투표(해피, 2026-12-16 사용자 A안 선택). 새 표 2개만 추가 — 기존 표는 바꾸지 않는다.
-- gathering_id = 끝난(또는 진행 중) 모임, 그 모임 참여자에게 다음 날짜를 묻는다.
-- starts_at·closes_at은 한국 시간 벽시계(모임 시각과 같은 규칙). closes_at은 한 모임의 후보 모두 같은 값.
CREATE TABLE IF NOT EXISTS "gathering_date_options" (
  "id"           BIGSERIAL PRIMARY KEY,
  "gathering_id" BIGINT NOT NULL,
  "starts_at"    TIMESTAMP(6) NOT NULL,
  "closes_at"    TIMESTAMP(6) NOT NULL,
  "created_at"   TIMESTAMP(6) NOT NULL,
  CONSTRAINT "uk_gdo_gathering_start" UNIQUE ("gathering_id", "starts_at")
);
-- availability: AVAILABLE | UNAVAILABLE, 후보마다 한 사람 한 줄
CREATE TABLE IF NOT EXISTS "gathering_date_votes" (
  "id"           BIGSERIAL PRIMARY KEY,
  "gathering_id" BIGINT NOT NULL,
  "option_id"    BIGINT NOT NULL,
  "member_id"    BIGINT NOT NULL,
  "availability" VARCHAR(12) NOT NULL,
  "updated_at"   TIMESTAMP(6) NOT NULL,
  CONSTRAINT "uk_gdv_option_member" UNIQUE ("option_id", "member_id")
);
CREATE INDEX IF NOT EXISTS "idx_gdv_gathering_member" ON "gathering_date_votes"("gathering_id", "member_id");
