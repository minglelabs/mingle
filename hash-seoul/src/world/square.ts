import { snowScreen } from './snowScreen.ts';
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
  HAECHI_RAMP, COURT_RAILS,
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
  TREES,
  TUNNEL_FOUNTAIN,
  VICTORY_TABLETS,
  type Rect,
} from '../../shared/map.ts';
import { trs, type Batch } from './batch.ts';
import { addRoof } from './roof.ts';
import type { Animated } from './scenery.ts';
import { addGratitudeStones } from './gratitude.ts';
import { dotTexture } from './textures.ts';

const GRANITE = '#e7e3da';
const STONE = '#d8d2c4';
const STONE_DARK = '#b9b2a4';
const POLE = '#5d636b';
const CYLINDER = new THREE.CylinderGeometry(1, 1, 1, 10);

/** Where the avenue's curb lamps facing the Lights of Gratitude stand instead: across the avenue, on its far sidewalk. */
export const LAMP_ACROSS_X = 47.5;

/**
 * Tall lamps along the west walk and the avenue's curb (not inside a spot, not on the ramp, not in front of the Lights of Gratitude).
 * The row is looked at, and photographed, from the square: none on the west walk between the square and the row, and the
 * curb lamps abreast of it (with some room past each end) stand across the avenue, behind a camera zoomed all the way out.
 */
