// What surrounds the walkable map and what moves in it on its own: the dusk
// sky, the hills (Bugaksan behind the palace, Namsan with its tower far to
// the south), the towers around the square, trees, water, drifting petals,
// the avenue's traffic and the glow of the lanterns.

import * as THREE from 'three';
import { FOUNTAIN, GYEONGHOERU_POND, HYANGWON_POND, POND_ISLETS, STREAM, TREES, mulberry32, type TreeKind } from '../../shared/map.ts';
import { Batch, trs } from './batch.ts';
import { lanternSpots } from './palace.ts';
import { dotTexture, windowTextures, type WorldMaterials } from './textures.ts';

export const HORIZON_COLOR = new THREE.Color('#f6cfae');
export const SUN_DIRECTION = new THREE.Vector3(-0.82, 0.24, 0.42).normalize();

export function createSky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      horizon: { value: HORIZON_COLOR.clone() },
      middle: { value: new THREE.Color('#f0a89c') },
      high: { value: new THREE.Color('#8d9fd6') },
      zenith: { value: new THREE.Color('#4b6cb0') },
      sunDirection: { value: SUN_DIRECTION.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 horizon;
      uniform vec3 middle;
      uniform vec3 high;
      uniform vec3 zenith;
      uniform vec3 sunDirection;
      varying vec3 vDirection;
      void main() {
        float h = clamp(vDirection.y, -0.2, 1.0);
        vec3 color = mix(horizon, middle, smoothstep(0.0, 0.16, h));
        color = mix(color, high, smoothstep(0.1, 0.42, h));
        color = mix(color, zenith, smoothstep(0.38, 0.95, h));
        float sun = max(dot(normalize(vDirection), sunDirection), 0.0);
        color += vec3(1.0, 0.62, 0.32) * pow(sun, 6.0) * 0.55;
        color += vec3(1.0, 0.86, 0.62) * pow(sun, 90.0) * 0.9;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1900, 24, 14), material);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}

type Hill = { x: number; z: number; radius: number; height: number; rock: number; seed: number };

const HILLS: Hill[] = [
  // Bugaksan: the pointed granite hill straight behind the palace.
  { x: 20, z: -830, radius: 380, height: 250, rock: 0.5, seed: 3 },
  { x: -250, z: -760, radius: 300, height: 150, rock: 0.2, seed: 5 },
  { x: 320, z: -780, radius: 330, height: 140, rock: 0.2, seed: 7 },
  // Inwangsan, to the west: lower, more bare rock.
  { x: -560, z: -380, radius: 330, height: 200, rock: 0.75, seed: 9 },
  { x: -620, z: 0, radius: 300, height: 110, rock: 0.3, seed: 11 },
  { x: 600, z: -300, radius: 320, height: 100, rock: 0.1, seed: 13 },
  // Namsan, far south beyond the towers.
  { x: 80, z: 1250, radius: 460, height: 170, rock: 0.05, seed: 15 },
];

