// Builds everything that stands still from the map data: halls and gates,
// walls and galleries, the throne terrace, bridges, ponds' curbs and the two
// statues; the square's furniture is square.ts. All of it goes into one Batch.

import * as THREE from 'three';
import {
  AMISAN,
  BRIDGES,
  GYEONGHOERU_ISLAND,
  GYEONGHOERU_PILLARS,
  GYEONGHOERU_POND,
  HAETAE,
  HALLS,
  HALL_BY_ID,
  HYANGWON_POND,
  HYANGWONJEONG,
  PAGODA,
  PALACE,
  SEJONG_STATUE,
  STREAM,
  TERRACE,
  WALLS,
  WALL_HEIGHT,
  WOLDAE,
  YI_STATUE,
  heightAt,
  type HallSpec,
  type Rect,
} from '../../shared/map.ts';
import { Batch, trs } from './batch.ts';
import { addNoteBoardFrames } from './noteboards.ts';
import { addSpots } from './spots.ts';
import { addBusking } from './busking.ts';
import { addSquare } from './square.ts';
import { EAVE_GREEN, RIDGE_WHITE, ROOF_EDGE, ROOF_TILE, addGableRoof, addRoof, beam } from './roof.ts';

const STONE = '#e9e4d8';
const STONE_DARK = '#cfc8b9';
const GRANITE = '#ddd6c6';
const COLUMN_RED = '#8f3324';
const WALL_RED = '#b0513a';
const WHITE = '#ffffff';
const GOLD = '#d9a93c';
const BRONZE = '#4a463f';

const archBlock = new THREE.BoxGeometry();
const SPHERE = new THREE.SphereGeometry(1, 14, 10);
const CYLINDER8 = new THREE.CylinderGeometry(1, 1, 1, 8);
const CYLINDER6 = new THREE.CylinderGeometry(1, 1, 1, 6);
const CONE6 = new THREE.ConeGeometry(1, 1, 6);
const CONE8 = new THREE.ConeGeometry(1, 1, 8);

// ---------------------------------------------------------------- halls

function addColumns(batch: Batch, x: number, y: number, z: number, w: number, d: number, height: number, bay: number, size = 0.56): void {
  const baysX = Math.max(1, Math.round(w / bay));
  const baysZ = Math.max(1, Math.round(d / bay));
  for (let index = 0; index <= baysX; index++) {
    const px = x - w / 2 + (w * index) / baysX;
    for (const pz of [z - d / 2, z + d / 2]) batch.box('flat', px, y + height / 2, pz, size, height, size, COLUMN_RED, { skipBottom: true });
  }
  for (let index = 1; index < baysZ; index++) {
    const pz = z - d / 2 + (d * index) / baysZ;
    for (const px of [x - w / 2, x + w / 2]) batch.box('flat', px, y + height / 2, pz, size, height, size, COLUMN_RED, { skipBottom: true });
  }
}

/** Walls of lattice doors between red columns, a painted band under the eaves. */
function addHallBody(batch: Batch, x: number, y: number, z: number, w: number, d: number, height: number): void {
  const band = Math.min(1, height * 0.2);
  const doorHeight = height - band;
  const bay = w / Math.max(1, Math.round(w / 3.3));
  batch.box('door', x, y + doorHeight / 2, z, w - 0.5, doorHeight, d - 0.5, WHITE, { tile: bay, tileV: doorHeight, skipBottom: true });
  batch.box('dancheong', x, y + doorHeight + band / 2, z, w + 0.2, band, d + 0.2, WHITE, { tile: 2.2, tileV: band, skipBottom: true });
  addColumns(batch, x, y, z, w, d, doorHeight, 3.3);
  // Layered painted brackets, directly supporting the eave at each column.
  for (const side of [-1,1]) {
    for (let col=0;col<=Math.round(w/bay);col++) {
      const px=x-w/2+col*bay;
      for (let level=0;level<3;level++) {
        batch.box('flat',px,y+doorHeight+band*(level+.5)/3,z+side*(d/2+.22+.12*level),
          .66+level*.4,band*.32,.68+.23*level,[EAVE_GREEN,'#a54534','#317a68'][level]);
      }
    }
  }
}

function addHall(batch: Batch, spec: HallSpec, y0 = 0): void {
  const { x, z, w, d } = spec;
  const alongX = w >= d;
  if (spec.base > 0) {
    batch.box('stone', x, y0 + spec.base / 2, z, w + spec.baseMargin * 2, spec.base, d + spec.baseMargin * 2, STONE, { tile: 2.6, skipBottom: true });
  }
  const floor = y0 + spec.base;

  if (spec.kind === 'gate' && spec.passages && !spec.stoneGate) {
    // Solid piers between the doorways, a lintel over each doorway.
    const doorTop = Math.min(spec.bodyH - 1.4, 3.9);
    const edges = [-w / 2, ...spec.passages.flat(), w / 2];
    for (let index = 0; index < edges.length; index += 2) {
      const from = edges[index];
      const to = edges[index + 1];
      batch.box('flat', x + (from + to) / 2, floor + spec.bodyH / 2 - 0.5, z, to - from, spec.bodyH - 1, d - 1.2, WALL_RED, { skipBottom: true });
    }
    for (const [from, to] of spec.passages) {
      batch.box('flat', x + (from + to) / 2, floor + (doorTop + spec.bodyH - 1) / 2, z, to - from, spec.bodyH - 1 - doorTop, d - 1.2, WALL_RED);
      // Open door leaves against the piers.
      for (const edge of [from, to]) batch.box('flat', x + edge + (edge === from ? 0.12 : -0.12), floor + doorTop / 2, z - d / 2 + 2.2, 0.16, doorTop, 2.6, '#7d2a1e', { skipBottom: true });
    }
    batch.box('dancheong', x, floor + spec.bodyH - 0.5, z, w + 0.2, 1, d + 0.2, WHITE, { tile: 2.2, tileV: 1, skipBottom: true });
    addColumns(batch, x, floor, z, w, d, spec.bodyH - 1, 3.4);
  } else if (spec.kind === 'open') {
    // The banquet pavilion: stone pillars below, a railed floor, columns above.
    const deck = 4.6;
    for (const pillar of GYEONGHOERU_PILLARS) batch.box('stone', pillar.x, floor + 0.3 + deck / 2, pillar.z, 0.9, deck, 0.9, STONE_DARK, { tile: 1.6, skipBottom: true });
    batch.box('flat', x, floor + 0.3 + deck + 0.25, z, w + 1.2, 0.5, d + 1.2, '#8a5a3c');
    batch.box('flat', x, floor + 0.3 + deck + 0.95, z, w + 1.3, 0.12, d + 1.3, COLUMN_RED);
    const upperFloor = floor + 0.3 + deck + 0.5;
    const upperHeight = spec.bodyH - deck - 0.8;
    addColumns(batch, x, upperFloor, z, w, d, upperHeight, 3.6, 0.5);
    batch.box('dancheong', x, upperFloor + upperHeight - 0.45, z, w + 0.2, 0.9, d + 0.2, WHITE, { tile: 2.2, tileV: 0.9 });
  } else if (!spec.stoneGate) {
    addHallBody(batch, x, floor, z, w, d, spec.bodyH);
  }

  const eave = floor + spec.bodyH;
  const a = (alongX ? w : d) / 2 + spec.overhang;
  const b = (alongX ? d : w) / 2 + spec.overhang;
  if (spec.tiers === 1) {
    addRoof(batch, { x, y: eave, z, a, b, h: spec.roofH, alongX });
    return;
  }
  // Two roofs: a low skirt roof, an upper storey rising through it, the main roof on top.
  const lower = spec.roofH * 0.62;
  addRoof(batch, { x, y: eave, z, a, b, h: lower, alongX, hip: 1, ridge: false });
  const upperW = w * 0.76;
  const upperD = d * 0.7;
  const upperBase = eave + lower * 0.3;
  const upperHeight = spec.bodyH * 0.52 + lower * 0.4;
  batch.box('door', x, upperBase + upperHeight / 2, z, upperW - 0.4, upperHeight, upperD - 0.4, WHITE,
    { tile: upperW / Math.round(upperW / 3.4), tileV: upperHeight - .9, skipBottom: true });
  for (const side of [-1,1]) {
    batch.box('flat',x,upperBase+upperHeight-1,z+side*upperD/2,upperW,.18,.35,EAVE_GREEN);
    batch.box('flat',x,upperBase+upperHeight-1.18,z+side*upperD/2,upperW,.12,.36,GOLD);
  }
  batch.box('dancheong', x, upperBase + upperHeight - 0.45, z, upperW + 0.2, 0.9, upperD + 0.2, WHITE, { tile: 2.2, tileV: 0.9, skipBottom: true });
  addColumns(batch, x, upperBase, z, upperW, upperD, upperHeight - 0.9, 3.4, 0.46);
  const upperOverhang = spec.overhang * 0.92;
  addRoof(batch, {
    x,
    y: upperBase + upperHeight,
    z,
    a: (alongX ? upperW : upperD) / 2 + upperOverhang,
    b: (alongX ? upperD : upperW) / 2 + upperOverhang,
    h: spec.roofH,
    alongX,
  });
}

