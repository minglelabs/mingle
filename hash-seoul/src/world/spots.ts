// The gathering spots of the square as they stand in the world: a low wooden
// deck with a tea table under a tree, straw cushions around a brazier, mats on
// a lawn, a deck under silk lanterns, stone steps that look at the gate. Each
// has a ring on the ground (inside it everybody is one talk) and a tall pole
// with a cloth banner. Nothing here moves, so it all goes into the big batch.

import * as THREE from 'three';
import { DECK, LANTERN_DECK, MATS, SPOTS, SPOT_OPEN, SPOT_RADIUS, STEPS, heightAt, type Seat, type Spot } from '../../shared/map.ts';
import { trs, type Batch } from './batch.ts';

/** Where a spot's floating label sits, over its middle. */
export const SPOT_LABEL_HEIGHT = 4.3;

/** One colour per spot: its banner, its label, its dot on the map. */
export const SPOT_COLORS: Record<string, string> = {
  neuti: '#4f9a7c',
  hwaro: '#d9653b',
  dotjari: '#d99a2b',
  chorong: '#c9485b',
  gyedan: '#4f7cac',
  bunsu: '#8a6fb3',
};

const WOOD = '#8a5a3c';
const WOOD_LIGHT = '#c99d6e';
const WOOD_DARK = '#5a3a2a';
const STONE = '#d8d2c4';
const CUSHIONS = ['#3f5a8a', '#c9605a', '#d9a441', '#5e9c83'];

const RING = new THREE.RingGeometry(SPOT_RADIUS - 0.2, SPOT_RADIUS, 72);
const DISC = new THREE.CircleGeometry(1, 40);
const TUB = new THREE.CylinderGeometry(1, 1, 1, 16);
const BOWL = new THREE.CylinderGeometry(1, 0.66, 1, 16);
const CONE = new THREE.ConeGeometry(1, 1, 7);
const BALL = new THREE.SphereGeometry(1, 10, 7);
const FLAT = -Math.PI / 2;

function tub(batch: Batch, x: number, y: number, z: number, radius: number, height: number, color: string, key: 'flat' | 'glow' = 'flat'): void {
  batch.add(key, TUB, trs(x, y + height / 2, z, 0, 0, 0, radius, height, radius), color);
}

function cushion(batch: Batch, seat: Seat, index: number, round: boolean): void {
  const y = heightAt(seat.x, seat.z);
  if (round) tub(batch, seat.x, y, seat.z, 0.37, 0.13, index % 2 === 0 ? '#d8b877' : '#caa765');
  else batch.box('flat', seat.x, y + 0.04, seat.z, 0.62, 0.08, 0.62, CUSHIONS[index % CUSHIONS.length], { rotY: seat.r });
}

