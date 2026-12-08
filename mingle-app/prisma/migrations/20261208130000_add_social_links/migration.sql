-- A profile's own SNS handles (TikTok, Instagram, X, Threads), shown as icons.
-- Additive only: one nullable column, no rewrite.
ALTER TABLE "app"."app_users" ADD COLUMN "social_links" JSONB;
