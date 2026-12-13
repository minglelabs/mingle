import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ARRIVAL_LOOK,
  ARRIVAL_SEC,
  CLOUDS,
  DRESS_SEC,
  FALL_SEC,
  HOLD_SEC,
  SETTLE_SEC,
  STAND_UP_SEC,
  arrivalFov,
  arrivalPose,
  arrivalView,
  cloudiness,
  createComets,
  placeArrived,
  placeArriving,
} from './arrival.ts';
import { createDiveSky } from './divesky.ts';

describe("a newcomer's way down", () => {
  it('takes five seconds, from high over the clouds behind the landing spot to exactly on it', () => {
    expect(FALL_SEC).toBe(5);
    const start = arrivalPose(0, 0, 1);
    // Facing north (yaw 0), behind is +z and right is +x.
    expect(start.z).toBeGreaterThan(400);
    expect(start.x).toBeGreaterThan(50);
    expect(start.y).toBeGreaterThan(CLOUDS.high + 200);
    expect(start.falling).toBe(true);
    const end = arrivalPose(FALL_SEC, 0, 1);
    expect(end).toMatchObject({ x: 0, y: 0, z: 0, falling: false, dive: 0, twirl: 0, upright: 1, speed: 0 });
    // From the other side, and for somebody facing another way.
    expect(arrivalPose(0, 0, -1).x).toBeCloseTo(-start.x);
    const east = arrivalPose(0, -Math.PI / 2, 1);
    expect(east.x).toBeCloseTo(-start.z);
    expect(east.z).toBeCloseTo(start.x);
  });

  it('only ever comes down and closer, heading the way it moves, fast all the way', () => {
    let last = arrivalPose(0, 0.4, 1);
    for (let t = 0.05; t < FALL_SEC - 0.001; t += 0.05) {
      const pose = arrivalPose(t, 0.4, 1);
      expect(pose.y).toBeLessThan(last.y);
      expect(Math.hypot(pose.x, pose.z)).toBeLessThan(Math.hypot(last.x, last.z));
      // The heading is the way it really went since the last step.
      const moved = new THREE.Vector3(pose.x - last.x, pose.y - last.y, pose.z - last.z);
      const speed = moved.length() / 0.05;
      expect(speed).toBeGreaterThan(100);
      expect(speed).toBeLessThan(260);
      expect(Math.abs(speed - pose.speed)).toBeLessThan(12);
      expect(moved.normalize().dot(new THREE.Vector3(pose.hx, pose.hy, pose.hz))).toBeGreaterThan(0.995);
      expect(Math.hypot(pose.hx, pose.hy, pose.hz)).toBeCloseTo(1);
      last = pose;
    }
    // Steeply down at first, flatter in over the square at the end.
    const steep = (t: number) => Math.asin(-arrivalPose(t, 0.4, 1).hy);
    expect(steep(0.1)).toBeGreaterThan(1);
    expect(steep(FALL_SEC - 0.1)).toBeLessThan(0.6);
    // Close to the ground on the last frame before the landing: no jump down at the end.
    expect(arrivalPose(FALL_SEC - 1 / 60, 0.4, 1).y).toBeLessThan(2);
  });

  it('goes through the cloud deck: over it at first, inside it where the dive waits, well under it for the last stretch', () => {
    expect(arrivalPose(1, 0, 1).y).toBeGreaterThan(CLOUDS.high + 120);
    const waiting = arrivalPose(HOLD_SEC, 0, 1).y;
    expect(waiting).toBeGreaterThan(CLOUDS.low);
    expect(waiting).toBeLessThan(CLOUDS.high);
    // Wherever the dive waits, the picture is all cloud (the camera is a few meters over the diver).
    expect(cloudiness(waiting + 8)).toBeGreaterThan(0.97);
    expect(arrivalPose(3.4, 0, 1).y).toBeLessThan(CLOUDS.low - 80);
    // Clear well over the deck and well under it, white inside.
    expect(cloudiness(CLOUDS.high + 150)).toBe(0);
    expect(cloudiness((CLOUDS.low + CLOUDS.high) / 2)).toBeGreaterThan(0.97);
    expect(cloudiness(CLOUDS.low - 120)).toBe(0);
    for (let height = 700, last = 0, rising = true; height > 100; height -= 5) {
      const now = cloudiness(height);
      // Up to white and down again, once.
      if (now < last - 1e-9) rising = false;
      if (!rising) expect(now).toBeLessThanOrEqual(last + 1e-9);
      last = now;
    }
  });

  it('is seen from the ground on a lower way down: in the picture from the first moment, and down at the same time', () => {
    // Somebody standing where the newcomer will land looks up at them: low over the horizon all the way (over the roofs, under the top of the screen).
    for (let t = 0; t < FALL_SEC; t += 0.25) {
      const pose = arrivalPose(t, 0, 1, true);
      const up = Math.atan2(pose.y, Math.hypot(pose.x, pose.z));
      expect(up).toBeLessThan((20 * Math.PI) / 180);
      expect(up).toBeGreaterThan((8 * Math.PI) / 180);
      expect(pose.falling).toBe(true);
    }
    expect(arrivalPose(0, 0, 1, true).y).toBeLessThan(arrivalPose(0, 0, 1).y / 2);
    expect(arrivalPose(FALL_SEC, 0, 1, true)).toMatchObject({ x: 0, y: 0, z: 0, falling: false });
  });

  it('dives head first, rolls once under the clouds and lands on its feet: squashed flat, then back to its own shape', () => {
    expect(arrivalPose(1, 0, 1).dive).toBeGreaterThan(1.3);
    expect(arrivalPose(1, 0, 1).twirl).toBe(0);
    expect(arrivalPose(4.3, 0, 1).twirl).toBeCloseTo(Math.PI * 2);
    expect(arrivalPose(FALL_SEC - 0.005, 0, 1).dive).toBeLessThan(0.01);
    expect(arrivalPose(FALL_SEC - 0.005, 0, 1).upright).toBeGreaterThan(0.99);
    const hit = arrivalPose(FALL_SEC, 0, 1);
    expect(hit.tall).toBeLessThan(0.65);
    expect(hit.wide).toBeGreaterThan(1.2);
    const up = arrivalPose(FALL_SEC + SETTLE_SEC, 0, 1);
    expect(up.tall).toBe(1);
    expect(up.wide).toBe(1);
    expect(ARRIVAL_SEC).toBeCloseTo(FALL_SEC + SETTLE_SEC);
    // Walking and their own clothes come before the view has quite settled.
    expect(STAND_UP_SEC).toBeLessThan(SETTLE_SEC);
    expect(DRESS_SEC).toBeLessThan(SETTLE_SEC);
  });

  it('turns the avatar around the middle of its body, head toward where it is going', () => {
    const root = new THREE.Group();
    for (const t of [0.2, 1.4, 3.1, 4.2, 4.8]) {
      const pose = arrivalPose(t, 0.7, -1);
      placeArriving(root, pose, 10, 2, 30, 0.7);
      root.updateMatrixWorld(true);
      // The middle of the body is on the path.
      const middle = new THREE.Vector3(0, 0.55, 0).applyMatrix4(root.matrixWorld);
      expect(middle.x).toBeCloseTo(10 + pose.x, 4);
      expect(middle.y).toBeCloseTo(2 + pose.y + 0.55 * pose.tall, 4);
      expect(middle.z).toBeCloseTo(30 + pose.z, 4);
      // Its head is ahead of its feet along the way it goes (until it comes upright at the end).
      const head = new THREE.Vector3(0, 1, 0).applyMatrix4(root.matrixWorld);
      const feet = new THREE.Vector3(0, 0, 0).applyMatrix4(root.matrixWorld);
      const along = head.sub(feet).normalize().dot(new THREE.Vector3(pose.hx, pose.hy, pose.hz));
      if (pose.upright < 0.1 && pose.twirl % (Math.PI * 2) === 0) expect(along).toBeGreaterThan(0.3);
    }
    const landed = arrivalPose(FALL_SEC + 0.2, 0.7, -1);
    placeArriving(root, landed, 10, 2, 30, 0.7);
    expect(root.position.x).toBeCloseTo(10);
    expect(root.position.y).toBeCloseTo(2);
    expect(root.position.z).toBeCloseTo(30);
    placeArrived(root, 0.7);
    expect(root.rotation.x).toBeCloseTo(0);
    expect(root.rotation.y).toBeCloseTo(0.7);
    expect(root.rotation.z).toBeCloseTo(0);
    expect(root.scale.y).toBe(1);
  });
});

