// Christmas on the square, the way Gwanghwamun dresses for it (late November to
// the first week of January, Seoul's calendar): a tall golden tree of lights in
// front of King Sejong with a star on top, a market of red-roofed stalls fanned
// out south of it under strings of big warm bulbs, the square's trees wrapped
// in lights, a blue tree of lights by the Sejong Center, wreaths on the lamps,
// a "Merry Christmas" arch and inflatable Santas. The rest of the year the big
// tree is a broad zelkova and none of the rest is up.

import * as THREE from 'three';
import { addFair } from './winterFair.ts';
import { FAIR_SIGNS, PARK_SHOPS, MARKET_RAYS, MARKET_STALLS, SPOT_BY_ID, STALL, TREES, TREE_PLANTER, mulberry32, type TreeKind } from '../../shared/map.ts';
import { Batch, trs } from './batch.ts';
import type { Animated } from './scenery.ts';
import { BUILDINGS } from './city.ts';
import { SQUARE_LAMPS } from './square.ts';
import { dotTexture } from './textures.ts';

const CONE = new THREE.ConeGeometry(1, 1, 18, 1, true);
const BALL = new THREE.SphereGeometry(1, 10, 7);
/** Small things (ornaments) need few faces. */
const BEAD = new THREE.SphereGeometry(1, 6, 4);
const TRUNK = new THREE.CylinderGeometry(1, 1, 1, 10);
const TORUS = new THREE.TorusGeometry(1, 0.12, 4, 14);
const BOX = new THREE.BoxGeometry(1, 1, 1);

export type Christmas = Animated & {
  readonly christmas: boolean;
  setNight: (night: number) => void;
  /** Drawing-buffer height, so the bulbs keep their size on any screen. */
  setViewport: (height: number) => void;
};

/** Many small lights in one draw: each has a color, a size and a twinkle of its own. */
class Bulbs {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly sizes: number[] = [];
  private readonly phases: number[] = [];
  private readonly random = mulberry32(2512);
  readonly uniforms = { time: { value: 0 }, bright: { value: 1 }, scale: { value: 1600 } };

  add(x: number, y: number, z: number, color: THREE.Color, size: number, twinkle = 1): void {
    this.positions.push(x, y, z);
    this.colors.push(color.r, color.g, color.b);
    this.sizes.push(size);
    this.phases.push(twinkle ? this.random() * Math.PI * 2 : -1);
  }

  build(name: string): THREE.Points {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('size', new THREE.Float32BufferAttribute(this.sizes, 1));
    geometry.setAttribute('phase', new THREE.Float32BufferAttribute(this.phases, 1));
    const points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexColors: true,
        vertexShader: /* glsl */ `
          attribute float size;
          attribute float phase;
          uniform float time; uniform float scale;
          varying vec3 vColor; varying float vTwinkle;
          void main() {
            vColor = color;
            vTwinkle = phase < 0.0 ? 1.0 : 0.6 + 0.4 * sin(time * 2.4 + phase);
            vec4 view = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = clamp(scale * size / -view.z, 1.5, 28.0);
            gl_Position = projectionMatrix * view;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float bright; varying vec3 vColor; varying float vTwinkle;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float core = smoothstep(0.5, 0.05, d);
            gl_FragColor = vec4(vColor * (0.55 + 0.9 * bright) * vTwinkle, core * (0.55 + 0.45 * bright));
          }
        `,
      }),
    );
    points.frustumCulled = false;
    points.name = name;
    return points;
  }
}

const GOLD = new THREE.Color('#ffc65a');
const WARM = new THREE.Color('#ffe2a8');
const BLUE = new THREE.Color('#8fc4ff');
const WHITE = new THREE.Color('#f4f8ff');

const TREE_HEIGHT = 15 - TREE_PLANTER.h - 2.2; // including the star
const KYOBO_ROOF = BUILDINGS.find((building) => building.id === 'kyobo')?.h ?? 87;

/** Crown of each kind of square tree, for wrapping it in lights: center height, radius, flattening. */
const CROWNS: Record<TreeKind, { y: number; r: number; flat: number }> = {
  pine: { y: 5.2, r: 2.3, flat: 0.45 },
  cherry: { y: 3.7, r: 2.2, flat: 0.75 },
  zelkova: { y: 4.9, r: 2.9, flat: 0.78 },
  ginkgo: { y: 5.6, r: 1.9, flat: 1.3 },
  willow: { y: 4.4, r: 2.5, flat: 0.6 },
};

