import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AVENUE, AVENUE_CROSSWALKS } from '../../shared/map.ts';
import { SIGNAL, createTraffic, signalAt } from './traffic.ts';

/** Runs the avenue on a fake clock, `seconds` long in 1/30 s steps, and calls `look` after each step. */
function drive(seconds: number, look: (traffic: ReturnType<typeof createTraffic>, nowSec: number) => void) {
  let now = 0;
  const traffic = createTraffic(() => now);
  const camera = new THREE.PerspectiveCamera();
  for (let step = 0; step < seconds * 30; step++) {
    now += 1000 / 30;
    traffic.update(now / 1000, 1 / 30, camera);
    look(traffic, now / 1000);
  }
  return traffic;
}

describe('the avenue light', () => {
  it('lets cars go, then people walk, on one clock for everybody', () => {
    expect(signalAt(5_000).walk).toBe(false);
    expect(signalAt(5_000).carsStop).toBe(false);
    expect(signalAt((SIGNAL.walkFrom + 1) * 1000).walk).toBe(true);
    expect(signalAt((SIGNAL.cycle + SIGNAL.walkFrom + 1) * 1000).walk).toBe(true);
    expect(signalAt((SIGNAL.blinkFrom + 1) * 1000).blink).toBe(true);
  });
});

describe('the cars', () => {
  it('cut in and cross the center line, yet never drive through each other or stand for good', () => {
    const LANES = [21.8, 25.3, 28.9, 32.8, 36.6, 40.5, 44.2];
    const matrix = new THREE.Matrix4();
    const [p, q, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    const lastZ: number[] = [];
    const lastLane: number[] = [];
    const still: number[] = [];
    let [overlaps, moves, crossings, longest] = [0, 0, 0, 0];
    drive(300, (traffic) => {
      const mesh = traffic.object.children[0] as THREE.InstancedMesh;
      const at: Array<{ x: number; z: number; half: number }> = [];
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        matrix.decompose(p, q, s);
        at.push({ x: p.x, z: p.z, half: 2.2 * (s.z / Math.max(s.x, 1e-6)) });
        still[i] = Math.abs(p.z - (lastZ[i] ?? NaN)) < 1e-4 ? (still[i] ?? 0) + 1 : 0;
        lastZ[i] = p.z;
        longest = Math.max(longest, still[i]);
        const lane = LANES.findIndex((x) => Math.abs(x - p.x) < 0.2);
        if (lane >= 0 && lastLane[i] !== undefined && lane !== lastLane[i]) {
          moves++;
          if (lane >= 3 !== lastLane[i] >= 3) crossings++;
        }
        if (lane >= 0) lastLane[i] = lane;
      }
      // Away from the two ends, where cars shrink out and come back in.
      const inside = at.filter((car) => car.z > AVENUE.z0 + 16 && car.z < AVENUE.z1 - 14);
      for (let i = 0; i < inside.length; i++) {
        for (let j = i + 1; j < inside.length; j++) {
          if (Math.abs(inside[i].x - inside[j].x) < 1.7 && Math.abs(inside[i].z - inside[j].z) < inside[i].half + inside[j].half - 0.2) overlaps++;
        }
      }
    });
    expect(overlaps).toBe(0);
    expect(moves).toBeGreaterThan(100);
    expect(crossings).toBeGreaterThan(2);
    // Nobody waits much longer than the walk light.
    expect(longest / 30).toBeLessThan(SIGNAL.cycle - SIGNAL.amberFrom + 8);
  });

  it('stand clear of the crosswalks while the walk light is on', () => {
    let checked = 0;
    drive(SIGNAL.cycle * 3, (traffic, nowSec) => {
      if (!signalAt(nowSec * 1000).walk || (nowSec % SIGNAL.cycle) < SIGNAL.walkFrom + 1) return;
      for (const z of AVENUE_CROSSWALKS) {
        for (const x of [AVENUE.x0 + 2, (AVENUE.x0 + AVENUE.x1) / 2, AVENUE.x1 - 2]) {
          checked++;
          expect(traffic.hits(x, z, 0.42), `a car on the crosswalk at ${z} (${x}) at ${nowSec.toFixed(1)} s`).toBe(false);
        }
      }
    });
    expect(checked).toBeGreaterThan(1000);
  });

  it('do hit somebody standing in a lane while they drive', () => {
    let hit = false;
    drive(SIGNAL.amberFrom - 1, (traffic) => {
      for (let z = 150; z < 600; z += 1) if (traffic.hits(32.8, z, 0.42)) hit = true;
    });
    expect(hit).toBe(true);
  });

  it('keep moving: after a few light cycles the cars still drive on green', () => {
    let moving = 0;
    drive(SIGNAL.cycle * 4, (traffic, nowSec) => {
      const inCycle = nowSec % SIGNAL.cycle;
      if (nowSec < SIGNAL.cycle * 3 || inCycle < 6 || inCycle > SIGNAL.amberFrom - 2) return;
      for (let z = AVENUE.z0; z < AVENUE.z1; z += 2) if (traffic.hits(21.8, z, 0.42) || traffic.hits(44.2, z, 0.42)) moving++;
    });
    expect(moving).toBeGreaterThan(100);
  });
});
