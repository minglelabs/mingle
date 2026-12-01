import { prisma } from "@/lib/prisma";

/**
 * "You joined HashChat as member #N", shown on every profile (owner request,
 * 2026-11-21).
 *
 * N counts the member accounts made before this one, by sign-up time (id
 * breaks a tie), plus one. Staff-run operator accounts and the official
 * account are never counted, and deleted, banned and merged accounts still
 * count, so a member's number never changes once given.
 *
 * An operator account shows a number too (owner, 2026-12-01): the place its
 * own sign-up time has among the members, that is, the members made before it
 * plus one. It takes no place of its own, so it shares the number with the
 * member who joined next and no member's number moves. The official account
 * has none.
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

/**
 * The `where` whose count is the number (exported for the test). A member:
 * the members who joined no later than this account, itself included. An
 * operator account, not a member itself: the members who joined before it
 * (the caller adds one).
 */
export function memberNumberWhere(user: MemberNumberInput) {
  if (user.isOperator) {
    return { isOperator: false, isOfficial: false, createdAt: { lt: user.createdAt } };
  }
  return {
    isOperator: false,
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
    const number = user.isOperator ? count + 1 : count;
    return number > 0 ? number : null;
  } catch (error) {
    // A profile still loads without its number.
    console.error("[member-number] count failed", error);
    return null;
  }
}