export function createHills(): THREE.Object3D {
  const group = new THREE.Group();
  group.name = 'hills';
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const green = new THREE.Color('#5d8257');
  const deep = new THREE.Color('#46684a');
  const rock = new THREE.Color('#c2b4a2');
  const color = new THREE.Color();
  for (const hill of HILLS) {
    const random = mulberry32(hill.seed);
    const geometry = new THREE.ConeGeometry(hill.radius, hill.height, 18, 6, true);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const colors: number[] = [];
    const jitter = new Map<string, [number, number, number]>();
    for (let index = 0; index < position.count; index++) {
      const px = position.getX(index);
      const py = position.getY(index);
      const pz = position.getZ(index);
      const t = (py + hill.height / 2) / hill.height; // 0 at the foot, 1 at the top
      // The same offset for vertices that share a spot (the cone's seam), so no cracks open.
      // (| 0 also folds -0 into 0: the cone's seam is sin(2π), a hair below zero.)
      const key = `${Math.round(px * 10) | 0}:${Math.round(py * 10) | 0}:${Math.round(pz * 10) | 0}`;
      let offset = jitter.get(key);
      if (!offset) {
        const amount = hill.radius * 0.1 * (1 - t) + hill.height * 0.05 * t;
        offset = [(random() - 0.5) * amount, (random() - 0.5) * hill.height * 0.12 * (t > 0.95 ? 0.2 : 1), (random() - 0.5) * amount];
        jitter.set(key, offset);
      }
      position.setXYZ(index, px + offset[0], py + offset[1], pz + offset[2]);
      const rocky = Math.max(0, Math.min(1, (t - (1 - hill.rock)) / 0.3 + (random() - 0.5) * 0.3));
      color.copy(deep).lerp(green, t).lerp(rock, rocky);
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const flat = geometry.toNonIndexed();
    flat.computeVertexNormals();
    geometry.dispose();
    const mesh = new THREE.Mesh(flat, material);
    mesh.position.set(hill.x, hill.height / 2 - 6, hill.z);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
  }
  // The tower on Namsan.
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 4.5, 70, 8), new THREE.MeshLambertMaterial({ color: '#d9d6d2' }));
  tower.position.set(80, 170 + 28, 1250);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(9, 7, 9, 10), new THREE.MeshLambertMaterial({ color: '#b9c3d6' }));
  deck.position.set(80, 170 + 52, 1250);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.4, 60, 6), new THREE.MeshLambertMaterial({ color: '#e7e4e0' }));
  mast.position.set(80, 170 + 86, 1250);
  group.add(tower, deck, mast);
  return group;
}

type Tower = { x: number; z: number; w: number; d: number; h: number; color: string };

function cityTowers(): Tower[] {
  const towers: Tower[] = [
    // West of the square: the government complex and the long arts center.
    { x: -84, z: 108, w: 54, d: 44, h: 62, color: '#c9cdd6' },
    { x: -86, z: 202, w: 50, d: 96, h: 24, color: '#e2d6c2' },
    { x: -84, z: 300, w: 46, d: 60, h: 46, color: '#bfc7cf' },
    // East, across the avenue.
    { x: 96, z: 98, w: 44, d: 30, h: 26, color: '#d9d2c6' },
    { x: 98, z: 150, w: 46, d: 56, h: 22, color: '#cdd3d8' },
    { x: 96, z: 222, w: 42, d: 50, h: 58, color: '#b9c4d2' },
    { x: 98, z: 300, w: 46, d: 70, h: 84, color: '#a98a72' },
  ];
  const random = mulberry32(77);
  // A skyline to the south and along both flanks, growing taller with distance.
  for (let index = 0; index < 70; index++) {
    const south = random() < 0.6;
    const x = south ? (random() - 0.5) * 520 : (random() < 0.5 ? -1 : 1) * (150 + random() * 110);
    const z = south ? 390 + random() * 330 : 80 + random() * 330;
    if (south && Math.abs(x - 52) < 20) continue; // the avenue runs on south
    const w = 26 + random() * 30;
    const d = 26 + random() * 30;
    const h = 30 + random() * (south ? 120 : 70) + (south ? (z - 390) * 0.12 : 0);
    const tone = 150 + Math.floor(random() * 70);
    towers.push({ x, z, w, d, h, color: `rgb(${tone},${tone + 6},${tone + 16})` });
  }
  // Low neighbourhoods east and west of the palace (Bukchon, Seochon): small tiled houses read as texture.
  for (let index = 0; index < 90; index++) {
    const side = random() < 0.5 ? -1 : 1;
    towers.push({ x: side * (192 + random() * 46), z: -440 + random() * 420, w: 9 + random() * 8, d: 8 + random() * 8, h: 4 + random() * 5, color: side < 0 ? '#d8cfc0' : '#d2c8b6' });
  }
  return towers;
}

