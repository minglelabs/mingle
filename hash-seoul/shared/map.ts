// The one map: Gwanghwamun Square in the south, through Gwanghwamun gate into
// Gyeongbokgung palace, up to Hyangwonjeong pond in the north. Units are
// meters, x grows east, z grows SOUTH (three.js looks down -z, so north is
// "forward"), the gate's center is the origin.
//
// Distances are about 0.45 of the real ones (the real walk from the Yi
// Sun-sin statue to Hyangwonjeong is ~1.5 km) while buildings keep close to
// their real size, so the place reads right at a hamster's eye level.
//
// This file is both what is drawn (src/world reads the specs) and what blocks
// a walk (isFree / heightAt), so the two cannot drift apart. The server uses
// it too, for spawn points and for the demo bots.

import { AVATAR_RADIUS } from './protocol.ts';

export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type Circle = { x: number; z: number; r: number };

export const WORLD_BOUNDS: Rect = { x0: -240, x1: 240, z0: -560, z1: 420 };
export const PALACE: Rect = { x0: -160, x1: 160, z0: -470, z1: 0 };
export const PLAZA: Rect = { x0: -36, x1: 36, z0: 72, z1: 344 };
export const WOLDAE: Rect = { x0: -14, x1: 14, z0: 7.5, z1: 50 };
export const CROSSING: Rect = { x0: -24, x1: 24, z0: 49, z1: 73 };

const rect = (x0: number, x1: number, z0: number, z1: number): Rect => ({
  x0: Math.min(x0, x1),
  x1: Math.max(x0, x1),
  z0: Math.min(z0, z1),
  z1: Math.max(z0, z1),
});
const around = (x: number, z: number, w: number, d: number): Rect => rect(x - w / 2, x + w / 2, z - d / 2, z + d / 2);

// ---------------------------------------------------------------- buildings

export type HallKind = 'hall' | 'gate' | 'open';

export type HallSpec = {
  id: string;
  x: number;
  z: number;
  /** Footprint of the body: w along x, d along z. The ridge runs along the longer side. */
  w: number;
  d: number;
  /** Height of the walls / columns under the eaves. */
  bodyH: number;
  /** 2 = a second, smaller roof on top (throne hall, the main gates). */
  tiers: 1 | 2;
  roofH: number;
  overhang: number;
  /** Stone base the body stands on: its height and how far it sticks out. */
  base: number;
  baseMargin: number;
  kind: HallKind;
  /** Gates only: walk-through openings along z, as [x0, x1] offsets from the center. */
  passages?: Array<[number, number]>;
  /** Stone gate base under a wooden pavilion (Gwanghwamun): its height. */
  stoneGate?: number;
};

const hall = (id: string, x: number, z: number, w: number, d: number, more: Partial<HallSpec> = {}): HallSpec => ({
  id,
  x,
  z,
  w,
  d,
  bodyH: 4.6,
  tiers: 1,
  roofH: 4.4,
  overhang: 2.4,
  base: 0.4,
  baseMargin: 2.2,
  kind: 'hall',
  ...more,
});

const GATE_PASSAGES: Array<[number, number]> = [
  [-9.6, -5.4],
  [-2.7, 2.7],
  [5.4, 9.6],
];

