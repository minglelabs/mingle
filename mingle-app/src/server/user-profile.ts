import { hasSocialLinks, sanitizeSocialLinks, type SocialLinks } from "@/lib/social-links";
import { readPublishedBioText } from "./profile-bio";
import { prisma } from "@/lib/prisma";
import { memberNumberOf } from "@/server/member-number";
import { sanitizeSttLanguageSelection } from "@/lib/stt-languages";
import { zipInterestLanguages, type InterestLanguage } from "@/lib/interest-languages";
import { identityBadgeFlags } from "@/server/identity/user-identity-select";
import { normalizeProfileGender, type ProfileGender } from "@/lib/profile-gender";
import { resolveNationalityCountry } from "@/lib/nationality";

export type UserProfileLocation = {
  latitude: number;
  longitude: number;
  city: string | null;
  country: string | null;
  countryCode: string | null;
};

export const userProfileSelect = {
  memberNumber: true,
  id: true,
  name: true,
  image: true,
  imageObjectKey: true,
  imageCropScale: true,
  imageCropX: true,
  imageCropY: true,
  handle: true,
  bio: true,
  birthDate: true,
  gender: true,
  nationality: true,
  nationalityCountry: true,
  primaryLanguages: true,
  interestLanguages: true,
  interestLanguageLevels: true,
  defaultConversationLanguages: true,
  locationLatitude: true,
  locationLongitude: true,
  locationCity: true,
  locationCountry: true,
  locationCountryCode: true,
  // Badge flags: `/p/{userId}` (and a shared room's inviter) shows this
  // profile to other people, so an operator account must stay labeled.
  isOfficial: true,
  isOperator: true,
  faceVerifiedAt: true,
  phoneVerifiedAt: true,
  heightCm: true,
  socialLinks: true,
  createdAt: true,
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
} as const;

type SelectedUserProfile = {
  id: string;
  name: string | null;
  image: string | null;
  imageObjectKey: string | null;
  imageCropScale: number | null;
  imageCropX: number | null;
  imageCropY: number | null;
  handle: string | null;
  bio: string | null;
  birthDate?: Date | null;
  /** Optional so hand-built rows (tests, older selects) still type-check. */
  gender?: string | null;
  nationality: string | null;
  /** Optional so hand-built rows (tests, older selects) still type-check. */
  nationalityCountry?: string | null;
  primaryLanguages: string[];
  /** Optional so hand-built rows (tests, older selects) still type-check. */
  interestLanguages?: string[];
  interestLanguageLevels?: number[];
  defaultConversationLanguages: string[];
  locationLatitude: number | null;
  locationLongitude: number | null;
  locationCity: string | null;
  locationCountry: string | null;
  locationCountryCode: string | null;
  /** Optional so hand-built rows (tests, older selects) still type-check. */
  isOfficial?: boolean | null;
  isOperator?: boolean | null;
  faceVerifiedAt?: Date | null;
  phoneVerifiedAt?: Date | null;
  heightCm?: number | null;
  socialLinks?: unknown;
  _count: {
    followerRelations: number;
    followingRelations: number;
  };
};

export type UserProfile = {
  bioDraft?: string | null;
  id: string;
  name: string | null;
  image: string | null;
  imageCropScale: number | null;
  imageCropX: number | null;
  imageCropY: number | null;
  handle: string | null;
  bio: string | null;
  /** Current age in whole years; the original birth date is never serialized. */
  age?: number;
  /** Public gender shown next to the age; present only when set. */
  gender?: ProfileGender;
  /** Legacy: the first primary language (a language code, not a country). */
  nationality: string | null;
  /** 국적, ISO 3166-1 alpha-2; the stored one, else mapped from the first primary language. */
  nationalityCountry: string | null;
  primaryLanguages: string[];
  /** 관심 언어 with the user's level of each; never one of primaryLanguages. */
  interestLanguages: InterestLanguage[];
  defaultConversationLanguages: string[];
  location: UserProfileLocation | null;
  followersCount: number;
  followingCount: number;
  /** The HashChat team's official account; present (true) only then. */
  isOfficial?: boolean;
  /** Passed the selfie check for the current photo; present (true) only then. */
  faceVerified?: boolean;
  /** Has a verified phone number (never the number); present (true) only then. */
  phoneVerified?: boolean;
  /** Height in cm, as the user typed it; present only when set. */
  heightCm?: number;
  /** Own SNS handles (instagram, tiktok, x, threads); present only when one is set. */
  socialLinks?: SocialLinks;
  /** "Member #N": the order the account joined in (see @/server/member-number); absent for the official account. */
  memberNumber?: number;
};

