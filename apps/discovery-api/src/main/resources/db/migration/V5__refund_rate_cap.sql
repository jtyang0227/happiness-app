-- 확정 뒤 일정을 바꿔도 환불률이 올라가지 않게 변경 시점의 환불률을 상한으로 남긴다.
ALTER TABLE bookings ADD COLUMN refund_rate_cap INTEGER CHECK (refund_rate_cap BETWEEN 0 AND 100);