export const HALLS: HallSpec[] = [
  // The main gate: a stone base with three arches, a two-roofed pavilion on top.
  hall('gwanghwamun', 0, 0, 42, 14, {
    kind: 'gate',
    stoneGate: 8.6,
    bodyH: 4.2,
    tiers: 2,
    roofH: 4.6,
    overhang: 3.2,
    base: 0,
    baseMargin: 0,
    passages: [
      [-11.4, -6.6],
      [-3, 3],
      [6.6, 11.4],
    ],
  }),
  hall('heungnyemun', 0, -70, 26, 10, { kind: 'gate', bodyH: 5.4, tiers: 2, roofH: 4.4, overhang: 3, base: 0.3, baseMargin: 2, passages: GATE_PASSAGES }),
  hall('geunjeongmun', 0, -130, 24, 10, { kind: 'gate', bodyH: 5.2, tiers: 2, roofH: 4.2, overhang: 3, base: 0.3, baseMargin: 2, passages: GATE_PASSAGES }),
  // The throne hall, on its two-tier stone terrace (see TERRACE below).
  hall('geunjeongjeon', 0, -186, 30, 21, { bodyH: 7.2, tiers: 2, roofH: 6.4, overhang: 4, base: 0, baseMargin: 0 }),
  hall('sajeongjeon', 0, -266, 24, 12, { bodyH: 5, roofH: 5.2, overhang: 3, baseMargin: 3 }),
  hall('manchunjeon', 34, -266, 14, 9),
  hall('cheonchujeon', -34, -266, 14, 9),
  hall('gangnyeongjeon', 0, -306, 32, 13, { bodyH: 5, roofH: 5.2, overhang: 3, baseMargin: 4 }),
  hall('yeonsaengjeon', 38, -306, 10, 15),
  hall('gyeongseongjeon', -38, -306, 10, 15),
  hall('gyotaejeon', 0, -346, 28, 12, { bodyH: 4.8, roofH: 5, overhang: 3, baseMargin: 3 }),
  hall('jagyeongjeon', 98, -350, 26, 12, { baseMargin: 3 }),
  hall('jaseondang', 104, -206, 18, 10),
  hall('bihyeongak', 104, -232, 16, 9),
  hall('sujeongjeon', -112, -118, 30, 12, { bodyH: 5, roofH: 5, overhang: 3, baseMargin: 4 }),
  hall('jipgyeongdang', -100, -424, 22, 11),
  hall('geoncheonggung', 92, -432, 22, 11),
  // The banquet pavilion on its pond island: open underneath, stone pillars only.
  hall('gyeonghoeru', -104, -196, 26, 34, { kind: 'open', bodyH: 9, roofH: 7.4, overhang: 4.2, base: 0, baseMargin: 0 }),
];

export const HALL_BY_ID: Record<string, HallSpec> = Object.fromEntries(HALLS.map((spec) => [spec.id, spec]));

/** The throne hall's terrace (woldae): two stone tiers with stairs on all four sides. */
export const TERRACE = {
  x: 0,
  z: -186,
  tiers: [
    { w: 54, d: 50, h: 1.2 },
    { w: 44, d: 40, h: 2.4 },
  ],
  stairW: 10,
  stairRun: 3.6,
};

/** Five-roofed tower in the north-east (the folk museum's pagoda). */
export const PAGODA = { x: 128, z: -418, base: 15, tiers: 5 };

/** Hexagonal pavilion on the island of the north pond. */
export const HYANGWONJEONG = { x: 10, z: -418, r: 4.2, islandR: 8.5 };

// ---------------------------------------------------------------- walls

export type WallSpec = {
  /** Axis-aligned center line. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** 'outer' = the palace's stone wall, 'corridor' = a roofed gallery around a court. */
  kind: 'outer' | 'corridor';
};

const wall = (x0: number, z0: number, x1: number, z1: number, kind: WallSpec['kind']): WallSpec => ({ x0, z0, x1, z1, kind });

export const WALLS: WallSpec[] = [
  // Outer wall. The south side leaves room for the main gate's stone base.
  wall(-160, 0, -21, 0, 'outer'),
  wall(21, 0, 160, 0, 'outer'),
  wall(-160, -470, 160, -470, 'outer'),
  wall(-160, -470, -160, 0, 'outer'),
  wall(160, -470, 160, 0, 'outer'),
  // First court: the Heungnyemun line and its side galleries.
  wall(-82, -70, -13, -70, 'corridor'),
  wall(13, -70, 82, -70, 'corridor'),
  wall(-82, -70, -82, -84, 'corridor'),
  wall(-82, -90, -82, -130, 'corridor'),
  wall(82, -70, 82, -84, 'corridor'),
  wall(82, -90, 82, -130, 'corridor'),
  // The Geunjeongmun line, with a small side gate on each side.
  wall(-82, -130, -44, -130, 'corridor'),
  wall(-39, -130, -12, -130, 'corridor'),
  wall(12, -130, 39, -130, 'corridor'),
  wall(44, -130, 82, -130, 'corridor'),
  // Throne hall court.
  wall(-66, -130, -66, -183, 'corridor'),
  wall(-66, -190, -66, -240, 'corridor'),
  wall(66, -130, 66, -183, 'corridor'),
  wall(66, -190, 66, -240, 'corridor'),
  wall(-66, -240, -6, -240, 'corridor'),
  wall(6, -240, 66, -240, 'corridor'),
];

