// Gwanghwamun Square's own furniture, as it stands since the 2022 redesign:
// the paving of the open monument axis, King Sejong's six columns and the way
// down to the museum under him, the Hangeul and Myeongnyang floor fountains,
// the victory tablets, the tunnel fountain, Haechi Madang's ramp and media
// wall, the 23 "Lights of Gratitude", the glass roof over the excavated gate,
// the history stream, the tall lamps, benches, crosswalks, the little stone
// pavilion at the Sejongno corner and the excavated State Council site
// across the avenue. What stands still goes into the big batch; the water,
// the screen and the lights at night are createSquareMotion().

import * as THREE from 'three';
import {
  AVENUE,
  CROSSING,
  GRATITUDE_PILLARS,
  HAECHI_RAMP,
  HANGEUL_FOUNTAIN,
  HISTORY_STREAM,
  MYEONGNYANG_FOUNTAIN,
  SAHEONBU_PIT,
  SAHEONBU_ROOF,
  SEJONG_COLUMNS,
  SEJONG_ENTRANCE,
  SPOTS,
  SPOT_RADIUS,
  SQUARE,
  TUNNEL_FOUNTAIN,
  VICTORY_TABLETS,
  type Rect,
} from '../../shared/map.ts';
import { trs, type Batch } from './batch.ts';
import { addRoof } from './roof.ts';
import type { Animated } from './scenery.ts';
import { dotTexture } from './textures.ts';

const GRANITE = '#e7e3da';
const STONE = '#d8d2c4';
const STONE_DARK = '#b9b2a4';
const POLE = '#5d636b';
const CYLINDER = new THREE.CylinderGeometry(1, 1, 1, 10);

/** Tall lamps along the west walk and the avenue's curb (not inside a spot, not on the ramp). */
export const SQUARE_LAMPS: Array<{ x: number; z: number }> = (() => {
  const lamps: Array<{ x: number; z: number }> = [];
  for (let z = 110; z <= 604; z += 22) {
    for (const x of [-13.6, 19]) {
      if (SPOTS.some((spot) => Math.hypot(spot.x - x, spot.z - z) < SPOT_RADIUS + 1)) continue;
      if (x > 0 && z > HAECHI_RAMP.z0 - 3 && z < HAECHI_RAMP.z1 + 3) continue;
      if (x > 0 && Math.abs(z - 339) < 10) continue;
      lamps.push({ x, z });
    }
  }
  return lamps;
})();
export const LAMP_HEIGHT = 7.2;

function ground(batch: Batch, area: Rect, y: number, color: string, key: 'paving' | 'stone' | 'flat' = 'paving', tile = 6): void {
  batch.ground(key, area.x0, area.x1, area.z0, area.z1, y, color, tile);
}

function railing(batch: Batch, area: Rect, y = 0): void {
  const post = (x: number, z: number) => batch.box('flat', x, y + 0.55, z, 0.08, 1.1, 0.08, '#8d949c');
  for (let x = area.x0; x <= area.x1 + 0.01; x += 2) post(x, area.z0), post(x, area.z1);
  for (let z = area.z0; z <= area.z1 + 0.01; z += 2) post(area.x0, z), post(area.x1, z);
  const w = area.x1 - area.x0;
  const d = area.z1 - area.z0;
  for (const z of [area.z0, area.z1]) batch.box('flat', (area.x0 + area.x1) / 2, y + 1.1, z, w, 0.06, 0.08, '#aab1b8');
  for (const x of [area.x0, area.x1]) batch.box('flat', x, y + 1.1, (area.z0 + area.z1) / 2, 0.08, 0.06, d, '#aab1b8');
  // Glass panes, seen as a pale band.
  for (const z of [area.z0, area.z1]) batch.box('flat', (area.x0 + area.x1) / 2, y + 0.6, z, w, 0.8, 0.02, '#c9dbe3');
  for (const x of [area.x0, area.x1]) batch.box('flat', x, y + 0.6, (area.z0 + area.z1) / 2, 0.02, 0.8, d, '#c9dbe3');
}

/** Stripes of a crosswalk: bars that run with the traffic, side by side along the walk. */
function crosswalk(batch: Batch, along: 'x' | 'z', from: number, to: number, center: number, width: number): void {
  for (let at = from + 0.5; at < to - 0.4; at += 1.1) {
    if (along === 'z') batch.ground('flat', center - width / 2, center + width / 2, at, at + 0.55, 0.025, '#eeede8');
    else batch.ground('flat', at, at + 0.55, center - width / 2, center + width / 2, 0.025, '#eeede8');
  }
}

