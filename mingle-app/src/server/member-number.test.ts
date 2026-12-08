import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MEMBER_NUMBER_COPY_LOCALES, formatMemberNumber } from "@/i18n/member-number-copy";
import { PRIMARY_UI_LOCALES } from "@/i18n/mingle-locales";
import { hasMemberNumber, memberNumberWhere } from "./member-number";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

// Owner request, 2026-11-21: show on every profile which member number the account joined as.
describe("member number", () => {
  // Owner, 2026-12-02: operator accounts made together showed the same number. Every
  // account but the official one takes a place, so no two accounts share a number.
  it("counts every account made no later than this one (id breaks a tie), operators included", () => {
    const createdAt = new Date("2026-11-20T10:00:00Z");
    const where = { isOfficial: false, OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lte: "u5" } }] };
    expect(memberNumberWhere({ id: "u5", createdAt })).toEqual(where);
    expect(memberNumberWhere({ id: "u5", createdAt, isOperator: true })).toEqual(where);
    // Deleted, banned and merged accounts are not filtered out, so a given number never changes.
    expect(JSON.stringify(memberNumberWhere({ id: "u5", createdAt }))).not.toMatch(/isDeleted|bannedAt|mergedIntoUserId|isOperator/);
    expect(hasMemberNumber({ isOperator: true })).toBe(true);
    expect(hasMemberNumber({ isOfficial: true })).toBe(false);
  });

  // Owner, 2026-12-08: deleting operator accounts in the review tool moved later members' numbers.
  it("is stored on the account and found by it, so a deleted account moves nobody", () => {
    const source = read("./member-number.ts");
    expect(source).toContain("select: { memberNumber: true }");
    expect(source).toContain("where: { memberNumber: n, isOfficial: false }");
    expect(read("../../prisma/schema.prisma")).toContain("nextval('app.app_users_member_number_seq'::regclass)");
  });

  it("reads naturally in every app language, with grouped digits", () => {
    expect([...MEMBER_NUMBER_COPY_LOCALES].sort()).toEqual([...PRIMARY_UI_LOCALES].sort());
    expect(formatMemberNumber("ko", 1234)).toBe("해시챗 1,234번째 가입자");
    expect(formatMemberNumber("en", 1234)).toBe("HashChat member #1,234");
    expect(formatMemberNumber("ja", 7)).toBe("HashChat 7人目のメンバー");
    for (const locale of PRIMARY_UI_LOCALES) expect(formatMemberNumber(locale, 42), locale).toContain("42");
  });

  it("is on My page and on other people's profiles", () => {
    expect(read("./user-profile.ts")).toContain("getMemberNumber(profile)");
    expect(read("../app/api/users/[userId]/route.ts")).toContain("getMemberNumber(user)");
    expect(read("../components/my-page.tsx")).toContain("<MemberNumberLine memberNumber={profile.memberNumber} locale={locale} />");
    expect(read("../components/public-user-profile-screen.tsx")).toContain("<MemberNumberLine memberNumber={profile.memberNumber} locale={locale} />");
  });
});