/** Gwanghwamun: a granite base with three arched tunnels, the pavilion on top. */
function addStoneGate(batch: Batch, spec: HallSpec): void {
  const height = spec.stoneGate ?? 8;
  const shape = new THREE.Shape();
  shape.moveTo(-spec.w / 2, 0);
  shape.lineTo(spec.w / 2, 0);
  shape.lineTo(spec.w / 2 - 0.8, height);
  shape.lineTo(-spec.w / 2 + 0.8, height);
  shape.closePath();
  (spec.passages ?? []).forEach(([from, to], index) => {
    const radius = (to - from) / 2;
    const straight = index === 1 ? 3.6 : 2.9;
    const hole = new THREE.Path();
    hole.moveTo(from, 0);
    hole.lineTo(from, straight);
    hole.absarc((from + to) / 2, straight, radius, Math.PI, 0, true);
    hole.lineTo(to, 0);
    hole.closePath();
    shape.holes.push(hole);
  });
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: spec.d, bevelEnabled: false, curveSegments: 10 });
  batch.add('wall', geometry, trs(spec.x, 0, spec.z - spec.d / 2), GRANITE, [1 / 3.2, 1 / 3.2]);
  geometry.dispose();
  // Parapet around the top.
  const top = height;
  const pw = spec.w - 1.6;
  for (const side of [1, -1]) {
    batch.box('wall', spec.x, top + 0.6, spec.z + side * (spec.d / 2 - 0.3), pw, 1.2, 0.6, GRANITE, { tile: 3.2 });
    batch.box('wall', spec.x + side * (pw / 2 - 0.3), top + 0.6, spec.z, 0.6, 1.2, spec.d - 0.6, GRANITE, { tile: 3.2 });
  }
  // The pavilion.
  addHall(batch, { ...spec, kind: 'hall', stoneGate: undefined, passages: undefined, w: 28, d: 8.4, base: 0.2, baseMargin: 0.6 }, top);
  // Radiating granite voussoirs and a projecting keystone above each passage.
  for (const [i,[left,right]] of (spec.passages ?? []).entries()) {
    const r = (right-left)/2+.25;
    const cx = spec.x+(right+left)/2;
    for(const side of [-1,1]) for(let k=0;k<19;k++) {
      const a=(k+.5)*Math.PI/19;
      batch.add('flat',archBlock,trs(cx+r*Math.cos(a),(i===1?3.6:2.9)+r*Math.sin(a),spec.z+side*(spec.d/2+.07),
        0,0,a,k===9?.68:.46,r*Math.PI/19-.022,k===9?.31:.17), k%2?STONE:STONE_DARK);
    }
  }
}

// ---------------------------------------------------------------- walls

