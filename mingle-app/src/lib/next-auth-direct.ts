import type { NextAuthOptions } from "next-auth";
import NextAuth from "next-auth/next";

/**
 * Runs one NextAuth action from our own code, with exactly the cookies we give it.
 *
 * NextAuth's route handler reads the cookies of the incoming request by itself,
 * so a route cannot hand it others. Two places need to: starting OAuth on the
 * server (the CSRF token and its cookie are made in the same request) and
 * finishing it when the browser lost the OAuth cookies on the way.
 * NextAuth's `(req, res, options)` form takes a plain request, so it is called
 * with one and a small response that only records what NextAuth sets.
 */

export type NextAuthActionRequest = {
  action: "csrf" | "signin" | "callback";
  provider?: string;
  method: "GET" | "POST";
  query?: Record<string, string>;
  body?: Record<string, string>;
  cookies: Record<string, string>;
  headers?: Record<string, string>;
};

export type NextAuthActionResult = {
  status: number;
  /** Where NextAuth sends the browser: a redirect, or the `url` of its JSON answer. */
  location: string | null;
  /** `Set-Cookie` header values, in order. */
  setCookies: string[];
  body: unknown;
};

type NodeStyleNextAuth = (req: unknown, res: unknown, options: NextAuthOptions) => Promise<unknown>;

export async function runNextAuthAction(
  options: NextAuthOptions,
  request: NextAuthActionRequest,
): Promise<NextAuthActionResult> {
  const headers = new Map<string, unknown>();
  let status = 200;
  let body: unknown = null;
  const res = {
    status(code: number) {
      status = code;
      return res;
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    setHeader(name: string, value: unknown) {
      headers.set(name.toLowerCase(), value);
      return res;
    },
    end() {
      return res;
    },
    json(value: unknown) {
      body = value;
      return res;
    },
    send(value: unknown) {
      body = value;
      return res;
    },
  };

  await (NextAuth as unknown as NodeStyleNextAuth)(
    {
      method: request.method,
      query: {
        ...(request.query ?? {}),
        nextauth: request.provider ? [request.action, request.provider] : [request.action],
      },
      cookies: request.cookies,
      headers: request.headers ?? {},
      body: request.body,
    },
    res,
    options,
  );

  const rawSetCookie = headers.get("set-cookie");
  const location = headers.get("location");
  const jsonUrl = (body as { url?: unknown } | null)?.url;
  return {
    status,
    location: typeof location === "string" && location
      ? location
      : typeof jsonUrl === "string" && jsonUrl ? jsonUrl : null,
    setCookies: (Array.isArray(rawSetCookie) ? rawSetCookie : rawSetCookie ? [rawSetCookie] : [])
      .filter((value): value is string => typeof value === "string"),
    body,
  };
}

/** The name and decoded value of each `Set-Cookie` header; a cookie being removed is left out. */
export function readSetCookiePairs(setCookies: readonly string[]): Record<string, string> {
  const pairs: Record<string, string> = {};
  for (const header of setCookies) {
    const [pair, ...attributes] = header.split(";");
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    const name = pair.slice(0, separator).trim();
    const rawValue = pair.slice(separator + 1).trim();
    if (!name) continue;
    if (!rawValue || attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute))) {
      delete pairs[name];
      continue;
    }
    try {
      pairs[name] = decodeURIComponent(rawValue);
    } catch {
      pairs[name] = rawValue;
    }
  }
  return pairs;
}

/** The `error=` of a NextAuth redirect to its own sign-in or error page, or null for any other address. */
export function readNextAuthRedirectError(location: string | null): string | null {
  if (!location) return null;
  try {
    const parsed = new URL(location, "https://mingle.local");
    if (!/\/api\/auth\/(signin|error)$/.test(parsed.pathname)) return null;
    return (parsed.searchParams.get("error") || "").trim() || "unknown";
  } catch {
    return null;
  }
}
