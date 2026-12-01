import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getAuthOptions } from "@/lib/auth-options";
import { recordInstallSource } from "@/server/install-source";

export const runtime = "nodejs";

/** The Play install referrer the app shell got after install (@/lib/install-source), sent once after sign-in. */
export async function POST(request: Request) {
  const session = await getServerSession(getAuthOptions());
  const userId = typeof session?.user?.id === "string" ? session.user.id.trim() : "";
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const result = await recordInstallSource(userId, body);
  if (result === "invalid") return NextResponse.json({ error: "invalid" }, { status: 400 });
  return NextResponse.json({ ok: true, result });
}
