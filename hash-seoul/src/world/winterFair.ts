import * as THREE from 'three';
import { CAROUSEL, TIME_WHEEL } from '../../shared/map.ts';
import { Batch, trs } from './batch.ts';

const gold = '#ffbe50', ruby = '#ba182a', cream = '#fff1ce', pine = '#185344';
const ball = new THREE.SphereGeometry(1, 10, 7);
const drum = new THREE.CylinderGeometry(1, 1, 1, 48);
const rod = new THREE.CylinderGeometry(1, 1, 1, 8);
const box = new THREE.BoxGeometry();
const ring = new THREE.TorusGeometry(1, .018, 6, 64);
const tau = Math.PI * 2;

// The round clock motifs on the 2026 poster. Both hands are stopped at midnight.
function clock(b: Batch, x: number, y: number, z: number, r: number) {
  b.add('flat', drum, trs(x,y,z,Math.PI/2,0,0,r,.16,r),ruby);
  b.add('glow', drum, trs(x,y,z+.09,Math.PI/2,0,0,r*.9,.05,r*.9),cream);
  for (let i=0;i<12;i++) {
    const a=tau*i/12;
    b.add('flat', box, trs(x+Math.sin(a)*r*.72,y+Math.cos(a)*r*.72,z+.14,0,0,-a,.05,r*.16,.05),pine);
  }
  b.box('flat',x,y+r*.29,z+.16,.07,r*.62,.05,pine);
  b.add('flat',ball,trs(x,y,z+.2,0,0,0,.09),ruby);
}

export function addFair(group: THREE.Group, b: Batch, glow: THREE.Material) {
  const {x,z}=CAROUSEL;
  const rotor = new THREE.Group();
  rotor.position.set(x,0,z);
  group.add(rotor);
  const ride = new Batch();
  for (const [y,r,h,c] of [[.19,5,.38,ruby],[.4,4.92,.07,gold],[.48,4.8,.09,cream],[4.2,4.9,.5,ruby],[4.5,5,.14,gold]] as const)
    ride.add('flat',drum,trs(0,y,0,0,0,0,r,h,r),c);
  ride.add('flat',drum,trs(0,2.25,0,0,0,0,1,4,1),pine);
  for(let i=0;i<24;i++) {
    const a=i*tau/24;
    const wedge = new THREE.CylinderGeometry(.42,5,1.95,3,1,true,a,tau/24);
    ride.add('flat',wedge,trs(0,5.5,0),i%2?ruby:cream);
    wedge.dispose();
    ride.add('glow',ball,trs(Math.sin(a)*4.92,4.2,Math.cos(a)*4.92,0,0,0,.12),gold);
    const f=a+tau/48;
    ride.add('glow',ball,trs(Math.sin(f)*4.98,.21,Math.cos(f)*4.98,0,0,0,.07),cream);
  }
  ride.add('glow',ball,trs(0,6.75,0,0,0,0,.4),gold);
  // Reindeer travel tangentially with the turntable, in two alternating strides.
  for(let i=0;i<8;i++){
    const a=i*tau/8, y=1.6+.22*(i%2);
    const pose=new THREE.Matrix4().makeRotationY(a);
    const part=(geo:THREE.BufferGeometry,u:number,h:number,v:number,sx:number,sy:number,sz:number,color:string,tilt=0)=>{
      ride.add(color===gold?'glow':'flat',geo,trs(u,h,3.35+v,0,0,tilt,sx,sy,sz).premultiply(pose),color);
    };
    part(rod,0,2.3,0,.05,3.6,.05,gold);
    part(ball,0,y,0,.86,.42,.34,cream);
    part(ball,0,y+.26,0,.42,.22,.37,ruby);
    part(ball,.61,y+.41,0,.25,.64,.22,cream,-.46);
    part(ball,.94,y+.85,0,.4,.26,.24,cream);
    part(ball,1.3,y+.85,0,.115,.115,.115,'#ff2930');
    for(const side of [-1,1]){
      part(ball,.98,y+.93,side*.215,.05,.05,.05,'#24191b');
      part(rod,.65,y+1.28,side*.15,.045,.56,.045,gold,.38);
      part(rod,.74,y+1.32,side*.15,.035,.28,.035,gold,-.6);
      for(const leg of [-1,1]) part(rod,leg*.55,y-.45,side*.16,.09,.74,.09,cream,leg*(.35+side*.22));
    }
  }
  const flat = new THREE.MeshLambertMaterial({vertexColors:true});
  // The lamps under the canopy illuminate the ride even when the street is dark.
  flat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight += diffuseColor.rgb * vec3(0.58,0.41,0.28);\n#include <opaque_fragment>');
  };
  for(const mesh of ride.build({flat,glow} as never)) rotor.add(mesh);
  const X=TIME_WHEEL.x, Z=TIME_WHEEL.z;
  for(const side of [-1,1]){
    b.add('flat',box,trs(X+side*1.65,3.3,Z,0,0,side*.465,.32,7.45,.42),pine);
    b.add('glow',ring,trs(X,6.6,Z+side*.32,0,0,0,5.3),gold);
  }
  for(let i=0;i<12;i++){
    const a=i*tau/12, dx=Math.sin(a),dy=Math.cos(a);
    b.add('flat',box,trs(X+dx*2.6,6.6+dy*2.6,Z,0,0,-a,.12,5.3,.12),ruby);
    const u=X+dx*5.3,h=6.6+dy*5.3;
    b.box('flat',u,h-.4,Z,1.12,.62,.94,i%2?pine:ruby);
    b.box('glow',u,h+.09,Z,.91,.41,.81,cream);
    b.box('flat',u,h+.36,Z,1.19,.14,1,gold);
  }
  clock(b,X,6.6,Z+.46,1.64);
  clock(b,-2,8.55,432,1.12);
  // The clock tower rises from the left entrance pier.
  b.box('flat',-12,7,432,2.15,3.3,2.15,ruby);
  for(const h of [5.36,8.68]) b.box('glow',-12,h,432,2.42,.15,2.42,gold);
  for(const side of [-1,1]) b.box('glow',-12+side*.99,7,433.1,.08,3.2,.08,cream);
  const roof = new THREE.ConeGeometry(1,1,4);
  b.add('flat',roof,trs(-12,9.68,432,0,Math.PI/4,0,1.92,2,1.92),pine);
  roof.dispose();
  b.add('glow',ball,trs(-12,10.75,432,0,0,0,.21),gold);
  clock(b,-12,7.1,433.14,.9);
  return (seconds:number)=>{rotor.rotation.y=seconds*.27;};
}
