// The sky a newcomer dives through (see arrival.ts): a sea of cloud under them
// at first, then the whole picture white as they go through it with wisps
// tearing past, then the city out from under it. Shown only for the visitor's
// own dive, around their camera.
//
// Two flat sheets of cloud (their pattern fixed to the world, so it slides by
// under the camera), two veils in front of the camera (one beyond the diver,
// one before: inside a cloud the diver is hazy, the world gone) and a handful
// of wisps that rush past as fast as the dive goes. No picture files: the
// patterns are noise made here.

import * as THREE from 'three';
import { CLOUDS, cloudiness } from './arrival.ts';

const smooth = (value: number) => {
  const k = Math.max(0, Math.min(1, value));
  return k * k * (3 - 2 * k);
};

/** Soft noise, 0 to 1, `size` by `size`, the same on every edge so it repeats without a seam. */
function noiseTile(size: number, cells: number, seed: number): Float32Array {
  let state = seed >>> 0;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const out = new Float32Array(size * size);
  let weight = 1;
  for (let octave = 0, count = cells; octave < 4; octave++, count *= 2, weight *= 0.5) {
    const lattice = new Float32Array(count * count);
    for (let index = 0; index < lattice.length; index++) lattice[index] = random();
    for (let y = 0; y < size; y++) {
      const v = (y / size) * count;
      const y0 = Math.floor(v) % count;
      const y1 = (y0 + 1) % count;
      const fy = smooth(v - Math.floor(v));
      for (let x = 0; x < size; x++) {
        const u = (x / size) * count;
        const x0 = Math.floor(u) % count;
        const x1 = (x0 + 1) % count;
        const fx = smooth(u - Math.floor(u));
        const top = lattice[y0 * count + x0] * (1 - fx) + lattice[y0 * count + x1] * fx;
        const bottom = lattice[y1 * count + x0] * (1 - fx) + lattice[y1 * count + x1] * fx;
        out[y * size + x] += (top * (1 - fy) + bottom * fy) * weight;
      }
    }
  }
  let low = Infinity;
  let high = -Infinity;
  for (const value of out) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  for (let index = 0; index < out.length; index++) out[index] = (out[index] - low) / (high - low || 1);
  return out;
}

