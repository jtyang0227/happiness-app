-- 색 사냥(출사 팔레트) — 모임장이 고른 색 3~5개 JSON `[{"hex":"#RRGGBB","name":"..."}]`, null = 없음
-- PLANNING_outing-flow-after-login.md 시안 H. 운영 반영 전 사용자 확인 필요.
ALTER TABLE "gatherings" ADD COLUMN IF NOT EXISTS "color_palette" TEXT;
