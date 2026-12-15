import { createHmac } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SeoulTicket } from './ticket.ts';
import type { ActivitySummary } from './activity.ts';

const HOUR = 3600000;
const DAY = 24 * HOUR;
export const seoulDate = (ms: number) => new Date(ms + 9 * HOUR).toISOString().slice(0,10);
type Row = { visitor: string; kind: string; instance: number; entered: number; exited: number | null; reason: string | null; via: string | null; ref: string | null; walked: number | null; mic: number | null; places: string | null; acts: string | null };
export type Entry = { via?: string | null; ref?: string | null };

// One writer, like the world itself. No client event, raw account id, name, ticket or address is stored.
export class Attendance {
  private db: DatabaseSync;
  private lastCleanup = 0;
  private closing = false;
  /** The visits still open, and what each has done so far (written when it ends, or when the server stops). */
  private open = new Map<number | bigint, () => ActivitySummary | undefined>();
  healthy = true;

  constructor(dir: string, private key: string, private now = Date.now) {
    if (dir) mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(dir ? join(dir,'attendance.sqlite') : ':memory:');
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS visits(
        visitor TEXT NOT NULL, kind TEXT NOT NULL, instance INTEGER NOT NULL,
        entered INTEGER NOT NULL, exited INTEGER, reason TEXT
      );
      CREATE INDEX IF NOT EXISTS entered_idx ON visits(entered);
      CREATE INDEX IF NOT EXISTS exited_idx ON visits(exited);
      CREATE TABLE IF NOT EXISTS pulse(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL);
      UPDATE visits SET exited=max(entered,coalesce((SELECT ts FROM pulse WHERE id=1),entered)),reason='interrupted'
        WHERE exited IS NULL;
    `);
    // How each visit came in (added 12-15; older rows have neither).
    const columns = new Set((this.db.prepare('PRAGMA table_info(visits)').all() as { name: string }[]).map((c) => c.name));
    if (!columns.has('via')) this.db.exec('ALTER TABLE visits ADD COLUMN via TEXT');
    if (!columns.has('ref')) this.db.exec('ALTER TABLE visits ADD COLUMN ref TEXT');
    // What each visit did (added 12-16): metres walked, seconds with the mic on, the places it reached, what it tried.
    for (const [name, type] of [['walked', 'INTEGER'], ['mic', 'INTEGER'], ['places', 'TEXT'], ['acts', 'TEXT']]) if (!columns.has(name)) this.db.exec(`ALTER TABLE visits ADD COLUMN ${name} ${type}`);
    this.pulse();
  }

  private failure() {
    if (this.healthy) console.error('[attendance] storage error; counts may be incomplete');
    this.healthy = false;
  }

  pulse() {
    if (this.closing) return;
    try {
      const time=this.now();
      this.db.prepare('INSERT OR REPLACE INTO pulse VALUES(1,?)').run(time);
      if (time-this.lastCleanup>=DAY) {
        this.db.prepare('DELETE FROM visits WHERE exited < ?').run(time-90*DAY);
        this.lastCleanup=time;
      }
    } catch { this.failure(); }
  }

  private activity(id: number | bigint) {
    const summary = this.open.get(id)?.();
    this.open.delete(id);
    return summary ? [summary.walked, summary.mic, summary.places.join(','), JSON.stringify(summary.acts)] : [null, null, null, null];
  }

  enter(ticket: SeoulTicket, instance: number, entry: Entry = {}, activity?: () => ActivitySummary | undefined) {
    if (this.closing) return;
    try {
      const visitor=createHmac('sha256',this.key).update('seoul-visits-v1:'+ticket.kind+':'+ticket.sub).digest('hex');
      const id=this.db.prepare('INSERT INTO visits(visitor,kind,instance,entered,via,ref) VALUES(?,?,?,?,?,?)')
        .run(visitor,ticket.kind,instance,this.now(),entry.via??'direct',entry.ref??null).lastInsertRowid;
      if (activity) this.open.set(id, activity);
      return (code: number) => {
        if (this.closing) return;
        try {
          this.db.prepare('UPDATE visits SET exited=max(entered,?),reason=?,walked=?,mic=?,places=?,acts=? WHERE rowid=? AND exited IS NULL')
            .run(this.now(),code===1006?'disconnected':'closed',...this.activity(id),id);
        } catch { this.failure(); }
      };
    } catch { this.failure(); }
  }

  shutdown() {
    if (this.closing) return;
    this.closing=true;
    try {
      const time = this.now();
      for (const id of [...this.open.keys()]) this.db.prepare("UPDATE visits SET exited=max(entered,?), reason='shutdown',walked=?,mic=?,places=?,acts=? WHERE rowid=? AND exited IS NULL").run(time,...this.activity(id),id);
      this.db.prepare("UPDATE visits SET exited=max(entered,?), reason='shutdown' WHERE exited IS NULL").run(time);
      this.db.close();
    } catch { this.failure(); }
  }

  // KST calendar day, including visitors already inside at midnight.
  report(date: string, instance?: number) {
    const start=Date.parse(date+'T00:00:00+09:00');
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(start) || seoulDate(start)!==date) return null;
    const rows=this.db.prepare('SELECT * FROM visits WHERE entered < ? AND (exited IS NULL OR exited >= ?)'+
      (instance===undefined?'':' AND instance=?')).all(start+DAY,start,...(instance===undefined?[]:[instance])) as Row[];
    const now=this.now();
    const bucket=(from:number,to:number)=>{
      const users=new Set<string>();
      let joins=0, leaves=0, memberJoins=0, interrupted=0, shutdown=0, disconnected=0, duration=0, active=0;
      const events:[number,number][]=[];
      for(const row of rows){
        if(row.entered>=to || (row.exited!==null&&row.exited<from))continue;
        users.add(row.visitor);
        if(row.entered>=from){
          joins++;
          if(row.kind==='member')memberJoins++;
          events.push([row.entered,1]);
        } else active++;
        if(row.exited!==null&&row.exited<to){
          leaves++;
          if(row.reason==='interrupted')interrupted++;
          if(row.reason==='shutdown')shutdown++;
          if(row.reason==='disconnected')disconnected++;
          duration+=row.exited-row.entered;
          events.push([row.exited,-1]);
        }
      }
      let peak=active;
      for(const [,delta] of events.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
        active+=delta;
        peak=Math.max(peak,active);
      }
      return {joins,leaves,uniqueVisitors:users.size,memberJoins,guestJoins:joins-memberJoins,peak,
        endOnline:active,avgStaySeconds:leaves?Math.round(duration/leaves/1000):null,disconnected,shutdown,interrupted};
    };
    const hourly=Array.from({length:Math.max(0,Math.min(24,Math.floor((now-start)/HOUR)+1))},(_,hour)=>({
      hour,...bucket(start+hour*HOUR,start+(hour+1)*HOUR)
    }));
    // Visitors who came in that day, by the way their first visit of the day came (people, not reloads).
    const first=new Map<string,Row>();
    for(const row of [...rows].sort((a,b)=>a.entered-b.entered)) if(row.entered>=start&&!first.has(row.visitor)) first.set(row.visitor,row);
    const tally=(pick:(row:Row)=>string)=>{const out:Record<string,number>={};for(const row of first.values()){const key=pick(row);out[key]=(out[key]??0)+1;}return out;};
    const sources={via:tally((row)=>row.via??'unknown'),ref:tally((row)=>row.ref??'none')};
    // What the visits that ended that day did (visits from before 12-16 have no record of it).
    const done=rows.filter((row)=>row.exited!==null&&row.exited>=start&&row.exited<start+DAY&&row.walked!==null);
    const places:Record<string,number>={}, acts:Record<string,{times:number;visitors:number}>={};
    const reached=new Map<string,Set<string>>(), tried=new Map<string,Set<string>>();
    for(const row of done){
      for(const place of (row.places??'').split(',').filter(Boolean)){ if(!reached.has(place))reached.set(place,new Set()); reached.get(place)!.add(row.visitor); }
      const counts=readActs(row.acts);
      for(const [act,times] of Object.entries(counts)){ acts[act]??={times:0,visitors:0}; acts[act].times+=Number(times)||0; if(!tried.has(act))tried.set(act,new Set()); tried.get(act)!.add(row.visitor); }
    }
    for(const [place,who] of reached) places[place]=who.size;
    for(const [act,who] of tried) acts[act].visitors=who.size;
    const walked=done.map((row)=>row.walked??0).sort((a,b)=>a-b);
    const activity={visits:done.length,walkedMedian:walked.length?walked[Math.floor(walked.length/2)]:null,walkedMax:walked.at(-1)??null,
      micSeconds:done.reduce((sum,row)=>sum+(row.mic??0),0),micVisitors:new Set(done.filter((row)=>(row.mic??0)>0).map((row)=>row.visitor)).size,places,acts};
    const visits=rows.filter((row)=>row.entered>=start&&row.entered<start+DAY).sort((a,b)=>a.entered-b.entered).map((row)=>({
      visitor:row.visitor.slice(0,8),kind:row.kind,entered:new Date(row.entered+9*HOUR).toISOString().slice(11,19),
      staySeconds:row.exited===null?null:Math.round((row.exited-row.entered)/1000),via:row.via,ref:row.ref,
      walked:row.walked,mic:row.mic,places:row.places?row.places.split(','):null,acts:row.acts?readActs(row.acts):null,
    }));
    return {date,timezone:'Asia/Seoul',instance:instance??'all',healthy:this.healthy,summary:bucket(start,start+DAY),sources,activity,visits,hourly};
  }
}

function readActs(text: string | null): Record<string, number> {
  try { return JSON.parse(text ?? '{}') as Record<string, number>; } catch { return {}; }
}

export function attendanceCsv(report: NonNullable<ReturnType<Attendance['report']>>) {
  const rows=[{hour:'total',...report.summary},...report.hourly];
  return ['date,instance,'+Object.keys(rows[0]).join(','),...rows.map(r=>[report.date,report.instance,...Object.values(r)].join(','))].join('\r\n')+'\r\n';
}
