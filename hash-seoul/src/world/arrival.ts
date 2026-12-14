// Arriving: a newcomer dives out of the sky like a comet, and the camera
// falls with them. Five seconds: high over the clouds, through the cloud deck
// (the whole picture goes white), out under it with the square and the palace
// rushing up, a landing with a flash, a ring racing out over the paving and
// sparks; then the view settles behind them, where it always is. They fall in
// plain clothes and are in their own a moment after landing.
//
// The page connects to the world while they fall: until the server has said
// where they land, they stay inside the clouds (the hold), however long that
// takes. Everybody already inside sees a comet come down for each newcomer.
//
// Whoever dives in at the same time falls together: on each one's screen the
// others slide in beside them, in the air where the falling camera sees them,
// and come down with them, each to their own spot.
//
// The path, the timing and the camera are plain functions (tested without a
// GPU). The light is one Points object, its buffers filled on the CPU each
// frame, and one flat ring per landing. The clouds are in divesky.ts.

import * as THREE from 'three';
import { DIVE_HOLD_SEC, DIVE_RATE, DIVE_SEC, type AvatarLook } from '../../shared/protocol.ts';

/** From high over the clouds to the ground. */
export const FALL_SEC = DIVE_SEC;
/** How fast the way down is played (the tests of its five seconds set this to 1). */
export const divePace = { rate: DIVE_RATE };
/** After the landing: the bounce, the sparks, the camera coming to rest behind the visitor. */
export const SETTLE_SEC = 1.15;
export const ARRIVAL_SEC = FALL_SEC + SETTLE_SEC;
/** How long after the landing the visitor can walk off. */
export const STAND_UP_SEC = 0.45;
/** How long after the landing they are in their own clothes. */
export const DRESS_SEC = 0.55;
/** Where a dive waits (seconds in: inside the clouds) while the server has not said yet where it ends. */
export const HOLD_SEC = DIVE_HOLD_SEC;
/** How far into the fall everybody else first sees a newcomer: their own dive began before the server knew of them. */
export const WATCHED_FROM = 0.5;

/** What everybody falls in: the plain look (golden fur, the white jacket, no hat). */
export const ARRIVAL_LOOK: AvatarLook = { fur: 0, top: 0, bottom: 0, hat: 0, suit: 0 };

/**
 * A way down: where it starts, seen from the landing spot (this far behind it,
 * to the side and up, in m), and the bend of the path on the way.
 */
type Path = { start: { back: number; side: number; up: number }; bend: { back: number; side: number; up: number } };
/** The visitor's own dive: from high over the clouds, steeply down through them, then flatter in over the square. */
const DIVE: Path = { start: { back: 520, side: 110, up: 700 }, bend: { back: 300, side: -10, up: 170 } };
/** A newcomer as everybody on the ground sees them come: from far off, low enough over the roofs to be in the picture all the way. */
const SEEN: Path = { start: { back: 700, side: 150, up: 150 }, bend: { back: 260, side: 20, up: 90 } };
/** How fast the dive's path bends upward (m/s²): what its light, flying straight on, falls behind by. */
const DIVE_LIFT = (2 * (DIVE.start.up - 2 * DIVE.bend.up)) / (FALL_SEC * FALL_SEC);
/** The cloud deck the dive goes through (m over the landing spot). */
export const CLOUDS = { low: 240, high: 330 };
/** The last stretch of the fall, in which the diver comes onto their feet. */
const UPRIGHT_SEC = 0.45;
/** The camera of the dive: this far behind the diver along its view, and this much over that line. */
const CHASE = { back: 6.4, lift: 1.35, ahead: 14 };
/** How far below level the camera looks when the dive starts (radians), and how long it takes to tip down into the dive. */
const FIRST_LOOK = { down: 0.2, sec: 1.4 };
/** The middle of an avatar's body over its feet: what it turns around in the air. */
export const BODY_CENTER = 0.55;

