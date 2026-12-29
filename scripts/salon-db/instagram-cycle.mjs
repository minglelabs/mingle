// 인스타 작업을 계정 하나로 차례대로: 실장 검색 → 실장 후보 확인 → 업체 프로필 업데이트 → 휴식, 할 일이 없을 때까지 반복.
//   REFRESH_BEFORE=2026-12-29 node instagram-cycle.mjs
// 챌린지·로그인 화면이면 완전히 멈춘다. 연속 실패는 40분 쉬고, 세 번 이어지면 멈춘다.
import { spawn } from 'node:child_process';
import { pool, sleep } from './db.mjs';

const BEFORE = process.env.REFRESH_BEFORE || null;
const run = (args, env) => new Promise((res) =>
  spawn(process.execPath, args, { cwd: import.meta.dirname, stdio: 'inherit', env: { ...process.env, ...env } }).on('exit', (c) => res(c ?? 1)));
const left = async () => (await pool.query(
  `SELECT (SELECT count(*) FROM clinic_staff_queries WHERE done_at IS NULL)::int AS queries,
          (SELECT count(*) FROM clinic_staff WHERE status='candidate')::int AS candidates,
          (SELECT count(*) FROM salons WHERE instagram_handle ~ '^[A-Za-z0-9._]+$' AND instagram_handle <> 'https'
             AND (raw_instagram IS NULL OR ($1::timestamptz IS NOT NULL AND coalesce(greatest(
               (enriched_at->>'instagram')::timestamptz, (enriched_at->>'instagram_miss')::timestamptz), 'epoch') < $1::timestamptz)))::int AS profiles`,
  [BEFORE])).rows[0];

let bad = 0;
for (;;) {
  const n = await left();
  console.log(`${new Date().toLocaleString()} 남은 일 ${JSON.stringify(n)}`);
  if (!n.queries && !n.candidates && !n.profiles) break;
  const steps = [
    n.queries && [['clinic-staff.mjs', 'search'], { MAX: '40' }],
    (n.candidates || n.queries) && [['clinic-staff.mjs', 'visit'], { MAX: '30' }],
    n.profiles && [['instagram-profiles.mjs'], { MIN: '40', MAX: '80' }],
  ].filter(Boolean);
  for (const [args, env] of steps) {
    const code = await run(args, env);
    if (code === 42) {
      console.log('인스타가 확인을 요구함 → 전체 중단. 크롬 창에서 확인한 뒤 다시 실행하세요.');
      process.exit(42);
    }
    bad = code ? bad + 1 : 0;
    if (bad >= 3) {
      console.log('세 번 연속 실패 → 중단');
      process.exit(43);
    }
    if (code) await sleep(40 * 60_000);
  }
  await sleep(60_000 + Math.random() * 180_000);
}
console.log('모두 끝');
await pool.end();
