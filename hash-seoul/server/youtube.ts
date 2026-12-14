// YouTube search for the busking stage's screen, read the way a browser sees it (no API key): the results page.
// Kept for half an hour per query and spaced out, so the server never hammers YouTube (whose "unusual traffic"
// check otherwise answers for a while with a captcha: the search then just comes back empty-handed).
// A video's length is not looked up here: the players on the visitors' pages tell it (see Instance).

import type { ScreenVideo } from '../shared/kpop.ts';

const PAGE_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  'accept-language': 'en-US,en;q=0.9',
};
/** Longer than this is a stream or a mix, not something to watch together. */
export const SCREEN_MAX_SEC = 20 * 60;
const SEARCH_RESULTS = 20;
const SEARCH_KEPT_MS = 30 * 60 * 1000;
/** Searches from this server, at most one per this long (others wait their turn). */
const SEARCH_SPACING_MS = 1200;

type Fetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; text(): Promise<string> }>;

/** "3:14" or "1:02:03" → seconds (0 when it is not a length). */
export function lengthSec(text: unknown): number {
  if (typeof text !== 'string' || !/^\d+(:\d{1,2}){1,2}$/.test(text.trim())) return 0;
  return text.trim().split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}

/** "1,120,789,330 views" → 1120789330 (0 when there is no number). */
export function viewCount(text: unknown): number {
  if (typeof text !== 'string') return 0;
  const digits = text.split(' ')[0].replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}

const runs = (value: unknown): string => {
  const list = (value as { runs?: Array<{ text?: unknown }> } | undefined)?.runs;
  return Array.isArray(list) ? list.map((run) => (typeof run.text === 'string' ? run.text : '')).join('') : '';
};

/** The videos on a results page (its ytInitialData), in order, without streams, shorts and long mixes. */
export function parseResults(html: string): ScreenVideo[] {
  const match = /var ytInitialData = (\{.*?\});<\/script>/s.exec(html);
  if (!match) return [];
  let data: unknown;
  try {
    data = JSON.parse(match[1]);
  } catch {
    return [];
  }
  const found: ScreenVideo[] = [];
  const seen = new Set<string>();
  const walk = (node: unknown): void => {
    if (found.length >= SEARCH_RESULTS || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const video = (node as { videoRenderer?: Record<string, unknown> }).videoRenderer;
    if (video) {
      const id = typeof video.videoId === 'string' ? video.videoId : '';
      const sec = lengthSec((video.lengthText as { simpleText?: unknown } | undefined)?.simpleText);
      if (/^[A-Za-z0-9_-]{11}$/.test(id) && !seen.has(id) && sec > 0 && sec <= SCREEN_MAX_SEC) {
        seen.add(id);
        found.push({
          id,
          title: runs(video.title).slice(0, 140),
          channel: (runs(video.ownerText) || runs(video.longBylineText)).slice(0, 60),
          sec,
          views: viewCount((video.viewCountText as { simpleText?: unknown } | undefined)?.simpleText),
        });
      }
      return;
    }
    for (const value of Object.values(node)) walk(value);
  };
  walk(data);
  return found;
}

export class YouTube {
  private readonly searches = new Map<string, { at: number; items: ScreenVideo[] }>();
  private readonly videos = new Map<string, ScreenVideo>();
  private nextSearchAt = 0;
  now: () => number = Date.now;

  constructor(
    private readonly searchUrl = 'https://www.youtube.com/results',
    private readonly fetcher: Fetch = fetch as unknown as Fetch,
  ) {}

  /** What is known of a video already (from a search or a page read before). */
  known(id: string): ScreenVideo | null {
    return this.videos.get(id) ?? null;
  }

  async search(query: string): Promise<ScreenVideo[] | null> {
    const key = query.trim().toLowerCase();
    const kept = this.searches.get(key);
    if (kept && this.now() - kept.at < SEARCH_KEPT_MS) return kept.items;
    // One after another, a little apart.
    const wait = Math.max(0, this.nextSearchAt - this.now());
    this.nextSearchAt = Math.max(this.now(), this.nextSearchAt) + SEARCH_SPACING_MS;
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    const html = await this.page(`${this.searchUrl}?search_query=${encodeURIComponent(query.trim())}&hl=en&gl=US`);
    if (html === null) return null;
    const items = parseResults(html);
    for (const item of items) this.remember(item);
    if (this.searches.size > 300) this.searches.clear();
    this.searches.set(key, { at: this.now(), items });
    return items;
  }

  private remember(video: ScreenVideo): void {
    if (this.videos.size > 2000) this.videos.clear();
    this.videos.set(video.id, video);
  }

  private async page(url: string): Promise<string | null> {
    try {
      const response = await this.fetcher(url, { headers: PAGE_HEADERS, signal: AbortSignal.timeout(8000) });
      return response.ok ? await response.text() : null;
    } catch {
      return null;
    }
  }
}
