import { it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Attendance, attendanceCsv } from './attendance.ts';

it('separates sessions from people across KST midnight, reconnects, maps and shutdown',()=>{
  const start=Date.parse('2026-12-13T00:00:00+09:00');
  let now=start-5000;
  const a=new Attendance('', 'test',()=>now);
  const ticket={sub:'private-user-id',name:'private-name',kind:'guest' as const,exp:1};
  const exit=a.enter(ticket,0)!;
  now+=10000;
  a.enter({...ticket,sub:'member1',kind:'member'},1);
  now+=1000;
  exit(1006);
  exit(1006);
  now+=1000;
  a.enter(ticket,0);
  const day=a.report('2026-12-13')!;
  expect(day.summary).toMatchObject({joins:2,leaves:1,peak:2,uniqueVisitors:2,memberJoins:1,guestJoins:1,
    endOnline:2,avgStaySeconds:11,disconnected:1});
  expect(day.hourly[0].peak).toBe(2);
  expect(a.report('2026-12-12')!.summary.endOnline).toBe(1);
  expect(a.report('2026-12-13',0)!.summary.uniqueVisitors).toBe(1);
  expect(a.report('2026-02-30')).toBeNull();
  expect(attendanceCsv(day)).not.toContain('private');
  a.shutdown();
});

it('counts each day\'s visitors by the way and the site they came in by (their first visit that day)',()=>{
  let now=Date.parse('2026-12-15T10:00:00+09:00');
  const a=new Attendance('', 'test',()=>now);
  const guest=(sub:string)=>({sub,name:'',kind:'guest' as const,exp:1});
  a.enter(guest('a'),0,{via:'photo',ref:'threads.net'});
  now+=1000; a.enter(guest('a'),0);
  now+=1000; a.enter(guest('b'),0,{via:'threads'});
  now+=1000; a.enter(guest('c'),0);
  expect(a.report('2026-12-15')!.sources).toEqual({via:{photo:1,threads:1,direct:1},ref:{'threads.net':1,none:2}});
  a.shutdown();
});

it('persists closing times on graceful restart and estimates interruptions from the last pulse',()=>{
  const dir=mkdtempSync(join(tmpdir(),'seoul-visits-'));
  let now=Date.parse('2026-12-13T10:00:00+09:00');
  const ticket={sub:'anonymous-test',name:'guest',kind:'guest' as const,exp:1};
  const open=()=>new Attendance(dir,'test',()=>now);
  const first=open();
  try {
    first.enter(ticket,0);
    now+=15000;
    first.pulse();
    now+=60000;
    const second=open();
    expect(second.report('2026-12-13')!.summary).toMatchObject({interrupted:1,avgStaySeconds:15,endOnline:0});
    second.enter(ticket,1);
    second.shutdown();
    const third=open();
    expect(third.report('2026-12-13')!.summary).toMatchObject({joins:2,leaves:2,shutdown:1,uniqueVisitors:1});
    third.shutdown();
  }finally{first.shutdown();rmSync(dir,{recursive:true,force:true})}
});
