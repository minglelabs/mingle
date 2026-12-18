// The one map: Gwanghwamun Square in the south, through Gwanghwamun gate into
// Gyeongbokgung palace, up to Hyangwonjeong pond in the north. Units are
// meters, x grows east, z grows SOUTH (three.js looks down -z, so north is
// "forward"), the gate's center is the origin.
//
// South of the gate everything stands where it stands in Seoul, at full size:
// the square, Sejong-daero beside it, the statues, the fountains and the
// buildings around were measured from OpenStreetMap (© OpenStreetMap
// contributors, ODbL) and photos of the square as it is since 2022. The
// palace behind the gate is drawn smaller than the real one (about half its
// real distances, its halls close to their real size), so a walk through it
// stays short.
//
// This file is both what is drawn (src/world reads the specs) and what blocks
// a walk (isFree / heightAt), so the two cannot drift apart. The server uses
// it too, for spawn points and for the demo bots.

import { AVATAR_RADIUS } from './protocol.ts';

export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type Circle = { x: number; z: number; r: number };

export const WORLD_BOUNDS: Rect = { x0: -240, x1: 240, z0: -560, z1: 730 };
export const PALACE: Rect = { x0: -160, x1: 160, z0: -470, z1: 0 };
/** The stone platform before the gate (restored in 2023): 30 m wide, 48 m long, a step up. */
export const WOLDAE: Rect = { x0: -15, x1: 15, z0: 7.5, z1: 54 };
/** The crosswalk from the gate's forecourt over Sajik-ro to the square's north tip. */
export const CROSSING: Rect = { x0: -8, x1: 2, z0: 64, z1: 104 };
/** Sejong-daero, seven lanes, along the east side of the square (straightened: the real one drifts a few meters). */
export const AVENUE: Rect = { x0: 20, x1: 46, z0: 84, z1: 730 };
/** Where Sejong-daero's crosswalks run across it (their centers along the avenue), and how wide they are. */
export const AVENUE_CROSSWALKS = [112, 373, 490, 614];
export const CROSSWALK_WIDTH = 5;
/**
 * The avenue's carriageway is open to walk on, from the gate's corner to the
 * crossing at the square's south end. The cars do not stop for anybody (only
 * for the walk light at the crosswalks), and whoever they hit wakes up on the
 * sidewalk (see the page's engine).
 */
export const ROADWAY: Rect = { x0: 19.5, x1: 46, z0: 84, z1: 617 };
/** The sidewalk across the avenue, in front of the museum, the embassy, KT and Kyobo (the State Council site's footings stay off it). */
export const EAST_WALK: Rect[] = [
  { x0: 46, x1: 59, z0: 96, z1: 140 },
  { x0: 46, x1: 72, z0: 140, z1: 617 },
];
/** The crossing of Sejong-daero with Saemunan-ro (west) and Jong-ro (east), at the square's south end. */
export const INTERSECTION: Rect = { x0: -240, x1: 240, z0: 618, z1: 650 };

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
  // © OpenStreetMap contributors (ODbL), way IDs below. Rotated onto the palace axis,
  // reduced for the playable court and shifted off paths and existing terraces.
  hall('guardWest', -31, -20, 4, 11, { baseMargin: 1, overhang: 1.6, bodyH: 3.5, roofH: 3 }), // 수문장청 301276763
  hall('guardEast', 31, -19, 4, 6, { baseMargin: 1, overhang: 1.6, bodyH: 3.5, roofH: 3 }), // 수문장청 301276781
  hall('ticket', 44, -30, 6, 14, { baseMargin: 1, overhang: 1.6, bodyH: 3.5, roofH: 3 }), // 매표소 1 609871494
  hall('gyejodang', 86, -151, 13, 8, { baseMargin: 1, overhang: 1.6, bodyH: 3.5, roofH: 3 }), // 계조당 1412675430
  hall('yeongildang', 38, -327, 8, 4, { baseMargin: 1, overhang: 1.6, bodyH: 3.5, roofH: 3 }), // 연길당 170199444
  hall('heumgyeonggak', -39, -332, 11, 6, { baseMargin: 1, overhang: 1.6, bodyH: 3.5, roofH: 3 }), // 흠경각 170199447
  hall('hamwonjeon', -39, -355, 11, 6, { baseMargin: 1, overhang: 1.6, bodyH: 3.5, roofH: 3 }), // 함원전 170199463
  hall('jaesuhap', 130, -369, 13, 7, { baseMargin: 1, overhang: 1.6, bodyH: 3.5, roofH: 3 }), // 재수합 170199459
  hall('hyupsaengmun', 55, -45, 4, 4, { baseMargin: 1, overhang: 1.6, kind: 'gate', passages: [[-1.4, 1.4]], bodyH: 3.6, roofH: 1.4, base: 0 }), // 협생문 301276765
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

// ---------------------------------------------------------------- the square

/**
 * Gwanghwamun Square since its 2022 redesign: one wide pedestrian strip on the
 * west side of Sejong-daero, about 520 m from the crossing at the gate down to
 * the Sejongno crossing. Its west half is a wood with gardens (the "forest
 * axis"), its east half the open "monument axis" with the two statues. Walkable
 * as a few rectangles, from north to south.
 */
export const SQUARE: Rect[] = [
  // Each overlaps the next by a meter: a walker on the seam stands inside one of them.
  rect(-34, 19.5, 103, 201),
  rect(-35, 19.5, 199, 337),
  // In front of the Sejong Center the square reaches the foot of its grand stair.
  rect(-50, 19.5, 335, 421),
  rect(-40, 19.5, 419, 481),
  rect(-36, 19.5, 479, 612),
];
/** The whole square's bounding box (for broad checks and the camera). */
export const PLAZA: Rect = rect(-50, 19.5, 103, 612);
/** Sejongno Park, west of the square's middle: a wood with lawns, open to walk in. */
export const PARK: Rect = rect(-118, -34, 206, 325);
/** The gate's forecourt: the stone platform and the paving around it, inside the curve of Sajik-ro. */
const FORECOURT: Rect[] = [rect(-28, 26, 6.5, 57), rect(-12, 11, 55, 66)];