function addWalls(batch: Batch): void {
  for (const spec of WALLS) {
    const alongX = spec.z0 === spec.z1;
    const length = alongX ? Math.abs(spec.x1 - spec.x0) : Math.abs(spec.z1 - spec.z0);
    const cx = (spec.x0 + spec.x1) / 2;
    const cz = (spec.z0 + spec.z1) / 2;
    const height = WALL_HEIGHT[spec.kind];
    if (spec.kind === 'outer') {
      batch.box('wall', cx, height / 2, cz, alongX ? length : 1.7, height, alongX ? 1.7 : length, '#e2d8c2', { tile: 3.4, skipBottom: true });
      addGableRoof(batch, spec.x0, spec.z0, spec.x1, spec.z1, 2.9, height, 0.85);
      continue;
    }
    // A gallery: a red wall down the middle, columns on both sides, a tiled roof over all.
    batch.box('stone', cx, 0.15, cz, alongX ? length : 4.8, 0.3, alongX ? 4.8 : length, STONE, { tile: 2.6, skipBottom: true });
    batch.box('flat', cx, height / 2, cz, alongX ? length : 0.5, height, alongX ? 0.5 : length, WALL_RED, { skipBottom: true });
    batch.box('flat', cx, 0.75, cz, alongX ? length : 0.62, 1.2, alongX ? 0.62 : length, '#efe8d8', { skipBottom: true });
    const count = Math.max(1, Math.round(length / 3.6));
    for (let index = 0; index <= count; index++) {
      const along = -length / 2 + (length * index) / count;
      for (const side of [-2, 2]) {
        const px = alongX ? cx + along : cx + side;
        const pz = alongX ? cz + side : cz + along;
        batch.box('flat', px, height / 2 + 0.15, pz, 0.36, height - 0.3, 0.36, COLUMN_RED, { skipBottom: true });
      }
    }
    batch.box('flat', cx, height - 0.25, cz, alongX ? length : 4.6, 0.36, alongX ? 4.6 : length, EAVE_GREEN);
    addGableRoof(batch, spec.x0, spec.z0, spec.x1, spec.z1, 6.6, height, 1.75);
  }
  // Corner tower at the south-east corner (Dongsipjagak) and a twin on the west for balance.
  for (const x of [PALACE.x0, PALACE.x1]) {
    batch.box('wall', x, 3.4, 0, 8, 6.8, 8, GRANITE, { tile: 3.2, skipBottom: true });
    batch.box('flat', x, 6.8 + 1.5, 0, 5.4, 3, 5.4, WALL_RED, { skipBottom: true });
    addColumns(batch, x, 6.8, 0, 5.4, 5.4, 3, 2.7, 0.4);
    addRoof(batch, { x, y: 9.8, z: 0, a: 4.6, b: 4.6, h: 3, alongX: true, hip: 1, ridge: false });
    batch.add('flat', CONE6, trs(x, 13.2, 0, 0, 0, 0, 0.35, 1, 0.35), ROOF_EDGE);
  }
  // Closed gates in the north, east and west walls.
  const sideGates: Array<{ x: number; z: number; alongX: boolean }> = [
    { x: 0, z: PALACE.z0, alongX: true },
    { x: PALACE.x0, z: -150, alongX: false },
    { x: PALACE.x1, z: -150, alongX: false },
  ];
  for (const gate of sideGates) {
    const w = gate.alongX ? 16 : 6;
    const d = gate.alongX ? 6 : 16;
    batch.box('wall', gate.x, 3, gate.z, w, 6, d, GRANITE, { tile: 3.2, skipBottom: true });
    batch.box('flat', gate.x, 1.9, gate.z, gate.alongX ? 4 : d + 0.1, 3.8, gate.alongX ? d + 0.1 : 4, '#6d2a1f');
    batch.box('flat', gate.x, 6 + 1.3, gate.z, w * 0.72, 2.6, d * 0.72, WALL_RED, { skipBottom: true });
    addRoof(batch, { x: gate.x, y: 8.6, z: gate.z, a: (gate.alongX ? w : d) * 0.36 + 2.6, b: (gate.alongX ? d : w) * 0.36 + 2.6, h: 3.2, alongX: gate.alongX });
  }
}

// ---------------------------------------------------------------- terrace, bridges, water edges

function addRailing(batch: Batch, x0: number, z0: number, x1: number, z1: number, y: number): void {
  const alongX = z0 === z1;
  const length = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  if (length < 0.6) return;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  batch.box('stone', cx, y + 0.78, cz, alongX ? length : 0.22, 0.2, alongX ? 0.22 : length, STONE, { tile: 2 });
  batch.box('stone', cx, y + 0.3, cz, alongX ? length : 0.16, 0.34, alongX ? 0.16 : length, STONE, { tile: 2, skipBottom: true });
  const posts = Math.max(1, Math.round(length / 3));
  for (let index = 0; index <= posts; index++) {
    const along = -length / 2 + (length * index) / posts;
    batch.box('stone', alongX ? cx + along : cx, y + 0.55, alongX ? cz : cz + along, 0.34, 1.1, 0.34, STONE, { tile: 2, skipBottom: true });
  }
}

/** A stair as a stone wedge: low end at `lowY`, high end at `highY`. */
function addStair(batch: Batch, area: Rect, axis: 'x' | 'z', fromY: number, toY: number): void {
  // Heights at the low-coordinate end and the high-coordinate end of the axis.
  const steps = 6;
  for (let index = 0; index < steps; index++) {
    const t0 = index / steps;
    const t1 = (index + 1) / steps;
    const height = fromY + (toY - fromY) * ((t0 + t1) / 2) + Math.abs(toY - fromY) / steps / 2;
    const low = Math.min(fromY, toY);
    if (height - low < 0.02) continue;
    if (axis === 'z') {
      const z0 = area.z0 + (area.z1 - area.z0) * t0;
      const z1 = area.z0 + (area.z1 - area.z0) * t1;
      batch.box('stone', (area.x0 + area.x1) / 2, (height + low) / 2, (z0 + z1) / 2, area.x1 - area.x0, height - low, z1 - z0, STONE, { tile: 2.4, skipBottom: true });
    } else {
      const x0 = area.x0 + (area.x1 - area.x0) * t0;
      const x1 = area.x0 + (area.x1 - area.x0) * t1;
      batch.box('stone', (x0 + x1) / 2, (height + low) / 2, (area.z0 + area.z1) / 2, x1 - x0, height - low, area.z1 - area.z0, STONE, { tile: 2.4, skipBottom: true });
    }
  }
}

function addTerrace(batch: Batch): void {
  let below = 0;
  const half = TERRACE.stairW / 2;
  const run = TERRACE.stairRun;
  for (const tier of TERRACE.tiers) {
    const x0 = TERRACE.x - tier.w / 2;
    const x1 = TERRACE.x + tier.w / 2;
    const z0 = TERRACE.z - tier.d / 2;
    const z1 = TERRACE.z + tier.d / 2;
    batch.box('wall', TERRACE.x, (below + tier.h) / 2, TERRACE.z, tier.w, tier.h - below, tier.d, STONE, { tile: 3, topColor: '#e3ddcf', skipBottom: true });
    batch.ground('paving', x0, x1, z0, z1, tier.h + 0.01, '#f1ece0', 5);
    addStair(batch, { x0: TERRACE.x - half, x1: TERRACE.x + half, z0: z1, z1: z1 + run }, 'z', tier.h, below);
    addStair(batch, { x0: TERRACE.x - half, x1: TERRACE.x + half, z0: z0 - run, z1: z0 }, 'z', below, tier.h);
    addStair(batch, { x0: x1, x1: x1 + run, z0: TERRACE.z - half, z1: TERRACE.z + half }, 'x', tier.h, below);
    addStair(batch, { x0: x0 - run, x1: x0, z0: TERRACE.z - half, z1: TERRACE.z + half }, 'x', below, tier.h);
    // Railings on each side, open at the stairs.
    for (const z of [z0, z1]) {
      addRailing(batch, x0, z, TERRACE.x - half, z, tier.h);
      addRailing(batch, TERRACE.x + half, z, x1, z, tier.h);
    }
    for (const x of [x0, x1]) {
      addRailing(batch, x, z0, x, TERRACE.z - half, tier.h);
      addRailing(batch, x, TERRACE.z + half, x, z1, tier.h);
    }
    below = tier.h;
  }
  // Rank stones in two rows down the court, and the bronze incense burners on the terrace.
  for (let index = 0; index < 12; index++) {
    for (const x of [-9, 9]) batch.box('stone', x, 0.32, -150 + index * 1.9 - 12, 0.4, 0.64, 0.24, STONE_DARK, { tile: 1, skipBottom: true });
  }
  for (const x of [-17, 17]) {
    batch.add('flat', CYLINDER8, trs(x, 2.4 + 0.5, TERRACE.z + 17, 0, 0, 0, 0.55, 1, 0.55), BRONZE);
    batch.add('flat', SPHERE, trs(x, 2.4 + 1.25, TERRACE.z + 17, 0, 0, 0, 0.7, 0.45, 0.7), BRONZE);
  }
}

