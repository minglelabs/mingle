// Arriving: a newcomer comes down out of the sky over the palace like a comet.
// A light far off that grows and drags a tail, a dive, a landing with a flash,
// a ring racing out over the paving and sparks; then they stand up and (for the
// visitor's own arrival) the view comes round behind them. Everybody already
// inside sees the same comet for each newcomer.
//
// The path, the timing and the camera are plain functions (tested without a
// GPU). The light is one Points object, its buffers filled on the CPU each
// frame, and one flat ring per landing.

import * as THREE from 'three';

/** From the first light in the sky to the ground. */
export const FALL_SEC = 2.6;
/** After the landing: the bounce, the sparks, the camera coming round behind the visitor. */
export const SETTLE_SEC = 1.15;
export const ARRIVAL_SEC = FALL_SEC + SETTLE_SEC;
/** How long after the landing the visitor can walk off. */
export const STAND_UP_SEC = 0.45;

/** Where the comet starts, seen from the landing spot: this far ahead, to the side and up (m). */
const START = { ahead: 250, side: 90, up: 128 };
/** The bend of its path: in flat over the palace roofs, then a dive. */
const BEND = { ahead: 30, side: 9, up: 62 };
/** How much of the way from the landing spot up to the comet the camera looks (the rest of the picture is the square). */
const WATCH = 0.55;
const WATCH_REACH = 12;
/** The middle of an avatar's body over its feet: what it turns around in the air. */
const BODY_CENTER = 0.55;

