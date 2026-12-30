import { afterEach, describe, expect, it, vi } from 'vitest';
import { Backend } from './backend.ts';
import type { ServerConfig } from './config.ts';
import { NPC_LINES_A_MINUTE, npcLine, type NpcTurn } from './npc-talk.ts';

const turns: NpcTurn[] = [{ role: 'user', content: 'hi' }];
const who = { name: 'Yuki', home: 'Osaka, Japan' };
const config = { backendUrl: 'https://app.test', backendSecret: 'shh', livekit: null } as unknown as ServerConfig;

describe('what an AI passer-by says', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is asked of HashChat, and is one line', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ line: ' hey!\nmore ' })));
    vi.stubGlobal('fetch', fetchMock);
    expect(await npcLine(new Backend(config), who, 'en', turns, 1_000_000)).toBe('hey!');
    expect(fetchMock.mock.calls[0]![0]).toBe('https://app.test/api/internal/seoul/npc-line');
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1].body))).toEqual({ ...who, lang: 'en', turns });
  });

  it('is null when HashChat has none, fails, or is not set up', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 502 })));
    expect(await npcLine(new Backend(config), who, 'en', turns, 2_000_000)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ line: null }))));
    expect(await npcLine(new Backend(config), who, 'en', turns, 2_000_000)).toBeNull();
    expect(await npcLine(new Backend({ ...config, backendUrl: '' }), who, 'en', turns, 2_000_000)).toBeNull();
    expect(await npcLine(new Backend(config), who, 'en', [], 2_000_000)).toBeNull();
  });

  it('is asked for so many times a minute at most', async () => {
    const backend = { npcLine: vi.fn(async () => 'hey') };
    for (let i = 0; i < NPC_LINES_A_MINUTE + 5; i++) await npcLine(backend, who, 'en', turns, 3_000_000);
    expect(backend.npcLine).toHaveBeenCalledTimes(NPC_LINES_A_MINUTE);
    expect(await npcLine(backend, who, 'en', turns, 3_060_000)).toBe('hey');
  });
});