function addBridges(batch: Batch): void {
  for (const bridge of BRIDGES) {
    const area = bridge.rect;
    const alongZ = bridge.axis === 'z';
    const length = alongZ ? area.z1 - area.z0 : area.x1 - area.x0;
    const width = alongZ ? area.x1 - area.x0 : area.z1 - area.z0;
    const wooden = bridge.id === 'chwihyanggyo';
    const segments = bridge.hump > 0 ? 8 : 1;
    for (let index = 0; index < segments; index++) {
      const t = (index + 0.5) / segments;
      const cx = alongZ ? (area.x0 + area.x1) / 2 : area.x0 + length * t;
      const cz = alongZ ? area.z0 + length * t : (area.z0 + area.z1) / 2;
      const top = heightAt(cx, cz);
      batch.box(wooden ? 'flat' : 'stone', cx, top - 0.3, cz, alongZ ? width : length / segments + 0.05, 0.6, alongZ ? length / segments + 0.05 : width, wooden ? '#f1ece2' : STONE, { tile: 2.4 });
      for (const side of [-1, 1]) {
        const rx = alongZ ? cx + side * (width / 2 - 0.12) : cx;
        const rz = alongZ ? cz : cz + side * (width / 2 - 0.12);
        batch.box(wooden ? 'flat' : 'stone', rx, top + 0.45, rz, alongZ ? 0.24 : length / segments + 0.05, 0.9, alongZ ? length / segments + 0.05 : 0.24, wooden ? '#f6f2ea' : STONE, { tile: 2, skipBottom: true });
      }
    }
  }
}

function addCurb(batch: Batch, area: Rect, height = 0.42): void {
  const thick = 0.7;
  batch.box('stone', (area.x0 + area.x1) / 2, height / 2, area.z0 - thick / 2, area.x1 - area.x0 + thick * 2, height, thick, STONE_DARK, { tile: 2.4, skipBottom: true });
  batch.box('stone', (area.x0 + area.x1) / 2, height / 2, area.z1 + thick / 2, area.x1 - area.x0 + thick * 2, height, thick, STONE_DARK, { tile: 2.4, skipBottom: true });
  batch.box('stone', area.x0 - thick / 2, height / 2, (area.z0 + area.z1) / 2, thick, height, area.z1 - area.z0, STONE_DARK, { tile: 2.4, skipBottom: true });
  batch.box('stone', area.x1 + thick / 2, height / 2, (area.z0 + area.z1) / 2, thick, height, area.z1 - area.z0, STONE_DARK, { tile: 2.4, skipBottom: true });
}

function addWaterEdges(batch: Batch): void {
  addCurb(batch, GYEONGHOERU_POND);
  addCurb(batch, HYANGWON_POND);
  // The banquet pavilion's island: a stone platform with a railing toward the water.
  const island = GYEONGHOERU_ISLAND;
  batch.box('wall', (island.x0 + island.x1) / 2, 0.15, (island.z0 + island.z1) / 2, island.x1 - island.x0, 0.3, island.z1 - island.z0, STONE, { tile: 3, skipBottom: true });
  batch.ground('paving', island.x0, island.x1, island.z0, island.z1, 0.31, '#efe9dc', 5);
  addRailing(batch, island.x0, island.z0, island.x1, island.z0, 0.3);
  addRailing(batch, island.x0, island.z1, island.x1, island.z1, 0.3);
  addRailing(batch, island.x0, island.z0, island.x0, island.z1, 0.3);
  // The stream's low walls.
  batch.box('stone', 0, 0.2, STREAM.z0 - 0.3, STREAM.x1 - STREAM.x0, 0.4, 0.5, STONE_DARK, { tile: 2.4, skipBottom: true });
  batch.box('stone', 0, 0.2, STREAM.z1 + 0.3, STREAM.x1 - STREAM.x0, 0.4, 0.5, STONE_DARK, { tile: 2.4, skipBottom: true });
  // Hyangwonjeong: a two-storey hexagonal pavilion on its island.
  const { x, z } = HYANGWONJEONG;
  batch.add('stone', CYLINDER8, trs(x, 0.15, z, 0, 0, 0, HYANGWONJEONG.islandR, 0.3, HYANGWONJEONG.islandR), '#b9c98a');
  batch.add('stone', CYLINDER6, trs(x, 0.55, z, 0, 0, 0, 5, 0.5, 5), STONE);
  batch.add('flat', CYLINDER6, trs(x, 2.3, z, 0, 0, 0, 3.6, 3, 3.6), WALL_RED);
  batch.add('flat', CYLINDER6, trs(x, 3.95, z, 0, 0, 0, 5.4, 0.3, 5.4), ROOF_EDGE);
  batch.add('roof', CONE6, trs(x, 4.6, z, 0, 0, 0, 5.6, 1.1, 5.6), ROOF_TILE, [6, 1]);
  batch.add('flat', CYLINDER6, trs(x, 6, z, 0, 0, 0, 2.9, 2.4, 2.9), '#c9684f');
  batch.add('dancheong', CYLINDER6, trs(x, 7.05, z, 0, 0, 0, 3.05, 0.5, 3.05), WHITE, [6, 1]);
  batch.add('roof', CONE6, trs(x, 8.5, z, 0, 0, 0, 5, 2.6, 5), ROOF_TILE, [6, 1]);
  batch.add('flat', SPHERE, trs(x, 10, z, 0, 0, 0, 0.42, 0.6, 0.42), GOLD);
  // The flower terraces behind the queen's hall, with their brick chimneys.
  for (let step = 0; step < 3; step++) {
    batch.box('stone', 0, 0.3 + step * 0.6, AMISAN.z1 - 2.6 - step * 4.6, AMISAN.x1 - AMISAN.x0 - step * 3, 0.6 + step * 1.2, 4.6, step % 2 ? '#a9bd77' : STONE_DARK, { tile: 2.6, topColor: '#9cb468', skipBottom: true });
  }
  for (const cx of [-9, -3, 3, 9]) {
    batch.add('wall', CYLINDER6, trs(cx, 2.9, AMISAN.z0 + 5, 0, 0, 0, 0.75, 3, 0.75), '#c98a5e', [2, 2]);
    batch.add('roof', CONE6, trs(cx, 4.7, AMISAN.z0 + 5, 0, 0, 0, 1.2, 0.7, 1.2), ROOF_TILE, [4, 1]);
  }
}

// ---------------------------------------------------------------- towers and statues

