-- "Member #N" is stored on the account (owner, 2026-12-08). Counting at read
-- time moved later members' numbers down whenever an account row was deleted.
-- Existing accounts take the number they have today (official account: none);
-- new accounts take the next one from the sequence.
-- Prod also adds back the places of accounts deleted after numbers were first
-- shown (2026-11-21), so members get the numbers they saw; that runs as a
-- one-off before the unique index (see the PR).
CREATE SEQUENCE IF NOT EXISTS "app"."app_users_member_number_seq";
ALTER TABLE "app"."app_users" ADD COLUMN "member_number" INTEGER;

UPDATE "app"."app_users" u
SET "member_number" = ranked.n
FROM (
  SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS n
  FROM "app"."app_users"
  WHERE "is_official" = false
) ranked
WHERE ranked."id" = u."id";

ALTER SEQUENCE "app"."app_users_member_number_seq" OWNED BY "app"."app_users"."member_number";
SELECT setval('"app"."app_users_member_number_seq"', GREATEST(COALESCE((SELECT max("member_number") FROM "app"."app_users"), 0), 1), COALESCE((SELECT max("member_number") FROM "app"."app_users"), 0) > 0);
ALTER TABLE "app"."app_users" ALTER COLUMN "member_number" SET DEFAULT nextval('"app"."app_users_member_number_seq"'::regclass);
CREATE UNIQUE INDEX "app_users_member_number_key" ON "app"."app_users"("member_number");
