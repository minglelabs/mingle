import { describe, expect, it } from 'vitest';
import { SPEAKER_LINGER_MS, nextSpeakers, type SpeakerEntry } from './speakers.ts';

const ids = (entries: SpeakerEntry[]) => entries.map((entry) => `${entry.id}${entry.speaking ? '' : '~'}`);

describe('the speaker list', () => {
  it('keeps who spoke first on top, and adds the next under them', () => {
    let list = nextSpeakers([], [{ id: 2, name: 'Emma' }], 0);
    list = nextSpeakers(list, [{ id: 1, name: '하늘' }, { id: 2, name: 'Emma' }], 100);
    expect(ids(list)).toEqual(['2', '1']);
  });

  it('lets somebody who stopped fade for a moment, then drops them', () => {
    let list = nextSpeakers([], [{ id: 1, name: '하늘' }, { id: 2, name: 'Emma' }], 0);
    list = nextSpeakers(list, [{ id: 2, name: 'Emma' }], 500);
    expect(ids(list)).toEqual(['1~', '2']);
    // Speaking again within the moment: back in place, not at the bottom.
    list = nextSpeakers(list, [{ id: 1, name: '하늘' }, { id: 2, name: 'Emma' }], 800);
    expect(ids(list)).toEqual(['1', '2']);
    list = nextSpeakers(list, [], 900);
    list = nextSpeakers(list, [], 900 + SPEAKER_LINGER_MS);
    expect(list).toEqual([]);
  });

  it('shows four at most, dropping the faded ones first', () => {
    let list = nextSpeakers([], [1, 2, 3, 4].map((id) => ({ id, name: `P${id}` })), 0);
    list = nextSpeakers(list, [2, 3, 4, 5].map((id) => ({ id, name: `P${id}` })), 100);
    expect(ids(list)).toEqual(['2', '3', '4', '5']);
    list = nextSpeakers(list, [2, 3, 4, 5, 6].map((id) => ({ id, name: `P${id}` })), 200);
    expect(ids(list)).toEqual(['2', '3', '4', '5']);
  });
});