export function calculateProfileAge(
  birthDate: Date | null | undefined,
  now: Date = new Date(),
): number | undefined {
  if (
    !(birthDate instanceof Date)
    || !Number.isFinite(birthDate.getTime())
    || !(now instanceof Date)
    || !Number.isFinite(now.getTime())
  ) {
    return undefined;
  }

  const birthYear = birthDate.getUTCFullYear();
  const birthMonth = birthDate.getUTCMonth();
  const birthDay = birthDate.getUTCDate();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth();
  const currentDay = now.getUTCDate();
  const birthDateIsFuture = birthYear > currentYear
    || (birthYear === currentYear && birthMonth > currentMonth)
    || (birthYear === currentYear && birthMonth === currentMonth && birthDay > currentDay);

  if (birthDateIsFuture) return undefined;

  const birthdayHasPassed = currentMonth > birthMonth
    || (currentMonth === birthMonth && currentDay >= birthDay);
  return currentYear - birthYear - (birthdayHasPassed ? 0 : 1);
}

export function serializeUserProfile(profile: SelectedUserProfile, now: Date = new Date()): UserProfile {
  const {
    _count,
    id,
    name,
    image,
    imageCropScale,
    imageCropX,
    imageCropY,
    handle,
    bio,
    birthDate,
    gender,
    nationality,
    nationalityCountry,
    primaryLanguages,
    interestLanguages,
    interestLanguageLevels,
    defaultConversationLanguages,
    locationLatitude,
    locationLongitude,
    locationCity,
    locationCountry,
    locationCountryCode,
    isOfficial,
    isOperator,
    faceVerifiedAt,
    phoneVerifiedAt,
    heightCm,
    socialLinks,
  } = profile;
  const location = typeof locationLatitude === "number"
    && Number.isFinite(locationLatitude)
    && typeof locationLongitude === "number"
    && Number.isFinite(locationLongitude)
    ? {
        latitude: locationLatitude,
        longitude: locationLongitude,
        city: locationCity,
        country: locationCountry,
        countryCode: locationCountryCode,
      }
    : null;
  const normalizedNationality = nationality
    ? sanitizeSttLanguageSelection([nationality])[0] ?? null
    : null;
  const normalizedPrimaryLanguages = sanitizeSttLanguageSelection(
    primaryLanguages,
    normalizedNationality ? [normalizedNationality] : [],
  );
  const age = calculateProfileAge(birthDate, now);
  const normalizedGender = normalizeProfileGender(gender);
  return {
    id,
    name,
    image,
    imageCropScale,
    imageCropX,
    imageCropY,
    handle,
    bio,
    ...(age !== undefined ? { age } : {}),
    ...(normalizedGender ? { gender: normalizedGender } : {}),
    nationality: normalizedPrimaryLanguages[0] ?? normalizedNationality,
    nationalityCountry: resolveNationalityCountry(nationalityCountry, normalizedPrimaryLanguages),
    primaryLanguages: normalizedPrimaryLanguages,
    interestLanguages: zipInterestLanguages(interestLanguages, interestLanguageLevels)
      .filter((entry) => !normalizedPrimaryLanguages.includes(entry.code)),
    defaultConversationLanguages: sanitizeSttLanguageSelection(defaultConversationLanguages),
    location,
    followersCount: _count.followerRelations,
    followingCount: _count.followingRelations,
    ...identityBadgeFlags({ isOfficial }),
    ...(faceVerifiedAt ? { faceVerified: true } : {}),
    ...(phoneVerifiedAt ? { phoneVerified: true } : {}),
    ...(typeof heightCm === "number" ? { heightCm } : {}),
    ...(hasSocialLinks(sanitizeSocialLinks(socialLinks)) ? { socialLinks: sanitizeSocialLinks(socialLinks) } : {}),
  };
}

export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const normalizedUserId = userId.trim();
  if (!normalizedUserId) return null;

  const [profile, publishedBio] = await Promise.all([
    prisma.user.findUnique({
      where: { id: normalizedUserId },
      select: userProfileSelect,
    }),
    readPublishedBioText(normalizedUserId),
  ]);

  if (!profile) return null;
  const bio = publishedBio === undefined ? profile.bio : publishedBio;
  const memberNumber = memberNumberOf(profile);
  return { ...serializeUserProfile(profile), bio, bioDraft: profile.bio, ...(memberNumber ? { memberNumber } : {}) };
}