export const SEJONG_STATUE = { x: 9, z: 339 };
export const YI_STATUE = { x: 12, z: 552 };
export const HAETAE: Circle[] = [
  { x: -20, z: 58, r: 1.7 },
  { x: 20, z: 58, r: 1.7 },
];
/** Hangeul Fountain, before King Sejong: jets that draw the letters' strokes. Walked through. */
export const HANGEUL_FOUNTAIN = rect(-1, 17, 349, 365);
/** Myeongnyang Fountain, before Admiral Yi: 133 jets for the 133 ships of the battle. Walked through. */
export const MYEONGNYANG_FOUNTAIN = rect(2, 18.5, 563, 585);
/** The victory tablets beside it. */
export const VICTORY_TABLETS: Rect[] = [rect(-2.6, -1.8, 563, 572), rect(-2.6, -1.8, 576, 585)];
/** The tunnel fountain of the open yard: 77 jets arching over the west walk. */
export const TUNNEL_FOUNTAIN = { x: -11, z0: 504, z1: 526, span: 7 };
/** Haechi Madang: the long ramp down to Gwanghwamun station, with its media wall. The western stair joins the sloping floor. */
export const HAECHI_RAMP = rect(4, 18.5, 440, 516);
export const COURT_RAILS=[482,492,502,507];
export function courtLevel(z:number){return -3.6*Math.min(1,Math.max(0,(z-440)/40))}
/** The Six Ministries yard: the lawn at the square's north tip. */
export const YUKJO_LAWN = rect(-17, 3, 128, 186);
/** The excavated gate of the old Office of the Inspector-General, under a glass roof. */
export const SAHEONBU_PIT = rect(-31, -20, 227, 240);
export const SAHEONBU_ROOF = rect(-34, -17, 224, 243);
/**
 * "Lights of Gratitude 23" (감사의 빛 23): 23 granite stones in a north-south row, the 22 countries that
 * fought or sent medical units in the Korean War and Korea itself, in the order they came: the United States
 * at the south end, Korea at the north end. Each is a long low bench whose west end sweeps up into a
 * 6.25 m blade; `x` is that west end, the bench runs east from it.
 */
export const GRATITUDE_STONE = { length: 3.8, thick: 0.46, height: 6.25, spacing: 1.4 };
export const GRATITUDE_PILLARS: Array<{ x: number; z: number }> = Array.from({ length: 23 }, (_, index) => ({ x: -26.4, z: 322.4 - index * GRATITUDE_STONE.spacing }));
/** The low stone in front of them (east), "Thank You for Your Service" cut in its slanted top. */
// Half again as large as it was first built (the owner: its words should read in a picture of the garden).
export const GRATITUDE_PLAQUE = rect(-20.6, -19.4, 298, 316);
/** The history stream: a narrow channel along the square's west edge, the years of Seoul cut in its stones. */
export const HISTORY_STREAM = rect(-33.4, -32.4, 194, 336);
/** King Sejong's six columns behind the statue, and the way down to the museum under the square. */
export const SEJONG_COLUMNS: Array<{ x: number; z: number }> = [-1.5, 2.3, 6.1, 11.9, 15.7, 19 - 0.5].map((x, index) => ({ x, z: index % 2 === 0 ? 318 : 321 }));
export const SEJONG_ENTRANCE = rect(5, 13, 328, 335);
/** The Sejong Center's grand stair, rising west to its colonnade (the bottom tiers in front are a place to sit). */
export const SEJONG_STAIR = rect(-62, -50, 337, 417);

// ---------------------------------------------------------------- walkable

const INTERIOR = rect(PALACE.x0 + 3, PALACE.x1 - 3, PALACE.z0 + 3, -6.5);

const gwanghwamun = HALL_BY_ID.gwanghwamun;

