// Gwanghwamun's royal gate guard (수문군), on Seoul's clock (see guardDuty):
// four guards stand watch in front of the gate from 09:30 to 16:30, and at
// 10:00 and 14:00 the guard changes. The new guard marches out of the gate's
// middle arch behind its captain, with a drummer, four great flags and eight
// spearmen, and lines up across the forecourt facing the gate; the old guard
// steps forward to face it; the two captains meet, bow and go back; the new
// captain walks down the old guard's line; then the old guard and the rest of
// the new one march back in, and four new spearmen keep the watch. Closed on
// Tuesdays, like the palace.
//
// The guards are drawn in the world's style (round heads with ears), all of
// them in six instanced draws, and nobody bumps into them.

import * as THREE from 'three';
import { guardDuty } from '../../shared/seoul.ts';
import { heightAt } from '../../shared/map.ts';
import { Batch, trs } from './batch.ts';
import type { Animated } from './scenery.ts';

const BALL = new THREE.SphereGeometry(1, 10, 7);
const TUBE = new THREE.CylinderGeometry(1, 1, 1, 10);
const BELL = new THREE.CylinderGeometry(0.62, 1, 1, 16);
const CONE = new THREE.ConeGeometry(1, 1, 8);
const BOX = new THREE.BoxGeometry(1, 1, 1);

const NORTH = 0;
const SOUTH = Math.PI;
const GATE_Z = -12;
const WALK = 1.05;

type Role = 'captain' | 'drummer' | 'flag' | 'spear';
type Key = { t: number; x: number; z: number; face: number };
type Pose = { x: number; z: number; r: number; walking: boolean; shown: boolean };

/** A guard's route through the ceremony: walks between points, stands (facing `face`) in between. */
class Route {
  readonly keys: Key[] = [];

  constructor(t: number, x: number, z: number, face: number) {
    this.keys.push({ t, x, z, face });
  }

  private get last(): Key {
    return this.keys[this.keys.length - 1];
  }

  /** Stands until `t` (if later than now). */
  until(t: number, face = this.last.face): this {
    const last = this.last;
    if (t > last.t) this.keys.push({ t, x: last.x, z: last.z, face });
    else last.face = face;
    return this;
  }

  walk(x: number, z: number, face?: number, speed = WALK): this {
    const last = this.last;
    const distance = Math.hypot(x - last.x, z - last.z);
    this.keys.push({ t: last.t + distance / speed, x, z, face: face ?? Math.atan2(-(x - last.x), -(z - last.z)) });
    return this;
  }

  get end(): number {
    return this.last.t;
  }

  at(t: number): Pose {
    const keys = this.keys;
    if (t <= keys[0].t) return { x: keys[0].x, z: keys[0].z, r: keys[0].face, walking: false, shown: keys[0].z > GATE_Z + 1 };
    for (let index = 1; index < keys.length; index++) {
      const to = keys[index];
      if (t >= to.t) continue;
      const from = keys[index - 1];
      if (from.x === to.x && from.z === to.z) return { x: from.x, z: from.z, r: from.face, walking: false, shown: true };
      const k = (t - from.t) / (to.t - from.t);
      return { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k, r: Math.atan2(-(to.x - from.x), -(to.z - from.z)), walking: true, shown: true };
    }
    const last = keys[keys.length - 1];
    return { x: last.x, z: last.z, r: last.face, walking: false, shown: last.z > GATE_Z + 1 };
  }
}

/** Where the four on watch stand, facing out over the forecourt. */
const WATCH = [-7, -4, 4, 7].map((x) => ({ x, z: 9 }));

type Guard = { role: Role; robe: string; fur: string; route: Route; watch: number | null; bows: number[]; flag: number };

/** The whole ceremony, as one route for each of the nineteen guards (seconds from 10:00 or 14:00). */
/** The spearmen who stay on watch, by their place in the new guard's line. */
const keepers = [3, 4, 11, 12];