function addPagoda(batch: Batch): void {
  const { x, z } = PAGODA;
  let y = 0;
  let size = PAGODA.base;
  batch.box('wall', x, 1.2, z, size + 8, 2.4, size + 8, STONE, { tile: 3, skipBottom: true });
  y = 2.4;
  for (let tier = 0; tier < PAGODA.tiers; tier++) {
    const height = tier === 0 ? 5 : 3.2;
    batch.box('flat', x, y + height / 2, z, size, height, size, tier === 0 ? '#efe9dc' : WALL_RED, { skipBottom: true });
    addColumns(batch, x, y, z, size, size, height, 3.2, 0.44);
    addRoof(batch, { x, y: y + height, z, a: size / 2 + 2.4, b: size / 2 + 2.4, h: 2.1, alongX: true, hip: 1, ridge: false, lift: 0.8 });
    y += height + 0.9;
    size *= 0.8;
  }
  batch.add('flat', CYLINDER8, trs(x, y + 2.2, z, 0, 0, 0, 0.22, 4, 0.22), BRONZE);
  batch.add('flat', SPHERE, trs(x, y + 4.3, z, 0, 0, 0, 0.5, 0.5, 0.5), GOLD);
}

/** King Sejong, seated, in gold on a stone plinth. Faces south, toward the arrivals. */
function addSejong(batch: Batch): void {
  const { x, z } = SEJONG_STATUE;
  batch.box('wall', x, 0.5, z, 12, 1, 10, STONE, { tile: 3, skipBottom: true });
  batch.box('wall', x, 3, z, 9, 4, 7, GRANITE, { tile: 3, skipBottom: true });
  batch.box('flat', x, 3.2, z + 3.52, 5.4, 1.5, 0.08, '#2b2d33');
  const y = 5;
  const shade='#89521f',trim='#f9d471',deep='#563420';
  const form=(u:number,h:number,v:number,w:number,d:number,r:number,c=GOLD,rz=0)=>
    batch.add('flat',SPHERE,trs(x+u,y+h,z+v,0,0,rz,w,d,r),c);
  const slab=(u:number,h:number,v:number,w:number,d:number,r:number,c:string,rz=0)=>
    batch.add('flat',new THREE.BoxGeometry(),trs(x+u,y+h,z+v,0,0,rz,w,d,r),c);
  slab(0,2,-1.52,4.2,4,.65,shade);
  slab(0,1,0,4.5,1.6,3.4,'#bb812f');
  for(const side of [-1,1]){
    slab(side*2.13,2.09,.14,.42,.34,3.7,trim);
    slab(side*2.1,1.15,1.65,.33,2,.4,shade);
    slab(side*2.1,2.48,-1.46,.34,4.8,.44,GOLD);
    form(side*2.1,4.98,-1.46,.25,.34,.24,trim);
    form(side*1.18,1.34,1.04,1.01,1.33,1.53);
    form(side*.92,.22,2.38,.65,.22,.58,shade);
  }
  batch.add('flat',new THREE.CylinderGeometry(1.34,1.91,2.74,28),trs(x,y+3.19,z,0,0,0,1,1,.78),GOLD);
  for(let i=-6;i<=6;i++)form(i*.269,1.13,2.24-.077*Math.abs(i),.19,1.04,.24,i%3?GOLD:'#c08636',i*.042);
  for(const side of [-1,1]){
    form(side*1.45,3.58,.34,.73,1.24,.92,GOLD,side*.48);
    slab(side*.46,4.28,1.12,1.44,.14,.18,trim,side*.51);
    form(side*.77,5.55,-.03,.16,.34,.16);
    form(side*.29,5.66,.683,.237,.066,.06,deep,side*.08);
    form(side*.288,5.52,.709,.133,.046,.041,deep);
    form(side*.42,5.29,.555,.235,.21,.138,'#dfa74a');
    form(side*.196,5.095,.747,.235,.068,.079,shade,-side*.27);
    slab(side*1.09,6.47,-.47,1.13,.31,.18,shade,side*.18);
  }
  form(0,5.42,0,.81,.95,.785,'#e7b451');
  form(0,5.355,.768,.112,.206,.14,trim);
  form(0,4.84,.595,.39,.36,.19,'#976128');
  for(let i=-2;i<=2;i++)form(i*.112,4.78,.75,.068,.29,.07,'#aa7334',i*.1);
  form(0,6.34,-.14,.87,.56,.84,shade);
  form(0,6.1,-.02,.93,.14,.87,'#a97027');
  slab(0,6.14,.83,.38,.23,.07,trim);
  form(0,3.62,1.14,.56,.56,.09,shade);
  for(let i=0;i<18;i++)form(.456*Math.sin(i*.349),3.62+.456*Math.cos(i*.349),1.23,.057,.057,.05,trim);
  form(-2.03,3.68,1.16,.61,.98,.64,GOLD,.55);
  form(-2.43,4.13,1.48,.34,.36,.32,trim);
  form(-2.57,4.31,1.61,.335,.33,.195,trim,-.58);
  for(let i=0;i<5;i++)form(-2.94+i*.117,4.57+i*.056,1.64,.079,i===4?.17:.272,.09,trim,.43);
  form(1.88,2.88,1.08,.7,.68,.9);
  form(1.71,2.64,1.98,.44,.22,.45,trim);
  for(const side of [-1,1]){
    slab(1.48+side*.51,2.89,2.12,1.05,.19,1.28,shade,side*.18);
    slab(1.48+side*.51,3.01,2.12,1.03,.11,1.26,'#ffe19a',side*.18);
    for(let k=0;k<4;k++)slab(1.48+side*.51,3.075,1.79+k*.18,.72,.012,.024,shade,side*.18);
  }
  // Sundial, rain gauge and armillary sphere on the pavement in front.
  batch.add('stone', CYLINDER8, trs(x - 5, 0.5, z + 9, 0, 0, 0, 0.7, 1, 0.7), STONE_DARK);
  batch.add('flat', SPHERE, trs(x - 5, 1.2, z + 9, 0, 0, 0, 0.75, 0.3, 0.75), BRONZE);
  batch.add('stone', CYLINDER8, trs(x, 0.45, z + 9.6, 0, 0, 0, 0.5, 0.9, 0.5), STONE_DARK);
  batch.add('flat', CYLINDER8, trs(x, 1.3, z + 9.6, 0, 0, 0, 0.26, 0.9, 0.26), BRONZE);
  batch.add('stone', CYLINDER8, trs(x + 5, 0.4, z + 9, 0, 0, 0, 0.75, 0.8, 0.75), STONE_DARK);
  batch.add('flat', new THREE.TorusGeometry(0.62, 0.06, 6, 16), trs(x + 5, 1.6, z + 9, 0.6, 0, 0), BRONZE);
  batch.add('flat', new THREE.TorusGeometry(0.62, 0.06, 6, 16), trs(x + 5, 1.6, z + 9, 0, 0.8, 1.2), BRONZE);
}