export const WALL_THICKNESS: Record<WallSpec['kind'], number> = { outer: 2.4, corridor: 4.6 };
export const WALL_HEIGHT: Record<WallSpec['kind'], number> = { outer: 5.2, corridor: 3.8 };

// ---------------------------------------------------------------- water

export type PondSpec = { id: string; rect: Rect };

export const GYEONGHOERU_POND = rect(-152, -80, -246, -150);
export const GYEONGHOERU_ISLAND = rect(-121, -89, -216, -176);
export const HYANGWON_POND = rect(-24, 44, -452, -384);
export const STREAM = rect(-79.5, 79.5, -104, -98);

export const WATER: Rect[] = [GYEONGHOERU_POND, HYANGWON_POND, STREAM];

/** Small pine islands in the west pond (only drawn; nobody walks there). */
export const POND_ISLETS: Circle[] = [
  { x: -138, z: -168, r: 5.5 },
  { x: -138, z: -226, r: 5.5 },
];

export type BridgeSpec = { id: string; rect: Rect; axis: 'x' | 'z'; hump: number };

export const BRIDGES: BridgeSpec[] = [
  { id: 'yeongjegyo', rect: rect(-5.5, 5.5, -105.5, -96.5), axis: 'z', hump: 0.5 },
  { id: 'gyeonghoeru-1', rect: rect(-89.5, -79, -184, -180), axis: 'x', hump: 0 },
  { id: 'gyeonghoeru-2', rect: rect(-89.5, -79, -198, -194), axis: 'x', hump: 0 },
  { id: 'gyeonghoeru-3', rect: rect(-89.5, -79, -212, -208), axis: 'x', hump: 0 },
  { id: 'chwihyanggyo', rect: rect(7.4, 12.6, -453, -425), axis: 'z', hump: 0.7 },
];

const HYANGWON_ISLAND = around(HYANGWONJEONG.x, HYANGWONJEONG.z, HYANGWONJEONG.islandR * 2 - 1, HYANGWONJEONG.islandR * 2 - 1);

/** Where a walker stands over water: bridges and islands. */
const OVER_WATER: Rect[] = [...BRIDGES.map((bridge) => bridge.rect), GYEONGHOERU_ISLAND, HYANGWON_ISLAND];

// ---------------------------------------------------------------- statues & props

export const SEJONG_STATUE = { x: 0, z: 212 };
export const YI_STATUE = { x: 0, z: 318 };
export const HAETAE: Circle[] = [
  { x: -19, z: 56, r: 1.7 },
  { x: 19, z: 56, r: 1.7 },
];
export const FOUNTAIN = rect(-9, 9, 296, 310);

// ---------------------------------------------------------------- walkable

const INTERIOR = rect(PALACE.x0 + 3, PALACE.x1 - 3, PALACE.z0 + 3, -6.5);

const gwanghwamun = HALL_BY_ID.gwanghwamun;

export const WALKABLE: Rect[] = [
  PLAZA,
  CROSSING,
  // In front of the gate: the stone platform and the strip along the wall.
  rect(-30, 30, 6.5, 51),
  ...(gwanghwamun.passages ?? []).map(([a, b]) => rect(a, b, -8, 8)),
  INTERIOR,
];

const blockRects: Rect[] = [];
const blockCircles: Circle[] = [];

