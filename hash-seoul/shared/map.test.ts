import { describe, expect, it } from 'vitest';
import { AVATAR_RADIUS, CHAT_RADIUS, NOTE_REACH, SPOT_TALK_MAX, TALK_JOIN_RADIUS } from './protocol.ts';
import {
  HALL_BY_ID,
  NOTE_BOARDS,
  nearestBoard,
  NOTE_BOARD_RADIUS,
  PLACES,
  PARK,
  PLAZA,
  ROADWAY,
  SPAWN,
  SPOTS,
  SPOT_ARRIVALS,
  SPOT_RADIUS,
  SPOT_STAY_MARGIN,
  STEP_LIMIT,
  TERRACE,
  TREES,
  WORLD_BOUNDS,
  freePointNear,
  heightAt,
  inRect,
  isFree,
  pointAround,
  resolveMove,
  spawnPoint,
  spotAt,
  clearLine,
  crossesCarriageway,
  findPath,
  LIGHT_SHEEP,
  openMarket,
} from './map.ts';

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

describe('walking round things', () => {
  it('finds a way round the market stalls, and walks straight when nothing is in the way', () => {
    openMarket(true);
    try {
      // Start in the aisles or beyond the gate, clear of the counters.
      for (const [fx, fz, tx, tz] of [[4, 452, -3, 398], [3, 430, -14, 400], [-14, 444, 8, 400], [4, 452, -14, 420]]) {
        expect(clearLine(fx, fz, tx, tz)).toBe(false);
        const path = findPath(fx, fz, tx, tz);
        expect(path.at(-1)).toEqual({ x: tx, z: tz });
        let at = { x: fx, z: fz };
        for (const corner of path) {
          expect(clearLine(at.x, at.z, corner.x, corner.z), `${at.x},${at.z} -> ${corner.x},${corner.z}`).toBe(true);
          at = corner;
        }
        expect(path.length).toBeLessThan(6);
      }
      expect(findPath(0, 300, 10, 300)).toEqual([{ x: 10, z: 300 }]);
    } finally {
      openMarket(false);
    }
  });

  it('walks from the square across the avenue to the far sidewalk (no seam between the areas stops it)', () => {
    let x = 10;
    for (let step = 0; step < 600; step++) x = resolveMove(x, 373, x + 0.083, 373).x;
    expect(x).toBeGreaterThan(55);
    // And back, from the far sidewalk onto the square.
    for (let step = 0; step < 600; step++) x = resolveMove(x, 380, x - 0.083, 380).x;
    expect(x).toBeLessThan(12);
    // The avenue's ends are the map's edge (nothing walkable beyond them): a walker gets right up to them.
    let z = 100;
    for (let step = 0; step < 300; step++) z = resolveMove(30, z, 30, z - 0.083).z;
    expect(z).toBeLessThan(84.5);
    expect(z).toBeGreaterThan(83.9);
    z = 600;
    for (let step = 0; step < 300; step++) z = resolveMove(30, z, 30, z + 0.083).z;
    expect(z).toBeGreaterThan(616.5);
    expect(z).toBeLessThan(617.1);
  });

  it('crosses the avenue at a crosswalk, not between the cars', () => {
    for (const [fx, fz, tx, tz] of [[10, 380, 52, 380], [10, 200, 52, 210]]) {
      expect(crossesCarriageway(fx, fz, tx, tz)).toBe(true);
      const path = findPath(fx, fz, tx, tz);
      expect(path.at(-1)).toEqual({ x: tx, z: tz });
      let at = { x: fx, z: fz };
      for (const corner of path) {
        expect(clearLine(at.x, at.z, corner.x, corner.z), `${at.x},${at.z} -> ${corner.x},${corner.z}`).toBe(true);
        expect(crossesCarriageway(at.x, at.z, corner.x, corner.z), `${at.x},${at.z} -> ${corner.x},${corner.z}`).toBe(false);
        at = corner;
      }
    }
    // Starting on the road, the way off it is straight.
    expect(findPath(30, 300, 10, 300)).toEqual([{ x: 10, z: 300 }]);
  });
});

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
    expect(isFree(100, 200)).toBe(false); // the museum across the avenue
    expect(isFree(30, 250)).toBe(true); // the avenue itself (cars hit whoever is on it)
    expect(isFree(60, 300)).toBe(true); // the sidewalk across it
    expect(isFree(62, 606)).toBe(false); // the little pavilion at the corner
    expect(TREES.some((tree) => inRect(ROADWAY, tree.x, tree.z))).toBe(false);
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

