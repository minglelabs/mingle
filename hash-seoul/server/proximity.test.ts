import { describe, expect, it } from 'vitest';
import { TalkGroups } from './proximity.ts';

const make = (maxSize = 8) => new TalkGroups({ joinRadius: 6, leaveRadius: 9.5, maxSize });

describe('TalkGroups', () => {
  it('puts two people who come close into one talk', () => {
    const groups = make();
    expect(groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 20, z: 0 }]).moved).toEqual([]);
    const update = groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 5, z: 0 }]);
    expect(update.moved.sort()).toEqual([1, 2]);
    expect(groups.groupIdOf(1)).toBe(groups.groupIdOf(2));
    expect(groups.groupIdOf(1)).not.toBeNull();
  });

  it('keeps a talk between the join and the leave radius, and ends it beyond', () => {
    const groups = make();
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 5, z: 0 }]);
    const talk = groups.groupIdOf(1);
    // 8 m apart: too far to start a talk, close enough to keep one.
    expect(groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 8, z: 0 }]).moved).toEqual([]);
    expect(groups.groupIdOf(2)).toBe(talk);
    const update = groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 10, z: 0 }]);
    expect(update.moved.sort()).toEqual([1, 2]);
    expect(groups.groupIdOf(1)).toBeNull();
    expect(groups.groupIds()).toEqual([]);
  });

  it('lets a third person join an existing talk without moving the others', () => {
    const groups = make();
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 4, z: 0 }]);
    const talk = groups.groupIdOf(1)!;
    const update = groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 4, z: 0 }, { id: 3, x: 8, z: 0 }]);
    expect(update.moved).toEqual([3]);
    expect(update.touched).toEqual([talk]);
    expect(groups.membersOf(talk).sort()).toEqual([1, 2, 3]);
  });

  it('holds a chain together through the person in the middle', () => {
    const groups = make();
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 5, z: 0 }, { id: 3, x: 10, z: 0 }]);
    expect(new Set([groups.groupIdOf(1), groups.groupIdOf(2), groups.groupIdOf(3)]).size).toBe(1);
    // The middle person leaves: the two ends are 10 m apart, out of each other's reach.
    const update = groups.update([{ id: 1, x: 0, z: 0 }, { id: 3, x: 10, z: 0 }]);
    // The one who left counts as moved too: their talk ended.
    expect(update.moved.sort()).toEqual([1, 2, 3]);
    expect(groups.groupIdOf(1)).toBeNull();
    expect(groups.groupIdOf(3)).toBeNull();
  });

  it('never grows a talk past its size limit', () => {
    const groups = make(3);
    const crowd = [0, 1, 2, 3, 4].map((id) => ({ id, x: id * 0.5, z: 0 }));
    groups.update(crowd);
    for (const groupId of groups.groupIds()) expect(groups.membersOf(groupId).length).toBeLessThanOrEqual(3);
    // Everybody but at most one leftover is talking with somebody.
    expect(crowd.filter((person) => groups.groupIdOf(person.id)).length).toBeGreaterThanOrEqual(4);
  });

  it('merges two talks that walk into each other', () => {
    const groups = make();
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 3, z: 0 }, { id: 3, x: 40, z: 0 }, { id: 4, x: 43, z: 0 }]);
    expect(groups.groupIds().length).toBe(2);
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 3, z: 0 }, { id: 3, x: 6, z: 0 }, { id: 4, x: 9, z: 0 }]);
    expect(groups.groupIds().length).toBe(1);
    expect(groups.membersOf(groups.groupIds()[0]).sort()).toEqual([1, 2, 3, 4]);
  });

  it('forgets somebody who disconnected', () => {
    const groups = make();
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 3, z: 0 }, { id: 3, x: 5, z: 0 }]);
    const update = groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 3, z: 0 }]);
    expect(groups.groupIdOf(3)).toBeNull();
    expect(update.touched.length).toBe(1);
    expect(groups.membersOf(update.touched[0]).sort()).toEqual([1, 2]);
  });

  it('is stable when nobody moves', () => {
    const groups = make();
    const points = [{ id: 1, x: 0, z: 0 }, { id: 2, x: 3, z: 0 }, { id: 3, x: 30, z: 0 }];
    groups.update(points);
    for (let round = 0; round < 5; round++) {
      const update = groups.update(points);
      expect(update.moved).toEqual([]);
      expect(update.touched).toEqual([]);
    }
  });
});

