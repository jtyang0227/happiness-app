-- 2단계: 예약 → 결제 → 알림 이벤트 (트랜잭션 아웃박스 + 멱등 소비자)
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE bookings (
    id              BIGSERIAL PRIMARY KEY,
    photographer_id BIGINT      NOT NULL REFERENCES photographers(id),
    member_id       BIGINT      NOT NULL,            -- 예약한 해피니스 회원(JWT sub)
    slot_start      TIMESTAMPTZ NOT NULL,
    slot_end        TIMESTAMPTZ NOT NULL,
    occupied_until  TIMESTAMPTZ NOT NULL,            -- slot_end + 작가 버퍼(다음 예약을 못 받는 끝)
    status          VARCHAR(20) NOT NULL,
    amount          INTEGER     NOT NULL CHECK (amount >= 0),
    client_name     TEXT        NOT NULL,
    client_contact  TEXT        NOT NULL,
    payment_due_at  TIMESTAMPTZ,
    version         BIGINT      NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (slot_end > slot_start AND occupied_until >= slot_end),
    -- 이중 예약은 애플리케이션이 아니라 DB가 막는다: 같은 작가의 활성 예약끼리 시간(버퍼 포함)이 겹치면 거절.
    CONSTRAINT ex_bookings_no_overlap EXCLUDE USING gist (
        photographer_id WITH =, tstzrange(slot_start, occupied_until) WITH &&
    ) WHERE (status IN ('REQUESTED', 'PAYMENT_PENDING', 'CONFIRMED', 'HELD_FOR_REVIEW'))
);
CREATE INDEX idx_bookings_member ON bookings (member_id, created_at DESC);
CREATE INDEX idx_bookings_payment_due ON bookings (payment_due_at) WHERE status = 'PAYMENT_PENDING';

CREATE TABLE payments (
    id                      BIGSERIAL PRIMARY KEY,
    booking_id              BIGINT      NOT NULL UNIQUE REFERENCES bookings(id),
    amount                  INTEGER     NOT NULL,
    status                  VARCHAR(20) NOT NULL,      -- PENDING | COMPLETED | FAILED | CANCELLED | REFUNDED
    confirm_idempotency_key VARCHAR(80) UNIQUE,
    refund_amount           INTEGER     NOT NULL DEFAULT 0,
    receipt                 TEXT,
    receipt_signature       TEXT,
    version                 BIGINT      NOT NULL DEFAULT 0,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
    id                  BIGSERIAL PRIMARY KEY,
    recipient_member_id BIGINT       NOT NULL,
    booking_id          BIGINT       NOT NULL,
    type                VARCHAR(40)  NOT NULL,
    message             VARCHAR(300) NOT NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    read_at             TIMESTAMPTZ
);
CREATE INDEX idx_notifications_recipient ON notifications (recipient_member_id, created_at DESC);

CREATE TABLE outbox_events (
    id           UUID PRIMARY KEY,
    aggregate_id BIGINT      NOT NULL,
    event_type   VARCHAR(50) NOT NULL,
    topic        VARCHAR(80) NOT NULL,
    payload      TEXT        NOT NULL,
    signature    TEXT,
    attempts     INTEGER     NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at      TIMESTAMPTZ
);
CREATE INDEX idx_outbox_unsent ON outbox_events (created_at) WHERE sent_at IS NULL;

CREATE TABLE processed_events (
    event_id     UUID        NOT NULL,
    consumer     VARCHAR(40) NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, consumer)
);
