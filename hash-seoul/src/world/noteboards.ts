// The guestbooks as they stand in the world: at each place two wooden posts
// with two ropes between them, and one paper slip on the ropes for every note
// somebody left there (up to SLIPS_MAX; an empty guestbook is bare rope). The
// frame never moves, so it goes into the big batch; the slips are one
// instanced mesh for all places, and the ones near the camera sway.

import * as THREE from 'three';
import { NOTE_BOARDS, heightAt } from '../../shared/map.ts';
import { trs, type Batch } from './batch.ts';
import type { Animated } from './scenery.ts';

const previewSnowMail = typeof location !== 'undefined' && new URLSearchParams(location.search).get('snowmail')==='1';

// Preview only. Use the same anchor, label and hit target as the live guestbook.
function snowPost(batch:Batch, board:typeof NOTE_BOARDS[number]){
  const {x,z,r}=board;
  const origin=new THREE.Matrix4().makeRotationY(r).setPosition(x,heightAt(x,z),z);
  const sphere=new THREE.SphereGeometry(1,12,8), cube=new THREE.BoxGeometry();
  const white='#fff9ed',red='#db243d',dark='#382038',green='#11644e',gold='#ffcf62';
  const shape=(g:THREE.BufferGeometry,u:number,y:number,v:number,w:number,h:number,d:number,c:string,a=0,lit=false)=>
    batch.add('glow',g,origin.clone().multiply(trs(u,y,v,0,0,a,w,h,d)),c,[1,1],!lit);
  const ball=(u:number,y:number,v:number,w:number,h:number,d:number,c:string,a=0,lit=false)=>shape(sphere,u,y,v,w,h,d,c,a,lit);
  const box=(u:number,y:number,v:number,w:number,h:number,d:number,c:string,a=0,lit=false)=>shape(cube,u,y,v,w,h,d,c,a,lit);
  ball(0,.11,0,1.14,.17,.88,white);
  ball(0,.85,0,.79,.83,.73,white);
  ball(0,1.94,0,.68,.62,.63,white);
  ball(0,1.45,0,.72,.17,.68,green);
  box(.39,1.15,-.615,.22,.69,.12,green,.19);
  for(const y of [.89,1.01])box(.44,y,-.681,.22,.044,.02,gold,.19,true);
  for(const side of [-1,1]){
    ball(side*.24,2,-.585,.06,.084,.047,dark);
    ball(side*.24-.013,2.03,-.627,.016,.019,.01,white,0,true);
    ball(side*.4,1.86,-.498,.109,.065,.055,'#ff9291');
    ball(side*.78,1.23,-.22,.17,.46,.17,green,-side*.75);
    ball(side*1.02,1.53,-.29,.21,.19,.22,red);
    ball(side*.885,1.6,-.41,.085,.104,.104,red);
  }
  ball(0,1.9,-.66,.08,.075,.153,'#ff802c');
  for(let i=-2;i<=2;i++)ball(i*.062,1.75+i*i*.014,-.608,.022,.021,.022,dark);
  ball(0,2.46,0,.62,.42,.57,red);
  ball(.34,2.71,0,.41,.19,.33,red,-.39);
  ball(.68,2.59,0,.172,.172,.172,white,0,true);
  ball(0,2.36,0,.694,.14,.626,white);
  for(const v of [-1,1]){
    box(0,.87,v*.719,.68,.31,.09,red);
    box(0,.895,v*.77,.5,.079,.025,dark);
    box(0,.97,v*.794,.57,.042,.09,gold,0,true);
    // A two-sided cream envelope and wax seal resting on a mitten.
    box(-1.02,1.87,-.29,.69,.47,.085,'#fff2cf',0,true);
    for(const side of [-1,1])box(-1.02+side*.165,1.985,-.29+v*.051,.4,.031,.018,red,side*.58);
    ball(-1.02,1.866,-.29+v*.073,.084,.084,.027,red);
    ball(-1.02,1.866,-.29+v*.1,.035,.035,.012,gold,0,true);
  }
}

