import { prisma } from "@/lib/prisma";
import { resolveBioDisplayLanguage } from "@/lib/profile-bio";
import { nameLanguageOf, readNameTransliterations, type NameLanguage } from "@/server/name-transliteration";

/** People asked about at once by a screen. */
export const READER_NAMES_MAX_IDS = 60;

export type ReaderNames = {
  /** The language this person reads names in; null when names are not written again in it. */
  language: NameLanguage | null;
  /** `source` is the name it was written from: a renamed person falls back to the new name. */
  names: Record<string, { source: string; text: string }>;
  missing: Array<{ id: string; name: string | null }>;
};

/** These people's names the way the reader reads them (owner, 2026-12-30: "다른 모든곳에서도 번역본이 있는 사람이면 번역본으로 보여줘"). Never the reader's own. */
export async function readReaderNames(viewerId: string, ids: readonly string[], locale: string): Promise<ReaderNames> {
  const wanted = [...new Set(ids)].filter((id) => id && id !== viewerId).slice(0, READER_NAMES_MAX_IDS);
  const [reader, users] = await Promise.all([
    prisma.user.findUnique({ where: { id: viewerId }, select: { defaultDisplayLanguage: true, primaryLanguages: true, defaultConversationLanguages: true } }),
    wanted.length > 0 ? prisma.user.findMany({ where: { id: { in: wanted }, isDeleted: false }, select: { id: true, name: true } }) : [],
  ]);
  const language = nameLanguageOf(resolveBioDisplayLanguage(reader?.defaultDisplayLanguage, reader?.primaryLanguages ?? [], reader?.defaultConversationLanguages ?? [], locale));
  if (!language) return { language: null, names: {}, missing: [] };
  const written = await readNameTransliterations(users, language);
  const names: ReaderNames["names"] = {};
  for (const user of users) {
    const text = written.get(user.id);
    if (text && user.name) names[user.id] = { source: user.name.trim(), text };
  }
  return { language, names, missing: users.filter((user) => !written.has(user.id)) };
}

/** One person's name for a push in the recipient's language, when it was written before; null otherwise (a push waits for nothing). */
export async function storedNameIn(person: { id: string; name: string | null } | null | undefined, language: string): Promise<string | null> {
  const nameLanguage = nameLanguageOf(language);
  if (!person || !nameLanguage) return null;
  try {
    return (await readNameTransliterations([person], nameLanguage)).get(person.id) ?? null;
  } catch {
    return null;
  }
}