for (const spec of HALLS) {
  if (spec.id === 'gwanghwamun') continue; // its base is simply not walkable (see WALKABLE)
  if (spec.kind === 'open') continue;
  const body = around(spec.x, spec.z, spec.w, spec.d);
  if (spec.kind === 'gate' && spec.passages) {
    // The piers between the doorways.
    const edges = [-spec.w / 2, ...spec.passages.flat(), spec.w / 2];
    for (let index = 0; index < edges.length; index += 2) {
      blockRects.push(rect(spec.x + edges[index], spec.x + edges[index + 1], body.z0, body.z1));
    }
  } else {
    blockRects.push(body);
  }
}

for (const spec of WALLS) {
  if (spec.kind !== 'corridor') continue;
  // Thick across, exact along: the gaps between two pieces are the doorways.
  const half = WALL_THICKNESS.corridor / 2;
  if (spec.x0 === spec.x1) blockRects.push(rect(spec.x0 - half, spec.x0 + half, spec.z0, spec.z1));
  else blockRects.push(rect(spec.x0, spec.x1, spec.z0 - half, spec.z0 + half));
}

// Statues, their plinths, and other solid things.
blockRects.push(around(SEJONG_STATUE.x, SEJONG_STATUE.z, 10, 8));
blockCircles.push({ x: YI_STATUE.x, z: YI_STATUE.z, r: 4.2 });
blockCircles.push(...HAETAE);
blockCircles.push({ x: HYANGWONJEONG.x, z: HYANGWONJEONG.z, r: HYANGWONJEONG.r });
blockRects.push(around(PAGODA.x, PAGODA.z, PAGODA.base, PAGODA.base));
// The terraced flower garden behind the queen's hall.
export const AMISAN = rect(-20, 20, -378, -362);
blockRects.push(AMISAN);

/** Stone pillars under the banquet pavilion: 6 x 8, walkable between them. */
export const GYEONGHOERU_PILLARS: Circle[] = [];
{
  const spec = HALL_BY_ID.gyeonghoeru;
  for (let ix = 0; ix < 6; ix++) {
    for (let iz = 0; iz < 8; iz++) {
      GYEONGHOERU_PILLARS.push({
        x: spec.x - spec.w / 2 + 1.5 + (ix * (spec.w - 3)) / 5,
        z: spec.z - spec.d / 2 + 1.5 + (iz * (spec.d - 3)) / 7,
        r: 0.55,
      });
    }
  }
}
blockCircles.push(...GYEONGHOERU_PILLARS);

// ---------------------------------------------------------------- trees

export type TreeKind = 'pine' | 'cherry' | 'zelkova' | 'ginkgo' | 'willow';
export type TreeSpec = { x: number; z: number; kind: TreeKind; scale: number; turn: number };

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TREE_ZONES: Array<{ area: Rect; count: number; kinds: TreeKind[] }> = [
  { area: rect(-152, -88, -104, -12), count: 46, kinds: ['zelkova', 'cherry', 'pine', 'cherry'] },
  { area: rect(88, 152, -190, -12), count: 70, kinds: ['cherry', 'zelkova', 'ginkgo', 'cherry', 'pine'] },
  { area: rect(74, 152, -336, -246), count: 34, kinds: ['cherry', 'pine', 'zelkova'] },
  { area: rect(-152, -40, -462, -384), count: 44, kinds: ['pine', 'cherry', 'zelkova', 'ginkgo'] },
  { area: rect(52, 152, -462, -376), count: 30, kinds: ['pine', 'cherry', 'ginkgo'] },
  { area: rect(-152, -74, -372, -252), count: 54, kinds: ['cherry', 'zelkova', 'pine', 'ginkgo'] },
  { area: rect(-72, -46, -372, -250), count: 10, kinds: ['cherry', 'pine'] },
  { area: rect(48, 72, -372, -250), count: 10, kinds: ['cherry', 'pine'] },
  { area: rect(-156, -153, -244, -152), count: 9, kinds: ['willow'] },
  { area: rect(-76, -70, -246, -150), count: 8, kinds: ['willow', 'cherry'] },
  { area: rect(-30, 50, -382, -378), count: 7, kinds: ['cherry', 'willow'] },
  { area: rect(-78, -18, -60, -12), count: 12, kinds: ['cherry', 'zelkova'] },
  { area: rect(18, 78, -60, -12), count: 12, kinds: ['cherry', 'zelkova'] },
  // The square's west half is a small wood (the 2022 redesign).
  { area: rect(-34, -13, 80, 338), count: 64, kinds: ['zelkova', 'cherry', 'ginkgo', 'pine', 'cherry'] },
  { area: rect(30, 34, 80, 338), count: 16, kinds: ['ginkgo'] },
];

