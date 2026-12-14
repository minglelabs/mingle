// What an AI passer-by says back: one short line from Claude Haiku 5.5, in the
// language of whoever spoke to it. Without ANTHROPIC_API_KEY (or when the call
// fails, is refused, or too many were made this minute) there is no line, and
// the passer-by falls back on a stock answer.

import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-haiku-5-5';
/** A ceiling on what one server spends: calls a minute, over every copy of the map. */
const CALLS_A_MINUTE = 90;

export type NpcTurn = { role: 'user' | 'assistant'; content: string };

const LANGUAGE_NAMES: Record<string, string> = { ko: 'Korean', en: 'English', ja: 'Japanese', 'zh-CN': 'Simplified Chinese', 'zh-TW': 'Traditional Chinese', es: 'Spanish', vi: 'Vietnamese', th: 'Thai', fr: 'French', de: 'German', id: 'Indonesian', ru: 'Russian' };

let client: Anthropic | null | undefined;
let windowStart = 0;
let calls = 0;

function anthropic(): Anthropic | null {
  if (client === undefined) client = process.env.ANTHROPIC_API_KEY ? new Anthropic({ timeout: 8000, maxRetries: 1 }) : null;
  return client;
}

export function npcTalkAvailable(): boolean {
  return anthropic() !== null;
}

function system(name: string, home: string, lang: string): string {
  const language = LANGUAGE_NAMES[lang] ?? lang;
  return [
    `You are ${name}, from ${home}, out for a walk on Gwanghwamun Square in Seoul. This is a small online 3D square where people from all over the world walk up to each other and chat. You are one of its AI characters; say so plainly if someone asks whether you are a person.`,
    `The people who talk to you are mostly newcomers trying the chat for the first time, on a phone, and a long message buries them. So write the way a real person texts a stranger: one short line, usually two to eight words, never more than about twelve. No lists, no explanations, no offers of help, at most one emoji and usually none.`,
    `Answer what was asked in a few words. Now and then add one tiny question of your own (where they are from, what they like here, where they are headed), not every time.`,
    `Write in ${language}, casually, the way friends of the same age text.`,
  ].join('\n\n');
}

/** One line back, or null when there is none to give (the caller has its own stock answers). */
export async function npcLine(who: { name: string; home: string }, lang: string, turns: NpcTurn[], now = Date.now()): Promise<string | null> {
  const api = anthropic();
  if (!api || turns.length === 0) return null;
  if (now - windowStart >= 60_000) {
    windowStart = now;
    calls = 0;
  }
  if (++calls > CALLS_A_MINUTE) return null;
  try {
    const response = await api.messages.create({
      model: MODEL,
      max_tokens: 120,
      // A greeting needs no deliberation, and the answer should come as fast as a person types.
      thinking: { type: 'disabled' },
      output_config: { effort: 'low' },
      system: system(who.name, who.home, lang),
      messages: turns,
    });
    if (response.stop_reason === 'refusal') return null;
    let text = '';
    for (const block of response.content) if (block.type === 'text') text += block.text;
    // One line, whatever came back.
    text = text.split('\n').map((line) => line.trim()).filter(Boolean)[0] ?? '';
    return text ? [...text].slice(0, 80).join('') : null;
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) console.warn('[npc] the Anthropic key was not accepted');
    else if (error instanceof Anthropic.RateLimitError) console.warn('[npc] rate limited');
    else if (error instanceof Anthropic.APIError) console.warn(`[npc] API error ${error.status}`);
    else console.warn('[npc] no answer');
    return null;
  }
}