const POST_GAP = 2.1;
const ROPE_HEIGHTS = [1.98, 1.24];
const SLOTS_PER_ROPE = 6;
export const SLIPS_MAX = ROPE_HEIGHTS.length * SLOTS_PER_ROPE;
/** Where a board's floating label sits, above the roof plank. */
export const NOTE_BOARD_LABEL_HEIGHT = 3.25;

const WOOD = '#8a5a3c';
const WOOD_DARK = '#5a3a2a';
const ROOF = '#4a4744';
const FOOTING = '#cfc8b9';
const ROPE = '#ead9ad';
/** Dyed paper: plain, rose, green, blue, yellow, white, plum. */
const PAPER = ['#fff4d6', '#f6a59b', '#8fd09b', '#8fbff2', '#f7d05c', '#ffffff', '#e5a9d6'];
/** Which place on the ropes each new note takes: spread out, so three notes do not hang in a clump. */
const FILL_ORDER = [2, 9, 4, 7, 0, 11, 5, 6, 1, 10, 3, 8];

/** The frames, into the batch of things that stand still. Local -z is the side a board faces. */
export function addNoteBoardFrames(batch: Batch): void {
  const bulb=new THREE.SphereGeometry(1,8,5);
  for (const board of NOTE_BOARDS) {
    if(previewSnowMail){snowPost(batch,board);continue}
    const ground = heightAt(board.x, board.z);
    const cos = Math.cos(board.r);
    const sin = Math.sin(board.r);
    const box = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, color: string) => {
      batch.box('flat', board.x + lx * cos + lz * sin, ground + ly, board.z - lx * sin + lz * cos, sx, sy, sz, color, { rotY: board.r });
    };
    for (const side of [-1, 1]) {
      box((side * POST_GAP) / 2, 0.09, 0, 0.36, 0.18, 0.36, FOOTING);
      box((side * POST_GAP) / 2, 1.27, 0, 0.14, 2.18, 0.14, WOOD);
    }
    const color=board.place==='yi'?'#255481':board.place==='sejong'?'#b52b32':'#17644f';
    const dot=(u:number,h:number,v:number,r:number,c:string)=>{
      batch.add('glow',bulb,trs(board.x+u*cos+v*sin,ground+h,board.z-u*sin+v*cos,0,0,0,r),c);
    };
    for(const side of [-1,1]){
      for(let i=0;i<10;i++)box(side*1.05,.31+i*.21,0,.176,.21,.176,i%2?'#d82834':'#fff4e0');
      box(side*.81,.39,0,.52,.59,.45,color);
      box(side*.81,.39,0,.09,.61,.46,'#f2c24e');
      box(side*.81,.49,0,.54,.09,.47,'#f2c24e');
    }
    for(let j=-12;j<=12;j++){
      const u=j*.113,h=2.94-.34*Math.abs(u);
      box(u,h,0,.123,.24,.62,color);
      dot(u,h+.12,-.22,.103,'#fffbeb');
      dot(u,h+.12,.22,.103,'#fffbeb');
      if(j%2===0)for(const v of [-.34,.34])dot(u,h-.07,v,.052,j%4?'#ffbb56':'#fff5cc');
    }
    for(const v of [-.34,.34]){
      dot(0,2.65,v,.226,'#fff8ec');
      for(const side of [-1,1])dot(side*.07,2.67,v*1.61,.026,'#282036');
      dot(0,2.6,v*1.65,.047,'#ff8b3c');
      dot(0,2.86,v,.148,'#e42e41');dot(.13,2.94,v,.069,'#fffaf0');
    }
    box(0, 2.4, 0, POST_GAP + 0.5, 0.12, 0.17, WOOD_DARK);
    box(0, 2.5, 0, POST_GAP + 0.76, 0.07, 0.32, ROOF);
    for (const y of ROPE_HEIGHTS) box(0, y, 0, POST_GAP, 0.05, 0.05, ROPE);
    // Where one writes: a shelf on the right-hand post with paper and an ink pot.
    box(-POST_GAP / 2, 0.98, -0.25, 0.44, 0.05, 0.4, WOOD);
    box(-POST_GAP / 2 - 0.04, 1.03, -0.27, 0.2, 0.05, 0.27, '#fffdf5');
    box(-POST_GAP / 2 + 0.14, 1.06, -0.2, 0.08, 0.11, 0.08, '#2f2a28');
  }
}