describe('the note boards', () => {
  it('finds the guestbook nearest to a point: a picture taken there is written about in it', () => {
    for (const board of NOTE_BOARDS) expect(nearestBoard(board.x + 1, board.z - 1).place).toBe(board.place);
    // By the Lights of Gratitude, on the square's west side: King Sejong's.
    expect(nearestBoard(-14, 308).place).toBe('sejong');
  });

  it('stand at every place on the map, a few steps from where a visitor lands (ahead of them, in sight), on the same level', () => {
    expect(NOTE_BOARDS.map((board) => board.place)).toEqual(PLACES.map((place) => place.id));
    for (const board of NOTE_BOARDS) {
      const place = PLACES.find((entry) => entry.id === board.place)!;
      const away = Math.hypot(board.x - place.x, board.z - place.z);
      // On the narrow bank of the north pond it stands right beside the visitor.
      expect(away, board.place).toBeGreaterThan(2);
      // Not behind the visitor: a phone shows only what is ahead.
      expect(-Math.sin(place.r) * (board.x - place.x) - Math.cos(place.r) * (board.z - place.z), board.place).toBeGreaterThan(1.5);
      expect(away, board.place).toBeLessThan(NOTE_REACH);
      expect(Math.abs(heightAt(board.x, board.z) - heightAt(place.x, place.z)), board.place).toBeLessThan(0.3);
      // It faces the people arriving.
      const facingX = -Math.sin(board.r);
      const facingZ = -Math.cos(board.r);
      expect(facingX * (place.x - board.x) + facingZ * (place.z - board.z), board.place).toBeGreaterThan(0);
    }
  });

  it('are solid, with open ground in front to stand on and read, and room to walk past', () => {
    for (const board of NOTE_BOARDS) {
      expect(isFree(board.x, board.z, AVATAR_RADIUS), board.place).toBe(false);
      const reach = NOTE_BOARD_RADIUS + 1;
      expect(isFree(board.x - Math.sin(board.r) * reach, board.z - Math.cos(board.r) * reach, AVATAR_RADIUS), board.place).toBe(true);
      let open = 0;
      for (let step = 0; step < 8; step++) {
        const angle = (step / 8) * Math.PI * 2;
        if (isFree(board.x + Math.cos(angle) * reach, board.z + Math.sin(angle) * reach, AVATAR_RADIUS)) open++;
      }
      // At a pond's edge the water takes one side.
      expect(open, board.place).toBeGreaterThanOrEqual(4);
    }
  });

  it('leave the arrival spot and the landing points open', () => {
    for (let attempt = 0; attempt < 200; attempt++) {
      const spot = spawnPoint();
      expect(isFree(spot.x, spot.z, AVATAR_RADIUS)).toBe(true);
    }
    for (const place of PLACES) expect(isFree(place.x, place.z, AVATAR_RADIUS), place.id).toBe(true);
  });
});

