-- "Member #N" goes only to an account that was really added (owner, 2026-12-29).
-- As a column default, nextval() ran for every INSERT that was tried: the
-- upsert of an account that is already there (each sign-in) and a try with a
-- taken handle used a number up as well, so 340 sign-ups in three weeks took
-- about 1,200 numbers. An AFTER INSERT row trigger fires only for a row that
-- was added: not for ON CONFLICT DO UPDATE, not for a refused insert.
-- Existing numbers stay as they are; production's were given again as a one-off
-- (see docs/ui-ux-codex-thread-history.md, 2026-12-29-member-number-real-accounts).
ALTER TABLE "app"."app_users" ALTER COLUMN "member_number" DROP DEFAULT;

CREATE OR REPLACE FUNCTION "app"."app_users_give_member_number"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE "app"."app_users"
  SET "member_number" = nextval('"app"."app_users_member_number_seq"'::regclass)
  WHERE "id" = NEW."id";
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "app_users_give_member_number_after_insert" ON "app"."app_users";

-- The official account has no number.
CREATE TRIGGER "app_users_give_member_number_after_insert"
AFTER INSERT ON "app"."app_users"
FOR EACH ROW
WHEN (NEW."member_number" IS NULL AND NOT NEW."is_official")
EXECUTE FUNCTION "app"."app_users_give_member_number"();