/** Falling together: how many dive beside the visitor (more come down the way everybody on the ground sees). */
export const BESIDE_MAX = 6;
/** Somebody can still join the visitor's dive with this long to go; later they come down the usual way. */
export const BESIDE_LATEST = 1.5;
/** Sliding in beside the visitor, and, over the last stretch, each off to their own landing spot. */
const BESIDE_IN_SEC = 0.9;
const BESIDE_OUT_SEC = 1.3;
/**
 * Where they fall, seen from the visitor in the falling camera's own directions (m to its right, ahead along its
 * view, and up): to both sides and further ahead, so that the visitor, in the middle of the picture, covers nobody.
 */
const BESIDE_SLOTS = [
  { aside: 2.6, ahead: 2.8, up: 0.25 },
  { aside: -2.6, ahead: 3.5, up: 0.5 },
  { aside: 4, ahead: 8, up: 1 },
  { aside: -4, ahead: 8.8, up: 1.2 },
  { aside: 1.3, ahead: 12.5, up: 2.3 },
  { aside: -1.5, ahead: 13.5, up: 2.6 },
];

export type ArrivalPose = {
  /** Seconds into the dive. */
  t: number;
  /** The avatar's place, as an offset from the landing spot (0, 0, 0 once landed). */
  x: number;
  y: number;
  z: number;
  /** Still in the air. */
  falling: boolean;
  /** The way it is heading (a unit vector; after the landing, the way it came in) and how fast (m/s; 0 once landed). */
  hx: number;
  hy: number;
  hz: number;
  speed: number;
  /** How far it leans into the dive (radians forward from standing; 0 on its feet), and the roll round its own length. */
  dive: number;
  twirl: number;
  /** 0 flying head first, 1 on its feet. */
  upright: number;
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
 * Where an arriving avatar is `t` seconds in. They come from behind `yaw` and
 * above, a little from `side` (1 right, -1 left). For the visitor's own dive
 * `yaw` is the way they face once they stand: the camera falls behind them and
 * ends up where it always is, looking the same way. `seen`: the lower way
 * down that everybody else watches from the ground.
 */
export function arrivalPose(t: number, yaw: number, side: number, seen = false): ArrivalPose {
  const { start: START, bend: BEND } = seen ? SEEN : DIVE;
  const k = clamp01(t / FALL_SEC);
  // Behind is (sin yaw, cos yaw); to the right is (cos yaw, -sin yaw).
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // How fast each of back, aside and up changes along the path: the heading.
  const backRate = -2 * (1 - k) * START.back + 2 * (1 - 2 * k) * BEND.back;
  const asideRate = (-2 * (1 - k) * START.side + 2 * (1 - 2 * k) * BEND.side) * side;
  const upRate = -2 * (1 - k) * START.up + 2 * (1 - 2 * k) * BEND.up;
  const rate = Math.hypot(backRate, asideRate, upRate) || 1;
  const hx = (sin * backRate + cos * asideRate) / rate;
  const hy = upRate / rate;
  const hz = (cos * backRate - sin * asideRate) / rate;
  if (k >= 1) {
    // Landed: squashed flat, then a bounce or two back to its own shape.
    const since = t - FALL_SEC;
    const bounce = since >= SETTLE_SEC ? 0 : Math.exp(-7 * since) * Math.cos(15 * since);
    return { t, x: 0, y: 0, z: 0, falling: false, hx, hy, hz, speed: 0, dive: 0, twirl: 0, upright: 1, tall: 1 - 0.42 * bounce, wide: 1 + 0.26 * bounce };
  }
  const a = (1 - k) * (1 - k);
  const b = 2 * k * (1 - k);
  const back = a * START.back + b * BEND.back;
  const aside = (a * START.side + b * BEND.side) * side;
  // Flat on the air like a skydiver, the head a little lower the steeper it goes; onto its feet over the last stretch.
  const steep = Math.atan2(-hy, Math.hypot(hx, hz));
  const upright = smooth((t - (FALL_SEC - UPRIGHT_SEC)) / UPRIGHT_SEC);
  return {
    t,
    x: sin * back + cos * aside,
    y: a * START.up + b * BEND.up,
    z: cos * back - sin * aside,
    falling: true,
    hx,
    hy,
    hz,
    speed: rate / FALL_SEC,
    dive: (1.3 + steep * 0.16) * (1 - upright),
    // One roll on the way down, just out from under the clouds.
    twirl: Math.PI * 2 * smooth((k - 0.55) / 0.15),
    upright,
    tall: 1.1 - 0.1 * upright,
    wide: 0.95 + 0.05 * upright,
  };
}

const lean = new THREE.Quaternion();
const roll = new THREE.Quaternion();
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const middle = new THREE.Vector3();

/**
 * Puts an arriving avatar where its pose says: facing the way it flies, leaning
 * into the dive round the middle of its body (not its feet), squashed on
 * landing. `x, y, z` is where it will stand, `r` the way it will face.
 */
export function placeArriving(root: THREE.Object3D, pose: ArrivalPose, x: number, y: number, z: number, r: number): void {
  // Forward is (-sin r, -cos r): in the air, the way it is heading over the ground.
  let facing = r;
  if (pose.falling && Math.hypot(pose.hx, pose.hz) > 0.01) {
    const turn = Math.atan2(-pose.hx, -pose.hz) - r;
    facing = r + Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - pose.upright);
  }
  root.quaternion.setFromAxisAngle(AXIS_Y, facing);
  root.quaternion.multiply(lean.setFromAxisAngle(AXIS_X, -pose.dive));
  root.quaternion.multiply(roll.setFromAxisAngle(AXIS_Y, pose.twirl));
  root.scale.set(pose.wide, pose.tall, pose.wide);
  // The middle of the (stretched) body stays on the path, whichever way up the avatar is.
  const height = BODY_CENTER * pose.tall;
  middle.set(0, height, 0).applyQuaternion(root.quaternion);
  root.position.set(x + pose.x - middle.x, y + pose.y + height - middle.y, z + pose.z - middle.z);
}

