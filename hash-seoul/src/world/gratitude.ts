/**
 * The Garden of Gratitude's "Lights of Gratitude 23" (감사의 빛 23): 23 dark granite stones, each a long low
 * bench whose west end sweeps up into a 6.25 m blade, one for each country that came in the Korean War and
 * one for Korea, south to north in the order they came. Each flies its flag toward the square, big enough to
 * tell from across it and stirring a little in the wind, and carries it small on both faces of the blade.
 * From 19:00 to 07:00 Seoul time a beam rises from every blade's tip and the 23 meet in one point high over the row.
 * In front of them (east) a low stone reads "Thank You for Your Service" and, beside it, the same in Korean.
 */
import * as THREE from 'three';
import { GRATITUDE_PILLARS, GRATITUDE_PLAQUE, GRATITUDE_STONE } from '../../shared/map.ts';
import { trs, type Batch } from './batch.ts';
import { GRATITUDE_FLAGS, drawFlag } from './flags.ts';
import type { Animated } from './scenery.ts';
import { dotTexture } from './textures.ts';

/** The beams shine from 19:00 to 07:00, Seoul time. */
export function gratitudeLightsOn(seoulHour: number): boolean {
  return seoulHour >= 19 || seoulHour < 7;
}

export const THANKS_EN = 'Thank You for Your Service';
export const THANKS_KO = '대한민국을 위해 헌신해 주셔서 감사합니다';

const GRANITE = '#6b6c70';
const BENCH_TOP = 0.48;
/** How far east of the stone's west edge the blade's tip is. */
const TIP_U = 0.06;
const first = GRATITUDE_PILLARS[0];
const last = GRATITUDE_PILLARS[GRATITUDE_PILLARS.length - 1];
/** Where the 23 beams meet: high over the middle of the row. */
export const BEAMS_MEET = { x: first.x + TIP_U, y: 58, z: (first.z + last.z) / 2 };
/**
 * The flag each stone flies toward the square (east): 3:2, over head height so people walk under it, its
 * hoist on the south side so it reads the right way round from the square. `x` is how far east of the
 * stone's west edge it hangs (the blade's face ends at 0.62), `sway` how far its free end moves.
 */
export const GRATITUDE_FLAG = { width: 1.2, height: 0.8, y: 2.45, x: 0.78, sway: 0.1 };
/** The plaque's slanted top: it rises from 0.45 m at its front (east) edge to 1.5 m at the back. */
const PLAQUE_FRONT = 0.45;
const PLAQUE_BACK = 1.5;

/** A stone's side outline: x runs east from the blade's outer edge, y up. */
function stoneShape(): THREE.Shape {
  const { length, height } = GRATITUDE_STONE;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(length, 0);
  shape.lineTo(length, BENCH_TOP);
  shape.lineTo(1.9, BENCH_TOP);
  shape.quadraticCurveTo(0.62, BENCH_TOP, 0.62, 1.9);
  shape.lineTo(0.5, 4.6);
  shape.lineTo(TIP_U, height);
  shape.lineTo(0, height - 0.12);
  shape.closePath();
  return shape;
}

/** The stones, the paving under them and the plaque's stone: into the square's static batch. */
export function addGratitudeStones(batch: Batch): void {
  const { length, thick } = GRATITUDE_STONE;
  const geometry = new THREE.ExtrudeGeometry(stoneShape(), { depth: thick, bevelEnabled: false, curveSegments: 12 });
  geometry.translate(0, 0, -thick / 2);
  for (const stone of GRATITUDE_PILLARS) batch.add('stone', geometry, trs(stone.x, 0, stone.z), GRANITE, [0.5, 0.5]);
  geometry.dispose();
  // What each flag hangs from: a rod down its hoist, held off the blade by two arms.
  const flag = GRATITUDE_FLAG;
  const rod = new THREE.BoxGeometry(0.035, flag.height + 0.12, 0.035);
  const arm = new THREE.BoxGeometry(0.2, 0.03, flag.width / 2 + 0.02);
  for (const stone of GRATITUDE_PILLARS) {
    const hoist = stone.z + flag.width / 2 + 0.02;
    batch.add('stone', rod, trs(stone.x + flag.x, flag.y, hoist), '#2f3034');
    for (const side of [-1, 1]) batch.add('stone', arm, trs(stone.x + flag.x - 0.12, flag.y + (side * (flag.height + 0.06)) / 2, hoist - flag.width / 4), '#2f3034');
  }
  rod.dispose();
  arm.dispose();
  batch.ground('stone', first.x - 0.8, first.x + length + 0.8, last.z - 1.2, first.z + 1.2, 0.02, '#c9c3b6', 2);

  const plaque = GRATITUDE_PLAQUE;
  const depth = plaque.x1 - plaque.x0;
  const wedge = new THREE.Shape();
  wedge.moveTo(0, 0);
  wedge.lineTo(depth, 0);
  wedge.lineTo(depth, PLAQUE_FRONT);
  wedge.lineTo(0, PLAQUE_BACK);
  wedge.closePath();
  const block = new THREE.ExtrudeGeometry(wedge, { depth: plaque.z1 - plaque.z0, bevelEnabled: false });
  batch.add('stone', block, trs(plaque.x0, 0, plaque.z0), '#55565a', [0.5, 0.5]);
  block.dispose();
}

