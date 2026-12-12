import { describe, expect, it } from 'vitest';
import { NAME_MAX, NOTE_MAX, cleanNoteText, instanceLabel, languageBase, mainScript, normalizeLanguage, noteHasContact, sanitizeLook, sanitizeName, scriptFits, seoulDay } from './protocol.ts';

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
    expect(sanitizeLook({ fur: 2, top: 7, bottom: 0, hat: 4 })).toEqual({ fur: 2, top: 7, bottom: 0, hat: 4, suit: 0 });
    expect(sanitizeLook({ fur: 99, top: -1, bottom: 'x', hat: 2.9 })).toEqual({ fur: 0, top: 0, bottom: 0, hat: 2, suit: 0 });
    expect(sanitizeLook(null)).toEqual({ fur: 0, top: 0, bottom: 0, hat: 0, suit: 0 });
    // Santa's cap and suit; nothing past them.
    expect(sanitizeLook({ fur: 1, top: 1, bottom: 1, hat: 5, suit: 1 })).toEqual({ fur: 1, top: 1, bottom: 1, hat: 5, suit: 1 });
    expect(sanitizeLook({ fur: 1, top: 1, bottom: 1, hat: 6, suit: 2 })).toEqual({ fur: 1, top: 1, bottom: 1, hat: 0, suit: 0 });
  });

  it('tells whether a message is written in its sender language, as far as the letters show', () => {
    expect(mainScript('안녕하세요, 반가워요!')).toBe('hangul');
    expect(mainScript('こんにちは、元気ですか')).toBe('kana');
    expect(mainScript('Nice to meet you')).toBe('latin');
    expect(mainScript('ok 👍')).toBe('latin');
    expect(mainScript('👍 !!')).toBeNull();
    // Somebody with English set types Korean: another language. English from an English profile fits.
    expect(scriptFits('안녕하세요, 반가워요!', 'en')).toBe(false);
    expect(scriptFits('Nice to meet you', 'en')).toBe(true);
    expect(scriptFits('안녕하세요', 'ko-KR')).toBe(true);
    expect(scriptFits('Hello there', 'ko')).toBe(false);
    expect(scriptFits('你好，很高兴认识你', 'zh-TW')).toBe(true);
    expect(scriptFits('東京タワーに行きました', 'ja')).toBe(true);
    // Latin-script languages cannot be told apart by their letters, and too few letters say nothing.
    expect(scriptFits('Hola, ¿qué tal?', 'en')).toBe(true);
    expect(scriptFits('ㅋㅋ', 'en')).toBe(false);
    expect(scriptFits('ㅋ', 'en')).toBe(true);
  });

  it('numbers the copies of the map from 01', () => {
    expect(instanceLabel(0)).toBe('01');
    expect(instanceLabel(11)).toBe('12');
  });
});

describe('guestbook notes', () => {
  it('are one line of at most NOTE_MAX characters', () => {
    expect(cleanNoteText('  first \n second\t\u0007 third  ')).toBe('first second third');
    expect([...cleanNoteText('가'.repeat(200))].length).toBe(NOTE_MAX);
    // Counted by character, so an emoji is not cut in half.
    expect(cleanNoteText('😀'.repeat(200))).toBe('😀'.repeat(NOTE_MAX));
    expect(cleanNoteText(undefined)).toBe('');
    expect(cleanNoteText(42)).toBe('');
  });

  it('carry no link, address, handle or phone number', () => {
    for (const text of ['http://a.co', 'see WWW.site.kr', 'my shop is seoul-tour.com', 'mail me at a@b.io', 'insta @seoul.walker', '010 1234 5678', '+82-10-1234-5678', 'ｗｗｗ．ｅｘａｍｐｌｅ．ｃｏｍ']) {
      expect(noteHasContact(text), text).toBe(true);
    }
    for (const text of ['광화문 야경 최고예요!', 'First time in Seoul. Loved it', '2026.12.11 다녀갑니다', '3 days, 2 palaces, 10000 steps', 'e.g. the gate at dusk', '@ the palace', 'Emma & Minji were here']) {
      expect(noteHasContact(text), text).toBe(false);
    }
  });

  it('count days by the Seoul calendar', () => {
    const day = seoulDay(new Date('2026-12-11T12:00:00+09:00').getTime());
    expect(seoulDay(new Date('2026-12-11T00:00:00+09:00').getTime())).toBe(day);
    expect(seoulDay(new Date('2026-12-11T23:59:59+09:00').getTime())).toBe(day);
    expect(seoulDay(new Date('2026-12-12T00:00:00+09:00').getTime())).toBe(day + 1);
  });
});
