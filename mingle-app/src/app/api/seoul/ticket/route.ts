import type { NextRequest } from "next/server";
import { optionsSeoulTicketResponse, postSeoulTicketResponse } from "@/server/api/controllers/shared/seoul-controller";

export const runtime = "nodejs";

// Hash Seoul's entry ticket (hash-seoul/): asked by its web page, from its own origin.
export async function POST(request: NextRequest) {
  return postSeoulTicketResponse(request);
}

export function OPTIONS(request: NextRequest) {
  return optionsSeoulTicketResponse(request);
}
