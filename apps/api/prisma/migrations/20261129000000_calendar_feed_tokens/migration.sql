-- 캘린더 구독 주소 토큰(회원당 1개, SHA-256 해시만 저장) — PLANNING_schedule-calendar-sync.md
-- 운영 반영 전 사용자 확인 필요. 컷오버 전에는 Spring 엔티티(CalendarFeedToken)로 Hibernate가 만든다.
CREATE TABLE IF NOT EXISTS "calendar_feed_tokens" (
  "id"           BIGSERIAL PRIMARY KEY,
  "member_id"    BIGINT NOT NULL,
  "token_hash"   VARCHAR(64) NOT NULL,
  "created_at"   TIMESTAMP(6) NOT NULL,
  "last_used_at" TIMESTAMP(6),
  CONSTRAINT "uk_calendar_feed_tokens_member" UNIQUE ("member_id"),
  CONSTRAINT "uk_calendar_feed_tokens_hash" UNIQUE ("token_hash")
);
