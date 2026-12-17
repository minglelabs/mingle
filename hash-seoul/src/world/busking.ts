// The busking stage at the square's north tip (shared/map.ts, BUSKING): a low stage
// with the gate behind it and a band's things on it (a drum kit, a keyboard,
// a guitar on its stand by an amplifier, a singer's microphone), a screen
// behind them under a truss of coloured lights, loudspeakers at the corners,
// and on the paving the line around the zone everybody in it shares a talk in.

import * as THREE from 'three';
import { BUSKING } from '../../shared/map.ts';
import { trs, type Batch } from './batch.ts';

const tube = new THREE.CylinderGeometry(1, 1, 1, 18);
const ball = new THREE.SphereGeometry(1, 12, 8);
const play = new THREE.Shape();
play.moveTo(-0.5, -0.6);
play.lineTo(0.62, 0);
play.lineTo(-0.5, 0.6);
play.closePath();
const playMesh = new THREE.ShapeGeometry(play);

/** Where the screen hangs: its centre and size (the page lays YouTube's player over it, Engine.placeScreen). */
export const BUSKING_SCREEN = { x: (BUSKING.stage.x0 + BUSKING.stage.x1) / 2, y: 5.4, z: BUSKING.stage.z0 + 0.55, w: 9.6, h: 5.4 };
/** The stage video's own box, in CSS pixels (16:9 like the screen): the player lays itself out at this size. */
export const SCREEN_PX = { w: 480, h: 270 };

/**
 * The CSS transform that takes a box of w × h pixels, its corner at the origin, onto four points on the page
 * (top-left, top-right, bottom-right, bottom-left, as x, y pairs): a projective map (Heckbert's square to quad).
 */
export function quadTransform(points: number[], w: number, h: number): string {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = points;
  // Seen edge-on, from behind (mirrored) or as a speck: nothing to show.
  const area = (x0 * y1 - x1 * y0 + x1 * y2 - x2 * y1 + x2 * y3 - x3 * y2 + x3 * y0 - x0 * y3) / 2;
  if (!(area > 16)) return '';
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0;
  let h2 = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    const det = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(det) < 1e-9) return '';
    g = (dx3 * dy2 - dx2 * dy3) / det;
    h2 = (dx1 * dy3 - dx3 * dy1) / det;
  }
  const a = x1 - x0 + g * x1, b = x3 - x0 + h2 * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h2 * y3, f = y0;
  const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, h2 / h, 0, 0, 1, 0, c, f, 0, 1];
  if (!m.every(Number.isFinite)) return '';
  // Enough digits for the perspective terms, which are small.
  return `matrix3d(${m.map((n) => +n.toPrecision(7)).join(',')})`;
}

/** The truss the lights hang from, over the screen. */
const TRUSS = 8.6;

