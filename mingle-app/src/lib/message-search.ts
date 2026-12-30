/**
 * Search inside one room (owner, 2026-12-30: "보이스룸, 일반톡방 전부 메시지
 * 검색가능하게해줘 원문/번역문 전부. 가벼운 검색기능으로 만들어. 이그잭트일치."):
 * the letters as typed, anywhere in the original or in any stored translation.
 */
export const MESSAGE_SEARCH_MAX_QUERY_LENGTH = 100;

export type MessageSearchHit = {
  /** The id the message has in the room's timeline. */
  id: string;
  sentAtMs: number;
  speakerUserId: string | null;
  speakerName: string | null;
  /** The text that has the words: the original, or the translation they are in. */
  text: string;
  language: string;
};

/** What is looked for: the typed letters without the spaces around them. Null when there is nothing to look for. */
export function normalizeMessageSearchQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const query = raw.normalize("NFC").trim().slice(0, MESSAGE_SEARCH_MAX_QUERY_LENGTH).trim();
  return query || null;
}

/** The line cut around the first hit, in the three parts a result draws (the middle one marked). */
export function splitAroundHit(text: string, query: string, lead = 24): { before: string; hit: string; after: string } | null {
  const flat = text.replace(/\s+/g, " ").trim();
  const wanted = query.replace(/\s+/g, " ");
  const at = flat.toLowerCase().indexOf(wanted.toLowerCase());
  if (at < 0 || !wanted) return null;
  const before = Array.from(flat.slice(0, at));
  return {
    before: before.length > lead ? `…${before.slice(-lead).join("")}` : before.join(""),
    hit: flat.slice(at, at + wanted.length),
    after: flat.slice(at + wanted.length),
  };
}

export function parseMessageSearchHits(body: unknown): MessageSearchHit[] {
  const list = (body as { hits?: unknown } | null)?.hits;
  if (!Array.isArray(list)) return [];
  return list.flatMap((raw) => {
    const row = raw as Partial<MessageSearchHit> | null;
    if (!row || typeof row.id !== "string" || typeof row.text !== "string" || typeof row.sentAtMs !== "number") return [];
    return [{
      id: row.id,
      sentAtMs: row.sentAtMs,
      speakerUserId: typeof row.speakerUserId === "string" ? row.speakerUserId : null,
      speakerName: typeof row.speakerName === "string" ? row.speakerName : null,
      text: row.text,
      language: typeof row.language === "string" ? row.language : "",
    }];
  });
}
