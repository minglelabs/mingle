import { prisma } from "@/lib/prisma";

/**
 * "You joined HashChat as member #N", shown on every profile (owner request,
 * 2026-11-21).
 *
 * N is the place of the account in the order accounts were made. Everyone who
 * used the app counts, signed in or not, and so do dormant, withdrawn, banned
 * and deleted accounts and staff-run operator accounts, deleted ones included
 * (owner, 2026-12-29); no two accounts share a number (2026-12-02). Only the
 * official account has none, and the extra accounts of one person that were
 * found when the numbers were given again on 2026-12-29.
 *
 * Stored on the account (`User.memberNumber`, owner 2026-12-08), because
 * counting at read time moved later members' numbers whenever a row was
 * deleted. The database gives the next number to a row that was really added
 * (trigger `app_users_give_member_number_after_insert`); it never changes.
 */
export function memberNumberOf(user: { memberNumber?: number | null; isOfficial?: boolean | null }): number | null {
  return !user.isOfficial && typeof user.memberNumber === "number" && user.memberNumber > 0 ? user.memberNumber : null;
}

/** The account holding member number `n` (staff search, owner 2026-12-02: "#477" is how they know an account). */
export async function findUserIdByMemberNumber(n: number): Promise<string | null> {
  if (!Number.isInteger(n) || n < 1 || n > 10_000_000) return null;
  const user = await prisma.user.findFirst({ where: { memberNumber: n, isOfficial: false }, select: { id: true } });
  return user?.id ?? null;
}
