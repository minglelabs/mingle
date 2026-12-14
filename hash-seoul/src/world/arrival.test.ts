import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ARRIVAL_LOOK,
  ARRIVAL_SEC,
  BESIDE_LATEST,
  BESIDE_MAX,
  BODY_CENTER,
  CLOUDS,
  DRESS_SEC,
  FALL_SEC,
  divePace,
  HOLD_SEC,
  SETTLE_SEC,
  STAND_UP_SEC,
  arrivalFov,
  arrivalPose,
  arrivalView,
  besidePlace,
  cloudiness,
  createComets,
  placeArrived,
  placeArriving,
} from './arrival.ts';
import { createDiveSky } from './divesky.ts';

// These follow the dive in its own seconds.
divePace.rate = 1;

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

describe('walking in at the same time: falling together', () => {
  const land = { x: 8, y: 0, z: 394 };
  const camera = new THREE.PerspectiveCamera(80, 9 / 19.5, 0.3, 2600);
  /** Where somebody `x, y, z` m from the visitor's body shows in the falling camera's picture (-1..1 both ways). */
  const seen = (t: number, offset: { x: number; y: number; z: number }) => {
    const pose = arrivalPose(t, 0, 1);
    const target = new THREE.Vector3();
    arrivalView(pose, land, camera.position, target, 0);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    return new THREE.Vector3(land.x + pose.x + offset.x, land.y + pose.y + BODY_CENTER + offset.y, land.z + pose.z + offset.z).project(camera);
  };

  it('has a place beside the visitor for each of six, all inside a narrow phone’s picture, none behind the visitor or each other', () => {
    expect(BESIDE_MAX).toBe(6);
    for (const t of [0.4, 1.5, 2.4, 3.3]) {
      const me = seen(t, { x: 0, y: 0, z: 0 });
      const spots: THREE.Vector3[] = [];
      for (let slot = 0; slot < BESIDE_MAX; slot++) {
        const at = seen(t, besidePlace(arrivalPose(t, 0, 1), slot, 5, { x: 20, y: 0, z: 0 }, 0));
        expect(Math.abs(at.x)).toBeLessThan(0.92);
        expect(Math.abs(at.y)).toBeLessThan(0.92);
        expect(at.z).toBeLessThan(1);
        // In front of the camera, further than the visitor, and not on top of them in the picture.
        expect(Math.hypot((at.x - me.x) * 0.46, at.y - me.y)).toBeGreaterThan(0.09);
        for (const other of spots) expect(Math.hypot((at.x - other.x) * 0.46, at.y - other.y)).toBeGreaterThan(0.05);
        spots.push(at);
      }
      // One to each side first.
      expect(spots[0].x).toBeGreaterThan(me.x + 0.3);
      expect(spots[1].x).toBeLessThan(me.x - 0.3);
    }
  });

  it('slides in from behind the camera, stays in place, and ends on their own landing spot', () => {
    const apart = { x: -9, y: 0.2, z: 6 };
    const pose = arrivalPose(2, 0, 1);
    const first = besidePlace(pose, 0, 0, apart, 0);
    const there = besidePlace(pose, 0, 2, apart, 0);
    // Behind the camera at first (out of the picture), then a few steps off, in it.
    expect(seen(2, first).z).toBeGreaterThan(1);
    expect(seen(2, there).z).toBeLessThan(1);
    expect(Math.hypot(there.x, there.y, there.z)).toBeLessThan(5);
    expect(Math.hypot(there.x, there.y, there.z)).toBeGreaterThan(2);
    // No jump on the way in.
    let last = first;
    for (let since = 0; since <= 1.2; since += 1 / 60) {
      const now = besidePlace(pose, 0, since, apart, 0);
      expect(Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z)).toBeLessThan(1.2);
      last = now;
    }
    // Their own spot when the visitor lands.
    const end = besidePlace(arrivalPose(FALL_SEC - 0.05, 0, 1), 0, 4, apart, 0);
    expect(end.x).toBeCloseTo(apart.x, 5);
    expect(end.y).toBeCloseTo(apart.y, 5);
    expect(end.z).toBeCloseTo(apart.z, 5);
  });

  it('puts whoever comes in during the visitor’s dive beside it, at its time, and lands them together, each on their own spot', () => {
    const landed: number[] = [];
    const done: number[] = [];
    const comets = createComets(true, { onLand: (id) => landed.push(id), onDone: (id) => done.push(id) });
    comets.launch(-2, land, 0, 1, '#d94c4c', { chase: true, hold: true });
    for (let t = 0; t < 0.6; t += 1 / 60) comets.update(1 / 60);
    // The server answers: the visitor has an id, and somebody already in the air is in the welcome.
    comets.rename(-2, 7);
    comets.release(7);
    comets.launch(9, { x: 14, y: 0, z: 390 }, Math.PI, -1, '#3aa0c8', { from: 2.1, beside: 7 });
    expect(comets.beside(9)).toBe(true);
    expect(comets.beside(7)).toBe(false);
    expect(comets.together(7)).toBe(1);
    expect(comets.pose(9)!.t).toBeCloseTo(comets.pose(7)!.t, 5);
    for (let t = 0; t < 1.5; t += 1 / 60) comets.update(1 / 60);
    // Somebody else walks in a moment later.
    comets.launch(11, { x: 2, y: 0, z: 399 }, Math.PI, 1, '#6bbf59', { from: 0.5, beside: 7 });
    expect(comets.together(7)).toBe(2);
    for (let t = 0; t < 1; t += 1 / 60) comets.update(1 / 60);
    const me = comets.pose(7)!;
    const mine = comets.at(7)!;
    for (const id of [9, 11]) {
      const pose = comets.pose(id)!;
      const at = comets.at(id)!;
      // On the visitor's own path and clock, a few steps away.
      expect(pose.t).toBeCloseTo(me.t, 5);
      expect(pose.y).toBeCloseTo(me.y, 5);
      const gap = Math.hypot(at.x - mine.x, at.y - mine.y, at.z - mine.z);
      expect(gap).toBeGreaterThan(2);
      expect(gap).toBeLessThan(6);
    }
    // The server moved one of them (or they walked on after their own landing): they come down there.
    comets.aim(9, { x: 18, y: 0, z: 386 });
    for (let t = 0; t < 2.2 && landed.length < 3; t += 1 / 60) comets.update(1 / 60);
    expect([...landed].sort((a, b) => a - b)).toEqual([7, 9, 11]);
    expect(comets.at(9)).toEqual({ x: 18, y: 0, z: 386 });
    expect(comets.at(11)).toEqual({ x: 2, y: 0, z: 399 });
    for (let t = 0; t < ARRIVAL_SEC; t += 1 / 30) comets.update(1 / 30);
    expect([...done].sort((a, b) => a - b)).toEqual([7, 9, 11]);
    expect(comets.count).toBe(0);
  });

  it('lets nobody in beside a dive that is nearly over, a seventh, or a comet seen from the ground: they come down the usual way', () => {
    const comets = createComets(true);
    comets.launch(1, land, 0, 1, '#d94c4c', { chase: true });
    for (let slot = 0; slot < BESIDE_MAX; slot++) comets.launch(10 + slot, land, Math.PI, 1, '#3aa0c8', { from: 0.5, beside: 1 });
    expect(comets.together(1)).toBe(BESIDE_MAX);
    comets.launch(20, land, Math.PI, 1, '#3aa0c8', { from: 0.5, beside: 1 });
    expect(comets.beside(20)).toBe(false);
    expect(comets.pose(20)!.t).toBe(0.5);
    // Somebody beside the dive leaves: there is room again, in their place.
    comets.cancel(12);
    comets.launch(21, land, Math.PI, 1, '#3aa0c8', { from: 0.5, beside: 1 });
    expect(comets.beside(21)).toBe(true);
    for (let t = 0; t < FALL_SEC - BESIDE_LATEST + 0.1; t += 1 / 60) comets.update(1 / 60);
    comets.cancel(13);
    comets.launch(22, land, Math.PI, 1, '#3aa0c8', { from: 0.5, beside: 1 });
    expect(comets.beside(22)).toBe(false);
    // Nobody falls beside a newcomer seen from the ground, or beside nobody.
    comets.launch(23, land, Math.PI, 1, '#3aa0c8', { from: 0.5, beside: 22 });
    comets.launch(24, land, Math.PI, 1, '#3aa0c8', { from: 0.5, beside: 99 });
    expect(comets.beside(23)).toBe(false);
    expect(comets.beside(24)).toBe(false);
    // The visitor's own dive ends early (they left): the others come down on their own.
    comets.cancel(1);
    expect(comets.beside(10)).toBe(false);
    for (let t = 0; t < ARRIVAL_SEC; t += 1 / 30) comets.update(1 / 30);
    expect(comets.count).toBe(0);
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
