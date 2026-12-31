import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import { CONVERSATION_SEARCH_MIN_LENGTH } from "@/lib/conversation-search";
import { normalizeMessageSearchQuery } from "@/lib/message-search";
import { resolveOrCreateUserIdForRequest } from "@/lib/request-user-identity";
import { searchOwnRooms } from "@/server/conversation-search";

export const runtime = "nodejs";

/** `?q=`: the member's rooms with these letters in a message, or in the name or handle of somebody in them. */
export async function GET(request: NextRequest) {
  const session = await getServerSession(getAuthOptions());
  const { userId } = await resolveOrCreateUserIdForRequest({ request, session });
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const query = normalizeMessageSearchQuery(request.nextUrl.searchParams.get("q"));
  if (!query || Array.from(query).length < CONVERSATION_SEARCH_MIN_LENGTH) return NextResponse.json({ people: [], hits: [] });
  const found = await searchOwnRooms({ userId, query });
  if (!found) return NextResponse.json({ error: "superseded" }, { status: 409 });
  return NextResponse.json(found, { headers: { "Cache-Control": "no-store" } });
}