/** Open lanes trees keep out of, so the long views stay clear. */
const TREE_KEEP_OUT: Rect[] = [
  rect(-12, 12, -470, 344),
  rect(-160, 160, -8, 8),
  rect(-88, -70, -150, -110),
  rect(70, 100, -216, -196),
];

function buildTrees(): TreeSpec[] {
  const random = mulberry32(20261204);
  const trees: TreeSpec[] = [];
  for (const zone of TREE_ZONES) {
    let placed = 0;
    for (let attempt = 0; attempt < zone.count * 30 && placed < zone.count; attempt++) {
      const x = zone.area.x0 + random() * (zone.area.x1 - zone.area.x0);
      const z = zone.area.z0 + random() * (zone.area.z1 - zone.area.z0);
      const kind = zone.kinds[Math.floor(random() * zone.kinds.length)];
      const scale = 0.8 + random() * 0.55;
      const turn = random() * Math.PI * 2;
      if (TREE_KEEP_OUT.some((keepOut) => inRect(keepOut, x, z))) continue;
      if (!isFreeIgnoringTrees(x, z, 2.6)) continue;
      if (trees.some((tree) => (tree.x - x) ** 2 + (tree.z - z) ** 2 < 4.4 * 4.4)) continue;
      trees.push({ x, z, kind, scale, turn });
      placed++;
    }
  }
  return trees;
}

// ---------------------------------------------------------------- queries

export function inRect(area: Rect, x: number, z: number, pad = 0): boolean {
  return x >= area.x0 + pad && x <= area.x1 - pad && z >= area.z0 + pad && z <= area.z1 - pad;
}

function isFreeIgnoringTrees(x: number, z: number, radius: number): boolean {
  const pad = Math.min(radius, 0.5) * 0.6;
  let inside = false;
  for (const area of WALKABLE) {
    if (inRect(area, x, z, pad)) {
      inside = true;
      break;
    }
  }
  if (!inside) return false;
  for (const area of WATER) {
    if (x > area.x0 - radius && x < area.x1 + radius && z > area.z0 - radius && z < area.z1 + radius) {
      if (!OVER_WATER.some((dry) => inRect(dry, x, z, 0.15))) return false;
    }
  }
  for (const area of blockRects) {
    if (x > area.x0 - radius && x < area.x1 + radius && z > area.z0 - radius && z < area.z1 + radius) return false;
  }
  for (const circle of blockCircles) {
    const dx = x - circle.x;
    const dz = z - circle.z;
    const reach = circle.r + radius;
    if (dx * dx + dz * dz < reach * reach) return false;
  }
  return true;
}

export const TREES: TreeSpec[] = buildTrees();

const TREE_TRUNK_RADIUS = 0.45;
// Trees bucketed by 16 m cells, so a step looks at a handful instead of all of them.
const TREE_CELL = 16;
const treeCells = new Map<string, TreeSpec[]>();
for (const tree of TREES) {
  const key = `${Math.floor(tree.x / TREE_CELL)}:${Math.floor(tree.z / TREE_CELL)}`;
  const list = treeCells.get(key);
  if (list) list.push(tree);
  else treeCells.set(key, [tree]);
}

function hitsTree(x: number, z: number, radius: number): boolean {
  const cx = Math.floor(x / TREE_CELL);
  const cz = Math.floor(z / TREE_CELL);
  const reach = TREE_TRUNK_RADIUS + radius;
  for (let ix = cx - 1; ix <= cx + 1; ix++) {
    for (let iz = cz - 1; iz <= cz + 1; iz++) {
      const list = treeCells.get(`${ix}:${iz}`);
      if (!list) continue;
      for (const tree of list) {
        const dx = x - tree.x;
        const dz = z - tree.z;
        if (dx * dx + dz * dz < reach * reach) return true;
      }
    }
  }
  return false;
}

