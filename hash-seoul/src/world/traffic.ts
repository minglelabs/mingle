// Sejong-daero's traffic: seven lanes (three going south on the west side,
// Korea drives on the right, four going north), cars that keep their distance
// and stop at the crosswalks while the walk light is on. The light runs on one
// cycle from the clock, so every page shows the same light at the same moment.
// The road is open to walk on (shared/map.ts ROADWAY): a moving car hits whoever
// is in its way (`hits`, which the engine checks for the visitor).

import * as THREE from 'three';
import { AVENUE, AVENUE_CROSSWALKS, CROSSWALK_WIDTH, mulberry32 } from '../../shared/map.ts';
import { Batch } from './batch.ts';
import type { Animated } from './scenery.ts';

/** One light cycle (seconds): cars go, an amber moment, then the walk light (its last seconds blinking). */
export const SIGNAL = { cycle: 42, amberFrom: 26, walkFrom: 29, blinkFrom: 38 };

export type Signal = { walk: boolean; blink: boolean; carsStop: boolean; left: number };

/** The light now, the same on every page (it runs on the clock, not on the page). */
export function signalAt(ms: number): Signal {
  const t = (ms / 1000) % SIGNAL.cycle;
  const walk = t >= SIGNAL.walkFrom;
  return { walk, blink: walk && t >= SIGNAL.blinkFrom, carsStop: t >= SIGNAL.amberFrom, left: walk ? SIGNAL.cycle - t : SIGNAL.walkFrom - t };
}

export type Traffic = Animated & {
  /** Is a moving car on (x, z), for somebody of radius r? */
  hits: (x: number, z: number, r: number) => boolean;
  readonly signal: Signal;
};

const LANES_X = [21.8, 25.3, 28.9, 32.8, 36.6, 40.5, 44.2];
const HALF_WIDTH = 0.95;
const HALF_LENGTH = 2.2;
const LONG = 2.3;
const ACCEL = 2.6;
const BRAKE = 5;
/** The hardest a driver will brake for an amber light; past that the car goes through. */
const HARD_BRAKE = 7;
const GAP = 2.4;
const LOOK = 45;

/** `dir`: +1 drives south, -1 north. `lane` is the lane it is in or moving into, `x` where it is across the road. */
type Car = { lane: number; dir: 1 | -1; x: number; z: number; speed: number; cruise: number; long: boolean; wait: number };
/** The lanes of one direction (0-2 south, 3-6 north); the two either side of the center line are 2 and 3. */
const homeLane = (car: Car, lane: number) => (car.dir === 1 ? lane <= 2 : lane >= 3);