export function createCity(): THREE.Object3D {
  const group = new THREE.Group();
  group.name = 'city';
  const windows = windowTextures(41, 0.3);
  const windowMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map: windows.map, emissive: new THREE.Color('#ffffff'), emissiveMap: windows.glow, emissiveIntensity: 0.85 });
  const flatMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const batch = new Batch();
  for (const tower of cityTowers()) {
    if (tower.h < 12) {
      // A house: plain walls, a dark tiled lid.
      batch.box('flat', tower.x, tower.h / 2, tower.z, tower.w, tower.h, tower.d, tower.color, { skipBottom: true });
      batch.box('flat', tower.x, tower.h + 0.5, tower.z, tower.w + 1.4, 1, tower.d + 1.4, '#565b66');
      continue;
    }
    batch.box('wall', tower.x, tower.h / 2, tower.z, tower.w, tower.h, tower.d, tower.color, { tile: 24, tileV: 48, skipBottom: true });
    batch.box('flat', tower.x, tower.h + 0.4, tower.z, tower.w + 0.6, 0.8, tower.d + 0.6, '#6a6e78');
  }
  const none = flatMaterial as THREE.Material;
  for (const mesh of batch.build({ flat: flatMaterial, wall: windowMaterial, roof: none, stone: none, paving: none, door: none, dancheong: none, glow: none })) group.add(mesh);
  return group;
}

// ---------------------------------------------------------------- trees

const PUFF = new THREE.IcosahedronGeometry(1, 1);
const TRUNK = new THREE.CylinderGeometry(0.75, 1, 1, 6);
const DROOP = new THREE.ConeGeometry(1, 1, 6);

function treeGeometry(kind: TreeKind): THREE.BufferGeometry {
  const batch = new Batch();
  const bark = kind === 'pine' ? '#8a5a44' : kind === 'cherry' ? '#5f4a44' : '#6e5a48';
  switch (kind) {
    case 'pine':
      batch.add('flat', TRUNK, trs(0.15, 2.6, 0, 0, 0, -0.06, 0.28, 5.2, 0.28), bark);
      batch.add('flat', PUFF, trs(0.2, 5.3, 0, 0, 0.3, 0, 2.5, 0.75, 2.2), '#3f6b4a');
      batch.add('flat', PUFF, trs(-0.9, 4.3, 0.5, 0, 1.1, 0, 1.7, 0.55, 1.5), '#47764f');
      batch.add('flat', PUFF, trs(1.1, 6.2, -0.4, 0, 2, 0, 1.6, 0.6, 1.4), '#3a6445');
      break;
    case 'cherry':
      batch.add('flat', TRUNK, trs(0, 1.3, 0, 0, 0, 0, 0.26, 2.6, 0.26), bark);
      batch.add('flat', PUFF, trs(0, 3.6, 0, 0, 0.4, 0, 2.3, 1.7, 2.3), '#f7c6d6');
      batch.add('flat', PUFF, trs(1.4, 3.1, 0.6, 0, 1.3, 0, 1.5, 1.2, 1.5), '#f9d3df');
      batch.add('flat', PUFF, trs(-1.3, 3.2, -0.5, 0, 2.2, 0, 1.6, 1.25, 1.6), '#f3b5c9');
      batch.add('flat', PUFF, trs(0.2, 4.6, -0.3, 0, 0.9, 0, 1.3, 1, 1.3), '#fbdde6');
      break;
    case 'zelkova':
      batch.add('flat', TRUNK, trs(0, 1.6, 0, 0, 0, 0, 0.42, 3.2, 0.42), bark);
      batch.add('flat', PUFF, trs(0, 5, 0, 0, 0.5, 0, 3.1, 2.4, 3.1), '#6f9a58');
      batch.add('flat', PUFF, trs(1.6, 4.2, 0.9, 0, 1.4, 0, 1.9, 1.5, 1.9), '#7fa863');
      batch.add('flat', PUFF, trs(-1.5, 4.4, -0.8, 0, 2.6, 0, 2, 1.6, 2), '#648f50');
      break;
    case 'ginkgo':
      batch.add('flat', TRUNK, trs(0, 2, 0, 0, 0, 0, 0.3, 4, 0.3), bark);
      batch.add('flat', PUFF, trs(0, 5, 0, 0, 0.2, 0, 1.9, 2.6, 1.9), '#a9c45c');
      batch.add('flat', PUFF, trs(0, 7.2, 0, 0, 1.2, 0, 1.25, 1.7, 1.25), '#b8cf66');
      break;
    case 'willow':
      batch.add('flat', TRUNK, trs(0, 1.8, 0, 0, 0, 0.05, 0.34, 3.6, 0.34), bark);
      batch.add('flat', PUFF, trs(0, 4.6, 0, 0, 0.7, 0, 2.6, 1.3, 2.6), '#9cbf6a');
      for (let index = 0; index < 7; index++) {
        const angle = (index / 7) * Math.PI * 2;
        batch.add('flat', DROOP, trs(Math.cos(angle) * 2, 3, Math.sin(angle) * 2, Math.PI, angle, 0, 0.7, 3, 0.7), '#a8c975');
      }
      break;
  }
  return batch.geometry('flat');
}