/** Admiral Yi Sun-sin: a dark bronze figure high on a column, sword in hand, a turtle ship at his feet. */
function addAdmiralYi(batch: Batch): void {
  const { x, z } = YI_STATUE;
  batch.add('wall', CYLINDER8, trs(x, 0.6, z, 0, 0, 0, 5.2, 1.2, 5.2), STONE, [6, 0.4]);
  batch.box('wall', x, 6.4, z, 3.6, 10.6, 3.6, GRANITE, { tile: 3, skipBottom: true });
  batch.box('wall', x, 11.9, z, 4.4, 0.6, 4.4, STONE, { tile: 3 });
  const y = 12.2;
  const dark='#574535',metal='#937449',edge='#c49e66',shadow='#302f29',patina='#52615a';
  const bead=new THREE.SphereGeometry(1,10,7);
  const oval=(u:number,h:number,v:number,w:number,d:number,r:number,c=metal,tilt=0)=>
    batch.add('flat',bead,trs(x+u,y+h,z+v,0,0,tilt,w,d,r),c);
  const band=(h:number,top:number,bottom:number,d:number,c:string)=>
    batch.add('flat',new THREE.CylinderGeometry(top,bottom,d,24),trs(x,y+h,z,0,0,0,1,1,.76),c);
  for(let i=1;i<12;i++)batch.box('wall',x,1.1+i*.87,z,3.61,.025,3.61,'#74716b');
  // Silhouette of the monument's ceremonial sword, cast into the sculpture.
  batch.add('flat',new THREE.BoxGeometry(),trs(x-1.23,y+2.11,z+1.04,0,0,.09,.238,4.16,.23),'#ae8853');
  batch.add('flat',new THREE.BoxGeometry(),trs(x-1.23,y+2.11,z+1.16,0,0,.09,.06,4.16,.04),'#efd293');
  batch.box('flat',x-1.4,y+3.31,z+1.07,.65,.13,.28,'#c69855');
  batch.add('flat',CYLINDER8,trs(x-1.46,y+4.23,z+1.05,0,0,.09,.126,1.24,.126),'#94724a');
  batch.add('flat',SPHERE,trs(x-1.51,y+4.84,z+1.05,0,0,0,.148),'#ebc782');
  for(const side of [-1,1]){
    oval(side*.71,.24,.18,.44,.25,.65,dark);
    oval(side*.69,.77,0,.42,.69,.43,patina);
    oval(side*.86,4.27,0,.61,.39,.62,metal);
    for(let k=0;k<4;k++)oval(side*(1.05+.075*k),4.31-k*.14,0,.49,.185,.57,k%2?dark:metal,side*-.34);
  }
  band(1.82,.78,1.46,2.44,dark);
  const plate=new THREE.IcosahedronGeometry(1);
  for(let row=0;row<10;row++){
    const r=1.46-.066*row;
    for(let i=0;i<32;i++){
      const a=(i+.5)*Math.PI/16;
      if(row<6&&Math.cos(a)>.965)continue;
      batch.add('flat',plate,trs(x+Math.sin(a)*r,y+.8+row*.23,z+Math.cos(a)*r*.76,0,a,0,.105*r,.195,.091),i%5===0?'#826b48':metal);
    }
  }
  for(let i=-2;i<=2;i++)oval(.127*i,1.49,1.05,.083,.85,.08,i%2?dark:shadow,i*.065);
  band(3.65,1.11,.76,1.42,metal);band(3.01,.93,.96,.27,shadow);
  oval(0,3.02,.74,.34,.215,.095,edge);
  for(let i=0;i<3;i++)band(4.3+i*.135,.84-i*.1,.96-i*.1,.15,i===1?dark:edge);
  oval(-1.34,3.68,.14,.38,.64,.44,dark,-.25);
  oval(-1.49,3.51,.56,.37,.39,.51,metal);
  oval(1.5,3.83,.05,.34,.75,.4,dark,.55);
  oval(1.48,3.25,.33,.35,.68,.36,metal,-.94);
  for(const side of [-1,1]){
    const u=side<0?-1.41:1.07,h=side<0?3.68:3.04,v=side<0?1:.54;
    oval(u,h,v,.29,.29,.24,metal);
    for(let k=0;k<4;k++)oval(u,h-.16+k*.105,v+.2,.22,.068,.08,edge,.1*side);
    oval(side*.51,5.04,-.16,.22,.62,.54,dark,side*.18);
  }
  oval(0,5.17,.09,.546,.664,.538,metal);
  for(const side of [-1,1]){
    oval(side*.29,5.05,.498,.195,.159,.116,metal);
    oval(side*.2,5.25,.58,.18,.046,.06,shadow,side*.22);
    oval(side*.2,5.17,.59,.118,.025,.044,dark);
    oval(side*.14,4.92,.63,.18,.049,.062,shadow,-side*.34);
  }
  oval(0,5.065,.624,.084,.17,.103,edge);
  oval(0,4.69,.52,.26,.31,.15,dark);
  oval(0,5.62,0,.662,.59,.662,metal);
  oval(0,5.44,.1,.78,.093,.82,edge);
  oval(0,5.78,.56,.051,.34,.094,edge);
  for(const i of [-1,0,1])oval(i*.11,6.33,0,.063,.235,.065,edge,-i*.45);
  // Raised ship, dragon prow and stern pennant.
  const ship='#586672';
  batch.box('wall',x,.82,z+4.4,3.5,1.64,5.45,STONE);
  batch.box('flat',x,2.16,z+4.4,1.93,.89,4.85,ship);
  oval(0,-9.61,4.4,1.04,.52,2.41,patina);
  for(const side of [-1,1]){
    for(let k=0;k<4;k++)batch.box('flat',x+side*.99,1.85+.08*k,z+4.4,.09,.043,4.92,shadow);
    for(let i=0;i<12;i++){
      const v=2.2+i*.401;
      batch.box('flat',x+side*.99,2.39,z+v,.074,.42,.367,'#829095');
      oval(side*1.04,-9.81,v,.049,.069,.069,shadow);
      batch.add('flat',CYLINDER8,trs(x+side*1.32,1.89,z+v,0,0,side*.98,.026,.88,.026),ship);
    }
    for(let i=0;i<20;i++)batch.add('flat',CONE8,trs(x+side*.38,3.11-.055*Math.pow((i-10)/5,2),z+2.4+i*.2,0,0,0,.054,.19,.054),ship);
  }
  oval(0,-9.22,6.62,.211,.625,.227,ship);
  oval(0,-8.65,6.86,.31,.246,.484,ship);
  for(const side of [-1,1]){
    oval(side*.21,-8.45,6.65,.059,.23,.066,ship,-side*.4);
    oval(side*.26,-8.6,6.98,.046,.05,.06,edge);
  }
  oval(0,-8.77,7.24,.27,.13,.28,'#767e7d');
  oval(0,-8.92,7.21,.22,.07,.25,shadow);
  for(const side of [-1,1]){
    oval(side*.115,-8.7,7.44,.061,.046,.07,shadow);
    oval(side*.22,-8.56,7.11,.105,.081,.058,edge);
    for(let k=0;k<4;k++)oval(side*(.25+k*.035),-8.74-k*.12,6.7,.085,.19,.15,patina,side*.36);
  }
  batch.box('flat',x,3.12,z+2.31,.055,1.51,.055,ship);
  for(let i=0;i<10;i++)batch.box('flat',x+.09*Math.sin(i*.59),3.55-.018*i,z+2.3-i*.106,.044,.57,.118,patina);
}

