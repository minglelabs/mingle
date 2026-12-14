import {it,expect} from 'vitest';
import * as THREE from 'three';
import {buildStaticWorld} from './palace.ts';
import {createPalaceShow,showTime} from './palaceShow.ts';
import {HALL_BY_ID} from '../../shared/map.ts';

it('runs while the palace is shut, 19:00 to 07:00 KST, and repeats every minute',()=>{
  const start=Date.UTC(2026,11,14,10);
  expect(showTime(start-1).active).toBe(false);
  expect(showTime(start)).toEqual({active:true,phase:0});
  expect(showTime(start+61000).phase).toBe(1);
  expect(showTime(start+5*3600000).active).toBe(true);
  expect(showTime(start+12*3600000-1).active).toBe(true);
  expect(showTime(start+12*3600000).active).toBe(false);
});
it('uses just the four real palace fronts and fades behind each hall',()=>{
  const surfaces=new Map<string,THREE.BufferGeometry>();
  buildStaticWorld(surfaces);
  expect([...surfaces.keys()].sort()).toEqual(['geunjeongjeon','geunjeongmun','gwanghwamun','heungnyemun']);
  let now=Date.UTC(2026,11,14,10);
  const show=createPalaceShow(surfaces,()=>now);
  const camera=new THREE.PerspectiveCamera();
  for(const [name,geo] of surfaces){
    const spec=HALL_BY_ID[name];
    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.x).toBeGreaterThan(spec.x-spec.w/2-9);
    expect(geo.boundingBox!.max.x).toBeLessThan(spec.x+spec.w/2+9);
    expect(geo.getAttribute('position').count).toBeGreaterThan(300);
    camera.position.set(spec.x,2,spec.z+30);
    show.update(0,0,camera);
    expect(show.object.getObjectByName('projection-'+name)?.visible).toBe(true);
    camera.position.z=spec.z-10;
    show.update(0,0,camera);
    expect(show.object.getObjectByName('projection-'+name)?.visible).toBe(false);
  }
  now=Date.UTC(2026,11,14,3);
  show.update(0,0,camera);
  expect(show.object.visible).toBe(false);
});
