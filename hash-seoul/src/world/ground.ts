// The ground is one big painting: sand courts, lawns, roads and the soft
// shadows of every hall and tree, drawn once on a canvas from the map data.
// The same painting, with roofs added, is the map sheet's picture.

import {
  AMISAN,
  BRIDGES,
  CROSSING,
  FOUNTAIN,
  GYEONGHOERU_ISLAND,
  GYEONGHOERU_POND,
  HALLS,
  HYANGWON_ISLAND_RECT,
  HYANGWON_POND,
  HYANGWONJEONG,
  PAGODA,
  PALACE,
  PLAZA,
  POND_ISLETS,
  SEJONG_STATUE,
  STREAM,
  TERRACE,
  TREES,
  WALLS,
  WALL_THICKNESS,
  WOLDAE,
  WORLD_BOUNDS,
  YI_STATUE,
  mulberry32,
  type Rect,
} from '../../shared/map.ts';

export const GROUND_WIDTH = WORLD_BOUNDS.x1 - WORLD_BOUNDS.x0;
export const GROUND_DEPTH = WORLD_BOUNDS.z1 - WORLD_BOUNDS.z0;

/** The part of the world the map sheet shows (the square and the palace, a little margin around). */
export const MAP_VIEW: Rect = { x0: -176, x1: 176, z0: -486, z1: 356 };

const SUN_SHADOW = { dx: 0.62, dz: -0.34 }; // shadows fall to the north-east at dusk

const TREE_LAWNS: Rect[] = [
  { x0: -154, x1: -86, z0: -106, z1: -10 },
  { x0: 86, x1: 154, z0: -192, z1: -10 },
  { x0: 72, x1: 154, z0: -338, z1: -244 },
  { x0: -154, x1: -38, z0: -464, z1: -382 },
  { x0: 50, x1: 154, z0: -464, z1: -374 },
  { x0: -154, x1: -72, z0: -374, z1: -250 },
  { x0: -80, x1: -16, z0: -62, z1: -10 },
  { x0: 16, x1: 80, z0: -62, z1: -10 },
  { x0: -74, x1: -44, z0: -374, z1: -248 },
  { x0: 46, x1: 74, z0: -374, z1: -248 },
];

export type GroundPainting = { ground: HTMLCanvasElement; map: HTMLCanvasElement };