/** Can somebody of this radius stand at (x, z)? */
export function isFree(x: number, z: number, radius = AVATAR_RADIUS): boolean {
  return isFreeIgnoringTrees(x, z, radius) && !hitsTree(x, z, radius);
}

type HeightZone =
  | { kind: 'flat'; area: Rect; h: number }
  | { kind: 'ramp'; area: Rect; axis: 'x' | 'z'; from: number; to: number }
  | { kind: 'hump'; area: Rect; axis: 'x' | 'z'; h: number };

const heightZones: HeightZone[] = [];
heightZones.push({ kind: 'flat', area: WOLDAE, h: 0.4 });
for (const spec of HALLS) {
  if (spec.base > 0) heightZones.push({ kind: 'flat', area: around(spec.x, spec.z, spec.w + spec.baseMargin * 2, spec.d + spec.baseMargin * 2), h: spec.base });
}
{
  let below = 0;
  for (const tier of TERRACE.tiers) {
    const area = around(TERRACE.x, TERRACE.z, tier.w, tier.d);
    heightZones.push({ kind: 'flat', area, h: tier.h });
    const half = TERRACE.stairW / 2;
    const run = TERRACE.stairRun;
    // `from` is the height at the low coordinate of the ramp's axis.
    heightZones.push({ kind: 'ramp', area: rect(TERRACE.x - half, TERRACE.x + half, area.z1, area.z1 + run), axis: 'z', from: tier.h, to: below });
    heightZones.push({ kind: 'ramp', area: rect(TERRACE.x - half, TERRACE.x + half, area.z0 - run, area.z0), axis: 'z', from: below, to: tier.h });
    heightZones.push({ kind: 'ramp', area: rect(area.x1, area.x1 + run, TERRACE.z - half, TERRACE.z + half), axis: 'x', from: tier.h, to: below });
    heightZones.push({ kind: 'ramp', area: rect(area.x0 - run, area.x0, TERRACE.z - half, TERRACE.z + half), axis: 'x', from: below, to: tier.h });
    below = tier.h;
  }
}
for (const bridge of BRIDGES) {
  if (bridge.hump > 0) heightZones.push({ kind: 'hump', area: bridge.rect, axis: bridge.axis, h: bridge.hump });
  else heightZones.push({ kind: 'flat', area: bridge.rect, h: 0.3 });
}
heightZones.push({ kind: 'flat', area: GYEONGHOERU_ISLAND, h: 0.3 });
heightZones.push({ kind: 'flat', area: HYANGWON_ISLAND, h: 0.3 });

/** Ground height under (x, z): terraces, stairs and bridge humps; 0 elsewhere. */
export function heightAt(x: number, z: number): number {
  let height = 0;
  for (const zone of heightZones) {
    const area = zone.area;
    if (x < area.x0 || x > area.x1 || z < area.z0 || z > area.z1) continue;
    let value: number;
    if (zone.kind === 'flat') {
      value = zone.h;
    } else {
      const t = zone.axis === 'x' ? (x - area.x0) / (area.x1 - area.x0) : (z - area.z0) / (area.z1 - area.z0);
      value = zone.kind === 'ramp' ? zone.from + (zone.to - zone.from) * t : zone.h * (1 - (2 * t - 1) ** 2);
    }
    if (value > height) height = value;
  }
  return height;
}

/** A terrace edge taller than this cannot be stepped up or down; stairs are needed. */
export const STEP_LIMIT = 0.5;

/**
 * Moves from (x, z) toward (toX, toZ), sliding along whatever is in the way.
 * Returns where the walker ends up (the start when fully blocked).
 */
