import { describe, expect, it } from 'vitest';
import { PLACES } from '../../shared/map.ts';
import { EMOTES } from '../../shared/protocol.ts';
import { COPY_KEYS, COPY_TABLES, setCopyLanguage, t } from './copy.ts';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');

describe('copy', () => {
  it('has every line in every language, with the same blanks to fill', () => {
    for (const [language, table] of Object.entries(COPY_TABLES)) {
      for (const key of COPY_KEYS) {
        const text = table[key];
        expect(text, `${language} is missing ${key}`).toBeTruthy();
        expect(placeholders(text!), `${language} ${key}`).toBe(placeholders(COPY_TABLES.ko[key]!));
      }
    }
  });

  it('names every landmark and gesture', () => {
    for (const place of PLACES) expect(COPY_KEYS).toContain(`place.${place.id}`);
    for (const emote of EMOTES) expect(COPY_KEYS).toContain(`emote.${emote}`);
  });

  it('falls back to English for a language without a table of its own', () => {
    setCopyLanguage('vi');
    expect(t('entry.enterMic')).toBe('Enter with mic');
    setCopyLanguage('ko');
    expect(t('hud.server', { n: '01' })).toBe('광화문 광장 01');
    expect(t('ai.free', { time: '9:41' })).toBe('무료 통역 9:41');
  });
});
