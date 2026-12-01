import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_REQUEST_HEADER } from "@/i18n/text-direction";
import {
  UNKNOWN_LANGUAGE_LOCALE,
  isSupportedLocale,
  resolveSupportedLocaleTag,
  type AppLocale,
} from "@/i18n/config";

export { resolveSupportedLocaleTag } from "@/i18n/config";

export function pickPreferredLocale(headerValue: string | null): AppLocale {
  if (!headerValue) {
    return UNKNOWN_LANGUAGE_LOCALE;
  }

  const languageTags = headerValue
    .split(",")
    .map((part) => part.split(";")[0]?.trim())
    .filter(Boolean);

  for (const tag of languageTags) {
    const resolved = resolveSupportedLocaleTag(tag);
    if (resolved) {
      return resolved;
    }
  }

  return UNKNOWN_LANGUAGE_LOCALE;
}

export function shouldBypassLocaleRedirect(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  const first = segments[0];
  // "s" is the public conversation-spectate link (see
  // conversation-share-link.ts) — same locale-less shape as "p" (profile
  // links): its own page resolves locale itself from the accept-language
  // header instead of a URL segment.
  // "i" is the invite ticket link (/i/{code}), locale-less the same way.
  return first === "admin" || first === "p" || first === "s" || first === "i" || first === ".well-known";
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Do not locale-redirect public/static files such as /og-image.png.
  if (/\.[^/]+$/.test(pathname) || shouldBypassLocaleRedirect(pathname)) {
    return NextResponse.next();
  }

  const segments = pathname.split("/").filter(Boolean);
  const first = segments[0];

  if (first) {
    const normalizedLocale = resolveSupportedLocaleTag(first);
    if (normalizedLocale) {
      if (isSupportedLocale(first) && first === normalizedLocale) {
        // Hand the route's locale to the root layout for `<html lang dir>`.
        const requestHeaders = new Headers(request.headers);
        requestHeaders.set(LOCALE_REQUEST_HEADER, normalizedLocale);
        return NextResponse.next({ request: { headers: requestHeaders } });
      }
      const url = request.nextUrl.clone();
      const restPath = segments.slice(1).join("/");
      url.pathname = `/${normalizedLocale}${restPath ? `/${restPath}` : ""}`;
      return NextResponse.redirect(url);
    }
  }

  const locale = pickPreferredLocale(request.headers.get("accept-language"));
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;

  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\..*).*)"],
};