function sheetTexture(): THREE.DataTexture {
  const size = 256;
  const noise = noiseTile(size, 4, 9173);
  const data = new Uint8Array(size * size * 4);
  for (let index = 0; index < noise.length; index++) {
    const value = Math.round(noise[index] * 255);
    data[index * 4] = value;
    data[index * 4 + 1] = value;
    data[index * 4 + 2] = value;
    data[index * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** One wisp: a soft lumpy blob, white, see-through toward its edge. */
function wispTexture(): THREE.DataTexture {
  const size = 128;
  const noise = noiseTile(size, 3, 4421);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const round = smooth(1 - Math.hypot(dx, dy) * 2);
      const index = y * size + x;
      data[index * 4] = 255;
      data[index * 4 + 1] = 255;
      data[index * 4 + 2] = 255;
      data[index * 4 + 3] = Math.round(255 * Math.pow(round, 1.3) * (0.45 + 0.55 * noise[index]));
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** The two sheets: how high over the landing spot, how big their pattern is (repeats per m) and where it starts. */
const SHEETS = [
  { up: CLOUDS.high - 8, scale: 1 / 880, shiftX: 0.13, shiftZ: 0.61, cover: 0.37 },
  { up: CLOUDS.low + 12, scale: 1 / 640, shiftX: 0.58, shiftZ: 0.27, cover: 0.3 },
];
/** How far the sheets reach from the camera (the camera sees 2600 m). */
const REACH = 2500;
/** The veils: m in front of the camera (the diver is between them). */
const VEIL = { far: 24, near: 3.2, nearShare: 0.42 };

export type DiveView = {
  /** The way the dive goes (a unit vector) and how fast (m/s). */
  hx: number;
  hy: number;
  hz: number;
  speed: number;
  /** The ground under the landing spot (m). */
  ground: number;
  /** The clouds' color in this light, and the color of their shaded side. */
  tone: THREE.Color;
  shade: THREE.Color;
};

export type DiveSky = {
  /** In the scene once. Hidden unless a dive is shown. */
  readonly object: THREE.Object3D;
  /** One frame of the visitor's own dive, after the camera is placed. */
  show: (camera: THREE.Camera, view: DiveView, dt: number) => void;
  hide: () => void;
  /** Share of wisps (the page's quality tier). */
  setShare: (share: number) => void;
  /** How much of the picture is cloud now (0 clear, 1 white). */
  readonly white: number;
};

type Wisp = { sprite: THREE.Sprite; material: THREE.SpriteMaterial; x: number; y: number; z: number; strength: number; live: boolean };

export function createDiveSky(coarse: boolean): DiveSky {
  const group = new THREE.Group();
  group.name = 'dive-sky';
  group.visible = false;

  const pattern = sheetTexture();
  const sheets = SHEETS.map((spec) => {
    const uniforms = {
      map: { value: pattern },
      tone: { value: new THREE.Color('#ffffff') },
      shade: { value: new THREE.Color('#c9d3e4') },
      center: { value: new THREE.Vector2() },
      reach: { value: REACH },
      scale: { value: spec.scale },
      shift: { value: new THREE.Vector2(spec.shiftX, spec.shiftZ) },
      cover: { value: spec.cover },
      opacity: { value: 1 },
    };
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(REACH * 2, REACH * 2),
      new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec2 vAt;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vAt = world.xz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D map;
          uniform vec3 tone;
          uniform vec3 shade;
          uniform vec2 center;
          uniform vec2 shift;
          uniform float reach;
          uniform float scale;
          uniform float cover;
          uniform float opacity;
          varying vec2 vAt;
          void main() {
            vec2 uv = vAt * scale + shift;
            // Big billows, with smaller ones on them.
            float n = texture2D(map, uv).r * 0.64 + texture2D(map, uv * 2.7 + 0.37).r * 0.36;
            float thick = smoothstep(cover - 0.15, cover + 0.19, n);
            float far = 1.0 - smoothstep(0.5, 1.0, distance(vAt, center) / reach);
            // The tops of the billows catch the light; between them it is shaded.
            vec3 color = mix(shade, tone, smoothstep(cover - 0.02, cover + 0.3, n));
            gl_FragColor = vec4(color, thick * far * opacity);
            #include <colorspace_fragment>
          }
        `,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    group.add(mesh);
    return { mesh, uniforms, up: spec.up };
  });

  const veil = (order: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false }));
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  };
  // Beyond the diver (before the sparks are drawn), and before the diver (after everything).
  const veilFar = veil(4);
  const veilNear = veil(8);

  const blob = wispTexture();
  const wisps: Wisp[] = [];
  for (let index = 0; index < (coarse ? 10 : 16); index++) {
    const material = new THREE.SpriteMaterial({ map: blob, transparent: true, depthWrite: false, fog: false, opacity: 0 });
    const sprite = new THREE.Sprite(material);
    sprite.renderOrder = 5;
    sprite.visible = false;
    group.add(sprite);
    wisps.push({ sprite, material, x: 0, y: 0, z: 0, strength: 0, live: false });
  }

  let share = 1;
  let white = 0;
  let seed = 771;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const forward = new THREE.Vector3();
  const inside = new THREE.Color();

  /** A wisp starts again ahead, somewhere around the line of the dive (`first`: anywhere along it, so they do not all come at once). */
  const restart = (wisp: Wisp, view: DiveView, first: boolean) => {
    const ahead = first ? 30 + random() * 360 : 200 + random() * 190;
    const angle = random() * Math.PI * 2;
    const out = 6 + random() * 95;
    // Two directions across the heading.
    const flat = Math.hypot(view.hx, view.hz) || 1;
    const ax = -view.hz / flat;
    const az = view.hx / flat;
    const bx = view.hy * az;
    const by = view.hz * ax - view.hx * az;
    const bz = -view.hy * ax;
    wisp.x = view.hx * ahead + (ax * Math.cos(angle) + bx * Math.sin(angle)) * out;
    wisp.y = view.hy * ahead + by * Math.sin(angle) * out;
    wisp.z = view.hz * ahead + (az * Math.cos(angle) + bz * Math.sin(angle)) * out;
    const size = 55 + random() * 95;
    wisp.sprite.scale.set(size, size * (0.5 + random() * 0.25), 1);
    wisp.material.rotation = random() * Math.PI * 2;
    wisp.strength = 0.65 + random() * 0.35;
    wisp.live = true;
  };

  const place = (mesh: THREE.Mesh, camera: THREE.Camera, ahead: number, opacity: number, tone: THREE.Color) => {
    const material = mesh.material as THREE.MeshBasicMaterial;
    material.opacity = opacity;
    mesh.visible = opacity > 0.004;
    if (!mesh.visible) return;
    material.color.copy(tone);
    mesh.position.copy(camera.position).addScaledVector(forward, ahead);
    mesh.quaternion.copy(camera.quaternion);
    // Wide enough for any lens the dive uses.
    mesh.scale.set(ahead * 8, ahead * 8, 1);
  };

  return {
    object: group,
    get white() {
      return white;
    },
    setShare(value) {
      share = Math.max(0.25, Math.min(1, value));
    },
    hide() {
      if (!group.visible) return;
      group.visible = false;
      white = 0;
      for (const wisp of wisps) wisp.live = false;
    },
    show(camera, view, dt) {
      group.visible = true;
      const eye = camera.position;
      const height = eye.y - view.ground;
      white = cloudiness(height);

      // The sheets ride under the camera; their pattern stays where it is in the world. Under them they thin out
      // and are gone before the sky comes back into the picture.
      const kept = smooth((height - 110) / 150);
      for (const sheet of sheets) {
        sheet.mesh.visible = kept > 0.004;
        sheet.mesh.position.set(eye.x, view.ground + sheet.up, eye.z);
        sheet.uniforms.center.value.set(eye.x, eye.z);
        sheet.uniforms.tone.value.copy(view.tone);
        sheet.uniforms.shade.value.copy(view.shade);
        sheet.uniforms.opacity.value = kept;
      }

      camera.getWorldDirection(forward);
      // The inside of a cloud is a little greyer than the wisps that tear past in it.
      inside.copy(view.tone).lerp(view.shade, 0.8);
      place(veilFar, camera, VEIL.far, white, inside);
      place(veilNear, camera, VEIL.near, white * VEIL.nearShare, inside);

      // Wisps: from a little over the deck to a little under it, rushing past as fast as the dive goes
      // (also while the dive waits inside the clouds).
      const band = smooth((CLOUDS.high + 170 - height) / 130) * (1 - smooth((CLOUDS.low - 20 - height) / 130));
      const shown = Math.round(wisps.length * Math.max(0.5, share));
      for (let index = 0; index < wisps.length; index++) {
        const wisp = wisps[index];
        if (index >= shown || band <= 0.004) {
          wisp.sprite.visible = false;
          wisp.live = false;
          continue;
        }
        if (!wisp.live) restart(wisp, view, true);
        wisp.x -= view.hx * view.speed * dt;
        wisp.y -= view.hy * view.speed * dt;
        wisp.z -= view.hz * view.speed * dt;
        if (wisp.x * view.hx + wisp.y * view.hy + wisp.z * view.hz < -40) restart(wisp, view, false);
        const distance = Math.hypot(wisp.x, wisp.y, wisp.z);
        const opacity = band * wisp.strength * smooth((distance - 8) / 40) * (1 - smooth((distance - 250) / 120));
        wisp.material.opacity = opacity;
        wisp.material.color.copy(view.tone);
        wisp.sprite.visible = opacity > 0.004;
        wisp.sprite.position.set(eye.x + wisp.x, eye.y + wisp.y, eye.z + wisp.z);
      }
    },
  };
}
