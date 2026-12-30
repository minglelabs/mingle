/**
 * Names Soniox would otherwise mishear, sent once when a stream starts (its
 * `context.terms`; owner, 2026-12-31: "언어별로 HashChat을 등록해두자"). Without
 * them "HashChat" came out as Snapchat, hashtag or 해시 책.
 *
 * Only the spellings of the languages being spoken, two at most: with all of
 * them at once Soniox wrote 해시챗 into English and Chinese lines, and lost a
 * whole English sentence (measured with stt-rt-v6, 2026-12-31). A language not
 * listed here gets "HashChat". One spelling per language: 해쉬챗 is understood
 * too, and written 해시챗.
 *
 * The same file is in mingle-stt, mingle-voice-agent and
 * mingle-app/src/server/voice-message (each is built on its own); a test in
 * mingle-app keeps the three the same.
 */
const NAME = 'HashChat';
const NAME_IN: Readonly<Record<string, string>> = {
    ko: '해시챗',
    ja: 'ハッシュチャット',
    ru: 'Хэшчат',
    uk: 'Хешчат',
    bg: 'Хашчат',
    th: 'แฮชแชท',
    ar: 'هاش شات',
    he: "האשצ'אט",
    hi: 'हैशचैट',
    bn: 'হ্যাশচ্যাট',
    ta: 'ஹாஷ்சாட்',
    te: 'హ్యాష్‌చాట్',
};
const MAX_LOCAL_NAMES = 2;

export function sonioxNameContext(languages: readonly (string | null | undefined)[]): { terms: string[] } {
    const local = languages.map((language) => NAME_IN[(language || '').trim().toLowerCase().split(/[-_]/)[0]]).filter(Boolean);
    return { terms: [NAME, ...[...new Set(local)].slice(0, MAX_LOCAL_NAMES)] };
}