/** A low round table with a kettle and cups. */
function teaTable(batch: Batch, x: number, y: number, z: number, radius: number): void {
  tub(batch, x, y + 0.26, z, radius, 0.06, '#6b2f22');
  for (const [lx, lz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) batch.box('flat', x + lx * radius * 0.6, y + 0.13, z + lz * radius * 0.6, 0.07, 0.26, 0.07, '#4f2219');
  batch.add('flat', BALL, trs(x - 0.08, y + 0.42, z + 0.04, 0, 0, 0, 0.13, 0.11, 0.13), '#e9e3d5');
  tub(batch, x - 0.08, y + 0.52, z + 0.04, 0.03, 0.04, '#b9b09c');
  for (const [lx, lz] of [[0.24, -0.12], [0.1, 0.3], [-0.3, -0.2]]) tub(batch, x + lx, y + 0.32, z + lz, 0.05, 0.06, '#f6f1e6');
}

function banner(batch: Batch, spot: Spot): void {
  const { x, z } = spot.pole;
  const [dx, dz] = SPOT_OPEN[spot.open];
  const color = SPOT_COLORS[spot.id] ?? '#c9485b';
  const tint = new THREE.Color(color);
  const turn = dx !== 0 ? Math.PI / 2 : 0;
  batch.box('flat', x, 0.1, z, 0.42, 0.2, 0.42, '#cfc8b9');
  batch.box('flat', x, 2.4, z, 0.12, 4.6, 0.12, WOOD_DARK);
  // The cloth hangs from a short arm, turned to whoever walks up.
  const ax = x - dz * 0.42;
  const az = z + dx * 0.42;
  batch.box('flat', ax, 4.52, az, 1.1, 0.08, 0.08, WOOD_DARK, { rotY: turn });
  batch.box('flat', ax, 4.36, az, 0.78, 0.2, 0.05, `#${tint.clone().lerp(new THREE.Color('#ffffff'), 0.55).getHexString()}`, { rotY: turn });
  batch.box('flat', ax, 3.62, az, 0.78, 1.28, 0.05, color, { rotY: turn });
  batch.box('flat', ax, 2.9, az, 0.78, 0.16, 0.05, `#${tint.clone().multiplyScalar(0.72).getHexString()}`, { rotY: turn });
}

function deck(batch: Batch, spot: Spot): void {
  const { x, z } = spot;
  const top = DECK.h;
  for (const lx of [-1, 0, 1]) for (const lz of [-1, 1]) batch.box('flat', x + lx * (DECK.w / 2 - 0.3), (top - 0.12) / 2, z + lz * (DECK.d / 2 - 0.3), 0.24, top - 0.12, 0.24, WOOD_DARK);
  batch.box('flat', x, top - 0.07, z, DECK.w, 0.14, DECK.d, WOOD, { topColor: WOOD_LIGHT });
  // Dark gaps between the planks.
  for (let plank = 1; plank < 7; plank++) batch.box('flat', x, top + 0.002, z - DECK.d / 2 + (plank * DECK.d) / 7, DECK.w - 0.1, 0.006, 0.035, '#9a7049');
  teaTable(batch, x, top, z, 0.55);
  spot.seats.forEach((seat, index) => cushion(batch, seat, index, false));
}

function fire(batch: Batch, spot: Spot): void {
  const { x, z } = spot;
  batch.add('flat', DISC, trs(x, 0.04, z, FLAT, 0, 0, 3.9, 3.9, 1), '#c3baa8');
  tub(batch, x, 0, z, 0.85, 0.2, '#8c8478');
  for (let leg = 0; leg < 3; leg++) {
    const angle = (leg / 3) * Math.PI * 2;
    batch.box('flat', x + Math.sin(angle) * 0.38, 0.36, z + Math.cos(angle) * 0.38, 0.09, 0.32, 0.09, '#2f2a28');
  }
  batch.add('flat', BOWL, trs(x, 0.69, z, 0, 0, 0, 0.62, 0.34, 0.62), '#3a3431');
  tub(batch, x, 0.855, z, 0.52, 0.03, '#ff7a2e', 'glow');
  batch.box('flat', x, 0.92, z, 0.62, 0.1, 0.1, '#4a342a', { rotY: 0.5 });
  batch.box('flat', x, 0.94, z, 0.58, 0.1, 0.1, '#3f2c24', { rotY: -0.9 });
  for (const [lx, lz, radius, height, color] of [
    [0, 0, 0.17, 0.52, '#ff8b33'],
    [0.14, 0.06, 0.11, 0.34, '#ffb347'],
    [-0.12, -0.08, 0.1, 0.3, '#ffd27a'],
    [-0.04, 0.14, 0.09, 0.26, '#ff6a2a'],
  ] as const) {
    batch.add('glow', CONE, trs(x + lx, 0.95 + height / 2, z + lz, 0, 0, 0, radius, height, radius), color);
  }
  spot.seats.forEach((seat, index) => cushion(batch, seat, index, true));
}

function mats(batch: Batch, spot: Spot): void {
  const { x, z } = spot;
  batch.add('flat', DISC, trs(x, 0.04, z, FLAT, 0, 0, 6.3, 6.3, 1), '#8fb872');
  const stripes = ['#d6604d', '#4f7cac', '#6aa56b'];
  for (let mat = 0; mat < 3; mat++) {
    const angle = (mat / 3) * Math.PI * 2 + Math.PI / 3;
    const cx = x + Math.sin(angle) * MATS.away;
    const cz = z + Math.cos(angle) * MATS.away;
    batch.box('flat', cx, 0.085, cz, MATS.w, 0.03, MATS.d, '#eadfc4', { rotY: angle });
    for (const offset of [-0.62, 0, 0.62]) {
      batch.box('flat', cx + Math.sin(angle) * offset, 0.102, cz + Math.cos(angle) * offset, MATS.w, 0.006, 0.14, stripes[mat], { rotY: angle });
    }
  }
  // A paper lamp in the middle.
  batch.box('flat', x, 0.1, z, 0.5, 0.06, 0.5, WOOD_DARK);
  batch.box('glow', x, 0.37, z, 0.36, 0.48, 0.36, '#ffe9b0');
  batch.box('flat', x, 0.64, z, 0.44, 0.06, 0.44, WOOD_DARK);
}

function lanterns(batch: Batch, spot: Spot): void {
  const { x, z } = spot;
  const top = LANTERN_DECK.h;
  const size = LANTERN_DECK.size;
  const post = LANTERN_DECK.post;
  batch.box('flat', x, top - 0.07, z, size, 0.14, size, WOOD, { topColor: WOOD_LIGHT });
  batch.box('flat', x, (top - 0.14) / 2, z, size - 0.5, top - 0.14, size - 0.5, WOOD_DARK);
  for (let plank = 1; plank < 9; plank++) batch.box('flat', x, top + 0.002, z - size / 2 + (plank * size) / 9, size - 0.1, 0.006, 0.035, '#9a7049');
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) batch.box('flat', x + sx * post, top + 1.55, z + sz * post, 0.18, 3.1, 0.18, WOOD);
    batch.box('flat', x, top + 3.08, z + sx * post, post * 2 + 0.5, 0.12, 0.14, WOOD_DARK);
    batch.box('flat', x + sx * post, top + 3.08, z, 0.14, 0.12, post * 2 + 0.5, WOOD_DARK);
  }
  // Red-over-blue silk lanterns, two on each side.
  const hang = (lx: number, lz: number) => {
    const y = top + 3.02;
    batch.box('flat', x + lx, y - 0.14, z + lz, 0.02, 0.28, 0.02, '#3a3431');
    batch.box('flat', x + lx, y - 0.3, z + lz, 0.3, 0.04, 0.3, WOOD_DARK);
    batch.box('glow', x + lx, y - 0.43, z + lz, 0.27, 0.22, 0.27, '#f0574a');
    batch.box('glow', x + lx, y - 0.65, z + lz, 0.27, 0.22, 0.27, '#4a78e0');
    batch.box('flat', x + lx, y - 0.78, z + lz, 0.3, 0.04, 0.3, WOOD_DARK);
    batch.box('flat', x + lx, y - 0.9, z + lz, 0.04, 0.2, 0.04, '#f2c94c');
  };
  for (const side of [-1, 1]) {
    for (const along of [-1.05, 1.05]) {
      hang(side * post, along);
      hang(along, side * post);
    }
  }
  teaTable(batch, x, top, z, 0.5);
  spot.seats.forEach((seat, index) => cushion(batch, seat, index, false));
}

