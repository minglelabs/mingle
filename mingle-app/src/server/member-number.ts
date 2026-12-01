import { prisma } from "@/lib/prisma";

/**
 * "You joined HashChat as member #N", shown on every profile (owner request,
 * 2026-11-21).
 *
 * N counts every account made before this one, by sign-up time (id breaks a
 * tie), plus one: members and staff-run operator accounts alike, so no two
 * accounts ever share a number (owner, 2026-12-02: operator accounts made
 * together all showed the same number, a tell). Only the official account is
 * left out and has none. Deleted, banned and merged accounts still count, and
 * accounts are only ever added after the newest one, so a number never changes
 * once given.
 */
export type MemberNumberInput = {
  id: string;
  createdAt: Date;
  isOperator?: boolean | null;
  isOfficial?: boolean | null;
};

export function hasMemberNumber(user: Pick<MemberNumberInput, "isOperator" | "isOfficial">): boolean {
  return !user.isOfficial;
}

/** The `where` whose count is the number (exported for the test): the accounts made no later than this one, itself included. */
export function memberNumberWhere(user: MemberNumberInput) {
  return {
    isOfficial: false,
    OR: [
      { createdAt: { lt: user.createdAt } },
      { createdAt: user.createdAt, id: { lte: user.id } },
    ],
  };
}

export async function getMemberNumber(user: MemberNumberInput): Promise<number | null> {
  if (!hasMemberNumber(user) || !(user.createdAt instanceof Date) || !Number.isFinite(user.createdAt.getTime())) return null;
  try {
    const count = await prisma.user.count({ where: memberNumberWhere(user) });
    return count > 0 ? count : null;
  } catch (error) {
    // A profile still loads without its number.
    console.error("[member-number] count failed", error);
    return null;
  }
}