/** Back on its feet for good, facing `r`. */
export function placeArrived(root: THREE.Object3D, r: number): void {
  root.rotation.set(0, r, 0);
  root.scale.set(1, 1, 1);
}

/** How much of the picture is cloud for a camera this high over the landing spot: 0 clear, 1 inside the deck. */
export function cloudiness(height: number): number {
  return smooth((CLOUDS.high + 70 - height) / 90) * (1 - smooth((CLOUDS.low + 20 - height) / 90));
}

/** How much wider the camera's angle is during the dive (degrees): speed shows at the edges of the picture. */
export function arrivalFov(pose: ArrivalPose): number {
  return 14 * smooth(pose.t / 0.6) * (1 - smooth((pose.t - (FALL_SEC - 0.7)) / 1.1));
}

/** The way the falling camera looks: almost level at first, then tipped down into the dive (a unit vector). */
function diveLook(pose: ArrivalPose): { x: number; y: number; z: number } {
  const flat = Math.hypot(pose.hx, pose.hz) || 1;
  const into = Math.min(0.85, Math.atan2(-pose.hy, flat) * 0.72 + 0.05);
  const down = FIRST_LOOK.down + (into - FIRST_LOOK.down) * smooth(pose.t / FIRST_LOOK.sec);
  return { x: (pose.hx / flat) * Math.cos(down), y: -Math.sin(down), z: (pose.hz / flat) * Math.cos(down) };
}

/**
 * Somebody falling beside the visitor: where they are, as an offset from the
 * visitor (m, in the world). `pose` is the visitor's own dive, `slot` their
 * place beside it, `since` how long they have been there: they slide in from
 * behind the camera, over one shoulder. `apart` is where they will stand, seen
 * from where the visitor will: over the last stretch they go there, so that
 * each lands on their own spot. `clock` (any running seconds) lets them drift a
 * little, as nobody falls quite still.
 */
