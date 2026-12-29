import { randomBytes } from "node:crypto";
import type { NextAuthOptions } from "next-auth";
import type { Adapter, AdapterUser } from "next-auth/adapters";
import AppleProvider from "next-auth/providers/apple";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { resolveAppleOAuthCredentials, type AppleOAuthCredentials } from "@/lib/apple-oauth";
import { verifyPassword } from "@/lib/email-password-auth";
import { verifyNativeAuthBridgeToken } from "@/lib/native-auth-bridge";
import { decodeSessionTokenWithDiagnostics, summarizeAuthLogMeta } from "@/lib/auth-log-diagnostics";
import { prisma } from "@/lib/prisma";
import { createWithDefaultHandle } from "@/lib/handles";
import { startSignupWelcomeOnboarding } from "@/lib/signup-welcome-onboarding";
import { NEW_REGISTERED_USER_TRANSLATION_MODEL } from "@/lib/translation-models";
import { hashPhoneE164, isReviewPhoneNumber, verifyPhoneSignIn } from "@/server/phone-verification";
import { identityMethodForProvider } from "@/server/identity/keys";
import { isIdentityBlocked, noteDevice, readDeviceHeader, recordIdentityLink, recordSignIn, resolveMergedUser, touchDevice, type DeviceHeader } from "@/server/identity/links";
import { noteUserSeen } from "@/server/user-presence";
import { findPhoneOwnerId, signInDeviceAccountWithNewPhone } from "@/server/identity/phone-claim";
import { CLIENT_PLATFORM_HEADER, DEVICE_ID_HEADER, DEVICE_KIND_HEADER } from "@/lib/native-device-identity";

function normalizeEmail(rawValue: unknown): string | null {
  if (typeof rawValue !== "string") return null;
  const normalized = rawValue.trim().toLowerCase();
  return normalized || null;
}

function normalizeName(rawValue: unknown): string | null {
  if (typeof rawValue !== "string") return null;
  const normalized = rawValue.trim();
  return normalized ? normalized.slice(0, 128) : null;
}

function normalizeUserId(rawValue: unknown): string | null {
  if (typeof rawValue !== "string") return null;
  const normalized = rawValue.trim();
  if (!normalized) return null;
  return normalized.slice(0, 128);
}

function isFeatureEnabled(rawValue: string | undefined, defaultValue: boolean): boolean {
  if (typeof rawValue !== "string") return defaultValue;
  const normalized = rawValue.trim().toLowerCase();
  if (!normalized) return defaultValue;
  if (["0", "false", "off", "no", "n"].includes(normalized)) return false;
  if (["1", "true", "on", "yes", "y"].includes(normalized)) return true;
  return defaultValue;
}

async function upsertUserForCredentialsSignIn(args: {
  idHint?: string | null;
  email?: string | null;
  name?: string | null;
  externalUserIdHint?: string | null;
}) {
  const idHint = normalizeUserId(args.idHint);
  const normalizedEmail = normalizeEmail(args.email);
  const normalizedName = normalizeName(args.name);
  const normalizedExternalUserId = normalizeUserId(args.externalUserIdHint);
  const now = new Date();
  const select = {
    id: true,
    name: true,
    email: true,
    externalUserId: true,
  } as const;

  if (idHint) {
    return createWithDefaultHandle(
      { id: idHint, name: normalizedName, email: normalizedEmail },
      (handle) => prisma.user.upsert({
        where: { id: idHint },
        create: {
          id: idHint,
          email: normalizedEmail ?? undefined,
          name: normalizedName ?? "HashChat User",
          handle,
          externalUserId: normalizedExternalUserId ?? idHint,
          firstSeenAt: now,
          lastSeenAt: now,
          translationModel: NEW_REGISTERED_USER_TRANSLATION_MODEL,
        },
        update: {
          email: normalizedEmail ?? undefined,
          lastSeenAt: now,
        },
        select,
      }),
    );
  }

  if (normalizedEmail) {
    return createWithDefaultHandle(
      { name: normalizedName, email: normalizedEmail },
      (handle) => prisma.user.upsert({
        where: { email: normalizedEmail },
        create: {
          email: normalizedEmail,
          name: normalizedName ?? "HashChat User",
          handle,
          externalUserId: normalizedExternalUserId ?? undefined,
          firstSeenAt: now,
          lastSeenAt: now,
          translationModel: NEW_REGISTERED_USER_TRANSLATION_MODEL,
        },
        update: {
          lastSeenAt: now,
        },
        select,
      }),
    );
  }

  return createWithDefaultHandle(
    { id: normalizedExternalUserId, name: normalizedName },
    (handle) => prisma.user.create({
      data: {
        name: normalizedName ?? "HashChat User",
        handle,
        externalUserId: normalizedExternalUserId ?? undefined,
        firstSeenAt: now,
        lastSeenAt: now,
        translationModel: NEW_REGISTERED_USER_TRANSLATION_MODEL,
      },
      select,
    }),
  );
}