describe('the view of the visitor’s own dive', () => {
  const land = { x: 8, y: 0, z: 394 };
  // The usual view: behind the visitor (yaw 0: +z), looking over their head.
  const usual = () => ({ position: new THREE.Vector3(8, 4.6, 394 + 8.6), target: new THREE.Vector3(8, 2.2, 394) });

  it('falls with them: a few steps behind and over them all the way down, looking the way they go', () => {
    for (let t = 0; t < FALL_SEC - 1; t += 0.1) {
      const pose = arrivalPose(t, 0, 1);
      const { position, target } = usual();
      arrivalView(pose, land, position, target);
      const body = new THREE.Vector3(land.x + pose.x, land.y + pose.y + 0.55, land.z + pose.z);
      // With them, not on the ground watching.
      expect(position.distanceTo(body)).toBeGreaterThan(5);
      expect(position.distanceTo(body)).toBeLessThan(9);
      expect(position.y).toBeGreaterThan(body.y);
      // They are in front of the camera, inside the middle of the picture.
      const view = target.clone().sub(position).normalize();
      const toBody = body.clone().sub(position).normalize();
      expect(view.dot(toBody)).toBeGreaterThan(0.93);
      // Looking down and ahead (the heading over the ground), never up.
      expect(view.y).toBeLessThan(-0.15);
      expect(view.x * pose.hx + view.z * pose.hz).toBeGreaterThan(0);
    }
  });

  it('ends as the usual view, with no jump on the way and never under the ground', () => {
    let last: { position: THREE.Vector3; view: THREE.Vector3 } | null = null;
    for (let t = 0; t <= ARRIVAL_SEC + 0.001; t += 1 / 60) {
      const pose = arrivalPose(t, 0, 1);
      const { position, target } = usual();
      // A steady clock: the wind's shake is not what this is about.
      arrivalView(pose, land, position, target, 0);
      expect(position.y).toBeGreaterThan(1);
      const view = target.clone().sub(position).normalize();
      if (last && Math.abs(t - FALL_SEC) > 0.4) {
        // The camera never moves faster than the dive itself, nor swings round in a frame.
        expect(position.distanceTo(last.position)).toBeLessThan(260 / 60 + 0.2);
        expect(view.angleTo(last.view)).toBeLessThan(0.08);
      }
      last = { position: position.clone(), view };
    }
    const { position, target } = usual();
    arrivalView(arrivalPose(ARRIVAL_SEC, 0, 1), land, position, target);
    expect(position.distanceTo(usual().position)).toBeLessThan(0.05);
    expect(target.distanceTo(usual().target)).toBeLessThan(0.05);
  });

  it('has a wider lens while falling, and the usual one before and after', () => {
    expect(arrivalFov(arrivalPose(0, 0, 1))).toBe(0);
    expect(arrivalFov(arrivalPose(2.5, 0, 1))).toBeGreaterThan(10);
    expect(arrivalFov(arrivalPose(ARRIVAL_SEC, 0, 1))).toBe(0);
  });
});