function addHaetae(batch: Batch): void {
  for (const spot of HAETAE) {
    const facing = spot.x < 0 ? 0.25 : -0.25;
    batch.box('wall', spot.x, 0.6, spot.z, 2.8, 1.2, 3.6, STONE, { tile: 3, skipBottom: true, rotY: facing });
    batch.add('stone', SPHERE, trs(spot.x, 2.2, spot.z - 0.2, 0, facing, 0, 1.05, 1.15, 1.45), STONE);
    batch.add('stone', SPHERE, trs(spot.x + Math.sin(facing) * 1, 3.15, spot.z + 1.05, 0, facing, 0, 0.85, 0.82, 0.85), STONE);
    batch.add('stone', CONE6, trs(spot.x + Math.sin(facing) * 1, 4.1, spot.z + 0.95, 0, 0, 0, 0.2, 0.55, 0.2), STONE_DARK);
    for (const side of [-0.45, 0.45]) batch.add('flat', SPHERE, trs(spot.x + Math.sin(facing) * 1 + side, 3.3, spot.z + 1.8, 0, 0, 0, 0.12, 0.12, 0.08), '#3a3836');
  }
}

// ---------------------------------------------------------------- the square and the courts

function addPavements(batch: Batch): void {
  // The stone platform before the gate, with its raised middle lane.
  batch.box('wall', (WOLDAE.x0 + WOLDAE.x1) / 2, 0.2, (WOLDAE.z0 + WOLDAE.z1) / 2, WOLDAE.x1 - WOLDAE.x0, 0.4, WOLDAE.z1 - WOLDAE.z0, STONE, { tile: 3, skipBottom: true });
  batch.ground('paving', WOLDAE.x0, WOLDAE.x1, WOLDAE.z0, WOLDAE.z1, 0.41, '#f0ebdf', 5);
  batch.ground('stone', -2.6, 2.6, WOLDAE.z0, WOLDAE.z1, 0.425, '#fbf8f0', 2.6);
  addRailing(batch, WOLDAE.x0 + 0.2, WOLDAE.z0, WOLDAE.x0 + 0.2, WOLDAE.z1, 0.4);
  addRailing(batch, WOLDAE.x1 - 0.2, WOLDAE.z0, WOLDAE.x1 - 0.2, WOLDAE.z1, 0.4);
  // The king's way: a three-lane stone path up the middle of the palace.
  const way = (z0: number, z1: number) => {
    batch.ground('paving', -6, 6, z0, z1, 0.02, '#e9e3d6', 4);
    batch.ground('stone', -1.8, 1.8, z0, z1, 0.035, '#f6f2e8', 3.6);
  };
  way(-65, -8);
  way(-96.5, -75);
  way(-125, -105.5);
  // The throne court is paved wall to wall with rough flagstones.
  batch.ground('paving', -63.6, 63.6, -237.6, -132.4, 0.018, '#ded8ca', 7);
  way(-158, -135);
  // First court between the two inner gates.
  batch.ground('paving', -79.6, 79.6, -127.6, -72.4, 0.016, '#e2dccf', 7);
}

/** Silk lanterns on posts: along the gate's forecourt and the palace's ways. Red over blue, lit. */
export function lanternSpots(): Array<{ x: number; z: number }> {
  const spots: Array<{ x: number; z: number }> = [];
  for (let z = 14; z <= 46; z += 8) spots.push({ x: -17.5, z }, { x: 17.5, z });
  for (let z = -14; z >= -62; z -= 8) spots.push({ x: -7.4, z }, { x: 7.4, z });
  for (let z = -78; z >= -124; z -= 8) {
    if (Math.abs(z + 101) < 6) continue;
    spots.push({ x: -7.4, z }, { x: 7.4, z });
  }
  for (let z = -246; z >= -256; z -= 8) spots.push({ x: -7.4, z }, { x: 7.4, z });
  for (let z = -278; z >= -294; z -= 8) spots.push({ x: -7.4, z }, { x: 7.4, z });
  for (let z = -318; z >= -334; z -= 8) spots.push({ x: -7.4, z }, { x: 7.4, z });
  for (let z = -182; z >= -210; z -= 7) spots.push({ x: -77.6, z });
  for (let x = -18; x <= 38; x += 8) spots.push({ x, z: -381 });
  return spots;
}

function addLanterns(batch: Batch): void {
  for (const spot of lanternSpots()) {
    const base = heightAt(spot.x, spot.z);
    batch.box('flat', spot.x, base + 1.15, spot.z, 0.12, 2.3, 0.12, '#3a2d28', { skipBottom: true });
    batch.box('flat', spot.x, base + 2.36, spot.z, 0.5, 0.08, 0.5, '#3a2d28');
    batch.box('glow', spot.x, base + 2.02, spot.z, 0.46, 0.3, 0.46, '#ff7a5c');
    batch.box('glow', spot.x, base + 1.74, spot.z, 0.46, 0.26, 0.46, '#7fb3ff');
    batch.box('glow', spot.x, base + 1.89, spot.z, 0.48, 0.05, 0.48, '#ffe7a8');
  }
}

export function buildStaticWorld(projections?: Map<string,THREE.BufferGeometry>): Batch {
  const batch = new Batch();
  for (const spec of HALLS) {
    const capture=projections && ['gwanghwamun','heungnyemun','geunjeongmun','geunjeongjeon'].includes(spec.id)
      ? batch.startProjection() : null;
    if (spec.stoneGate) addStoneGate(batch, spec);
    else addHall(batch, spec, spec.id === 'geunjeongjeon' ? TERRACE.tiers[1].h : spec.id === 'gyeonghoeru' ? 0 : 0);
    if(capture) projections?.set(spec.id,capture(spec.z));
  }
  // The throne: a red seat before the painted screen of sun, moon and five peaks, seen through the open front.
  const throne = HALL_BY_ID.geunjeongjeon;
  const floor = TERRACE.tiers[1].h;
  batch.box('flat', throne.x, floor + 2.6, throne.z + throne.d / 2 - 0.02, 5.2, 4.6, 0.06, '#27324a');
  batch.box('glow', throne.x, floor + 1.2, throne.z + throne.d / 2 + 0.3, 2.2, 1.6, 0.5, '#c4372a');
  batch.box('glow', throne.x, floor + 0.3, throne.z + throne.d / 2 + 0.7, 3.4, 0.5, 1.2, '#a82c22');
  addWalls(batch);
  addTerrace(batch);
  addBridges(batch);
  addWaterEdges(batch);
  addPagoda(batch);


  addHaetae(batch);
  addPavements(batch);
  addLanterns(batch);
  addNoteBoardFrames(batch);
  addSquare(batch);
  addSpots(batch);
  addBusking(batch);
  return batch;
}

