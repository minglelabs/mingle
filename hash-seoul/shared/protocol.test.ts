import { describe, expect, it } from 'vitest';
import { NAME_MAX, instanceLabel, languageBase, normalizeLanguage, sanitizeLook, sanitizeName } from './protocol.ts';

describe('protocol helpers', () => {
  it('maps what a browser reports to one of the offered languages', () => {
    expect(normalizeLanguage('ko-KR')).toBe('ko');
    expect(normalizeLanguage('en_US')).toBe('en');
    expect(normalizeLanguage('zh-Hant-TW')).toBe('zh-TW');
    expect(normalizeLanguage('zh-HK')).toBe('zh-TW');
    expect(normalizeLanguage('zh')).toBe('zh-CN');
    expect(normalizeLanguage('pt-BR')).toBe('pt');
    expect(normalizeLanguage('xx-YY')).toBe('en');
    expect(normalizeLanguage(undefined, 'ko')).toBe('ko');
  });

  it('treats simplified and traditional Chinese as two languages, regional English as one', () => {
    expect(languageBase('zh-CN')).not.toBe(languageBase('zh-TW'));
    expect(languageBase('en-US')).toBe(languageBase('en-GB'));
    expect(languageBase('ko')).toBe('ko');
  });

  it('cleans a nickname', () => {
    expect(sanitizeName('  하늘  이 ', 'Guest1')).toBe('하늘 이');
    expect(sanitizeName('<b>x</b>', 'Guest1')).toBe('bx/b');
    expect(sanitizeName('', 'Guest1')).toBe('Guest1');
    expect(sanitizeName(42, 'Guest1')).toBe('Guest1');
    expect([...sanitizeName('가'.repeat(40), 'Guest1')].length).toBe(NAME_MAX);
    expect([...sanitizeName('😀'.repeat(40), 'Guest1')].length).toBe(NAME_MAX);
  });

  it('keeps an avatar look inside what exists', () => {
    expect(sanitizeLook({ fur: 2, top: 7, bottom: 0, hat: 4 })).toEqual({ fur: 2, top: 7, bottom: 0, hat: 4 });
    expect(sanitizeLook({ fur: 99, top: -1, bottom: 'x', hat: 2.9 })).toEqual({ fur: 0, top: 0, bottom: 0, hat: 2 });
    expect(sanitizeLook(null)).toEqual({ fur: 0, top: 0, bottom: 0, hat: 0 });
  });

  it('numbers the copies of the map from 01', () => {
    expect(instanceLabel(0)).toBe('01');
    expect(instanceLabel(11)).toBe('12');
  });
});
