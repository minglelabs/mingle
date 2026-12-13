import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ARRIVAL_SEC, FALL_SEC, SETTLE_SEC, arrivalPose, arrivalStand, arrivalView, createComets, placeArrived, placeArriving } from './arrival.ts';

describe("a newcomer's way down", () => {
  it('starts far off and high over what lies ahead, and ends exactly on the landing spot', () => {
    const start = arrivalPose(0, 0, 1);
    // Facing north (yaw 0), ahead is -z and right is +x.
    expect(start.z).toBeLessThan(-200);
    expect(start.x).toBeGreaterThan(20);
    expect(start.y).toBeGreaterThan(100);
    expect(start.falling).toBe(true);
    const end = arrivalPose(FALL_SEC, 0, 1);
    expect(end).toMatchObject({ x: 0, y: 0, z: 0, falling: false, flip: 0 });
    // From the other side, and for somebody facing another way.
    expect(arrivalPose(0, 0, -1).x).toBeCloseTo(-start.x);
    const east = arrivalPose(0, -Math.PI / 2, 1);
    expect(east.x).toBeCloseTo(-start.z);
    expect(east.z).toBeCloseTo(start.x);
  });

  it('only ever comes down and closer, slowly at first and fast into the ground', () => {
    let last = arrivalPose(0, 0.4, 1);
    const speeds: number[] = [];
    for (let t = 0.05; t < FALL_SEC - 0.001; t += 0.05) {
      const pose = arrivalPose(t, 0.4, 1);
      expect(pose.y).toBeLessThan(last.y);
      expect(Math.hypot(pose.x, pose.z)).toBeLessThan(Math.hypot(last.x, last.z));
      speeds.push(Math.hypot(pose.x - last.x, pose.y - last.y, pose.z - last.z) / 0.05);
      last = pose;
    }
    // A light that hangs in the sky for a moment, then a comet (not somebody floating down).
    expect(speeds[0]).toBeLessThan(25);
    expect(speeds.at(-1)).toBeGreaterThan(80);
    // Close to the ground on the last frame before the landing: no jump down at the end.
    expect(arrivalPose(FALL_SEC - 1 / 60, 0.4, 1).y).toBeLessThan(4);
  });

  it('lands on its feet: upright, squashed flat, then back to its own shape', () => {
    expect(Math.abs(arrivalPose(FALL_SEC - 0.02, 0, 1).flip)).toBeLessThan(0.01);
    const hit = arrivalPose(FALL_SEC, 0, 1);
    expect(hit.tall).toBeLessThan(0.7);
    expect(hit.wide).toBeGreaterThan(1.15);
    const done = arrivalPose(ARRIVAL_SEC, 0, 1);
    expect(done.tall).toBe(1);
    expect(done.wide).toBe(1);
  });

  it('turns the avatar round the middle of its body and leaves it as it was', () => {
    const root = new THREE.Group();
    root.rotation.y = 0.7;
    for (const flip of [Math.PI, 2, -0.6]) {
      const pose = { ...arrivalPose(1, 0, 1), x: 0, y: 10, z: 0, flip };
      placeArriving(root, pose, 5, 0, 7, 0.7);
      // Whichever way up, the middle of its body is where it would be standing on the path.
      root.updateMatrixWorld(true);
      const middle = new THREE.Vector3(0, 0.55, 0).applyMatrix4(root.matrixWorld);
      expect(middle.x).toBeCloseTo(5);
      expect(middle.y).toBeCloseTo(10 + 0.55 * pose.tall);
      expect(middle.z).toBeCloseTo(7);
    }
    placeArrived(root);
    expect(root.rotation.x).toBe(0);
    expect(root.rotation.y).toBeCloseTo(0.7);
    expect(root.scale.toArray()).toEqual([1, 1, 1]);
  });
});

