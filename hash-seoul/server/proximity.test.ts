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
    expect(update.moved.sort()).toEqual([1, 3]);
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
