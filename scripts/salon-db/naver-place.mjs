// 네이버 플레이스(모바일 웹)에서 카카오로 모은 미용실을 찾아 상세를 붙인다.
//   node naver-place.mjs            (LIMIT=100, HEADLESS=0 으로 창 보기)
//   REFRESH_BEFORE=2026-12-29        이미 붙은 곳도 그 전에 받은 것이면 상세(/home)를 다시 받는다
// 매장마다: 목록 검색(이름 + 좌표) → 이름/주소 매칭 → /home 의 __APOLLO_STATE__ 에서
//   방문자 리뷰 수·평점, 블로그 리뷰 수, 네이버 예약 여부, 톡톡, 매장/디자이너 인스타, 메뉴, 편의시설, 사진
import { chromium } from 'playwright-core';
import { pool, sleep, LIMIT } from './db.mjs';
import { isMatch, instagramHandle } from './match.mjs';

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const jitter = (ms) => sleep(ms + Math.random() * ms);
// 미용실은 /hairshop, 병원(성형외과·피부과)은 /hospital — 구조는 같다
const sect = (s) => (s.kind && s.kind !== 'hair' ? 'hospital' : 'hairshop');

// 메모리 절약: 디스크 캐시 끔, 이미지·폰트·영상은 받지 않음 (필요한 건 __APOLLO_STATE__ 뿐)
const browser = await chromium.launch({
  channel: 'chrome',
  headless: process.env.HEADLESS !== '0',
  args: ['--disk-cache-size=1', '--media-cache-size=1', '--disable-gpu', '--js-flags=--max-old-space-size=512'],
});
const page = await browser.newPage({ locale: 'ko-KR', userAgent: UA, viewport: { width: 420, height: 900 } });
await page.route('**/*', (r) =>
  ['image', 'font', 'media'].includes(r.request().resourceType()) ? r.abort() : r.continue(),
);

async function apollo(url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__APOLLO_STATE__, null, { timeout: 15000 });
  return page.evaluate(() => window.__APOLLO_STATE__);
}

async function findPlace(s) {
  const x = s.lng || 127.0276;
  const y = s.lat || 37.4979;
  const q = s.lat ? s.name : `${s.district || ''} ${s.name}`;
  const st = await apollo(
    `https://m.place.naver.com/${sect(s)}/list?query=${encodeURIComponent(q)}&x=${x}&y=${y}&clientX=${x}&clientY=${y}`,
  );
  const items = Object.entries(st)
    .filter(([k]) => k.startsWith('PlaceListBusinessesItem:'))
    .map(([, v]) => v);
  // roadAddress는 "부산대학로 39 2층"처럼 시/구가 빠져 있어 commonAddress("부산 금정구 장전동")에서 붙인다.
  return items.find((it) => {
    const prefix = (it.commonAddress || '').split(/\s+/).slice(0, 2).join(' ');
    return isMatch(s, {
      name: it.name,
      road: it.roadAddress ? `${prefix} ${it.roadAddress}` : null,
      jibun: `${it.commonAddress || ''} ${it.address || ''}`,
    });
  });
}

function deepFind(obj, key, out = []) {
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (k === key) out.push(v);
      deepFind(v, key, out);
    }
  }
  return out;
}

function summarize(st, id) {
  const base = st[`PlaceDetailBase:${id}`] || {};
  const all = JSON.stringify(st);
  const homepages = JSON.stringify(deepFind(st.ROOT_QUERY, 'homepages'));
  const shopIg = (homepages.match(/instagram\.com\/[A-Za-z0-9._]+/g) || []).map((u) => instagramHandle(u)).filter(Boolean);
  const stylists = Object.entries(st)
    .filter(([k]) => k.startsWith('Stylist:'))
    .map(([, v]) => ({ name: v.name, url: v.url, booking: v.bookingUrl }));
  const stylistIg = [...new Set(stylists.map((v) => instagramHandle(v.url)).filter(Boolean))];
  const menus = Object.entries(st)
    .filter(([k]) => k.startsWith('Menu:'))
    .map(([, v]) => ({ name: v.name, price: v.price }));
  const photos = Object.entries(st)
    .filter(([k]) => /TopPhotoItem|PhotoItem/.test(k))
    .map(([, v]) => ({ url: v.originalUrl, title: v.title, date: v.date }))
    .filter((p) => p.url)
    .slice(0, 20);
  const booking = /booking\.naver\.com/.test(all);
  return {
    base: {
      id,
      name: base.name,
      category: base.category,
      roadAddress: base.roadAddress,
      address: base.address,
      phone: base.phone,
      virtualPhone: base.virtualPhone,
      conveniences: base.conveniences,
      paymentInfo: base.paymentInfo,
      visitorReviewsTotal: base.visitorReviewsTotal,
      visitorReviewsScore: base.visitorReviewsScore,
      cafeBlogReviewsTotal: base.cafeBlogReviewsTotal,
      talktalkUrl: base.talktalkUrl,
      coordinate: base.coordinate,
    },
    homepages: JSON.parse(homepages || '[]'),
    shopIg: shopIg[0] || null,
    stylistIg,
    stylists,
    menus,
    photos,
    booking,
  };
}