export const WALKABLE: Rect[] = [
  ...SQUARE,
  PARK,
  CROSSING,
  ...FORECOURT,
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
blockRects.push(around(SEJONG_STATUE.x, SEJONG_STATUE.z, 10, 8), SEJONG_ENTRANCE);
blockCircles.push(...SEJONG_COLUMNS.map((column) => ({ ...column, r: 0.6 })));
blockCircles.push({ x: YI_STATUE.x, z: YI_STATUE.z, r: 4.2 });
blockRects.push(around(YI_STATUE.x, YI_STATUE.z + 4.4, 3.6, 5.6));
blockRects.push(rect(10.32,11.11,508.2,515.8),rect(17.18,17.98,508.2,515.8),rect(2.1,3,485,489),rect(2.1,3,497,501),...VICTORY_TABLETS,rect(18.22,18.6,440,516),rect(4,18.5,515.6,516.2), ...COURT_RAILS.map(z=>rect(4,10,z-.05,z+.05)), SAHEONBU_PIT, SEJONG_STAIR);
// Each stone on its own: the gaps between them are wide enough to walk into.
for (const stone of GRATITUDE_PILLARS) {
  blockRects.push(rect(stone.x - 0.05, stone.x + GRATITUDE_STONE.length + 0.05, stone.z - GRATITUDE_STONE.thick / 2 - 0.05, stone.z + GRATITUDE_STONE.thick / 2 + 0.05));
}
blockRects.push(GRATITUDE_PLAQUE);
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

// ---------------------------------------------------------------- gathering spots

/**
 * Places on the square to sit down together, most of them where the real
 * square has its rest spots: a deck in the pine garden, mats on the Six
 * Ministries lawn, the wide benches round the spring table before the Sejong
 * Center, the Center's own stair, the Gwanghwamun steps facing the media wall
 * of Haechi Madang, a deck in the wood at the south end. Everybody inside a
 * spot's circle is in one voice talk, however far apart they sit
 * (server/proximity.ts).
 */
export type SpotKind = 'deck' | 'fire' | 'mats' | 'lanterns' | 'steps' | 'tree' | 'table';
export type Seat = { x: number; z: number; r: number };
type Side = 'east' | 'west' | 'north' | 'south';
export type Spot = {
  id: string;
  kind: SpotKind;
  x: number;
  z: number;
  /** Which way the map's arrival point lies from the centre. */
  open: Side;
  /** Steps only: which way whoever sits on them looks (the steps rise the other way). */
  face: Side;
  seats: Seat[];
  /** A tall pole with a cloth banner at the edge of the circle, seen from afar. */
  pole: { x: number; z: number };
  /** Things one cannot walk through: a table, a brazier, posts. */
  solid: Circle[];
  /** Floors one steps onto: a deck, the tiers of the steps, wide benches. */
  floors: Array<{ area: Rect; h: number }>;
  /** A tree that belongs to the spot (the wood around it is cleared). */
  tree?: TreeSpec;
};

/** Inside this distance of a spot's centre one is in it. */
export const SPOT_RADIUS = 7;
/** Once in, one stays in until this much farther out: no flicker at the edge. */
export const SPOT_STAY_MARGIN = 0.8;

export const DECK = { w: 6.4, d: 4.6, h: 0.42 };
export const LANTERN_DECK = { size: 6.2, h: 0.3, post: 2.9 };
export const STEPS = { w: 12, run: 2, rise: 0.4, tiers: 3 };
export const MATS = { away: 2.7, w: 3, d: 1.9 };
/** The big tree's round planter (in December it carries the square's Christmas tree), and the stools around it. */
export const TREE_PLANTER = { r: 2.3, h: 0.55, seatsAt: 4.5 };
/** The spring table (a round stone basin, water welling up in its middle) and the four wide benches around it. */
export const SPRING_TABLE = { r: 1.15, h: 0.78, benchAway: 3.7, benchLong: 3.6, benchWide: 1.5, benchH: 0.45 };

/** The unit step from a spot's centre toward a side. */
export const SPOT_OPEN: Record<Side, [number, number]> = { east: [1, 0], west: [-1, 0], north: [0, -1], south: [0, 1] };

function seatFacing(x: number, z: number, toX: number, toZ: number): Seat {
  return { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, r: Math.atan2(-(toX - x), -(toZ - z)) };
}

/** Seats on an oval around the centre, all looking at it. */
function seatRing(x: number, z: number, count: number, rx: number, rz: number, turn = 0): Seat[] {
  const seats: Seat[] = [];
  for (let index = 0; index < count; index++) {
    const angle = turn + (index / count) * Math.PI * 2;
    seats.push(seatFacing(x + Math.sin(angle) * rx, z + Math.cos(angle) * rz, x, z));
  }
  return seats;
}

type SpotMore = { tree?: TreeSpec; face?: Side };

function makeSpot(id: string, kind: SpotKind, x: number, z: number, open: Side, more: SpotMore = {}): Spot {
  const [dx, dz] = SPOT_OPEN[open];
  // A little aside of the way in: in sight on arriving, not in the way.
  const pole = { x: x + dx * (SPOT_RADIUS - 0.4) - dz * 2.5, z: z + dz * (SPOT_RADIUS - 0.4) + dx * 2.5 };
  const face = more.face ?? open;
  const spot: Spot = { id, kind, x, z, open, face, seats: [], pole, solid: [{ ...pole, r: 0.16 }], floors: [], tree: more.tree };
  if(id==='sup'||id==='neuti'){
    const train=id==='sup';
    if(train){
      spot.floors.push({area:around(x,z,4.4,8.2),h:.44});
      // The engine sits north of the open carriage, clear of the centre doors.
      for(let i=0;i<4;i++)spot.solid.push({x,z:z-4.9-i*.93,r:1.04});
      for(const side of [-1,1])for(const end of [-1,1])
        spot.solid.push({x:x+side*2.03,z:z+end*3.96,r:.15});
    }else{
      pole.x=x-3.03; pole.z=z+3.54;
      spot.solid[0]={...pole,r:.16};
      for(let i=-3;i<=3;i++)spot.solid.push({x:x+i*.45,z:507.99,r:.36});
    }
    // Two facing rows, a gap at the foot of the stairs and a clear centre aisle.
    for(const side of [-1,1])for(const along of [-3,-1.62,1.62,3]){
      spot.seats.push(seatFacing(x+side*(train?1.32:1.64),z+along,x,z+along));
    }
  } else if (kind === 'deck') {
    spot.floors.push({ area: around(x, z, DECK.w, DECK.d), h: DECK.h });
    spot.solid.push({ x, z, r: 0.6 });
    spot.seats = seatRing(x, z, 8, 2.35, 1.5, Math.PI / 8);
  } else if (kind === 'fire') {
    spot.solid.push({ x, z, r: 0.85 });
    spot.seats = seatRing(x, z, 8, 2.5, 2.5, Math.PI / 8);
  } else if (kind === 'mats') {
    spot.solid.push({ x, z, r: 0.42 });
    for (let mat = 0; mat < 3; mat++) {
      const angle = (mat / 3) * Math.PI * 2 + Math.PI / 3;
      const cx = x + Math.sin(angle) * MATS.away;
      const cz = z + Math.cos(angle) * MATS.away;
      for (const along of [-1, 0, 1]) spot.seats.push(seatFacing(cx + Math.cos(angle) * along, cz - Math.sin(angle) * along, x, z));
    }
  } else if (kind === 'lanterns') {
    spot.floors.push({ area: around(x, z, LANTERN_DECK.size, LANTERN_DECK.size), h: LANTERN_DECK.h });
    spot.solid.push({ x, z, r: 0.55 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) spot.solid.push({ x: x + sx * LANTERN_DECK.post, z: z + sz * LANTERN_DECK.post, r: 0.22 });
    spot.seats = seatRing(x, z, 8, 2, 2, Math.PI / 8);
  } else if (kind === 'tree') {
    spot.solid.push({ x, z, r: TREE_PLANTER.r + 0.2 });
    spot.seats = seatRing(x, z, 10, TREE_PLANTER.seatsAt, TREE_PLANTER.seatsAt, Math.PI / 10);
  } else if (kind === 'table') {
    spot.solid.push({ x, z, r: SPRING_TABLE.r + 0.1 });
    const { benchAway, benchLong, benchWide, benchH } = SPRING_TABLE;
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const bx = x + sx * benchAway;
      const bz = z + sz * benchAway;
      spot.floors.push({ area: sx !== 0 ? around(bx, bz, benchWide, benchLong) : around(bx, bz, benchLong, benchWide), h: benchH });
      for (const along of [-1.1, 0, 1.1]) spot.seats.push(seatFacing(bx + sz * along, bz + sx * along, x, z));
    }
  } else {
    // Tiers rising away from where the sitters look.
    const [fx, fz] = SPOT_OPEN[face];
    const depth = STEPS.tiers * STEPS.run;
    for (let tier = 0; tier < STEPS.tiers; tier++) {
      // Along the facing axis: the front edge of the tier, and its back edge.
      const front = depth / 2 - tier * STEPS.run;
      const back = front - STEPS.run;
      const a = { x: x + fx * front, z: z + fz * front };
      const b = { x: x + fx * back, z: z + fz * back };
      const area = fx !== 0 ? rect(a.x, b.x, z - STEPS.w / 2, z + STEPS.w / 2) : rect(x - STEPS.w / 2, x + STEPS.w / 2, a.z, b.z);
      spot.floors.push({ area, h: (tier + 1) * STEPS.rise });
      const seatAt = front - 0.65;
      for (const across of [-4.6, -1.6, 1.6, 4.6]) {
        spot.seats.push({ x: x + fx * seatAt - fz * across, z: z + fz * seatAt + fx * across, r: Math.atan2(-fx, -fz) });
      }
    }
  }
  // Solid scenic backdrops on the west side leave the approach and seats clear.
  if (id==='sonamu') {
    for(let i=-4;i<=4;i++)spot.solid.push({x:x-3.85,z:z+i*.78,r:.52});
  }
  if(id==='haechi')spot.solid.push({x:x-5.9,z,r:1.35});
  if(id==='munhwa')for(const a of [-1,1])for(let j=0;j<4;j++)spot.solid.push({x:x+4.2*a,z:z-4.5+j*.84,r:.47});
  if(['sonamu','dotjari'].includes(id))for(const a of [-1,1])spot.solid.push({x:x-2.38,z:z+4.63*a,r:.69});
  if(id==='sonamu')for(const a of [-1,1])spot.solid.push({x:x-2.43,z:z+3.18*a,r:.56});
  if(id==='hwaro')for(const a of [-1,1])spot.solid.push({x:x-2.74,z:z+3.42*a,r:.49});
  if(id==='dotjari')for(const sign of [-1,1])spot.solid.push({x:x-3.7,z:z+sign*3.9,r:.16});
  return spot;
}

const tree = (x: number, z: number, kind: TreeKind, scale: number, turn: number): TreeSpec => ({ x, z, kind, scale, turn });

// North to south. The west ones sit in the wood with the way in from the walk; the east ones on the open monument axis.
export const SPOTS: Spot[] = [
  makeSpot('sonamu', 'deck', -24, 128, 'east', {tree:tree(-29.6,123.4,'pine',1.5,.4)}),
  makeSpot('dotjari', 'mats', -24, 169, 'east'),
  makeSpot('hwaro', 'fire', 7, 272, 'west'),
  // Up the square from the Garden of Gratitude's stones (it stood right before them), so nothing stands between them and a camera (the owner).
  makeSpot('sup', 'deck', -14, 210, 'east'),
  makeSpot('haechi', 'table', -24, 346, 'east'),
  makeSpot('tree', 'tree', -10, 395, 'east'),
  makeSpot('munhwa', 'table', -23, 425, 'south'),
  makeSpot('saegye', 'deck', -24, 455, 'east', {tree:tree(-27.2,450.6,'cherry',1.35,1.2)}),
  makeSpot('neuti', 'deck', 14.15, 503.25, 'north'),
];
export const SPOT_BY_ID: Record<string, Spot> = Object.fromEntries(SPOTS.map((spot) => [spot.id, spot]));

/**
 * The busking stage, at the north tip of the square (the owner: "내가 서 있는 위치를 다 차지하게 존나 크게"): a band's
 * instruments under a large screen on a low stage, the gate behind it, and before it the whole north end of the
 * square as one zone, where everybody is in one voice talk and watches what is put on the screen (a YouTube link).
 * The stage stands east of the crosswalk from the gate, so the way onto the square stays open.
 * Not one of SPOTS: nobody sits here.
 */
const BUSKING_ZONE: Rect = { x0: -16, x1: 19, z0: 104, z1: 160 };
export const BUSKING = {
  id: 'busking',
  zone: BUSKING_ZONE,
  /** The zone's middle. */
  x: (BUSKING_ZONE.x0 + BUSKING_ZONE.x1) / 2,
  z: (BUSKING_ZONE.z0 + BUSKING_ZONE.z1) / 2,
  stage: { x0: 5, x1: 17, z0: 104.6, z1: 110 } as Rect,
  h: 0.6,
};
blockRects.push(BUSKING.stage);

/** The spot (x, z) is in, if any. `stay` is the spot one was in a moment ago: it holds a little longer. */
export function spotAt(x: number, z: number, stay: string | null = null): string | null {
  const edge = stay === BUSKING.id ? SPOT_STAY_MARGIN : 0;
  if (x >= BUSKING.zone.x0 - edge && x <= BUSKING.zone.x1 + edge && z >= BUSKING.zone.z0 - edge && z <= BUSKING.zone.z1 + edge) return BUSKING.id;
  for (const spot of SPOTS) {
    if(spot.id==='neuti' && !inRect(HAECHI_RAMP,x,z))continue;
    if(spot.id==='sup' && (Math.abs(x-spot.x)>2.2 || Math.abs(z-spot.z)>4.1))continue;
    const reach = spot.id === stay ? SPOT_RADIUS + SPOT_STAY_MARGIN : SPOT_RADIUS;
    if ((x - spot.x) ** 2 + (z - spot.z) ** 2 <= reach * reach) return spot.id;
  }
  return null;
}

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
  // The square's forest axis, north to south: the pine garden, the garden by the old ministries' gate, the Time
  // Garden, the garden before the Sejong Center, the Four Seasons Garden and the wood at the south end.
  { area: rect(-34, -18, 105, 190), count: 24, kinds: ['pine'] },
  { area: rect(-34, -15, 192, 222), count: 7, kinds: ['zelkova', 'cherry'] },
  { area: rect(-34, -15, 246, 292), count: 10, kinds: ['zelkova', 'ginkgo', 'cherry'] },
  { area: rect(-34, -15, 322, 338), count: 4, kinds: ['ginkgo', 'zelkova'] },
  { area: rect(-38, -15, 372, 412), count: 9, kinds: ['ginkgo', 'zelkova'] },
  { area: rect(-36, -15, 444, 506), count: 12, kinds: ['cherry', 'zelkova', 'ginkgo'] },
  { area: rect(-35, -15, 528, 606), count: 30, kinds: ['zelkova', 'ginkgo', 'pine', 'cherry', 'zelkova'] },
  // Sejongno Park.
  { area: rect(-116, -37, 208, 323), count: 64, kinds: ['zelkova', 'cherry', 'ginkgo', 'pine'] },
];