function choreography(): Guard[] {
  const furs = ['#f2b25a', '#f6e2bf', '#a8724d', '#b9b4af', '#fbf7f0', '#514842'];
  const guards: Guard[] = [];
  const bowAll = [420, 600, 780];

  // The new guard: captain, drummer, four flags, eight spears.
  const roles: Role[] = ['drummer', 'flag', 'flag', 'spear', 'spear', 'spear', 'spear', 'flag', 'flag', 'spear', 'spear', 'spear', 'spear'];
  const captain = new Route(0, 0, GATE_Z, SOUTH).until(5).walk(0, 32, NORTH);
  // The two captains meet in the middle, bow twice, go back; then the inspection down the old guard's line.
  captain.until(150).walk(0, 26.5, NORTH).until(260).walk(0, 32, NORTH).until(330).walk(-9, 20.5).walk(9, 20.5).walk(0, 32, NORTH);
  captain.until(935).walk(0, GATE_Z, SOUTH);
  guards.push({ role: 'captain', robe: '#b8282a', fur: furs[0], route: captain, watch: null, bows: [175, 235, ...bowAll], flag: -1 });

    let flags = 0;
  roles.forEach((role, index) => {
    const j = index + 1;
    const file = j % 2 ? -1.4 : 1.4;
    const rowX = -12 + index * 2;
    const route = new Route(0, file, GATE_Z, SOUTH).until(7 + j * 1.6).walk(file, 24).walk(rowX, 36, NORTH);
    const keep = keepers.indexOf(j);
    if (keep >= 0) {
      route.until(900 + keep * 3).walk(WATCH[keep].x, WATCH[keep].z + 3).walk(WATCH[keep].x, WATCH[keep].z, SOUTH);
    } else {
      route.until(910 + j * 1.6).walk(file, 24).walk(file, GATE_Z, SOUTH);
    }
    const robe = role === 'drummer' ? '#b8282a' : role === 'flag' ? '#2f7d55' : j % 4 < 2 ? '#2f5fa8' : '#d9a425';
    guards.push({ role, robe, fur: furs[j % furs.length], route, watch: keep >= 0 ? keep : null, bows: bowAll, flag: role === 'flag' ? flags++ : -1 });
  });

  // The old guard: its captain comes out; the four on watch step forward to face the new guard, then all march in.
  const oldCaptain = new Route(0, 0, GATE_Z, SOUTH).until(90).walk(0, 18, SOUTH).until(150).walk(0, 23.5, SOUTH).until(260).walk(0, 18, SOUTH);
  oldCaptain.until(840).walk(0, GATE_Z, SOUTH);
  guards.push({ role: 'captain', robe: '#7a2f8f', fur: furs[3], route: oldCaptain, watch: null, bows: [175, 235, ...bowAll], flag: -1 });
  WATCH.forEach((spot, index) => {
    const file = spot.x < 0 ? -1.4 : 1.4;
    const route = new Route(0, spot.x, spot.z, SOUTH).until(100 + index * 2).walk(spot.x, 14, SOUTH);
    route.until(846 + index * 2.4).walk(file, 12).walk(file, GATE_Z, SOUTH);
    // Dressed like the new guard's four who take the watch over, so the gate looks the same all day.
    guards.push({ role: 'spear', robe: index % 2 ? '#2f5fa8' : '#d9a425', fur: furs[(keepers[index] ?? 0) % furs.length], route, watch: -1 - index, bows: bowAll, flag: -1 });
  });
  return guards;
}