describe('the gathering spots', () => {
  const walkable = reachable();

  it('are many, all on the square or in its park, well apart from each other', () => {
    expect(SPOTS.length).toBeGreaterThanOrEqual(5);
    expect(new Set(SPOTS.map((spot) => spot.id)).size).toBe(SPOTS.length);
    for (const spot of SPOTS) {
      expect([PLAZA, PARK].some((area) => inRect(area, spot.x, spot.z, 2)), `${spot.id} is off the square`).toBe(true);
      for (const other of SPOTS) {
        if (other === spot) continue;
        // Far enough that nobody in one hears, or is pulled into, the other.
        expect(Math.hypot(spot.x - other.x, spot.z - other.z), `${spot.id} and ${other.id}`).toBeGreaterThan((SPOT_RADIUS + SPOT_STAY_MARGIN) * 2 + CHAT_RADIUS);
      }
    }
  });

  it('seat as many as a spot talk holds, or nearly: each seat free to sit on, inside the circle, apart from the next', () => {
    for (const spot of SPOTS) {
      expect(spot.seats.length, spot.id).toBeGreaterThanOrEqual(8);
      expect(spot.seats.length, spot.id).toBeLessThanOrEqual(SPOT_TALK_MAX);
      for (const seat of spot.seats) {
        expect(isFree(seat.x, seat.z), `${spot.id} seat at ${seat.x}, ${seat.z}`).toBe(true);
        expect(Math.hypot(seat.x - spot.x, seat.z - spot.z), spot.id).toBeLessThan(SPOT_RADIUS - 0.5);
        expect(spotAt(seat.x, seat.z)).toBe(spot.id);
        for (const other of spot.seats) {
          if (other !== seat) expect(Math.hypot(seat.x - other.x, seat.z - other.z), `${spot.id} seats`).toBeGreaterThan(0.95);
        }
      }
    }
  });

  it('can be walked into: every seat is reached on foot from the statue, up onto the decks and the steps', () => {
    for (const spot of SPOTS) {
      for (const seat of spot.seats) {
        let reached = false;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (walkable.has(`${Math.round(seat.x) + dx}:${Math.round(seat.z) + dz}`)) reached = true;
        expect(reached, `${spot.id} seat at ${seat.x}, ${seat.z} is cut off`).toBe(true);
      }
      // Every floor is one step up from the one before, never a climb.
      const heights = [0, ...spot.floors.map((floor) => floor.h)].sort((a, b) => a - b);
      for (let index = 1; index < heights.length; index++) expect(heights[index] - heights[index - 1], spot.id).toBeLessThanOrEqual(STEP_LIMIT);
    }
  });

  it('stand in a clearing: no tree inside the circle but the one a spot keeps', () => {
    for (const spot of SPOTS) {
      const inside = TREES.filter((tree) => Math.hypot(tree.x - spot.x, tree.z - spot.z) < SPOT_RADIUS + 0.5);
      expect(inside, spot.id).toEqual(spot.tree ? [spot.tree] : []);
      for (const tree of inside) for (const seat of spot.seats) expect(Math.hypot(tree.x - seat.x, tree.z - seat.z), spot.id).toBeGreaterThan(1.5);
    }
  });

  it('know who is inside, and hold on to them a little past the edge', () => {
    const spot = SPOTS[0];
    expect(spotAt(spot.x, spot.z)).toBe(spot.id);
    expect(spotAt(spot.x + SPOT_RADIUS - 0.1, spot.z)).toBe(spot.id);
    expect(spotAt(spot.x + SPOT_RADIUS + 0.3, spot.z)).toBeNull();
    expect(spotAt(spot.x + SPOT_RADIUS + 0.3, spot.z, spot.id)).toBe(spot.id);
    expect(spotAt(spot.x + SPOT_RADIUS + SPOT_STAY_MARGIN + 0.1, spot.z, spot.id)).toBeNull();
    expect(spotAt(SPAWN.x, SPAWN.z)).toBeNull();
  });

  it('drop a visitor from the map just outside the circle, looking in, with a clear walk to it', () => {
    for (const spot of SPOTS) {
      const arrival = SPOT_ARRIVALS[spot.id];
      expect(isFree(arrival.x, arrival.z, 0.9), spot.id).toBe(true);
      expect(spotAt(arrival.x, arrival.z), spot.id).toBeNull();
      const distance = Math.hypot(arrival.x - spot.x, arrival.z - spot.z);
      expect(distance, spot.id).toBeGreaterThan(SPOT_RADIUS + 1.5);
      expect(distance, spot.id).toBeLessThan(SPOT_RADIUS + 6);
      // Facing the middle.
      expect(-Math.sin(arrival.r) * (spot.x - arrival.x) - Math.cos(arrival.r) * (spot.z - arrival.z), spot.id).toBeCloseTo(distance, 3);
      // Walking straight ahead gets them inside.
      let x = arrival.x;
      let z = arrival.z;
      for (let step = 0; step < 40 && spotAt(x, z) !== spot.id; step++) {
        const next = resolveMove(x, z, x - Math.sin(arrival.r) * 0.25, z - Math.cos(arrival.r) * 0.25);
        x = next.x;
        z = next.z;
      }
      expect(spotAt(x, z), `${spot.id} cannot be walked into from where the map drops one`).toBe(spot.id);
    }
  });

  it('leave newcomers, the landmarks and the guestbooks outside: nobody lands in a talk they did not walk into', () => {
    const random = (() => {
      let state = 11;
      return () => (state = (state * 16807) % 2147483647) / 2147483647;
    })();
    for (let attempt = 0; attempt < 200; attempt++) {
      const spawn = spawnPoint(random);
      expect(spotAt(spawn.x, spawn.z)).toBeNull();
    }
    for (const place of PLACES) expect(SPOTS.every((spot) => Math.hypot(place.x - spot.x, place.z - spot.z) > SPOT_RADIUS + 4), place.id).toBe(true);
    for (const board of NOTE_BOARDS) expect(SPOTS.every((spot) => Math.hypot(board.x - spot.x, board.z - spot.z) > SPOT_RADIUS + NOTE_REACH), board.place).toBe(true);
  });
});

