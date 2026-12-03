// A Korean tiled roof: the surface sags from the ridge to the eave and the
// corners sweep up. Built as four curved patches (front, back and the two
// ends) so the tile rows always run down the slope.

import * as THREE from 'three';
import type { Batch } from './batch.ts';

export const ROOF_TILE = '#565b66';
export const ROOF_EDGE = '#3d4149';
export const RIDGE_WHITE = '#ece8dd';
export const EAVE_GREEN = '#2f7462';
export const GABLE_RED = '#a8553f';

export type RoofOptions = {
  /** Center of the footprint and the height of the eave line. */
  x: number;
  y: number;
  z: number;
  /** Half sizes at the eave: `a` along the ridge, `b` across it. */
  a: number;
  b: number;
  /** Ridge height above the eave. */
  h: number;
  /** true = the ridge runs along world x, false = along world z. */
  alongX: boolean;
  /** How far the ridge stops short of the ends, as a share of b: 1 = a plain hipped roof, less = longer ridge with gables. */
  hip?: number;
  /** How much the corners lift. */
  lift?: number;
  /** Palace roofs have a white plastered ridge. */
  ridge?: boolean;
  color?: string;
};

const SEGMENTS_S = 6;
const SEGMENTS_U = 8;

export function addRoof(batch: Batch, options: RoofOptions): void {
  const { x, y, z, a, b, h, alongX } = options;
  const hip = options.hip ?? 0.62;
  const lift = options.lift ?? Math.min(1.5, 0.35 + b * 0.09);
  const ridgeHalf = Math.max(0, a - b * hip);
  const color = options.color ?? ROOF_TILE;
  const profile = (s: number) => h * (1 - s) ** 1.75;
  const corner = (t: number, s: number) => lift * Math.abs(t) ** 2.4 * s * s;

  // Local (along, up, across) to world. A turn around y, so triangles keep their facing.
  const place = (along: number, up: number, across: number): [number, number, number] => (alongX ? [x + along, y + up, z + across] : [x + across, y + up, z - along]);

  type Patch = { points: Array<[number, number, number]>; uvs: Array<[number, number]>; flip: boolean };
  const patches: Patch[] = [];
  const slope = Math.hypot(b, h);

  for (const sign of [1, -1]) {
    // Front (+across) and back (-across).
    const long: Patch = { points: [], uvs: [], flip: sign < 0 };
    for (let i = 0; i <= SEGMENTS_S; i++) {
      const s = i / SEGMENTS_S;
      for (let j = 0; j <= SEGMENTS_U; j++) {
        const t = (j / SEGMENTS_U) * 2 - 1;
        const along = t * (ridgeHalf + (a - ridgeHalf) * s);
        long.points.push(place(along, profile(s) + corner(t, s), sign * b * s));
        long.uvs.push([along / 2, (s * slope) / 2]);
      }
    }
    patches.push(long);
    // The ends (+along and -along).
    const end: Patch = { points: [], uvs: [], flip: sign < 0 };
    for (let i = 0; i <= SEGMENTS_S; i++) {
      const s = i / SEGMENTS_S;
      for (let j = 0; j <= SEGMENTS_U; j++) {
        const t = (j / SEGMENTS_U) * 2 - 1;
        const across = t * b * s;
        end.points.push(place(sign * (ridgeHalf + (a - ridgeHalf) * s), profile(s) + corner(t, s), across));
        end.uvs.push([across / 2, (s * slope) / 2]);
      }
    }
    patches.push(end);
  }

  const columns = SEGMENTS_U + 1;
  patches.forEach((patch, patchIndex) => {
    const isEnd = patchIndex % 2 === 1;
    const geometry = new THREE.BufferGeometry();
    const positions: number[] = [];
    const uvs: number[] = [];
    for (let index = 0; index < patch.points.length; index++) {
      positions.push(...patch.points[index]);
      uvs.push(...patch.uvs[index]);
    }
    const indices: number[] = [];
    for (let i = 0; i < SEGMENTS_S; i++) {
      for (let j = 0; j < SEGMENTS_U; j++) {
        const p00 = i * columns + j;
        const p01 = p00 + 1;
        const p10 = p00 + columns;
        const p11 = p10 + 1;
        // Seen from above these wind counter-clockwise on the +across / +along patches.
        const upward = isEnd ? [p01, p11, p10, p01, p10, p00] : [p10, p11, p01, p10, p01, p00];
        if (patch.flip) upward.reverse();
        indices.push(...upward);
      }
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    batch.add('roof', geometry, IDENTITY, color);

    // The painted underside of the eaves, a little below, facing down.
    const under = geometry.clone();
    const underPositions = under.getAttribute('position') as THREE.BufferAttribute;
    for (let index = 0; index < underPositions.count; index++) underPositions.setY(index, underPositions.getY(index) - 0.24);
    under.setIndex([...indices].reverse());
    under.computeVertexNormals();
    batch.add('flat', under, IDENTITY, EAVE_GREEN);

    // The eave's edge, between the two.
    const rim: number[] = [];
    const last = SEGMENTS_S * columns;
    for (let j = 0; j < SEGMENTS_U; j++) {
      const p = patch.points[last + j];
      const q = patch.points[last + j + 1];
      rim.push(p[0], p[1], p[2], q[0], q[1], q[2], q[0], q[1] - 0.24, q[2]);
      rim.push(p[0], p[1], p[2], q[0], q[1] - 0.24, q[2], p[0], p[1] - 0.24, p[2]);
      rim.push(q[0], q[1], q[2], p[0], p[1], p[2], q[0], q[1] - 0.24, q[2]);
      rim.push(q[0], q[1] - 0.24, q[2], p[0], p[1], p[2], p[0], p[1] - 0.24, p[2]);
    }
    batch.triangles('flat', rim, ROOF_EDGE);
    geometry.dispose();
    under.dispose();
  });

  // Gables: the upright triangle at each end of a long ridge.
  if (hip < 0.95 && ridgeHalf > 0.5) {
    const s = 0.46;
    for (const sign of [1, -1]) {
      const apex = place(sign * (ridgeHalf + 0.05), h - 0.08, 0);
      const foot = sign * (ridgeHalf + (a - ridgeHalf) * s);
      const left = place(foot, profile(s) + 0.06, b * s);
      const right = place(foot, profile(s) + 0.06, -b * s);
      batch.triangles('flat', [...apex, ...left, ...right, ...apex, ...right, ...left], GABLE_RED);
    }
  }

  if (options.ridge !== false) {
    const length = ridgeHalf * 2 + 0.9;
    const top = place(0, h + 0.18, 0);
    batch.box('flat', top[0], top[1], top[2], alongX ? length : 0.6, 0.56, alongX ? 0.6 : length, RIDGE_WHITE);
    for (const sign of [1, -1]) {
      const end = place(sign * (ridgeHalf + 0.35), h + 0.55, 0);
      batch.box('flat', end[0], end[1], end[2], 0.62, 0.9, 0.62, ROOF_EDGE);
      // Hip ridges down to the four corners.
      for (const side of [1, -1]) {
        let previous: [number, number, number] | null = null;
        for (let step = 0; step <= 4; step++) {
          const s = step / 4;
          const point = place(sign * (ridgeHalf + (a - ridgeHalf) * s), profile(s) + corner(1, s) + 0.16, side * b * s);
          if (previous) beam(batch, previous, point, 0.42, RIDGE_WHITE);
          previous = point;
        }
      }
    }
  }
}

const IDENTITY = new THREE.Matrix4();
const BEAM_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const beamFrom = new THREE.Vector3();
const beamTo = new THREE.Vector3();
const beamMatrix = new THREE.Matrix4();
const beamQuaternion = new THREE.Quaternion();
const beamScale = new THREE.Vector3();
const beamMiddle = new THREE.Vector3();
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/** A square bar from one point to another. */
export function beam(batch: Batch, from: [number, number, number], to: [number, number, number], thickness: number, color: string, key: 'flat' | 'stone' = 'flat'): void {
  beamFrom.set(from[0], from[1], from[2]);
  beamTo.set(to[0], to[1], to[2]);
  const length = beamFrom.distanceTo(beamTo);
  if (length < 0.001) return;
  beamMiddle.addVectors(beamFrom, beamTo).multiplyScalar(0.5);
  beamQuaternion.setFromUnitVectors(Z_AXIS, beamTo.sub(beamFrom).normalize());
  beamScale.set(thickness, thickness, length);
  beamMatrix.compose(beamMiddle, beamQuaternion, beamScale);
  batch.add(key, BEAM_GEOMETRY, beamMatrix, color);
}

/**
 * A simple pitched roof along an axis-aligned line: walls and galleries.
 * `width` is across the line, `h` the ridge height above `y`.
 */
export function addGableRoof(batch: Batch, x0: number, z0: number, x1: number, z1: number, width: number, y: number, h: number, ridge = true): void {
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  const length = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const half = width / 2;
  const halfLength = length / 2 + (ridge ? 0.5 : 0);
  const place = (along: number, up: number, across: number): [number, number, number] => (alongX ? [cx + along, y + up, cz + across] : [cx + across, y + up, cz - along]);
  const slope = Math.hypot(half, h);
  for (const sign of [1, -1]) {
    const a = place(-halfLength, 0, sign * half);
    const b = place(halfLength, 0, sign * half);
    const c = place(halfLength, h, 0);
    const d = place(-halfLength, h, 0);
    const positions = sign > 0 ? [...a, ...b, ...c, ...a, ...c, ...d] : [...b, ...a, ...d, ...b, ...d, ...c];
    const uLength = (halfLength * 2) / 2;
    const vLength = slope / 2;
    const uvs = sign > 0 ? [0, 0, uLength, 0, uLength, vLength, 0, 0, uLength, vLength, 0, vLength] : [0, 0, uLength, 0, uLength, vLength, 0, 0, uLength, vLength, 0, vLength];
    batch.triangles('roof', positions, ROOF_TILE, uvs);
  }
  // Close the two ends and the underside so nothing shows through.
  for (const sign of [1, -1]) {
    const p = place(sign * halfLength, 0, half);
    const q = place(sign * halfLength, 0, -half);
    const top = place(sign * halfLength, h, 0);
    batch.triangles('flat', [...p, ...q, ...top, ...q, ...p, ...top], GABLE_RED);
  }
  {
    const a = place(-halfLength, 0, half);
    const b = place(halfLength, 0, half);
    const c = place(halfLength, 0, -half);
    const d = place(-halfLength, 0, -half);
    batch.triangles('flat', [...a, ...c, ...b, ...a, ...d, ...c], EAVE_GREEN);
  }
  if (ridge) {
    const top = place(0, h + 0.12, 0);
    batch.box('flat', top[0], top[1], top[2], alongX ? length + 1 : 0.42, 0.36, alongX ? 0.42 : length + 1, RIDGE_WHITE);
  }
}
