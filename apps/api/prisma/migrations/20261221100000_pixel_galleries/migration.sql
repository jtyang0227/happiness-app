-- 픽셀 전시장 (2026-12-21) — 회원당 1행, 꾸민 방(layout_json)·캐릭터(avatar_json)·공개 여부.
-- 운영 반영 전 사용자 확인. 탈퇴가 이 표를 지우므로 운영에는 표 → master → 배포 순서.
CREATE TABLE IF NOT EXISTS "pixel_galleries" (
    "id" BIGSERIAL PRIMARY KEY,
    "member_id" BIGINT NOT NULL,
    "layout_json" TEXT,
    "avatar_json" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(6) NOT NULL,
    "updated_at" TIMESTAMP(6) NOT NULL,
    CONSTRAINT "uk_pixel_galleries_member" UNIQUE ("member_id")
);