export function addBusking(batch: Batch): void {
  const { stage, h } = BUSKING;
  const cx = (stage.x0 + stage.x1) / 2;
  const cz = (stage.z0 + stage.z1) / 2;
  const top = h;
  const box = (x: number, y: number, z: number, w: number, t: number, d: number, color: string, rotY = 0, glow = false) => batch.box(glow ? 'glow' : 'flat', x, y, z, w, t, d, color, { rotY });
  const cyl = (x: number, y: number, z: number, r: number, t: number, color: string, rx = 0, rz = 0, glow = false) => batch.add(glow ? 'glow' : 'flat', tube, trs(x, y, z, rx, 0, rz, r, t, r), color);
  const orb = (x: number, y: number, z: number, r: number, color: string, glow = false) => batch.add(glow ? 'glow' : 'flat', ball, trs(x, y, z, 0, 0, 0, r), color);

  // The circle on the paving.
  const { zone } = BUSKING;
  const line = 0.09;
  for (const z of [zone.z0, zone.z1]) box((zone.x0 + zone.x1) / 2, 0.052, z, zone.x1 - zone.x0, 0.01, line, '#b794f6');
  for (const x of [zone.x0, zone.x1]) box(x, 0.052, (zone.z0 + zone.z1) / 2, line, 0.01, zone.z1 - zone.z0, '#b794f6');

  // The stage, a step up, with a lit edge to the audience.
  box(cx, top / 2, cz, stage.x1 - stage.x0, top, stage.z1 - stage.z0, '#2a2233');
  box(cx, top + 0.02, cz, stage.x1 - stage.x0 - 0.3, 0.04, stage.z1 - stage.z0 - 0.3, '#3a3046');
  box(cx, top - 0.08, stage.z1 + 0.02, stage.x1 - stage.x0, 0.07, 0.05, '#f0abfc', 0, true);

  // The screen, and the truss of lights over it.
  const screen = BUSKING_SCREEN;
  box(screen.x, screen.y, screen.z - 0.14, screen.w + 0.5, screen.h + 0.5, 0.22, '#15131c');
  box(screen.x, screen.y, screen.z, screen.w, screen.h, 0.05, '#232a4d', 0, true);
  box(screen.x, screen.y, screen.z + 0.04, 2.3, 1.6, 0.04, '#ff3b3b', 0, true);
  batch.add('glow', playMesh, trs(screen.x, screen.y, screen.z + 0.075, 0, 0, 0, 0.78), '#ffffff');
  for (const side of [-1, 1]) {
    box(cx + side * 5.5, TRUSS / 2 + 0.3, stage.z0 + 0.45, 0.24, TRUSS - 0.6, 0.24, '#3c3c46');
    box(cx + side * 5.5, TRUSS / 2 + 0.3, stage.z1 - 0.3, 0.24, TRUSS - 0.6, 0.24, '#3c3c46');
    box(cx + side * 5.5, TRUSS, cz, 0.24, 0.24, stage.z1 - stage.z0 - 0.4, '#3c3c46');
  }
  for (const z of [stage.z0 + 0.45, stage.z1 - 0.3]) box(cx, TRUSS, z, 11.2, 0.24, 0.24, '#3c3c46');
  const colours = ['#f472b6', '#60a5fa', '#facc15', '#34d399', '#c084fc', '#fb923c'];
  for (let index = 0; index < 8; index++) {
    const x = cx - 4.55 + index * 1.3;
    cyl(x, TRUSS - 0.3, stage.z1 - 0.3, 0.19, 0.36, '#22222a');
    orb(x, TRUSS - 0.5, stage.z1 - 0.26, 0.17, colours[index % 6], true);
  }

  // The loudspeakers, on the paving at the stage's corners.
  for (const side of [-1, 1]) {
    const x = cx + side * 6.7;
    box(x, 0.85, stage.z1 - 0.6, 0.95, 1.7, 0.85, '#1b1b22', side * -0.25);
    for (const y of [0.5, 1.2]) cyl(x - side * 0.1, y, stage.z1 - 0.16, y < 1 ? 0.3 : 0.2, 0.05, '#3f3f4a', Math.PI / 2);
  }

  // The drum kit, at the back on the audience's right.
  const dx = cx + 2.7;
  const dz = stage.z0 + 1.9;
  cyl(dx, top + 0.5, dz + 0.35, 0.5, 0.42, '#b91c1c', Math.PI / 2);
  cyl(dx, top + 0.5, dz + 0.57, 0.46, 0.02, '#f5f0e6', Math.PI / 2);
  cyl(dx - 0.75, top + 0.78, dz + 0.3, 0.27, 0.16, '#b91c1c');
  cyl(dx - 0.75, top + 0.87, dz + 0.3, 0.27, 0.02, '#f5f0e6');
  cyl(dx - 0.75, top + 0.35, dz + 0.3, 0.03, 0.7, '#9ca3af');
  for (const side of [-1, 1]) {
    cyl(dx + side * 0.3, top + 1.08, dz + 0.3, 0.2, 0.2, '#b91c1c', 0.35);
    cyl(dx + side * 0.3, top + 1.17, dz + 0.34, 0.2, 0.02, '#f5f0e6', 0.35);
  }
  cyl(dx + 0.85, top + 0.6, dz + 0.1, 0.33, 0.3, '#b91c1c');
  cyl(dx + 0.85, top + 0.76, dz + 0.1, 0.33, 0.02, '#f5f0e6');
  for (const [x, z, y, r] of [[dx - 1.15, dz - 0.1, 1.35, 0.3], [dx + 1.2, dz - 0.25, 1.5, 0.38], [dx - 0.35, dz - 0.5, 1.6, 0.34]] as const) {
    cyl(x, top + y / 2, z, 0.025, y, '#9ca3af');
    cyl(x, top + y, z, r, 0.02, '#eab308', 0.12);
  }
  cyl(dx, top + 0.27, dz - 0.45, 0.19, 0.08, '#111827');
  cyl(dx, top + 0.13, dz - 0.45, 0.03, 0.26, '#9ca3af');

  // The keyboard on its crossed stand, on the audience's left.
  const kx = cx - 3;
  const kz = stage.z0 + 2.9;
  for (const side of [-1, 1]) box(kx, top + 0.45, kz, 1.25, 0.05, 0.05, '#6b7280', 0, false), batch.add('flat', tube, trs(kx, top + 0.45, kz + side * 0.02, 0, 0, side * 0.72, 0.03, 1.2, 0.03), '#6b7280');
  box(kx, top + 0.92, kz, 1.7, 0.1, 0.5, '#111827', 0.12);
  box(kx, top + 0.98, kz + 0.08, 1.56, 0.02, 0.26, '#f8fafc', 0.12);
  for (let index = 0; index < 10; index++) box(kx - 0.7 + index * 0.155, top + 1.0, kz + 0.01, 0.06, 0.02, 0.15, '#111827', 0.12);

  // A guitar on its stand, by an amplifier.
  const gx = cx - 0.9;
  const gz = stage.z0 + 1.7;
  box(gx - 0.95, top + 0.4, gz - 0.2, 0.9, 0.8, 0.45, '#1f2937');
  box(gx - 0.95, top + 0.42, gz + 0.03, 0.74, 0.56, 0.02, '#4b5563');
  batch.add('flat', ball, trs(gx, top + 0.42, gz, 0, 0, 0, 0.3, 0.36, 0.07), '#dc2626');
  batch.add('flat', ball, trs(gx, top + 0.78, gz, 0, 0, 0, 0.22, 0.24, 0.07), '#dc2626');
  box(gx, top + 1.35, gz, 0.08, 0.9, 0.04, '#7c4a2a');
  box(gx, top + 1.86, gz, 0.13, 0.2, 0.04, '#111827');
  cyl(gx, top + 0.42, gz + 0.08, 0.09, 0.02, '#111827', Math.PI / 2);

  // The singer's microphone, front and centre.
  const mx = cx + 0.4;
  const mz = stage.z1 - 0.9;
  cyl(mx, top + 0.03, mz, 0.22, 0.05, '#374151');
  cyl(mx, top + 0.75, mz, 0.022, 1.45, '#9ca3af');
  cyl(mx, top + 1.5, mz + 0.06, 0.03, 0.2, '#111827', 0.9);
  orb(mx, top + 1.58, mz + 0.15, 0.065, '#6b7280');
  // Two monitors at the singer's feet.
  for (const side of [-1, 1]) box(mx + side * 1.3, top + 0.2, stage.z1 - 0.45, 0.8, 0.4, 0.5, '#1b1b22', side * 0.3);
}
