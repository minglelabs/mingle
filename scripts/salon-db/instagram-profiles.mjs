// 인스타 프로필 수집·업데이트 (별도 크롬 창, 처음 한 번 직접 로그인)
//   node instagram-profiles.mjs        MIN=40 MAX=120 (실행당 프로필 수, 그 사이 랜덤), GAP=30 (프로필 간 평균 초)
//   REFRESH_BEFORE=2026-12-29          이 시각 전에 받은 업체도 다시 받는다 (없으면 아직 안 받은 곳만)
// 프로필 페이지를 열 때 앱이 받아오는 JSON 응답을 가로채서 저장한다:
//   이름, 소개글, 카테고리, 링크, 팔로워/팔로잉/게시물 수, 비즈니스 여부, 연락 방식,
//   최근 게시물 12개 → salons.raw_instagram(최신 12개) + instagram_posts(지금까지 본 게시물 전부)
//   사진은 새 게시물만 ~/salon-db/photos/ig/<salon_id>/<게시물 코드>.jpg
// 챌린지/로그인 화면이 뜨면 즉시 멈춘다 (계정 보호).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pool, sleep } from './db.mjs';
import { ensureLogin, scrape, closeChrome, toNum, toJson, page, EXIT_BLOCKED, EXIT_RETRY } from './instagram-lib.mjs';
import { addStaffCandidates } from './clinic-staff-lib.mjs';

// 실행마다 새 브라우저로 → 메모리 누적 방지. 실행당 개수는 MIN~MAX 사이 랜덤
const MAX_CAP = Number(process.env.MAX || 100);
const MIN = Number(process.env.MIN || MAX_CAP);
const MAX = MIN + Math.floor(Math.random() * (MAX_CAP - MIN + 1));
const GAP = Number(process.env.GAP || 30) * 1000;
const BEFORE = process.env.REFRESH_BEFORE || null;
const MIN_DISK_GB = Number(process.env.MIN_DISK_GB || 12); // 남은 디스크가 이보다 적으면 사진은 건너뜀
const PHOTO_DIR = path.join(os.homedir(), 'salon-db', 'photos', 'ig');

const diskOk = async () => {
  const s = await fs.statfs(os.homedir());
  return (s.bavail * s.bsize) / 1e9 > MIN_DISK_GB;
};

