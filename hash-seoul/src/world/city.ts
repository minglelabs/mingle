// The city around the square, where it really stands (footprints and heights
// from OpenStreetMap, © OpenStreetMap contributors; looks from photos): the
// Government Complex and its annex, the Sejong Center with its colonnade and
// grand stair, the history museum, the US embassy, the KT towers, the Kyobo
// building with its big poem board, the Four Seasons, D Tower, and the low
// shops on the corner. Farther out, a skyline of plain towers, and the tiled
// roofs of Bukchon and Seochon beside the palace.

import * as THREE from 'three';
import { SEJONG_STAIR, mulberry32 } from '../../shared/map.ts';
import { Batch } from './batch.ts';
import { windowTextures } from './textures.ts';

export type Building = {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Height in meters. */
  h: number;
  color: string;
  /** 'stone': a facade with punched windows; 'glass': a curtain wall; 'plain': few windows (halls, museums). */
  skin: 'stone' | 'glass' | 'plain';
  /** Floor height, for the window rows. */
  floor?: number;
};

const b = (id: string, x0: number, x1: number, z0: number, z1: number, h: number, color: string, skin: Building['skin'] = 'stone', floor = 3.6): Building => ({ id, x0, x1, z0, z1, h, color, skin, floor });

/** The real buildings around the square, west side then east side, north to south. */
export const BUILDINGS: Building[] = [
  // West: the Government Complex (a 1970 slab on a low podium), its glass annex, the civil service center.
  b('gov-podium', -200, -133, 57, 190, 9, '#cfc6b4', 'stone', 4.5),
  b('gov-tower', -177, -147, 80, 168, 84, '#d8d3c8', 'stone', 4.4),
  b('gov-annex', -183, -140, 247, 291, 60, '#9fb2c4', 'glass', 3.8),
  b('minwon', -182, -143, 215, 245, 13, '#d8d0c0', 'stone', 4.2),
  // The Sejong Center: the grand theater (its stage house rising behind), the chamber hall, the art museum.
  b('sejong-hall', -168, -68, 340, 416, 24, '#ddd7cb', 'plain'),
  b('sejong-stage', -142, -100, 352, 404, 36, '#d5cfc2', 'plain'),
  b('sejong-chamber', -118, -72, 422, 474, 16, '#d9d2c4', 'plain'),
  b('sejong-museum', -74, -44, 438, 474, 15, '#e0d8c8', 'stone', 3.8),
  // South-west: Hyundai Marine, the corner shops, the Four Seasons.
  b('hyundai-marine', -79, -40, 537, 573, 57, '#b9bec6', 'stone', 3.4),
  b('segwang', -53, -40, 582, 602, 38, '#c8b9a4', 'stone', 3.4),
  b('shops-1', -75, -56, 576, 592, 10, '#d9c9b0', 'stone', 3.3),
  b('shops-2', -75, -58, 594, 612, 18, '#c4ccd4', 'stone', 3.4),
  b('fourseasons', -154, -101, 560, 611, 101, '#8fa3b8', 'glass', 3.8),
  b('centerpoint', -240, -201, 301, 376, 91, '#a9b4c0', 'glass', 3.8),
  b('royal', -240, -207, 425, 469, 52, '#c9c1b2', 'stone', 3.4),
  b('lawyers', -230, -202, 499, 526, 45, '#bdb5a8', 'stone', 3.4),
  b('west-1', -199, -168, 594, 627, 39, '#c2bdb5', 'stone', 3.2),
  b('west-2', -240, -218, 569, 606, 44, '#b6bec8', 'glass', 3.4),
  // East: the museum of contemporary history, the US embassy, the KT towers, Kyobo, the towers behind.
  b('museum', 76, 100, 195, 254, 32, '#e6e1d6', 'stone', 4),
  b('museum-wing', 99, 122, 193, 208, 32, '#e1dccf', 'stone', 4),
  b('embassy', 79, 103, 275, 335, 27, '#cdbfa6', 'stone', 4.2),
  b('embassy-annex', 105, 120, 292, 343, 20, '#c6b89f', 'stone', 4),
  b('kt-west', 75, 113, 376, 466, 59, '#56616e', 'glass', 3.9),
  b('kt-east', 152, 201, 412, 464, 110, '#6d7f92', 'glass', 4.2),
  b('kyobo', 80, 113, 506, 599, 87, '#6e4c3b', 'stone', 3.9),
  b('kyobo-back', 113, 134, 528, 578, 87, '#694838', 'stone', 3.9),
  b('d-tower', 168, 207, 495, 614, 105, '#7f97ad', 'glass', 4),
  b('ima', 169, 212, 205, 245, 57, '#bcc2c8', 'stone', 3.6),
  b('daelim', 174, 213, 251, 287, 52, '#a8b2bc', 'glass', 3.6),
  b('k-twin-a', 167, 220, 105, 169, 63, '#cbd2d8', 'glass', 3.8),
  b('k-twin-b', 216, 240, 100, 162, 63, '#c3cad1', 'glass', 3.8),
  // Across the Sejongno crossing: the duty-free building, the Ilmin museum, a hotel, the finance towers.
  b('donghwa', -45, -5, 656, 700, 66, '#a7b1bd', 'glass', 3.6),
  b('koreana', -95, -52, 660, 722, 78, '#b7b2a8', 'stone', 3.4),
  b('ilmin', 55, 82, 668, 698, 22, '#d7c6a2', 'stone', 4.2),
  b('finance', 95, 150, 690, 760, 120, '#86a0b8', 'glass', 4),
  b('south-1', 0, 40, 712, 760, 92, '#9eaab6', 'glass', 3.8),
];