function steps(batch: Batch, spot: Spot): void {
  const { x, z } = spot;
  const front = z - (STEPS.tiers * STEPS.run) / 2;
  for (let tier = 0; tier < STEPS.tiers; tier++) {
    const height = (tier + 1) * STEPS.rise;
    const cz = front + tier * STEPS.run + STEPS.run / 2;
    batch.box('stone', x, height / 2, cz, STEPS.w, height, STEPS.run, STONE, { tile: 2.4, skipBottom: true });
    // A wooden seat along the front of each tier.
    batch.box('flat', x, height + 0.02, cz - STEPS.run / 2 + 0.62, STEPS.w - 0.5, 0.04, 1.05, WOOD_LIGHT);
  }
  spot.seats.forEach((seat, index) => cushion(batch, seat, index, false));
}

export function addSpots(batch: Batch): void {
  for (const spot of SPOTS) {
    batch.add('flat', RING, trs(spot.x, 0.06, spot.z, FLAT, 0, 0), '#f4c35a');
    banner(batch, spot);
    if (spot.kind === 'deck') deck(batch, spot);
    else if (spot.kind === 'fire') fire(batch, spot);
    else if (spot.kind === 'mats') mats(batch, spot);
    else if (spot.kind === 'lanterns') lanterns(batch, spot);
    else steps(batch, spot);
  }
}