type Slip = { base: THREE.Matrix4; hang: THREE.Matrix4; phase: number; color: THREE.Color };

/** A small repeatable random source, so every visitor sees the same slips. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export type NoteBoardSlips = Animated & {
  /** Hangs as many slips at each place as it has notes. */
  setCounts: (counts: Record<string, number>) => void;
};

export function createNoteBoardSlips(): NoteBoardSlips {
  const slips: Slip[][] = NOTE_BOARDS.map((board, boardIndex) => {
    const random = seeded(977 + boardIndex * 131);
    const boardMatrix = new THREE.Matrix4().makeRotationY(board.r).setPosition(board.x, heightAt(board.x, board.z), board.z);
    const list: Slip[] = [];
    for (let order = 0; order < SLIPS_MAX; order++) {
      const slot = FILL_ORDER[order];
      const rope = Math.floor(slot / SLOTS_PER_ROPE);
      const along = slot % SLOTS_PER_ROPE;
      const width = 0.21 + random() * 0.05;
      const height = 0.44 + random() * 0.14;
      const x = -0.75 + along * 0.3 + (random() - 0.5) * 0.05;
      const tilt = (random() - 0.5) * 0.16;
      const base = boardMatrix.clone().multiply(new THREE.Matrix4().makeTranslation(x, ROPE_HEIGHTS[rope] - 0.02, 0));
      // Hinged at its top edge: turned a little, moved down by half its height, then sized.
      const hang = new THREE.Matrix4()
        .makeRotationZ(tilt)
        .multiply(new THREE.Matrix4().makeTranslation(0, -height / 2, 0))
        .multiply(new THREE.Matrix4().makeScale(width, height, 1));
      list.push({ base, hang, phase: random() * Math.PI * 2, color: new THREE.Color(PAPER[Math.floor(random() * PAPER.length)]) });
    }
    return list;
  });

  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), NOTE_BOARDS.length * SLIPS_MAX);
  mesh.name = 'note-slips';
  mesh.visible = !previewSnowMail;
  // The slips are spread over the whole map and most are folded away to nothing: not worth a bounding test.
  mesh.frustumCulled = false;
  const shown = NOTE_BOARDS.map(() => 0);
  const nothing = new THREE.Matrix4().makeScale(0, 0, 0);
  const swing = new THREE.Matrix4();
  const matrix = new THREE.Matrix4();

  const place = (boardIndex: number, timeSec: number) => {
    for (let order = 0; order < SLIPS_MAX; order++) {
      const slip = slips[boardIndex][order];
      const index = boardIndex * SLIPS_MAX + order;
      if (order >= shown[boardIndex]) {
        mesh.setMatrixAt(index, nothing);
        continue;
      }
      swing.makeRotationX(Math.sin(timeSec * 1.5 + slip.phase) * 0.14 + Math.sin(timeSec * 0.6 + slip.phase * 2) * 0.06);
      mesh.setMatrixAt(index, matrix.copy(slip.base).multiply(swing).multiply(slip.hang));
    }
  };

  slips.forEach((list, boardIndex) => {
    list.forEach((slip, order) => mesh.setColorAt(boardIndex * SLIPS_MAX + order, slip.color));
    place(boardIndex, 0);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return {
    object: mesh,
    setCounts(counts) {
      NOTE_BOARDS.forEach((board, boardIndex) => {
        shown[boardIndex] = Math.max(0, Math.min(SLIPS_MAX, Math.floor(counts[board.place] ?? 0)));
        place(boardIndex, 0);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    update(timeSec, _dtSec, camera) {
      let moved = false;
      NOTE_BOARDS.forEach((board, boardIndex) => {
        if (shown[boardIndex] === 0 || Math.hypot(board.x - camera.position.x, board.z - camera.position.z) > 48) return;
        place(boardIndex, timeSec);
        moved = true;
      });
      if (moved) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