describe('the comets', () => {
  it('fall in the plain look, whatever the newcomer will wear', () => {
    expect(ARRIVAL_LOOK).toEqual({ fur: 0, top: 0, bottom: 0, hat: 0, suit: 0 });
  });

  it('light up while somebody comes down, tell of the landing once, and clean up after', () => {
    const landed: number[] = [];
    const done: number[] = [];
    const comets = createComets(false, { onLand: (id) => landed.push(id), onDone: (id) => done.push(id) });
    const points = comets.object.getObjectByName('comets') as THREE.Points;
    expect(points.visible).toBe(false);
    expect(comets.update(0.016)).toBe(false);

    comets.launch(7, { x: 1, y: 0, z: 2 }, 0, 1, '#f7b6c8');
    expect(comets.count).toBe(1);
    expect(comets.pose(7)?.falling).toBe(true);
    expect(comets.chased(7)).toBe(false);
    for (let t = 0; t < FALL_SEC - 0.5; t += 1 / 60) comets.update(1 / 60);
    expect(points.visible).toBe(true);
    expect(points.geometry.drawRange.count).toBeGreaterThan(40);
    expect(landed).toEqual([]);
    for (let t = 0; t < 0.6; t += 1 / 60) comets.update(1 / 60);
    expect(landed).toEqual([7]);
    expect(comets.pose(7)?.falling).toBe(false);
    for (let t = 0; t < SETTLE_SEC + 0.1; t += 1 / 60) comets.update(1 / 60);
    expect(done).toEqual([7]);
    expect(comets.pose(7)).toBeNull();
    expect(comets.count).toBe(0);
    // The last sparks die out and nothing is drawn any more.
    for (let t = 0; t < 3; t += 1 / 30) comets.update(1 / 30);
    expect(points.visible).toBe(false);
    expect(comets.object.children.length).toBe(1);
  });

  it('wait inside the clouds until the server says where they land, then come down there under their new id', () => {
    const landed: number[] = [];
    const comets = createComets(true, { onLand: (id) => landed.push(id) });
    comets.launch(-2, { x: 8, y: 0, z: 394 }, 0, 1, '#9cc8ee', { chase: true, hold: true });
    expect(comets.chased(-2)).toBe(true);
    // A slow connection: ten seconds, and still in the clouds, the light streaming all the same.
    for (let t = 0; t < 10; t += 1 / 60) comets.update(1 / 60);
    const waiting = comets.pose(-2)!;
    expect(waiting.t).toBeCloseTo(HOLD_SEC);
    expect(waiting.falling).toBe(true);
    expect((comets.object.getObjectByName('comets') as THREE.Points).geometry.drawRange.count).toBeGreaterThan(30);
    expect(landed).toEqual([]);
    // The server has placed them a few steps from where the dive was heading.
    comets.rename(-2, 41);
    comets.aim(41, { x: 14, y: 0.2, z: 389 });
    comets.release(41);
    expect(comets.pose(-2)).toBeNull();
    expect(comets.chased(41)).toBe(true);
    for (let t = 0; t < 1; t += 1 / 60) comets.update(1 / 60);
    // Most of the way there within a second (high up, the few steps do not show).
    expect(Math.abs(comets.at(41)!.x - 14)).toBeLessThan(0.3);
    expect(Math.abs(comets.at(41)!.z - 389)).toBeLessThan(0.3);
    expect(comets.pose(41)!.t).toBeCloseTo(HOLD_SEC + 1, 1);
    for (let t = 0; t < FALL_SEC - HOLD_SEC - 0.9; t += 1 / 60) comets.update(1 / 60);
    expect(landed).toEqual([41]);
    expect(comets.at(41)).toEqual({ x: 14, y: 0.2, z: 389 });
  });

  it('start partway down for everybody else, puff when somebody gets dressed, and stop when cancelled', () => {
    const done: number[] = [];
    const comets = createComets(true, { onDone: (id) => done.push(id) });
    comets.launch(3, { x: 0, y: 0, z: 0 }, 1, -1, '#34406b', { from: 0.5 });
    expect(comets.pose(3)!.t).toBe(0.5);
    comets.update(0.1);
    comets.cancel(3);
    expect(comets.pose(3)).toBeNull();
    expect(comets.count).toBe(0);
    expect(comets.object.children.length).toBe(1);
    for (let t = 0; t < 4; t += 1 / 30) comets.update(1 / 30);
    expect(done).toEqual([]);
    const points = comets.object.getObjectByName('comets') as THREE.Points;
    expect(points.visible).toBe(false);
    comets.puff(1, 0, 1, '#f8d568');
    expect(points.visible).toBe(true);
    comets.update(1 / 60);
    expect(points.geometry.drawRange.count).toBeGreaterThan(15);
    for (let t = 0; t < 3; t += 1 / 30) comets.update(1 / 30);
    expect(points.visible).toBe(false);
  });
});

describe('the clouds of the dive', () => {
  it('show only during a dive: white inside the deck, clear over and under it', () => {
    const sky = createDiveSky(true);
    expect(sky.object.visible).toBe(false);
    const camera = new THREE.PerspectiveCamera(66, 0.56, 0.3, 2600);
    const view = { hx: 0, hy: -0.8, hz: -0.6, speed: 200, ground: 0, tone: new THREE.Color('#ffffff'), shade: new THREE.Color('#c8d0e0') };
    const at = (height: number) => {
      camera.position.set(8, height, 600);
      camera.lookAt(8, height - 80, 540);
      camera.updateMatrixWorld();
      sky.show(camera, view, 1 / 60);
      return sky.white;
    };
    expect(at(680)).toBe(0);
    expect(sky.object.visible).toBe(true);
    expect(at((CLOUDS.low + CLOUDS.high) / 2)).toBeGreaterThan(0.97);
    expect(at(150)).toBe(0);
    sky.hide();
    expect(sky.object.visible).toBe(false);
    expect(sky.white).toBe(0);
  });
});
