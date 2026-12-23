-- 사진 판매 정보 (2026-12-23) — 전시장에서 보여 줄 가격·크기·판매 여부. 적은 사진만 1행, 사진을 지우면 함께 지워진다.
-- 결제는 없다(작가 인스타그램으로 문의). 운영 반영 전 사용자 확인 — 표 → 배포 순서.
CREATE TABLE IF NOT EXISTS "photo_sales" (
    "photo_id" BIGINT PRIMARY KEY,
    "price" INTEGER,
    "sold" BOOLEAN NOT NULL DEFAULT false,
    "size" VARCHAR(30),
    "updated_at" TIMESTAMP(6) NOT NULL,
    CONSTRAINT "fk_photo_sales_photo" FOREIGN KEY ("photo_id") REFERENCES "photos"("id") ON DELETE CASCADE
);
