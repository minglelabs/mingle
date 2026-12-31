/**
 * A message found from the chat list: the room that opens next goes to it. The
 * room takes the note only once its messages are drawn, and an old note is void.
 */
const VALID_MS = 20_000;
export const MESSAGE_JUMP_EVENT = "mingle:message-jump";

let wanted: { conversationId: string; messageId: string; at: number } | null = null;

export function askMessageJump(conversationId: string, messageId: string): void {
  wanted = { conversationId, messageId, at: Date.now() };
  // The room may be open behind the list already.
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MESSAGE_JUMP_EVENT));
}

export function peekMessageJump(conversationId: string | null | undefined): string | null {
  if (!wanted || wanted.conversationId !== conversationId || Date.now() - wanted.at > VALID_MS) return null;
  return wanted.messageId;
}

export function clearMessageJump(): void {
  wanted = null;
}