function figureGeometries(): { robe: THREE.BufferGeometry; fur: THREE.BufferGeometry; fixed: THREE.BufferGeometry; pole: THREE.BufferGeometry; cloth: THREE.BufferGeometry; drum: THREE.BufferGeometry } {
  const white = '#ffffff';
  const robe = new Batch();
  robe.add('flat', BELL, trs(0, 0.45, 0, 0, 0, 0, 0.46, 0.78, 0.44), white);
  robe.add('flat', BALL, trs(0, 0.84, 0, 0, 0, 0, 0.33, 0.28, 0.3), white);
  for (const side of [-1, 1]) robe.add('flat', BALL, trs(side * 0.34, 0.64, -0.02, 0, 0, side * 0.18, 0.11, 0.27, 0.12), white);
  const fur = new Batch();
  fur.add('flat', BALL, trs(0, 1.1, 0, 0, 0, 0, 0.3, 0.28, 0.29), white);
  for (const side of [-1, 1]) {
    fur.add('flat', BALL, trs(side * 0.29, 1.24, 0.02, 0, 0, 0, 0.085, 0.085, 0.07), white);
    fur.add('flat', BALL, trs(side * 0.39, 0.39, -0.03, 0, 0, 0, 0.075, 0.075, 0.075), white);
  }
  const fixed = new Batch();
  fixed.add('flat', TUBE, trs(0, 0.6, 0, 0, 0, 0, 0.34, 0.07, 0.33), '#2b2b33');
  for (const side of [-1, 1]) {
    fixed.add('flat', BALL, trs(side * 0.15, 0.05, -0.06, 0, 0, 0, 0.12, 0.07, 0.17), '#1f1c22');
    fixed.add('flat', BALL, trs(side * 0.1, 1.11, -0.265, 0, 0, 0, 0.032, 0.042, 0.02), '#211d22');
  }
  fixed.add('flat', BALL, trs(0, 1.04, -0.29, 0, 0, 0, 0.045, 0.035, 0.03), '#3a2a28');
  // The black felt hat (jeollip) with its red tassel and a peacock feather.
  fixed.add('flat', TUBE, trs(0, 1.3, 0, 0, 0, 0, 0.44, 0.03, 0.44), '#1d1a1f');
  fixed.add('flat', TUBE, trs(0, 1.42, 0, 0, 0, 0, 0.2, 0.22, 0.2), '#1d1a1f');
  fixed.add('flat', CONE, trs(0, 1.58, 0, 0, 0, 0, 0.14, 0.14, 0.14), '#d9483b');
  fixed.add('flat', BOX, trs(0.06, 1.62, 0.1, 0.5, 0, -0.3, 0.03, 0.3, 0.03), '#f2c14e');
  const pole = new Batch();
  pole.add('flat', TUBE, trs(0.42, 1.25, -0.1, 0, 0, 0, 0.025, 2.5, 0.025), '#6b4a2c');
  pole.add('flat', CONE, trs(0.42, 2.64, -0.1, 0, 0, 0, 0.05, 0.28, 0.05), '#d8d8dc');
  pole.add('flat', BALL, trs(0.42, 2.46, -0.1, 0, 0, 0, 0.07, 0.07, 0.07), '#d9483b');
  const cloth = new Batch();
  cloth.add('flat', BOX, trs(0.48, 1.85, 0, 0, 0, 0, 0.92, 1.1, 0.02), white);
  cloth.add('flat', BOX, trs(0.96, 1.85, 0, 0, 0, 0, 0.06, 1.1, 0.03), '#f2e6c8');
  const drum = new Batch();
  drum.add('flat', TUBE, trs(0, 0.66, -0.44, 0, 0, Math.PI / 2, 0.27, 0.36, 0.27), '#c0302a');
  for (const side of [-1, 1]) drum.add('flat', TUBE, trs(side * 0.185, 0.66, -0.44, 0, 0, Math.PI / 2, 0.255, 0.012, 0.255), '#f2e6c8');
  drum.add('flat', TUBE, trs(0.32, 0.8, -0.3, 0.9, 0, 0.3, 0.018, 0.42, 0.018), '#6b4a2c');
  return { robe: robe.geometry('flat'), fur: fur.geometry('flat'), fixed: fixed.geometry('flat'), pole: pole.geometry('flat'), cloth: cloth.geometry('flat'), drum: drum.geometry('flat') };
}

export type Guards = Animated & {
  /** For the map sheet and QA: on watch, the ceremony's second (or null), and how many guards are out. */
  readonly state: { watch: boolean; ceremony: number | null; shown: number };
};