async function save(s, id, d) {
  await pool.query(
    `UPDATE salons SET naver_place_id=$2, naver_url=$3, naver_visitor_reviews=$4, naver_score=$5,
       naver_blog_reviews=$6, naver_booking=$7, naver_talktalk=$8, stylist_instagrams=COALESCE($9,stylist_instagrams),
       -- 예전 인스타 계정이 사라졌는데 네이버에 새 주소가 걸려 있으면 그쪽으로 바꾸고 다시 수집하게 한다
       instagram_handle=CASE WHEN $10::text IS NOT NULL AND (raw_instagram ? 'notFound' OR raw_instagram ? 'goneAt') THEN $10 ELSE COALESCE(instagram_handle,$10) END,
       raw_instagram=CASE WHEN $10::text IS NOT NULL AND $10 IS DISTINCT FROM instagram_handle AND (raw_instagram ? 'notFound' OR raw_instagram ? 'goneAt') THEN NULL ELSE raw_instagram END,
       phone=COALESCE(phone,$11), raw_naver=$12,
       enriched_at = enriched_at || jsonb_build_object('naver', now()), updated_at=now()
     WHERE id=$1`,
    [s.id, id, `https://m.place.naver.com/${sect(s)}/${id}/home`, d.base.visitorReviewsTotal ?? null,
     d.base.visitorReviewsScore ?? null, d.base.cafeBlogReviewsTotal ?? null, d.booking, d.base.talktalkUrl || null,
     d.stylistIg.length ? d.stylistIg : null, d.shopIg, d.base.phone || d.base.virtualPhone || null, d],
  );
  for (const p of d.photos) {
    await pool.query(
      `INSERT INTO salon_photos (salon_id, source, url, permalink, attribution) VALUES ($1,'naver',$2,$3,$4)
       ON CONFLICT DO NOTHING`,
      [s.id, p.url, `https://m.place.naver.com/${sect(s)}/${id}/photo`, p.title || null],
    );
  }
}

const BEFORE = process.env.REFRESH_BEFORE || null;
const { rows } = await pool.query(
  `SELECT * FROM salons WHERE kakao_place_id IS NOT NULL AND (kind = 'hair' OR raw_kakao IS NOT NULL)
     AND (NOT (enriched_at ? 'naver')
          OR ($1::timestamptz IS NOT NULL AND naver_place_id IS NOT NULL AND (enriched_at->>'naver')::timestamptz < $1::timestamptz))
   ORDER BY (id IN (SELECT salon_id FROM refresh_first)) DESC, (kind <> 'hair') DESC, blog_review_count DESC NULLS LAST, id ${LIMIT ? `LIMIT ${LIMIT}` : ''}`,
  [BEFORE],
);
console.log(`naver: ${rows.length} salons`);
let hit = 0;
let errors = 0;
let gone = 0;
for (const [i, s] of rows.entries()) {
  try {
    const it = s.naver_place_id ? { id: s.naver_place_id } : await findPlace(s);
    if (it) {
      if (!s.naver_place_id) await jitter(1200);
      const st = await apollo(`https://m.place.naver.com/${sect(s)}/${it.id}/home`);
      try {
        const d = summarize(st, it.id);
        if (!d.base.name) {
          // 네이버에서 내려간 곳(폐업 등): 옛 데이터는 두고 표시만
          await pool.query(
            `UPDATE salons SET enriched_at = enriched_at || jsonb_build_object('naver', now(), 'naver_gone', now()) WHERE id=$1`, [s.id]);
          gone++;
          errors = 0;
          await jitter(1500);
          continue;
        }
        await save(s, it.id, d);
        hit++;
      } catch (e) {
        if (e.code !== '23505') throw e;
        // 카카오 중복 매장이 같은 네이버 매장에 매칭됨 → 이미 붙은 쪽만 두고 이건 처리됨 표시
        await pool.query(
          `UPDATE salons SET enriched_at = enriched_at || jsonb_build_object('naver', now()), contact_notes = coalesce(contact_notes,'') || $2 WHERE id=$1`,
          [s.id, ` [naver dup ${it.id}]`],
        );
      }
    } else {
      await pool.query(
        `UPDATE salons SET enriched_at = enriched_at || jsonb_build_object('naver', now()) WHERE id=$1`,
        [s.id],
      );
    }
    errors = 0;
  } catch (e) {
    console.warn(`#${s.id} ${s.name}: ${e.message.split('\n')[0]}`);
    if (++errors >= 5) {
      // 브라우저가 멈춘 경우가 많아 종료 → 바깥 루프가 새 브라우저로 다시 시작
      console.warn('5 errors in a row, exiting (outer loop restarts)');
      break;
    }
  }
  if (i % 20 === 0) console.log(`${new Date().toLocaleTimeString()} ${i}/${rows.length} matched=${hit} gone=${gone}`);
  await jitter(1500);
}
console.log(`done: matched ${hit}/${rows.length}`);
await browser.close();
await pool.end();
// 할 일이 없으면 run-loop.sh 도 끝낸다
if (!rows.length) process.exit(10);