export function resolveMove(x: number, z: number, toX: number, toZ: number, radius = AVATAR_RADIUS): { x: number; z: number; blocked: boolean } {
  const from = heightAt(x, z);
  const ok = (nx: number, nz: number) => isFree(nx, nz, radius) && Math.abs(heightAt(nx, nz) - from) <= STEP_LIMIT;
  if (ok(toX, toZ)) return { x: toX, z: toZ, blocked: false };
  if (ok(toX, z)) return { x: toX, z, blocked: true };
  if (ok(x, toZ)) return { x, z: toZ, blocked: true };
  return { x, z, blocked: true };
}

// ---------------------------------------------------------------- places

export type Place = {
  id: string;
  /** Where a visitor lands when they pick it on the map, and which way they look (radians, 0 = north). */
  x: number;
  z: number;
  r: number;
  /** Where its label sits on the map. */
  labelX: number;
  labelZ: number;
};

export const PLACES: Place[] = [
  { id: 'yi', x: 0, z: 332, r: 0, labelX: 0, labelZ: 318 },
  { id: 'sejong', x: 0, z: 232, r: 0, labelX: 0, labelZ: 212 },
  { id: 'gwanghwamun', x: 0, z: 47, r: 0, labelX: 0, labelZ: 0 },
  { id: 'heungnyemun', x: 0, z: -48, r: 0, labelX: 0, labelZ: -70 },
  { id: 'geunjeongjeon', x: 0, z: -146, r: 0, labelX: 0, labelZ: -186 },
  { id: 'gyeonghoeru', x: -72, z: -196, r: Math.PI / 2, labelX: -112, labelZ: -196 },
  { id: 'gangnyeongjeon', x: 0, z: -286, r: 0, labelX: 0, labelZ: -306 },
  { id: 'gyotaejeon', x: 0, z: -328, r: 0, labelX: 0, labelZ: -346 },
  { id: 'jagyeongjeon', x: 98, z: -334, r: 0, labelX: 98, labelZ: -350 },
  { id: 'hyangwonjeong', x: 10, z: -381, r: 0, labelX: 10, labelZ: -418 },
];

/** Where newcomers arrive: south of the King Sejong statue, looking north at it and the gate behind. */
export const SPAWN = { x: 0, z: 240, r: 0 };

export function spawnPoint(random: () => number = Math.random): { x: number; z: number; r: number } {
  for (let attempt = 0; attempt < 40; attempt++) {
    const x = SPAWN.x + (random() - 0.5) * 20;
    const z = SPAWN.z + (random() - 0.5) * 14;
    if (isFree(x, z, 0.8)) return { x, z, r: SPAWN.r };
  }
  return { ...SPAWN };
}

/** A free point near (x, z), for teleports and bots. */
export function freePointNear(x: number, z: number, spread: number, random: () => number = Math.random): { x: number; z: number } {
  for (let attempt = 0; attempt < 60; attempt++) {
    const nx = x + (random() - 0.5) * 2 * spread;
    const nz = z + (random() - 0.5) * 2 * spread;
    if (isFree(nx, nz, 0.7) && heightAt(nx, nz) < 0.5) return { x: nx, z: nz };
  }
  return { x, z };
}

function clearWalk(ax: number, az: number, bx: number, bz: number): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
  for (let step = 1; step < steps; step++) {
    const t = step / steps;
    if (!isFree(ax + (bx - ax) * t, az + (bz - az) * t, AVATAR_RADIUS)) return false;
  }
  return true;
}

/**
 * Where to arrive when going to somebody at (x, z): a free point `distance`
 * away with a straight walk to them, on the side of (fromX, fromZ) when that
 * works, else the nearest direction that does. Never closer than `closest`,
 * so nobody lands inside another person's talk. Null when nothing fits.
 */
