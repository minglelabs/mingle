import { after, type NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import { resolveOrCreateUserIdForRequest } from "@/lib/request-user-identity";
import { fillNameTransliterations } from "@/server/name-transliteration";
import { READER_NAMES_MAX_IDS, readReaderNames } from "@/server/reader-names";

export const runtime = "nodejs";

/** `?ids=a,b&locale=ko`: how the viewer reads these people's names. Missing ones are written in the background for the next look. */
export async function GET(request: NextRequest) {
  const session = await getServerSession(getAuthOptions());
  const { userId } = await resolveOrCreateUserIdForRequest({ request, session });
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const ids = (request.nextUrl.searchParams.get("ids") ?? "").split(",").map((id) => id.trim()).filter((id) => id.length > 0 && id.length <= 64);
  const { language, names, missing } = await readReaderNames(userId, ids.slice(0, READER_NAMES_MAX_IDS), request.nextUrl.searchParams.get("locale") ?? "en");
  if (language && missing.length > 0) {
    after(async () => {
      // A batch at a time (fillNameTransliterations takes 20).
      for (let from = 0; from < missing.length; from += 20) {
        await fillNameTransliterations(missing.slice(from, from + 20), language).catch(() => 0);
      }
    });
  }
  return NextResponse.json({ language, names }, { headers: { "Cache-Control": "no-store" } });
}
