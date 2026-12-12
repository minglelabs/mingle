// The big tree on the square's monument axis. From late November to the first
// week of January (Seoul's calendar) it is the square's Christmas tree: a 15 m
// fir in tiers, strung with lights that twinkle, baubles, a star on top and
// presents round its planter. The rest of the year it is a broad zelkova.

import * as THREE from 'three';
import { SPOT_BY_ID, TREE_PLANTER, mulberry32 } from '../../shared/map.ts';
import { Batch, trs } from './batch.ts';
import type { Animated } from './scenery.ts';
import { dotTexture } from './textures.ts';

const CONE = new THREE.ConeGeometry(1, 1, 14, 1, true);
const BALL = new THREE.SphereGeometry(1, 10, 8);
const TRUNK = new THREE.CylinderGeometry(1, 1, 1, 8);

export type BigTree = Animated & { setNight: (night: number) => void; setViewport: (height: number) => void };

export function createBigTree(christmas: boolean): BigTree {
  const spot = SPOT_BY_ID.tree;
  const group = new THREE.Group();
  group.name = christmas ? 'christmas-tree' : 'big-tree';
  const base = TREE_PLANTER.h;
  const flat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const batch = new Batch();
  batch.add('flat', TRUNK, trs(spot.x, base + 1.2, spot.z, 0, 0, 0, 0.42, 2.4, 0.42), '#5a3f2c');
  if (!christmas) {
    for (const [x, y, z, s, color] of [[0, 6.4, 0, 3.8, '#6f9a58'], [1.9, 5.4, 1, 2.4, '#7fa863'], [-1.8, 5.7, -0.9, 2.5, '#648f50'], [0.4, 8, -0.3, 2.2, '#77a35c']] as const) {
      batch.add('flat', BALL, trs(spot.x + x, base + y, spot.z + z, 0, 0, 0, s, s * 0.78, s), color);
    }
    batch.add('flat', TRUNK, trs(spot.x, base + 3.6, spot.z, 0, 0, 0.1, 0.3, 3.2, 0.3), '#5a3f2c');
    for (const mesh of batch.build({ flat, glow } as never)) group.add(mesh);
    return { object: group, update: () => {}, setNight: () => {}, setViewport: () => {} };
  }

  // Tiers of a fir, each a little narrower, a dark green that reads at night too.
  const tiers = 7;
  const height = 15;
  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / tiers;
    const radius = 4.6 * (1 - t * 0.82);
    const y = base + 1.6 + t * (height - 2.4);
    batch.add('flat', CONE, trs(spot.x, y + 1.6, spot.z, 0, tier * 0.4, 0, radius, 3.4, radius), tier % 2 ? '#1f5c3a' : '#245f3f');
  }
  // Baubles in red and gold.
  const random = mulberry32(1225);
  for (let index = 0; index < 70; index++) {
    const t = random();
    const y = base + 1.8 + t * (height - 3.2);
    const radius = 4.6 * (1 - ((y - base - 1.6) / (height - 2.4)) * 0.82) * (0.62 + random() * 0.18) - 0.2;
    const angle = random() * Math.PI * 2;
    batch.add('flat', BALL, trs(spot.x + Math.cos(angle) * radius, y, spot.z + Math.sin(angle) * radius, 0, 0, 0, 0.26, 0.26, 0.26), random() < 0.55 ? '#c8202e' : '#e0b443');
  }
  // The star.
  batch.add('glow', new THREE.OctahedronGeometry(1, 0), trs(spot.x, base + height + 0.9, spot.z, 0, 0.4, 0, 0.75, 1.05, 0.3), '#ffe27a');
  // Presents on the planter's rim.
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * Math.PI * 2 + 0.3;
    const r = TREE_PLANTER.r - 0.55;
    const size = 0.42 + random() * 0.25;
    const colors = ['#c8202e', '#2f6bb3', '#e0b443', '#f2f0ea'];
    batch.box('flat', spot.x + Math.cos(angle) * r, base + size / 2, spot.z + Math.sin(angle) * r, size, size, size, colors[index % colors.length], { rotY: angle });
    batch.box('flat', spot.x + Math.cos(angle) * r, base + size + 0.02, spot.z + Math.sin(angle) * r, size + 0.02, 0.05, 0.1, '#f7f2e4', { rotY: angle });
  }
  for (const mesh of batch.build({ flat, glow } as never)) group.add(mesh);

  // A string of lights spiralling up: small points that twinkle, brighter at night.
  const count = 360;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const palette = [new THREE.Color('#fff2c4'), new THREE.Color('#ffd27a'), new THREE.Color('#ff8a7a'), new THREE.Color('#9fd3ff')];
  for (let index = 0; index < count; index++) {
    const t = index / count;
    const y = base + 1.7 + t * (height - 2.2);
    const radius = 4.6 * (1 - ((y - base - 1.6) / (height - 2.4)) * 0.82) * 0.8 + 0.1;
    const angle = t * Math.PI * 2 * 9;
    positions.set([spot.x + Math.cos(angle) * radius, y, spot.z + Math.sin(angle) * radius], index * 3);
    const color = palette[index % palette.length];
    colors.set([color.r, color.g, color.b], index * 3);
    phase[index] = random() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  const uniforms = { time: { value: 0 }, bright: { value: 1 }, scale: { value: 600 } };
  const lights = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      vertexShader: /* glsl */ `
        attribute float phase;
        uniform float time; uniform float scale;
        varying vec3 vColor; varying float vTwinkle;
        void main() {
          vColor = color;
          vTwinkle = 0.55 + 0.45 * sin(time * 2.6 + phase);
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(scale * 0.28 / -view.z, 2.0, 26.0);
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float bright; varying vec3 vColor; varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vColor * (0.6 + 0.8 * bright) * vTwinkle, a * (0.45 + 0.55 * bright));
        }
      `,
    }),
  );
  lights.frustumCulled = false;
  group.add(lights);
  // At night the whole tree glows a little, so it reads from across the square.
  const haloMaterial = new THREE.SpriteMaterial({ map: dotTexture('rgba(255,214,140,0.55)', 'rgba(255,190,110,0)', 128), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const halo = new THREE.Sprite(haloMaterial);
  halo.position.set(spot.x, base + height * 0.5, spot.z);
  halo.scale.set(16, 22, 1);
  group.add(halo);
  return {
    object: group,
    update: (time) => {
      uniforms.time.value = time;
    },
    setNight: (night) => {
      uniforms.bright.value = night;
      haloMaterial.opacity = night * 0.55;
    },
    setViewport: (height) => {
      uniforms.scale.value = height;
    },
  };
}