export function addSquare(batch: Batch): void {
  // The monument axis is paved in pale granite; the forest axis shows the painted ground (lawns, gardens, soil).
  for (const area of SQUARE) ground(batch, { ...area, x0: Math.max(area.x0, -14.5) }, 0.015, '#ecebe6');
  ground(batch, { x0: -50, x1: -14.5, z0: 336, z1: 420 }, 0.014, '#e8e6df');
  ground(batch, { x0: -28, x1: 26, z0: 6.5, z1: 57 }, 0.012, '#ebe7dd');
  ground(batch, { x0: -12, x1: 11, z0: 55, z1: 66 }, 0.012, '#ebe7dd');
  ground(batch, { x0: CROSSING.x0, x1: CROSSING.x1, z0: 95, z1: 104 }, 0.013, '#ecebe6');
  // The curb along the avenue.
  batch.box('stone', AVENUE.x0 - 0.25, 0.1, 352, 0.5, 0.2, 520, STONE_DARK, { tile: 2.4, skipBottom: true });

  // King Sejong's six columns, each with a bronze panel of what he made; the stair down to the museum behind him.
  for (const column of SEJONG_COLUMNS) {
    batch.add('stone', CYLINDER, trs(column.x, 2.4, column.z, 0, 0, 0, 0.55, 4.8, 0.55), GRANITE);
    batch.box('flat', column.x, 3.2, column.z + 0.56, 0.7, 1.3, 0.06, '#a8823e');
    batch.add('stone', CYLINDER, trs(column.x, 4.9, column.z, 0, 0, 0, 0.62, 0.2, 0.62), STONE);
  }
  const entrance = SEJONG_ENTRANCE;
  batch.box('flat', (entrance.x0 + entrance.x1) / 2, 1.5, (entrance.z0 + entrance.z1) / 2, entrance.x1 - entrance.x0, 3, entrance.z1 - entrance.z0, '#3a4450', { topColor: '#9aa3ab' });
  batch.box('glow', (entrance.x0 + entrance.x1) / 2, 1.3, entrance.z0 - 0.02, 3, 2.4, 0.04, '#8fa7bb');

  // The floor fountains: dark stone plates with rows of nozzles.
  for (const plate of [HANGEUL_FOUNTAIN, MYEONGNYANG_FOUNTAIN]) {
    ground(batch, plate, 0.02, '#9fa9aa', 'stone', 3);
    for (let x = plate.x0 + 1; x < plate.x1; x += 1.6) for (let z = plate.z0 + 1; z < plate.z1; z += 1.6) batch.ground('flat', x - 0.08, x + 0.08, z - 0.08, z + 0.08, 0.028, '#5f6869');
  }
  // The victory tablets: long low stones, words cut into their dark faces.
  for (const tablet of VICTORY_TABLETS) {
    batch.box('stone', (tablet.x0 + tablet.x1) / 2, 0.6, (tablet.z0 + tablet.z1) / 2, tablet.x1 - tablet.x0, 1.2, tablet.z1 - tablet.z0, '#8c867c', { tile: 2 });
    batch.box('flat', tablet.x1 + 0.01, 0.7, (tablet.z0 + tablet.z1) / 2, 0.02, 0.7, tablet.z1 - tablet.z0 - 0.8, '#3a3836');
  }
  // The tunnel fountain's nozzle rows on both sides of the walk.
  for (const side of [-1, 1]) {
    const x = TUNNEL_FOUNTAIN.x + (side * TUNNEL_FOUNTAIN.span) / 2;
    batch.ground('stone', x - 0.35, x + 0.35, TUNNEL_FOUNTAIN.z0, TUNNEL_FOUNTAIN.z1, 0.022, '#8d9798', 2);
  }

  // Haechi Madang: the ramp going down to the station (its floor seen over a glass rail), the steps down at its far end.
  const ramp = HAECHI_RAMP;
  ground(batch, ramp, 0.02, '#8f8b84', 'stone', 2);
  for (let z = ramp.z0 + 2; z < ramp.z1; z += 2.4) batch.ground('flat', ramp.x0 + 0.4, ramp.x1 - 0.4, z, z + 0.12, 0.026, '#6f6b65');
  batch.ground('flat', ramp.x0 + 0.4, ramp.x1 - 0.4, ramp.z1 - 10, ramp.z1 - 0.4, 0.027, '#4d4a46');
  railing(batch, { x0: ramp.x0, x1: ramp.x1 - 0.4, z0: ramp.z0, z1: ramp.z1 });

  // The Lights of Gratitude: tall granite posts, each with its country's band of colour near the top.
  const bands = ['#2e5aac', '#c8102e', '#ffffff', '#1f7a3d', '#f2c200', '#e05a1f'];
  GRATITUDE_PILLARS.forEach((pillar, index) => {
    batch.box('stone', pillar.x, 3.125, pillar.z, 0.62, 6.25, 0.62, '#d9d4ca', { tile: 2 });
    batch.box('flat', pillar.x, 5.2, pillar.z, 0.64, 0.5, 0.64, bands[index % bands.length]);
    batch.box('flat', pillar.x, 4.95, pillar.z, 0.64, 0.12, 0.64, bands[(index + 2) % bands.length]);
  });
  batch.ground('stone', -26.2, -23.8, GRATITUDE_PILLARS[0].z - 1.2, GRATITUDE_PILLARS[GRATITUDE_PILLARS.length - 1].z + 1.2, 0.02, '#c9c3b6', 2);

  // The excavated gate of the Office of the Inspector-General: old stones in dark earth, a glass roof on slim posts.
  const pit = SAHEONBU_PIT;
  ground(batch, pit, 0.02, '#6f5d4a', 'flat');
  for (const [x, z, w, d] of [[-29, 229.5, 1.6, 1.2], [-26.4, 229.4, 1.4, 1.1], [-23.6, 229.6, 1.5, 1.2], [-29.2, 237.4, 1.3, 1.2], [-25.6, 234, 2.4, 0.8], [-21.6, 237.6, 1.5, 1.3]] as const) {
    batch.box('stone', x, 0.18, z, w, 0.36, d, '#a39a8a', { tile: 1.5 });
  }
  railing(batch, pit);
  const roof = SAHEONBU_ROOF;
  for (const x of [roof.x0 + 0.4, (roof.x0 + roof.x1) / 2, roof.x1 - 0.4]) for (const z of [roof.z0 + 0.4, roof.z1 - 0.4]) batch.box('flat', x, 2.2, z, 0.18, 4.4, 0.18, '#8d949c');
  batch.box('flat', (roof.x0 + roof.x1) / 2, 4.45, (roof.z0 + roof.z1) / 2, roof.x1 - roof.x0, 0.1, roof.z1 - roof.z0, '#bcd0da');

  // The history stream's stone banks.
  for (const x of [HISTORY_STREAM.x0 - 0.15, HISTORY_STREAM.x1 + 0.15]) batch.box('stone', x, 0.06, (HISTORY_STREAM.z0 + HISTORY_STREAM.z1) / 2, 0.3, 0.12, HISTORY_STREAM.z1 - HISTORY_STREAM.z0, STONE, { tile: 1.5 });

  // Tall lamps: a slim pole, a long arm, a flat head.
  for (const lamp of SQUARE_LAMPS) {
    batch.box('flat', lamp.x, 0.15, lamp.z, 0.5, 0.3, 0.5, '#8a9098');
    batch.add('flat', CYLINDER, trs(lamp.x, LAMP_HEIGHT / 2, lamp.z, 0, 0, 0, 0.09, LAMP_HEIGHT, 0.09), POLE);
    const toward = lamp.x > 0 ? -1 : 1;
    batch.box('flat', lamp.x + toward * 0.7, LAMP_HEIGHT - 0.1, lamp.z, 1.5, 0.1, 0.16, POLE);
    batch.box('glow', lamp.x + toward * 1.3, LAMP_HEIGHT - 0.22, lamp.z, 0.7, 0.08, 0.36, '#fff3d6');
  }
  // Benches along the gardens' edge, where no gathering spot is.
  for (let z = 118; z <= 600; z += 15) {
    const x = -15.6;
    if (SPOTS.some((spot) => Math.hypot(spot.x - x, spot.z - z) < SPOT_RADIUS + 2.5)) continue;
    if (z > 290 && z < 324) continue;
    batch.box('stone', x, 0.22, z, 0.6, 0.44, 3.4, STONE_DARK, { tile: 2, skipBottom: true });
    batch.box('flat', x, 0.48, z, 0.7, 0.08, 3.6, '#9b6b45');
  }

  // Crosswalks: over Sajik-ro at the square's north tip, and over Sejong-daero.
  crosswalk(batch, 'z', 71, 95, (CROSSING.x0 + CROSSING.x1) / 2, 6);
  for (const z of [112, 373, 490, 614]) crosswalk(batch, 'x', AVENUE.x0, AVENUE.x1, z, 5);
  crosswalk(batch, 'z', 620, 648, 8, 5);
  crosswalk(batch, 'z', 620, 648, 54, 5);
  crosswalk(batch, 'x', AVENUE.x0, AVENUE.x1, 656, 5);

  // The little stone pavilion at the Sejongno corner (built 1903 over a monument to King Gojong).
  {
    const x = 62;
    const z = 606;
    batch.box('stone', x, 0.5, z, 12, 1, 12, '#cfc8b8', { tile: 2, skipBottom: true });
    for (const cx of [-3.6, 0, 3.6]) for (const cz of [-3.6, 3.6]) batch.box('flat', x + cx, 3, z + cz, 0.4, 4, 0.4, '#8f3324');
    for (const cz of [0]) for (const cx of [-3.6, 3.6]) batch.box('flat', x + cx, 3, z + cz, 0.4, 4, 0.4, '#8f3324');
    batch.box('flat', x, 2.8, z, 3.2, 3.6, 2.2, '#d9d3c4');
    batch.box('dancheong', x, 5.2, z, 8.6, 0.5, 8.6, '#2f7462');
    addRoof(batch, { x, y: 5.4, z, a: 6.2, b: 6.2, h: 3.2, alongX: true, hip: 1, ridge: false, lift: 0.9 });
  }
  // The State Council site across the avenue: low stone footings on grass.
  for (const [x0, x1, z0, z1] of [[60, 96, 70, 74], [60, 64, 74, 108], [92, 96, 74, 108], [60, 96, 108, 112], [104, 134, 82, 86], [104, 108, 86, 126], [130, 134, 86, 126], [104, 134, 126, 130], [70, 120, 136, 139]] as const) {
    batch.box('stone', (x0 + x1) / 2, 0.25, (z0 + z1) / 2, x1 - x0, 0.5, z1 - z0, '#b8b0a0', { tile: 1.5, skipBottom: true });
  }
}

