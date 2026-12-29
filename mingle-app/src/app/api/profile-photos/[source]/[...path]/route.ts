import { NextResponse } from "next/server";
import { googlePhotoUrl, isProfilePhotoPath, isProfilePhotoSource } from "@/lib/profile-photo-route";
import { getProfileImage } from "@/server/profile-image-storage";

export const runtime = "nodejs";

const GOOGLE_TIMEOUT_MS = 8_000;
const MAX_BYTES = 12 * 1024 * 1024;
const IMAGE_TYPE = /^image\/(?:jpeg|png|webp|gif)$/;

type Photo = { body: Uint8Array; contentType: string };

async function getGooglePhoto(path: string): Promise<Photo | null> {
  const response = await fetch(googlePhotoUrl(path), {
    redirect: "error",
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });
  if (response.status === 404 || response.status === 403) return null;
  if (!response.ok) throw new Error(`google_photo_${response.status}`);
  return {
    body: new Uint8Array(await response.arrayBuffer()),
    contentType: (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase(),
  };
}

function unavailable(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * GET /api/profile-photos/<stored|google>/<path>: a profile photo from our own
 * address, for people whose network blocks the one it lives on (see
 * `@/lib/profile-photo-route`). The photos are public where they live, so there
 * is no sign-in here either; only paths of profile photos are answered.
 */
export async function GET(_request: Request, context: { params: Promise<{ source: string; path: string[] }> }) {
  const { source, path: segments } = await context.params;
  const path = segments.join("/");
  if (!isProfilePhotoSource(source) || !isProfilePhotoPath(source, path)) return unavailable("not_found", 404);

  let photo: Photo | null;
  try {
    photo = source === "stored" ? await getProfileImage(path) : await getGooglePhoto(path);
  } catch (error) {
    console.warn("[profile-photos] unavailable", { source, error: error instanceof Error ? error.name : "unknown" });
    return unavailable("photo_unavailable", 503);
  }
  if (!photo || !IMAGE_TYPE.test(photo.contentType) || photo.body.byteLength > MAX_BYTES) return unavailable("not_found", 404);

  return new NextResponse(new Uint8Array(photo.body), {
    headers: {
      "Content-Type": photo.contentType,
      // A stored photo never changes under its name; a Google one does when the account's photo is replaced.
      "Cache-Control": source === "stored" ? "public, max-age=31536000, immutable" : "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