/**
 * Signs in the account that owns a proven phone number, or creates one. The
 * owner is the account whose own number it is, or one it was attached to as
 * an extra number (docs/one-account-per-person.md). A deleted account still
 * holding the number gives it up first, so the number starts a fresh account
 * (as a new OAuth sign-in would). Null when a permanent ban closed the number.
 */
export async function findOrCreateUserForPhoneSignIn(phoneE164: string, deviceHeader: DeviceHeader | null = null) {
  const now = new Date();
  const select = { id: true, name: true, email: true, externalUserId: true, isDeleted: true } as const;
  if (await isIdentityBlocked("phone", phoneE164)) return null;
  // The phone it is done on: a banned device is refused, and a number nobody
  // has signs in the account this device already has (section 5, 1-1).
  const device = await noteDevice(deviceHeader);
  if (device?.blocked) return null;
  const context = { device };
  let ownerId = await findPhoneOwnerId(phoneE164);
  if (!ownerId) {
    ownerId = await signInDeviceAccountWithNewPhone({ phoneE164, reviewNumber: isReviewPhoneNumber(phoneE164), context });
  }
  if (ownerId) {
    const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { ...select, phoneE164: true } });
    if (owner) {
      await prisma.user.update({
        where: { id: owner.id },
        data: owner.phoneE164 === phoneE164 ? { lastSeenAt: now, phoneVerifiedAt: now } : { lastSeenAt: now },
      }).catch(() => null);
      await touchDevice(owner.id, deviceHeader);
      await recordIdentityLink({ userId: owner.id, method: "phone", rawKey: phoneE164, event: "sign_in", context });
      return owner;
    }
  }
  const existing = await prisma.user.findUnique({ where: { phoneE164 }, select });
  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { phoneE164: null, phoneHash: null, phoneVerifiedAt: null } });
  }
  // No name or email yet: "user" is the first handle tried, then "user_" with
  // a random suffix (a fixed seed gave every new number the same handle).
  return createWithDefaultHandle(
    { name: "user", id: randomBytes(6).toString("hex") },
    (handle) => prisma.user.create({
      data: {
        name: "HashChat User",
        handle,
        phoneE164,
        phoneHash: hashPhoneE164(phoneE164),
        phoneVerifiedAt: now,
        firstSeenAt: now,
        lastSeenAt: now,
        translationModel: NEW_REGISTERED_USER_TRANSLATION_MODEL,
      },
      select,
    }),
  ).then(async (created) => {
    await touchDevice(created.id, deviceHeader);
    await recordIdentityLink({ userId: created.id, method: "phone", rawKey: phoneE164, event: "sign_up", context });
    return created;
  });
}

const APPLE_OAUTH_SECRET_REFRESH_SKEW_MS = 5 * 60 * 1000;
const APPLE_PROVIDER_WHITE_LOGO = "data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%274%2032%20376.4%20449.4%27%3E%3Cpath%20fill%3D%27%23ffffff%27%20d%3D%27M318.7%20268.7c-.2-36.7%2016.4-64.4%2050-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3%2020.7-88.5%2020.7-15%200-49.4-19.7-76.4-19.7C63.3%20141.2%204%20184.8%204%20273.5q0%2039.3%2014.4%2081.2c12.8%2036.7%2059%20126.7%20107.2%20125.2%2025.2-.6%2043-17.9%2075.8-17.9%2031.8%200%2048.3%2017.9%2076.4%2017.9%2048.6-.7%2090.4-82.5%20102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4%2024.8-61.9%2024-72.5a106%20106%200%200%200-67.9%2034.9%2095.7%2095.7%200%200%200-25.6%2071.9c26.1%202%2049.9-11.4%2069.5-34.3z%27%2F%3E%3C%2Fsvg%3E";

