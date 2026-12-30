import type { NextRequest } from "next/server";
import { postSeoulNpcLineResponse } from "@/server/api/controllers/shared/seoul-controller";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return postSeoulNpcLineResponse(request);
}
