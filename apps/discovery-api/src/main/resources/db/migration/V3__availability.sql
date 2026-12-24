-- 3단계: 예약 기능 개선 — 작가 가용 시간·차단 날짜(슬롯 계산), 버퍼
CREATE TABLE photographer_availability (
    photographer_id BIGINT PRIMARY KEY REFERENCES photographers(id) ON DELETE CASCADE,
    weekdays        VARCHAR(20)  NOT NULL DEFAULT '1,2,3,4,5,6',       -- ISO 요일 1=월 … 7=일
    time_slots      VARCHAR(200) NOT NULL DEFAULT '10:00,14:00,17:00', -- 시작 시각(작가 현지 Asia/Seoul)
    slot_minutes    INTEGER      NOT NULL DEFAULT 120 CHECK (slot_minutes BETWEEN 30 AND 600),
    buffer_minutes  INTEGER      NOT NULL DEFAULT 30  CHECK (buffer_minutes BETWEEN 0 AND 240),
    min_lead_hours  INTEGER      NOT NULL DEFAULT 2   CHECK (min_lead_hours BETWEEN 0 AND 720),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE photographer_blocked_dates (
    photographer_id BIGINT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
    blocked_date    DATE   NOT NULL,
    PRIMARY KEY (photographer_id, blocked_date)
);

ALTER TABLE bookings ADD COLUMN cancelled_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN refund_rate INTEGER;  -- 취소 시 적용한 환불 비율(%)
