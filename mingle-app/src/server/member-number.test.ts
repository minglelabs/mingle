import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MEMBER_NUMBER_COPY_LOCALES, formatMemberNumber } from "@/i18n/member-number-copy";
import { PRIMARY_UI_LOCALES } from "@/i18n/mingle-locales";
import { memberNumberOf } from "./member-number";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

// Owner request, 2026-11-21: show on every profile which member number the account joined as.
describe("member number", () => {
  // Owner, 2026-12-08: deleting operator accounts in the review tool moved later members' numbers.
  it("is stored on the account and found by it, so a deleted account moves nobody", () => {
    expect(memberNumberOf({ memberNumber: 7 })).toBe(7);
    expect(read("./member-number.ts")).toContain("where: { memberNumber: n, isOfficial: false }");
  });

  it("shows no number for the official account or an account without one, and never makes one up", () => {
    expect(memberNumberOf({ memberNumber: 3, isOfficial: true })).toBeNull();
    expect(memberNumberOf({ memberNumber: null })).toBeNull();
    expect(memberNumberOf({})).toBeNull();
    expect(read("./member-number.ts")).not.toContain("user.count");
  });

  // Owner, 2026-12-29: 1,605 accounts had numbers up to 2,710. As a column default the
  // sequence moved on every sign-in; the trigger fires only for a row that was added.
  it("is given by the database to an account that was really added, not on a sign-in", () => {
    const field = read("../../prisma/schema.prisma").split("\n").find((line) => /^\s*memberNumber\s/.test(line)) ?? "";
    expect(field).toContain("@unique");
    expect(field).not.toContain("@default");
    const migration = read("../../prisma/migrations/20261229060000_member_number_on_insert/migration.sql");
    expect(migration).toContain('ALTER COLUMN "member_number" DROP DEFAULT');
    expect(migration).toMatch(/AFTER INSERT ON "app"\."app_users"\s+FOR EACH ROW\s+WHEN \(NEW\."member_number" IS NULL AND NOT NEW\."is_official"\)/);
  });

  it("reads naturally in every app language, with grouped digits", () => {
    expect([...MEMBER_NUMBER_COPY_LOCALES].sort()).toEqual([...PRIMARY_UI_LOCALES].sort());
    expect(formatMemberNumber("ko", 1234)).toBe("해시챗 1,234번째 가입자");
    expect(formatMemberNumber("en", 1234)).toBe("HashChat member #1,234");
    expect(formatMemberNumber("ja", 7)).toBe("HashChat 7人目のメンバー");
    for (const locale of PRIMARY_UI_LOCALES) expect(formatMemberNumber(locale, 42), locale).toContain("42");
  });

  it("is on My page and on other people's profiles", () => {
    for (const [path, user] of [["./user-profile.ts", "profile"], ["../app/api/users/[userId]/route.ts", "user"]]) {
      expect(read(path), path).toContain(`memberNumberOf(${user})`);
      // Read with the profile: without it in the select every number would be missing.
      expect(read(path), path).toMatch(/^\s+memberNumber: true,$/m);
    }
    expect(read("../components/my-page.tsx")).toContain("<MemberNumberLine memberNumber={profile.memberNumber} locale={locale} />");
    expect(read("../components/public-user-profile-screen.tsx")).toContain("<MemberNumberLine memberNumber={profile.memberNumber} locale={locale} />");
  });
});
