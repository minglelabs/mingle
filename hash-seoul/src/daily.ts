// The day's question: the same one for everybody on the same Seoul day, so
// two strangers who walk up to each other have something to say. Asking it
// sends it as an ordinary chat message, translated like any other.

import { seoulDay } from '../shared/protocol.ts';
import { COPY_TABLES, type CopyKey } from './i18n/copy.ts';

export { seoulDay };

export const DAILY_QUESTIONS = 7;

export function dailyQuestionKey(now: number = Date.now()): CopyKey {
  return `daily.q${seoulDay(now) % DAILY_QUESTIONS}` as CopyKey;
}

/** Whether these words are the day's question, in any language of the interface: somebody has just asked it. */
export function isDailyQuestion(text: string, now: number = Date.now()): boolean {
  const key = dailyQuestionKey(now);
  return Object.values(COPY_TABLES).some((table) => (table as Record<string, string>)[key] === text);
}
