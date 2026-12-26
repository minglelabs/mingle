import { describe, expect, it } from 'vitest'
import { KPOP_PLAYLIST } from './kpop-playlist'
import { currentPositionMs, isYoutubeVideoId, parseYoutubeLink, readDurationMs, resolveWatchView, songAt, songOffsetMs, SONG_GAP_MS, type WatchState } from './watch-together'

const SONGS = [{ id: 'aaaaaaaaaaa', title: 'A', ms: 10_000 }, { id: 'bbbbbbbbbbb', title: 'B', ms: 20_000 }]
const base: WatchState = { kind: 'video', videoId: 'aaaaaaaaaaa', title: 'A', durationMs: 60_000, positionMs: 0, playing: true, startedByUserId: 'u', anchorAtMs: 1_000 }

describe('parseYoutubeLink', () => {
  it.each([
    ['https://www.youtube.com/watch?v=9bZkp7q19f0', 0],
    ['https://youtu.be/9bZkp7q19f0?si=abc&t=75', 75_000],
    ['youtube.com/shorts/9bZkp7q19f0', 0],
    ['https://m.youtube.com/live/9bZkp7q19f0?feature=share', 0],
    ['이거 봐 https://youtu.be/9bZkp7q19f0?t=1m5s ㅋㅋ', 65_000],
    ['https://music.youtube.com/watch?list=x&v=9bZkp7q19f0', 0],
  ])('reads %s', (link, startMs) => expect(parseYoutubeLink(link)).toEqual({ videoId: '9bZkp7q19f0', startMs }))
  it.each(['', 'hello', 'https://vimeo.com/1', 'https://youtube.com/@bts', 'https://www.youtube.com/watch?v=short', 'https://evil.com/youtube.com/watch?v=9bZkp7q19f0', 'https://notyoutube.com/watch?v=9bZkp7q19f0', null])('refuses %s', (link) => expect(parseYoutubeLink(link)).toBeNull())
})

describe('the list by the clock', () => {
  it('goes from song to song and round again', () => {
    expect(songAt(SONGS, 0)).toMatchObject({ index: 0, positionMs: 0 })
    expect(songAt(SONGS, 10_500)).toMatchObject({ index: 0, positionMs: 10_000 })
    expect(songAt(SONGS, 10_000 + SONG_GAP_MS + 5)).toMatchObject({ index: 1, positionMs: 5 })
    expect(songAt(SONGS, 30_000 + 2 * SONG_GAP_MS + 7)).toMatchObject({ index: 0, positionMs: 7 })
    expect(songOffsetMs(SONGS, 'bbbbbbbbbbb')).toBe(11_000)
    expect(songOffsetMs(SONGS, 'ccccccccccc')).toBeNull()
    expect(songAt([], 5)).toBeNull()
  })
})

describe('resolveWatchView', () => {
  it('moves on while playing and stands still while paused', () => {
    expect(currentPositionMs(base, 6_000)).toBe(5_000)
    expect(currentPositionMs({ ...base, playing: false, positionMs: 3_000 }, 99_000)).toBe(3_000)
  })
  it('is over after its end, and never while its length is unknown', () => {
    expect(resolveWatchView(base, SONGS, 61_000)).toMatchObject({ positionMs: 60_000 })
    expect(resolveWatchView(base, SONGS, 63_000)).toBeNull()
    expect(resolveWatchView({ ...base, durationMs: null }, SONGS, 9_000_000)).not.toBeNull()
    expect(resolveWatchView({ ...base, kind: 'off' }, SONGS, 2_000)).toBeNull()
  })
})

describe('the K-pop list', () => {
  it('has about 200 songs, each once, with a usable id, title and length', () => {
    expect(KPOP_PLAYLIST.length).toBeGreaterThanOrEqual(200)
    expect(new Set(KPOP_PLAYLIST.map((song) => song.id)).size).toBe(KPOP_PLAYLIST.length)
    for (const song of KPOP_PLAYLIST) {
      expect(isYoutubeVideoId(song.id)).toBe(true)
      expect(song.title.trim()).not.toBe('')
      expect(readDurationMs(song.ms)).toBe(song.ms)
    }
    // Stored as a 32-bit number.
    expect(songOffsetMs(KPOP_PLAYLIST, KPOP_PLAYLIST.at(-1)!.id)!).toBeLessThan(2 ** 31 - 1)
  })
})
