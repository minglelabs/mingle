import * as THREE from 'three';
import { SPOTS, SPOT_RADIUS, heightAt, type Spot } from '../../shared/map.ts';
import { trs, type Batch } from './batch.ts';

export const SPOT_LABEL_HEIGHT = 4.8;
export const SPOT_COLORS:Record<string,string> = {
  sonamu:'#24604a',dotjari:'#bf3443',chorong:'#614a92',hwaro:'#ac4b24',sup:'#155542',
  haechi:'#933532',sejongdan:'#932043',tree:'#b42e38',munhwa:'#266645',saegye:'#6263ab',neuti:'#175369',yeolin:'#944022'
};
const cube=new THREE.BoxGeometry(), orb=new THREE.SphereGeometry(1,10,7);
const drum=new THREE.CylinderGeometry(1,1,1,16), cone=new THREE.ConeGeometry(1,1,10);
const hoop=new THREE.TorusGeometry(1,.09,5,28);
const rim=new THREE.RingGeometry(SPOT_RADIUS-.065,SPOT_RADIUS,64);
const dark='#492836',wood='#97512f',oak='#c8804c',red='#df2240',wine='#9c1231',pine='#106044',mint='#229b74';
const snow='#fff9ec',gold='#ffc04a',light='#fff0ac',teal='#14466a',ice='#a4e5ff';
const pi=Math.PI, sides=[-1,1];
const starShape=new THREE.Shape();
for(let i=0;i<10;i++){
  const a=i*pi/5,r=i%2?.46:1;
  if(i===0) starShape.moveTo(0,1);
  else starShape.lineTo(r*Math.sin(a),r*Math.cos(a));
}
starShape.closePath();
const starMesh=new THREE.ExtrudeGeometry(starShape,{depth:.12,bevelEnabled:false});

export function addSpots(batch:Batch){
  for(const spot of SPOTS) build(batch,spot);
}

