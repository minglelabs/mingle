import * as THREE from 'three';
import { SEOUL_OFFSET_MS } from '../../shared/seoul.ts';
import { GATE } from '../../shared/map.ts';

/** Seoul's hours, minutes and seconds at this moment. */
export function seoulTime(ms: number): { hour: number; minute: number; second: number } {
  const date = new Date(ms + SEOUL_OFFSET_MS);
  return { hour: date.getUTCHours(), minute: date.getUTCMinutes(), second: date.getUTCSeconds() };
}

/** Where each hand points, in turns from twelve o'clock (clockwise). */
export function handTurns(ms: number): { hour: number; minute: number; second: number } {
  const { hour, minute, second } = seoulTime(ms);
  return { hour: ((hour % 12) + minute / 60) / 12, minute: (minute + second / 60) / 60, second: second / 60 };
}

export function marketClock(){
  const group=new THREE.Group();
  group.name='market-clock';
  group.position.set(GATE.x,6.52,GATE.z+1.56);
  function hand(name:string,len:number,width:number,z:number,color:string){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(width,len+.09,.026).translate(0,(len-.09)/2,0),new THREE.MeshBasicMaterial({color}));
    mesh.name='clock-'+name;
    mesh.position.z=z;
    group.add(mesh);
    return mesh;
  }
  const hour=hand('hour',.55,.105,0,'#1d2840');
  const minute=hand('minute',.84,.062,.03,'#1d2840');
  const second=hand('second',.87,.025,.06,'#cf163a');
  let last=-1;
  function update(ms:number){
    const tick=Math.floor(ms/1000);
    if(tick===last)return;
    last=tick;
    const turns=handTurns(ms);
    hour.rotation.z=-2*Math.PI*turns.hour;
    minute.rotation.z=-2*Math.PI*turns.minute;
    second.rotation.z=-2*Math.PI*turns.second;
  }
  update(Date.now());
  return {group,update};
}
