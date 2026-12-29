-- A member can leave the explore tab without going dormant (owner, 2026-12-29).
-- Additive only: one column with a default (no rewrite on Postgres 11+).
ALTER TABLE "app"."app_users" ADD COLUMN IF NOT EXISTS "explore_hidden" BOOLEAN NOT NULL DEFAULT false;
