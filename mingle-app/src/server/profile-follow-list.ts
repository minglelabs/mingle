import { type NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { readRecentContactIds, sortForInviting } from "@/server/follows/recent-contacts";
import { USER_IDENTITY_SELECT } from "@/server/identity/user-identity-select";
import { serializeListUserIdentity, type ListUserIdentity } from "@/server/identity/list-user-identity";

const MAX_SEARCH_LENGTH = 80;
const MAX_RESULTS = 100;

type FollowListDirection = "followers" | "following";

/**
 * One row of the viewer's followers / following list (also the invite, new
 * group and add-members pickers): identity with badge flags only when true.
 */
type FollowListUser = ListUserIdentity & {
  isFollowing: boolean;
  isFollowedBy: boolean;
};

function getSessionUserId(session: { user?: { id?: unknown } } | null): string {
  return typeof session?.user?.id === "string" ? session.user.id.trim() : "";
}

function responseJson(payload: object, init?: ResponseInit): NextResponse {
  return NextResponse.json(payload, {
    ...init,
    headers: {
      "Cache-Control": "private, no-store",
      ...init?.headers,
    },
  });
}

function buildUserWhere(viewerId: string, query: string) {
  const normalizedQuery = query.trim().slice(0, MAX_SEARCH_LENGTH);

  return {
    isActive: true,
    AND: [
      { blockingRelations: { none: { blockedId: viewerId } } },
      { blockedByRelations: { none: { blockerId: viewerId } } },
      ...(normalizedQuery
        ? [{
            OR: [
              { handle: { contains: normalizedQuery.startsWith("@") ? normalizedQuery.slice(1) : normalizedQuery, mode: "insensitive" as const } },
              { name: { contains: normalizedQuery, mode: "insensitive" as const } },
              // The name as written in a reader's language (앨리샤 for Alysia).
              { nameTransliterations: { some: { text: { contains: normalizedQuery, mode: "insensitive" as const } } } },
            ],
          }]
        : []),
    ],
  };
}

function uniqueById<T extends { id: string }>(users: T[]): T[] {
  return [...new Map(users.map((user) => [user.id, user])).values()];
}

export async function getProfileFollowList(
  request: NextRequest,
  direction: FollowListDirection,
): Promise<NextResponse> {
  const userId = getSessionUserId(await getServerSession(getAuthOptions()));
  if (!userId) return responseJson({ error: "unauthorized" }, { status: 401 });

  const query = request.nextUrl.searchParams.get("q") || "";
  const normalizedQuery = query.trim().slice(0, MAX_SEARCH_LENGTH);
  if (normalizedQuery.startsWith("@") && !normalizedQuery.slice(1).trim()) {
    return responseJson({ users: [] });
  }
  const userWhere = buildUserWhere(userId, query);
  // The invite pickers: people one wrote with lately first, also those followed too long ago for the newest 100.
  const forInviting = request.nextUrl.searchParams.get("sort") === "recent";
  const recentIds = forInviting
    ? await readRecentContactIds(userId).catch((error: unknown) => {
        console.warn("[follow-list] recent_contacts_failed", error instanceof Error ? error.name : "unknown");
        return [] as string[];
      })
    : [];
  const respond = (users: FollowListUser[]) =>
    responseJson({ users: forInviting ? sortForInviting(users, recentIds).slice(0, MAX_RESULTS) : users });

  if (direction === "followers") {
    const read = (onlyIds?: string[]) => prisma.userFollow.findMany({
      where: {
        followingId: userId,
        ...(onlyIds ? { followerId: { in: onlyIds } } : {}),
        follower: userWhere,
      },
      orderBy: { createdAt: "desc" },
      ...(onlyIds ? {} : { take: MAX_RESULTS }),
      select: { follower: { select: USER_IDENTITY_SELECT } },
    });
    const relations = (await Promise.all([read(), ...(recentIds.length > 0 ? [read(recentIds)] : [])])).flat();

    const users = uniqueById(relations.map((relation) => relation.follower));
    const userIds = users.map((user) => user.id);
    const reciprocalRelations = userIds.length === 0
      ? []
      : await prisma.userFollow.findMany({
          where: {
            followerId: userId,
            followingId: { in: userIds },
          },
          select: { followingId: true },
        });
    const reciprocalUserIds = new Set(reciprocalRelations.map((relation) => relation.followingId));

    const responseUsers: FollowListUser[] = users.map((user) => ({
      ...serializeListUserIdentity(user),
      isFollowing: reciprocalUserIds.has(user.id),
      isFollowedBy: true,
    }));
    return respond(responseUsers);
  }

  const read = (onlyIds?: string[]) => prisma.userFollow.findMany({
    where: {
      followerId: userId,
      ...(onlyIds ? { followingId: { in: onlyIds } } : {}),
      following: userWhere,
    },
    orderBy: { createdAt: "desc" },
    ...(onlyIds ? {} : { take: MAX_RESULTS }),
    select: { following: { select: USER_IDENTITY_SELECT } },
  });
  const relations = (await Promise.all([read(), ...(recentIds.length > 0 ? [read(recentIds)] : [])])).flat();

  const users = uniqueById(relations.map((relation) => relation.following));
  const userIds = users.map((user) => user.id);
  const reciprocalRelations = userIds.length === 0
    ? []
    : await prisma.userFollow.findMany({
        where: {
          followerId: { in: userIds },
          followingId: userId,
        },
        select: { followerId: true },
      });
  const reciprocalUserIds = new Set(reciprocalRelations.map((relation) => relation.followerId));

  const responseUsers: FollowListUser[] = users.map((user) => ({
    ...serializeListUserIdentity(user),
    isFollowing: true,
    isFollowedBy: reciprocalUserIds.has(user.id),
  }));
  return respond(responseUsers);
}