/** Open lanes trees keep out of, so the long views stay clear. */
const TREE_KEEP_OUT: Rect[] = [
  rect(-12, 12, -470, 0),
  // The square: its west walk, the open monument axis, the lawns, the history stream, the excavation's roof.
  rect(-14, 19.5, 96, 612),
  rect(-34.5, -31.5, 190, 340),
  YUKJO_LAWN,
  SAHEONBU_ROOF,
  rect(-27, -23, 292, 322),
  // The park's lawn and its two paths.
  rect(-98, -66, 248, 286),
  rect(-118, -34, 242, 246),
  rect(-118, -34, 289, 293),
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
  // Where two walkable areas meet edge to edge (the square and the avenue, the avenue and the far sidewalk), the
  // seam between them is ground too: the point and its neighbours a pad away each lie in one area or the other.
  if (!inside) {
    const within = (px: number, pz: number) => WALKABLE.some((area) => inRect(area, px, pz));
    inside = within(x, z) && within(x - pad, z) && within(x + pad, z) && within(x, z - pad) && within(x, z + pad);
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

/** The wood makes room for the gathering spots; each keeps the one tree it is named for or sits under. */
/** Where somebody lands who picks a spot on the map (see spotArrival): no tree stands there. */
function spotDoor(spot: Spot): { x: number; z: number } {
  const [dx, dz] = SPOT_OPEN[spot.open];
  return { x: spot.x + dx * (SPOT_RADIUS + 3), z: spot.z + dz * (SPOT_RADIUS + 3) };
}

/** Trees that are not sown but planted where they stand: the zelkovas over the Gwanghwamun steps, the ginkgos along the avenue's far side. */
const PLANTED: TreeSpec[] = [
  ...[446, 464, 497, 507].map((z, index) => tree(z < 470 ? -17.5 : -6.6, z, 'zelkova', 1.4, index * 1.7)),
  ...Array.from({ length: 37 }, (_, index) => tree(48.5, 104 + index * 14, 'ginkgo', 1.05, index * 2.3)).filter((planted) => planted.z < 612),
];

export const TREES: TreeSpec[] = [
  ...buildTrees().filter(
    (sown) =>
      !(sown.z > 485 && sown.z < 514 && sown.x > -35 && sown.x < -20) &&
      !SPOTS.some((spot) => (sown.x - spot.x) ** 2 + (sown.z - spot.z) ** 2 < (SPOT_RADIUS + 1.2) ** 2) &&
      !SPOTS.some((spot) => {
        const door = spotDoor(spot);
        return (sown.x - door.x) ** 2 + (sown.z - door.z) ** 2 < 3.4 ** 2;
      }),
  ),
  ...SPOTS.flatMap((spot) => (spot.tree ? [spot.tree] : [])),
  ...PLANTED,
];
// After the trees are sown, so the wood elsewhere stands exactly where it did.
for (const spot of SPOTS) blockCircles.push(...spot.solid);
// The road and the far sidewalk open after the trees are sown too (none of them grow on the road).
WALKABLE.push(ROADWAY, ...EAST_WALK);
// The little stone pavilion at the Sejongno corner stands on its own platform.
blockRects.push({ x0: 55.8, x1: 68.2, z0: 599.8, z1: 612.2 });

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

// The Christmas market: red-roofed stalls on four rays fanning south from the
// square's tree, as Gwanghwamun lays it out each December. The stalls stand
// only in the season; the page and the server say when (openMarket).
export type Stall = { x: number; z: number; turn: number };
// Two north–south shopping streets and the smaller international market to the west.
export const GATE = {x:-8,z:442};
export const GIVING_TOWER = {x:2,z:590};
// The winter trail, on the palace's side of the Garden of Gratitude: it stood before the garden's stones
// (z 280-310, the sheep at 247) and hid them from the square (the owner).
export const LIGHT_PATH = {x:0,z0:226,z1:256,half:4};
export const LIGHT_SHEEP = {x:LIGHT_PATH.x,z:193, legX:1.52, legOffsets:[-2,-12], footHalf:.72, signZ:4};
export const LIGHT_POSTS = Array.from({length:11},(_,i)=>LIGHT_PATH.z0+i*3);
export const STALL = { width: 2.6, length: 3.8, counter: 0.5, step: 5 };
export const MARKET_STALLS: Stall[] = (() => {
  const stalls: Stall[] = [];
  for(const x of [-14,-6,-2,6]){
    for(const z of [406,411,416,423,428,433]) stalls.push({x,z,turn:x===-14||x===-2?0:Math.PI});
  }
  for(const x of [-37,-28]){
    for(const z of [380,385,390,395]) stalls.push({x,z,turn:x===-37?0:Math.PI});
  }
  return stalls;
})();
export const BREAD_STALL = MARKET_STALLS.find(s=>s.x===-14&&s.z===406)!;
export const CAROUSEL = { x: -34, z: 419, r: 5.1 };
export const TIME_WHEEL = { x: -28, z: 491 };
export const PARK_SHOPS: Stall[] = [-90,-84,-78,-72,-66,-60].map(x => ({ x, z: 244, turn: -Math.PI / 2 }));
const winterShops = [...MARKET_STALLS, ...PARK_SHOPS];
export const FAIR_SIGNS = [
  {x:-24,z:467,title:'시간의 광장',en:'TIME SQUARE'},
  {x:-75,z:247,title:'테이스트 가든',en:'TASTE GARDEN'},
  {x:-32,z:400,title:'글로벌 마켓',en:'GLOBAL MARKET'},
];
const signPoles = FAIR_SIGNS.flatMap(({x,z})=>[{x:x-3,z},{x:x+3,z}]);
let marketOpen = false;
/** Puts the market's stalls up (they block walking) or takes them down. */
export function openMarket(open: boolean): void {
  marketOpen = open;
}

function hitsStall(x: number, z: number, radius: number): boolean {
  const gate = Math.abs(x-GATE.x);
  if (Math.abs(z-GATE.z)<1.3+radius && (gate<2.5+radius || Math.abs(gate-9)<1.25+radius)) return true;
  if (Math.abs(z-GIVING_TOWER.z)<1+radius && Math.abs(Math.abs(x-GIVING_TOWER.x)-2.25)<.95+radius) return true;
  if (Math.abs(Math.abs(x-LIGHT_PATH.x)-LIGHT_PATH.half)<.28+radius &&
      LIGHT_POSTS.some(p=>Math.abs(z-p)<radius+(p===LIGHT_PATH.z1 ? .6 : .24))) return true;
  const sheep = LIGHT_SHEEP;
  const dxSheep = Math.abs(x-sheep.x);
  if (Math.abs(z-sheep.z-sheep.signZ)<.4+radius && dxSheep<4+radius) return true;
  if (Math.abs(dxSheep-sheep.legX)<sheep.footHalf+radius &&
      sheep.legOffsets.some(offset=>Math.abs(z-sheep.z-offset)<sheep.footHalf+radius)) return true;
  if (Math.hypot(x - CAROUSEL.x, z - CAROUSEL.z) < CAROUSEL.r + radius) return true;
  if (Math.abs(x - TIME_WHEEL.x) < 6 + radius && Math.abs(z - TIME_WHEEL.z) < 2 + radius) return true;
  for (const pole of signPoles) if ((x-pole.x)**2+(z-pole.z)**2 < (radius+.18)**2) return true;
  for (const stall of winterShops) {
    const dx = x - stall.x;
    const dz = z - stall.z;
    if (dx * dx + dz * dz > 16) continue;
    // Into the stall's own frame: u across it (the counter on +u), v along the ray.
    const u = dx * Math.cos(stall.turn) - dz * Math.sin(stall.turn);
    const v = dx * Math.sin(stall.turn) + dz * Math.cos(stall.turn);
    if (u > -STALL.width / 2 - radius && u < STALL.width / 2 + STALL.counter + radius && Math.abs(v) < STALL.length / 2 + radius) return true;
  }
  return false;
}

/** Can somebody of this radius stand at (x, z)? */
/**
 * Gyeongbokgung's hours here (Seoul time): open from 07:00 to 19:00, shut through the night, so that on a quiet
 * night whoever is about is on the square (the owner). Not the real palace's hours.
 */
export const PALACE_HOURS = { open: 7, shut: 19 };
export function palaceOpenAt(seoulHour: number): boolean {
  return seoulHour >= PALACE_HOURS.open && seoulHour < PALACE_HOURS.shut;
}
/** Gwanghwamun's doors: shut, nobody stands north of this line. */
export const PALACE_DOOR_Z = 7;
/** The board with the hours, before the gate where the crosswalk from the square comes in: its middle and size. */
export const PALACE_HOURS_BOARD = { x: 7.6, y: 2.3, z: 59, w: 3.4, h: 2.55 };
let palaceShut = false;
/** Shuts the palace (the page does, by Seoul's clock) or opens it. */
export function shutPalace(shut: boolean): void {
  palaceShut = shut;
}
export function palaceIsShut(): boolean {
  return palaceShut;
}

export function isFree(x: number, z: number, radius = AVATAR_RADIUS): boolean {
  if (palaceShut && z < PALACE_DOOR_Z + radius) return false;
  if (Math.abs(x - PALACE_HOURS_BOARD.x) < PALACE_HOURS_BOARD.w / 2 + radius && Math.abs(z - PALACE_HOURS_BOARD.z) < 0.2 + radius) return false;
  return isFreeIgnoringTrees(x, z, radius) && !hitsTree(x, z, radius) && !(marketOpen && hitsStall(x, z, radius));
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
for (const spot of SPOTS) for (const floor of spot.floors) heightZones.push({ kind: 'flat', area: floor.area, h: floor.h });
heightZones.push({ kind: 'flat', area: HYANGWON_ISLAND, h: 0.3 });

/** Ground height under (x, z): terraces, stairs and bridge humps; 0 elsewhere. */
export function heightAt(x: number, z: number): number {
  if(inRect(HAECHI_RAMP,x,z))return courtLevel(z)*Math.min(1,Math.max(0,Math.ceil((x-4)*3)/18));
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

/** Can one walk the straight line from (x0, z0) to (x1, z1) without bumping into anything or up a terrace edge? */
export function clearLine(x0: number, z0: number, x1: number, z1: number, radius = AVATAR_RADIUS): boolean {
  const length = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(1, Math.ceil(length / 0.35));
  let height = heightAt(x0, z0);
  for (let index = 1; index <= steps; index++) {
    const x = x0 + ((x1 - x0) * index) / steps;
    const z = z0 + ((z1 - z0) * index) / steps;
    if (!isFree(x, z, radius)) return false;
    const next = heightAt(x, z);
    if (Math.abs(next - height) > STEP_LIMIT) return false;
    height = next;
  }
  return true;
}

/** On the avenue's carriageway, away from a crosswalk: where the cars are. */
function onCarriageway(x: number, z: number): boolean {
  return inRect(ROADWAY, x, z) && !AVENUE_CROSSWALKS.some((crossing) => Math.abs(z - crossing) < CROSSWALK_WIDTH / 2);
}

/** Does the straight line from (x0, z0) to (x1, z1) cross the carriageway away from a crosswalk? */
export function crossesCarriageway(x0: number, z0: number, x1: number, z1: number): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5));
  for (let index = 0; index <= steps; index++) {
    if (onCarriageway(x0 + ((x1 - x0) * index) / steps, z0 + ((z1 - z0) * index) / steps)) return true;
  }
  return false;
}

/** A step on the carriageway costs this many steps elsewhere: a way round by a crosswalk wins unless it is far longer. */
const CARRIAGEWAY_COST = 12;
const PATH_CELL = 0.8;
const PATH_MARGIN = 24;
const PATH_MAX_CELLS = 180_000;
/** A little room to spare, so a path does not graze the corners it goes round. */
const PATH_CLEARANCE = 0.12;

/**
 * A way from one point to another round whatever stands between (stalls, trees, buildings, terrace edges):
 * the corners to walk through, ending at the goal. Nothing in the way: the goal alone. No way found nearby
 * (or the goal is far): the goal alone too, and the walker stops where it is blocked, as before.
 */
export function findPath(fromX: number, fromZ: number, toX: number, toZ: number, radius = AVATAR_RADIUS): Array<{ x: number; z: number }> {
  const goal = { x: toX, z: toZ };
  const padded = radius + PATH_CLEARANCE;
  // Off the cars' way, unless the walk starts or ends there.
  const avoid = !onCarriageway(fromX, fromZ) && !onCarriageway(toX, toZ);
  const crossing = avoid && crossesCarriageway(fromX, fromZ, toX, toZ);
  if (!crossing && clearLine(fromX, fromZ, toX, toZ, radius)) return [goal];
  let minZ = Math.min(fromZ, toZ);
  let maxZ = Math.max(fromZ, toZ);
  if (crossing) {
    // Take in the crosswalk nearest the way.
    const middle = (fromZ + toZ) / 2;
    const nearest = AVENUE_CROSSWALKS.reduce((best, z) => (Math.abs(z - middle) < Math.abs(best - middle) ? z : best));
    minZ = Math.min(minZ, nearest);
    maxZ = Math.max(maxZ, nearest);
  }
  const x0 = Math.min(fromX, toX) - PATH_MARGIN;
  const z0 = minZ - PATH_MARGIN;
  const cols = Math.ceil((Math.abs(toX - fromX) + PATH_MARGIN * 2) / PATH_CELL) + 1;
  const rows = Math.ceil((maxZ - minZ + PATH_MARGIN * 2) / PATH_CELL) + 1;
  if (cols * rows > PATH_MAX_CELLS) return [goal];
  const count = cols * rows;
  const cx = (index: number) => x0 + (index % cols) * PATH_CELL;
  const cz = (index: number) => z0 + Math.floor(index / cols) * PATH_CELL;
  // 0 not yet asked, 1 free, 2 blocked.
  const state = new Uint8Array(count);
  const heights = new Float32Array(count);
  // 0 not yet asked, 1 off the carriageway, 2 on it.
  const road = new Uint8Array(count);
  const onRoad = (index: number) => {
    if (!avoid) return false;
    if (road[index] === 0) road[index] = onCarriageway(cx(index), cz(index)) ? 2 : 1;
    return road[index] === 2;
  };
  const free = (index: number) => {
    if (state[index] === 0) {
      const x = cx(index);
      const z = cz(index);
      const ok = isFree(x, z, padded);
      state[index] = ok ? 1 : 2;
      if (ok) heights[index] = heightAt(x, z);
    }
    return state[index] === 1;
  };
  const nearestFree = (x: number, z: number): number => {
    const col = Math.round((x - x0) / PATH_CELL);
    const row = Math.round((z - z0) / PATH_CELL);
    let best = -1;
    let bestDistance = Infinity;
    for (let dr = -3; dr <= 3; dr++) {
      for (let dc = -3; dc <= 3; dc++) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const index = r * cols + c;
        if (!free(index)) continue;
        const distance = Math.hypot(cx(index) - x, cz(index) - z);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      }
    }
    return best;
  };
  const start = nearestFree(fromX, fromZ);
  const end = nearestFree(toX, toZ);
  if (start < 0 || end < 0) return [goal];

  // A* over the grid, eight ways, no cutting corners.
  const cost = new Float32Array(count).fill(Infinity);
  const from = new Int32Array(count).fill(-1);
  const closed = new Uint8Array(count);
  const heap: number[] = [];
  const score = new Float32Array(count);
  const push = (index: number) => {
    heap.push(index);
    let child = heap.length - 1;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (score[heap[parent]] <= score[heap[child]]) break;
      [heap[parent], heap[child]] = [heap[child], heap[parent]];
      child = parent;
    }
  };
  const pop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let parent = 0;
      for (;;) {
        const left = parent * 2 + 1;
        const right = left + 1;
        let smallest = parent;
        if (left < heap.length && score[heap[left]] < score[heap[smallest]]) smallest = left;
        if (right < heap.length && score[heap[right]] < score[heap[smallest]]) smallest = right;
        if (smallest === parent) break;
        [heap[parent], heap[smallest]] = [heap[smallest], heap[parent]];
        parent = smallest;
      }
    }
    return top;
  };
  const endX = cx(end);
  const endZ = cz(end);
  cost[start] = 0;
  score[start] = Math.hypot(cx(start) - endX, cz(start) - endZ);
  push(start);
  let found = false;
  let expanded = 0;
  while (heap.length && expanded < 60_000) {
    const current = pop();
    if (closed[current]) continue;
    closed[current] = 1;
    expanded++;
    if (current === end) {
      found = true;
      break;
    }
    const col = current % cols;
    const row = Math.floor(current / cols);
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const next = r * cols + c;
        if (closed[next] || !free(next)) continue;
        if (dr && dc && (!free(row * cols + c) || !free(r * cols + col))) continue;
        if (Math.abs(heights[next] - heights[current]) > STEP_LIMIT) continue;
        const step = (dr && dc ? Math.SQRT2 * PATH_CELL : PATH_CELL) * (onRoad(next) ? CARRIAGEWAY_COST : 1);
        const total = cost[current] + step;
        if (total >= cost[next]) continue;
        cost[next] = total;
        from[next] = current;
        score[next] = total + Math.hypot(cx(next) - endX, cz(next) - endZ);
        push(next);
      }
    }
  }
  if (!found) return [goal];

  const cells: Array<{ x: number; z: number }> = [];
  const trail: number[] = [];
  for (let index = end; index !== -1; index = from[index]) {
    cells.push({ x: cx(index), z: cz(index) });
    trail.push(index);
  }
  cells.reverse();
  trail.reverse();
  cells[cells.length - 1] = goal;
  // How many carriageway cells the found way has walked by each cell: a short cut may cross the cars' way only
  // where the found way did.
  const roadSoFar: number[] = [];
  trail.forEach((cell, index) => roadSoFar.push((index ? roadSoFar[index - 1] : 0) + (onRoad(cell) ? 1 : 0)));
  // Pull the string tight: from each corner, on to the farthest cell still in a straight line.
  const corners: Array<{ x: number; z: number }> = [];
  let at = { x: fromX, z: fromZ };
  let index = 0;
  while (index < cells.length - 1) {
    let farthest = index;
    for (let probe = cells.length - 1; probe > index; probe--) {
      const roadBetween = roadSoFar[probe] - roadSoFar[index];
      if (avoid && roadBetween === 0 && crossesCarriageway(at.x, at.z, cells[probe].x, cells[probe].z)) continue;
      if (clearLine(at.x, at.z, cells[probe].x, cells[probe].z, radius)) {
        farthest = probe;
        break;
      }
    }
    if (farthest === index) farthest = index + 1;
    corners.push(cells[farthest]);
    at = cells[farthest];
    index = farthest;
  }
  if (!corners.length || corners[corners.length - 1] !== goal) corners.push(goal);
  return corners;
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
  { id: 'yi', x: 12, z: 596, r: 0, labelX: 12, labelZ: 552 },
  { id: 'sejong', x: 9, z: 374, r: 0, labelX: 9, labelZ: 339 },
  { id: 'gwanghwamun', x: 0, z: 47, r: 0, labelX: 0, labelZ: 0 },
  { id: 'heungnyemun', x: 0, z: -48, r: 0, labelX: 0, labelZ: -70 },
  { id: 'geunjeongjeon', x: 0, z: -146, r: 0, labelX: 0, labelZ: -186 },
  { id: 'gyeonghoeru', x: -72, z: -196, r: Math.PI / 2, labelX: -112, labelZ: -196 },
  { id: 'gangnyeongjeon', x: 0, z: -286, r: 0, labelX: 0, labelZ: -306 },
  { id: 'gyotaejeon', x: 0, z: -328, r: 0, labelX: 0, labelZ: -346 },
  { id: 'jagyeongjeon', x: 98, z: -334, r: 0, labelX: 98, labelZ: -350 },
  { id: 'hyangwonjeong', x: 10, z: -381, r: 0, labelX: 10, labelZ: -418 },
];