async function download(salonId, code, url) {
  if (!url || !code) return null;
  try {
    const res = await page.request.get(url, { timeout: 20000 });
    if (!res.ok()) return null;
    const dir = path.join(PHOTO_DIR, String(salonId));
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${code}.jpg`);
    await fs.writeFile(file, await res.body());
    return file;
  } catch {
    return null;
  }
}

async function save(s, r) {
  const u = r.user;
  const posts = r.media;
  await pool.query(
    `UPDATE salons SET instagram_full_name=$2, instagram_bio=$3, instagram_category=$4, instagram_external_url=$5,
       instagram_followers=$6, instagram_following=$7, instagram_posts=$8, instagram_is_business=$9,
       instagram_contact=$10, raw_instagram=$11,
       enriched_at = enriched_at || jsonb_build_object('instagram', now()), updated_at=now()
     WHERE id=$1`,
    [s.id, u.full_name ?? null, u.biography ?? null, u.category ?? u.category_name ?? null,
     u.external_url ?? r.dom.links[0] ?? null,
     toNum(u.follower_count ?? r.dom.followers), toNum(u.following_count ?? r.dom.following),
     toNum(u.media_count ?? r.dom.posts), u.is_business ?? u.is_business_account ?? null,
     u.business_contact_method ?? null,
     toJson({ user: u, bio_links: u.bio_links, email: u.public_email, phone: u.public_phone_number || u.contact_phone_number, posts, header: r.dom.text })],
  );
  const { rows: had } = await pool.query(
    `SELECT permalink FROM salon_photos WHERE salon_id=$1 AND source='instagram' AND local_path IS NOT NULL`, [s.id]);
  const seen = new Set(had.map((p) => p.permalink));
  const room = await diskOk();
  let fresh = 0;
  for (const p of posts) {
    const { rows: ins } = await pool.query(
      `INSERT INTO instagram_posts (salon_id, code, posted_at, type, likes, comments, caption, tagged)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (salon_id, code) DO UPDATE SET likes=EXCLUDED.likes, comments=EXCLUDED.comments,
         caption=EXCLUDED.caption, tagged=EXCLUDED.tagged, last_seen=now()
       RETURNING (xmax = 0) AS inserted`,
      [s.id, p.code, p.taken_at, p.type, p.likes, p.comments, p.caption?.replace(/\u0000/g, '') ?? null, toJson(p.tagged || [])],
    );
    if (ins[0].inserted) fresh++;
    if (seen.has(p.url)) continue;
    const local = room ? await download(s.id, p.code, p.img) : null;
    await pool.query(
      `INSERT INTO salon_photos (salon_id, source, url, permalink, attribution, taken_at, local_path)
       VALUES ($1,'instagram',$2,$2,$3,$4,$5)
       ON CONFLICT (salon_id, source, url) DO UPDATE SET local_path=COALESCE(EXCLUDED.local_path, salon_photos.local_path)`,
      [s.id, p.url, p.likes != null ? `likes ${p.likes} · comments ${p.comments}` : null, p.taken_at || null, local],
    );
  }
  // 병원 게시물에 태그된 사람 중 실장·상담 직함이 있는 계정 → 실장 후보로
  if (s.kind !== 'hair') await addStaffCandidates(posts.flatMap((p) => p.tagged || []), `tag:${s.id}`, s.id);
  return fresh;
}

await ensureLogin();
// 선정된 300곳 → 병원 → 미용실. 미용실은 최근까지 활동하던 곳부터.
const { rows } = await pool.query(
  `SELECT s.id, s.kind, s.name, s.instagram_handle, s.raw_instagram ? 'user' AS had
   FROM salons s
   WHERE s.instagram_handle ~ '^[A-Za-z0-9._]+$' AND s.instagram_handle <> 'https'
     AND (s.raw_instagram IS NULL
          OR ($2::timestamptz IS NOT NULL
              AND coalesce(greatest((s.enriched_at->>'instagram')::timestamptz, (s.enriched_at->>'instagram_miss')::timestamptz), 'epoch') < $2::timestamptz))
   ORDER BY (s.id IN (SELECT salon_id FROM refresh_first)) DESC, (s.raw_instagram ? 'notFound') IS TRUE, (s.kind <> 'hair') DESC,
            (SELECT max(p.posted_at) FROM instagram_posts p WHERE p.salon_id = s.id) DESC NULLS LAST, s.id
   LIMIT $1`,
  [MAX, BEFORE],
);
console.log(`instagram: ${rows.length} profiles`);
const miss = (id) => pool.query(
  `UPDATE salons SET enriched_at = enriched_at || jsonb_build_object('instagram_miss', now()),
     raw_instagram = CASE WHEN raw_instagram ? 'user' THEN raw_instagram || jsonb_build_object('goneAt', now()) ELSE '{"notFound":true}'::jsonb END
   WHERE id=$1`, [id]);
let fails = 0;
let exit = 0;
for (const [i, s] of rows.entries()) {
  try {
    const r = await scrape(s.instagram_handle);
    if (r.notFound) {
      // 예전 데이터는 남기고 '사라짐' 표시만
      await miss(s.id);
      console.log(`${new Date().toLocaleTimeString()} ${i + 1}/${rows.length} @${s.instagram_handle} 없음`);
    } else {
      // 빈 응답으로 기존 값을 덮어쓰지 않는다
      if (r.user.follower_count == null) throw new Error('프로필 응답 없음');
      if (!r.media.length && r.user.media_count > 0 && !r.user.is_private) throw new Error('게시물 응답 없음');
      const fresh = await save(s, r);
      console.log(`${new Date().toLocaleTimeString()} ${i + 1}/${rows.length} @${s.instagram_handle} followers=${r.user.follower_count} posts=${r.media.length} new=${fresh}`);
    }
    fails = 0;
  } catch (e) {
    console.warn(`@${s.instagram_handle}: ${e.message.split('\n')[0]}`);
    if (e.stop) {
      console.warn('챌린지/로그인 화면 감지 → 중단. 창에서 확인 후 다시 실행하세요.');
      exit = EXIT_BLOCKED;
      break;
    }
    if (++fails >= 5) {
      console.warn('5 errors in a row → 종료');
      exit = EXIT_RETRY;
      break;
    }
  }
  // 간격: 평균 GAP 기준 0.4~2배, 가끔(10%) 1~4분 더 쉼
  await sleep(GAP * (0.4 + Math.random() * 1.6) + (Math.random() < 0.1 ? 60_000 + Math.random() * 180_000 : 0));
}
if (exit !== EXIT_BLOCKED) await closeChrome(); // 막혔을 때는 창을 남겨 사람이 확인
await pool.end();
process.exit(exit);
