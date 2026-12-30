-- Staff asked this member for another profile photo (owner, 2026-12-30;
-- src/server/photo-change-request.ts). Null: nothing asked. One nullable
-- column, no rewrite.
ALTER TABLE "app"."app_users" ADD COLUMN IF NOT EXISTS "photo_change_requested_at" TIMESTAMP(3);