export function pointAround(x: number, z: number, distance: number, fromX: number, fromZ: number, closest = distance * 0.62): { x: number; z: number } | null {
  const toward = Math.atan2(fromZ - z, fromX - x);
  const rings = [distance, (distance + closest) / 2, closest];
  for (const needClearWalk of [true, false]) {
    for (const ring of rings) {
      for (let step = 0; step < 16; step++) {
        // Toward the visitor first, then a little to each side, ending behind.
        const angle = toward + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 8);
        const px = x + Math.cos(angle) * ring;
        const pz = z + Math.sin(angle) * ring;
        if (!isFree(px, pz, 0.7)) continue;
        if (needClearWalk && !clearWalk(px, pz, x, z)) continue;
        return { x: px, z: pz };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------- note boards

/**
 * Where each place's guestbook stands: paper slips on a rope between two
 * posts, some steps ahead of where a visitor lands and a little to the right,
 * turned to face them. A phone held upright sees only a narrow slice ahead
 * (about 17 degrees to each side), so the board stays close to the line of
 * sight: whoever arrives from the map sees it without turning.
 */
export type NoteBoard = { place: string; x: number; z: number; r: number };

export const NOTE_BOARD_RADIUS = 1.1;

/**
 * The two pond banks are narrow, with a wall close behind the visitor that
 * keeps the camera near: there the board stands almost straight ahead, a few
 * steps away (by the cherry tree; at the water's edge).
 */
const BOARD_SPOTS: Record<string, { x: number; z: number }> = {
  gyeonghoeru: { x: -75.5, z: -197.4 },
  hyangwonjeong: { x: 10.9, z: -382.85 },
};

function boardSpot(place: Place): NoteBoard {
  const facing = (x: number, z: number): NoteBoard => ({ place: place.id, x, z, r: Math.atan2(-(place.x - x), -(place.z - z)) });
  const chosen = BOARD_SPOTS[place.id];
  if (chosen) {
    if (!isFree(chosen.x, chosen.z, NOTE_BOARD_RADIUS)) throw new Error(`the note board of ${place.id} is not on open ground`);
    return facing(chosen.x, chosen.z);
  }
  const aheadX = -Math.sin(place.r);
  const aheadZ = -Math.cos(place.r);
  const rightX = -aheadZ;
  const rightZ = aheadX;
  const ground = heightAt(place.x, place.z);
  for (const [ahead, right] of [[9, 2.5], [9, -2.5], [8, 2.5], [8, -2.5], [7, 2.5], [7, -2.5], [6, 2.5], [6, -2.5], [5, 2.5], [5, -2.5]]) {
    const x = Math.round((place.x + aheadX * ahead + rightX * right) * 10) / 10;
    const z = Math.round((place.z + aheadZ * ahead + rightZ * right) * 10) / 10;
    if (isFree(x, z, NOTE_BOARD_RADIUS + 1.2) && Math.abs(heightAt(x, z) - ground) <= 0.3) return facing(x, z);
  }
  // No room there: round the landing point to either side, then behind it.
  for (const distance of [7, 6, 8, 5, 9]) {
    for (const turn of [0.7, -0.7, 1.2, -1.2, 0.3, -0.3, 1.7, -1.7, 2.2, -2.2, 2.7, -2.7]) {
      const ahead = Math.cos(turn) * distance;
      const right = Math.sin(turn) * distance;
      const x = Math.round((place.x + aheadX * ahead + rightX * right) * 10) / 10;
      const z = Math.round((place.z + aheadZ * ahead + rightZ * right) * 10) / 10;
      if (!isFree(x, z, NOTE_BOARD_RADIUS + 1.2) || Math.abs(heightAt(x, z) - ground) > 0.3) continue;
      return facing(x, z);
    }
  }
  throw new Error(`no open ground for the note board of ${place.id}`);
}

export const NOTE_BOARDS: NoteBoard[] = PLACES.map(boardSpot);
export const NOTE_BOARD_BY_PLACE: Record<string, NoteBoard> = Object.fromEntries(NOTE_BOARDS.map((board) => [board.place, board]));
// Solid, like the statues: people walk around a board, not through it.
for (const board of NOTE_BOARDS) blockCircles.push({ x: board.x, z: board.z, r: NOTE_BOARD_RADIUS });

export const BLOCK_RECTS: ReadonlyArray<Rect> = blockRects;
export const BLOCK_CIRCLES: ReadonlyArray<Circle> = blockCircles;
export const HYANGWON_ISLAND_RECT = HYANGWON_ISLAND;