/** Where newcomers arrive: south of the King Sejong statue, beside the big tree, looking north at it and the gate far behind. */
export const SPAWN = { x: 8, z: 394, r: 0 };

export function spawnPoint(random: () => number = Math.random): { x: number; z: number; r: number } {
  for (let attempt = 0; attempt < 40; attempt++) {
    const x = SPAWN.x + (random() - 0.5) * 20;
    const z = SPAWN.z + (random() - 0.5) * 14;
    if (isFree(x, z, 0.8) && !inRect(ROADWAY, x, z, -0.8)) return { x, z, r: SPAWN.r };
  }
  return { ...SPAWN };
}

/** A free point near (x, z), for teleports and bots: never on the road, where the cars are. */
export function freePointNear(x: number, z: number, spread: number, random: () => number = Math.random): { x: number; z: number } {
  for (let attempt = 0; attempt < 60; attempt++) {
    const nx = x + (random() - 0.5) * 2 * spread;
    const nz = z + (random() - 0.5) * 2 * spread;
    if (isFree(nx, nz, 0.7) && heightAt(nx, nz) < 0.5 && !inRect(ROADWAY, nx, nz, -0.7)) return { x: nx, z: nz };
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
        if (!isFree(px, pz, 0.7) || inRect(ROADWAY, px, pz, -0.7)) continue;
        if (needClearWalk && !clearWalk(px, pz, x, z)) continue;
        return { x: px, z: pz };
      }
    }
  }
  return null;
}