// Local +Z faces the main path to the east. Keep all seats in shared map space.
function build(b:Batch,s:Spot){
  const {x,z,id}=s;
  const south=id==='munhwa';
  const frame=new THREE.Matrix4().makeRotationY(south?0:pi/2).setPosition(x,0,z);
  function part(g:THREE.BufferGeometry,u:number,h:number,v:number,w:number,d:number,t:number,c:string,rz=0,ry=0,rx=0){
    const matrix=frame.clone().multiply(trs(u,h,v,rx,ry,rz,w,d,t));
    b.add('glow',g,matrix,c,[1,1],c!==light && c!==gold);
  }
  const box=(u:number,y:number,v:number,w:number,h:number,d:number,c:string,roll=0,yaw=0)=>part(cube,u,y,v,w,h,d,c,roll,yaw);
  const ball=(u:number,y:number,v:number,r:number,c:string,h=r,d=r)=>part(orb,u,y,v,r,h,d,c);
  const cyl=(u:number,y:number,v:number,r:number,h:number,c:string)=>part(drum,u,y,v,r,h,r,c);
  const star=(u:number,y:number,v:number,r:number)=>part(starMesh,u,y,v,r,r,r,gold);
  function bow(u:number,y:number,v:number,k:number){
    for(const a of sides){
      part(cone,u+a*k*.44,y,v,.46*k,k,.28*k,red,a*pi/2);
      box(u+a*.28*k,y-.51*k,v,.32*k,k,.09*k,red,a*.38);
    }
    ball(u,y,v+.06*k,k*.235,gold);
  }
  function parcel(u:number,y:number,v:number,k:number,c:string){
    box(u,y+k/2,v,k,k,k,c);box(u,y+k*.84,v,k*1.08,k*.19,k*1.08,c);
    box(u,y+k/2,v,k*.15,k*1.05,k*1.1,gold);box(u,y+k/2,v,k*1.1,k*1.05,k*.15,gold);
    bow(u,y+k*1.08,v,k*.3);
  }
  function garland(y:number,v:number,width:number){
    for(let i=-12;i<=12;i++){
      const u=i*width/24,h=y-.46*Math.cos(i*pi/12);
      ball(u,h,v,width/33,pine);ball(u,h-.12,v+.13,.069,i%3?light:red);
    }
    bow(0,y-.47,v+.23,.48);
  }
  function fir(u:number,y:number,v:number,k:number,c=pine){
    cyl(u,y+.3*k,v,k*.14,k*.62,wood);
    for(let i=0;i<3;i++){
      const r=(.93-.21*i)*k;
      part(cone,u,y+k*(1+i*.54),v,r,k*1.46,r,c);
      part(cone,u,y+k*(1.26+i*.54),v,r*.74,k*1.08,r*.74,snow);
      for(let j=0;j<6;j++)ball(u+Math.sin(j*pi/3)*r*.83,y+k*(.54+i*.54),v+Math.cos(j*pi/3)*r*.83,.07*k,j%2?red:gold);
    }
    star(u,y+2.95*k,v,.23*k);
  }
  function lantern(u:number,h:number,v:number,c=light){
    cyl(u,h,v,.205,.49,c);
    for(const a of sides)cyl(u,h+a*.27,v,.235,.075,wood);
    ball(u,h-.37,v,.066,gold,.13);
  }
  b.add('flat',rim,trs(x,.052,z,-pi/2),gold);
  const px=south?s.pole.x-x:z-s.pole.z,pz=south?s.pole.z-z:s.pole.x-x;
  cyl(px,.38,pz,.089,.76,wood);lantern(px,1.04,pz);bow(px,.69,pz+.12,.2);
  // Seat heights are exactly those used by the walk/sit controller.
  for(const f of s.floors){
    const a=f.area,u=z-(a.z0+a.z1)/2,v=(a.x0+a.x1)/2-x,w=a.z1-a.z0,d=a.x1-a.x0;
    box(u,f.h/2,v,w,f.h,d,id==='sejongdan'?'#817687':wood);
    box(u,f.h-.025,v,w-.005,.08,d-.005,id==='sejongdan'?'#eadbc2':oak);
    box(u,f.h-.15,v+d/2,w,.04,.025,gold);
  }
  if(id==='dotjari'){
    for(let i=0;i<3;i++){
      const a=i*2*pi/3+pi/3,u=-Math.cos(a)*2.7,v=Math.sin(a)*2.7;
      box(u,.045,v,2,.06,3.24,red,0,a);
      for(let j=-4;j<=4;j++){
        box(u+j*.2*Math.cos(a),.082,v-j*.2*Math.sin(a),.084,.012,3.24,j%2?wine:snow,0,a);
        box(u+j*.34*Math.sin(a),.09,v+j*.34*Math.cos(a),2,.012,.079,j%2?wine:snow,0,a);
      }
      parcel(u*1.52,0,v*1.52,.51,i%2?mint:red);
    }
    for(const a of sides)cyl(a*3.9,1.95,-3.7,.095,3.9,wood);
    for(let i=-14;i<=14;i++)ball(i*3.9/14,3.7-.75*Math.cos(i*pi/28),-3.7,.085,i%3?light:gold);
    cyl(0,.26,0,.42,.52,oak);part(hoop,0,.54,0,.33,.37,.38,wood);
  }
  for(const [i,seat] of s.seats.entries()){
    const u=south?seat.x-x:z-seat.z,v=south?seat.z-z:seat.x-x,y=heightAt(seat.x,seat.z);
    const c=id==='saegye'?(i%2?'#bf9efa':ice):id==='neuti'?teal:id==='munhwa'?pine:id==='dotjari'&&i%2?snow:red;
    const r=id==='sejongdan'?.64:.45;
    if(id==='neuti'){
      box(u,y+.06,v,.79,.12,.7,'#ffe2a8',0,seat.r);
      box(u,y+.13,v,.84,.042,.73,teal,0,seat.r);
    }
    if(id==='hwaro'||id==='tree')cyl(u,.106,v,r,.21,wood);
    const top=y+(id==='hwaro'||id==='tree'?.24:id==='neuti'?.19:id==='dotjari'?.16:.095);
    ball(u,top-.025,v,r,gold,.096,r*.92);
    ball(u,top+.035,v,r,c,.127,r*.92);
    ball(u,top+.16,v,.047,gold,.014);
    if(id==='hwaro'||id==='dotjari')for(const a of sides)box(u+a*.155,top+.152,v,.041,.012,.51,wine);
  }
  if(id==='sonamu'||id==='dotjari'||id==='chorong'){
    for(const a of sides){
      fir(a*4.63,0,-2.38,.83);
      lantern(a*4.31,.47,1.68);
    }
  }
  if(id==='sonamu'||id==='munhwa'){
    const shed=id==='munhwa',width=shed?4.44:3.45,back=shed?-4.5:-3.75,eave=3.15;
    if(!shed){
      for(let j=0;j<18;j++){
        const w=6.9-Math.max(0,j-9)*.729;
        box(0,.165+j*.31,back,w,.306,.22,j%2?wood:'#88472e');
      }
      star(0,4.27,back+.16,.44);
      for(const a of sides){
        box(a*3.18,1.67,back+1.81,.2,3.34,.2,wood);
        for(let j=0;j<4;j++)box(a*3.19,.34+j*.29,back+1.02,.19,.274,1.9,wood);
      }
    }
    if(shed){
      for(const a of sides){
        box(a*3.61,1.06,back,.97,2.1,.46,pine);
        for(let j=0;j<3;j++)parcel(a*3.61,.14+j*.67,back+.46,.55,j%2?red:mint);
      }
      box(0,3.17,back,width*2,.16,.26,wood);
      for(let j=-4;j<=4;j++)box(j*.53,2.94,back,.056,1,.056,gold);
    }
    for(const a of sides){
      box(a*width,eave/2,back,.2,eave,.2,wood);
      box(a*width/2,4.36,back+.86,width*1.25,.27,2.65,red,-a*.54);
      box(a*width/2,4.52,back+.86,width*1.25,.1,2.74,snow,-a*.54);
      for(let j=0;j<13;j++)ball(a*j*width/12,5.32-j*width*.05,back+2.23,.065,light);
      if(!shed){
        box(a*2,1.88,back+.15,1.29,1.28,.09,light);
        box(a*2,1.88,back+.24,.07,1.32,.1,wood);box(a*2,1.88,back+.24,1.34,.07,.1,wood);
      }
    }
    garland(3.02,back+2.23,width*1.69);star(0,5.86,back+2.24,.47);
    if(shed){
      box(0,.59,0,2.13,1.18,1.38,pine);box(0,1.2,0,2.42,.14,1.6,oak);
      for(let i=-2;i<=2;i++)parcel(i*.44,1.27,0,.34+.12*(i%2),i%2?red:mint);
      for(const a of sides)for(let i=0;i<3;i++)parcel(a*4.14,0,-3+i*.79,.71,i%2?red:pine);
    }else{
      fir(0,.42,0,.81);parcel(-.71,.42,.14,.49,red);
      for(const a of sides)lantern(a*3.13,2.82,-1.52);
    }
  }

  if(id==='hwaro'){
    for(const a of sides){
      cyl(a*3.42,.28,-2.74,.53,.56,oak);
      for(let i=-2;i<=2;i++){
        box(a*3.42+i*.135,.86,-2.74,.033,.95,.033,wood,-i*.17);
        ball(a*3.42+i*.196,1.29,-2.74,.124,snow,.153);
      }
      lantern(a*3.53,.47,1.64);
    }
    for(let j=0;j<14;j++){
      const a=2*pi*j/14;
      ball(.81*Math.cos(a),.19,.81*Math.sin(a),.21,'#776269',.19);
      const h=.77+.48*Math.sin(j*41);
      part(cone,.34*Math.sin(a),.4+h/2,.34*Math.cos(a),.225,h,.225,j%2?'#ff6612':gold,.22*Math.cos(a));
    }
    part(cone,0,1,0,.41,1.69,.41,light,.14);
    for(const a of sides){
      box(a*.93,.97,0,.059,1.87,.059,oak,a*.58);
      for(let j=0;j<2;j++)part(drum,a*(.45+j*.17),1.72-j*.25,0,.141,.25,.141,snow,a*.58);
    }
    for(let i=0;i<14;i++)ball(.39*Math.cos(i),1.65+.08*i,.23*Math.sin(i),.033,gold);
  }
  if(id==='chorong'||id==='yeolin'){
    const sleigh=id==='yeolin';
    for(const a of sides){
      for(const t of sides){
        cyl(a*2.9,2,t*2.9,.12,4,wood);bow(a*2.9,3.53,t*2.9+.18,.33);
        star(a*2.9,4.35,t*2.9,.35);
      }
      box(a*2.9,3.89,0,.17,.17,6.35,pine);
      for(let i=-2;i<=2;i++){
        box(a*2.9,3.62,i*1.08,.027,.56,.027,gold);
        lantern(a*2.9,3.19,i*1.08,sleigh?light:i%2?'#ff4351':'#5f94ff');
      }
      if(sleigh){
        box(a*2.7,.86,0,.28,1.12,5.44,pine);
        for(const h of [.29,1.45])box(a*2.7,h,0,.33,.09,5.56,gold);
        for(const h of [.68,1.72])part(hoop,a*2.7,h,3,.65,.65,.65,gold,0,pi/2);
        parcel(a*2,.32,-2.36,.73,red);
      }
    }
    garland(3.94,-2.9,5.8);
    if(sleigh)box(0,.94,-2.79,5.52,1.36,.23,pine);
    else for(let i=0;i<4;i++)star(0,3.84,-2.4+i*1.6,.25);
    cyl(0,.52,0,.51,.44,wood);lantern(0,1.16,0);
  }
  if(id==='neuti'){
    for(const a of sides){
      box(a*1.82,2.37,-3.96,3.72,4.58,.23,teal,0,-a*.16);
      box(a*1.8,2.38,-3.8,3.51,4.28,.19,snow,0,-a*.16);
      for(let j=0;j<6;j++)box(a*1.71,3.93-j*.165,-3.29,j%2?1.9:2.47,.041,.033,'#b38961');
      for(let j=0;j<3;j++){
        const u=a*(.73+j*1.05),y=1.12+.42*Math.cos(j*4);
        box(u,y/2,-3.04,.86,y,.68,j%2?teal:wine);
        box(u,y+.32,-3.05,.83,.83,.71,pine,pi/4);
        box(u,y*.58,-2.68,.39,.43,.045,light);
        star(u,2.47+.35*Math.sin(j*3.7),-3,.203);
      }
    }
    for(const side of sides){
      for(let i=0;i<5;i++){
        const u=side*(.64+i*.59);
        box(u,4.28-.03*i,-3.27,.43,.06,.06,gold);
        ball(u,4.6-.03*i,-3.25,.064,gold);
      }
      box(side*2.13,.47,-2.4,1.3,.91,.6,wood);
      for(let j=0;j<7;j++)box(side*2.13+(j-3)*.16,1.16,-2.4,.14,.45+.25*Math.abs(Math.sin(j)),.45,[wine,teal,pine,gold][j%4],j===6?-.17:0);
    }
    cyl(0,2.34,-3.72,.142,4.69,gold);fir(0,.42,0,.62);
  }
  if(id==='sup'){
    // Locomotive and carriage on a short north/south track beside the beams.
    for(const a of sides)box(0,.12,-3.82+a*.61,9,.136,.12,dark);
    for(let i=-7;i<=7;i++)box(i*.58,.07,-3.82,.22,.12,1.88,wood);
    box(0,.8,-3.82,8.41,.34,1.91,wine);
    for(const u of [-3.55,-2.39,-1.2,.34,1.83,3.39]){
      for(const [r,v,c] of [[.565,-2.91,dark],[.477,-2.84,gold],[.391,-2.78,red],[.134,-2.72,gold]] as const)
        part(drum,u,.66,v,r,.085,r,c,0,0,pi/2);
    }
    box(-2.14,1.62,-3.82,3.95,1.15,1.6,pine);
    for(let j=0;j<4;j++)box(-3.95+j*1.22,2.33,-3.12,.11,1.8,.11,gold);
    box(-2.12,3.29,-3.81,4.18,.24,1.98,red);box(-2.12,3.47,-3.81,4.23,.14,2,snow);
    for(let j=0;j<=16;j++){
      const u=-4+j*.239;
      ball(u,3.22-.39*Math.sin(j*pi/16),-2.77,.149,pine);
      ball(u,3.14-.39*Math.sin(j*pi/16),-2.662,.064,j%2?gold:red);
    }
    bow(-2.1,2.76,-2.65,.41);
    for(const u of [-3.42,-2.19,-.95]){
      box(u,2.26,-3.47,1.06,.94,.18,light);
      box(u,2.26,-3.32,.065,.95,.09,wood);
    }
    for(const a of sides){
      box(a*2.45,.71,0,.52,.59,4.03,pine);
      box(a*2.45,1.06,0,.55,.11,4.1,gold);
    }
    box(.83,2,-3.82,1.69,2.15,1.8,pine);
    box(.83,2.49,-2.894,1.14,.87,.06,light);box(.83,2.49,-2.85,.086,.87,.06,pine);
    box(.83,3.29,-3.82,2.05,.28,2.04,wine);box(.83,3.48,-3.82,2.1,.12,2.09,snow);
    part(drum,2.85,1.79,-3.82,.78,2.42,.78,pine,pi/2);
    for(const u of [1.84,2.96,3.92])part(drum,u,1.79,-3.82,.804,.12,.804,gold,pi/2);
    cyl(3.45,2.85,-3.82,.28,1.23,pine);cyl(3.45,3.5,-3.82,.44,.23,gold);
    ball(4.1,1.79,-3.82,.33,light);bow(.79,1.49,-2.82,.41);
    for(let i=0;i<4;i++)ball(3.46-i*.28,3.96+i*.41,-3.82,.2+i*.07,snow);
    cyl(0,.79,0,.57,.76,pine);lantern(0,1.6,0);
  }
  if(id==='tree'){
    cyl(0,.28,0,2.3,.56,pine);
    for(let j=0;j<28;j++){
      const h=3+j*.31,a=j*2.4,r=3.86-(h-1.75)*.31;
      const u=r*Math.sin(a),v=r*Math.cos(a);
      for(const side of sides)part(cone,u+side*.318*Math.cos(a),h,v-side*.318*Math.sin(a),.31,.71,.22,red,side*pi/2,a);
      ball(u,h,v,.19,gold);
      box(u,h-.54,v,.338,.57,.045,snow,.14,a);
    }
    for(let i=0;i<11;i++)parcel(Math.sin(i*2.4)*1.91,.56,Math.cos(i*2.4)*1.91,.68,i%2?red:mint);
  }
  if(id==='sejongdan'){
    box(0,3.31,-3.21,11.9,4.55,.25,wine);
    box(0,3.28,-3,8.49,4,.21,'#221c45');
    for(let j=-4;j<=4;j++){
      const h=1+Math.cos(j*4)*.51;
      box(j*.79,1.25+h/2,-2.81,.72,h,.21,j%2?wine:teal);
      box(j*.79,1.37+h,-2.79,.54,.54,.23,snow,pi/4);
      box(j*.79,1.31+h*.6,-2.67,.28,.41,.04,gold);
      star(j*.88,3.92+.41*Math.sin(j*14),-2.8,.133);
    }
    for(const a of sides){
      for(let i=0;i<6;i++)ball(a*(4.06+.31*i),3.46,-2.91,.245,i%2?wine:red,2.25,.26);
      box(a*4.82,3.35,-2.63,1.88,.17,.15,gold);
    }
    for(let j=-22;j<=22;j++)ball(j*.265,5.51-.34*Math.cos(j*.26),-2.69,.095,light);
    bow(0,5.39,-2.53,.89);
  }
  if(id==='haechi'){
    cyl(0,.64,0,1.19,1.28,red);cyl(0,1.29,0,1.21,.11,snow);cyl(0,1.35,0,1.11,.046,dark);
    for(let i=0;i<6;i++)ball(.69*Math.cos(i),1.46,.69*Math.sin(i),.19,snow);
    cyl(0,2.15,-5.97,1.39,4.15,red);
    part(hoop,1.34,2.56,-5.98,1.02,1.17,1.32,red);
    ball(0,4.2,-5.97,1.54,snow,.46);
    for(let i=-2;i<=2;i++)ball(i*.5,4.87-.18*Math.abs(i),-5.97,.53,snow);
    for(const a of sides)for(let i=0;i<10;i++)box(a*(.34+i*.072),4.51+i*.16,-5.97,.18,.184,.18,i%2?red:snow,-a*.43);
    for(let i=-5;i<=5;i++)ball(i*.21,3.06,-3.78,.055,light);
    box(0,1.54,-4.48,2.42,.139,.61,wood);
    bow(0,3.61,-4.26,.53);
    box(0,2.27,-4.61,2.2,1.69,.11,wood);
    for(let i=-4;i<=4;i++)box(i*.27,3.21,-4.26,.27,.21,.98,i%2?snow:red);
    star(0,2.24,-4.52,.53);
  }
  if(id==='saegye'){
    fir(0,.42,0,.91,snow);
    for(let i=0;i<12;i++){
      const a=i*pi/6;
      if(Math.cos(a)>.68)continue;
      for(let j=0;j<10;j++){
        const angle=(j+.5)*pi/20,r=3.73*Math.cos(angle);
        part(drum,r*Math.sin(a),.5+4*Math.sin(angle),r*Math.cos(a),.039,.65,.039,j%3?ice:light,0,a,-angle);
      }
      star(3.71*Math.sin(a),1.63,3.71*Math.cos(a),.22);
    }
    for(const angle of [.05,.51,.99]){
      const r=3.73*Math.cos(angle);
      for(let i=0;i<44;i++){
        const a=pi*.261+i*pi*1.478/43;
        ball(r*Math.sin(a),.5+4*Math.sin(angle),r*Math.cos(a),.066,i%2?ice:light);
      }
    }
    cyl(0,.23,0,3.78,.36,'#709cd1');
    star(0,4.97,0,.59);
  }
}
