// What an AI passer-by says back: one short line in the language of whoever
// spoke to it, written by HashChat (GPT-6 Luna, POST /api/internal/seoul/npc-line),
// which keeps the model keys. When HashChat is not there, fails, or too many
// were asked for this minute there is no line, and the passer-by falls back on
// a stock answer.

/** A ceiling on what one server spends: calls a minute, over every copy of the map. */
export const NPC_LINES_A_MINUTE = 90;

export type NpcTurn = { role: 'user' | 'assistant'; content: string };
export type NpcLineRequest = { name: string; home: string; lang: string; turns: NpcTurn[] };

let windowStart = 0;
let calls = 0;

/** One line back, or null when there is none to give (the caller has its own stock answers). */
export async function npcLine(
  backend: { npcLine(request: NpcLineRequest): Promise<string | null> },
  who: { name: string; home: string },
  lang: string,
  turns: NpcTurn[],
  now = Date.now(),
): Promise<string | null> {
  if (turns.length === 0) return null;
  if (now - windowStart >= 60_000) {
    windowStart = now;
    calls = 0;
  }
  if (++calls > NPC_LINES_A_MINUTE) return null;
  return backend.npcLine({ name: who.name, home: who.home, lang, turns });
}
