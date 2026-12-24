import { NextRequest } from 'next/server'
import { readConversationVoiceMessage } from '@/server/api/controllers/shared/conversation-voice-message-controller'
export const runtime = 'nodejs'
export async function GET(_request: NextRequest, { params }: { params: Promise<{ conversationId: string; messageId: string }> }) {
  const { conversationId, messageId } = await params
  return readConversationVoiceMessage(conversationId, messageId)
}