const tmpColor = new THREE.Color();

/** A sign drawn on a canvas: words in light on a dark board, or dark on light. */
function signMesh(lines: string[], width: number, height: number, options: { bg: string; fg: string; font?: string; pixels?: number }): THREE.Mesh {
  const pixels = options.pixels ?? 48;
  const element = document.createElement('canvas');
  element.width = Math.max(64, Math.round(width * pixels));
  element.height = Math.max(32, Math.round(height * pixels));
  const context = element.getContext('2d')!;
  context.fillStyle = options.bg;
  context.fillRect(0, 0, element.width, element.height);
  context.fillStyle = options.fg;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const size = Math.floor((element.height / Math.max(1,lines.length)) * 0.62);
  context.font = `${options.font ?? '700'} ${size}px "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;
  lines.forEach((line, index) => context.fillText(line, element.width / 2, (element.height / lines.length) * (index + 0.5), element.width * 0.94));
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
}

export type City = { object: THREE.Object3D; setNight: (night: number) => void };

export function createCity(): City {
  const group = new THREE.Group();
  group.name = 'city';
  const stoneWindows = windowTextures(41, 0.3);
  const glassWindows = windowTextures(77, 0.42);
  const stoneMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map: stoneWindows.map, emissive: new THREE.Color('#ffffff'), emissiveMap: stoneWindows.glow, emissiveIntensity: 0.85 });
  const glassMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map: glassWindows.map, emissive: new THREE.Color('#ffffff'), emissiveMap: glassWindows.glow, emissiveIntensity: 0.85 });
  const flatMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const batch = new Batch();
  const lid = (x0: number, x1: number, z0: number, z1: number, y: number, color = '#6a6e78') => batch.box('flat', (x0 + x1) / 2, y + 0.4, (z0 + z1) / 2, x1 - x0 + 0.6, 0.8, z1 - z0 + 0.6, color);

  for (const spec of BUILDINGS) {
    const cx = (spec.x0 + spec.x1) / 2;
    const cz = (spec.z0 + spec.z1) / 2;
    const w = spec.x1 - spec.x0;
    const d = spec.z1 - spec.z0;
    if (spec.skin === 'plain') {
      batch.box('flat', cx, spec.h / 2, cz, w, spec.h, d, spec.color, { skipBottom: true });
    } else {
      // The window texture holds 16 rows: one per floor.
      batch.box(spec.skin === 'glass' ? 'roof' : 'wall', cx, spec.h / 2, cz, w, spec.h, d, spec.color, { tile: 24, tileV: 16 * (spec.floor ?? 3.6), skipBottom: true });
    }
    lid(spec.x0, spec.x1, spec.z0, spec.z1, spec.h, spec.skin === 'glass' ? '#59616c' : '#6a6e78');
    // Rooftop plant on the taller ones.
    if (spec.h > 40) batch.box('flat', cx + w * 0.12, spec.h + 2, cz - d * 0.1, Math.min(14, w * 0.4), 3, Math.min(10, d * 0.3), '#8b9099');
  }

  // The Sejong Center's front: a row of tall square piers under a heavy, deep cornice (the shape of a traditional
  // eave), standing at the top of the grand stair that climbs from the square.
  {
    const top = SEJONG_STAIR.x0; // the stair's top edge; the landing and the recessed hall face lie west of it
    batch.box('flat', top - 3, 1.8, 378, 6, 3.6, 78, '#d9d4c9', { skipBottom: true });
    for (let z = 342; z <= 414; z += 6) {
      batch.box('flat', top - 2.5, 3.6 + 9, z, 1.6, 18, 1.6, '#e4dfd3');
      // A bracket at the top of each pier, like the wooden ones under a palace roof.
      batch.box('flat', top - 2.5, 22, z, 2.6, 0.8, 2.2, '#cfc8ba');
    }
    batch.box('flat', top - 3.5, 23.5, 378, 11, 2.2, 80, '#d6d0c4', { topColor: '#9a968e' });
    batch.box('flat', top + 1.6, 22.3, 378, 0.8, 0.6, 80, '#bcb5a8');
    // The stair itself: nine tiers rising west to the colonnade (3.6 m up).
    const tiers = 9;
    const run = (SEJONG_STAIR.x1 - SEJONG_STAIR.x0) / tiers;
    for (let tier = 0; tier < tiers; tier++) {
      const height = (tier + 1) * 0.4;
      const x = SEJONG_STAIR.x1 - run * (tier + 0.5);
      batch.box('flat', x, height / 2, (SEJONG_STAIR.z0 + SEJONG_STAIR.z1) / 2, run, height, SEJONG_STAIR.z1 - SEJONG_STAIR.z0, tier % 2 === 0 ? '#d9d4c9' : '#d2ccc0', { skipBottom: true });
    }
    // Glass doors in the shade behind the piers.
    batch.box('glow', top - 5.95, 7.6, 378, 0.1, 8, 50, '#7c8796');
  }

  // The Government Complex tower: thin vertical fins all the way up.
  for (let x = -176; x <= -148; x += 2.8) batch.box('flat', x, 47, 79.6, 0.35, 74, 0.5, '#e8e4da');
  for (let x = -176; x <= -148; x += 2.8) batch.box('flat', x, 47, 168.4, 0.35, 74, 0.5, '#e8e4da');
  for (let z = 82; z <= 166; z += 2.8) batch.box('flat', -146.6, 47, z, 0.5, 74, 0.35, '#e8e4da');

  // The US embassy: a tall fence in front, and the police buses that always stand by it.
  batch.box('flat', 56.5, 1.3, 305, 0.3, 2.6, 82, '#3d4148');
  for (const z of [271, 284, 297]) {
    batch.box('flat', 52, 1.75, z, 2.5, 3, 11, '#2b3a63', { topColor: '#e8ebef' });
    batch.box('glow', 52, 2.4, z, 2.56, 0.8, 10, '#a9c4dd');
    batch.box('flat', 52, 0.45, z, 2.6, 0.5, 11.2, '#1d2230');
  }

  // Kyobo: dark brown stone in narrow vertical strips (the windows are set deep).
  for (let z = 508; z <= 597; z += 3) batch.box('flat', 79.7, 45, z, 0.6, 84, 0.5, '#5a3c2e');

  const none = flatMaterial as THREE.Material;
  for (const mesh of batch.build({ flat: flatMaterial, wall: stoneMaterial, roof: glassMaterial, glow: glowMaterial, stone: none, paving: none, door: none, dancheong: none })) group.add(mesh);

  // Winter Gwanghwamun poetry board. Lettering stays legible from the plaza.
  const board=signMesh([],29,12.7,{bg:'#bfdfec',fg:'#155f73',pixels:40});
  const image=(board.material as THREE.MeshBasicMaterial).map!.image as HTMLCanvasElement;
  const ink=image.getContext('2d')!;
  ink.fillStyle='#f4fbff';ink.fillRect(0,394,1160,114);
  for(let i=0;i<19;i++){
    const px=i*65,top=168+66*Math.sin(i*2.2);
    ink.fillStyle=i%2?'#a2cfdc':'#d9f3f9';
    for(let j=0;j<4;j++){
      ink.beginPath();ink.moveTo(px,top+j*40);ink.lineTo(px-58,top+j*40+112);ink.lineTo(px+58,top+j*40+112);ink.fill();
    }
  }
  ink.fillStyle='#fff';
  for(let i=0;i<430;i++)ink.fillRect(i*257%1160,i*i*41%405,3,3);
  for(const [x,y,r] of [[1028,346,62],[1028,268,42],[862,360,45]]){
    ink.beginPath();ink.arc(x,y,r,0,Math.PI*2);ink.fill();
  }
  ink.fillStyle='#cc483f';ink.fillRect(996,199,62,44);ink.fillRect(984,301,88,15);ink.fillRect(1040,311,18,62);
  ink.fillStyle='#13566b';ink.fillRect(1005,263,7,7);ink.fillRect(1028,263,7,7);
  ink.font='bold 68px "Malgun Gothic",sans-serif';ink.fillText('하얀 마음을 가지게 해주세요',580,113,1050);
  ink.font='26px sans-serif';ink.fillText('조해주  |  음각',134,454);
  board.position.set(79.2,18,552);
  board.rotation.y = -Math.PI / 2;
  const kyobo = signMesh(['교보생명'], 18, 3.4, { bg: '#6e4c3b', fg: '#ffffff' });
  kyobo.position.set(79.2, 82, 552);
  kyobo.rotation.y = -Math.PI / 2;
  const museum = signMesh(['대한민국역사박물관'], 22, 2.6, { bg: '#e6e1d6', fg: '#3c4a5c' });
  museum.position.set(75.6, 27, 225);
  museum.rotation.y = -Math.PI / 2;
  const kt = signMesh(['KT'], 6, 4, { bg: '#56616e', fg: '#ff4b4b' });
  kt.position.set(74.6, 54, 420);
  kt.rotation.y = -Math.PI / 2;
  const sejong = signMesh(['세종문화회관'], 16, 2.2, { bg: '#d6d0c4', fg: '#4a3f36' });
  sejong.position.set(SEJONG_STAIR.x0 + 2.03, 23.5, 378);
  sejong.rotation.y = Math.PI / 2;
  const signs = [board, kyobo, museum, kt, sejong];
  group.add(...signs);

  // The skyline beyond: plain towers, taller with distance, kept clear of the real ones and the avenue.
  const random = mulberry32(77);
  const far = new Batch();
  const clear = (x: number, z: number, w: number, d: number) =>
    !BUILDINGS.some((spec) => x + w / 2 > spec.x0 - 6 && x - w / 2 < spec.x1 + 6 && z + d / 2 > spec.z0 - 6 && z - d / 2 < spec.z1 + 6) && Math.abs(x - 33) > w / 2 + 16;
  for (let attempt = 0; attempt < 260; attempt++) {
    const south = random() < 0.55;
    const x = south ? (random() - 0.5) * 700 : (random() < 0.5 ? -1 : 1) * (250 + random() * 160);
    const z = south ? 760 + random() * 380 : 40 + random() * 700;
    const w = 26 + random() * 30;
    const d = 26 + random() * 30;
    if (!clear(x, z, w, d)) continue;
    const h = 30 + random() * (south ? 120 : 70) + (south ? (z - 760) * 0.12 : 0);
    const tone = 150 + Math.floor(random() * 70);
    tmpColor.setRGB(tone / 255, (tone + 6) / 255, (tone + 16) / 255);
    far.box(random() < 0.4 ? 'roof' : 'wall', x, h / 2, z, w, h, d, `#${tmpColor.getHexString()}`, { tile: 24, tileV: 58, skipBottom: true });
    far.box('flat', x, h + 0.4, z, w + 0.6, 0.8, d + 0.6, '#6a6e78');
  }
  // Low neighbourhoods east and west of the palace (Bukchon, Seochon): small tiled houses read as texture.
  for (let index = 0; index < 90; index++) {
    const side = random() < 0.5 ? -1 : 1;
    const x = side * (192 + random() * 46);
    const z = -440 + random() * 420;
    const w = 9 + random() * 8;
    const d = 8 + random() * 8;
    const h = 4 + random() * 5;
    far.box('flat', x, h / 2, z, w, h, d, side < 0 ? '#d8cfc0' : '#d2c8b6', { skipBottom: true });
    far.box('flat', x, h + 0.5, z, w + 1.4, 1, d + 1.4, '#565b66');
  }
  for (const mesh of far.build({ flat: flatMaterial, wall: stoneMaterial, roof: glassMaterial, glow: glowMaterial, stone: none, paving: none, door: none, dancheong: none })) group.add(mesh);

  return {
    object: group,
    setNight: (night) => {
      // Lit windows show from dusk on; by day the panes are just dark glass.
      stoneMaterial.emissiveIntensity = 0.05 + night * 0.95;
      glassMaterial.emissiveIntensity = 0.05 + night * 0.95;
      const shade = 0.55 + (1 - night) * 0.45;
      for (const sign of signs) (sign.material as THREE.MeshBasicMaterial).color.setScalar(shade);
    },
  };
}