export function besidePlace(pose: ArrivalPose, slot: number, since: number, apart: { x: number; y: number; z: number }, clock = pose.t): { x: number; y: number; z: number } {
  const seat = BESIDE_SLOTS[Math.max(0, Math.min(BESIDE_SLOTS.length - 1, slot))];
  const side = seat.aside < 0 ? -1 : 1;
  const k = 1 - clamp01(since / BESIDE_IN_SEC);
  const far = k * k * k;
  const aside = seat.aside + side * 8 * far + Math.sin(clock * 1.7 + slot * 2.1) * 0.22;
  const ahead = seat.ahead + (-CHASE.back - 5 - seat.ahead) * far + Math.sin(clock * 1.1 + slot * 1.3) * 0.3;
  const up = seat.up + 4.5 * far + Math.sin(clock * 2.3 + slot * 0.7) * 0.16;
  // The camera's own directions: its view, its right (level) and its up.
  const look = diveLook(pose);
  const flat = Math.hypot(look.x, look.z) || 1;
  const rightX = -look.z / flat;
  const rightZ = look.x / flat;
  const x = rightX * aside + look.x * ahead + -rightZ * look.y * up;
  const y = look.y * ahead + (rightZ * look.x - rightX * look.z) * up;
  const z = rightZ * aside + look.z * ahead + rightX * look.y * up;
  const own = smooth((pose.t - (FALL_SEC - BESIDE_OUT_SEC)) / (BESIDE_OUT_SEC - 0.1));
  return { x: x + (apart.x - x) * own, y: y + (apart.y - y) * own, z: z + (apart.z - z) * own };
}

/**
 * The view of the visitor's own arrival: the camera falls with them, a few
 * steps behind and over them. At first it looks almost level (the sky, the
 * horizon and the sea of cloud under them), then it tips down into the dive
 * and looks the way they go. `position` and `target` come in as the usual view
 * from behind the visitor on the ground and are changed in place: once they
 * have landed the falling camera turns into that usual view. `clock` (any
 * running seconds) drives the wind's shake.
 */
export function arrivalView(pose: ArrivalPose, land: { x: number; y: number; z: number }, position: THREE.Vector3, target: THREE.Vector3, clock = pose.t): void {
  const rest = smooth((pose.t - FALL_SEC) / (SETTLE_SEC * 0.85));
  const bodyX = land.x + pose.x;
  const bodyY = land.y + pose.y + BODY_CENTER;
  const bodyZ = land.z + pose.z;
  const { x: lookX, y: lookY, z: lookZ } = diveLook(pose);
  // The wind shakes the camera a little all the way down; the landing shakes it hard, for a moment.
  const since = pose.t - FALL_SEC;
  const shake = pose.falling ? 0.05 : 0.4 * Math.exp(-6.5 * since);
  const wave = pose.falling ? clock : since;
  const chaseX = bodyX - lookX * CHASE.back + Math.sin(wave * 61) * shake * 0.5;
  const chaseY = bodyY - lookY * CHASE.back + CHASE.lift + Math.sin(wave * 47 + 1) * shake;
  const chaseZ = bodyZ - lookZ * CHASE.back + Math.sin(wave * 53 + 2) * shake * 0.5;
  position.set(chaseX + (position.x - chaseX) * rest, Math.max(land.y + 1.2, chaseY + (position.y - chaseY) * rest), chaseZ + (position.z - chaseZ) * rest);
  const aheadX = bodyX + lookX * CHASE.ahead;
  const aheadY = bodyY + lookY * CHASE.ahead + CHASE.lift;
  const aheadZ = bodyZ + lookZ * CHASE.ahead;
  target.set(aheadX + (target.x - aheadX) * rest, aheadY + (target.y - aheadY) * rest, aheadZ + (target.z - aheadZ) * rest);
}

// ------------------------------------------------------------------ the light

