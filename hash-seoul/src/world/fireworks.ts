// Fireworks over the palace on dry nights (Seoul's evening, 19:00 to 01:00):
// a rocket climbs from behind the gate, bursts into a ball, a ring or a
// willow of sparks that fall and fade. Each burst is reported (onBurst) so the
// page can play a distant boom now and then (see ../sound/fireworks.ts).
// One Points object, its buffers filled on the CPU each frame.

import * as THREE from 'three';
import { mulberry32 } from '../../shared/map.ts';
import type { Animated } from './scenery.ts';

type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; age: number; r: number; g: number; b: number; size: number; drag: number; fall: number; rocket: boolean; shell: number };
export type ShellKind = 'ball' | 'ring' | 'willow' | 'crackle';
type Shell = { kind: ShellKind; color: THREE.Color; second: THREE.Color; burstY: number };

const COLORS = ['#ffd36b', '#ff5a5f', '#5fd38d', '#6fb6ff', '#ffffff', '#ff8ad8', '#b28cff', '#ffb35a'].map((value) => new THREE.Color(value));

export type Fireworks = Animated & {
  /** On at night when it is dry; off by day or in rain. */
  setActive: (active: boolean) => void;
  setViewport: (height: number) => void;
  /** Share of sparks and shells (the page's quality tier). */
  setShare: (share: number) => void;
  /** The first minutes of the new year: shells go up four times as often. */
  setFinale: (on: boolean) => void;
  readonly active: boolean;
};

export function createFireworks(coarse: boolean, onBurst?: (at: THREE.Vector3, kind: ShellKind) => void): Fireworks {
  const max = coarse ? 900 : 1800;
  const sparks: Spark[] = [];
  const shells: Shell[] = [];
  const random = mulberry32(1231);
  const positions = new Float32Array(max * 3);
  const colors = new Float32Array(max * 3);
  const sizes = new Float32Array(max);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
  const uniforms = { scale: { value: 1600 } };
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      fog: false,
      vertexShader: /* glsl */ `
        attribute float size;
        uniform float scale;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(scale * size / -view.z, 1.0, 40.0);
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vColor * (0.6 + core), core);
        }
      `,
    }),
  );
  points.frustumCulled = false;
  points.name = 'fireworks';
  points.visible = false;

  let active = false;
  let share = 1;
  let finale = false;
  let next = 1;

  const launch = () => {
    const shell: Shell = {
      kind: (['ball', 'ball', 'ring', 'willow', 'crackle'] as const)[Math.floor(random() * 5)],
      color: COLORS[Math.floor(random() * COLORS.length)],
      second: COLORS[Math.floor(random() * COLORS.length)],
      burstY: 36 + random() * 30,
    };
    shells.push(shell);
    if (sparks.length >= max) return;
    // From behind the gate and the palace, so they bloom over its roofs as seen from the square.
    sparks.push({ x: -80 + random() * 160, y: 4, z: -110 + random() * 80, vx: (random() - 0.5) * 3, vy: 36 + random() * 6, vz: (random() - 0.5) * 3, life: 9, age: 0, r: 1, g: 0.85, b: 0.6, size: 0.9, drag: 0, fall: 9.8, rocket: true, shell: shells.length - 1 });
  };

  const burst = (rocket: Spark) => {
    const shell = shells[rocket.shell];
    onBurst?.(new THREE.Vector3(rocket.x, rocket.y, rocket.z), shell.kind);
    const count = Math.min(max - sparks.length, Math.round((coarse ? 70 : 130) * share));
    for (let index = 0; index < count; index++) {
      let vx: number;
      let vy: number;
      let vz: number;
      if (shell.kind === 'ring') {
        const angle = (index / count) * Math.PI * 2;
        const tilt = 0.5;
        vx = Math.cos(angle) * 24;
        vy = Math.sin(angle) * 24 * tilt;
        vz = Math.sin(angle) * 24 * (1 - tilt);
      } else {
        // An even spread over a sphere.
        const u = random() * 2 - 1;
        const theta = random() * Math.PI * 2;
        const flat = Math.sqrt(1 - u * u);
        const speed = (shell.kind === 'willow' ? 16 : 24) * (0.85 + random() * 0.3);
        vx = flat * Math.cos(theta) * speed;
        vy = u * speed;
        vz = flat * Math.sin(theta) * speed;
      }
      const color = index % 3 === 0 ? shell.second : shell.color;
      sparks.push({
        x: rocket.x,
        y: rocket.y,
        z: rocket.z,
        vx,
        vy,
        vz,
        life: shell.kind === 'willow' ? 3.6 + random() : 2 + random() * 0.8,
        age: 0,
        r: color.r,
        g: color.g,
        b: color.b,
        size: shell.kind === 'crackle' ? 0.7 : 1.05,
        drag: shell.kind === 'willow' ? 1.6 : 1.1,
        fall: shell.kind === 'willow' ? 7 : 5,
        rocket: false,
        shell: rocket.shell,
      });
    }
  };

  return {
    object: points,
    get active() {
      return active;
    },
    setActive: (on) => {
      active = on;
      if (on) points.visible = true;
    },
    setViewport: (height) => {
      uniforms.scale.value = height;
    },
    setShare: (value) => {
      share = Math.max(0.2, Math.min(1, value));
    },
    setFinale: (on) => {
      if (on && !finale) next = 0;
      finale = on;
    },
    update: (time, dt) => {
      if (!points.visible) return;
      if (active) {
        next -= dt;
        if (next <= 0) {
          // Now and then a volley of three.
          const volley = random() < 0.25 ? 3 : 1;
          for (let index = 0; index < volley; index++) launch();
          next = (1.1 + random() * 2.4) / Math.max(0.5, share) / (finale ? 4 : 1);
        }
      }
      let write = 0;
      for (let index = 0; index < sparks.length; index++) {
        const spark = sparks[index];
        spark.age += dt;
        if (spark.rocket) {
          spark.vy -= spark.fall * dt;
          if (spark.y >= shells[spark.shell].burstY || spark.vy < 8) {
            burst(spark);
            spark.age = spark.life;
          }
        } else {
          const slow = Math.exp(-spark.drag * dt);
          spark.vx *= slow;
          spark.vy = spark.vy * slow - spark.fall * dt;
          spark.vz *= slow;
        }
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        spark.z += spark.vz * dt;
        if (spark.age >= spark.life) continue;
        sparks[write++] = spark;
      }
      sparks.length = write;
      if (shells.length > 64 && sparks.every((spark) => !spark.rocket)) shells.length = 0;
      const count = Math.min(sparks.length, max);
      for (let index = 0; index < count; index++) {
        const spark = sparks[index];
        const left = 1 - spark.age / spark.life;
        const twinkle = shells[spark.shell]?.kind === 'crackle' ? (Math.sin(time * 40 + index) > 0 ? 1 : 0.15) : 1;
        const fade = spark.rocket ? 1 : Math.min(1, left * 1.6) * twinkle;
        positions[index * 3] = spark.x;
        positions[index * 3 + 1] = spark.y;
        positions[index * 3 + 2] = spark.z;
        colors[index * 3] = spark.r * fade;
        colors[index * 3 + 1] = spark.g * fade;
        colors[index * 3 + 2] = spark.b * fade;
        sizes[index] = spark.size * (spark.rocket ? 1 : 0.6 + left * 0.6);
      }
      geometry.setDrawRange(0, count);
      for (const name of ['position', 'color', 'size']) (geometry.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
      if (!active && count === 0) points.visible = false;
    },
  };
}
