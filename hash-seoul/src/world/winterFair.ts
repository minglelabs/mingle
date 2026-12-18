import { HORSES, TRACK, horseHeight, spinAngle } from '../../shared/carousel.ts';
import * as THREE from 'three';
import { CAROUSEL, TIME_WHEEL, GATE, GIVING_TOWER, LIGHT_SHEEP, LIGHT_PATH, LIGHT_POSTS, BREAD_STALL } from '../../shared/map.ts';
import { Batch, trs } from './batch.ts';

const gold = '#ffbe50', ruby = '#ba182a', cream = '#fff1ce', pine = '#185344';
const ball = new THREE.SphereGeometry(1, 10, 7);
const drum = new THREE.CylinderGeometry(1, 1, 1, 48);
const rod = new THREE.CylinderGeometry(1, 1, 1, 8);
const box = new THREE.BoxGeometry();
const ring = new THREE.TorusGeometry(1, .018, 6, 64);
const tau = Math.PI * 2;

function panel(group:THREE.Group,x:number,y:number,z:number,w:number,h:number,text:string,bg=ruby,ink=cream,turn=0){
  const c=document.createElement('canvas');
  c.width=512;c.height=Math.round(512*h/w);
  const ctx=c.getContext('2d')!;
  ctx.fillStyle=bg;ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='bold '+Math.floor(c.height*.69)+'px sans-serif';
  ctx.fillText(text,256,c.height*.53,490);
  const map=new THREE.CanvasTexture(c); map.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map}));
  mesh.position.set(x,y,z);mesh.rotation.y=turn; group.add(mesh);
  return (label:string)=>{
    ctx.fillStyle=bg;ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle=ink;ctx.fillText(label,256,c.height*.53,490);
    map.needsUpdate=true;
  };
}
function clock(b:Batch,x:number,y:number,z:number,r:number,wheel=false){
  b.add('flat',drum,trs(x,y,z,Math.PI/2,0,0,r,.18,r),ruby);
  b.add('glow',drum,trs(x,y,z+.11,Math.PI/2,0,0,r*.92,.05,r*.92),wheel?'#fff6df':'#dcf5ff');
  for(let i=0;i<60;i++){
    const a=tau*i/60;
    b.add('flat',box,trs(x+Math.sin(a)*r*.77,y+Math.cos(a)*r*.77,z+.15,0,0,-a,.024,i%5?.04:.18,.035),ruby);
  }
  if(wheel)for(const a of [0,tau*8/12]){
    const len=4.3;
    b.add('glow',box,trs(x+Math.sin(a)*len/2,y+Math.cos(a)*len/2,z+.21,0,0,-a,.09,len,.06),'#91dcff');
  }
  b.add('flat',ball,trs(x,y,z+.26,0,0,0,.12),ruby);
}

