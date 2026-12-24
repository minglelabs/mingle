import { NextRequest } from "next/server";
import { postVoiceCallInviteResponse } from "@/server/api/controllers/shared/voice-call-controller";

type VoiceInviteRouteProps = {
  params: Promise<{
    conversationId: string;
  }>;
};

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: VoiceInviteRouteProps) {
  const { conversationId } = await params;
  return postVoiceCallInviteResponse(request, conversationId);
}