// ---------------------------------------------------------------- what moves

export type SquareMotion = Animated & { setNight: (night: number, seoulHour: number) => void };

function jets(area: Rect, columns: number, rows: number, tall: number, pattern: (column: number, row: number, time: number) => number): { mesh: THREE.InstancedMesh; update: (time: number) => void } {
  const geometry = new THREE.CylinderGeometry(0.03, 0.075, 1, 5, 1, true);
  geometry.translate(0, 0.5, 0);
  const material = new THREE.MeshBasicMaterial({ color: '#dff1ff', transparent: true, opacity: 0.42, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geometry, material, columns * rows);
  mesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const update = (time: number) => {
    let index = 0;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        position.set(area.x0 + 1 + (column * (area.x1 - area.x0 - 2)) / Math.max(1, columns - 1), 0.03, area.z0 + 1 + (row * (area.z1 - area.z0 - 2)) / Math.max(1, rows - 1));
        scale.set(1, 0.05 + tall * pattern(column, row, time), 1);
        matrix.compose(position, quaternion, scale);
        mesh.setMatrixAt(index++, matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { mesh, update };
}

export function createSquareMotion(): SquareMotion {
  const group = new THREE.Group();
  group.name = 'square-motion';

  // Hangeul Fountain: rows that rise in turn, now and then drawing a stroke across.
  const hangeul = jets(HANGEUL_FOUNTAIN, 9, 8, 1.9, (column, row, time) => {
    const stroke = Math.floor(time / 4) % 4;
    const on = stroke === 0 ? row === 3 || row === 4 : stroke === 1 ? column === 4 : stroke === 2 ? row === column % 8 : (row + column) % 3 === 0;
    return on ? 0.8 + 0.2 * Math.sin(time * 3) : 0.25 * Math.max(0, Math.sin(time * 1.5 - column * 0.5 - row * 0.3)) ** 2;
  });
  // Myeongnyang Fountain: a wide field that swells like a tide.
  const myeongnyang = jets(MYEONGNYANG_FOUNTAIN, 11, 12, 1.4, (column, row, time) => 0.2 + 0.8 * Math.max(0, Math.sin(time * 1.2 - row * 0.45 + Math.sin(column * 0.7) * 0.6)) ** 2);
  group.add(hangeul.mesh, myeongnyang.mesh);

  // The tunnel fountain: arches of water over the walk.
  const arches = new THREE.Group();
  const archMaterial = new THREE.MeshBasicMaterial({ color: '#e6f4ff', transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
  const archGeometry = new THREE.TorusGeometry(TUNNEL_FOUNTAIN.span / 2, 0.045, 4, 20, Math.PI);
  for (let z = TUNNEL_FOUNTAIN.z0 + 1; z <= TUNNEL_FOUNTAIN.z1 - 1; z += 2) {
    const arch = new THREE.Mesh(archGeometry, archMaterial);
    arch.position.set(TUNNEL_FOUNTAIN.x, 0, z);
    arch.scale.set(1, 0.85, 1);
    arches.add(arch);
  }
  group.add(arches);

  // Haechi Madang's media wall: slow bands of colour on the ramp's east wall, facing the steps.
  const screenMaterial = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, bright: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float time; uniform float bright; varying vec2 vUv;
      void main() {
        float wave = sin(vUv.x * 18.0 - time * 0.6) * 0.5 + 0.5;
        float hill = smoothstep(0.0, 0.02, vUv.y - (0.35 + 0.18 * sin(vUv.x * 9.0 + time * 0.3)));
        vec3 sky = mix(vec3(0.16, 0.32, 0.62), vec3(0.95, 0.55, 0.42), wave * 0.6);
        vec3 land = mix(vec3(0.12, 0.42, 0.36), vec3(0.2, 0.6, 0.45), wave);
        vec3 color = mix(land, sky, hill);
        gl_FragColor = vec4(color * (0.75 + 0.35 * bright), 1.0);
      }
    `,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(HAECHI_RAMP.z1 - HAECHI_RAMP.z0 - 8, 2.8), screenMaterial);
  screen.position.set(HAECHI_RAMP.x1 - 0.2, 1.6, (HAECHI_RAMP.z0 + HAECHI_RAMP.z1) / 2);
  screen.rotation.y = -Math.PI / 2;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.4, HAECHI_RAMP.z1 - HAECHI_RAMP.z0 - 7), new THREE.MeshLambertMaterial({ color: '#3b3f46' }));
  frame.position.set(HAECHI_RAMP.x1 + 0.02, 1.6, (HAECHI_RAMP.z0 + HAECHI_RAMP.z1) / 2);
  group.add(frame, screen);

  // The Lights of Gratitude light up at night (20:00 to midnight): a beam from each post.
  const beamMaterial = new THREE.MeshBasicMaterial({ color: '#cfe8ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 5, 1, true), beamMaterial, GRATITUDE_PILLARS.length);
  const matrix = new THREE.Matrix4();
  GRATITUDE_PILLARS.forEach((pillar, index) => {
    matrix.compose(new THREE.Vector3(pillar.x, 6.25 + 45, pillar.z), new THREE.Quaternion(), new THREE.Vector3(1, 90, 1));
    beams.setMatrixAt(index, matrix);
  });
  beams.frustumCulled = false;
  beams.visible = false;
  group.add(beams);

  // The lamps' warm halos.
  const positions = new Float32Array(SQUARE_LAMPS.length * 3);
  SQUARE_LAMPS.forEach((lamp, index) => {
    positions.set([lamp.x + (lamp.x > 0 ? -1.3 : 1.3), LAMP_HEIGHT - 0.35, lamp.z], index * 3);
  });
  const haloGeometry = new THREE.BufferGeometry();
  haloGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const haloMaterial = new THREE.PointsMaterial({
    map: dotTexture('rgba(255,236,196,0.9)', 'rgba(255,214,150,0)', 64),
    size: 4.2,
    sizeAttenuation: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.3,
  });
  const halos = new THREE.Points(haloGeometry, haloMaterial);
  halos.name = 'lamp-glow';
  group.add(halos);

  return {
    object: group,
    update: (time) => {
      hangeul.update(time);
      myeongnyang.update(time);
      archMaterial.opacity = 0.32 + 0.1 * Math.sin(time * 2.2);
      screenMaterial.uniforms.time.value = time;
      if (beams.visible) beamMaterial.opacity = 0.16 + 0.04 * Math.sin(time * 1.3);
    },
    setNight: (night, seoulHour) => {
      haloMaterial.opacity = 0.08 + night * 0.85;
      screenMaterial.uniforms.bright.value = 0.4 + night * 0.6;
      beams.visible = night > 0.5 && seoulHour >= 20;
    },
  };
}
