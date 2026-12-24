import { NextRequest } from 'next/server'
import { postConversationVoiceMessage } from '@/server/api/controllers/shared/conversation-voice-message-controller'
export const runtime = 'nodejs'
export async function POST(request: NextRequest, { params }: { params: Promise<{ conversationId: string }> }) {
  return postConversationVoiceMessage(request, (await params).conversationId)
}