type AppleOAuthCredentialsCache = {
  credentials: AppleOAuthCredentials | null;
  expiresAtEpochMs: number | null;
  resolvedAtEpochMs: number;
};

const appleOAuthCredentialsCache: AppleOAuthCredentialsCache = {
  credentials: null,
  expiresAtEpochMs: null,
  resolvedAtEpochMs: 0,
};

function parseAppleSecretExpirationEpochMs(secret: string): number | null {
  const segments = secret.split(".");
  if (segments.length < 2) return null;

  const payloadSegment = segments[1];
  const base64 = payloadSegment
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(payloadSegment.length / 4) * 4, "=");
  try {
    const decoded = JSON.parse(Buffer.from(base64, "base64").toString("utf8")) as Record<string, unknown>;
    const exp = decoded.exp;
    if (typeof exp !== "number" || !Number.isFinite(exp) || exp <= 0) return null;
    return Math.floor(exp) * 1000;
  } catch {
    return null;
  }
}

function shouldRefreshAppleCredentials(nowEpochMs: number): boolean {
  if (!appleOAuthCredentialsCache.resolvedAtEpochMs) return true;
  if (!appleOAuthCredentialsCache.credentials) return true;
  if (appleOAuthCredentialsCache.credentials.source === "static_secret") return false;

  const expiresAtEpochMs = appleOAuthCredentialsCache.expiresAtEpochMs;
  if (!expiresAtEpochMs) return true;

  return nowEpochMs >= (expiresAtEpochMs - APPLE_OAUTH_SECRET_REFRESH_SKEW_MS);
}

