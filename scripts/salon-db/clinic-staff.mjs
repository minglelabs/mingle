// 성형외과·피부과 실장(상담·코디네이터·매니저) 인스타 계정 찾기
//   node clinic-staff.mjs seed                  검색어 만들기 (업종×직함×지역·성씨·시술 + 병원명별)
//   node clinic-staff.mjs search  MAX=40        계정 검색 → clinic_staff 에 후보로
//   node clinic-staff.mjs visit   MAX=40        후보 프로필을 열어 직함·병원 확인 → staff | rejected
//   node clinic-staff.mjs rematch               저장된 소개글로 소속 병원 매칭만 다시
import { pool, sleep } from './db.mjs';
import { addStaffCandidates, clinicKind, clinicParts, inClinic, loadClinics, matchClinic, roleOf } from './clinic-staff-lib.mjs';

const mode = process.argv[2];
const MAX = Number(process.env.MAX || 40);
const stamp = () => new Date().toLocaleTimeString();

async function seed() {
  const q = new Map(); // 검색어 → [우선순위, salon_id]
  const add = (text, pri, id = null) => { const k = text.replace(/\s+/g, ' ').trim(); if (!q.has(k)) q.set(k, [pri, id]); };
  const roles = ['실장', '상담실장', '총괄실장', '대표실장', '상담', '코디네이터', '매니저', '이사', '팀장'];
  for (const f of ['성형외과', '피부과', '성형', '의원', '클리닉', '미용병원']) for (const r of roles) add(`${f} ${r}`, 1);
  for (const t of ['쌍수', '눈성형', '코성형', '코수술', '윤곽', '가슴성형', '지방흡입', '지방이식', '리프팅', '실리프팅', '안면거상', '줄기세포',
    '보톡스', '필러', '울쎄라', '써마지', '시술', '모발이식', '남자성형', '재수술']) for (const r of ['실장', '상담실장']) add(`${t} ${r}`, 2);
  for (const t of ['plastic surgery consultant korea', 'korea clinic coordinator', 'gangnam clinic manager', 'korean dermatology coordinator',
    '韓国 美容外科 室長', '韓国 皮膚科 カウンセラー', '韩国 整形 室长', '韩国 皮肤科 咨询', 'phẫu thuật thẩm mỹ hàn quốc tư vấn']) add(t, 2);
  for (const l of ['강남', '압구정', '신사', '청담', '논현', '신논현', '역삼', '선릉', '삼성', '서초', '교대', '잠실', '송파', '건대', '성수', '홍대', '합정',
    '신촌', '명동', '을지로', '종로', '여의도', '목동', '마곡', '발산', '영등포', '구로', '신림', '사당', '이태원', '한남', '용산', '왕십리', '노원', '수유', '미아',
    '천호', '강동', '서울', '부산', '서면', '해운대', '센텀', '남포동', '동래', '연산동', '광안리', '덕천']) for (const s of ['성형외과 실장', '피부과 실장', '상담실장']) add(`${l} ${s}`, 2);
  for (const n of '김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민') for (const f of ['성형외과', '피부과']) add(`${f} ${n}실장`, 3);
  // 병원명별. 지점이 여럿이면 한 번만. 선정된 곳 → 리뷰 많은 곳 순
  const { rows } = await pool.query(
    `SELECT id, name, kind, coalesce(naver_visitor_reviews,0)+coalesce(blog_review_count,0) AS n, id IN (SELECT salon_id FROM refresh_first) AS picked
     FROM salons WHERE kind <> 'hair' AND status ~ '영업|정상' ORDER BY picked DESC, n DESC`);
  for (const r of rows) {
    const { core } = clinicParts(r.name);
    if (!core) continue;
    const suffix = /성형외과/.test(r.name) ? '성형외과' : /피부과/.test(r.name) ? '피부과' : /클리닉/.test(r.name) ? '클리닉' : '의원';
    add(`${core}${suffix} 실장`, r.picked ? 1 : r.n >= 300 ? 4 : 5, r.id);
  }
  for (const [k, [pri, id]] of q) await pool.query(
    `INSERT INTO clinic_staff_queries (query, priority, salon_id) VALUES ($1,$2,$3) ON CONFLICT (query) DO NOTHING`, [k, pri, id]);
  console.log(`검색어 ${q.size}개`);
}