function addStall(batch: Batch, bulbs: Bulbs, x: number, z: number, turn: number, index: number): void {
  // Long side along the ray; the counter opens to one side.
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const at = (u: number, v: number): [number, number] => [x + u * cos + v * sin, z - u * sin + v * cos];
  const { width, length } = STALL;
  batch.box('flat', x, 1.05, z, width, 2.1, length, '#f3e6cf', { rotY: turn });
  // Counter and its goods.
  const [cx, cz] = at(width / 2 + STALL.counter / 2, 0);
  batch.box('flat', cx, 0.5, cz, STALL.counter, 1, length - 0.4, '#8b5a3c', { rotY: turn });
  const goods = ['#d94a3d', '#f2c14e', '#3f9b8a', '#fdfbf5', '#7b5bb0'];
  for (let k = -1; k <= 1; k++) {
    const [gx, gz] = at(width / 2 + 0.25, k * 1.05);
    batch.box('flat', gx, 1.08, gz, 0.36, 0.18, 0.5, goods[(index + k + 5) % goods.length], { rotY: turn });
  }
  // A dark opening behind the counter.
  const [ox, oz] = at(width / 2 + 0.005, 0);
  batch.box('flat', ox, 1.35, oz, 0.02, 1.2, length - 0.8, '#5a3a2c', { rotY: turn });
  // Illuminated back wall, striped fascia, posts and miniature wrapped parcels.
  for (const side of [-1, 1]) {
    const [px,pz] = at(width/2+.04,side*1.55);
    batch.box('flat',px,1.2,pz,.14,2.23,.16,'#8d1d22',{rotY:turn});
  }
  for (let k=-5;k<=5;k++) {
    const [px,pz] = at(width/2+.13,k*.3);
    batch.box('flat',px,1.94,pz,.34,.21,.3,k%2?'#ad1b28':'#fff2d5',{rotY:turn});
    batch.box('glow',px,1.8,pz,.07,.045,.28,'#ffcb73',{rotY:turn});
    if(k%3===0) continue;
    const [gx,gz]=at(width/2+.13,k*.26);
    batch.box('flat',gx,1.22,gz,.19,.39,.19,goods[(index+k+10)%5],{rotY:turn});
    batch.box('glow',gx,1.22,gz,.2,.4,.035,'#ffd689',{rotY:turn});
  }
  // Red roof, a steep A over the long side, with a cream ridge.
  for (const side of [-1, 1]) {
    const [rx, rz] = at(side * (width / 4 + 0.1), 0);
    batch.add('flat', BOX, new THREE.Matrix4().compose(new THREE.Vector3(rx, 2.75, rz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, -side * 0.72, 'YXZ')), new THREE.Vector3(width * 0.72, 0.14, length + 0.5)), '#c8312c');
  }
  batch.box('flat', x, 3.48, z, 0.18, 0.18, length + 0.6, '#f7efe0', { rotY: turn });
  // Timber gables and gold clock medallions on both ends.
  for(const side of [-1,1]) {
    const [gx,gz]=at(0,side*(length/2+.01));
    const gable=new THREE.CylinderGeometry(1,1,1,3);
    const orientation=new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,turn,0,'YXZ'));
    batch.add('flat',gable,new THREE.Matrix4().compose(new THREE.Vector3(gx,2.55,gz),orientation,new THREE.Vector3(1.54,.09,.88)),'#f4ddb0');
    gable.dispose();
    const [mx,mz]=at(0,side*(length/2+.08));
    batch.add('glow',TRUNK,new THREE.Matrix4().compose(new THREE.Vector3(mx,2.51,mz),orientation,new THREE.Vector3(.29,.06,.29)),'#ffce6b');
    for(const [u,dy,w,h] of [[0,.09,.026,.18],[.068,0,.15,.026]]){
      const [hx,hz]=at(u,side*(length/2+.13));
      batch.box('flat',hx,2.51+dy,hz,w,h,.02,'#521d16',{rotY:turn});
    }
  }
  // A sign over the counter.
  const [sx, sz] = at(width / 2 + 0.06, 0);
  batch.box('flat', sx, 2.25, sz, 0.06, 0.38, 1.7, index % 2 ? '#2f7d55' : '#f7efe0', { rotY: turn });
  // Bulbs along both eaves.
  for (const side of [-1, 1]) {
    for (let u = -length / 2; u <= length / 2 + 0.01; u += 0.55) {
      const [bx, bz] = at(side * (width / 2 + 0.35), u);
      bulbs.add(bx, 2.12, bz, WARM, 0.11);
    }
  }
}

