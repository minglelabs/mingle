import { describe, expect, it } from 'vitest';
import { AVATAR_RADIUS, TALK_JOIN_RADIUS } from './protocol.ts';
import { HALL_BY_ID, PLACES, SPAWN, STEP_LIMIT, TERRACE, TREES, WORLD_BOUNDS, freePointNear, heightAt, isFree, pointAround, resolveMove, spawnPoint } from './map.ts';

/** Everywhere somebody can walk to from the spawn point, on a 1 m grid. */
function reachable(): Set<string> {
  const key = (x: number, z: number) => `${x}:${z}`;
  const start: [number, number] = [Math.round(SPAWN.x), Math.round(SPAWN.z)];
  const seen = new Set<string>([key(...start)]);
  const queue: Array<[number, number]> = [start];
  while (queue.length) {
    const [x, z] = queue.pop()!;
    const here = heightAt(x, z);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const nz = z + dz;
      const id = key(nx, nz);
      if (seen.has(id)) continue;
      if (nx < WORLD_BOUNDS.x0 || nx > WORLD_BOUNDS.x1 || nz < WORLD_BOUNDS.z0 || nz > WORLD_BOUNDS.z1) continue;
      if (!isFree(nx, nz, AVATAR_RADIUS) || Math.abs(heightAt(nx, nz) - here) > STEP_LIMIT) continue;
      seen.add(id);
      queue.push([nx, nz]);
    }
  }
  return seen;
}

describe('the map', () => {
  const walkable = reachable();
  const near = (x: number, z: number) => {
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (walkable.has(`${Math.round(x) + dx}:${Math.round(z) + dz}`)) return true;
    return false;
  };

  it('lets newcomers arrive on open ground', () => {
    expect(isFree(SPAWN.x, SPAWN.z)).toBe(true);
    for (let round = 0; round < 50; round++) {
      const spot = spawnPoint();
      expect(isFree(spot.x, spot.z)).toBe(true);
    }
  });

  it('has every landmark on the map standing on open ground', () => {
    for (const place of PLACES) expect(isFree(place.x, place.z), place.id).toBe(true);
  });

  it('can be walked from the statue to every landmark (every gate and doorway is open)', () => {
    for (const place of PLACES) expect(near(place.x, place.z), `${place.id} is cut off`).toBe(true);
  });

  it('is big: the square and the palace together are several hundred meters of walking', () => {
    expect(walkable.size).toBeGreaterThan(60_000);
  });

  it('keeps people out of halls, walls, water and off the edge', () => {
    const hall = HALL_BY_ID.geunjeongjeon;
    expect(isFree(hall.x, hall.z)).toBe(false);
    expect(isFree(-120, -160)).toBe(false); // the banquet pond
    expect(isFree(100, 200)).toBe(false); // the avenue east of the square
    expect(isFree(WORLD_BOUNDS.x1 + 5, 0)).toBe(false);
    expect(isFree(-80, -20)).toBe(true); // a lawn inside the first court
  });

  it('slides along a wall instead of stopping dead', () => {
    // Walking north-east into the palace's south wall, east of the gate: the northward part is blocked, the eastward part goes on.
    const move = resolveMove(20, 8, 20.5, 5.5);
    expect(move.blocked).toBe(true);
    expect(move.x).toBeCloseTo(20.5);
    expect(move.z).toBeCloseTo(8);
  });

  it('needs the stairs to get onto the throne hall terrace', () => {
    const [lower] = TERRACE.tiers;
    const edgeZ = TERRACE.z + lower.d / 2;
    // Beside the stairs: a 1.2 m wall of stone.
    const blocked = resolveMove(TERRACE.x + 20, edgeZ + 1, TERRACE.x + 20, edgeZ - 0.5);
    expect(blocked.z).toBeCloseTo(edgeZ + 1);
    // On the stairs the height climbs gradually.
    const below = heightAt(TERRACE.x, edgeZ + TERRACE.stairRun);
    const middle = heightAt(TERRACE.x, edgeZ + TERRACE.stairRun / 2);
    const top = heightAt(TERRACE.x, edgeZ - 0.5);
    expect(below).toBeLessThan(0.2);
    expect(middle).toBeGreaterThan(0.3);
    expect(top).toBeCloseTo(lower.h);
    expect(heightAt(TERRACE.x, TERRACE.z + 14)).toBeCloseTo(TERRACE.tiers[1].h);
  });

  it('keeps trees off the main walk', () => {
    for (const tree of TREES) {
      const onAxis = Math.abs(tree.x) < 6 && tree.z < 344 && tree.z > -340;
      expect(onAxis, `tree at ${tree.x},${tree.z}`).toBe(false);
    }
    expect(TREES.length).toBeGreaterThan(200);
  });

  it('finds a free spot next to a landmark for somebody arriving from the map', () => {
    for (const place of PLACES) {
      const spot = freePointNear(place.x, place.z, 2.5);
      expect(isFree(spot.x, spot.z), place.id).toBe(true);
    }
  });

  it('brings somebody near a person without landing in their talk', () => {
    // A person standing at each landmark; the visitor comes from the statue or from the far end of the palace.
    for (const place of PLACES) {
      for (const from of [SPAWN, { x: 10, z: -381 }]) {
        const spot = pointAround(place.x, place.z, 11, from.x, from.z);
        expect(spot, place.id).not.toBeNull();
        const distance = Math.hypot(spot!.x - place.x, spot!.z - place.z);
        expect(isFree(spot!.x, spot!.z), place.id).toBe(true);
        expect(distance, place.id).toBeGreaterThan(TALK_JOIN_RADIUS);
        expect(distance, place.id).toBeLessThanOrEqual(11.01);
      }
    }
  });

  it('arrives on the side the visitor came from when that side is open', () => {
    // On the open square, coming from the south: the spot is south of the person.
    const spot = pointAround(0, 280, 11, 0, 340)!;
    expect(spot.x).toBeCloseTo(0);
    expect(spot.z).toBeCloseTo(291);
  });

  it('gives up rather than drop somebody into a wall', () => {
    const hall = HALL_BY_ID.geunjeongjeon;
    expect(pointAround(hall.x, hall.z, 2, 0, 0, 2)).toBeNull();
  });
});
