import type { NextRequest } from "next/server";
import { postSeoulNpcTtsResponse } from "@/server/api/controllers/shared/seoul-controller";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return postSeoulNpcTtsResponse(request);
}
