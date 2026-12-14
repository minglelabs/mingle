import {createWatch,watchStrength} from './hamsterWatch.ts';
import * as THREE from 'three';
import { SEOUL_OFFSET_MS } from '../../shared/seoul.ts';
import { HALL_BY_ID, palaceOpenAt } from '../../shared/map.ts';
import type { Animated } from './scenery.ts';

/** The light show runs while the palace is shut (19:00–07:00 Seoul time), one minute over and over. */
export function showTime(ms:number){
  const seconds=(((ms+SEOUL_OFFSET_MS)/1000)%86400+86400)%86400;
  return {active:!palaceOpenAt(Math.floor(seconds/3600)),phase:seconds%60};
}

// South-facing architectural projection, using actual roof and masonry triangles.
const vertex=`
  varying vec3 p;
  uniform vec3 origin;
  void main(){
    p=position-origin;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;
const fragment=`
  varying vec3 p;
  uniform float t;
  uniform float span;
  uniform float fade;
  uniform float mainGate;
  uniform float watch;
  float line(float d,float w){
    return 1.-smoothstep(w,w+max(fwidth(d),.012),abs(d));
  }
  float randomCell(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
  void main(){
    if(p.z<.25)discard;
    vec3 normal=normalize(cross(dFdx(p),dFdy(p)));
    float incidence=.18+.82*max(0.,dot(normal,normalize(vec3(0.,.25,1.))));
    vec2 q=vec2(p.x/span*21.,p.y);
    float x=abs(q.x),y=q.y;
    float a=t*.104719755;
    vec3 gold=vec3(1.,.55,.115), jade=vec3(.04,.94,.84), rose=vec3(1.,.1,.29);
    vec3 sky=vec3(.1,.27,.89),violet=vec3(.51,.16,.95);
    // Folded mountain ridges and two celestial discs evoke the royal screen.
    float ridge=3.8+2.35*cos(x*.75+.29*sin(a*3.))+.6*cos(x*1.51)+.4*sin(x*2.4+a*2.);
    float water=y+.55*sin(x*.51-a*7.)+.23*sin(x*1.83+a*9.);
    float waves=.5+.5*cos(water*3.8+a*9.);
    vec3 first=mix(sky*.43,jade*(.26+.52*waves),1.-smoothstep(ridge-.05,ridge+.05,y));
    first+=gold*line(y-ridge,.06)+jade*.43*line(y-ridge+.34,.035);
    float disc=length(vec2(x-15.7,y-6.05));
    first+=(q.x<0.?rose:vec3(.73,.94,1.))*(1.-smoothstep(1.21,1.3,disc));
    first+=gold*line(disc-1.44,.04);
    // Rotating layered lotus petals and concentric gilded borders.
    vec2 f=vec2(mod(q.x+5.25,10.5)-5.25,y-6.8);
    float r=length(f);
    float angle=atan(f.y,f.x+.0001);
    float petal=r-(2.9+1.08*cos(angle*8.+a*6.));
    float inner=r-(1.55+.6*cos(angle*8.-a*5.));
    vec3 second=mix(violet*.44,rose*.7,1.-smoothstep(-.05,.08,petal));
    second=mix(second,jade*.74,1.-smoothstep(-.05,.08,inner));
    second+=gold*(line(petal,.075)+line(inner,.06)+line(r-.53,.1)+line(r-4.56,.05));
    // Rolling ribbons of silk and a travelling band of gold.
    float silk=y*.88-1.95*sin(.31*x-a*6.)-1.24*sin(x*.62+a*4.)+a*9.;
    vec3 third=mix(rose,sky,.5+.5*cos(silk))*.68+jade*.47*pow(.5+.5*sin(silk),4.);
    third+=gold*pow(.5+.5*cos(silk+1.5),33.);
    float bloom=smoothstep(15.,20.,t)-smoothstep(35.,40.,t);
    float finale=smoothstep(35.,40.,t)-smoothstep(55.,60.,t);
    vec3 c=mix(first,second,bloom);
    c=mix(c,third,finale);
    // The stone gate's three arched openings and parapet.
    float side=step(4.7,x);
    float arch=length(vec2(x-9.*side,max(0.,y-mix(3.6,2.9,side))))-mix(3.,2.4,side);
    c+=mainGate*gold*(line(arch-.15,.085)+.56*line(arch-.51,.046)+line(y-8.59,.06));
    // The roof ridges and vertical timber rhythm catch a moving highlight.
    float sweep=pow(.5+.5*cos(x*.61-a*8.),9.);
    c+=mix(gold,jade,.5+.5*cos(a*3.))*sweep*(.27+.58*step(8.,y));
    c+=gold*.58*line(sin(y*1.45+.22*x-a*4.),.07)*step(8.,y);
    vec2 grid=q*1.38;
    float seed=randomCell(floor(grid));
    float twinkle=pow(.5+.5*cos(seed*68.+a*11.),7.);
    c+=vec3(1.,.89,.66)*twinkle*(1.-smoothstep(.02,.16,length(fract(grid)-.5)))*step(.6,seed);
    vec3 wash=mix(vec3(.98,.68,.25),vec3(.12,.54,.39),smoothstep(7.,13.,y));
    wash+=gold*(line(arch-.31,.105)*step(y,8.6)+line(y-8.64,.1)+.38*sweep);
    c=mix(c,wash,watch*.92);
    gl_FragColor=vec4(c*incidence*fade,1.);
  }
`;

export function createPalaceShow(facades:Map<string,THREE.BufferGeometry>,now:()=>number):Animated{
  const object=new THREE.Group();
  object.name='palace-light-show';
  const watch=typeof document!=='undefined'?createWatch():null;
  if(watch)object.add(watch.group);
  const targets=Array.from(facades,([id,g],index)=>{
    const hall=HALL_BY_ID[id];
    const uniforms={
      origin:{value:new THREE.Vector3(hall.x,0,hall.z)},
      span:{value:hall.w/2},mainGate:{value:id==='gwanghwamun'?1:0},
      watch:{value:0},t:{value:0},fade:{value:0}
    };
    const material=new THREE.ShaderMaterial({
      uniforms,vertexShader:vertex,fragmentShader:fragment,
      blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,toneMapped:false
    });
    const mesh=new THREE.Mesh(g,material);
    mesh.name='projection-'+id;
    object.add(mesh);
    return {mesh,hall,uniforms,index};
  });
  return {object,update(_time,_dt,camera){
    const {active,phase}=showTime(now());
    object.visible=active;
    if(!active)return;
    for(const {mesh,hall,uniforms,index} of targets){
      const dz=camera.position.z-hall.z;
      const distance=Math.hypot(camera.position.x-hall.x,dz);
      const strength=THREE.MathUtils.smoothstep(dz,0,hall.d/2)*(1-THREE.MathUtils.smoothstep(distance,145,205));
      mesh.visible=strength>0;
      if(hall.id==='gwanghwamun'){
        uniforms.watch.value=watchStrength(phase);
        watch?.update(phase,dz,distance);
      }
      uniforms.fade.value=strength*.88;
      uniforms.t.value=(phase+60-index*2)%60;
    }
  }};
}
