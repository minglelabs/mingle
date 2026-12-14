import * as THREE from 'three';
import { HALL_BY_ID } from '../../shared/map.ts';

export function watchStrength(phase:number){
  const t=phase%30;
  return THREE.MathUtils.smoothstep(t,0,1.6)*(1-THREE.MathUtils.smoothstep(t,15,17));
}

// A backlit paper-cut procession. The screen is visual only, inside the arch.
export function createWatch(){
  const group=new THREE.Group();
  group.name='hamster-watch';
  const canvas=document.createElement('canvas');
  const w=320,h=362;
  canvas.width=w*3;canvas.height=h;
  const c=canvas.getContext('2d')!;
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.minFilter=THREE.LinearFilter;
  map.generateMipmaps=false;
  const material=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
  const gate=HALL_BY_ID.gwanghwamun;
  gate.passages!.forEach(([left,right],i)=>{
    const width=right-left,height=(i===1?3.6:2.9)+width/2;
    const geo=new THREE.PlaneGeometry(width,height);
    const uv=geo.getAttribute('uv');
    for(let k=0;k<uv.count;k++)uv.setX(k,(i+.002+.996*uv.getX(k))/3);
    const plane=new THREE.Mesh(geo,material);
    plane.position.set(gate.x+(left+right)/2,height/2,gate.z+gate.d/2-.29);
    plane.renderOrder=1;
    group.add(plane);
  });
  const amber=c.createRadialGradient(160,160,4,160,200,227);
  amber.addColorStop(0,'#fff9ac');amber.addColorStop(.55,'#ffb935');amber.addColorStop(1,'#8d2c0b');
  const ink='#231225',edge='#ffc25a';
  function oval(x:number,y:number,a:number,b:number,color=ink){
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,0,0,Math.PI*2);c.fill();
  }
  function path(color:string, ...points:number[]){
    c.fillStyle=color;c.beginPath();
    for(let k=0;k<points.length;k+=2)c.lineTo(points[k],points[k+1]);
    c.closePath();c.fill();
  }
  function guard(x:number,dir:number,stride:number,walking:boolean,captain:boolean){
    c.save();c.translate(x,336);c.scale(dir,1);
    const step=walking?Math.sin(stride):0;
    for(const side of [-1,1])oval(side*(27+step*14),-5-Math.max(0,side*step*13),23,11);
    c.translate(0,-5*Math.abs(step));
    // Bell-shaped coat, wide sleeves and a braided waist sash.
    path(ink,-38,-123,38,-123,68,-17,0,-9,-68,-17);
    for(const side of [-1,1]){
      oval(side*49,-86,24,31);
      oval(side*62,-80,14,15);
      path(edge,side*14,-112,side*21,-109,-side*15,-64,-side*20,-64);
    }
    path(edge,-51,-68,51,-68,53,-62,-53,-62);
    oval(0,-65,10,9,edge);oval(0,-65,6,6,ink);
    // Round ears stay outside the hat brim, with a tiny rim of backlight.
    for(const side of [-1,1]){
      oval(side*63,-199,26,27);
      oval(side*65,-198,15,16,'#82411f');
    }
    oval(0,-159,76,60);
    for(const side of [-1,1]){
      oval(side*52,-147,29,29);
      oval(side*31,-161,5,7,edge);
      oval(side*48,-142,8,3,'#b86429');
    }
    oval(0,-147,6,4,edge);
    c.strokeStyle=edge;c.lineWidth=3;c.beginPath();c.arc(0,-141,7,0,Math.PI);c.stroke();
    // Traditional hat with an upturned brim, plume and hanging bead strings.
    oval(0,-221,39,33);oval(0,-208,64,9);
    path(edge,-38,-224,38,-224,40,-217,-40,-217);
    oval(0,-253,8,8);
    c.fillStyle=ink;c.beginPath();c.moveTo(0,-256);
    c.quadraticCurveTo(-27,-301,-73,-268+step*5);
    c.quadraticCurveTo(-42,-276,-3,-247);c.fill();
    if(captain){oval(0,-219,9,9,edge);oval(0,-219,4,4,ink)}
    for(const side of [-1,1])for(let j=0;j<5;j++)oval(side*(54+j*2),-201+j*8,2.7,2.7,edge);
    c.restore();
  }
  function draw(t:number){
    c.clearRect(0,0,canvas.width,h);
    for(let i=0;i<3;i++){
      c.save();c.translate(i*w,0);
      c.beginPath();c.arc(160,160,160,Math.PI,2*Math.PI);c.lineTo(w,h);c.lineTo(0,h);c.closePath();c.clip();
      c.fillStyle=amber;c.fillRect(0,0,w,h);
      c.fillStyle='#71351065';
      for(let x=0;x<w;x+=16)c.fillRect(x,0,2.5,h);
      for(const y of [60,72,169,283,294,334])c.fillRect(0,y,w,4);
      for(const x of [8,156,308])c.fillRect(x,0,6,h);
      for(let j=0;j<32;j++)oval(j*73%320,355-(j*53+15*t)%350,1.6,1.6,'#fff6b3');
      const direction=i===2?-1:1;
      const shift=THREE.MathUtils.smootherstep(t,5+i*.78,10+i*.78);
      const walk=shift>0&&shift<1;
      const offset=shift*540;
      if(shift<1)guard(160+direction*offset,direction,t*11,walk,i===1);
      if(shift>0)guard(160+direction*(offset-540),direction,t*11,walk,i===1);
      c.restore();
    }
    map.needsUpdate=true;
  }
  let frame=-1;
  return {group,update(phase:number,depth:number,distance:number){
    const strength=watchStrength(phase)*THREE.MathUtils.smoothstep(depth,9,19)*(1-THREE.MathUtils.smoothstep(distance,145,205));
    group.visible=strength>.005;
    material.opacity=strength*.97;
    if(!group.visible)return;
    const tick=Math.floor(phase*18);
    if(tick!==frame){draw(phase);frame=tick}
  }};
}