describe('TalkGroups with zones (the gathering spots)', () => {
  const make = () => new TalkGroups({ joinRadius: 6, leaveRadius: 9.5, maxSize: 8, zoneMaxSize: 12 });

  it('puts everybody of a zone in one talk, however far apart they are in it', () => {
    const groups = make();
    groups.update([
      { id: 1, x: 0, z: 0, zone: 'deck' },
      { id: 2, x: 13, z: 0, zone: 'deck' },
      { id: 3, x: 6, z: 6, zone: 'deck' },
    ]);
    expect(groups.groupIdOf(1)).not.toBeNull();
    expect(groups.groupIdOf(2)).toBe(groups.groupIdOf(1));
    expect(groups.groupIdOf(3)).toBe(groups.groupIdOf(1));
  });

  it('leaves somebody alone in a zone without a talk, and starts one when a second person steps in', () => {
    const groups = make();
    expect(groups.update([{ id: 1, x: 0, z: 0, zone: 'deck' }, { id: 2, x: 20, z: 0 }]).moved).toEqual([]);
    expect(groups.groupIdOf(1)).toBeNull();
    const update = groups.update([{ id: 1, x: 0, z: 0, zone: 'deck' }, { id: 2, x: 12, z: 0, zone: 'deck' }]);
    expect(update.moved.sort()).toEqual([1, 2]);
    expect(groups.groupIdOf(1)).toBe(groups.groupIdOf(2));
  });

  it('keeps two zones apart, and people far outside a zone out of it', () => {
    const groups = make();
    groups.update([
      { id: 1, x: 0, z: 0, zone: 'deck' },
      { id: 2, x: 5, z: 0, zone: 'deck' },
      { id: 3, x: 60, z: 0, zone: 'fire' },
      { id: 4, x: 64, z: 0, zone: 'fire' },
      { id: 5, x: 30, z: 0 },
    ]);
    expect(groups.groupIdOf(1)).toBe(groups.groupIdOf(2));
    expect(groups.groupIdOf(3)).toBe(groups.groupIdOf(4));
    expect(groups.groupIdOf(1)).not.toBe(groups.groupIdOf(3));
    expect(groups.groupIdOf(5)).toBeNull();
  });

  it('keeps a talk two people walked in with: one steps into the zone first, the talk does not break', () => {
    const groups = make();
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 2, z: 0 }]);
    const talk = groups.groupIdOf(1);
    expect(talk).not.toBeNull();
    expect(groups.update([{ id: 1, x: 4, z: 0, zone: 'deck' }, { id: 2, x: 2, z: 0 }]).moved).toEqual([]);
    expect(groups.update([{ id: 1, x: 6, z: 0, zone: 'deck' }, { id: 2, x: 5, z: 0, zone: 'deck' }]).moved).toEqual([]);
    expect(groups.groupIdOf(1)).toBe(talk);
    expect(groups.groupIdOf(2)).toBe(talk);
  });

  it('lets a zone hold more people than a chance meeting does, up to its own limit', () => {
    const groups = make();
    const inZone = (count: number) => Array.from({ length: count }, (_, index) => ({ id: index + 1, x: index, z: 0, zone: 'deck' }));
    groups.update(inZone(12));
    expect(new Set(inZone(12).map((point) => groups.groupIdOf(point.id))).size).toBe(1);
    expect(groups.membersOf(groups.groupIdOf(1)!).length).toBe(12);
    // A thirteenth stays out of it.
    groups.update(inZone(13));
    expect(groups.membersOf(groups.groupIdOf(1)!).length).toBe(12);
    expect(groups.groupIdOf(13)).toBeNull();
    // Outside any zone the limit is the usual one.
    const open = make();
    open.update(Array.from({ length: 10 }, (_, index) => ({ id: index + 1, x: index * 0.5, z: 0 })));
    expect(Math.max(...open.groupIds().map((id) => open.membersOf(id).length))).toBe(8);
  });

  it('ends the talk for whoever walks out of the zone and away', () => {
    const groups = make();
    groups.update([{ id: 1, x: 0, z: 0, zone: 'deck' }, { id: 2, x: 12, z: 0, zone: 'deck' }, { id: 3, x: 6, z: 0, zone: 'deck' }]);
    const talk = groups.groupIdOf(1);
    const update = groups.update([{ id: 1, x: 0, z: 0, zone: 'deck' }, { id: 2, x: 30, z: 0 }, { id: 3, x: 6, z: 0, zone: 'deck' }]);
    expect(update.moved).toEqual([2]);
    expect(groups.groupIdOf(2)).toBeNull();
    expect(groups.groupIdOf(1)).toBe(talk);
    expect(groups.groupIdOf(3)).toBe(talk);
  });
});

describe('TalkGroups with linked people (a pinned talk)', () => {
  const pinned = (pairs: Array<[number, number]>) => (a: number, b: number) => pairs.some(([p, q]) => (p === a && q === b) || (p === b && q === a));

  it('keeps linked people one talk however far apart, and starts one for them at any distance', () => {
    const groups = new TalkGroups({ joinRadius: 6, leaveRadius: 9.5, maxSize: 8, linked: pinned([[1, 2]]) });
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 300, z: 0 }]);
    expect(groups.groupIdOf(1)).not.toBeNull();
    expect(groups.groupIdOf(1)).toBe(groups.groupIdOf(2));
  });

  it('lets a stranger who walks up to one of them join, and puts the linked pair first when the talk is full', () => {
    const groups = new TalkGroups({ joinRadius: 6, leaveRadius: 9.5, maxSize: 3, linked: pinned([[1, 2]]) });
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 300, z: 0 }, { id: 3, x: 2, z: 0 }]);
    const talk = groups.groupIdOf(1);
    expect(groups.membersOf(talk!).sort()).toEqual([1, 2, 3]);
    // A fourth walks up to the far one: the talk is full, the pair stays together.
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 300, z: 0 }, { id: 3, x: 2, z: 0 }, { id: 4, x: 301, z: 0 }]);
    expect(groups.groupIdOf(2)).toBe(talk);
    expect(groups.groupIdOf(4)).toBeNull();
  });

  it('breaks the talk apart once they are no longer linked', () => {
    let pairs: Array<[number, number]> = [[1, 2]];
    const groups = new TalkGroups({ joinRadius: 6, leaveRadius: 9.5, maxSize: 8, linked: (a, b) => pinned(pairs)(a, b) });
    groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 300, z: 0 }]);
    pairs = [];
    const update = groups.update([{ id: 1, x: 0, z: 0 }, { id: 2, x: 300, z: 0 }]);
    expect(update.moved.sort()).toEqual([1, 2]);
    expect(groups.groupIds()).toEqual([]);
  });
});