/** A string of bulbs hanging between two points, sagging in the middle. */
function lightString(bulbs: Bulbs, from: THREE.Vector3, to: THREE.Vector3, sag: number, spacing: number, color: THREE.Color, size: number): void {
  const count = Math.max(2, Math.round(from.distanceTo(to) / spacing));
  for (let index = 0; index <= count; index++) {
    const t = index / count;
    const point = from.clone().lerp(to, t);
    point.y -= Math.sin(t * Math.PI) * sag;
    bulbs.add(point.x, point.y, point.z, color, size, index % 3 === 0 ? 1 : 0);
  }
}

/** An inflatable Santa 9 m tall at the origin, facing north (-z); scale and place the group. */
function santaBalloon(materials: { flat: THREE.Material; glow: THREE.Material }): THREE.Group {
  const batch = new Batch();
  const put = (geometry: THREE.BufferGeometry, u: number, y: number, v: number, sx: number, sy: number, sz: number, color: string, rx = 0, rz = 0) => {
    batch.add('flat', geometry, trs(u, y, v, rx, 0, rz, sx, sy, sz), color);
  };
  put(TRUNK, 0, 0.25, 0, 2.4, 0.5, 2.4, '#2a2a30');
  put(BALL, 0, 3, 0, 2.5, 2.9, 2.3, '#d42a2a');
  put(TRUNK, 0, 2.5, 0, 2.48, 0.5, 2.3, '#26232b');
  put(BOX, 0, 2.5, -2.25, 0.8, 0.55, 0.15, '#f2c14e');
  put(BALL, 0, 3.4, -2.05, 0.35, 1.6, 0.3, '#fbf8f2');
  for (const side of [-1, 1]) {
    put(BALL, side * 2.35, 4.2, -0.2, 0.75, 1.7, 0.75, '#d42a2a', 0, side * 0.9);
    put(BALL, side * 3.25, 5.2, -0.35, 0.5, 0.5, 0.5, '#fbf8f2');
    put(BALL, side * 1, 0.35, -0.4, 0.75, 0.45, 1, '#26232b');
  }
  put(BALL, 0, 6.35, -0.1, 1.45, 1.45, 1.4, '#f4c9a5');
  put(BALL, 0, 5.75, -1.05, 1.25, 1.15, 0.8, '#fbf8f2');
  put(BALL, 0, 6.5, -1.35, 0.25, 0.22, 0.2, '#e07a6e');
  for (const side of [-1, 1]) put(BALL, side * 0.48, 6.85, -1.3, 0.13, 0.17, 0.08, '#2a2326');
  put(TRUNK, 0, 7.45, -0.05, 1.5, 0.45, 1.45, '#fbf8f2');
  put(CONE, 0.35, 8.25, 0.15, 1.3, 1.9, 1.3, '#d42a2a', -0.2, -0.35);
  put(BALL, 1.05, 8.85, 0.5, 0.42, 0.42, 0.42, '#fbf8f2');
  const group = new THREE.Group();
  for (const mesh of batch.build(materials as never)) group.add(mesh);
  group.name = 'santa-balloon';
  return group;
}