/**
 * Where the map drops somebody who picks a gathering spot: a few steps outside
 * its circle, looking in. The last steps, into the talk, are their own.
 */
function spotArrival(spot: Spot): { x: number; z: number; r: number } {
  const [ox, oz] = SPOT_OPEN[spot.open];
  // Clear of the winter market too, whether it is open or not (in its season stalls stand where the plain
  // square is open). From the open side if there is room there, else from one of the sides next to it.
  for (const [dx, dz] of [[ox, oz], [-oz, ox], [oz, -ox]]) {
    for (const away of [2.6, 3.2, 2.2, 3.8, 4.4]) {
      for (const aside of [0, 1.5, -1.5, 3, -3]) {
        const x = spot.x + dx * (SPOT_RADIUS + away) - dz * aside;
        const z = spot.z + dz * (SPOT_RADIUS + away) + dx * aside;
        if (isFree(x, z, 0.9) && !hitsStall(x, z, 0.9) && (heightAt(x, z) === 0 || (spot.id==='neuti' && heightAt(x,z)===-3.6)) && spotAt(x, z) === null) return { x, z, r: Math.atan2(-(spot.x - x), -(spot.z - z)) };
      }
    }
  }
  throw new Error(`no open ground to arrive at the spot ${spot.id}`);
}