export function addFair(group: THREE.Group, b: Batch, glow: THREE.Material) {
  const {x,z}=CAROUSEL;
  const rotor = new THREE.Group();
  rotor.position.set(x,0,z);
  group.add(rotor);
  const ride = new Batch();
  for (const [y,r,h,c] of [[.19,5,.38,ruby],[.4,4.92,.07,gold],[.48,4.8,.09,cream],[5,4.9,.5,ruby],[5.3,5,.14,gold]] as const)
    ride.add('flat',drum,trs(0,y,0,0,0,0,r,h,r),c);
  ride.add('flat',drum,trs(0,2.65,0,0,0,0,1,4.8,1),pine);
  for(let i=0;i<24;i++) {
    const a=i*tau/24;
    const wedge = new THREE.CylinderGeometry(.42,5,1.95,3,1,true,a,tau/24);
    ride.add('flat',wedge,trs(0,6.3,0),i%2?ruby:cream);
    wedge.dispose();
    ride.add('glow',ball,trs(Math.sin(a)*4.92,5,Math.cos(a)*4.92,0,0,0,.12),gold);
    const f=a+tau/48;
    ride.add('glow',ball,trs(Math.sin(f)*4.98,.21,Math.cos(f)*4.98,0,0,0,.07),cream);
  }
  ride.add('glow',ball,trs(0,7.55,0,0,0,0,.4),gold);
  // Reindeer travel tangentially with the turntable, in two alternating strides.
  for(let i=0;i<HORSES;i++){
    const a=i*tau/HORSES, y=horseHeight(i);
    const pose=new THREE.Matrix4().makeRotationY(a);
    const part=(geo:THREE.BufferGeometry,u:number,h:number,v:number,sx:number,sy:number,sz:number,color:string,tilt=0)=>{
      ride.add(color===gold?'glow':'flat',geo,trs(u,h,TRACK+v,0,0,tilt,sx,sy,sz).premultiply(pose),color);
    };
    part(rod,-.73,2.7,0,.05,4.4,.05,gold);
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
  const {x:X,z:Z}=TIME_WHEEL;
  for(const side of [-1,1]){
    b.add('flat',ring,trs(X,6.6,Z+side*.42,0,0,0,5.3),ruby);
    for(let i=0;i<128;i++){
      const a=i*tau/128;
      b.add('glow',rod,trs(X+5.3*Math.sin(a),6.6+5.3*Math.cos(a),Z+side*.52,Math.PI/2,0,0,.073,.06,.073),gold);
    }
  }
  for(let i=0;i<8;i++){
    const a=i*tau/8,dx=Math.sin(a),dy=Math.cos(a);
    b.add('flat',box,trs(X+dx*2.6,6.6+dy*2.6,Z,0,0,-a,.12,5.3,.12),ruby);
    for(let k=5;k<16;k++)b.add('glow',ball,trs(X+dx*k*.31,6.6+dy*k*.31,Z+.09,0,0,0,.064),gold);
    const u=X+dx*5.3,h=6.6+dy*5.3;
    b.box('flat',u,h-.24,Z,1.36,.34,.94,ruby);
    for(const side of [-1,1]){
      b.box('glow',u,h-.51,Z+side*.49,1.56,.07,.07,gold);
      b.add('flat',box,trs(u+side*.68,h+.03,Z,0,0,-side*.4,.16,.78,1),gold);
      b.add('glow',ball,trs(u+side*.85,h+.38,Z,0,0,0,.13),gold);
    }
  }
  b.add('flat',new THREE.CylinderGeometry(.32,1.7,6.6,4),trs(X,3.3,Z+.65,0,Math.PI/4),cream);
  panel(group,X,1.7,Z+1.87,1.65,.43,'Gwanghwamun');
  clock(b,X,6.6,Z+1,1.38,true);
  return (ms:number)=>{rotor.rotation.y=spinAngle(ms);};
}

export function fieldDecor(group:THREE.Group,b:Batch,tx:number,tz:number){
  const roof=new THREE.ConeGeometry(1,1,4);
  const star=new THREE.OctahedronGeometry();
  const orb=(x:number,y:number,z:number,r:number,color:string)=>b.add('glow',ball,trs(x,y,z,0,0,0,r),color);
  const peak=(x:number,y:number,z:number,r:number)=>{
    b.add('flat',roof,trs(x,y,z,0,Math.PI/4,0,r,r*.61,r),ruby);
    orb(x,y+r*.32,z,.11,gold);
  };
  const sparkle=(x:number,y:number,z:number,r:number,c:string)=>{
    for(let i=0;i<4;i++)b.add('glow',star,trs(x,y,z,0,0,i*Math.PI/4,.17*r,i%2?r*.68:r,.13*r),c);
  };
  // The central information window divides two walk-through portals.
  const {x,z}=GATE;
  b.box('flat',x,4,z,5,8,2.6,cream);
  peak(x,9,z,4);
  sparkle(x,10.85,z,.78,'#eeffff');
  clock(b,x,6.52,z+1.36,1.18);
  b.box('flat',x,2.23,z+1.31,4,2.7,.09,ruby);
  b.box('glow',x,2.23,z+1.4,3.65,2.35,.1,'#ffce78');
  for(let i=0;i<19;i++){
    const u=x-1.8+i*.2;
    const h=.52+.42*Math.cos(i*Math.PI/9);
    b.box('flat',u,3.45-h/2,z+1.5,.21,h,.12,i%2?ruby:'#831327');
    b.box('flat',u,4.52,z+1.65,.065,.95,.08,'#693328');
    orb(u,5,z+1.65,.068,cream);
  }
  for(const h of [4,5,8])b.box('flat',x,h,z,5.4,.16,3.5,'#952d2e');
  panel(group,x,.65,z+1.43,3.6,.61,'종합안내소');
  panel(group,x,4.45,z+1.79,3,.65,'광화문 마켓');
  for(const side of [-1,1]){
    const u=x+side*9;
    b.box('flat',u,2.8,z,2.5,5.6,2.6,cream);
    for(let j=-1;j<=1;j++)b.box('flat',u+j*.94,5.83,z,.58,.5,2.6,cream);
    b.box('flat',u,2.65,z+1.35,1.4,3.9,.11,ruby);
    b.add('flat',ring,trs(u,3.6,z+1.5,0,0,0,.56),pine);
    b.box('flat',x+side*5.12,4.95,z,5.32,1.08,2,cream);
    for(let j=0;j<=32;j++){
      const f=j/32,px=x+side*(2.45+f*5.35),py=4.43-1.62*(1-Math.sin(Math.PI*f));
      b.box('flat',px,(py+4.5)/2,z,.18,4.52-py,2,cream);
      orb(px,py,z+1.07,.081,gold);
      const gy=5.53-.6*Math.sin(f*Math.PI);
      b.add('flat',ball,trs(px,gy,z+1.15,0,0,0,.21),pine);
      if(j%3===0)orb(px,gy-.13,z+1.33,.105,j%2?gold:ruby);
    }
  }
  for(let i=0;i<12;i++){
    const a=i*2.4,y=4+i*.64,r=3.97-(y-1.75)*.316;
    sparkle(tx+Math.sin(a)*r,y,tz+Math.cos(a)*r,.34,'#ff233b');
  }

  panel(group,-44,3.4,351.3,3,.9,'J.Tree',pine,cream);
  for(const side of [-1,1]){
    const x=-44+side*4.1;
    b.add('flat',new THREE.ConeGeometry(1.83,5.7,14),trs(x,2.88,349),pine);
    sparkle(x,5.96,349,.48,cream);
    for(let i=0;i<138;i++){
      const r=1.89*(1-i/142),a=i*2.4;
      orb(x+r*Math.cos(a),.14+i*.04,349+r*Math.sin(a),i%7?.047:.135,i%7?cream:i%2?gold:ruby);
    }
  }
  // The game gauge fills over the first hundred hearts; the count remains uncapped.
  const {x:gx,z:gz}=GIVING_TOWER;
  const brick='#c4232d';
  for(const side of [-1,1]){
    b.box('flat',gx+side*2.25,1.7,gz,1.9,3.4,2,brick);
    orb(gx+side*2.25,2.25,gz+1.14,.16,gold);
  }
  b.box('flat',gx,4,gz,6.4,1.3,2,brick);
  b.box('flat',gx,8,gz,4.3,7,2,brick);
  for(const h of [4.67,11.52])b.box('glow',gx,h,gz,h<5?6.7:4.62,.16,2.22,cream);
  for(let j=0;j<21;j++){
    b.box('flat',gx,4.88+j*.32,gz+1,4.3,.02,.03,'#6a1022');
    for(let k=-2;k<=2;k++)b.box('flat',gx+k*.89+(j%2-.5)*.44,5.04+j*.32,gz+1,.02,.31,.03,'#6a1022');
  }
  for(let i=0;i<3;i++)orb(gx+.42*Math.sin(i*tau/3),12.61+.42*Math.cos(i*tau/3),gz,.38,'#ff1f27');
  panel(group,gx,3.99,gz+1.05,5.98,.68,'기부로 바꾸는 행복한 내일');
  const display=panel(group,gx,10.95,gz+1.06,3.45,.72,'나눔온도',cream,ruby);
  b.box('glow',gx,7.83,gz+1.1,.71,5.35,.12,cream);
  const fill=new THREE.Mesh(new THREE.BoxGeometry(.43,1,.08),new THREE.MeshBasicMaterial({color:'#ff9914'}));
  group.add(fill);
  for(let i=0;i<=10;i++)panel(group,gx+1.15,5.2+i*.5,gz+1.1,.45,.24,String(i*10),brick,cream);
  for(const side of [-1,1]){
    for(let k=0;k<12;k++){
      const a=k*Math.PI/24;
      b.add('flat',box,trs(gx+side*1.5*Math.cos(a),2.16+1.5*Math.sin(a),gz+1.02,0,0,side*a,.48,.2,.16),k%2?ruby:'#a62322');
    }
    for(let i=0;i<3;i++)b.add('glow',box,trs(gx+side*1.45,side>0?8.9:6,gz+1.14,0,0,i*Math.PI/3,.07,.79,.045),cream);
    b.add('glow',box,trs(gx+side*.13,12.04,gz,0,0,-side*.42,.15,1.05,.15),'#20a56e');
    for(let i=0;i<4;i++)b.box('flat',gx+side*(2.2+i*.12),4.96-i*.12,gz,.34,.25,2,brick);
    for(let i=0;i<10;i++)b.box('flat',gx+side*2.25,.22+i*.32,gz+1.01,1.9,.023,.045,'#7e1924');
  }
  for(let i=-10;i<=10;i++)orb(gx+i*.22,11.56,gz+1.02,.145,cream);
  orb(gx,5.24,gz+1.19,.36,'#ff1021');
  for(let i=0;i<=20;i++){
    b.box('glow',gx+.68,5.2+i*.25,gz+1.08,i%2?.19:.4,.025,.04,cream);
    if(i%4===0)for(const s of [-1,1])orb(gx+s*1.81,5.2+i*.25,gz+1.15,.11,gold);
  }
  const {x:sx,z:sz}=LIGHT_SHEEP;
  // Light Cloud: hollow balloon barrel, domed rear and four raised feet.
  // One instanced draw keeps the hundreds of spheres out of the static triangle batch.
  const rows = 21, around = 20;
  const balloons = new THREE.InstancedMesh(ball, new THREE.MeshStandardMaterial({
    roughness:.4, emissive:0xb92a74, emissiveIntensity:.32
  }), rows*around+2*(14+8+1+6));
  balloons.name='Light Cloud';
  balloons.position.set(sx,0,sz);
  let n=0;
  const tint=new THREE.Color();
  function bubble(x:number,y:number,z:number,r:number,shade:number){
    balloons.setMatrixAt(n,trs(x,y,z,0,0,0,r,r,r));
    balloons.setColorAt(n++,tint.setHSL(.91,.95,shade));
  }
  function hoop(count:number,r:number,z:number){
    for(let i=0;i<count;i++){
      const a=tau*i/count;
      bubble(r*Math.sin(a),6.25+r*Math.cos(a),z,.45,.72+.095*Math.cos(a)+.018*(i%2));
    }
  }
  for(let row=0;row<rows;row++) hoop(around,2.15,-row*.7);
  for(const side of [-1,1]){
    hoop(14,1.47,-7+side*7.18);
    hoop(8,.78,-7+side*7.32);
    bubble(0,6.25,-7+side*7.36,.48,.78);
    for(const offset of LIGHT_SHEEP.legOffsets){
      const x=side*LIGHT_SHEEP.legX;
      for(let i=0;i<3;i++) bubble(x,1.9+i*.9,offset,.53,.68+.025*i);
      b.add('flat',new THREE.CylinderGeometry(.68,Math.SQRT2*LIGHT_SHEEP.footHalf,1.5,4),
        trs(sx+x,.75,sz+offset,0,Math.PI/4,0,1),'#ffcfdf');
      b.box('flat',sx+x,.22,sz+offset,1.44,.44,1.44,'#233969');
    }
  }
  balloons.count=n;
  group.add(balloons);
  b.add('glow',ball,trs(sx,6.43,sz+.54,0,0,0,1.96,1.74,1.06),'#ffe4ab');
  for(const side of [-1,1]){
    b.add('glow',ball,trs(sx+side*2.18,6.61,sz+.74,0,0,-side*.23,.9,.39,.29),'#ffcd9a');
    orb(sx+side*.86,6.77,sz+1.48,.22,'#192339');
    orb(sx+side*.81,6.83,sz+1.67,.054,cream);
    orb(sx+side*1.14,6.21,sz+1.36,.23,'#ef8892');
    for(let j=0;j<13;j++)orb(sx+side*(.26+.26*Math.cos(j*Math.PI/12)),6.19-.21*Math.sin(j*Math.PI/12),sz+1.61,.04,'#192339');
  }
  orb(sx,6.33,sz+1.58,.16,'#192339');
  const signZ=sz+LIGHT_SHEEP.signZ;
  ['GWANGHWAMUN','SEOUL LIGHT','2026'].forEach((t,i)=>{
    const w=[7.88,6,2.46][i], y=.55+i*.82;
    b.box('flat',sx,y,signZ,w,.83,.76,'#122443');
    panel(group,sx,y,signZ+.39,w,.83,t,'#132950','#e5f9ff');
  });
  b.box('flat',sx,.08,signZ,8,.16,.8,'#122443');
  const {x:ax,z1}=LIGHT_PATH;
  const ice=['#80cbff','#aba3ff','#f5ceff','#ff8fce','#6eefef'];
  const glitter=new THREE.OctahedronGeometry();
  for(const side of [-1,1]){
    const px=ax+side*LIGHT_PATH.half;
    for(const [i,v] of LIGHT_POSTS.entries()){
      b.box('flat',px,.12,v,.68,.24,.65,pine);
      for(let j=0;j<7;j++){
        b.box('glow',px,.56+j*.74,v,.39,.72,.39,ice[(i+j)%5]);
        b.box('glow',px-side*.18,.56+j*.74,v+.2,.035,.72,.04,cream);
      }
      orb(px,.29,v+.24,.16,cream);
    }
    b.box('glow',px,6.1,z1,.54,2.15,.87,'#afcaff');
  }
  for(let i=0;i<=60;i++){
    const angle=(i/60-.5)*Math.PI;
    const u=ax+4*Math.sin(angle),h=5.12+2.18*Math.cos(angle);
    b.add('glow',box,trs(u,h,z1,0,0,-angle,.23,.33,.82),ice[Math.floor(i/6)%5]);
    if(i%2===0)orb(u,h,z1+.44,.09,cream);
  }
  // One merged canopy, with fine strands and alternating pools of light.
  for(let i=0;i<=100;i++){
    const v=z1-i*.3;
    for(let k=0;k<39;k++){
      const dx=(k-19)*.205;
      const h=.32+.28*(1+Math.cos(i*.45+k*.12))+.24*(1+Math.sin(i*1.4+k*11))+.45*(1-dx*dx/16);
      const c=ice[Math.floor(2+1.85*Math.sin(i*.16+k*.09))];
      b.box('glow',ax+dx,5.34-h/2,v,.026,h,.028,c);
      if((k+i*3)%7===0)b.add('glow',glitter,trs(ax+dx,5.34-h,v,0,0,0,.058,.115,.058),cream);
    }
  }
  for(let i=0;i<115;i++){
    const u=ax+Math.sin(i*13)*3.15,v=LIGHT_PATH.z0-i*.24;
    b.add('glow',ball,trs(u,.04,v,0,i,0,.16+.08*Math.sin(i),.009,.055),ice[i%5]);
  }
  const {x:bx,z:bz}=BREAD_STALL;
  panel(group,bx+1.83,2.24,bz,3.65,.64,'붕어빵  ·  0원','#922e27','#fff1ae',Math.PI/2);
  for(let i=-2;i<=2;i++){
    const v=bz+i*.57;
    b.add('flat',ball,trs(bx+1.73,1.36,v,0,0,0,.11,.175,.226),'#ffae3b');
    b.add('flat',roof,trs(bx+1.73,1.36,v+.226,Math.PI/2,0,0,.13,.18,.13),'#db7823');
    orb(bx+1.83,1.4,v-.09,.027,'#4b2419');
  }
  return (n:number)=>{
    const level=Math.min(100,n);
    fill.scale.y=level*.05;
    fill.visible=level>0;
    fill.position.set(gx,5.2+level*.025,gz+1.19);
    display('나눔온도 '+level+'° · ♥ '+n);
  };
}