/** The 23 flags in one picture, 6 across. */
const CELL = { w: 192, h: 128, pad: 6, columns: 6 };

function flagAtlas(): { texture: THREE.CanvasTexture; cell: (index: number) => [number, number, number, number] } {
  const rows = Math.ceil(GRATITUDE_FLAGS.length / CELL.columns);
  const width = CELL.columns * (CELL.w + CELL.pad * 2);
  const height = rows * (CELL.h + CELL.pad * 2);
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d')!;
  GRATITUDE_FLAGS.forEach((code, index) => {
    const x = (index % CELL.columns) * (CELL.w + CELL.pad * 2) + CELL.pad;
    const y = Math.floor(index / CELL.columns) * (CELL.h + CELL.pad * 2) + CELL.pad;
    // The edge pixels repeated into the padding, so mipmaps do not bleed the neighbours in.
    drawFlag(context, code, x - CELL.pad, y - CELL.pad, CELL.w + CELL.pad * 2, CELL.h + CELL.pad * 2);
    drawFlag(context, code, x, y, CELL.w, CELL.h);
  });
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return {
    texture,
    cell: (index) => {
      const x = (index % CELL.columns) * (CELL.w + CELL.pad * 2) + CELL.pad;
      const y = Math.floor(index / CELL.columns) * (CELL.h + CELL.pad * 2) + CELL.pad;
      // [u0, v0, u1, v1] with v up (the canvas is flipped on upload).
      return [x / width, 1 - (y + CELL.h) / height, (x + CELL.w) / width, 1 - y / height];
    },
  };
}

