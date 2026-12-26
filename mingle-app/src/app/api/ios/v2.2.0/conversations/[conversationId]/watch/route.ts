import { NextRequest } from "next/server";
import { getWatchResponse, postWatchResponse } from "@/server/api/controllers/shared/watch-together-controller";

type RouteProps = { params: Promise<{ conversationId: string }> };

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: RouteProps) {
  const { conversationId } = await params;
  return getWatchResponse(request, conversationId);
}

export async function POST(request: NextRequest, { params }: RouteProps) {
  const { conversationId } = await params;
  return postWatchResponse(request, conversationId);
}
