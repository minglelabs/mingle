import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Avatar } from './avatar.ts';

describe('an avatar whose voice is heard', () => {
  it('nods and gestures while talking, and comes back to rest after', () => {
    const avatar = new Avatar({ fur: 0, top: 0, bottom: 0, hat: 0 } as never);
    const head = () => avatar.root.getObjectsByProperty('isMesh', true).map((mesh) => (mesh as THREE.Mesh).rotation.clone());
    for (let frame = 0; frame < 30; frame++) avatar.update(1 / 30, 0);
    const still = head();
    avatar.setTalking(true);
    let moved = 0;
    for (let frame = 0; frame < 60; frame++) {
      avatar.update(1 / 30, 0);
      const now = head();
      moved = Math.max(moved, ...now.map((rotation, index) => Math.abs(rotation.x - still[index].x) + Math.abs(rotation.z - still[index].z)));
    }
    expect(moved).toBeGreaterThan(0.2);
    avatar.setTalking(false);
    for (let frame = 0; frame < 90; frame++) avatar.update(1 / 30, 0);
    const rest = head();
    expect(Math.max(...rest.map((rotation, index) => Math.abs(rotation.x - still[index].x) + Math.abs(rotation.z - still[index].z)))).toBeLessThan(0.02);
  });
});