/** Every stone's small flags as flat quads: one on each face of the blade, read while walking between the stones. */
function flagQuads(cell: (index: number) => [number, number, number, number]): THREE.BufferGeometry {
  const { thick } = GRATITUDE_STONE;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const quad = (center: THREE.Vector3, right: THREE.Vector3, normal: THREE.Vector3, w: number, h: number, uv: [number, number, number, number]) => {
    const up = new THREE.Vector3(0, 1, 0);
    const base = positions.length / 3;
    for (const [sx, sy, u, v] of [[-1, -1, uv[0], uv[1]], [1, -1, uv[2], uv[1]], [1, 1, uv[2], uv[3]], [-1, 1, uv[0], uv[3]]] as const) {
      const point = center.clone().addScaledVector(right, (sx * w) / 2).addScaledVector(up, (sy * h) / 2);
      positions.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(u, v);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  GRATITUDE_PILLARS.forEach((stone, index) => {
    const uv = cell(index);
    const lift = 0.006;
    // On the blade, a little over head height: read from the south (right = east) and from the north (right = west).
    quad(new THREE.Vector3(stone.x + 0.31, 2.12, stone.z + thick / 2 + lift), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), 0.5, 0.333, uv);
    quad(new THREE.Vector3(stone.x + 0.31, 2.12, stone.z - thick / 2 - lift), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), 0.5, 0.333, uv);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * The big flags as cloth: a grid for each, facing east, the hoist on the south side. `wave` carries how far
 * along the flag a point is (0 at the hoist, 1 at the free end) and the flag's own beat, for the shader below.
 */
function clothFlags(cell: (index: number) => [number, number, number, number]): THREE.BufferGeometry {
  const { width, height, y, x } = GRATITUDE_FLAG;
  const across = 14;
  const down = 6;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const wave: number[] = [];
  const indices: number[] = [];
  GRATITUDE_PILLARS.forEach((stone, index) => {
    const uv = cell(index);
    const base = positions.length / 3;
    for (let row = 0; row <= down; row++) {
      for (let column = 0; column <= across; column++) {
        const along = column / across;
        const up = row / down;
        positions.push(stone.x + x, y - height / 2 + up * height, stone.z + width / 2 - along * width);
        normals.push(1, 0, 0);
        uvs.push(uv[0] + along * (uv[2] - uv[0]), uv[1] + up * (uv[3] - uv[1]));
        wave.push(along, index * 1.7);
      }
    }
    for (let row = 0; row < down; row++) {
      for (let column = 0; column < across; column++) {
        const a = base + row * (across + 1) + column;
        const b = a + 1;
        const c = b + across + 1;
        const d = a + across + 1;
        indices.push(a, b, c, a, c, d);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('wave', new THREE.Float32BufferAttribute(wave, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** Stirs the cloth: nothing at the hoist, a slow ripple running out to the free end, the light following its folds. */
function stirring(material: THREE.MeshLambertMaterial, time: { value: number }): void {
  const { width, sway } = GRATITUDE_FLAG;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.flagTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 wave;\nuniform float flagTime;')
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
          float flagTurn = wave.x * 7.6 - flagTime * 2.3 + wave.y + position.y * 1.4;
          float flagReach = ${sway.toFixed(3)} * wave.x;
          float flagOut = flagReach * sin(flagTurn) + flagReach * 0.35 * sin(flagTurn * 2.3 + 1.0);
          float flagAlong = ${sway.toFixed(3)} * sin(flagTurn) + flagReach * 7.6 * cos(flagTurn);
          float flagUp = flagReach * 1.4 * cos(flagTurn);
          // The folds read by their shading more than by their depth, so the light leans on them a little harder than true.
          vec3 objectNormal = normalize(vec3(1.0, -flagUp * 1.6, (flagAlong / ${width.toFixed(3)}) * 1.6));
        `,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x + flagOut, position.y + flagReach * 0.4 * sin(flagTurn * 0.5 + 0.7) - flagReach * 0.3 * wave.x, position.z);');
  };
  material.customProgramCacheKey = () => 'gratitude-cloth';
}

/** The plaque's lettering: English on the left, Korean beside it, gold cut into dark granite. */
function plaqueTexture(): THREE.CanvasTexture {
  const width = 3072;
  const height = 244;
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d')!;
  context.fillStyle = '#2a2c30';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#b89a52';
  context.lineWidth = 6;
  context.strokeRect(14, 14, width - 28, height - 28);
  context.fillStyle = '#e2c172';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const fit = (text: string, font: (size: number) => string, size: number, room: number) => {
    let current = size;
    context.font = font(current);
    while (context.measureText(text).width > room && current > 20) {
      current -= 4;
      context.font = font(current);
    }
  };
  const half = width / 2;
  fit(THANKS_EN, (size) => `600 ${size}px Georgia, "Times New Roman", serif`, 128, half - 150);
  context.fillText(THANKS_EN, half / 2, height / 2 + 4);
  fit(THANKS_KO, (size) => `700 ${size}px "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`, 112, half - 150);
  context.fillText(THANKS_KO, half + half / 2, height / 2 + 4);
  context.fillRect(half - 2, 52, 4, height - 104);
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const beamVertex = /* glsl */ `
  varying float vAlong;
  void main() {
    vAlong = uv.y;
    vec4 point = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      point = instanceMatrix * point;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * point;
  }
`;
const beamFragment = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  uniform float time;
  varying float vAlong;
  void main() {
    // Brightest at the stone, still there where they meet; a slow shimmer runs up.
    float fade = 0.3 + 0.7 * (1.0 - vAlong);
    float shimmer = 0.85 + 0.15 * sin(vAlong * 22.0 - time * 1.6);
    gl_FragColor = vec4(color, strength * fade * shimmer);
  }
`;

export type Gratitude = Animated & { setNight: (night: number, seoulHour: number) => void; lit: () => boolean };

export function createGratitude(): Gratitude {
  const group = new THREE.Group();
  group.name = 'gratitude';

  const atlas = flagAtlas();
  const flagMaterial = new THREE.MeshLambertMaterial({
    map: atlas.texture,
    emissive: '#ffffff',
    emissiveMap: atlas.texture,
    emissiveIntensity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const flags = new THREE.Mesh(flagQuads(atlas.cell), flagMaterial);
  flags.name = 'gratitude-flags';
  group.add(flags);

  // The big ones toward the square, stirring.
  const wind = { value: 0 };
  const clothMaterial = new THREE.MeshLambertMaterial({ map: atlas.texture, emissive: '#ffffff', emissiveMap: atlas.texture, emissiveIntensity: 0, side: THREE.DoubleSide });
  stirring(clothMaterial, wind);
  const cloth = new THREE.Mesh(clothFlags(atlas.cell), clothMaterial);
  cloth.name = 'gratitude-cloth';
  group.add(cloth);

  // The plaque's slanted top, lettered.
  const plaque = GRATITUDE_PLAQUE;
  const depth = plaque.x1 - plaque.x0;
  const slope = Math.atan2(PLAQUE_BACK - PLAQUE_FRONT, depth);
  const letters = plaqueTexture();
  const plateMaterial = new THREE.MeshLambertMaterial({ map: letters, emissive: '#ffffff', emissiveMap: letters, emissiveIntensity: 0.06 });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(plaque.z1 - plaque.z0 - 0.4, Math.hypot(depth, PLAQUE_BACK - PLAQUE_FRONT) - 0.14), plateMaterial);
  // Facing east and up: its text runs south to north (left to right for somebody facing the stones).
  plate.rotation.set(-(Math.PI / 2 - slope), Math.PI / 2, 0, 'YXZ');
  plate.position.set(plaque.x0 + depth / 2 + Math.sin(slope) * 0.006, (PLAQUE_FRONT + PLAQUE_BACK) / 2 + Math.cos(slope) * 0.006, (plaque.z0 + plaque.z1) / 2);
  plate.name = 'gratitude-plaque';
  group.add(plate);

  // The beams: a bright core and a soft halo from every tip to the one point.
  const lights = new THREE.Group();
  lights.name = 'gratitude-lights';
  lights.visible = false;
  const meet = new THREE.Vector3(BEAMS_MEET.x, BEAMS_MEET.y, BEAMS_MEET.z);
  const tips = GRATITUDE_PILLARS.map((stone) => new THREE.Vector3(stone.x + TIP_U, GRATITUDE_STONE.height, stone.z));
  const layer = (radius: number, strength: number) => {
    const material = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color('#d6ebff') }, strength: { value: strength }, time: { value: 0 } },
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), material, tips.length);
    const up = new THREE.Vector3(0, 1, 0);
    tips.forEach((tip, index) => {
      const along = meet.clone().sub(tip);
      const length = along.length();
      const turn = new THREE.Quaternion().setFromUnitVectors(up, along.clone().normalize());
      mesh.setMatrixAt(index, new THREE.Matrix4().compose(tip.clone().addScaledVector(along, 0.5), turn, new THREE.Vector3(radius, length, radius)));
    });
    mesh.frustumCulled = false;
    lights.add(mesh);
    return material;
  };
  const beams = [layer(0.05, 0.85), layer(0.3, 0.12)];

  const glowMap = dotTexture('rgba(236,246,255,1)', 'rgba(150,200,255,0)', 64);
  const tipGeometry = new THREE.BufferGeometry().setFromPoints(tips);
  const tipGlow = new THREE.Points(tipGeometry, new THREE.PointsMaterial({ map: glowMap, size: 1.3, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  star.position.copy(meet);
  star.scale.setScalar(9);
  lights.add(tipGlow, star);
  group.add(lights);

  return {
    object: group,
    update: (time) => {
      wind.value = time;
      if (!lights.visible) return;
      for (const material of beams) material.uniforms.time.value = time;
      star.scale.setScalar(9 + Math.sin(time * 1.1) * 0.8);
    },
    setNight: (night, seoulHour) => {
      const on = gratitudeLightsOn(seoulHour);
      lights.visible = on;
      // Lit from below at night: the flags and the letters stay readable in the dark.
      flagMaterial.emissiveIntensity = on ? 0.42 * Math.max(night, 0.4) : 0;
      clothMaterial.emissiveIntensity = flagMaterial.emissiveIntensity;
      plateMaterial.emissiveIntensity = on ? 0.5 : 0.06;
    },
    lit: () => lights.visible,
  };
}