export function paintGround(width: number): GroundPainting {
  const height = Math.round((width * GROUND_DEPTH) / GROUND_WIDTH);
  const ground = document.createElement('canvas');
  ground.width = width;
  ground.height = height;
  const context = ground.getContext('2d')!;
  const scale = width / GROUND_WIDTH;
  const px = (x: number) => (x - WORLD_BOUNDS.x0) * scale;
  const pz = (z: number) => (z - WORLD_BOUNDS.z0) * scale;
  const fill = (area: Rect, color: string, radius = 0) => {
    context.fillStyle = color;
    const x = px(area.x0);
    const y = pz(area.z0);
    const w = (area.x1 - area.x0) * scale;
    const h = (area.z1 - area.z0) * scale;
    if (radius > 0) {
      context.beginPath();
      context.roundRect(x, y, w, h, radius * scale);
      context.fill();
    } else {
      context.fillRect(x, y, w, h);
    }
  };
  const random = mulberry32(5);

  // City ground: pavement, with the hills' green beyond the palace.
  context.fillStyle = '#8d8a86';
  context.fillRect(0, 0, width, height);
  fill({ x0: WORLD_BOUNDS.x0, x1: WORLD_BOUNDS.x1, z0: WORLD_BOUNDS.z0, z1: PALACE.z0 - 4 }, '#6f8a54');
  fill({ x0: WORLD_BOUNDS.x0, x1: PALACE.x0 - 26, z0: PALACE.z0 - 4, z1: PALACE.z1 }, '#7f8f63');
  fill({ x0: PALACE.x1 + 26, x1: WORLD_BOUNDS.x1, z0: PALACE.z0 - 4, z1: PALACE.z1 }, '#7f8f63');

  // Roads: the avenue east of the square and the street in front of the gate.
  const asphalt = '#4d4f56';
  fill({ x0: WORLD_BOUNDS.x0, x1: WORLD_BOUNDS.x1, z0: 51, z1: 71 }, asphalt);
  fill({ x0: 38, x1: 66, z0: 71, z1: WORLD_BOUNDS.z1 }, asphalt);
  fill({ x0: PALACE.x0 - 22, x1: PALACE.x0 - 6, z0: PALACE.z0, z1: 51 }, asphalt);
  fill({ x0: PALACE.x1 + 6, x1: PALACE.x1 + 22, z0: PALACE.z0, z1: 51 }, asphalt);
  context.strokeStyle = 'rgba(255,255,255,0.55)';
  context.lineWidth = Math.max(1, 0.25 * scale);
  context.setLineDash([3 * scale, 4 * scale]);
  for (const x of [45, 52, 59]) {
    context.beginPath();
    context.moveTo(px(x), pz(73));
    context.lineTo(px(x), pz(WORLD_BOUNDS.z1));
    context.stroke();
  }
  for (const z of [57.5, 64.5]) {
    context.beginPath();
    context.moveTo(px(WORLD_BOUNDS.x0), pz(z));
    context.lineTo(px(-26), pz(z));
    context.moveTo(px(26), pz(z));
    context.lineTo(px(WORLD_BOUNDS.x1), pz(z));
    context.stroke();
  }
  context.setLineDash([]);
  context.strokeStyle = 'rgba(240,196,70,0.8)';
  context.beginPath();
  context.moveTo(px(52), pz(73));
  context.lineTo(px(52), pz(WORLD_BOUNDS.z1));
  context.stroke();

  // The square: pale granite, a wood on its west half.
  fill({ x0: PLAZA.x0 - 4, x1: PLAZA.x1 + 2, z0: PLAZA.z0 - 1, z1: PLAZA.z1 + 40 }, '#c9c4ba');
  fill({ x0: PLAZA.x0, x1: -12, z0: 78, z1: 340 }, '#93ab6a', 6);
  fill({ x0: 29, x1: 35, z0: 78, z1: 340 }, '#93ab6a', 2);
  fill(FOUNTAIN, '#9fb6b8', 2);
  fill(CROSSING, '#55575e');

  // Palace ground: packed sand.
  fill({ x0: PALACE.x0, x1: PALACE.x1, z0: PALACE.z0, z1: PALACE.z1 }, '#d9c7a1');
  for (const lawn of TREE_LAWNS) fill(lawn, '#a3b86f', 9);
  // Sand paths across the lawns, to the side halls.
  context.strokeStyle = '#dccba6';
  context.lineCap = 'round';
  context.lineWidth = 7 * scale;
  const path = (points: Array<[number, number]>) => {
    context.beginPath();
    points.forEach(([x, z], index) => (index ? context.lineTo(px(x), pz(z)) : context.moveTo(px(x), pz(z))));
    context.stroke();
  };
  path([[-12, -40], [-112, -40], [-112, -104]]);
  path([[12, -40], [118, -40], [118, -206]]);
  path([[72, -200], [118, -200], [118, -330], [98, -336]]);
  path([[-72, -196], [-72, -310], [-100, -360], [-100, -410]]);
  path([[10, -376], [70, -376], [92, -420]]);
  path([[50, -372], [118, -372], [128, -400]]);
  path([[-20, -380], [-100, -404]]);

  // Speckle so large flat areas are not dead flat.
  for (let index = 0; index < width * 34; index++) {
    context.fillStyle = random() < 0.5 ? `rgba(0,0,0,${0.035 * random()})` : `rgba(255,255,255,${0.04 * random()})`;
    context.fillRect(random() * width, random() * height, 1 + random() * 2, 1 + random() * 2);
  }

  // Water (the surface itself is a separate animated plane; this is its bed and bank).
  for (const pond of [GYEONGHOERU_POND, HYANGWON_POND]) {
    fill({ x0: pond.x0 - 1.2, x1: pond.x1 + 1.2, z0: pond.z0 - 1.2, z1: pond.z1 + 1.2 }, '#bdb7ab', 2);
    fill(pond, '#4d928f');
  }
  fill({ x0: STREAM.x0, x1: STREAM.x1, z0: STREAM.z0 - 0.8, z1: STREAM.z1 + 0.8 }, '#bdb7ab');
  fill(STREAM, '#4d928f');
  fill(GYEONGHOERU_ISLAND, '#cfc9bc');
  fill(HYANGWON_ISLAND_RECT, '#9db56c', 4);
  for (const islet of POND_ISLETS) {
    context.fillStyle = '#93ab6a';
    context.beginPath();
    context.arc(px(islet.x), pz(islet.z), islet.r * scale, 0, Math.PI * 2);
    context.fill();
  }
  fill(AMISAN, '#a9bd77', 2);

  // Soft shadows, cast north-east.
  const shadow = (area: Rect, reach: number, alpha: number) => {
    context.save();
    context.filter = `blur(${Math.max(1, 1.4 * scale)}px)`;
    context.fillStyle = `rgba(52,40,58,${alpha})`;
    context.fillRect(px(area.x0 + SUN_SHADOW.dx * reach * 0.2), pz(area.z0 + SUN_SHADOW.dz * reach), (area.x1 - area.x0 + SUN_SHADOW.dx * reach * 0.8) * scale, (area.z1 - area.z0 - SUN_SHADOW.dz * reach) * scale);
    context.restore();
  };
  for (const spec of HALLS) {
    const reach = (spec.bodyH + spec.roofH * spec.tiers) * 1.1 + (spec.stoneGate ?? 0);
    shadow({ x0: spec.x - spec.w / 2 - spec.overhang, x1: spec.x + spec.w / 2 + spec.overhang, z0: spec.z - spec.d / 2 - spec.overhang, z1: spec.z + spec.d / 2 + spec.overhang }, reach, 0.34);
  }
  for (const spec of WALLS) {
    const half = WALL_THICKNESS[spec.kind] / 2;
    shadow({ x0: Math.min(spec.x0, spec.x1) - half, x1: Math.max(spec.x0, spec.x1) + half, z0: Math.min(spec.z0, spec.z1) - half, z1: Math.max(spec.z0, spec.z1) + half }, 5, 0.26);
  }
  shadow({ x0: PAGODA.x - 9, x1: PAGODA.x + 9, z0: PAGODA.z - 9, z1: PAGODA.z + 9 }, 30, 0.3);
  shadow({ x0: SEJONG_STATUE.x - 5, x1: SEJONG_STATUE.x + 5, z0: SEJONG_STATUE.z - 4, z1: SEJONG_STATUE.z + 4 }, 12, 0.3);
  shadow({ x0: YI_STATUE.x - 3, x1: YI_STATUE.x + 3, z0: YI_STATUE.z - 3, z1: YI_STATUE.z + 3 }, 20, 0.28);
  shadow({ x0: HYANGWONJEONG.x - 5, x1: HYANGWONJEONG.x + 5, z0: HYANGWONJEONG.z - 5, z1: HYANGWONJEONG.z + 5 }, 9, 0.28);
  context.save();
  context.filter = `blur(${Math.max(1, 0.9 * scale)}px)`;
  for (const tree of TREES) {
    const reach = 3.4 * tree.scale;
    context.fillStyle = 'rgba(46,52,44,0.3)';
    context.beginPath();
    context.ellipse(px(tree.x + SUN_SHADOW.dx * reach), pz(tree.z + SUN_SHADOW.dz * reach), 3.3 * tree.scale * scale, 2.4 * tree.scale * scale, -0.5, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();

  // ---- the map sheet's picture: the same ground with roofs and trees on top ----
  const mapScale = 3;
  const map = document.createElement('canvas');
  map.width = Math.round((MAP_VIEW.x1 - MAP_VIEW.x0) * mapScale);
  map.height = Math.round((MAP_VIEW.z1 - MAP_VIEW.z0) * mapScale);
  const mapContext = map.getContext('2d')!;
  mapContext.drawImage(ground, px(MAP_VIEW.x0), pz(MAP_VIEW.z0), (MAP_VIEW.x1 - MAP_VIEW.x0) * scale, (MAP_VIEW.z1 - MAP_VIEW.z0) * scale, 0, 0, map.width, map.height);
  const mx = (x: number) => (x - MAP_VIEW.x0) * mapScale;
  const mz = (z: number) => (z - MAP_VIEW.z0) * mapScale;
  const roof = (area: Rect, color: string) => {
    mapContext.fillStyle = color;
    mapContext.fillRect(mx(area.x0), mz(area.z0), (area.x1 - area.x0) * mapScale, (area.z1 - area.z0) * mapScale);
    mapContext.strokeStyle = 'rgba(255,255,255,0.5)';
    mapContext.lineWidth = 1;
    const alongX = area.x1 - area.x0 >= area.z1 - area.z0;
    mapContext.beginPath();
    if (alongX) {
      mapContext.moveTo(mx(area.x0 + 2), mz((area.z0 + area.z1) / 2));
      mapContext.lineTo(mx(area.x1 - 2), mz((area.z0 + area.z1) / 2));
    } else {
      mapContext.moveTo(mx((area.x0 + area.x1) / 2), mz(area.z0 + 2));
      mapContext.lineTo(mx((area.x0 + area.x1) / 2), mz(area.z1 - 2));
    }
    mapContext.stroke();
  };
  // Stone terrace of the throne hall, and the gate's platform.
  for (const tier of TERRACE.tiers) {
    mapContext.fillStyle = '#e4dfd3';
    mapContext.fillRect(mx(TERRACE.x - tier.w / 2), mz(TERRACE.z - tier.d / 2), tier.w * mapScale, tier.d * mapScale);
  }
  mapContext.fillStyle = '#e4dfd3';
  mapContext.fillRect(mx(WOLDAE.x0), mz(WOLDAE.z0), (WOLDAE.x1 - WOLDAE.x0) * mapScale, (WOLDAE.z1 - WOLDAE.z0) * mapScale);
  for (const bridge of BRIDGES) {
    mapContext.fillStyle = '#e9e2d2';
    mapContext.fillRect(mx(bridge.rect.x0), mz(bridge.rect.z0), (bridge.rect.x1 - bridge.rect.x0) * mapScale, (bridge.rect.z1 - bridge.rect.z0) * mapScale);
  }
  for (const spec of WALLS) {
    const half = spec.kind === 'outer' ? 1.3 : 2.6;
    roof({ x0: Math.min(spec.x0, spec.x1) - half, x1: Math.max(spec.x0, spec.x1) + half, z0: Math.min(spec.z0, spec.z1) - half, z1: Math.max(spec.z0, spec.z1) + half }, spec.kind === 'outer' ? '#6e6a66' : '#5b5d64');
  }
  for (const tree of TREES) {
    mapContext.fillStyle = tree.kind === 'cherry' ? '#f0b8c8' : tree.kind === 'pine' ? '#4f7a4a' : tree.kind === 'ginkgo' ? '#b9c765' : '#7fa35a';
    mapContext.beginPath();
    mapContext.arc(mx(tree.x), mz(tree.z), 2.6 * tree.scale * mapScale, 0, Math.PI * 2);
    mapContext.fill();
  }
  for (const spec of HALLS) {
    const over = spec.overhang * 0.8;
    roof({ x0: spec.x - spec.w / 2 - over, x1: spec.x + spec.w / 2 + over, z0: spec.z - spec.d / 2 - over, z1: spec.z + spec.d / 2 + over }, '#4a4d55');
  }
  roof({ x0: PAGODA.x - 9, x1: PAGODA.x + 9, z0: PAGODA.z - 9, z1: PAGODA.z + 9 }, '#4a4d55');
  mapContext.fillStyle = '#4a4d55';
  mapContext.beginPath();
  mapContext.arc(mx(HYANGWONJEONG.x), mz(HYANGWONJEONG.z), 5.5 * mapScale, 0, Math.PI * 2);
  mapContext.fill();
  // The two statues.
  mapContext.fillStyle = '#d9a93c';
  mapContext.beginPath();
  mapContext.arc(mx(SEJONG_STATUE.x), mz(SEJONG_STATUE.z), 4.5 * mapScale, 0, Math.PI * 2);
  mapContext.fill();
  mapContext.fillStyle = '#5a5650';
  mapContext.beginPath();
  mapContext.arc(mx(YI_STATUE.x), mz(YI_STATUE.z), 3.6 * mapScale, 0, Math.PI * 2);
  mapContext.fill();

  return { ground, map };
}
