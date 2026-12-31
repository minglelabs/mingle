import { hasSocialLinks, parseSocialLinksInput } from "@/lib/social-links";
import { type NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import {
  MAX_STT_LANGUAGE_SELECTION,
  canonicalizeSttLanguageCode,
  sanitizeSttLanguageSelection,
} from "@/lib/stt-languages";
import { normalizeHandle } from "@/lib/handles";
import { MAX_INTEREST_LANGUAGES, sanitizeInterestLanguages, unzipInterestLanguages } from "@/lib/interest-languages";
import {
  isOldEnoughForSignup,
  parseBirthDate,
} from "@/lib/birth-date";
import { isDiscoverySource, type DiscoverySource } from "@/lib/discovery-source";
import { isProfileGender, type ProfileGender } from "@/lib/profile-gender";
import { normalizeHeightCm } from "@/lib/profile-height";
import { defaultNationalityForLanguage, normalizeNationalityCountry } from "@/lib/nationality";
import {
  isUsagePurpose,
  normalizeUsagePurposeNote,
  resolveUsagePurposeSegmentationDefaults,
  type UsagePurpose,
} from "@/lib/usage-purpose";
import {
  PROFILE_IMAGE_MAX_SCALE,
  PROFILE_IMAGE_MIN_SCALE,
} from "@/lib/profile-image-crop";
import {
  getUserProfile,
  serializeUserProfile,
  userProfileSelect,
  type UserProfile,
} from "@/server/user-profile";
import { ensureSignupWelcomeOnboarding, waitForSignupWelcomeOnboarding } from "@/lib/signup-welcome-onboarding";
import { adoptFirstConversationLanguagesForUser } from "@/lib/app-conversations";
import { matchesExpectedAccount } from "@/lib/request-account-guard";
import { isDormantAccount } from "@/server/dormancy";
import { isPhotoChangeRequested } from "@/server/photo-change-request";

import { getPublishedBioText, updateProfileWithBio, runBioVersion } from "@/server/profile-bio";

export const runtime = "nodejs";

const MAX_NAME_LENGTH = 40;
const MAX_BIO_LENGTH = 160;
const MAX_LOCATION_LABEL_LENGTH = 120;
const LOCATION_PERMISSION_STATUSES = [
  "granted",
  "denied",
  "blocked",
  "not_determined",
  "unavailable",
] as const;
type LocationPermissionStatus = (typeof LOCATION_PERMISSION_STATUSES)[number];

type PrivateProfileResponse = UserProfile & {
  birthDate?: string | null;
  /** Only on the account's own profile: men cannot open a new 1:1 room with her. */
  blockMaleDms?: boolean;
  /** Only on the account's own profile: left the explore tab. */
  exploreHidden?: boolean;
  dormant?: boolean;
  photoChangeRequested?: boolean;
  photoChangeReason?: string | null;
};

function profileResponse(profile: PrivateProfileResponse): NextResponse {
  return NextResponse.json(profile, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

function serializePrivateBirthDate(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function getSessionUserId(session: { user?: { id?: unknown } } | null): string {
  return typeof session?.user?.id === "string" ? session.user.id.trim() : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeOptionalText(
  value: unknown,
  maxLength: number,
): { value: string | null; valid: boolean } {
  if (value === null) return { value: null, valid: true };
  if (typeof value !== "string") return { value: null, valid: false };

  const normalized = value.trim();
  if (normalized.length > maxLength) return { value: null, valid: false };
  return { value: normalized || null, valid: true };
}

function normalizeNationality(value: unknown): { value: string | null; valid: boolean } {
  if (value === null) return { value: null, valid: true };
  if (typeof value !== "string") return { value: null, valid: false };

  const normalized = value.trim();
  if (!normalized) return { value: null, valid: true };

  const languageCode = canonicalizeSttLanguageCode(normalized);

  return {
    value: languageCode || null,
    valid: Boolean(languageCode),
  };
}

function normalizeLanguageSelection(value: unknown): { value: string[]; valid: boolean } {
  if (value === null) return { value: [], valid: true };
  if (!Array.isArray(value)) return { value: [], valid: false };

  const normalized = sanitizeSttLanguageSelection(value);
  return {
    value: normalized,
    valid: normalized.length >= 1 && normalized.length <= MAX_STT_LANGUAGE_SELECTION,
  };
}

function normalizeCropValue(
  value: unknown,
  minimum: number,
  maximum: number,
): { value: number | null; valid: boolean } {
  if (value === null) return { value: null, valid: true };
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { value: null, valid: false };
  }
  if (value < minimum || value > maximum) {
    return { value: null, valid: false };
  }
  return { value, valid: true };
}

function normalizeLocationText(value: unknown): { value: string | null; valid: boolean } {
  if (value === null || value === undefined) return { value: null, valid: true };
  if (typeof value !== "string") return { value: null, valid: false };
  const normalized = value.trim();
  if (normalized.length > MAX_LOCATION_LABEL_LENGTH) return { value: null, valid: false };
  return { value: normalized || null, valid: true };
}

function normalizeLocationCode(value: unknown): { value: string | null; valid: boolean } {
  if (value === null || value === undefined) return { value: null, valid: true };
  if (typeof value !== "string") return { value: null, valid: false };
  const normalized = value.trim().toLowerCase();
  if (normalized && !/^[a-z]{2,3}$/.test(normalized)) {
    return { value: null, valid: false };
  }
  return { value: normalized || null, valid: true };
}

function normalizeLocation(value: unknown): {
  value: {
    locationLatitude: number;
    locationLongitude: number;
    locationCity: string | null;
    locationCountry: string | null;
    locationCountryCode: string | null;
  } | null;
  valid: boolean;
} {
  if (value === null) return { value: null, valid: true };
  if (!isRecord(value)) return { value: null, valid: false };

  const latitude = value.latitude;
  const longitude = value.longitude;
  if (
    typeof latitude !== "number"
    || !Number.isFinite(latitude)
    || latitude < -90
    || latitude > 90
    || typeof longitude !== "number"
    || !Number.isFinite(longitude)
    || longitude < -180
    || longitude > 180
  ) {
    return { value: null, valid: false };
  }

  const city = normalizeLocationText(value.city);
  const country = normalizeLocationText(value.country);
  const countryCode = normalizeLocationCode(value.countryCode);
  if (!city.valid || !country.valid || !countryCode.valid) {
    return { value: null, valid: false };
  }

  return {
    value: {
      // Keep only city-level precision. The profile never needs a precise home address.
      locationLatitude: Math.round(latitude * 100) / 100,
      locationLongitude: Math.round(longitude * 100) / 100,
      locationCity: city.value,
      locationCountry: country.value,
      locationCountryCode: countryCode.value,
    },
    valid: true,
  };
}

function normalizeLocationPermissionStatus(value: unknown): {
  value: LocationPermissionStatus | null;
  valid: boolean;
} {
  if (value === undefined) return { value: null, valid: true };
  if (typeof value !== "string") return { value: null, valid: false };
  return LOCATION_PERMISSION_STATUSES.includes(value as LocationPermissionStatus)
    ? { value: value as LocationPermissionStatus, valid: true }
    : { value: null, valid: false };
}

function isHandleUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error) || error.code !== "P2002") {
    return false;
  }
  const meta = "meta" in error && typeof error.meta === "object" && error.meta !== null
    ? error.meta as { target?: unknown }
    : null;
  if (!meta || meta.target === undefined) return true;
  return meta.target === "handle"
    || (Array.isArray(meta.target) && meta.target.some((value) => value === "handle"));
}

export async function GET() {
  const session = await getServerSession(getAuthOptions());
  const userId = getSessionUserId(session);
  if (!userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const [profile, privateFields] = await Promise.all([
    getUserProfile(userId),
    prisma.user.findUnique({
      where: { id: userId },
      select: { birthDate: true, blockMaleDms: true, exploreHidden: true, dormantAt: true, photoChangeRequestedAt: true, photoChangeReason: true, isOperator: true, isOfficial: true, email: true, phoneE164: true },
    }),
  ]);
  if (!profile) {
    return NextResponse.json({ error: "profile_not_found" }, { status: 404 });
  }

  return profileResponse({
    ...profile,
    birthDate: serializePrivateBirthDate(privateFields?.birthDate),
    blockMaleDms: privateFields?.blockMaleDms === true,
    exploreHidden: privateFields?.exploreHidden === true,
    // Dormant account (src/server/dormancy.ts): the app shows only the wake-up screen.
    dormant: privateFields ? isDormantAccount(privateFields) : false,
    // Staff want another photo (src/server/photo-change-request.ts): asked at the first tap.
    photoChangeRequested: privateFields ? isPhotoChangeRequested(privateFields) : false,
    photoChangeReason: privateFields?.photoChangeReason ?? null,
  });
}

export async function PATCH(request: NextRequest) {
  const session = await getServerSession(getAuthOptions());
  if (!matchesExpectedAccount(request, session)) {
    return NextResponse.json({ error: "account_changed" }, { status: 401 });
  }
  const userId = getSessionUserId(session);
  if (!userId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const data: {
    handle?: string;
    name?: string | null;
    bio?: string | null;
    nationality?: string | null;
    nationalityCountry?: string | null;
    primaryLanguages?: string[];
    interestLanguages?: string[];
    interestLanguageLevels?: number[];
    defaultConversationLanguages?: string[];
    defaultDisplayLanguage?: string | null;
    birthDate?: Date | null;
    gender?: ProfileGender | null;
    heightCm?: number | null;
    blockMaleDms?: boolean;
    exploreHidden?: boolean;
    socialLinks?: Prisma.InputJsonValue | typeof Prisma.DbNull;
    discoverySource?: DiscoverySource | null;
    usagePurpose?: UsagePurpose | null;
    usagePurposeNote?: string | null;
    sttSegmentationMode?: string;
    demoEndpointTuningStep?: number;
    demoSilenceFinalizeMs?: number;
    imageCropScale?: number | null;
    imageCropX?: number | null;
    imageCropY?: number | null;
    locationLatitude?: number | null;
    locationLongitude?: number | null;
    locationCity?: string | null;
    locationCountry?: string | null;
    locationCountryCode?: string | null;
    locationUpdatedAt?: Date | null;
    locationPermissionVerifiedAt?: Date | null;
  } = {};

  const hasLocation = Object.prototype.hasOwnProperty.call(body, "location");
  const hasLocationPermissionStatus = Object.prototype.hasOwnProperty.call(body, "locationPermissionStatus");
  const locationPermissionStatus = normalizeLocationPermissionStatus(body.locationPermissionStatus);
  if (!locationPermissionStatus.valid) {
    return NextResponse.json({ error: "invalid_location_permission_status" }, { status: 400 });
  }

  if (hasLocation) {
    const location = normalizeLocation(body.location);
    if (!location.valid) {
      return NextResponse.json({ error: "invalid_location" }, { status: 400 });
    }
    if (location.value) {
      Object.assign(data, location.value, {
        locationUpdatedAt: new Date(),
        locationPermissionVerifiedAt: new Date(),
      });
    } else {
      Object.assign(data, {
        locationLatitude: null,
        locationLongitude: null,
        locationCity: null,
        locationCountry: null,
        locationCountryCode: null,
        locationUpdatedAt: null,
        locationPermissionVerifiedAt: null,
      });
    }
  }

  if (hasLocationPermissionStatus) {
    if (locationPermissionStatus.value === "granted") {
      data.locationPermissionVerifiedAt = new Date();
    } else {
      Object.assign(data, {
        locationLatitude: null,
        locationLongitude: null,
        locationCity: null,
        locationCountry: null,
        locationCountryCode: null,
        locationUpdatedAt: null,
        locationPermissionVerifiedAt: null,
      });
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "handle")) {
    const handle = normalizeHandle(body.handle);
    if (!handle.valid || !handle.value) {
      return NextResponse.json({ error: "invalid_handle" }, { status: 400 });
    }
    data.handle = handle.value;
  }

  if (Object.prototype.hasOwnProperty.call(body, "name")) {
    const name = normalizeOptionalText(body.name, MAX_NAME_LENGTH);
    if (!name.valid) {
      return NextResponse.json({ error: "invalid_name" }, { status: 400 });
    }
    data.name = name.value;
  }

  if (Object.prototype.hasOwnProperty.call(body, "bio")) {
    const bio = normalizeOptionalText(body.bio, MAX_BIO_LENGTH);
    if (!bio.valid) {
      return NextResponse.json({ error: "invalid_bio" }, { status: 400 });
    }
    data.bio = bio.value;
  }

  const hasPrimaryLanguages = Object.prototype.hasOwnProperty.call(body, "primaryLanguages");
  const hasNationality = Object.prototype.hasOwnProperty.call(body, "nationality");
  let initialDisplayLanguageCandidate: string | null | undefined;

  if (hasNationality) {
    const nationality = normalizeNationality(body.nationality);
    if (!nationality.valid) {
      return NextResponse.json({ error: "invalid_nationality" }, { status: 400 });
    }
    data.nationality = nationality.value;
    if (!hasPrimaryLanguages) {
      data.primaryLanguages = nationality.value ? [nationality.value] : [];
      initialDisplayLanguageCandidate = nationality.value;
    }
  }

  if (hasPrimaryLanguages) {
    const primaryLanguages = normalizeLanguageSelection(body.primaryLanguages);
    if (!primaryLanguages.valid) {
      return NextResponse.json({ error: "invalid_primary_languages" }, { status: 400 });
    }
    data.primaryLanguages = primaryLanguages.value;
    data.nationality = primaryLanguages.value[0] ?? null;
    initialDisplayLanguageCandidate = primaryLanguages.value[0] ?? null;
  }

  // 국적 (ISO 3166-1 alpha-2), edited on My page; independent of the languages.
  const hasNationalityCountry = Object.prototype.hasOwnProperty.call(body, "nationalityCountry");
  if (hasNationalityCountry) {
    if (body.nationalityCountry === null) {
      data.nationalityCountry = null;
    } else {
      const nationalityCountry = normalizeNationalityCountry(body.nationalityCountry);
      if (!nationalityCountry) {
        return NextResponse.json({ error: "invalid_nationality_country" }, { status: 400 });
      }
      data.nationalityCountry = nationalityCountry;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "interestLanguages")) {
    // [{ code, level }]; an empty list clears them. Overlap with the primary
    // languages is dropped when the profile is read.
    if (!Array.isArray(body.interestLanguages) || body.interestLanguages.length > MAX_INTEREST_LANGUAGES) {
      return NextResponse.json({ error: "invalid_interest_languages" }, { status: 400 });
    }
    const interestLanguages = sanitizeInterestLanguages(body.interestLanguages);
    if (interestLanguages.length !== body.interestLanguages.length) {
      return NextResponse.json({ error: "invalid_interest_languages" }, { status: 400 });
    }
    Object.assign(data, unzipInterestLanguages(interestLanguages));
  }

  if (Object.prototype.hasOwnProperty.call(body, "defaultConversationLanguages")) {
    const defaultConversationLanguages = normalizeLanguageSelection(body.defaultConversationLanguages);
    if (!defaultConversationLanguages.valid) {
      return NextResponse.json({ error: "invalid_default_conversation_languages" }, { status: 400 });
    }
    data.defaultConversationLanguages = defaultConversationLanguages.value;
  }

  // Gender and birth date are set once and then locked (owner decision
  // 2026-11-19): a request may fill an empty one, or repeat the stored value,
  // but never change or clear it.
  // Height too (owner, 2026-11-25).
  const touchesLockedFields = Object.prototype.hasOwnProperty.call(body, "birthDate")
    || Object.prototype.hasOwnProperty.call(body, "gender")
    || Object.prototype.hasOwnProperty.call(body, "heightCm");
  const lockedFields = touchesLockedFields
    ? await prisma.user.findUnique({ where: { id: userId }, select: { gender: true, birthDate: true, heightCm: true } })
    : null;

  if (Object.prototype.hasOwnProperty.call(body, "birthDate")) {
    const storedBirthDate = lockedFields?.birthDate ?? null;
    if (body.birthDate === null) {
      if (storedBirthDate) {
        return NextResponse.json({ error: "birth_date_locked" }, { status: 409 });
      }
    } else {
      const birthDate = parseBirthDate(body.birthDate);
      if (!birthDate) {
        return NextResponse.json({ error: "invalid_birth_date" }, { status: 400 });
      }
      const birthDateParts = {
        year: birthDate.getUTCFullYear(),
        month: birthDate.getUTCMonth() + 1,
        day: birthDate.getUTCDate(),
      };
      if (storedBirthDate) {
        if (storedBirthDate.getTime() !== birthDate.getTime()) {
          return NextResponse.json({ error: "birth_date_locked" }, { status: 409 });
        }
      } else {
        if (!isOldEnoughForSignup(birthDateParts)) {
          return NextResponse.json({ error: "minimum_age_required" }, { status: 400 });
        }
        data.birthDate = birthDate;
      }
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "gender")) {
    const storedGender = lockedFields?.gender ?? null;
    if (body.gender === null) {
      if (storedGender) {
        return NextResponse.json({ error: "gender_locked" }, { status: 409 });
      }
    } else if (!isProfileGender(body.gender)) {
      return NextResponse.json({ error: "invalid_gender" }, { status: 400 });
    } else if (storedGender && storedGender !== body.gender) {
      return NextResponse.json({ error: "gender_locked" }, { status: 409 });
    } else if (!storedGender) {
      data.gender = body.gender;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "heightCm")) {
    // In cm. Set once, then locked like the birth date (owner, 2026-11-25):
    // an empty one may be filled, the stored one repeated, never changed or cleared.
    const storedHeightCm = lockedFields?.heightCm ?? null;
    if (body.heightCm === null) {
      if (storedHeightCm !== null) {
        return NextResponse.json({ error: "height_locked" }, { status: 409 });
      }
    } else {
      const heightCm = normalizeHeightCm(body.heightCm);
      if (heightCm === null) {
        return NextResponse.json({ error: "invalid_height" }, { status: 400 });
      }
      if (storedHeightCm !== null && storedHeightCm !== heightCm) {
        return NextResponse.json({ error: "height_locked" }, { status: 409 });
      }
      if (storedHeightCm === null) data.heightCm = heightCm;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "socialLinks")) {
    // Own SNS handles shown as icons (owner, 2026-12-08); an empty field clears that one.
    const parsed = parseSocialLinksInput(body.socialLinks);
    if (!parsed.ok) {
      return NextResponse.json({ error: "invalid_social_links", platform: parsed.platform }, { status: 400 });
    }
    data.socialLinks = hasSocialLinks(parsed.links) ? parsed.links : Prisma.DbNull;
  }

  if (Object.prototype.hasOwnProperty.call(body, "blockMaleDms")) {
    if (typeof body.blockMaleDms !== "boolean") {
      return NextResponse.json({ error: "invalid_block_male_dms" }, { status: 400 });
    }
    data.blockMaleDms = body.blockMaleDms;
  }

  if (Object.prototype.hasOwnProperty.call(body, "exploreHidden")) {
    if (typeof body.exploreHidden !== "boolean") {
      return NextResponse.json({ error: "invalid_explore_hidden" }, { status: 400 });
    }
    data.exploreHidden = body.exploreHidden;
  }

  if (Object.prototype.hasOwnProperty.call(body, "discoverySource")) {
    if (body.discoverySource === null) {
      data.discoverySource = null;
    } else if (!isDiscoverySource(body.discoverySource)) {
      return NextResponse.json({ error: "invalid_discovery_source" }, { status: 400 });
    } else {
      data.discoverySource = body.discoverySource;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "usagePurpose")) {
    if (body.usagePurpose === null) {
      data.usagePurpose = null;
    } else if (!isUsagePurpose(body.usagePurpose)) {
      return NextResponse.json({ error: "invalid_usage_purpose" }, { status: 400 });
    } else {
      data.usagePurpose = body.usagePurpose;
      // Sent once, from onboarding: start the speech split where this kind of
      // user needs it. They can still change it in the room settings.
      Object.assign(data, resolveUsagePurposeSegmentationDefaults(body.usagePurpose));
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "usagePurposeNote")) {
    data.usagePurposeNote = normalizeUsagePurposeNote(body.usagePurposeNote);
  }

  if (Object.prototype.hasOwnProperty.call(body, "imageCropScale")) {
    const imageCropScale = normalizeCropValue(
      body.imageCropScale,
      PROFILE_IMAGE_MIN_SCALE,
      PROFILE_IMAGE_MAX_SCALE,
    );
    if (!imageCropScale.valid) {
      return NextResponse.json({ error: "invalid_image_crop" }, { status: 400 });
    }
    data.imageCropScale = imageCropScale.value;
  }

  if (Object.prototype.hasOwnProperty.call(body, "imageCropX")) {
    const imageCropX = normalizeCropValue(body.imageCropX, -1, 1);
    if (!imageCropX.valid) {
      return NextResponse.json({ error: "invalid_image_crop" }, { status: 400 });
    }
    data.imageCropX = imageCropX.value;
  }

  if (Object.prototype.hasOwnProperty.call(body, "imageCropY")) {
    const imageCropY = normalizeCropValue(body.imageCropY, -1, 1);
    if (!imageCropY.valid) {
      return NextResponse.json({ error: "invalid_image_crop" }, { status: 400 });
    }
    data.imageCropY = imageCropY.value;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "no_fields_to_update" }, { status: 400 });
  }

  // OAuth users receive their primary languages during the post-login
  // onboarding PATCH rather than the email signup request. Initialize the
  // display preference only when it has never been chosen, so later profile
  // edits do not overwrite an explicit display-language choice.
  let shouldRefreshWelcomeMessage = false;
  if (initialDisplayLanguageCandidate !== undefined || data.defaultConversationLanguages) {
    const existingPreference = await prisma.user.findUnique({
      where: { id: userId },
      select: { defaultDisplayLanguage: true, defaultConversationLanguages: true, nationalityCountry: true },
    });
    if (existingPreference?.defaultDisplayLanguage === null && initialDisplayLanguageCandidate !== undefined) {
      data.defaultDisplayLanguage = initialDisplayLanguageCandidate;
    }
    // Onboarding asks only the language; 국적 starts as that language's
    // country. Set once (while empty) so later language edits keep it.
    if (
      existingPreference?.nationalityCountry === null
      && !hasNationalityCountry
      && initialDisplayLanguageCandidate
    ) {
      data.nationalityCountry = defaultNationalityForLanguage(initialDisplayLanguageCandidate);
    }
    // OAuth signup (events.createUser in auth-options.ts) starts Royce's
    // welcome message before this route ever runs, using a hardcoded "en"
    // locale because the language picked in the pre-login onboarding screen
    // only reaches the server here, via this same reconciliation PATCH. The
    // very first time this account gets a real defaultConversationLanguages
    // value, redo the welcome message so its translation matches what was
    // actually picked instead of staying stuck on the OAuth-time default.
    // Scoped to the empty -> non-empty transition so later language changes
    // from settings never resend it.
    if ((existingPreference?.defaultConversationLanguages?.length ?? 0) === 0) {
      shouldRefreshWelcomeMessage = true;
    }
  }

  try {
    const { profile: updated, versionId } = await updateProfileWithBio(userId, data.bio, tx => tx.user.update({
      where: { id: userId }, data, select: userProfileSelect,
    }));
    if (versionId) after(() => runBioVersion(versionId));
    const privateFields = await prisma.user.findUnique({
      where: { id: userId },
      select: { birthDate: true, blockMaleDms: true, exploreHidden: true },
    });

    // Google and Apple sign-ups: the welcome may still be on its way.
    if (shouldRefreshWelcomeMessage) await waitForSignupWelcomeOnboarding(userId);
    if (shouldRefreshWelcomeMessage && data.defaultConversationLanguages?.length) {
      // The rooms made at sign-up were made before these languages were known.
      try {
        await adoptFirstConversationLanguagesForUser({
          userId,
          languages: data.defaultConversationLanguages,
          displayLanguage: typeof data.defaultDisplayLanguage === "string" ? data.defaultDisplayLanguage : null,
        });
      } catch (error) {
        console.error("[signup-welcome] first languages not applied to sign-up rooms", error instanceof Error ? error.name : "unknown");
      }
    }
    if (shouldRefreshWelcomeMessage) {
      try {
        await ensureSignupWelcomeOnboarding({
          userId,
          locale: data.defaultConversationLanguages?.[0] ?? data.primaryLanguages?.[0] ?? undefined,
        });
      } catch (error) {
        console.error("[signup-welcome] profile-triggered onboarding refresh failed", error);
      }
    }

    return profileResponse({
      ...serializeUserProfile(updated),
      bio: await getPublishedBioText(userId, updated.bio),
      bioDraft: updated.bio,
      birthDate: serializePrivateBirthDate(privateFields?.birthDate),
      blockMaleDms: privateFields?.blockMaleDms === true,
      exploreHidden: privateFields?.exploreHidden === true,
    });
  } catch (error) {
    if (isHandleUniqueViolation(error)) {
      return NextResponse.json({ error: "handle_taken" }, { status: 409 });
    }
    return NextResponse.json({ error: "profile_save_failed" }, { status: 500 });
  }
}