describe('the view of the own arrival', () => {
  const land = { x: 8, y: 0, z: 394 };
  const usual = () => ({ position: new THREE.Vector3(8, 4.2, 403), target: new THREE.Vector3(8, 2.2, 394) });

  it('watches from the ground behind the landing spot, looking up at the comet', () => {
    const stand = arrivalStand(land, 0, 1);
    expect(stand.z).toBeGreaterThan(land.z + 10);
    expect(stand.x).toBeGreaterThan(land.x);
    const from = new THREE.Vector3(stand.x, 1.5, stand.z);
    const view = usual();
    arrivalView(arrivalPose(0, 0, 1), land, from, view.position, view.target);
    expect(view.position.distanceTo(from)).toBeLessThan(0.01);
    // Up at the sky ahead, to the side the comet comes from: more than the square, less than straight at the comet.
    const look = view.target.clone().sub(view.position).normalize();
    const comet = new THREE.Vector3(land.x + arrivalPose(0, 0, 1).x, arrivalPose(0, 0, 1).y, land.z + arrivalPose(0, 0, 1).z).sub(view.position).normalize();
    expect(look.z).toBeLessThan(-0.8);
    expect(look.y).toBeGreaterThan(0.12);
    expect(look.y).toBeLessThan(comet.y);
    expect(look.x).toBeLessThan(comet.x);
  });

  it('ends exactly on the usual view from behind the visitor', () => {
    const from = new THREE.Vector3(5, 1.5, 410);
    const view = usual();
    arrivalView(arrivalPose(ARRIVAL_SEC, 0, 1), land, from, view.position, view.target);
    expect(view.position.distanceTo(usual().position)).toBeLessThan(0.01);
    expect(view.target.distanceTo(usual().target)).toBeLessThan(0.01);
  });

  it('never jumps: a frame moves the camera and where it looks only a little', () => {
    const from = new THREE.Vector3(5, 1.5, 410);
    let last = usual();
    arrivalView(arrivalPose(0, 0, 1), land, from, last.position, last.target);
    for (let t = 1 / 60; t <= ARRIVAL_SEC; t += 1 / 60) {
      const view = usual();
      arrivalView(arrivalPose(t, 0, 1), land, from, view.position, view.target);
      expect(view.position.distanceTo(last.position)).toBeLessThan(0.6);
      // Fastest as the comet dives past, right before the landing: still a turn the eye can follow (under 4 degrees a frame).
      const turned = view.target.clone().sub(view.position).angleTo(last.target.clone().sub(last.position));
      expect((turned * 180) / Math.PI).toBeLessThan(4);
      last = view;
    }
  });
});

describe('the light', () => {
  it('reports the landing once, then the end, and cleans up after itself', () => {
    const landed: number[] = [];
    const done: number[] = [];
    const comets = createComets(false, { onLand: (id) => landed.push(id), onDone: (id) => done.push(id) });
    expect(comets.update(1 / 30)).toBe(false);
    comets.launch(7, { x: 8, y: 0, z: 394 }, 0, 1, '#f8d568');
    expect(comets.pose(7)?.falling).toBe(true);
    expect(comets.object.children.length).toBe(2);
    let frames = 0;
    for (let t = 0; t < FALL_SEC + 0.1; t += 1 / 30) {
      expect(comets.update(1 / 30)).toBe(true);
      frames++;
    }
    expect(landed).toEqual([7]);
    expect(done).toEqual([]);
    expect(comets.pose(7)?.falling).toBe(false);
    for (let t = 0; t < SETTLE_SEC + 2; t += 1 / 30) comets.update(1 / 30);
    expect(done).toEqual([7]);
    expect(comets.pose(7)).toBeNull();
    expect(comets.count).toBe(0);
    // The ring is gone, the sparks have burnt out: nothing left to draw.
    expect(comets.object.children.length).toBe(1);
    expect(comets.update(1 / 30)).toBe(false);
    expect(frames).toBeGreaterThan(60);
  });

  it('forgets somebody who leaves before they have landed', () => {
    const landed: number[] = [];
    const comets = createComets(true, { onLand: (id) => landed.push(id) });
    comets.launch(3, { x: 0, y: 0, z: 0 }, 0, -1, '#9cc8ee');
    comets.update(0.5);
    comets.cancel(3);
    expect(comets.pose(3)).toBeNull();
    for (let t = 0; t < 4; t += 1 / 30) comets.update(1 / 30);
    expect(landed).toEqual([]);
    expect(comets.object.children.length).toBe(1);
  });
});
