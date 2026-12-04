import { describe, expect, it } from 'vitest';
import { DAILY_QUESTIONS, dailyQuestionKey, isDailyQuestion, seoulDay } from './daily.ts';
import { COPY_KEYS, COPY_TABLES } from './i18n/copy.ts';

const at = (iso: string) => new Date(iso).getTime();

describe("the day's question", () => {
  it('is the same for everybody through one Seoul day, wherever they are', () => {
    const start = at('2026-12-04T00:00:00+09:00');
    const end = at('2026-12-04T23:59:59+09:00');
    expect(dailyQuestionKey(start)).toBe(dailyQuestionKey(end));
    // The same moments, written as the clock of a visitor in New York.
    expect(dailyQuestionKey(at('2026-12-03T10:00:00-05:00'))).toBe(dailyQuestionKey(start));
  });

  it('changes at Seoul midnight and comes round again after a week', () => {
    const today = at('2026-12-04T12:00:00+09:00');
    expect(seoulDay(at('2026-12-05T00:00:00+09:00'))).toBe(seoulDay(today) + 1);
    expect(dailyQuestionKey(at('2026-12-05T00:00:00+09:00'))).not.toBe(dailyQuestionKey(today));
    expect(dailyQuestionKey(today + 7 * 24 * 60 * 60 * 1000)).toBe(dailyQuestionKey(today));
  });

  it('has a written question for every day of the round', () => {
    const keys = new Set<string>();
    for (let day = 0; day < DAILY_QUESTIONS; day++) keys.add(dailyQuestionKey(at('2026-12-04T12:00:00+09:00') + day * 24 * 60 * 60 * 1000));
    expect(keys.size).toBe(DAILY_QUESTIONS);
    for (const key of keys) expect(COPY_KEYS).toContain(key);
  });

  it('is recognized when somebody else asks it, in whatever language they use', () => {
    const today = at('2026-12-04T12:00:00+09:00');
    const key = dailyQuestionKey(today);
    for (const table of Object.values(COPY_TABLES)) expect(isDailyQuestion((table as Record<string, string>)[key], today)).toBe(true);
    // Yesterday's question is an ordinary message today, and so is anything else.
    const yesterday = dailyQuestionKey(today - 24 * 60 * 60 * 1000);
    expect(isDailyQuestion((COPY_TABLES.en as Record<string, string>)[yesterday], today)).toBe(false);
    expect(isDailyQuestion('Hello!', today)).toBe(false);
  });
});
