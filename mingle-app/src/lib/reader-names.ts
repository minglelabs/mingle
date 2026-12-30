"use client";

import { useCallback, useSyncExternalStore } from "react";
import { buildClientApiPath } from "@/lib/api-contract";
import { NAME_LANGUAGES, needsTransliteration, type NameLanguage } from "@/lib/name-script";

/**
 * People's names in the viewer's comfortable language, on every screen (owner,
 * 2026-12-30: "다른 모든곳 (들어왔습니다 나갔습니다 메시지 등) 에서도 번역본이 있는
 * 사람이면 번역본으로 보여줘"). A screen says whose name it draws; the names asked for
 * within a moment go out as one question, and the answers are kept on the
 * phone, so they are there at once the next time. Whoever has none yet is shown
 * as they wrote it.
 */
const STORAGE_KEY = "mingle_reader_names_v1";
const MAX_KEPT = 800;
const MAX_IDS = 60;
const ASK_AFTER_MS = 60;
/** A known name is asked for again after this long; a missing one after `MISSING_AGAIN_MS`. */
const KNOWN_FOR_MS = 7 * 24 * 60 * 60_000;
const MISSING_AGAIN_MS = 45_000;

/** `source`: the name it was written from. `text` null: asked, none yet. */
type Entry = { source: string | null; text: string | null; at: number };
type Book = { language: NameLanguage | null; asked: boolean; entries: Map<string, Entry> };

const book: Book = { language: null, asked: false, entries: new Map() };
let version = 0;
let loaded = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let wantedLocale = "en";
const wanted = new Set<string>();
const asking = new Set<string>();
const listeners = new Set<() => void>();

function load(): void {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  version = 1;
  try {
    const kept = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as { language?: unknown; entries?: unknown } | null;
    if (!kept || !Array.isArray(kept.entries)) return;
    book.language = (NAME_LANGUAGES as readonly unknown[]).includes(kept.language) ? kept.language as NameLanguage : null;
    for (const [id, source, text, at] of kept.entries as Array<[string, string, string, number]>) {
      if (typeof id === "string" && typeof source === "string" && typeof text === "string" && typeof at === "number") book.entries.set(id, { source, text, at });
    }
  } catch {
    // Unreadable: start empty.
  }
}

function keep(): void {
  try {
    const entries = [...book.entries].filter(([, entry]) => entry.text !== null).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_KEPT)
      .map(([id, entry]) => [id, entry.source, entry.text, entry.at]);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ language: book.language, entries }));
  } catch {
    // Storage full or off: names are asked for again.
  }
}

/** Puts an answer in the book. True when something a screen draws changed. */
export function takeReaderNames(target: Book, ids: readonly string[], answer: unknown, now: number): boolean {
  const body = answer as { language?: unknown; names?: unknown } | null;
  const language = (NAME_LANGUAGES as readonly unknown[]).includes(body?.language) ? body?.language as NameLanguage : null;
  let changed = false;
  if (target.language !== language) {
    // The viewer reads another language now: the old spellings are of no use.
    if (target.entries.size > 0) changed = true;
    target.entries.clear();
    target.language = language;
  }
  target.asked = true;
  const names = (typeof body?.names === "object" && body?.names !== null ? body.names : {}) as Record<string, { source?: unknown; text?: unknown }>;
  for (const id of ids) {
    const row = names[id];
    const source = typeof row?.source === "string" ? row.source : null;
    const text = typeof row?.text === "string" && source !== null ? row.text : null;
    if ((target.entries.get(id)?.text ?? null) !== text) changed = true;
    target.entries.set(id, { source, text, at: now });
  }
  return changed;
}

async function ask(): Promise<void> {
  timer = null;
  const ids = [...wanted].slice(0, MAX_IDS);
  for (const id of ids) {
    wanted.delete(id);
    asking.add(id);
  }
  if (wanted.size > 0) timer = setTimeout(() => void ask(), ASK_AFTER_MS);
  if (ids.length === 0) return;
  let changed = false;
  try {
    const response = await fetch(`${buildClientApiPath("/users/reader-names")}?ids=${ids.map(encodeURIComponent).join(",")}&locale=${encodeURIComponent(wantedLocale)}`, { cache: "no-store" });
    changed = takeReaderNames(book, ids, response.ok ? await response.json() : { language: book.language, names: {} }, Date.now());
    keep();
  } catch {
    takeReaderNames(book, ids, { language: book.language, names: {} }, Date.now());
  } finally {
    for (const id of ids) asking.delete(id);
  }
  if (changed) {
    version += 1;
    for (const listener of listeners) listener();
  }
}

/** Whether to ask the server about this name now. */
export function shouldAskReaderName(target: Book, userId: string, name: string, now: number): boolean {
  // Which language the viewer reads is known after the first answer.
  if (target.asked ? target.language === null : false) return false;
  if (target.language && !needsTransliteration(name, target.language)) return false;
  const entry = target.entries.get(userId);
  if (!entry) return true;
  if (entry.text !== null && entry.source === name) return now - entry.at > KNOWN_FOR_MS;
  return now - entry.at > MISSING_AGAIN_MS;
}

export function readerNameIn(target: Book, userId: string, name: string): string {
  const entry = target.entries.get(userId);
  return entry?.text && entry.source === name ? entry.text : name;
}

function nameOf(userId: string | null | undefined, name: string | null | undefined): string {
  const own = name?.trim() ?? "";
  if (!userId || !own) return own;
  if (!wanted.has(userId) && !asking.has(userId) && shouldAskReaderName(book, userId, own, Date.now())) {
    wanted.add(userId);
    timer ??= setTimeout(() => void ask(), ASK_AFTER_MS);
  }
  return readerNameIn(book, userId, own);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function snapshot(): number {
  load();
  return version;
}

export type ReaderNameOf = (userId: string | null | undefined, name: string | null | undefined) => string;

/**
 * `nameOf(userId, name)`: the name to draw, '' when there is none. The function
 * is a new one whenever a name came in, so it can stand in a dependency list.
 */
export function useReaderNames(locale: string): ReaderNameOf {
  const current = useSyncExternalStore(subscribe, snapshot, () => 0);
  return useCallback((userId, name) => {
    if (current === 0) return name?.trim() ?? "";
    wantedLocale = locale;
    return nameOf(userId, name);
  }, [current, locale]);
}

/** A room called after the people in it, with their names as the viewer reads them; a name somebody gave the room stays. */
export function readerRoomTitle(title: string, members: readonly { userId: string; name: string | null }[] | null | undefined, readerNameOf: ReaderNameOf): string {
  if (!title || !members?.length) return title;
  const byName = new Map(members.flatMap((member) => (member.name?.trim() ? [[member.name.trim(), member.userId] as const] : [])));
  const whole = byName.get(title.trim());
  if (whole) return readerNameOf(whole, title);
  const parts = title.split(", ");
  return parts.length > 1 && parts.every((part) => byName.has(part.trim()))
    ? parts.map((part) => readerNameOf(byName.get(part.trim()), part)).join(", ")
    : title;
}
