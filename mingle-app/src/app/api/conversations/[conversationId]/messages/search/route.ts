import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import { normalizeMessageSearchQuery } from "@/lib/message-search";
import { resolveOrCreateUserIdForRequest } from "@/lib/request-user-identity";
import { searchRoomMessages } from "@/server/message-search";

export const runtime = "nodejs";

/** `?q=`: the room's messages with these letters in the original or a translation, newest first. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  const session = await getServerSession(getAuthOptions());
  const { userId } = await resolveOrCreateUserIdForRequest({ request, session });
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const query = normalizeMessageSearchQuery(request.nextUrl.searchParams.get("q"));
  if (!query) return NextResponse.json({ hits: [] });
  const hits = await searchRoomMessages({ conversationId, userId, query });
  if (!hits) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ hits }, { headers: { "Cache-Control": "no-store" } });
}
