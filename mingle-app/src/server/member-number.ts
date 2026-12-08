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
 *
 * Stored on the account (`User.memberNumber`, owner 2026-12-08): the review
 * tool's 삭제 removes an operator account's row outright, and counting at read
 * time then moved every later member's number down. Each new account takes the
 * next number from a sequence when it is made; the counting below is only a
 * fallback for an account that somehow has none.
 */
export type MemberNumberInput = {
  id: string;
  /** The stored number; read from the account when not passed. */
  memberNumber?: number | null;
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
    const stored = user.memberNumber !== undefined
      ? user.memberNumber
      : (await prisma.user.findUnique({ where: { id: user.id }, select: { memberNumber: true } }))?.memberNumber ?? null;
    if (typeof stored === "number" && stored > 0) return stored;
    const count = await prisma.user.count({ where: memberNumberWhere(user) });
    return count > 0 ? count : null;
  } catch (error) {
    // A profile still loads without its number.
    console.error("[member-number] count failed", error);
    return null;
  }
}

/** The account holding member number `n` (staff search, owner 2026-12-02: "#477" is how they know an account). */
export async function findUserIdByMemberNumber(n: number): Promise<string | null> {
  if (!Number.isInteger(n) || n < 1 || n > 10_000_000) return null;
  const user = await prisma.user.findFirst({ where: { memberNumber: n, isOfficial: false }, select: { id: true } });
  return user?.id ?? null;
}
