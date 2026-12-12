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
