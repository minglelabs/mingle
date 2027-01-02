import { hasSocialLinks, sanitizeSocialLinks } from "@/lib/social-links";
import { type NextRequest, NextResponse, after } from "next/server";
import { resolveBioDisplayLanguage } from "@/lib/profile-bio";
import { fillNameTransliterations, nameLanguageOf, readNameTransliterations } from "@/server/name-transliteration";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import { readPublishedBioText } from "@/server/profile-bio";
import { prisma } from "@/lib/prisma";
import { normalizeHandle } from "@/lib/handles";
import { zipInterestLanguages } from "@/lib/interest-languages";
import { sanitizeSttLanguageSelection } from "@/lib/stt-languages";
import { USER_IDENTITY_SELECT, identityBadgeFlags } from "@/server/identity/user-identity-select";
import { calculateProfileAge } from "@/server/user-profile";
import { normalizeProfileGender } from "@/lib/profile-gender";
import { resolveNationalityCountry } from "@/lib/nationality";
import { memberNumberOf } from "@/server/member-number";
import { resolveAccountStatus } from "@/server/account-status";
import { isStaffViewer } from "@/server/staff-viewer";
import { readLatestAccountExitSurvey } from "@/server/account-exit-survey";

export const runtime = "nodejs";

type UserProfileRouteProps = {
  params: Promise<{
    userId: string;
  }>;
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

const userProfileSelect = {
  memberNumber: true,
  // Identity + badge flags (official / operator).
  ...USER_IDENTITY_SELECT,
  birthDate: true,
  gender: true,
  bio: true,
  nationality: true,
  nationalityCountry: true,
  primaryLanguages: true,
  interestLanguages: true,
  interestLanguageLevels: true,
  locationLatitude: true,
  locationLongitude: true,
  locationCity: true,
  locationCountry: true,
  locationCountryCode: true,
  faceVerifiedAt: true,
  phoneVerifiedAt: true,
  heightCm: true,
  socialLinks: true,
  createdAt: true,
  // Account state: an account that is not active opens for staff only.
  isActive: true,
  isDeleted: true,
  deactivatedAt: true,
  withdrawnAt: true,
  deletedAt: true,
  dormantAt: true,
  _count: {
    select: {
      followerRelations: {
        where: { follower: { isActive: true } },
      },
      followingRelations: {
        where: { following: { isActive: true } },
      },
    },
  },
  followerRelations: {
    select: { followerId: true },
    take: 1,
  },
} as const;

export async function GET(request: NextRequest, { params }: UserProfileRouteProps) {
  const viewerId = getSessionUserId(await getServerSession(getAuthOptions()));
  // Staff open profiles from the admin tool in a browser with no app login
  // (owner, 2026-12-10: every profile there said it could not load). An admin
  // session alone reads the profile, as nobody: no follow, no block, no reader name.
  if (!viewerId && !(await isStaffViewer(""))) {
    return responseJson({ error: "unauthorized" }, { status: 401 });
  }

  const { userId: rawUserId } = await params;
  const userReference = rawUserId.trim();
  if (!userReference) {
    return responseJson({ error: "invalid_user_id" }, { status: 400 });
  }
  const normalizedHandle = normalizeHandle(userReference.startsWith("@")
    ? userReference.slice(1)
    : userReference).value;
  // Read at once: these waited for one another, each several trips over the
  // network, and a profile took eight of them (2026-12-29).
  const [userById, reader, blocks, publishedBioById] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userReference },
      select: {
        ...userProfileSelect,
        followerRelations: {
          where: { followerId: viewerId },
          ...userProfileSelect.followerRelations,
        },
        // Whether they follow the reader.
        followingRelations: { where: { followingId: viewerId }, select: { followingId: true }, take: 1 },
      },
    }),
    // The name written for the reader (owner, 2026-11-25): 李伟 → 리웨이 for a Korean reader.
    viewerId
      ? prisma.user.findUnique({
          where: { id: viewerId },
          select: { defaultDisplayLanguage: true, primaryLanguages: true, defaultConversationLanguages: true, handle: true },
        })
      : null,
    // Every block of the reader (a handful): whose profile this is may not be known yet.
    viewerId
      ? prisma.userBlock.findMany({
          where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
          select: { blockerId: true, blockedId: true, createdAt: true },
        })
      : [],
    readPublishedBioText(userReference),
  ]);
  const user = userById ?? (normalizedHandle
    ? await prisma.user.findUnique({
        where: { handle: normalizedHandle },
        select: {
          ...userProfileSelect,
          followerRelations: {
            where: { followerId: viewerId },
            ...userProfileSelect.followerRelations,
          },
          // Whether they follow the reader.
          followingRelations: { where: { followingId: viewerId }, select: { followingId: true }, take: 1 },
        },
      })
    : null);

  if (!user) {
    return responseJson({ error: "user_not_found" }, { status: 404 });
  }
  if (user.id === viewerId) {
    return responseJson({ error: "use_profile_endpoint" }, { status: 400 });
  }
  // A deactivated, withdrawn or deleted account has no profile for other users.
  // Staff still open it (owner, 2026-12-01), with the state written on it; a
  // dormant account opens for everyone, and staff see that it is dormant.
  const inactive = user.isActive === false;
  const staffViewer = inactive || user.dormantAt ? await isStaffViewer(viewerId) : false;
  if (inactive && !staffViewer) {
    return responseJson({ error: "user_not_found" }, { status: 404 });
  }
  const staffAccountStatus = staffViewer
    ? {
        code: inactive ? resolveAccountStatus(user) : "dormant" as const,
        deactivatedAt: user.deactivatedAt?.toISOString() ?? null,
        withdrawnAt: user.withdrawnAt?.toISOString() ?? null,
        deletedAt: user.deletedAt?.toISOString() ?? null,
        dormantAt: user.dormantAt?.toISOString() ?? null,
        // What they answered when they deleted or deactivated the account.
        exitSurvey: await readLatestAccountExitSurvey(user.id).catch(() => null),
      }
    : null;

  const block = blocks.find((row) => row.blockerId === user.id || row.blockedId === user.id) ?? null;

  // The member blocked the reader: nobody sees the profile, except staff
  // (owner, 2026-12-12), who see it with a note that they are blocked.
  const blockedByUser = block?.blockerId === user.id;
  if (blockedByUser && !(staffViewer || await isStaffViewer(viewerId))) {
    return responseJson({ error: "user_unavailable" }, { status: 403 });
  }

  const primaryLanguages = sanitizeSttLanguageSelection(
    user.primaryLanguages,
    user.nationality ? [user.nationality] : [],
  );
  const nameLanguage = nameLanguageOf(resolveBioDisplayLanguage(
    reader?.defaultDisplayLanguage,
    reader?.primaryLanguages ?? [],
    reader?.defaultConversationLanguages ?? [],
    request.nextUrl.searchParams.get("locale") ?? "en",
  ));
  const memberNumber = memberNumberOf(user);
  const [publishedBio, readerNames] = await Promise.all([
    userById ? publishedBioById : readPublishedBioText(user.id),
    nameLanguage ? readNameTransliterations([user], nameLanguage) : Promise.resolve(new Map<string, string>()),
  ]);
  const bio = publishedBio === undefined ? user.bio : publishedBio;
  const readerName = readerNames.get(user.id) ?? null;
  if (nameLanguage && !readerName) {
    after(() => fillNameTransliterations([user], nameLanguage).catch(() => 0));
  }
  return responseJson({
    id: user.id,
    handle: user.handle,
    name: user.name,
    ...(readerName ? { readerName } : {}),
    image: user.image,
    imageCropScale: user.imageCropScale,
    imageCropX: user.imageCropX,
    imageCropY: user.imageCropY,
    age: calculateProfileAge(user.birthDate),
    ...(normalizeProfileGender(user.gender) ? { gender: normalizeProfileGender(user.gender) } : {}),
    bio,
    nationality: user.nationality,
    nationalityCountry: resolveNationalityCountry(user.nationalityCountry, primaryLanguages),
    primaryLanguages,
    interestLanguages: zipInterestLanguages(user.interestLanguages, user.interestLanguageLevels)
      .filter((entry) => !primaryLanguages.includes(entry.code)),
    location: typeof user.locationLatitude === "number"
      && Number.isFinite(user.locationLatitude)
      && typeof user.locationLongitude === "number"
      && Number.isFinite(user.locationLongitude)
      ? {
          latitude: user.locationLatitude,
          longitude: user.locationLongitude,
          city: user.locationCity,
          country: user.locationCountry,
          countryCode: user.locationCountryCode,
        }
      : null,
    followersCount: user._count.followerRelations,
    followingCount: user._count.followingRelations,
    isFollowing: user.followerRelations.length > 0,
    followsViewer: user.followingRelations.length > 0,
    isBlocked: Boolean(viewerId) && block?.blockerId === viewerId,
    // Badge flags (official / operator) only when true; absent means false.
    ...identityBadgeFlags(user),
    // Passed the selfie check for the current photo.
    ...(user.faceVerifiedAt ? { faceVerified: true } : {}),
    // A verified number (never the number itself), shown as a chip.
    ...(user.phoneVerifiedAt ? { phoneVerified: true } : {}),
    ...(typeof user.heightCm === "number" ? { heightCm: user.heightCm } : {}),
    ...(hasSocialLinks(sanitizeSocialLinks(user.socialLinks)) ? { socialLinks: sanitizeSocialLinks(user.socialLinks) } : {}),
    // "Member #N" (the order the account joined in); the official account has none.
    ...(memberNumber ? { memberNumber } : {}),
    // Only for staff, and only on an account that is not active or is dormant.
    ...(staffAccountStatus ? { staffAccountStatus } : {}),
    // Only for staff, when this member blocked the signed-in account.
    ...(blockedByUser
      ? { staffBlockedByUser: { blockedAt: block?.createdAt ? new Date(block.createdAt).toISOString() : null, viewerHandle: reader?.handle ?? null } }
      : {}),
  });
}