type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; r: number; g: number; b: number; size: number; drag: number; fall: number };
type Spot = { x: number; y: number; z: number };
type Comet = {
  id: number;
  t: number;
  /** Where it comes down, moving toward `aim` (the server may say so only once the dive is on). */
  land: Spot;
  aim: Spot;
  yaw: number;
  side: number;
  tint: THREE.Color;
  /** The visitor's own dive, which the camera falls with; otherwise a newcomer seen from the ground. */
  chase: boolean;
  /** Waiting inside the clouds until released. */
  hold: boolean;
  /** Falling beside somebody's own dive (their id), in this place of the formation since `since` seconds; null: not. */
  beside: number | null;
  slot: number;
  since: number;
  lastX: number;
  lastY: number;
  lastZ: number;
  /** Sparks owed (a fraction carried from frame to frame). */
  owed: number;
  landed: boolean;
  ring: THREE.Mesh;
};

export type LaunchOptions = {
  /** Seconds into the fall it starts at. */
  from?: number;
  /** The visitor's own dive from over the clouds, which the camera falls with (otherwise: a newcomer seen from the ground, on the lower way down). */
  chase?: boolean;
  /** It waits inside the clouds (at HOLD_SEC) until `release`. */
  hold?: boolean;
  /**
   * The visitor's own dive (its id) is on: this one falls beside it, where the falling camera sees it, and lands when
   * it does. With no room beside it, or too late in that dive, they come down the usual way instead.
   */
  beside?: number;
};