export function createTraffic(clock: () => number = Date.now): Traffic {
  const batch = new Batch();
  batch.box('flat', 0, 0.75, 0, 1.9, 0.9, 4.4, '#ffffff');
  batch.box('flat', 0, 1.45, 0.2, 1.7, 0.7, 2.4, '#d5e2ee');
  batch.box('glow', 0.6, 0.8, -2.22, 0.36, 0.2, 0.06, '#fff2c2');
  batch.box('glow', -0.6, 0.8, -2.22, 0.36, 0.2, 0.06, '#fff2c2');
  batch.box('glow', 0.6, 0.8, 2.22, 0.36, 0.2, 0.06, '#ff5d4d');
  batch.box('glow', -0.6, 0.8, 2.22, 0.36, 0.2, 0.06, '#ff5d4d');
  const bodyMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const built = batch.build({ flat: bodyMaterial, glow: lightMaterial } as never);
  // A busy avenue (the owner: many more cars, each at its own speed).
  const count = 84;
  const from = AVENUE.z0 + 4;
  const to = AVENUE.z1 - 2;
  const group = new THREE.Group();
  group.name = 'traffic';
  const meshes = built.map((mesh) => {
    const instanced = new THREE.InstancedMesh(mesh.geometry, mesh.material, count);
    instanced.frustumCulled = false;
    group.add(instanced);
    return instanced;
  });
  const random = mulberry32(8);
  const palette = ['#f2f2f2', '#2f3a4f', '#d9a441', '#c9d2dc', '#3f6fa8', '#b84a3f', '#e8e2d4'];
  // Spread along each lane (so none starts inside another), from a crawl to a hurry.
  const perLane = Math.ceil(count / 7);
  const slot = (to - from) / perLane;
  const cars: Car[] = Array.from({ length: count }, (_, index) => {
    const cruise = 4.5 + random() * random() * 14 + random() * 3;
    const z = from + (Math.floor(index / 7) + 0.2 + random() * 0.6) * slot;
    const lane = index % 7;
    return { lane, dir: lane >= 3 ? -1 : 1, x: LANES_X[lane], z, speed: cruise, cruise, long: random() < 0.2, wait: random() * 6 };
  });
  const tint = new THREE.Color();
  cars.forEach((car, index) => {
    tint.set(car.long ? '#3d8a5a' : palette[index % palette.length]);
    meshes[0].setColorAt(index, tint);
  });
  if (meshes[0].instanceColor) meshes[0].instanceColor.needsUpdate = true;

  // Walk lights at both ends of each crosswalk, facing across the road.
  const poles = new Batch();
  const reds = new Batch();
  const greens = new Batch();
  for (const z of AVENUE_CROSSWALKS) {
    for (const [x, face] of [[AVENUE.x0 - 0.7, 1], [AVENUE.x1 + 0.7, -1]] as const) {
      const pz = z + CROSSWALK_WIDTH / 2 + 0.6;
      poles.box('flat', x, 1.4, pz, 0.12, 2.8, 0.12, '#3a3f46');
      poles.box('flat', x + face * 0.05, 2.55, pz, 0.32, 1.0, 0.42, '#23272d');
      reds.box('glow', x + face * 0.22, 2.8, pz, 0.02, 0.36, 0.32, '#ffffff');
      greens.box('glow', x + face * 0.22, 2.32, pz, 0.02, 0.36, 0.32, '#ffffff');
    }
  }
  const red = new THREE.MeshBasicMaterial({ color: '#ff3b30' });
  const green = new THREE.MeshBasicMaterial({ color: '#2fd36b' });
  for (const mesh of poles.build({ flat: bodyMaterial } as never)) group.add(mesh);
  for (const mesh of reds.build({ glow: red } as never)) group.add(mesh);
  for (const mesh of greens.build({ glow: green } as never)) group.add(mesh);
  const RED_ON = new THREE.Color('#ff3b30');
  const GREEN_ON = new THREE.Color('#2fd36b');
  const OFF = new THREE.Color('#2a2d31');

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const south = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const north = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  let signal = signalAt(clock());

  const half = (car: Car) => HALF_LENGTH * (car.long ? LONG : 1);

  /** How far this car may still go before it must stand (Infinity: nothing ahead). */
  const room = (car: Car): number => {
    const dir = car.dir;
    const front = car.z + dir * half(car);
    let limit = Infinity;
    if (signal.carsStop) {
      for (const center of AVENUE_CROSSWALKS) {
        const line = center - dir * (CROSSWALK_WIDTH / 2 + 1.5);
        const distance = dir * (line - front);
        // Already over the line, or too close to stop without slamming the brakes: it goes through.
        if (distance < -0.3 || distance > LOOK) continue;
        if (distance < (car.speed * car.speed) / (2 * HARD_BRAKE) - 0.5 && !signal.walk) continue;
        limit = Math.min(limit, Math.max(0, distance));
      }
    }
    for (let index = 0; index < cars.length; index++) {
      const other = cars[index];
      // In its lane, or still partly in it while moving over.
      if (other === car || (other.lane !== car.lane && Math.abs(other.x - car.x) > 2 * HALF_WIDTH)) continue;
      // Only the car in front counts (a tie goes to the earlier one), so two never wait on each other.
      const ahead = dir * (other.z - car.z);
      if (ahead < 0 || (ahead === 0 && index > cars.indexOf(car)) || ahead > LOOK + 12) continue;
      limit = Math.min(limit, Math.max(0, ahead - half(other) - half(car) - GAP));
    }
    return limit;
  };

  /** The car in front in the same lane, if it is close and slower than this one would go. */
  const held = (car: Car): boolean => {
    for (const other of cars) {
      if (other === car || other.lane !== car.lane) continue;
      const ahead = car.dir * (other.z - car.z) - half(other) - half(car);
      if (ahead >= 0 && ahead < 16 && other.speed < car.cruise - 1) return true;
    }
    return false;
  };

  /** Is there a hole beside this car in `lane`? `far`: how much clear road ahead it needs (for the wrong side of the road). */
  const open = (car: Car, lane: number, far: number): boolean => {
    for (const other of cars) {
      if (other === car || other.lane !== lane) continue;
      const ahead = car.dir * (other.z - car.z);
      const clear = half(other) + half(car) + 1.5;
      if (ahead >= 0 ? ahead < clear + far : -ahead < clear + (other.dir === car.dir ? other.speed * 0.3 : 0)) return false;
    }
    return true;
  };

  /** Cutting in: past a slower car, now and then for no reason, and once in a while over the center line and back. */
  const weave = (car: Car, step: number): void => {
    car.wait -= step;
    // On the wrong side of the road: back as soon as there is a hole (standing nose to nose with somebody too).
    if (!homeLane(car, car.lane)) {
      const back = car.dir === 1 ? 2 : 3;
      if ((car.wait < 0 || car.speed < 2) && open(car, back, 2)) {
        car.lane = back;
        car.wait = 3 + Math.random() * 4;
      }
      return;
    }
    if (car.wait > 0 || car.speed < 2 || signal.carsStop) return;
    const stuck = held(car);
    if (!stuck && Math.random() > step * 0.05) return;
    car.wait = 1.5 + Math.random() * 5;
    const sides = Math.random() < 0.5 ? [car.lane - 1, car.lane + 1] : [car.lane + 1, car.lane - 1];
    for (const lane of sides) {
      if (lane < 0 || lane > 6) continue;
      if (homeLane(car, lane)) {
        if (!open(car, lane, 3)) continue;
        car.lane = lane;
        return;
      }
      // Over the center line: only when stuck, only sometimes, and only with a long empty stretch coming the other way.
      if (stuck && !car.long && Math.random() < 0.3 && open(car, lane, 110)) {
        car.lane = lane;
        car.wait = 2.5;
        return;
      }
    }
  };

  return {
    object: group,
    get signal() {
      return signal;
    },
    hits: (x, z, r) => {
      for (const car of cars) {
        if (car.speed < 1.2) continue;
        if (Math.abs(x - car.x) < HALF_WIDTH + r && Math.abs(z - car.z) < half(car) + r) return true;
      }
      return false;
    },
    update: (_time, dt) => {
      signal = signalAt(clock());
      const blinkOff = signal.blink && Math.floor(clock() / 400) % 2 === 1;
      red.color.copy(signal.walk ? OFF : RED_ON);
      green.color.copy(signal.walk && !blinkOff ? GREEN_ON : OFF);
      const step = Math.min(dt, 0.1);
      cars.forEach((car, index) => {
        const allowed = room(car);
        const target = Math.min(car.cruise, Math.sqrt(2 * BRAKE * allowed));
        car.speed = target < car.speed ? Math.max(target, car.speed - BRAKE * 2 * step) : Math.min(target, car.speed + ACCEL * step);
        weave(car, step);
        const northbound = car.dir === -1;
        car.z += car.dir * Math.min(car.speed * step, allowed === Infinity ? Infinity : allowed);
        // Across the road as it rolls forward, nosing the way it goes (a standing car still creeps over, so nobody is left across two lanes).
        const across = LANES_X[car.lane] - car.x;
        const slide = Math.sign(across) * Math.min(Math.abs(across), Math.max(1.2, Math.min(2.6, car.speed * 0.3)) * step);
        car.x += slide;
        const lean = car.speed > 0.5 && step > 0 ? Math.atan2(slide / step, car.speed) : 0;
        if (car.z < from) car.z = to;
        if (car.z > to) car.z = from;
        // Shrinks away at both ends of the avenue instead of popping.
        const fade = Math.max(0, Math.min(1, (car.z - from) / 10, (to - car.z) / 10));
        position.set(car.x, 0, car.z);
        scale.set(fade, fade, fade * (car.long ? LONG : 1));
        turn.setFromAxisAngle(UP, northbound ? -lean : Math.PI + lean);
        matrix.compose(position, lean ? turn : northbound ? north : south, scale);
        for (const mesh of meshes) mesh.setMatrixAt(index, matrix);
      });
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
