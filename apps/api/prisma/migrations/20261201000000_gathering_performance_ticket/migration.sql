-- 공연·전시 모임 + 티켓 예매 도우미 — PLANNING_gathering-performance-ticket.md
-- 운영 반영 전 사용자 확인 필요. 컷오버 전에는 Spring 엔티티(Gathering·GatheringTicketPhase·GatheringSeatPlan)로 Hibernate가 만든다.
ALTER TABLE "gatherings" ADD COLUMN IF NOT EXISTS "category" VARCHAR(20);
ALTER TABLE "gatherings" ADD COLUMN IF NOT EXISTS "ticket_vendor" VARCHAR(50);
ALTER TABLE "gatherings" ADD COLUMN IF NOT EXISTS "ticket_url" VARCHAR(500);
CREATE TABLE IF NOT EXISTS "gathering_ticket_phases" (
  "id"           BIGSERIAL PRIMARY KEY,
  "gathering_id" BIGINT NOT NULL,
  "name"         VARCHAR(30) NOT NULL,
  "opens_at"     TIMESTAMP(6) NOT NULL,
  "sort_order"   INTEGER NOT NULL,
  "created_at"   TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_gtp_gathering" ON "gathering_ticket_phases"("gathering_id");
CREATE INDEX IF NOT EXISTS "idx_gtp_opens_at" ON "gathering_ticket_phases"("opens_at");
CREATE TABLE IF NOT EXISTS "gathering_seat_plans" (
  "id"             BIGSERIAL PRIMARY KEY,
  "gathering_id"   BIGINT NOT NULL,
  "member_id"      BIGINT NOT NULL,
  "view_mode"      VARCHAR(10),
  "items_json"     TEXT,
  "together_count" INTEGER,
  "shared"         BOOLEAN,
  "booked"         BOOLEAN,
  "updated_at"     TIMESTAMP(6) NOT NULL,
  CONSTRAINT "uk_gathering_seat_plans" UNIQUE ("gathering_id", "member_id")
);