export type ArrivalPose = {
  /** Seconds since the comet first showed. */
  t: number;
  /** The avatar's place, as an offset from the landing spot (0, 0, 0 once landed). */
  x: number;
  y: number;
  z: number;
  /** Still in the air. */
  falling: boolean;
  /** The forward somersault it is in (radians round its own side-to-side axis); 0 on its feet. */
  flip: number;
  /** Squash and stretch: the avatar's height and width (1 = as usual). */
  tall: number;
  wide: number;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => {
  const k = clamp01(value);
  return k * k * (3 - 2 * k);
};

/**
 * Where an arriving avatar is `t` seconds in. `yaw` is the way the landing is
 * looked at from (the camera's yaw for the visitor's own arrival, the way the
 * newcomer faces for anybody else's): the comet comes from ahead of it, on
 * `side` (1 right, -1 left).
 */
export function arrivalPose(t: number, yaw: number, side: number): ArrivalPose {
  const k = clamp01(t / FALL_SEC);
  if (k >= 1) {
    // Landed: squashed flat, then a bounce or two back to its own shape.
    const since = t - FALL_SEC;
    const bounce = since >= SETTLE_SEC ? 0 : Math.exp(-7 * since) * Math.cos(15 * since);
    return { t, x: 0, y: 0, z: 0, falling: false, flip: 0, tall: 1 - 0.42 * bounce, wide: 1 + 0.26 * bounce };
  }
  // Slow while far, faster and faster down.
  const along = Math.pow(k, 1.75);
  const a = (1 - along) * (1 - along);
  const b = 2 * along * (1 - along);
  const ahead = a * START.ahead + b * BEND.ahead;
  const aside = (a * START.side + b * BEND.side) * side;
  const up = a * START.up + b * BEND.up;
  // Ahead is (-sin yaw, -cos yaw); to the right is (cos yaw, -sin yaw).
  return {
    t,
    x: -Math.sin(yaw) * ahead + Math.cos(yaw) * aside,
    y: up,
    z: -Math.cos(yaw) * ahead - Math.sin(yaw) * aside,
    falling: true,
    // Tumbling head over heels, slower and slower, onto its feet.
    flip: -Math.PI * 5 * (1 - k) * (1 - k),
    tall: 1.12,
    wide: 0.94,
  };
}

/**
 * Puts an arriving avatar where its pose says: turned head over heels round
 * the middle of its body (not its feet), squashed on landing. `x, y, z` is
 * where it stands, `r` the way it faces.
 */
export function placeArriving(root: THREE.Object3D, pose: ArrivalPose, x: number, y: number, z: number, r: number): void {
  root.rotation.order = 'YXZ';
  root.rotation.x = pose.flip;
  root.scale.set(pose.wide, pose.tall, pose.wide);
  // The middle of the (stretched) body stays on the path, whichever way up the avatar is.
  const middle = BODY_CENTER * pose.tall;
  const lean = Math.sin(pose.flip) * middle;
  root.position.set(x + pose.x - lean * Math.sin(r), y + pose.y + middle * (1 - Math.cos(pose.flip)), z + pose.z - lean * Math.cos(r));
}

/** Back on its feet for good. */
export function placeArrived(root: THREE.Object3D): void {
  root.rotation.x = 0;
  root.scale.set(1, 1, 1);
}

/**
 * Where the camera would like to stand when the visitor's own comet first
 * shows: well behind the landing spot, low, and a little to the side the comet
 * comes from, so the comet crosses the picture on its way down while the
 * statues, the gate and the palace stay in the middle of it.
 */
export function arrivalStand(land: { x: number; z: number }, yaw: number, side: number): { x: number; z: number } {
  const back = 16;
  const aside = 4 * side;
  return { x: land.x + Math.sin(yaw) * back + Math.cos(yaw) * aside, z: land.z + Math.cos(yaw) * back - Math.sin(yaw) * aside };
}

/**
 * The view of the visitor's own arrival. `position` and `target` come in as the
 * usual view from behind the visitor and are changed in place: from `from`
 * (where the camera starts, eye height over the ground) the camera watches the
 * comet come down, shakes at the landing and then glides to the usual view.
 */
export function arrivalView(pose: ArrivalPose, land: { x: number; y: number; z: number }, from: THREE.Vector3, position: THREE.Vector3, target: THREE.Vector3): void {
  const landed = smooth((pose.t - FALL_SEC) / SETTLE_SEC);
  // A slow drift in while the comet falls; most of the way after it has landed.
  const glide = pose.falling ? 0.2 * smooth(pose.t / FALL_SEC) : 0.2 + 0.8 * landed;
  position.set(from.x + (position.x - from.x) * glide, from.y + (position.y - from.y) * glide, from.z + (position.z - from.z) * glide);
  // Looking between the comet and where it will land: the comet up in a corner
  // of the picture, the square under it, the two closing in on each other.
  let landX = land.x - position.x;
  let landY = land.y + 1.1 - position.y;
  let landZ = land.z - position.z;
  const landLength = Math.hypot(landX, landY, landZ) || 1;
  landX /= landLength;
  landY /= landLength;
  landZ /= landLength;
  let cometX = land.x + pose.x - position.x;
  let cometY = land.y + pose.y + 1.1 - position.y;
  let cometZ = land.z + pose.z - position.z;
  const cometLength = Math.hypot(cometX, cometY, cometZ) || 1;
  cometX /= cometLength;
  cometY /= cometLength;
  cometZ /= cometLength;
  const watchX = position.x + (landX * (1 - WATCH) + cometX * WATCH) * WATCH_REACH;
  const watchY = position.y + (landY * (1 - WATCH) + cometY * WATCH) * WATCH_REACH;
  const watchZ = position.z + (landZ * (1 - WATCH) + cometZ * WATCH) * WATCH_REACH;
  target.set(watchX + (target.x - watchX) * landed, watchY + (target.y - watchY) * landed, watchZ + (target.z - watchZ) * landed);
  if (!pose.falling) {
    const since = pose.t - FALL_SEC;
    const shake = 0.4 * Math.exp(-6.5 * since);
    position.x += Math.sin(since * 61) * shake * 0.5;
    position.y += Math.sin(since * 47 + 1) * shake;
    position.z += Math.sin(since * 53 + 2) * shake * 0.5;
  }
}

// ------------------------------------------------------------------ the light

type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; r: number; g: number; b: number; size: number; drag: number; fall: number };
type Comet = { id: number; t: number; land: { x: number; y: number; z: number }; yaw: number; side: number; tint: THREE.Color; lastX: number; lastY: number; lastZ: number; landed: boolean; ring: THREE.Mesh };

export type Comets = {
  /** In the scene once; holds the light of every arrival going on. */
  readonly object: THREE.Object3D;
  /** Somebody starts coming down to `land`. `tint` colors the tail (the color of their jacket). */
  launch: (id: number, land: { x: number; y: number; z: number }, yaw: number, side: number, tint: THREE.ColorRepresentation) => void;
  /** Where somebody arriving is now, or null when they are not arriving (any more). */
  pose: (id: number) => ArrivalPose | null;
  /** They left, or were moved, before they had landed. */
  cancel: (id: number) => void;
  /** One frame. Returns whether anything is still going on. */
  update: (dt: number) => boolean;
  setViewport: (height: number) => void;
  /** Share of sparks (the page's quality tier). */
  setShare: (share: number) => void;
  /** How many arrivals are going on. */
  readonly count: number;
};

const GOLD = new THREE.Color('#ffd98a');
const WHITE = new THREE.Color('#fff8e6');