describe('the Christmas market', () => {
  it('stands only while it is open, and leaves the tree ring, the spots and the newcomers free', async () => {
    const { MARKET_STALLS, openMarket, isFree, SPOTS, SPOT_RADIUS, SPAWN, spawnPoint, mulberry32 } = await import('./map.ts');
    expect(MARKET_STALLS.length).toBe(32);
    const stall = MARKET_STALLS[0];
    expect(isFree(stall.x, stall.z)).toBe(true);
    openMarket(true);
    try {
      expect(isFree(stall.x, stall.z)).toBe(false);
      for (const spot of SPOTS) {
        const arrival = SPOT_ARRIVALS[spot.id];
        expect(isFree(arrival.x, arrival.z), spot.id + ' winter arrival').toBe(true);
        for(const seat of spot.seats) expect(isFree(seat.x,seat.z),spot.id+' winter seat').toBe(true);
      }
      for (const each of MARKET_STALLS) {
        for (const spot of SPOTS) expect(Math.hypot(each.x - spot.x, each.z - spot.z)).toBeGreaterThan(SPOT_RADIUS + 1.5);
      }
      // Gaps between neighbouring stalls in a row are wide enough to walk through.
      const [a, b] = MARKET_STALLS;
      expect(isFree((a.x + b.x) / 2, (a.z + b.z) / 2)).toBe(true);
      const random = mulberry32(7);
      for (let index = 0; index < 50; index++) {
        const point = spawnPoint(random);
        expect(isFree(point.x, point.z)).toBe(true);
        expect(Math.hypot(point.x - SPAWN.x, point.z - SPAWN.z)).toBeLessThan(13);
      }
    } finally {
      openMarket(false);
    }
  });
});

describe('the giving berries', () => {
  it('stand on open ground away from the gathering spots and the market, and can be walked up to', async () => {
    const { BERRIES, BERRY_REACH, BERRY_RADIUS, MARKET_STALLS, SPOTS, SPOT_RADIUS, isFree, openMarket } = await import('./map.ts');
    openMarket(true);
    try {
      for (const berry of BERRIES) {
        expect(isFree(berry.x, berry.z)).toBe(false);
        for (const spot of SPOTS) expect(Math.hypot(berry.x - spot.x, berry.z - spot.z)).toBeGreaterThan(SPOT_RADIUS + 2);
        for (const stall of MARKET_STALLS) expect(Math.hypot(berry.x - stall.x, berry.z - stall.z)).toBeGreaterThan(5);
        const reachable = [0, 1, 2, 3, 4, 5, 6, 7].some((k) => {
          const angle = (k / 8) * Math.PI * 2;
          const r = (BERRY_RADIUS + BERRY_REACH) / 2 + 0.4;
          return isFree(berry.x + Math.cos(angle) * r, berry.z + Math.sin(angle) * r);
        });
        expect(reachable, berry.id).toBe(true);
      }
  const {heightAt:level, isFree:free,clearLine:walk}=await import('./map.ts');
  expect(walk(14,439,14,506.85)).toBe(true);
  expect(free(14,508)).toBe(false);
  for(const aisle of [11.85,16.45]){
    expect(walk(14,506.85,aisle,507.1)).toBe(true);
    expect(walk(aisle,507.1,aisle,514)).toBe(true);
    expect(walk(aisle,514,14,514)).toBe(true);
  }
  expect(walk(3.5,495,14,495)).toBe(true);
  expect(level(14,460)).toBeCloseTo(-1.8);
  expect(level(14,514)).toBeCloseTo(-3.6);
  expect(free(7,492)).toBe(false);
  expect(free(10.6,511)).toBe(false);
    } finally {
      openMarket(false);
    }
  });
});

it('keeps winter scenery out of the arrival lane and releases the grounds after closing',async()=>{
  const {CAROUSEL,TIME_WHEEL,PARK_SHOPS,TREES,openMarket,isFree}=await import('./map.ts');
  const centers=[CAROUSEL,TIME_WHEEL,...PARK_SHOPS];
  for(const t of TREES) expect(Math.hypot(t.x-CAROUSEL.x,t.z-CAROUSEL.z)).toBeGreaterThan(CAROUSEL.r+1);
  openMarket(true);
  try {
    for(const p of centers) expect(isFree(p.x,p.z)).toBe(false);
    for(let z=394;z<432;z++) expect(isFree(8,z)).toBe(true);
    for(const x of [-13,-3])for(let z=440;z<=444;z++)expect(isFree(x,z)).toBe(true);
    expect(isFree(-8,442)).toBe(false);
    expect(isFree(2,590)).toBe(true);
    expect(isFree(4,590)).toBe(false);
  } finally { openMarket(false); }
  for(const p of centers) expect(isFree(p.x,p.z)).toBe(true);
});