async function search() {
  const ig = await import('./instagram-lib.mjs');
  await ig.ensureLogin();
  const { page } = ig;
  await sleep(3000);
  const { rows } = await pool.query(
    `SELECT query FROM clinic_staff_queries WHERE done_at IS NULL ORDER BY priority, random() LIMIT $1`, [MAX]);
  console.log(`search: ${rows.length}`);
  if (!rows.length) return 0;
  await page.goto('https://www.instagram.com/explore/', { waitUntil: 'domcontentloaded' });
  await sleep(4000);
  // 알림 켜기 안내는 "나중에 하기"로 닫는다
  const later = page.getByText('나중에 하기', { exact: true });
  if (await later.count()) await later.first().click({ timeout: 4000 }).catch(() => {});
  const input = page.locator('input[placeholder="검색"], input[placeholder="Search"]').first();
  let fails = 0;
  for (const { query } of rows) {
    try {
      ig.checkBlocked();
      await input.fill('', { timeout: 10000 });
      await sleep(500);
      const wait = page.waitForResponse(
        (r) => {
          if (!/graphql/.test(r.url())) return false;
          const body = r.request().postData() || '';
          return /SearchBoxRefetchableQuery/.test(body) && decodeURIComponent(body.replace(/\+/g, ' ')).includes(JSON.stringify(query).slice(1, -1));
        }, { timeout: 15000 }).catch(() => null);
      await input.pressSequentially(query, { delay: 60 });
      const res = await wait;
      if (!res) throw new Error('검색 응답 없음');
      if (res.status() === 429) throw new Error('429');
      const users = ig.deepCollect(await res.json(), (o) => o.username && 'full_name' in o);
      const hits = await addStaffCandidates(users, query);
      await pool.query('UPDATE clinic_staff_queries SET results=$2, hits=$3, done_at=now() WHERE query=$1', [query, users.length, hits]);
      console.log(`${stamp()} "${query}" 결과 ${users.length} 새 후보 ${hits}`);
      fails = 0;
    } catch (e) {
      console.warn(`"${query}": ${e.message.split('\n')[0]}`);
      if (e.stop) return ig.EXIT_BLOCKED;
      if (++fails >= 4) return ig.EXIT_RETRY;
      await sleep(20_000);
    }
    await sleep(7000 + Math.random() * 9000);
  }
  return 0;
}

const mentionsOf = (bio, user) => [...new Set([
  ...(user?.biography_with_entities?.entities || []).map((e) => e.user?.username),
  ...((bio || '').match(/@[A-Za-z0-9._]+/g) || []).map((m) => m.slice(1).replace(/\.$/, '')),
].filter(Boolean).map((h) => h.toLowerCase()))];

async function visit() {
  const ig = await import('./instagram-lib.mjs');
  await ig.ensureLogin();
  const clinics = await loadClinics();
  const { rows } = await pool.query(
    `SELECT * FROM clinic_staff WHERE status='candidate' ORDER BY (name ~ '실장') DESC NULLS LAST, id LIMIT $1`, [MAX]);
  console.log(`visit: ${rows.length}`);
  let fails = 0;
  for (const c of rows) {
    try {
      const r = await ig.scrape(c.handle);
      const u = r.user || {};
      if (r.notFound) {
        await pool.query(`UPDATE clinic_staff SET status='gone', fetched_at=now() WHERE id=$1`, [c.id]);
      } else if (u.follower_count == null) {
        throw new Error('프로필 응답 없음');
      } else {
        const text = `${u.full_name || ''}\n${u.biography || ''}`;
        const role = roleOf(text);
        const ok = role && inClinic(text);
        if (!ok || u.is_private) {
          // 직함을 공개하지 않은 개인·비공개 계정은 정보를 남기지 않는다
          await pool.query(`UPDATE clinic_staff SET status=$2, name=NULL, fetched_at=now() WHERE id=$1`, [c.id, u.is_private && ok ? 'private' : 'rejected']);
          console.log(`${stamp()} @${c.handle} 제외`);
        } else {
          const m = matchClinic(clinics, { text, mentions: mentionsOf(u.biography, u), hintSalonId: c.hint_salon_id });
          const kind = clinics.find((x) => x.id === (m?.salon_id ?? m?.options?.[0]))?.kind ?? clinicKind(text);
          const strip = (s) => s?.replace(/\u0000/g, '') ?? null;
          await pool.query(
            `UPDATE clinic_staff SET status='staff', name=$2, role=$3, kind=$4, bio=$5, salon_id=$6, salon_options=$7, match_basis=$8,
               followers=$9, posts=$10, last_post=$11, external_url=$12, bio_links=$13, fetched_at=now() WHERE id=$1`,
            [c.id, strip(u.full_name), role, kind, strip(u.biography), m?.salon_id ?? null, m?.options ?? null, m?.basis ?? null,
             u.follower_count, u.media_count, r.media[0]?.taken_at ?? null, u.external_url || null,
             (u.bio_links || []).map((l) => l.url).filter(Boolean)],
          );
          console.log(`${stamp()} @${c.handle} ${role} | ${u.full_name} | ${m?.basis ?? '병원 모름'} ${m?.salon_id ?? ''}`);
        }
      }
      fails = 0;
    } catch (e) {
      console.warn(`@${c.handle}: ${e.message.split('\n')[0]}`);
      if (e.stop) return ig.EXIT_BLOCKED;
      if (++fails >= 4) return ig.EXIT_RETRY;
    }
    await sleep(15_000 + Math.random() * 30_000);
  }
  return 0;
}

async function rematch() {
  const clinics = await loadClinics();
  const { rows } = await pool.query(`SELECT * FROM clinic_staff WHERE status='staff'`);
  for (const c of rows) {
    const text = `${c.name || ''}\n${c.bio || ''}`;
    const m = matchClinic(clinics, { text, mentions: mentionsOf(c.bio), hintSalonId: c.hint_salon_id });
    const kind = clinics.find((x) => x.id === (m?.salon_id ?? m?.options?.[0]))?.kind ?? clinicKind(text);
    await pool.query(`UPDATE clinic_staff SET status=$2, role=$3, kind=$4, salon_id=$5, salon_options=$6, match_basis=$7 WHERE id=$1`,
      [c.id, roleOf(text) && inClinic(text) ? 'staff' : 'rejected', roleOf(text), kind, m?.salon_id ?? null, m?.options ?? null, m?.basis ?? null]);
  }
  console.log(`rematch ${rows.length}`);
}

const code = (await { seed, search, visit, rematch }[mode]()) || 0;
await pool.end();
process.exit(code);
