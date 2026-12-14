import * as THREE from 'three';
import { NOTE_BOARDS, heightAt } from '../../shared/map.ts';
import { trs, type Batch } from './batch.ts';

export const NOTE_BOARD_LABEL_HEIGHT = 3.25;

// Local -Z faces visitors. The snowman and notebook share the existing guestbook hit area.
export function addNoteBoardFrames(batch: Batch): void {
  for(const board of NOTE_BOARDS) snowPost(batch,board);
}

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
    ball(side*.74,1.09,-.35,.185,.43,.2,green,-side*.47);
    ball(side*.863,1.13,-.617,.186,.164,.31,green);
    ball(side*.85,1.13,-.82,.197,.212,.194,red);
    ball(side*.741,1.17,-.957,.096,.127,.096,red);
    ball(side*.884,1.16,-.623,.193,.19,.087,white);
  }
  ball(0,1.9,-.66,.08,.075,.153,'#ff802c');
  for(let i=-2;i<=2;i++)ball(i*.062,1.75+i*i*.014,-.608,.022,.021,.022,dark);
  ball(0,2.46,0,.62,.42,.57,red);
  ball(.34,2.71,0,.41,.19,.33,red,-.39);
  ball(.68,2.59,0,.172,.172,.172,white,0,true);
  ball(0,2.36,0,.694,.14,.626,white);
  // A stitched red cover with a brass spine, ruled pages and a bookmark.
  for(const side of [-1,1]){
    const rot=side*.092;
    box(side*.398,1.067,-.798,.835,.885,.104,red,rot);
    box(side*.377,1.079,-.862,.747,.766,.064,'#ffdfa1',rot);
    box(side*.368,1.1,-.909,.708,.709,.036,'#fffae5',rot,true);
    for(let i=0;i<4;i++)
      box(side*.358,1.151-i*.092,-.935,i===3?.31:.49,.019,.012,'#91877e',rot,true);
    box(side*.36,1.267,-.935,.452,.033,.012,green,rot);
  }
  box(0,1.038,-.925,.04,.762,.026,gold);
  box(.535,.743,-.95,.088,.336,.019,red);
  for(const side of [-1,1])ball(-.36+side*.046,1.355,-.944,.058,.051,.017,red);
  box(-.36,1.324,-.944,.094,.094,.025,red,Math.PI/4);
  // A pencil tucked behind the mitten.
  box(-.996,1.433,-.805,.082,.578,.078,gold,.24,true);
  box(-1.071,1.726,-.805,.087,.084,.082,'#ff9aa4',.24,true);
  box(-1.054,1.662,-.805,.089,.047,.085,white,.24);
  for(const y of [.36,.545])ball(0,y,-.666,.055,.055,.05,dark);
}