it('keeps the train seats in the carriage and the reading area on the lower court',()=>{
  expect(SPOTS.filter(s=>['chorong','yeolin','sejongdan'].includes(s.id))).toHaveLength(0);
  for(const id of ['sup','neuti']){
    const spot=SPOTS.find(s=>s.id===id)!;
    expect(spot.seats).toHaveLength(8);
    for(const seat of spot.seats){
      expect(heightAt(seat.x,seat.z)).toBeCloseTo(id==='sup'?.44:-3.6);
      expect(Math.sign(Math.sin(seat.r))).toBe(Math.sign(seat.x-spot.x));
      expect(spot.seats.some(other=>other.z===seat.z && other.x!==seat.x)).toBe(true);
    }
    if(id==='sup')expect(spotAt(spot.x+4,spot.z)).toBeNull();
  }
});
describe('the busking stage at the square\'s north tip', () => {
  it('takes the whole north end of the square as one place, clear of the gathering spots and of the way in', async () => {
    const { BUSKING, CROSSING, SPOTS, SPOT_RADIUS, isFree, spotAt } = await import('./map.ts');
    const { zone, stage } = BUSKING;
    // Nobody walks through the stage; the paving before it is free.
    expect(isFree((stage.x0 + stage.x1) / 2, (stage.z0 + stage.z1) / 2)).toBe(false);
    let free = 0;
    for (let x = zone.x0 + 1; x < zone.x1; x += 1) for (let z = stage.z1 + 1; z < zone.z1; z += 1) if (isFree(x, z)) free++;
    expect(free).toBeGreaterThan(1500);
    // The way from the gate's crosswalk onto the square is open.
    for (let x = CROSSING.x0 + 0.5; x < CROSSING.x1; x += 1) expect(isFree(x, CROSSING.z1 + 3)).toBe(true);
    expect(spotAt(BUSKING.x, BUSKING.z)).toBe('busking');
    expect(spotAt(BUSKING.x, zone.z1 + 0.5)).toBeNull();
    expect(spotAt(BUSKING.x, zone.z1 + 0.5, 'busking')).toBe('busking');
    // Far larger than a gathering spot, and none of them inside it.
    expect((zone.x1 - zone.x0) * (zone.z1 - zone.z0)).toBeGreaterThan(10 * Math.PI * SPOT_RADIUS ** 2);
    for (const spot of SPOTS) expect(spotAt(spot.x, spot.z)).toBe(spot.id);
    for (const spot of SPOTS) expect(spot.x + SPOT_RADIUS < zone.x0 || spot.z - SPOT_RADIUS > zone.z1 || spot.z + SPOT_RADIUS < zone.z0 || spot.x - SPOT_RADIUS > zone.x1).toBe(true);
  });
});

describe('the palace keeps hours', () => {
  it('is open from 07:00 to 19:00 Seoul time; shut, nobody stands past the gate\'s doors', async () => {
    const { PALACE_DOOR_Z, PALACE_HOURS_BOARD, isFree, palaceOpenAt, shutPalace } = await import('./map.ts');
    expect([6, 7, 12, 18, 19, 23, 0].map(palaceOpenAt)).toEqual([false, true, true, true, false, false, false]);
    // The board stands in nobody's way onto the gate's platform, and is not walked through.
    expect(isFree(PALACE_HOURS_BOARD.x, PALACE_HOURS_BOARD.z)).toBe(false);
    expect(isFree(0, PALACE_HOURS_BOARD.z)).toBe(true);
    expect(isFree(0, 0)).toBe(true);
    expect(isFree(0, -30)).toBe(true);
    shutPalace(true);
    try {
      expect(isFree(0, 0)).toBe(false);
      expect(isFree(0, -30)).toBe(false);
      expect(isFree(0, PALACE_DOOR_Z + 2)).toBe(true);
    } finally {
      shutPalace(false);
    }
  });
});

it('keeps the balloon sheep walkable underneath but blocks the feet and sign', () => {
  const {x,z,legOffsets,legX,signZ}=LIGHT_SHEEP;
  openMarket(true);
  try {
    for(let dz=-14;dz<=3;dz++) expect(isFree(x,z+dz)).toBe(true);
    for(const side of [-1,1]) for(const dz of legOffsets)
      expect(isFree(x+side*legX,z+dz)).toBe(false);
    expect(isFree(x,z+signZ)).toBe(false);
  } finally {
    openMarket(false);
  }
});
