import { createHmac } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SeoulTicket } from './ticket.ts';

const HOUR = 3600000;
const DAY = 24 * HOUR;
export const seoulDate = (ms: number) => new Date(ms + 9 * HOUR).toISOString().slice(0,10);
type Row = { visitor: string; kind: string; instance: number; entered: number; exited: number | null; reason: string | null; via: string | null; ref: string | null };
export type Entry = { via?: string | null; ref?: string | null };

// One writer, like the world itself. No client event, raw account id, name, ticket or address is stored.
export class Attendance {
  private db: DatabaseSync;
  private lastCleanup = 0;
  private closing = false;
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

  enter(ticket: SeoulTicket, instance: number, entry: Entry = {}) {
    if (this.closing) return;
    try {
      const visitor=createHmac('sha256',this.key).update('seoul-visits-v1:'+ticket.kind+':'+ticket.sub).digest('hex');
      const id=this.db.prepare('INSERT INTO visits(visitor,kind,instance,entered,via,ref) VALUES(?,?,?,?,?,?)')
        .run(visitor,ticket.kind,instance,this.now(),entry.via??'direct',entry.ref??null).lastInsertRowid;
      return (code: number) => {
        if (this.closing) return;
        try {
          this.db.prepare('UPDATE visits SET exited=max(entered,?),reason=? WHERE rowid=? AND exited IS NULL')
            .run(this.now(),code===1006?'disconnected':'closed',id);
        } catch { this.failure(); }
      };
    } catch { this.failure(); }
  }

  shutdown() {
    if (this.closing) return;
    this.closing=true;
    try {
      this.db.prepare("UPDATE visits SET exited=max(entered,?), reason='shutdown' WHERE exited IS NULL").run(this.now());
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
    return {date,timezone:'Asia/Seoul',instance:instance??'all',healthy:this.healthy,summary:bucket(start,start+DAY),sources,hourly};
  }
}

export function attendanceCsv(report: NonNullable<ReturnType<Attendance['report']>>) {
  const rows=[{hour:'total',...report.summary},...report.hourly];
  return ['date,instance,'+Object.keys(rows[0]).join(','),...rows.map(r=>[report.date,report.instance,...Object.values(r)].join(','))].join('\r\n')+'\r\n';
}
