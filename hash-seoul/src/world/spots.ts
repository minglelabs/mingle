import * as THREE from 'three';
import { SPOTS, SPOT_RADIUS, heightAt, type Spot } from '../../shared/map.ts';
import { trs, type Batch } from './batch.ts';

export const SPOT_LABEL_HEIGHT = 4.8;
export const SPOT_COLORS:Record<string,string> = {
  sonamu:'#24604a',dotjari:'#bf3443',hwaro:'#ac4b24',sup:'#155542',
  haechi:'#933532',tree:'#b42e38',munhwa:'#266645',saegye:'#6263ab',neuti:'#175369',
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
  const south=id==='munhwa', book=id==='neuti', base=book?heightAt(x,z):0;
  const frame=new THREE.Matrix4().makeRotationY(south?0:book?-pi/2:pi/2).setPosition(x,base,z);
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
  if(!book&&id!=='sup')b.add('flat',rim,trs(x,.052,z,-pi/2),gold);
  const px=book?s.pole.z-z:south?s.pole.x-x:z-s.pole.z,pz=book?x-s.pole.x:south?s.pole.z-z:s.pole.x-x;
  cyl(px,.38,pz,.089,.76,wood);lantern(px,1.04,pz);bow(px,.69,pz+.12,.2);
  // Seat heights are exactly those used by the walk/sit controller.
  for(const f of s.floors){
    const a=f.area,u=z-(a.z0+a.z1)/2,v=(a.x0+a.x1)/2-x,w=a.z1-a.z0,d=a.x1-a.x0;
    box(u,f.h/2,v,w,f.h,d,wood);
    box(u,f.h-.025,v,w-.005,.08,d-.005,oak);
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
    const u=book?seat.z-z:south?seat.x-x:z-seat.z,v=book?x-seat.x:south?seat.z-z:seat.x-x,y=heightAt(seat.x,seat.z)-base;
    const c=id==='saegye'?(i%2?'#bf9efa':ice):id==='neuti'?teal:id==='munhwa'?pine:id==='dotjari'&&i%2?snow:red;
    const r=.45;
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
  if(id==='sonamu'||id==='dotjari'){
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
  if(id==='neuti'){
    box(0,.028,0,8.47,.055,5.05,wine);
    for(const side of sides){
      box(side*4.08,.061,0,.052,.015,4.91,gold);
      box(0,.061,side*2.39,8.2,.015,.055,gold);
      for(const a of sides)lantern(side*3.85,.44,a*2.13);
    }
    // Keep the book below the header and leave both side aisles open.
    frame.makeRotationY(pi).scale(new THREE.Vector3(.44,.44,.44)).setPosition(x,base,506.36);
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
      box(side*2.13,.47,-2.84,1.3,.91,.6,wood);
      for(let j=0;j<7;j++)box(side*2.13+(j-3)*.16,1.16,-2.84,.14,.45+.25*Math.abs(Math.sin(j)),.45,[wine,teal,pine,gold][j%4],j===6?-.17:0);
    }
    cyl(0,2.34,-3.72,.142,4.69,gold);fir(0,0,-2.84,.7);
  }
  if(id==='sup'){
    // Open-sided passenger car. The platform is the shared walkable deck.
    for(const a of sides){
      box(1.96,.055,a*1.52,12.95,.105,.135,dark);
      for(const end of sides){
        const u=end*2.33;
        box(u,.526,a*1.32,2.78,.15,1.07,pine);
        box(u,.84,a*1.93,2.97,.84,.165,pine);
        box(u,1.31,a*1.93,3,.115,.215,gold);
        for(const post of [end*.86,end*3.96]){
          cyl(post,1.92,a*1.97,.07,3.16,gold);
          cyl(post,.59,a*1.97,.119,.39,wine);
        }
        for(const offset of [-.73,.73]){
          const wheel=u+offset;
          for(const [r,v,c] of [[.39,2.17,dark],[.324,2.24,gold],[.262,2.29,red],[.081,2.34,gold]] as const)
            part(drum,wheel,.417,a*v,r,.087,r,c,0,0,pi/2);
        }
        star(u,.889,a*2.035,.27);
      }
      // Narrow eaves and open skylight leave a clear view of passengers.
      box(0,3.48,a*1.93,8.55,.28,.89,pine);
      box(0,3.67,a*1.93,8.66,.13,.94,snow);
      box(0,3.31,a*2.37,8.53,.06,.05,gold);
      garland(3.11,a*2.18,7.32);
      box(0,.2,a*2.43,1.63,.37,.48,wood);
      box(0,.36,a*2.6,1.62,.05,.17,gold);
      box(4*a,1.01,0,.15,1.04,3.92,pine);
      box(4*a,1.53,0,.21,.11,4.08,gold);
      box(4*a,3.49,0,.28,.23,4.58,pine);
      for(const edge of sides)lantern(a*3.68,2.85,edge*1.58);
    }
    for(let j=-6;j<12;j++)box(j*.68,.032,0,.18,.062,3.83,wood);
    for(let j=-2;j<=2;j++)box(j*1.72,3.51,0,.09,.09,3.91,gold);
    box(6.29,.72,0,4.35,.29,2.46,wine);
    for(const a of sides){
      for(const u of [4.85,6.22,7.62]){
        for(const [r,v,c] of [[.57,1.21,dark],[.49,1.29,gold],[.402,1.35,red],[.124,1.4,gold]] as const)
          part(drum,u,.615,a*v,r,.085,r,c,0,0,pi/2);
      }
      box(4.98,2.33,a*1.12,1.16,.97,.086,light);
      box(4.98,2.33,a*1.19,.08,.97,.079,pine);
    }
    box(4.98,1.97,0,1.61,2.27,2.19,pine);
    box(4.98,3.2,0,1.98,.23,2.47,wine);box(4.98,3.37,0,2.02,.12,2.49,snow);
    part(drum,7.03,1.81,0,.94,2.54,.94,pine,pi/2);
    for(const u of [5.95,7,8.22])part(drum,u,1.81,0,.975,.113,.975,gold,pi/2);
    cyl(7.51,3.01,0,.32,1.27,pine);cyl(7.51,3.66,0,.44,.214,gold);
    ball(8.35,1.83,0,.38,light);bow(5,1.39,1.16,.4);
    for(let i=0;i<4;i++)ball(7.5-i*.29,4.04+i*.41,0,.19+i*.07,snow);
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