export const SQUARE_LAMPS: Array<{ x: number; z: number }> = (() => {
  const lamps: Array<{ x: number; z: number }> = [];
  const [north, south] = [GRATITUDE_PILLARS[GRATITUDE_PILLARS.length - 1].z, GRATITUDE_PILLARS[0].z];
  for (let z = 110; z <= 604; z += 22) {
    for (const x of [-13.6, 19]) {
      if (SPOTS.some((spot) => Math.hypot(spot.x - x, spot.z - z) < SPOT_RADIUS + 1)) continue;
      if (x > 0 && z > HAECHI_RAMP.z0 - 3 && z < HAECHI_RAMP.z1 + 3) continue;
      if (x > 0 && Math.abs(z - 339) < 10) continue;
      if (x < 0 && z > north - 2 && z < south + 2) continue;
      if (x > 0 && z > north - 12 && z < south + 12) {
        // Between two of the far sidewalk's trees, not in one.
        const clear = (at: number) => !TREES.some((tree) => Math.hypot(tree.x - LAMP_ACROSS_X, tree.z - at) < 3);
        lamps.push({ x: LAMP_ACROSS_X, z: clear(z) ? z : z + 7 });
        continue;
      }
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
  for(const area of SQUARE){
    const x0=Math.max(area.x0,-14.5),r=HAECHI_RAMP;
    if(area.z1<=r.z0||area.z0>=r.z1)ground(batch,{...area,x0},.015,'#ecebe6');
    else{
      ground(batch,{...area,x0,x1:r.x0},.015,'#ecebe6');
      ground(batch,{...area,x0:r.x1},.015,'#ecebe6');
      if(area.z0<r.z0)ground(batch,{...area,x0:r.x0,x1:r.x1,z1:r.z0},.015,'#ecebe6');
      if(area.z1>r.z1)ground(batch,{...area,x0:r.x0,x1:r.x1,z0:r.z1},.015,'#ecebe6');
    }
  }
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

  for(const z of [487,499]){
    batch.box('stone',2.55,.23,z,.9,.46,4,'#3e4145');
    batch.box('glow',2.55,.18,z,.92,.032,4.02,'#ffc56f');
  }
  const metal='#57473b';
  for(let i=0;i<=18;i++){
    const w=i===18?8.5:1/3,x=i===18?14.25:4+(i+.5)/3;
    const depth=3.6*Math.min(1,(i+1)/18);
    const pitch=Math.atan(depth/40);
    batch.add('stone',new THREE.BoxGeometry(),trs(x,-depth/2-.105,460,pitch,0,0,w,.2,Math.hypot(40,depth)),GRANITE);
    batch.box('stone',x,-depth-.12,498,w,.24,36,GRANITE,{tile:2});
    batch.box('glow',x,-depth+.005,480,w,.02,.05,'#ffe1a6');
  }
  batch.box('stone',18.45,-1.85,478,.25,3.72,76,STONE_DARK);
  batch.box('stone',11.25,-1.8,515.9,14.5,3.6,.4,STONE_DARK);
  // Open reading recess off the lower court, with a clear central aisle.
  for(const x of [10.6,17.7]){
    batch.box('stone',x,-1.81,512,.48,3.62,7.6,GRANITE);
    for(let shelf=0;shelf<5;shelf++){
      const h=-3.36+shelf*.45;
      batch.box('flat',x,h,512,1,.052,6.8,'#976442');
      for(let j=0;j<40;j++)batch.box('glow',x+(x<14?.38:-.38),h+.19,508.9+j*.16,.18,.33-.032*(j%3),.135,['#ba7753','#748970','#ac5560','#b89f74','#53687c'][(j+shelf)%5]);
    }
    batch.box('glow',x,-.8,512,.58,.075,7.6,'#ffdf97');
  }
  for(let i=0;i<6;i++)batch.box('glow',11.42+i*1.1,-2.31,515.62,1.04,2.32,.1,i%2?'#d2bb92':'#ffe3a9');
  batch.box('flat',14.15,-.53,508.25,7.58,1.06,.3,'#393633');
  for(let k=0;k<6;k++)batch.box('flat',14.15,-.08,508.62+k*1.24,7.6,.14,.24,'#654d3d');
  for(const z of COURT_RAILS){
    batch.add('flat',new THREE.BoxGeometry(),trs(7,-.85,z,0,0,-Math.atan(.6),7,.075,.075),metal);
    for(let i=0;i<=6;i++)batch.box('flat',4+i,.41-.6*i,z,.065,1.12,.065,metal);
  }
  for(let z=440;z<=516;z+=2){
    batch.box('flat',18.37,.54,z,.065,1.1,.065,metal);
    if(z%8===0)batch.box('glow',18.37,1.13,z,.12,.12,.12,'#ffd996');
  }
  batch.box('flat',18.37,1.08,478,.08,.07,76,metal);
  batch.box('flat',11.25,1.08,516,14.5,.07,.08,metal);
  for(let i=0;i<=7;i++)batch.box('flat',4+i*2,.54,516,.06,1.1,.06,metal);

  // The Lights of Gratitude (their flags and beams are in gratitude.ts).
  addGratitudeStones(batch);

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

export type SquareMotion = Animated & { setNight: (night: number) => void };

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

export function createSquareMotion(winter=false): SquareMotion {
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
  hangeul.mesh.visible=myeongnyang.mesh.visible=!winter;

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
  arches.visible=!winter;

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
  const greeting=winter?snowScreen():null;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(28,2.55),greeting?.material??screenMaterial);
  screen.position.set(18.19,-1.77,497);
  screen.rotation.y=-Math.PI/2;
  const frame=new THREE.Mesh(new THREE.BoxGeometry(.18,2.76,28.3),new THREE.MeshLambertMaterial({color:'#403932'}));
  frame.position.set(18.31,-1.77,497);
  const label=document.createElement('canvas');
  label.width=1024;label.height=128;
  const ctx=label.getContext('2d')!;
  ctx.fillStyle='#222c39';ctx.fillRect(0,0,1024,128);ctx.fillStyle='#fff4d0';ctx.font='bold 66px sans-serif';
  ctx.fillText('광화문계단   ·   책마당   ·   광화문역 ⑨',25,88,974);
  const map=new THREE.CanvasTexture(label);map.colorSpace=THREE.SRGBColorSpace;
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(7.5,.96),new THREE.MeshBasicMaterial({map}));
  sign.position.set(14.15,-.55,508.07);sign.rotation.y=Math.PI;group.add(sign);
  group.add(frame, screen);

  const glass=new THREE.Mesh(new THREE.BoxGeometry(.035,.9,76),new THREE.MeshPhongMaterial({color:'#afc9ce',opacity:.24,transparent:true,depthWrite:false}));
  glass.position.set(18.37,.58,478);group.add(glass);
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
    update: (time,_dt,camera) => {
      if(greeting && Math.hypot(camera.position.x-18,camera.position.z-497)<60)greeting.update(time);
      if(!winter){ hangeul.update(time); myeongnyang.update(time); }
      archMaterial.opacity = 0.32 + 0.1 * Math.sin(time * 2.2);
      screenMaterial.uniforms.time.value = time;
    },
    setNight: (night) => {
      haloMaterial.opacity = 0.08 + night * 0.85;
      screenMaterial.uniforms.bright.value = 0.4 + night * 0.6;
    },
  };
}