export function createChristmas(christmas: boolean): Christmas {
  const spot = SPOT_BY_ID.tree;
  const group = new THREE.Group();
  group.name = christmas ? 'christmas' : 'big-tree';
  const base = TREE_PLANTER.h;
  const flat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const batch = new Batch();
  const random = mulberry32(1225);

  if (!christmas) {
    batch.add('flat', TRUNK, trs(spot.x, base + 1.8, spot.z, 0, 0, 0, 0.45, 3.6, 0.45), '#5a3f2c');
    for (const [x, y, z, s, color] of [[0, 6.4, 0, 3.8, '#6f9a58'], [1.9, 5.4, 1, 2.4, '#7fa863'], [-1.8, 5.7, -0.9, 2.5, '#648f50'], [0.4, 8, -0.3, 2.2, '#77a35c']] as const) {
      batch.add('flat', BALL, trs(spot.x + x, base + y, spot.z + z, 0, 0, 0, s, s * 0.78, s), color);
    }
    for (const mesh of batch.build({ flat, glow } as never)) group.add(mesh);
    return { object: group, christmas, update: () => {}, setNight: () => {}, setViewport: () => {} };
  }

  const bulbs = new Bulbs();
  // ---- The golden tree: a dark cone wrapped in rings of gold bulbs, garlands, ornaments and a star.
  const bottom = base + 1.2;
  const radiusAt = (y: number) => 3.6 * (1 - (y - bottom) / (TREE_HEIGHT - 1.2));
  batch.add('flat', TRUNK, trs(spot.x, base + 0.8, spot.z, 0, 0, 0, 0.5, 1.6, 0.5), '#4a3426');
  batch.add('flat', CONE, trs(spot.x, bottom + (TREE_HEIGHT - 1.2) / 2, spot.z, 0, 0, 0, 3.45, TREE_HEIGHT - 1.2, 3.45), '#2b4a32');
  // Dense rings of gold bulbs, so at night the whole cone reads as a tree of light.
  for (let y = bottom + 0.3; y < base + TREE_HEIGHT - 0.5; y += 0.3) {
    const radius = radiusAt(y) + 0.06;
    const count = Math.max(6, Math.round(radius * 7));
    for (let index = 0; index < count; index++) {
      const angle = (index / count) * Math.PI * 2 + y * 0.7;
      bulbs.add(spot.x + Math.cos(angle) * radius, y, spot.z + Math.sin(angle) * radius, random() < 0.82 ? GOLD : WARM, 0.15);
    }
  }
  // A white spiral of light winding up it.
  for (let k = 0; k < 260; k++) {
    const t = k / 260;
    const y = bottom + 0.4 + t * (TREE_HEIGHT - 2);
    const angle = t * Math.PI * 2 * 5.5;
    const radius = radiusAt(y) + 0.14;
    bulbs.add(spot.x + Math.cos(angle) * radius, y, spot.z + Math.sin(angle) * radius, WHITE, 0.17);
  }
  for (let y = bottom + 1.6; y < base + TREE_HEIGHT - 2; y += 2.6) {
    const radius = radiusAt(y) + 0.12;
    batch.add('glow', TORUS, trs(spot.x, y, spot.z, Math.PI / 2, 0, 0, radius, radius, 1), '#e6b54a');
  }
  for (let index = 0; index < 90; index++) {
    const y = bottom + 0.8 + random() * (TREE_HEIGHT - 4);
    const radius = radiusAt(y) + 0.18;
    const angle = random() * Math.PI * 2;
    batch.add('flat', BEAD, trs(spot.x + Math.cos(angle) * radius, y, spot.z + Math.sin(angle) * radius, 0, 0, 0, 0.3, 0.3, 0.3), random() < 0.5 ? '#c8202e' : '#e8c060');
  }
  const top = base + TREE_HEIGHT + 0.8;
  batch.add('glow', new THREE.OctahedronGeometry(1, 0), trs(spot.x, top, spot.z, 0, 0.4, 0, 1, 1.4, 0.35), '#fff2b0');
  batch.add('glow', new THREE.OctahedronGeometry(1, 0), trs(spot.x, top, spot.z, 0, 0.4, Math.PI / 4, 0.75, 1.1, 0.3), '#ffe27a');
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * Math.PI * 2 + 0.3;
    const r = TREE_PLANTER.r - 0.55;
    const size = 0.42 + random() * 0.25;
    const colors = ['#c8202e', '#2f6bb3', '#e0b443', '#f2f0ea'];
    batch.box('flat', spot.x + Math.cos(angle) * r, base + size / 2, spot.z + Math.sin(angle) * r, size, size, size, colors[index % colors.length], { rotY: angle });
  }

  // ---- The market: red-roofed stalls on rays south of the tree, strings of bulbs from the tree's shoulders to them.
  const spin = addFair(group, batch, glow);
  [...MARKET_STALLS, ...PARK_SHOPS].forEach((stall, index) => addStall(batch, bulbs, stall.x, stall.z, stall.turn, index));
  const shoulder = base + TREE_HEIGHT * 0.55;
  const rays = MARKET_RAYS.map(([degrees]) => degrees);
  const between = rays.slice(1).map((degrees, index) => (degrees + rays[index]) / 2);
  for (const degrees of [...rays, ...between, 70, 120, 160, 200, 240]) {
    const angle = (degrees * Math.PI) / 180;
    const reach = degrees > 60 ? 15 : 24;
    const from = new THREE.Vector3(spot.x + Math.sin(angle) * 2.4, shoulder, spot.z + Math.cos(angle) * 2.4);
    const to = new THREE.Vector3(spot.x + Math.sin(angle) * reach, 3.6, spot.z + Math.cos(angle) * reach);
    lightString(bulbs, from, to, 1.2, 0.55, WARM, 0.2);
  }
  // Strings across the walks between the rays, low and big, like a market street.
  for (let r = 12; r <= 22; r += 5) {
    for (const [a, b] of rays.slice(1).map((degrees, index) => [rays[index], degrees])) {
      const from = new THREE.Vector3(spot.x + Math.sin((a * Math.PI) / 180) * r, 3.4, spot.z + Math.cos((a * Math.PI) / 180) * r);
      const to = new THREE.Vector3(spot.x + Math.sin((b * Math.PI) / 180) * r, 3.4, spot.z + Math.cos((b * Math.PI) / 180) * r);
      lightString(bulbs, from, to, 0.6, 0.9, WARM, 0.24);
    }
  }

  // ---- "Merry Christmas" arch over the walk south of the market.
  {
    const z = 432;
    const x0 = -12;
    const x1 = 8;
    for (const x of [x0, x1]) batch.box('flat', x, 3, z, 0.35, 6, 0.35, '#e6e0d4');
    for (let index = 0; index <= 30; index++) {
      const t = index / 30;
      bulbs.add(x0 + (x1 - x0) * t, 6 + Math.sin(t * Math.PI) * 1.6, z, index % 2 ? GOLD : WHITE, 0.2);
    }
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.2), new THREE.MeshBasicMaterial({ map: signTexture(['GWANGHWAMUN MARKET', '시간이 멈춘 산타마을']), transparent: true, side: THREE.DoubleSide, toneMapped: false }));
    plate.position.set((x0 + x1) / 2, 6.3, z);
    group.add(plate);
  }

  for (const {x,z,title,en} of FAIR_SIGNS) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6,1.45),new THREE.MeshBasicMaterial({map:signTexture([title,en]),transparent:true}));
    sign.position.set(x,4.72,z+.14);
    group.add(sign);
    batch.box('flat',x,4.72,z,6.35,1.65,.22,'#8d1326');
    for (const side of [-1,1]) {
      batch.box('flat',x+side*3,2,z,.15,4,.15,'#155445');
      batch.box('glow',x,4.72+side*.79,z+.12,6.35,.05,.06,'#ffdb78');
    }
  }
  // ---- The square's trees wrapped in warm lights (a few in blue), and a blue tree of lights by the Sejong Center.
  for (const tree of TREES) {
    if (tree.x < -40 || tree.x > 52 || tree.z < 96 || tree.z > 620) continue;
    const crown = CROWNS[tree.kind];
    const count = Math.round(22 * tree.scale);
    const color = Math.abs(Math.sin(tree.x * 12.9 + tree.z * 78.2)) < 0.12 ? BLUE : WARM;
    for (let index = 0; index < count; index++) {
      const u = random() * 2 - 1;
      const theta = random() * Math.PI * 2;
      const ring = Math.sqrt(1 - u * u);
      const r = crown.r * tree.scale * 0.92;
      bulbs.add(tree.x + Math.cos(theta) * ring * r, crown.y * tree.scale + u * r * crown.flat, tree.z + Math.sin(theta) * ring * r, color, 0.08);
    }
  }
  {
    const x = -44;
    const z = 348;
    const height = 11;
    batch.add('flat', CONE, trs(x, height / 2 + 0.2, z, 0, 0, 0, 3, height, 3), '#1c2c48');
    for (let y = 0.6; y < height; y += 0.38) {
      const radius = 3.05 * (1 - y / height);
      const count = Math.max(5, Math.round(radius * 5));
      for (let index = 0; index < count; index++) {
        const angle = (index / count) * Math.PI * 2 + y;
        bulbs.add(x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius, random() < 0.85 ? BLUE : WHITE, 0.11);
      }
    }
    batch.add('glow', new THREE.OctahedronGeometry(1, 0), trs(x, height + 0.6, z, 0, 0.4, 0, 0.6, 0.85, 0.25), '#dff0ff');
  }

  // ---- Wreaths with red bows on the square's tall lamps.
  for (const lamp of SQUARE_LAMPS) {
    batch.add('flat', TORUS, trs(lamp.x, 3.2, lamp.z, 0, Math.PI / 2, 0, 0.45, 0.45, 1.6), '#2f6b3f');
    batch.box('flat', lamp.x, 2.85, lamp.z, 0.36, 0.16, 0.12, '#c8202e');
    for (const side of [-1, 1]) batch.box('flat', lamp.x + side * 0.12, 2.62, lamp.z, 0.08, 0.36, 0.06, '#c8202e');
  }

  // ---- Inflatable Santas, swaying in the wind: by the market, beside the gate's forecourt, waving from Kyobo's roof.
  const santas: THREE.Group[] = [];
  for (const [x, y, z, height, turn] of [[-36, 0, 372, 10, -1.75], [21, 0, 46, 8, 2.6], [86, KYOBO_ROOF, 548, 11, Math.PI / 2 - 0.15]] as const) {
    const santa = santaBalloon({ flat, glow });
    santa.position.set(x, y, z);
    santa.rotation.y = turn;
    santa.scale.setScalar(height / 9);
    santa.userData.phase = santas.length * 1.7;
    santas.push(santa);
    group.add(santa);
  }

  for (const mesh of batch.build({ flat, glow } as never)) group.add(mesh);
  group.add(bulbs.build('christmas-lights'));

  // At night a golden glow fills the cone, so it reads as a tree made of light.
  const shellMaterial = new THREE.MeshBasicMaterial({ color: '#ffb23e', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  const shell = new THREE.Mesh(CONE, shellMaterial);
  shell.position.set(spot.x, bottom + (TREE_HEIGHT - 1.2) / 2, spot.z);
  shell.scale.set(3.62, TREE_HEIGHT - 1.2, 3.62);
  shell.renderOrder = 2;
  group.add(shell);

  // At night the tree glows from within, so it reads from across the square.
  const haloMaterial = new THREE.SpriteMaterial({ map: dotTexture('rgba(255,206,120,0.55)', 'rgba(255,180,90,0)', 128), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const halo = new THREE.Sprite(haloMaterial);
  halo.position.set(spot.x, base + TREE_HEIGHT * 0.45, spot.z);
  halo.scale.set(18, 26, 1);
  group.add(halo);

  return {
    object: group,
    christmas,
    update: (time) => {
      spin(time);
      bulbs.uniforms.time.value = time;
      for (const santa of santas) {
        const phase = time * 0.9 + santa.userData.phase;
        santa.rotation.z = Math.sin(phase) * 0.045;
        santa.rotation.x = Math.sin(phase * 0.7 + 1) * 0.03;
      }
    },
    setNight: (night) => {
      bulbs.uniforms.bright.value = night;
      haloMaterial.opacity = night * 0.6;
      shellMaterial.opacity = night * 0.3;
    },
    setViewport: (height) => {
      bulbs.uniforms.scale.value = height;
    },
  };
}

function signTexture(lines: string[]): THREE.CanvasTexture {
  const element = document.createElement('canvas');
  element.width = 1024;
  element.height = 250;
  const context = element.getContext('2d')!;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.shadowColor = 'rgba(255,200,90,0.9)';
  context.shadowBlur = 18;
  context.fillStyle = '#fff3c4';
  context.font = '800 104px system-ui, sans-serif';
  context.fillText(lines[0], 512, 82, 1000);
  context.fillStyle = '#ff6b6b';
  context.font = '700 70px system-ui, sans-serif';
  context.fillText(lines[1] ?? '', 512, 190, 1000);
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