export function createTrees(): THREE.Object3D {
  const group = new THREE.Group();
  group.name = 'trees';
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const kinds: TreeKind[] = ['pine', 'cherry', 'zelkova', 'ginkgo', 'willow'];
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  const random = mulberry32(404);
  // The pines on the pond's two islets are extra to the map's trees (nobody walks there).
  const extra = POND_ISLETS.flatMap((islet) => [
    { x: islet.x - 1.6, z: islet.z + 0.8, kind: 'pine' as TreeKind, scale: 0.95, turn: 0.4 },
    { x: islet.x + 1.8, z: islet.z - 1, kind: 'pine' as TreeKind, scale: 1.15, turn: 2.2 },
  ]);
  const all = [...TREES, ...extra];
  for (const kind of kinds) {
    const trees = all.filter((tree) => tree.kind === kind);
    if (trees.length === 0) continue;
    const mesh = new THREE.InstancedMesh(treeGeometry(kind), material, trees.length);
    trees.forEach((tree, index) => {
      quaternion.setFromAxisAngle(up, tree.turn);
      matrix.compose(new THREE.Vector3(tree.x, 0, tree.z), quaternion, new THREE.Vector3(tree.scale, tree.scale * (0.92 + random() * 0.2), tree.scale));
      mesh.setMatrixAt(index, matrix);
      const shade = 0.9 + random() * 0.2;
      tint.setRGB(shade, shade, shade * (0.96 + random() * 0.08));
      mesh.setColorAt(index, tint);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}

// ---------------------------------------------------------------- things that move

export type Animated = { object: THREE.Object3D; update: (timeSec: number, dtSec: number, camera: THREE.Camera) => void };

export function createWater(materials: WorldMaterials): Animated {
  const group = new THREE.Group();
  group.name = 'water';
  for (const area of [GYEONGHOERU_POND, HYANGWON_POND, STREAM]) {
    const width = area.x1 - area.x0;
    const depth = area.z1 - area.z0;
    const geometry = new THREE.PlaneGeometry(width, depth);
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let index = 0; index < uv.count; index++) uv.setXY(index, (uv.getX(index) * width) / 9, (uv.getY(index) * depth) / 9);
    const mesh = new THREE.Mesh(geometry, materials.water);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((area.x0 + area.x1) / 2, 0.08, (area.z0 + area.z1) / 2);
    group.add(mesh);
  }
  return {
    object: group,
    update: (timeSec) => {
      materials.waterTexture.offset.set(timeSec * 0.012, timeSec * 0.02);
    },
  };
}

/** The square's ground fountain: rows of jets that rise and fall in turn. */
export function createFountain(): Animated {
  const columns = 7;
  const rows = 5;
  // Thin columns of water, a little wider where they leave the ground.
  const geometry = new THREE.CylinderGeometry(0.03, 0.075, 1, 5, 1, true);
  geometry.translate(0, 0.5, 0);
  const material = new THREE.MeshBasicMaterial({ color: '#dff1ff', transparent: true, opacity: 0.42, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geometry, material, columns * rows);
  mesh.name = 'fountain';
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const update = (timeSec: number) => {
    let index = 0;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        position.set(FOUNTAIN.x0 + 1.5 + (column * (FOUNTAIN.x1 - FOUNTAIN.x0 - 3)) / (columns - 1), 0.03, FOUNTAIN.z0 + 1.5 + (row * (FOUNTAIN.z1 - FOUNTAIN.z0 - 3)) / (rows - 1));
        const height = 0.25 + 1.5 * Math.max(0, Math.sin(timeSec * 1.5 - column * 0.55 - row * 0.3)) ** 2;
        scale.set(1, height, 1);
        matrix.compose(position, quaternion, scale);
        mesh.setMatrixAt(index++, matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  mesh.frustumCulled = false;
  return { object: mesh, update };
}

/** Cherry petals drifting down around whoever is looking. */
export function createPetals(count: number): Animated {
  const span = { x: 46, y: 16, z: 46 };
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const random = mulberry32(12);
  for (let index = 0; index < count; index++) {
    positions[index * 3] = (random() - 0.5) * span.x;
    positions[index * 3 + 1] = random() * span.y;
    positions[index * 3 + 2] = (random() - 0.5) * span.z;
    seeds[index] = random() * 100;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    map: dotTexture('rgba(255,226,236,1)', 'rgba(255,200,220,0)', 32),
    size: 0.2,
    sizeAttenuation: true,
    transparent: true,
    depthWrite: false,
    opacity: 0.95,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'petals';
  points.frustumCulled = false;
  return {
    object: points,
    update: (timeSec, dtSec, camera) => {
      const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
      const cx = camera.position.x;
      const cz = camera.position.z;
      for (let index = 0; index < count; index++) {
        const seed = seeds[index];
        let x = attribute.getX(index) + (0.5 + Math.sin(timeSec * 0.7 + seed) * 0.6) * dtSec;
        let y = attribute.getY(index) - (0.5 + (seed % 1) * 0.5) * dtSec;
        let z = attribute.getZ(index) + Math.cos(timeSec * 0.5 + seed) * 0.4 * dtSec;
        // Keep the cloud of petals wrapped around the camera.
        if (y < 0) y += span.y;
        if (x - cx > span.x / 2) x -= span.x;
        else if (x - cx < -span.x / 2) x += span.x;
        if (z - cz > span.z / 2) z -= span.z;
        else if (z - cz < -span.z / 2) z += span.z;
        attribute.setXYZ(index, x, y, z);
      }
      attribute.needsUpdate = true;
    },
  };
}

/** A warm halo on every lantern. */
export function createLanternGlow(heightAt: (x: number, z: number) => number): THREE.Object3D {
  const spots = lanternSpots();
  const positions = new Float32Array(spots.length * 3);
  spots.forEach((spot, index) => {
    positions[index * 3] = spot.x;
    positions[index * 3 + 1] = heightAt(spot.x, spot.z) + 1.9;
    positions[index * 3 + 2] = spot.z;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    map: dotTexture('rgba(255,214,150,0.85)', 'rgba(255,170,90,0)', 64),
    size: 3.4,
    sizeAttenuation: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'lantern-glow';
  return points;
}

/** Cars and buses on the avenue east of the square. */
export function createTraffic(): Animated {
  const batch = new Batch();
  batch.box('flat', 0, 0.75, 0, 1.9, 0.9, 4.4, '#ffffff');
  batch.box('flat', 0, 1.45, 0.2, 1.7, 0.7, 2.4, '#d5e2ee');
  batch.box('glow', 0.6, 0.8, -2.22, 0.36, 0.2, 0.06, '#fff2c2');
  batch.box('glow', -0.6, 0.8, -2.22, 0.36, 0.2, 0.06, '#fff2c2');
  batch.box('glow', 0.6, 0.8, 2.22, 0.36, 0.2, 0.06, '#ff5d4d');
  batch.box('glow', -0.6, 0.8, 2.22, 0.36, 0.2, 0.06, '#ff5d4d');
  const bodyMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const built = batch.build({ flat: bodyMaterial, glow: lightMaterial } as never);
  const count = 14;
  const group = new THREE.Group();
  group.name = 'traffic';
  const meshes = built.map((mesh) => {
    const instanced = new THREE.InstancedMesh(mesh.geometry, mesh.material, count);
    instanced.frustumCulled = false;
    group.add(instanced);
    return instanced;
  });
  const random = mulberry32(8);
  const palette = ['#f2f2f2', '#2f3a4f', '#d9a441', '#c9d2dc', '#3f6fa8', '#b84a3f', '#e8e2d4'];
  const cars = Array.from({ length: count }, (_, index) => {
    const lane = index % 4;
    return { lane, z: 80 + random() * 330, speed: 8 + random() * 5, long: random() < 0.2 };
  });
  const tint = new THREE.Color();
  cars.forEach((car, index) => {
    tint.set(car.long ? '#3d8a5a' : palette[index % palette.length]);
    meshes[0].setColorAt(index, tint);
  });
  if (meshes[0].instanceColor) meshes[0].instanceColor.needsUpdate = true;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const south = new THREE.Quaternion().setFromAxisAngle(up, Math.PI);
  const lanesX = [41.5, 48.5, 55.5, 62.5];
  const from = 76;
  const to = 418;
  return {
    object: group,
    update: (_timeSec, dtSec) => {
      cars.forEach((car, index) => {
        const northbound = car.lane < 2;
        car.z += (northbound ? -1 : 1) * car.speed * dtSec;
        if (car.z < from) car.z = to;
        if (car.z > to) car.z = from;
        // Shrinks away at both ends of the avenue instead of popping.
        const fade = Math.min(1, (car.z - from) / 10, (to - car.z) / 10);
        position.set(lanesX[car.lane], 0, car.z);
        scale.set(fade, fade, fade * (car.long ? 2.3 : 1));
        quaternion.copy(northbound ? IDENTITY_QUATERNION : south);
        matrix.compose(position, quaternion, scale);
        for (const mesh of meshes) mesh.setMatrixAt(index, matrix);
      });
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

const IDENTITY_QUATERNION = new THREE.Quaternion();

/** A few long clouds catching the last light. */
export function createClouds(): Animated {
  const element = document.createElement('canvas');
  element.width = 256;
  element.height = 96;
  const context = element.getContext('2d')!;
  const random = mulberry32(31);
  for (let index = 0; index < 26; index++) {
    const x = 40 + random() * 176;
    const y = 34 + random() * 30;
    const radius = 16 + random() * 22;
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, 'rgba(255,236,218,0.55)');
    gradient.addColorStop(1, 'rgba(255,214,196,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 96);
  }
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false, opacity: 0.9 });
  const group = new THREE.Group();
  group.name = 'clouds';
  const sprites: THREE.Sprite[] = [];
  for (let index = 0; index < 9; index++) {
    const sprite = new THREE.Sprite(material);
    const angle = Math.PI * (0.55 + random() * 1.3);
    const distance = 1100 + random() * 400;
    sprite.position.set(Math.sin(angle) * distance, 240 + random() * 260, Math.cos(angle) * distance);
    const size = 420 + random() * 380;
    sprite.scale.set(size, size * 0.34, 1);
    sprite.renderOrder = -9;
    sprites.push(sprite);
    group.add(sprite);
  }
  return {
    object: group,
    update: (_timeSec, dtSec) => {
      for (const sprite of sprites) {
        sprite.position.x += 2.2 * dtSec;
        if (sprite.position.x > 1600) sprite.position.x = -1600;
      }
    },
  };
}

export { trs };