export const SPOT_ARRIVALS: Record<string, { x: number; z: number; r: number }> = Object.fromEntries(SPOTS.map((spot) => [spot.id, spotArrival(spot)]));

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
/** The guestbook nearest to a point: where a picture taken there is written about. */
export function nearestBoard(x: number, z: number): NoteBoard {
  let best = NOTE_BOARDS[0];
  for (const board of NOTE_BOARDS) {
    if (Math.hypot(board.x - x, board.z - z) < Math.hypot(best.x - x, best.z - z)) best = board;
  }
  return best;
}
// Solid, like the statues: people walk around a board, not through it.
for (const board of NOTE_BOARDS) blockCircles.push({ x: board.x, z: board.z, r: NOTE_BOARD_RADIUS });

// The giving berries: sculptures on the square where a visitor adds their heart
// to everybody's count, and (once payments open) gives (see giving.ts).
export type Berry = { id: string; x: number; z: number };
export const BERRIES: Berry[] = [
  { id: 'market', x: 14, z: 418 },
  { id: 'gate', x: 14, z: 50 },
  { id: 'sejong', x: -30, z: 300 },
  { id: 'north', x: 8, z: 140 },
  { id: 'haechi', x: GIVING_TOWER.x-5, z: GIVING_TOWER.z+1 },
];
export const BERRY_RADIUS = 0.9;
/** Standing this close to a berry shows its chip. */
export const BERRY_REACH = 4.2;
for (const berry of BERRIES) blockCircles.push({ x: berry.x, z: berry.z, r: BERRY_RADIUS });

export const BLOCK_RECTS: ReadonlyArray<Rect> = blockRects;
export const BLOCK_CIRCLES: ReadonlyArray<Circle> = blockCircles;
export const HYANGWON_ISLAND_RECT = HYANGWON_ISLAND;
