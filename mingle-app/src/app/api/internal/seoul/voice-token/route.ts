import type { NextRequest } from "next/server";
import { postSeoulVoiceTokenResponse } from "@/server/api/controllers/shared/seoul-controller";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return postSeoulVoiceTokenResponse(request);
}