export { RIDGE_WHITE, beam };

/** Gold-on-black boards, read from the right facing the southern elevation. */
function throneScreen(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width=768; canvas.height=400;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#152e55'; c.fillRect(0,0,768,400);
  for (const x of [132,636]) {
    c.fillStyle=x<384?'#fff8df':'#ea4930';
    c.beginPath(); c.arc(x,74,37,0,2*Math.PI); c.fill();
  }
  // Five peaks in mineral blues and greens, falling water, and foam-lined waves.
  for (let i=0;i<5;i++) {
    const x=76+154*i, y=[131,96,35,96,131][i];
    for (let k=0;k<8;k++) {
      c.beginPath(); c.moveTo(x-157,350);
      c.bezierCurveTo(x-121,214,x-50,y+26*k,x,y+26*k);
      c.bezierCurveTo(x+57,y+26*k,x+80,235,x+155,350);
      c.fillStyle=['#286892','#19877e','#245885'][k%3]; c.fill();
      c.strokeStyle='#7bc6b0'; c.lineWidth=3; c.stroke();
    }
  }
  for(const x of [202,566]){
    c.fillStyle='#bee6dc'; c.fillRect(x,212,11,141);
    c.fillStyle='#e2b16b'; c.fillRect(x<384?39:720,150,9,185);
    for(let i=0;i<7;i++){
      c.beginPath(); c.ellipse((x<384?42:724)+Math.sin(i*3.6)*25,148+i*21,39,13,0,0,Math.PI*2);
      c.fillStyle='#115644'; c.fill(); c.strokeStyle='#84b874'; c.stroke();
    }
  }
  for(let y=338;y<=420;y+=15) for(let x=0;x<800;x+=44) {
    c.fillStyle='#194974'; c.strokeStyle='#c6e7df';
    c.beginPath(); c.arc(x+y%2*22,y,27,Math.PI,2*Math.PI); c.fill(); c.stroke();
  }
  c.strokeStyle='#c69743';c.lineWidth=15;c.strokeRect(0,0,768,400);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const screen=new THREE.Mesh(new THREE.PlaneGeometry(4.92,2.78),new THREE.MeshBasicMaterial({map}));
  const throne=HALL_BY_ID.geunjeongjeon;
  screen.position.set(throne.x,TERRACE.tiers[1].h+3.28,throne.z+throne.d/2+.08);
  return screen;
}

export function addPalaceSigns(scene: THREE.Scene): void {
  const monument=new Batch();
  addAdmiralYi(monument);
  addSejong(monument);
  const bronze=new THREE.MeshPhongMaterial({vertexColors:true,shininess:18,specular:0x78654f});
  bronze.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      'vec3 localN=inverseTransformDirection(normal,viewMatrix); float wash=.24+.72*max(0.,dot(localN,normalize(vec3(.45,-.52,.86)))); outgoingLight+=diffuseColor.rgb*wash*vec3(1.38,1.04,.68);\n#include <opaque_fragment>');
  };
  for(const mesh of monument.build({flat:bronze,stone:bronze,wall:new THREE.MeshLambertMaterial({vertexColors:true,emissive:0x544d42})} as never))scene.add(mesh);
  const inscription=document.createElement('canvas');
  inscription.width=128;inscription.height=1152;
  const ink=inscription.getContext('2d')!;
  ink.font='bold 99px "Batang",serif';ink.textAlign='center';
  ink.fillStyle='#cdb075';ink.shadowColor='#16110b';ink.shadowBlur=4;ink.shadowOffsetY=4;
  [...'忠武公李舜臣將軍像'].forEach((ch,i)=>ink.fillText(ch,64,105+i*126));
  const letters=new THREE.CanvasTexture(inscription);letters.colorSpace=THREE.SRGBColorSpace;
  const title=new THREE.Mesh(new THREE.PlaneGeometry(.91,8.19),new THREE.MeshBasicMaterial({map:letters,transparent:true}));
  title.position.set(YI_STATUE.x,6.84,YI_STATUE.z+1.84);scene.add(title);
  scene.add(throneScreen());
  const name=document.createElement('canvas');
  name.width=768;name.height=160;
  const pen=name.getContext('2d')!;
  pen.fillStyle='#f5e8cc';pen.fillRect(0,0,768,160);
  pen.font='bold 102px Batang, serif';pen.fillStyle='#292527';pen.textAlign='center';
  [...'세종대왕'].forEach((ch,i)=>pen.fillText(ch,120+176*i,116));
  const stone=new THREE.CanvasTexture(name);stone.colorSpace=THREE.SRGBColorSpace;
  const plaque=new THREE.Mesh(new THREE.PlaneGeometry(8.98,1.9),new THREE.MeshBasicMaterial({map:stone}));
  plaque.position.set(SEJONG_STATUE.x,3.2,SEJONG_STATUE.z+3.58);
  scene.add(plaque);
  for(const [id,title] of Object.entries({gwanghwamun:'門化光',heungnyemun:'門禮興',geunjeongmun:'門政勤',geunjeongjeon:'殿政勤',sajeongjeon:'殿政思',gangnyeongjeon:'殿寧康',gyotaejeon:'殿泰交',gyeonghoeru:'樓會慶'})){
    const spec=HALL_BY_ID[id];
    const canvas=document.createElement('canvas');
    canvas.width=512; canvas.height=176;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#181817';ctx.fillRect(0,0,512,176);
    ctx.strokeStyle='#c99947';ctx.lineWidth=5;ctx.strokeRect(6,6,500,164);
    ctx.font='bold 124px "Batang", "Noto Serif CJK KR", serif';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#ffcf69';
    [...title].forEach((ch,i)=>ctx.fillText(ch,103+153*i,94));
    const map=new THREE.CanvasTexture(canvas); map.colorSpace=THREE.SRGBColorSpace;
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(4.2,1.44),new THREE.MeshBasicMaterial({map}));
    const y=id==='geunjeongjeon'?TERRACE.tiers[1].h:0;
    if (spec.stoneGate) {
      const upperEave=spec.stoneGate+.2+spec.bodyH*1.52+spec.roofH*.62*.7;
      sign.position.set(spec.x,upperEave-1.22,spec.z+8.4*.35+.46);
      sign.scale.setScalar(1.24);
    } else {
      sign.position.set(spec.x,y+spec.base+spec.bodyH-1.05,spec.z+spec.d/2+1.12);
    }
    scene.add(sign);
  }
}