function resolveAppleOAuthCredentialsWithRefresh(): AppleOAuthCredentials | null {
  const nowEpochMs = Date.now();
  if (!shouldRefreshAppleCredentials(nowEpochMs)) {
    return appleOAuthCredentialsCache.credentials;
  }

  try {
    const credentials = resolveAppleOAuthCredentials();
    const expiresAtEpochMs = credentials?.source === "generated_secret"
      ? parseAppleSecretExpirationEpochMs(credentials.clientSecret)
      : null;

    appleOAuthCredentialsCache.credentials = credentials;
    appleOAuthCredentialsCache.expiresAtEpochMs = expiresAtEpochMs;
    appleOAuthCredentialsCache.resolvedAtEpochMs = nowEpochMs;

    if (credentials?.source === "generated_secret" && !expiresAtEpochMs) {
      console.warn("[auth-options] unable to parse Apple client secret expiration; refreshing per request.");
    }

    return credentials;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[auth-options] failed to configure Apple OAuth: ${message}`);
    appleOAuthCredentialsCache.credentials = null;
    appleOAuthCredentialsCache.expiresAtEpochMs = null;
    appleOAuthCredentialsCache.resolvedAtEpochMs = nowEpochMs;
    return null;
  }
}

const googleClientId = process.env.AUTH_GOOGLE_ID;
const googleClientSecret = process.env.AUTH_GOOGLE_SECRET;
const allowEmailAccountLinking = isFeatureEnabled(process.env.AUTH_ALLOW_EMAIL_ACCOUNT_LINKING, true);
const authDebugEnabled = isFeatureEnabled(process.env.AUTH_DEBUG, process.env.NODE_ENV !== "production");

function buildProviders(): NextAuthOptions["providers"] {
  const providers: NextAuthOptions["providers"] = [
    CredentialsProvider({
      id: "email-password",
      name: "Email Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email);
        const password = typeof credentials?.password === "string" ? credentials.password : "";
        if (!email || !password) return null;

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            name: true,
            email: true,
            externalUserId: true,
            passwordHash: true,
          },
        });
        if (!user?.passwordHash) return null;

        const isPasswordValid = verifyPassword(password, user.passwordHash);
        if (!isPasswordValid) return null;

        await prisma.user.update({
          where: { id: user.id },
          data: {
            lastSeenAt: new Date(),
          },
        }).catch(() => {
          // no-op
        });

        return {
          id: user.id,
          name: user.name || "HashChat User",
          email: user.email || email,
          externalUserId: user.externalUserId || null,
        };
      },
    }),
    CredentialsProvider({
      id: "phone-code",
      name: "Phone",
      credentials: {
        phone: { label: "Phone", type: "tel" },
        code: { label: "Code", type: "text" },
      },
      async authorize(credentials) {
        const phoneE164 = await verifyPhoneSignIn(credentials?.phone, credentials?.code);
        if (!phoneE164) return null;
        // The app sends its device value with the code (a browser sends none).
        const fields = (credentials ?? {}) as Record<string, string | undefined>;
        const deviceHeader = readDeviceHeader({
          get: (name) => (name === DEVICE_ID_HEADER ? fields.deviceId : name === DEVICE_KIND_HEADER ? fields.deviceKind : name === CLIENT_PLATFORM_HEADER ? fields.devicePlatform : null) ?? null,
        });
        const user = await findOrCreateUserForPhoneSignIn(phoneE164, deviceHeader);
        if (!user) return null;
        return {
          id: user.id,
          name: user.name || "HashChat User",
          email: user.email || "",
          externalUserId: user.externalUserId || null,
        };
      },
    }),
    CredentialsProvider({
      id: "native-bridge",
      name: "Native Bridge",
      credentials: {
        token: { label: "Token", type: "text" },
      },
      async authorize(credentials) {
        const token = credentials?.token?.trim();
        if (!token) return null;
        const payload = verifyNativeAuthBridgeToken(token);
        if (!payload) return null;

        // The id may be an empty account that was folded into another one: sign that one in.
        const merged = await resolveMergedUser(payload.sub).catch(() => null);
        if (merged) {
          return {
            id: merged.id,
            name: merged.name || "HashChat User",
            email: merged.email || "",
            externalUserId: merged.externalUserId || null,
          };
        }

        const user = await upsertUserForCredentialsSignIn({
          idHint: payload.sub,
          email: payload.email,
          name: payload.name,
          externalUserIdHint: payload.sub,
        });

        return {
          id: user.id,
          name: user.name || "HashChat User",
          email: user.email || "",
          externalUserId: user.externalUserId || null,
        };
      },
    }),
  ];

  const appleOAuthCredentials = resolveAppleOAuthCredentialsWithRefresh();
  if (appleOAuthCredentials) {
    providers.unshift(
      AppleProvider({
        clientId: appleOAuthCredentials.clientId,
        clientSecret: appleOAuthCredentials.clientSecret,
        allowDangerousEmailAccountLinking: allowEmailAccountLinking,
        style: {
          logo: APPLE_PROVIDER_WHITE_LOGO,
          logoDark: APPLE_PROVIDER_WHITE_LOGO,
          bg: "#000000",
          text: "#ffffff",
          bgDark: "#000000",
          textDark: "#ffffff",
        },
      }),
    );
  }

  if (googleClientId && googleClientSecret) {
    providers.unshift(
      GoogleProvider({
        clientId: googleClientId,
        clientSecret: googleClientSecret,
        allowDangerousEmailAccountLinking: allowEmailAccountLinking,
        authorization: {
          params: {
            prompt: "select_account",
          },
        },
      }),
    );
  }

  return providers;
}

export function isAppleOAuthConfigured(): boolean {
  return Boolean(resolveAppleOAuthCredentialsWithRefresh());
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(googleClientId && googleClientSecret);
}

const authBaseUrl = (
  process.env.NEXTAUTH_URL
  || process.env.AUTH_URL
  || process.env.NEXT_PUBLIC_SITE_URL
  || ""
).trim();
// Keep authenticated users signed in until they explicitly sign out.
// The long-lived JWT is still removed immediately by NextAuth signOut.
const AUTH_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 365 * 100;
const useSecureOauthCookies = authBaseUrl.startsWith("https://");
const oauthCookiePrefix = useSecureOauthCookies ? "__Secure-" : "";

type OAuthCookieSameSite = "lax" | "none";

function buildOAuthCookies(sameSite: OAuthCookieSameSite) {
  const oauthTransientCookieOptions = {
    httpOnly: true,
    sameSite,
    path: "/",
    secure: useSecureOauthCookies,
    maxAge: 60 * 15,
  } as const;

  return {
    callbackUrl: {
      name: `${oauthCookiePrefix}next-auth.callback-url`,
      options: oauthTransientCookieOptions,
    },
    pkceCodeVerifier: {
      name: `${oauthCookiePrefix}next-auth.pkce.code_verifier`,
      options: oauthTransientCookieOptions,
    },
    state: {
      name: `${oauthCookiePrefix}next-auth.state`,
      options: oauthTransientCookieOptions,
    },
    nonce: {
      name: `${oauthCookiePrefix}next-auth.nonce`,
      options: oauthTransientCookieOptions,
    },
  };
}

function createNextAuthAdapter(): Adapter {
  const adapter = PrismaAdapter(prisma) as Adapter;
  return {
    ...adapter,
    createUser: async (data: Omit<AdapterUser, "id">) => {
      const user = await createWithDefaultHandle(
        { name: data.name, email: data.email },
        (handle) => prisma.user.create({
          data: {
            ...data,
            handle,
            translationModel: NEW_REGISTERED_USER_TRANSLATION_MODEL,
          },
        }),
      );
      return user as unknown as AdapterUser;
    },
  };
}

const authOptionsBase: Omit<NextAuthOptions, "providers"> = {
  adapter: createNextAuthAdapter(),
  debug: authDebugEnabled,
  logger: {
    error(code, metadata) {
      console.error(`[nextauth:error] code=${String(code)} ${summarizeAuthLogMeta(metadata)}`);
    },
    warn(code) {
      console.warn(`[nextauth:warn] code=${String(code)}`);
    },
    debug(code, metadata) {
      if (!authDebugEnabled) return;
      console.info(`[nextauth:debug] code=${String(code)} ${summarizeAuthLogMeta(metadata)}`);
    },
  },
  session: {
    // Keep JWT session strategy because native credential bridge sign-in relies on it.
    strategy: "jwt",
    maxAge: AUTH_SESSION_MAX_AGE_SECONDS,
  },
  jwt: {
    // session.maxAge only sets the cookie lifetime. The JWT's own `exp` comes from jwt.maxAge,
    // which NextAuth defaults to 30 days, so sign-in tokens expired while the cookie lived on
    // and users were silently signed out. Keep both in step.
    maxAge: AUTH_SESSION_MAX_AGE_SECONDS,
    // Same decode as NextAuth's default; it only adds a log line when a session token is rejected.
    decode: decodeSessionTokenWithDiagnostics,
  },
  // Google returns to this app with a top-level GET, so Lax is sufficient and
  // avoids relying on cross-site cookie behavior in iOS ASWebAuthenticationSession.
  // Apple uses form_post, so getAuthOptions("apple") swaps these cookies to None.
  cookies: buildOAuthCookies("lax"),
  events: {
    async createUser({ user }) {
      const userId = normalizeUserId(user?.id);
      if (!userId) return;

      startSignupWelcomeOnboarding({ userId, locale: "en" });
    },
    async signIn({ user, account, isNewUser }) {
      const userId = normalizeUserId(user?.id);
      if (!userId) return;

      const now = new Date();
      const email = normalizeEmail(user?.email);
      const name = normalizeName(user?.name);
      // One account per person: note which sign-in method this account was seen with.
      void recordSignIn({
        userId,
        provider: account?.provider,
        providerAccountId: account?.providerAccountId,
        email,
        isNewUser,
      }).catch(() => undefined);
      await createWithDefaultHandle(
        { id: userId, name, email },
        (handle) => prisma.user.upsert({
          where: { id: userId },
          create: {
            id: userId,
            email: email ?? undefined,
            name: name ?? "HashChat User",
            handle,
            externalUserId: userId,
            firstSeenAt: now,
            lastSeenAt: now,
            translationModel: NEW_REGISTERED_USER_TRANSLATION_MODEL,
          },
          update: {
            email: email ?? undefined,
            lastSeenAt: now,
            isActive: true,
            deactivatedAt: null,
          },
        }),
      );
    },
  },
  callbacks: {
    async signIn({ user, account }) {
      const userId = normalizeUserId(user?.id);
      if (!userId) return true;

      // Permanent ban: the sign-in method or e-mail itself is closed, also for a brand-new account.
      const oauthMethod = identityMethodForProvider(account?.provider);
      try {
        if (oauthMethod && account?.providerAccountId && await isIdentityBlocked(oauthMethod, account.providerAccountId)) return false;
        const signInEmail = normalizeEmail(user?.email);
        if (signInEmail && await isIdentityBlocked("email", signInEmail)) return false;
      } catch {
        // The ban list could not be read: the account's own ban flag below still applies.
      }

      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          isDeleted: true,
          scheduledDeleteAt: true,
          withdrawnAt: true,
          bannedAt: true,
        },
      }).catch(() => null);

      if (!dbUser) return true;

      if (dbUser.bannedAt) return false;

      // Already dangled — deny login (next OAuth sign-in will create a fresh account
      // because Account records were deleted during dangling)
      if (dbUser.isDeleted) return false;

      const now = new Date();

      // Grace period has elapsed — dangle the account now and deny this login
      if (dbUser.scheduledDeleteAt && dbUser.scheduledDeleteAt <= now) {
        const garbageEmail = `__deleted_${userId}@mingle.internal`;
        try {
          await Promise.all([
            // Remove OAuth account links so next sign-in creates a fresh account
            prisma.account.deleteMany({ where: { userId } }),
            // Anonymize the user record
            prisma.user.update({
              where: { id: userId },
              data: {
                isDeleted: true,
                deletedAt: now,
                isActive: false,
                email: garbageEmail,
                passwordHash: null,
                externalUserId: null,
                withdrawnAt: null,
                scheduledDeleteAt: null,
              },
            }),
          ]);
        } catch {
          // Best-effort — deny login even if anonymization partially fails
        }
        return false;
      }

      // Within grace period — restore the account (cancel withdrawal)
      if (dbUser.scheduledDeleteAt && dbUser.scheduledDeleteAt > now) {
        await prisma.user.update({
          where: { id: userId },
          data: {
            isActive: true,
            deactivatedAt: null,
            withdrawnAt: null,
            scheduledDeleteAt: null,
          },
        }).catch(() => null);
      }

      return true;
    },
    async jwt({ token, user, trigger }) {
      if (user?.id) {
        token.sub = user.id;
      }
      // The app renews its session right after a phone check folded this
      // sign-in into another account (docs/one-account-per-person.md): from
      // here on the session is that account's. Also after a new name.
      if (trigger === "update" && typeof token.sub === "string" && token.sub.trim()) {
        const merged = await resolveMergedUser(token.sub.trim()).catch(() => null);
        if (merged) {
          token.sub = merged.id;
          token.email = normalizeEmail(merged.email) ?? undefined;
          token.name = normalizeName(merged.name) ?? "HashChat User";
          token.externalUserId = merged.externalUserId ?? undefined;
        } else {
          // Renewed after the name was typed in (@/lib/account-name-step).
          const named = await prisma.user.findUnique({ where: { id: token.sub.trim() }, select: { name: true } }).catch(() => null);
          token.name = normalizeName(named?.name) ?? token.name;
        }
      }
      if (typeof user?.email === "string") {
        token.email = normalizeEmail(user.email) ?? user.email;
      }
      if (typeof user?.name === "string") {
        token.name = normalizeName(user.name) ?? user.name;
      }
      const externalUserId = (user as { externalUserId?: unknown } | null)?.externalUserId;
      if (typeof externalUserId === "string" && externalUserId.trim()) {
        token.externalUserId = externalUserId.trim();
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        const sessionUser = session.user as typeof session.user & {
          id?: string;
          externalUserId?: string;
        };
        if (typeof token.sub === "string" && token.sub.trim()) {
          sessionUser.id = token.sub.trim();
          // Every signed-in request reads its session here: the member is in the app now.
          noteUserSeen(sessionUser.id);
        }
        sessionUser.name = sessionUser.name ?? token.name ?? "HashChat User";
        sessionUser.email = sessionUser.email ?? token.email ?? "";
        if (typeof token.externalUserId === "string" && token.externalUserId.trim()) {
          sessionUser.externalUserId = token.externalUserId.trim();
        }
      }
      return session;
    },
  },
};

export function getAuthOptions(oauthProvider?: string): NextAuthOptions {
  const useAppleFormPostCookies = oauthProvider?.trim().toLowerCase() === "apple";
  return {
    ...authOptionsBase,
    cookies: useAppleFormPostCookies ? buildOAuthCookies("none") : authOptionsBase.cookies,
    providers: buildProviders(),
  };
}