export type Comets = {
  /** In the scene once; holds the light of every arrival going on. */
  readonly object: THREE.Object3D;
  /** Somebody starts coming down to `land`. `tint` colors the tail (the color of their jacket). */
  launch: (id: number, land: Spot, yaw: number, side: number, tint: THREE.ColorRepresentation, options?: LaunchOptions) => void;
  /** Where somebody arriving is now, or null when they are not arriving (any more). */
  pose: (id: number) => ArrivalPose | null;
  /** Where they come down, as it is now (it glides to a spot given later), or null. */
  at: (id: number) => Spot | null;
  /** Whether the camera falls with this one. */
  chased: (id: number) => boolean;
  /** Whether this one falls beside the visitor's own dive. */
  beside: (id: number) => boolean;
  /** How many fall beside this dive. */
  together: (id: number) => number;
  /** The landing spot is known (or has changed): the dive bends toward it. */
  aim: (id: number, land: Spot) => void;
  /** The wait inside the clouds is over. */
  release: (id: number) => void;
  /** The same arrival under another id (the visitor's own, once the server has given them one). */
  rename: (from: number, to: number) => void;
  /** They left, or were moved, before they had landed. */
  cancel: (id: number) => void;
  /** A puff of sparks around somebody on the ground: they are in their own clothes now. */
  puff: (x: number, y: number, z: number, tint: THREE.ColorRepresentation) => void;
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
  /** The big glows drawn after the sparks (a comet's head, a landing's flash): the sparks leave room for this many. */
  const HEADS = 16;
  const heads: Array<{ x: number; y: number; z: number; r: number; g: number; b: number; size: number; solid: number }> = [];
  /** Running seconds: what those falling beside the visitor drift by. */
  let clock = 0;
  /** On the visitor's own way down (from over the clouds), not the lower one everybody on the ground watches. */
  const diving = (comet: Comet) => comet.chase || comet.beside !== null;
  const flashes: Array<{ x: number; y: number; z: number; age: number; color: THREE.Color }> = [];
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
    if (sparks.length >= max - HEADS) return;
    sparks.push({ x, y, z, vx, vy, vz, age: 0, life, r: color.r, g: color.g, b: color.b, size, drag, fall });
  };

  const land = (comet: Comet) => {
    comet.landed = true;
    comet.land = { ...comet.aim };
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
    comet.ring.position.set(x, y + 0.08, z);
    comet.ring.visible = true;
    events.onLand?.(comet.id);
  };

  const drop = (comet: Comet) => {
    comets.delete(comet.id);
    comet.ring.removeFromParent();
    (comet.ring.material as THREE.Material).dispose();
  };

  /** The tail as everybody on the ground sees it: sparks left all along the stretch covered since the last frame, so it has no gaps however fast it goes. */
  const trail = (comet: Comet, x: number, y: number, z: number, dt: number) => {
    const dx = x - comet.lastX;
    const dy = y - comet.lastY;
    const dz = z - comet.lastZ;
    const length = Math.hypot(dx, dy, dz);
    const speed = length / Math.max(dt, 0.001);
    const steps = Math.min(coarse ? 14 : 24, Math.max(1, Math.ceil((length / 1.6) * share)));
    for (let step = 0; step < steps; step++) {
      const f = (step + random()) / steps;
      const px = comet.lastX + dx * f;
      const py = comet.lastY + dy * f;
      const pz = comet.lastZ + dz * f;
      // The bright core of the tail, and the colored dust that spreads from it.
      spark(px, py, pz, (dx / (length || 1)) * speed * 0.1, (dy / (length || 1)) * speed * 0.1, (dz / (length || 1)) * speed * 0.1, 0.5 + random() * 0.3, WHITE, 2.6, 1.5, 0);
      spark(px, py, pz, (random() - 0.5) * 4.2, (random() - 0.5) * 4.2, (random() - 0.5) * 4.2, 0.9 + random() * 0.7, step % 2 ? comet.tint : GOLD, 1.6 + random() * 0.9, 0.8, 1.5);
    }
  };

  /**
   * The tail as the camera falling with it sees it: light streaming back off
   * the diver (it falls behind them, toward the camera, and dies before it gets
   * there), and specks of the air rushing by. `moved` is how fast the diver
   * really went this frame (nothing while it waits in the clouds: the light
   * streams all the same). `own`: the visitor's own dive; somebody beside them
   * has a thinner tail, and the air rushes by once for all of them.
   */
  const stream = (comet: Comet, pose: ArrivalPose, x: number, y: number, z: number, moved: number, dt: number, own: boolean) => {
    comet.owed += (own ? (coarse ? 260 : 480) : coarse ? 80 : 150) * share * dt;
    // Flying straight on while the dive bends upward, the light drops away under the diver, where it shows. Waiting in
    // the clouds the dive does not bend: the light drops all the same, instead of coming straight at the camera.
    const sag = DIVE_LIFT * (1 - Math.min(1, moved / (pose.speed || 1)));
    while (comet.owed >= 1) {
      comet.owed -= 1;
      const behind = moved - (7 + random() * 15);
      const wide = 2.6;
      const color = random() < 0.34 ? WHITE : random() < 0.5 ? GOLD : comet.tint;
      spark(
        x + (random() - 0.5) * 0.5,
        y + (random() - 0.5) * 0.5,
        z + (random() - 0.5) * 0.5,
        pose.hx * behind + (random() - 0.5) * wide,
        pose.hy * behind + (random() - 0.5) * wide,
        pose.hz * behind + (random() - 0.5) * wide,
        0.28 + random() * 0.36,
        color,
        0.16 + random() * 0.26,
        0,
        sag,
      );
      if (own && random() < 0.16) {
        // The air: still, so it rushes by as fast as the dive goes. Well off the line of the dive, so none of it hits the camera.
        const ahead = 40 + random() * 60;
        const angle = random() * Math.PI * 2;
        const out = 5 + random() * 16;
        // Two directions across the heading.
        const flat = Math.hypot(pose.hx, pose.hz) || 1;
        const ax = -pose.hz / flat;
        const az = pose.hx / flat;
        const bx = pose.hy * az;
        const by = pose.hz * ax - pose.hx * az;
        const bz = -pose.hy * ax;
        const rush = moved - pose.speed;
        spark(
          x + pose.hx * ahead + (ax * Math.cos(angle) + bx * Math.sin(angle)) * out,
          y + pose.hy * ahead + by * Math.sin(angle) * out,
          z + pose.hz * ahead + (az * Math.cos(angle) + bz * Math.sin(angle)) * out,
          pose.hx * rush,
          pose.hy * rush,
          pose.hz * rush,
          0.5 + random() * 0.2,
          random() < 0.5 ? WHITE : GOLD,
          0.1 + random() * 0.12,
          0,
          0,
        );
      }
    }
  };

  return {
    object: group,
    get count() {
      return comets.size;
    },
    launch(id, landAt, yaw, side, tint, options = {}) {
      const old = comets.get(id);
      if (old) drop(old);
      // Beside the visitor's own dive, when it is on, early enough, and there is room: on its path, at its time.
      const own = options.beside === undefined ? undefined : comets.get(options.beside);
      let slot = -1;
      if (own && own.chase && own.t <= FALL_SEC - BESIDE_LATEST) {
        const taken = new Set<number>();
        for (const other of comets.values()) if (other.beside === own.id) taken.add(other.slot);
        for (let index = 0; index < BESIDE_MAX && slot < 0; index++) if (!taken.has(index)) slot = index;
      }
      const lead = slot >= 0 && own ? own : null;
      if (lead) {
        yaw = lead.yaw;
        side = lead.side;
      }
      const from = lead ? lead.t : Math.max(0, options.from ?? 0);
      const start = arrivalPose(from, yaw, side, options.chase !== true && !lead);
      const ring = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({ color: '#fff1c2', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      ring.renderOrder = 5;
      group.add(ring);
      // A tail in the newcomer's own color, kept bright enough to read as light.
      const color = new THREE.Color(tint).lerp(WHITE, 0.25);
      comets.set(id, {
        id,
        t: from,
        land: { ...landAt },
        aim: { ...landAt },
        yaw,
        side,
        tint: color,
        chase: options.chase === true,
        hold: options.hold === true,
        beside: lead ? lead.id : null,
        slot,
        since: 0,
        lastX: landAt.x + start.x,
        lastY: landAt.y + start.y + BODY_CENTER,
        lastZ: landAt.z + start.z,
        owed: 0,
        landed: false,
        ring,
      });
      points.visible = true;
    },
    pose(id) {
      const comet = comets.get(id);
      return comet ? arrivalPose(comet.t, comet.yaw, comet.side, !diving(comet)) : null;
    },
    at(id) {
      return comets.get(id)?.land ?? null;
    },
    chased(id) {
      return comets.get(id)?.chase === true;
    },
    beside(id) {
      const comet = comets.get(id);
      return !!comet && comet.beside !== null && comets.has(comet.beside);
    },
    together(id) {
      let count = 0;
      for (const comet of comets.values()) if (comet.beside === id) count += 1;
      return count;
    },
    aim(id, landAt) {
      const comet = comets.get(id);
      if (comet) comet.aim = { ...landAt };
    },
    release(id) {
      const comet = comets.get(id);
      if (comet) comet.hold = false;
    },
    rename(from, to) {
      const comet = comets.get(from);
      if (!comet || from === to) return;
      const old = comets.get(to);
      if (old) drop(old);
      comets.delete(from);
      comet.id = to;
      comets.set(to, comet);
      for (const other of comets.values()) if (other.beside === from) other.beside = to;
    },
    cancel(id) {
      const comet = comets.get(id);
      if (comet) drop(comet);
    },
    puff(x, y, z, tint) {
      const color = new THREE.Color(tint).lerp(WHITE, 0.25);
      for (let index = 0; index < Math.round((coarse ? 22 : 36) * share); index++) {
        const angle = random() * Math.PI * 2;
        const out = 1.2 + random() * 2.6;
        spark(x + Math.cos(angle) * 0.3, y + 0.25 + random() * 0.9, z + Math.sin(angle) * 0.3, Math.cos(angle) * out, 0.8 + random() * 3.2, Math.sin(angle) * out, 0.45 + random() * 0.45, index % 3 ? color : WHITE, 0.28 + random() * 0.3, 2.6, 2.5);
      }
      flashes.push({ x, y: y + 0.6, z, age: 0, color });
      points.visible = true;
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
        if (heads.length < HEADS) heads.push({ x, y, z, r: color.r * bright, g: color.g * bright, b: color.b * bright, size, solid });
      };
      clock += dt;
      // Whoever falls beside a dive comes after it: they are placed by where it is now.
      const all = [...comets.values()].sort((a, b) => Number(a.beside !== null) - Number(b.beside !== null));
      for (const comet of all) {
        const lead = comet.beside === null ? undefined : comets.get(comet.beside);
        if (lead) {
          comet.t = lead.t;
          comet.since += dt;
        } else {
          // The way down runs at the dive's pace; the landing after it on the wall clock.
          const step = comet.t < FALL_SEC ? dt * divePace.rate : dt;
          comet.t = comet.hold ? Math.min(HOLD_SEC, comet.t + step) : comet.t + step;
        }
        const pose = arrivalPose(comet.t, comet.yaw, comet.side, !diving(comet));
        if (lead) {
          // In their place beside the dive; their path, like its own, is counted back from where it ends.
          const place = besidePlace(pose, comet.slot, comet.since, { x: comet.aim.x - lead.land.x, y: comet.aim.y - lead.land.y, z: comet.aim.z - lead.land.z }, clock);
          comet.land.x = lead.land.x + place.x;
          comet.land.y = lead.land.y + place.y;
          comet.land.z = lead.land.z + place.z;
        } else {
          // Toward where it is to come down: high up, a few steps either way do not show.
          const glide = Math.min(1, dt * 4);
          comet.land.x += (comet.aim.x - comet.land.x) * glide;
          comet.land.y += (comet.aim.y - comet.land.y) * glide;
          comet.land.z += (comet.aim.z - comet.land.z) * glide;
        }
        if (pose.falling) {
          const x = comet.land.x + pose.x;
          const y = comet.land.y + pose.y + BODY_CENTER;
          const z = comet.land.z + pose.z;
          const near = clamp01(pose.t / FALL_SEC);
          if (diving(comet)) {
            const moved = Math.hypot(x - comet.lastX, y - comet.lastY, z - comet.lastZ) / Math.max(dt, 0.001);
            stream(comet, pose, x, y, z, Math.min(moved, pose.speed * 1.5), dt, comet.chase);
            // The head: a glow around the diver, small enough for them to show inside it. Somebody sliding in beside
            // the visitor is brighter for that moment, so that they are noticed.
            const fresh = comet.chase ? 0 : 1 - clamp01(comet.since / BESIDE_IN_SEC);
            head(x, y, z, WHITE, 0.4, 1.15, 0.1);
            head(x, y, z, comet.tint, 0.5 + 0.5 * fresh, 2.6 + 3 * fresh, 0.1 + 0.2 * fresh);
          } else {
            trail(comet, x, y, z, dt);
            // The head: a wide glow, smaller as it nears the ground so the newcomer shows inside it.
            head(x, y, z, WHITE, 1.3, 12 - near * near * 8.5, 0.85);
            head(x, y, z, comet.tint, 0.95, 24 - near * 17, 0.3);
          }
          comet.lastX = x;
          comet.lastY = y;
          comet.lastZ = z;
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
      // Somebody getting dressed: a small flash.
      for (let index = flashes.length - 1; index >= 0; index--) {
        const flash = flashes[index];
        flash.age += dt;
        if (flash.age >= 0.28) flashes.splice(index, 1);
        else head(flash.x, flash.y, flash.z, flash.color, 1.1 * (1 - flash.age / 0.28), 2.4 + flash.age * 9, 0.55 * (1 - flash.age / 0.28));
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
      const busy = comets.size > 0 || total > 0 || flashes.length > 0;
      if (!busy) points.visible = false;
      return busy;
    },
  };
}
