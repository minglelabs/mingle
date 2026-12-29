-- The photos a redraw replaced in review, so staff can go back to one
-- (owner, 2026-12-29). Additive only.
ALTER TABLE "app"."app_operator_post_reserve" ADD COLUMN IF NOT EXISTS "previous_images" JSONB;