export function createComets(coarse: boolean, events: { onLand?: (id: number) => void; onDone?: (id: number) => void } = {}): Comets {
  const max = coarse ? 700 : 1400;
  const sparks: Spark[] = [];
  const comets = new Map<number, Comet>();
  const heads: Array<{ x: number; y: number; z: number; r: number; g: number; b: number; size: number; solid: number }> = [];
  const positions = new Float32Array(max * 3);
  const colors = new Float32Array(max * 3);
  const sizes = new Float32Array(max);
  const solids = new Float32Array(max);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('solid', new THREE.BufferAttribute(solids, 1).setUsage(THREE.DynamicDrawUsage));
  const uniforms = { scale: { value: 1600 } };
  // Light that also covers a little of what is behind it, so the comet shows against a bright noon sky as well as at night.
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexColors: true,
      fog: false,
      vertexShader: /* glsl */ `
        attribute float size;
        attribute float solid;
        uniform float scale;
        varying vec3 vColor;
        varying float vSolid;
        void main() {
          vColor = color;
          vSolid = solid;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(scale * size / -view.z, 1.5, scale * 0.2);
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vSolid;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.5, 0.0, d);
          float glow = core * core;
          gl_FragColor = vec4(vColor * (glow * 0.7 + core * 0.5), glow * vSolid);
        }
      `,
    }),
  );
  points.frustumCulled = false;
  points.name = 'comets';
  points.visible = false;
  points.renderOrder = 6;
  const group = new THREE.Group();
  group.name = 'arrivals';
  group.add(points);
  const ringGeometry = new THREE.RingGeometry(0.8, 1, 56);

  let share = 1;
  // A small generator of its own: the sparks need not be the same on every screen.
  let seed = 20261213;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const spark = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, color: THREE.Color, size: number, drag: number, fall: number) => {
    if (sparks.length >= max - 8) return;
    sparks.push({ x, y, z, vx, vy, vz, age: 0, life, r: color.r, g: color.g, b: color.b, size, drag, fall });
  };

  const land = (comet: Comet) => {
    comet.landed = true;
    const { x, y, z } = comet.land;
    const count = Math.round((coarse ? 46 : 84) * share);
    for (let index = 0; index < count; index++) {
      // Out along the ground and up: a crown of sparks.
      const angle = random() * Math.PI * 2;
      const out = 5 + random() * 9;
      const color = index % 3 === 0 ? comet.tint : index % 3 === 1 ? GOLD : WHITE;
      spark(x, y + 0.2, z, Math.cos(angle) * out, 3 + random() * 9, Math.sin(angle) * out, 0.55 + random() * 0.6, color, 0.55 + random() * 0.5, 2.2, 13);
    }
    for (let index = 0; index < Math.round(18 * share); index++) {
      // Embers that hang in the air for a moment.
      const angle = random() * Math.PI * 2;
      const out = random() * 2.4;
      spark(x + Math.cos(angle) * out, y + 0.3 + random() * 1.2, z + Math.sin(angle) * out, Math.cos(angle) * 0.8, 1.2 + random() * 2.2, Math.sin(angle) * 0.8, 0.9 + random() * 0.7, index % 2 ? comet.tint : GOLD, 0.4 + random() * 0.3, 1.2, -0.4);
    }
    comet.ring.visible = true;
    events.onLand?.(comet.id);
  };

  const drop = (comet: Comet) => {
    comets.delete(comet.id);
    comet.ring.removeFromParent();
    (comet.ring.material as THREE.Material).dispose();
  };

  return {
    object: group,
    get count() {
      return comets.size;
    },
    launch(id, landAt, yaw, side, tint) {
      const old = comets.get(id);
      if (old) drop(old);
      const start = arrivalPose(0, yaw, side);
      const ring = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({ color: '#fff1c2', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(landAt.x, landAt.y + 0.08, landAt.z);
      ring.visible = false;
      ring.renderOrder = 5;
      group.add(ring);
      // A tail in the newcomer's own color, kept bright enough to read as light.
      const color = new THREE.Color(tint).lerp(WHITE, 0.25);
      comets.set(id, { id, t: 0, land: { ...landAt }, yaw, side, tint: color, lastX: landAt.x + start.x, lastY: landAt.y + start.y, lastZ: landAt.z + start.z, landed: false, ring });
      points.visible = true;
    },
    pose(id) {
      const comet = comets.get(id);
      return comet ? arrivalPose(comet.t, comet.yaw, comet.side) : null;
    },
    cancel(id) {
      const comet = comets.get(id);
      if (comet) drop(comet);
    },
    setViewport(height) {
      uniforms.scale.value = height;
    },
    setShare(value) {
      share = Math.max(0.25, Math.min(1, value));
    },
    update(dt) {
      if (!points.visible) return false;
      // The big glows (a comet's head, a landing's flash) are drawn after the sparks; the sparks leave room for eight.
      heads.length = 0;
      const head = (x: number, y: number, z: number, color: THREE.Color, bright: number, size: number, solid: number) => {
        if (heads.length < 8) heads.push({ x, y, z, r: color.r * bright, g: color.g * bright, b: color.b * bright, size, solid });
      };
      for (const comet of [...comets.values()]) {
        comet.t += dt;
        const pose = arrivalPose(comet.t, comet.yaw, comet.side);
        if (pose.falling) {
          // The tail: sparks dropped all along the stretch covered since the last frame, so it has no gaps however fast it goes.
          const x = comet.land.x + pose.x;
          const y = comet.land.y + pose.y + BODY_CENTER;
          const z = comet.land.z + pose.z;
          const dx = x - comet.lastX;
          const dy = y - comet.lastY;
          const dz = z - comet.lastZ;
          const length = Math.hypot(dx, dy, dz);
          const speed = length / Math.max(dt, 0.001);
          const steps = Math.min(coarse ? 18 : 30, Math.max(1, Math.ceil((length / 0.9) * share)));
          for (let step = 0; step < steps; step++) {
            const f = (step + random()) / steps;
            const px = comet.lastX + dx * f;
            const py = comet.lastY + dy * f;
            const pz = comet.lastZ + dz * f;
            // The bright core of the tail, and the colored dust that spreads from it.
            spark(px, py, pz, (dx / (length || 1)) * speed * 0.1, (dy / (length || 1)) * speed * 0.1, (dz / (length || 1)) * speed * 0.1, 0.5 + random() * 0.3, WHITE, 2.2, 1.5, 0);
            spark(px, py, pz, (random() - 0.5) * 4.2, (random() - 0.5) * 4.2, (random() - 0.5) * 4.2, 0.9 + random() * 0.7, step % 2 ? comet.tint : GOLD, 1.4 + random() * 0.8, 0.8, 1.5);
          }
          comet.lastX = x;
          comet.lastY = y;
          comet.lastZ = z;
          // The head: a wide glow, smaller as it nears the ground so the newcomer shows inside it.
          const near = clamp01(pose.t / FALL_SEC);
          head(x, y, z, WHITE, 1.3, 10.5 - near * near * 7, 0.85);
          head(x, y, z, comet.tint, 0.95, 22 - near * 15, 0.3);
        } else {
          if (!comet.landed) land(comet);
          const since = comet.t - FALL_SEC;
          // The flash, gone in a blink.
          if (since < 0.32) head(comet.land.x, comet.land.y + 0.7, comet.land.z, WHITE, 1.3 * (1 - since / 0.32), 6 + since * 26, 0.7 * (1 - since / 0.32));
          // The ring over the paving.
          const k = clamp01(since / 0.8);
          const radius = 0.6 + (1 - (1 - k) * (1 - k)) * 10.5;
          comet.ring.scale.set(radius, radius, 1);
          (comet.ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k) * (1 - k);
          comet.ring.visible = k < 1;
          if (comet.t >= ARRIVAL_SEC) {
            drop(comet);
            events.onDone?.(comet.id);
          }
        }
      }
      let write = 0;
      for (let index = 0; index < sparks.length; index++) {
        const item = sparks[index];
        item.age += dt;
        if (item.age >= item.life) continue;
        const slow = Math.exp(-item.drag * dt);
        item.vx *= slow;
        item.vy = item.vy * slow - item.fall * dt;
        item.vz *= slow;
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.z += item.vz * dt;
        sparks[write++] = item;
      }
      sparks.length = write;
      for (let index = 0; index < write; index++) {
        const item = sparks[index];
        const left = 1 - item.age / item.life;
        positions[index * 3] = item.x;
        positions[index * 3 + 1] = item.y;
        positions[index * 3 + 2] = item.z;
        colors[index * 3] = item.r * left;
        colors[index * 3 + 1] = item.g * left;
        colors[index * 3 + 2] = item.b * left;
        sizes[index] = item.size * (0.45 + left * 0.75);
        solids[index] = 0.6 * left;
      }
      for (let index = 0; index < heads.length; index++) {
        const item = heads[index];
        const to = write + index;
        positions[to * 3] = item.x;
        positions[to * 3 + 1] = item.y;
        positions[to * 3 + 2] = item.z;
        colors[to * 3] = item.r;
        colors[to * 3 + 1] = item.g;
        colors[to * 3 + 2] = item.b;
        sizes[to] = item.size;
        solids[to] = item.solid;
      }
      const total = write + heads.length;
      geometry.setDrawRange(0, total);
      for (const name of ['position', 'color', 'size', 'solid']) (geometry.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
      const busy = comets.size > 0 || total > 0;
      if (!busy) points.visible = false;
      return busy;
    },
  };
}
