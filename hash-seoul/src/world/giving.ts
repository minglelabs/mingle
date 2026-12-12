// The giving berries on the square (see shared/giving.ts): a red heart of a
// fruit with a leaf, on a white stand with a slot, glowing softly at night.
// Standing next to one shows its chip; the sheet adds the visitor's heart.

import * as THREE from 'three';
import { BERRIES, heightAt } from '../../shared/map.ts';
import { Batch, trs } from './batch.ts';
import type { Animated } from './scenery.ts';
import { dotTexture } from './textures.ts';

const BALL = new THREE.SphereGeometry(1, 12, 8);
const CONE = new THREE.ConeGeometry(1, 1, 16);
const TUBE = new THREE.CylinderGeometry(1, 1, 1, 18);
const BOX = new THREE.BoxGeometry(1, 1, 1);

/** The fruit, on its own so it can bob: a heart of two lobes and a point, a stem and a leaf. */
function fruitGeometry(): THREE.BufferGeometry {
  const batch = new Batch();
  const red = '#d8283a';
  for (const side of [-1, 1]) batch.add('flat', BALL, trs(side * 0.3, 0.32, 0, 0, 0, 0, 0.42, 0.42, 0.34), red);
  batch.add('flat', CONE, trs(0, -0.12, 0, Math.PI, 0, 0, 0.6, 0.72, 0.4), red);
  batch.add('flat', BALL, trs(-0.34, 0.46, -0.24, 0, 0, 0, 0.1, 0.08, 0.05), '#ff8a94');
  batch.add('flat', TUBE, trs(0.02, 0.78, 0, 0, 0, 0.25, 0.04, 0.26, 0.04), '#5a3a22');
  batch.add('flat', BALL, trs(0.2, 0.86, 0, 0, 0.3, -0.7, 0.2, 0.07, 0.11), '#3f9b58');
  return batch.geometry('flat');
}

export type Berries = Animated & { setNight: (night: number) => void };

export function createBerries(): Berries {
  const group = new THREE.Group();
  group.name = 'giving-berries';
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const stands = new Batch();
  for (const berry of BERRIES) {
    const y = heightAt(berry.x, berry.z);
    stands.add('flat', TUBE, trs(berry.x, y + 0.45, berry.z, 0, 0, 0, 0.62, 0.9, 0.62), '#f6f1e7');
    stands.add('flat', TUBE, trs(berry.x, y + 0.92, berry.z, 0, 0, 0, 0.7, 0.06, 0.7), '#d8283a');
    stands.add('flat', BOX, trs(berry.x, y + 0.96, berry.z, 0, 0.6, 0, 0.36, 0.02, 0.06), '#3a2a2a');
  }
  group.add(new THREE.Mesh(stands.geometry('flat'), material));
  const fruit = new THREE.InstancedMesh(fruitGeometry(), material, BERRIES.length);
  fruit.frustumCulled = false;
  group.add(fruit);
  const glowMaterial = new THREE.SpriteMaterial({ map: dotTexture('rgba(255,90,110,0.7)', 'rgba(255,60,80,0)', 64), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  for (const berry of BERRIES) {
    const glow = new THREE.Sprite(glowMaterial);
    glow.position.set(berry.x, heightAt(berry.x, berry.z) + 1.7, berry.z);
    glow.scale.set(3.4, 3.4, 1);
    group.add(glow);
  }
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  return {
    object: group,
    update: (time) => {
      BERRIES.forEach((berry, index) => {
        // A slow heartbeat and a gentle turn.
        const beat = 1 + Math.max(0, Math.sin(time * 2.4 + index)) ** 8 * 0.08;
        position.set(berry.x, heightAt(berry.x, berry.z) + 1.62 + Math.sin(time * 1.1 + index) * 0.05, berry.z);
        quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, time * 0.5 + index);
        scale.setScalar(beat);
        fruit.setMatrixAt(index, matrix.compose(position, quaternion, scale));
      });
      fruit.instanceMatrix.needsUpdate = true;
    },
    setNight: (night) => {
      glowMaterial.opacity = 0.2 + night * 0.7;
    },
  };
}