/** `clock()` is Seoul's time in ms (a preview's moment moves on from where it was set). */
export function createGuards(clock: () => number): Guards {
  const guards = choreography();
  const parts = figureGeometries();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const group = new THREE.Group();
  group.name = 'royal-guard';
  const make = (geometry: THREE.BufferGeometry, count: number) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  };
  const robes = make(parts.robe, guards.length);
  const furs = make(parts.fur, guards.length);
  const fixed = make(parts.fixed, guards.length);
  const bearers = guards.filter((guard) => guard.role === 'spear' || guard.role === 'flag');
  const poles = make(parts.pole, bearers.length);
  const cloths = make(parts.cloth, 4);
  const drum = make(parts.drum, 1);
  const flagColors = ['#f2c14e', '#d9483b', '#3a6fc4', '#f4f0e6'];
  guards.forEach((guard, index) => {
    robes.setColorAt(index, new THREE.Color(guard.robe));
    furs.setColorAt(index, new THREE.Color(guard.fur));
  });
  for (let index = 0; index < 4; index++) cloths.setColorAt(index, new THREE.Color(flagColors[index]));

  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const matrix = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const position = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const state = { watch: false, ceremony: null as number | null, shown: 0 };
  let lastCheck = -1;
  let duty = guardDuty(clock());

  const pose = (guard: Guard, ceremony: number | null, watch: boolean): Pose => {
    if (ceremony !== null) return guard.route.at(ceremony);
    // Between ceremonies only the watch is out, four spearmen at the gate (drawn by the new guard's four).
    const keep = guard.watch;
    if (!watch || keep === null || keep < 0) return { x: 0, z: 0, r: 0, walking: false, shown: false };
    return { x: WATCH[keep].x, z: WATCH[keep].z, r: SOUTH, walking: false, shown: true };
  };

  return {
    object: group,
    get state() {
      return state;
    },
    update: (time) => {
      // Seoul's clock is read a few times a second; the routes are smooth in between.
      if (time - lastCheck > 0.25 || lastCheck < 0) {
        duty = guardDuty(clock());
        lastCheck = time;
      }
      const ceremony = duty.ceremony === null ? null : duty.ceremony + (time - lastCheck);
      state.watch = duty.watch;
      state.ceremony = duty.ceremony;
      let shown = 0;
      let bearer = 0;
      let cloth = 0;
      guards.forEach((guard, index) => {
        const now = pose(guard, ceremony, duty.watch);
        const isBearer = guard.role === 'spear' || guard.role === 'flag';
        if (!now.shown) {
          robes.setMatrixAt(index, hidden);
          furs.setMatrixAt(index, hidden);
          fixed.setMatrixAt(index, hidden);
          if (isBearer) poles.setMatrixAt(bearer++, hidden);
          if (guard.flag >= 0) cloths.setMatrixAt(cloth++, hidden);
          if (guard.role === 'drummer') drum.setMatrixAt(0, hidden);
          return;
        }
        shown++;
        const step = now.walking ? Math.abs(Math.sin(time * 6.5 + index)) * 0.05 : 0;
        // A bow: everybody bends forward a little for a moment, the captains deeper.
        let bow = 0;
        if (ceremony !== null) {
          for (const at of guard.bows) {
            const k = (ceremony - at) / 2.4;
            if (k > 0 && k < 1) bow = Math.sin(k * Math.PI) * (guard.role === 'captain' ? 0.42 : 0.22);
          }
        }
        position.set(now.x, heightAt(now.x, now.z) + step, now.z);
        euler.set(-bow, now.r, now.walking ? Math.sin(time * 6.5 + index) * 0.04 : 0);
        quaternion.setFromEuler(euler);
        matrix.compose(position, quaternion, one);
        robes.setMatrixAt(index, matrix);
        furs.setMatrixAt(index, matrix);
        fixed.setMatrixAt(index, matrix);
        if (isBearer) poles.setMatrixAt(bearer++, matrix);
        if (guard.flag >= 0) {
          // The flag streams behind the pole and stirs in the wind.
          local.makeTranslation(0.42, 0, -0.1).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2 + Math.sin(time * 1.7 + guard.flag * 1.3) * 0.35));
          cloths.setMatrixAt(cloth++, matrix.clone().multiply(local));
        }
        if (guard.role === 'drummer') {
          // A beat every two seconds while the guard stands in line.
          const beat = ceremony !== null && ceremony > 80 && ceremony < 900 ? Math.max(0, 1 - ((time % 2) / 0.25)) : 0;
          drum.setMatrixAt(0, matrix.clone().multiply(local.makeTranslation(0, beat * 0.03, 0)));
        }
      });
      state.shown = shown;
      for (const mesh of [robes, furs, fixed, poles, cloths, drum]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
