// 선정 목록(instagram_picks 뷰: 미용실 200 + 성형·피부과 100)을 눈으로 확인하는 로컬 페이지.
//   node review-server.mjs   → http://127.0.0.1:4788
// 업체별 인스타 프로필·지표와 최근 게시물 12장(로컬에 받아 둔 사진의 썸네일)을 보여 준다. 읽기 전용.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pool } from './db.mjs';

const PORT = Number(process.env.REVIEW_PORT || 4788);
const PHOTO_ROOT = path.join(os.homedir(), 'salon-db', 'photos');
const THUMB_DIR = path.join(os.homedir(), 'salon-db', 'thumbs');
const run = promisify(execFile);

async function loadPicks() {
  const { rows: top } = await pool.query(`
    SELECT grp, rank::int AS rank, score, kind, city, district, name, account_type, handle, ig_name, ig_category, bio,
           followers, media, highlights::int AS highlights, posts_30d::int AS posts_30d, posts_90d::int AS posts_90d,
           days_since_post, to_char(last_post, 'YYYY-MM-DD') AS last_post, story_24h, avg_comments,
           naver_visitor, naver_blog, naver_booking, phone, ig_link, naver_url, kakao_url, website,
           to_char(ig_fetched, 'YYYY-MM-DD') AS ig_fetched, id
    FROM instagram_picks ORDER BY grp = '미용실' DESC, rank`);
  const ids = top.map((r) => r.id);
  const { rows: photos } = await pool.query(
    `SELECT p.id, p.salon_id, p.permalink, p.attribution,
            to_char(p.taken_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS day
     FROM salon_photos p
     WHERE p.source = 'instagram' AND p.local_path IS NOT NULL AND p.salon_id = ANY($1)
     ORDER BY p.salon_id, p.taken_at DESC NULLS LAST`,
    [ids],
  );
  // 캡션과 게시물 형식(사진/영상/여러 장)은 수집해 둔 게시물 원본에서
  const { rows: posts } = await pool.query(
    `SELECT s.id AS salon_id, p->>'url' AS url, p->>'caption' AS caption, p->>'type' AS type
     FROM salons s, jsonb_array_elements(s.raw_instagram->'posts') p
     WHERE s.id = ANY($1)`,
    [ids],
  );
  const postBy = new Map(posts.map((p) => [`${p.salon_id} ${p.url}`, p]));
  const photosBy = new Map();
  for (const ph of photos) {
    // 지금 피드에 있는 최신 12개만 (예전에 받은 사진도 DB에는 남아 있음)
    const post = postBy.get(`${ph.salon_id} ${ph.permalink}`);
    if (!post) continue;
    const likes = /likes (\d+)/.exec(ph.attribution || '')?.[1];
    const comments = /comments (\d+)/.exec(ph.attribution || '')?.[1];
    if (!photosBy.has(ph.salon_id)) photosBy.set(ph.salon_id, []);
    photosBy.get(ph.salon_id).push({
      id: ph.id,
      url: ph.permalink,
      day: ph.day,
      type: { 1: '사진', 2: '영상', 8: '여러 장' }[post.type] || '',
      caption: (post.caption || '').slice(0, 400),
      likes: likes != null ? Number(likes) : null,
      comments: comments != null ? Number(comments) : null,
    });
  }
  return top.map((r) => ({ ...r, score: Number(r.score), photos: photosBy.get(r.id) || [] }));
}

// 썸네일: 원본(1080px)을 sips로 줄여 ~/salon-db/thumbs에 캐시. 동시에 너무 많이 돌지 않게 제한.
let running = 0;
const waiting = [];
async function slot(fn) {
  if (running >= 6) await new Promise((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

async function thumbFor(photoId) {
  const { rows } = await pool.query('SELECT local_path FROM salon_photos WHERE id = $1', [photoId]);
  const src = rows[0]?.local_path && path.resolve(rows[0].local_path);
  if (!src || !src.startsWith(PHOTO_ROOT + path.sep) || !fs.existsSync(src)) return null;
  const out = path.join(THUMB_DIR, `${photoId}.jpg`);
  if (!fs.existsSync(out)) {
    fs.mkdirSync(THUMB_DIR, { recursive: true });
    await slot(() =>
      run('sips', ['-Z', '420', '-s', 'format', 'jpeg', '-s', 'formatOptions', '70', src, '--out', out]),
    );
  }
  return out;
}

const KIND_LABEL = { hair: '미용실', derm: '피부과', plastic: '성형외과' };

function page(data) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>인스타 활발 업체 선정</title>
<style>
:root {
  --bg: #f6f6f4; --card: #ffffff; --text: #1d1d1b; --muted: #6b6b66; --line: #e4e3df;
  --chip: #efeee9; --chip-on: #1d1d1b; --chip-on-text: #ffffff; --accent: #2f6fdf;
  --good: #1f8a4c; --warn: #b26a00; --badge: rgba(0,0,0,.62);
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #161615; --card: #20201e; --text: #ecebe6; --muted: #a09f98; --line: #34332f;
    --chip: #2c2b28; --chip-on: #ecebe6; --chip-on-text: #161615; --accent: #7aa7ff;
    --good: #5cc28a; --warn: #e0a24a; --badge: rgba(0,0,0,.7);
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text);
  font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif; }
header { position: sticky; top: 0; z-index: 5; background: var(--bg); border-bottom: 1px solid var(--line);
  padding: 12px 16px; }
h1 { font-size: 18px; margin: 0 0 4px; }
.sub { color: var(--muted); font-size: 12px; margin-bottom: 10px; }
.bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.chip { border: 0; border-radius: 999px; padding: 5px 11px; background: var(--chip); color: var(--text);
  font: inherit; font-size: 13px; cursor: pointer; }
.chip.on { background: var(--chip-on); color: var(--chip-on-text); }
.sep { width: 1px; height: 20px; background: var(--line); margin: 0 4px; }
input[type=search], select { font: inherit; font-size: 13px; padding: 5px 10px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--card); color: var(--text); }
input[type=search] { min-width: 180px; }
main { max-width: 1180px; margin: 0 auto; padding: 16px; display: grid; gap: 14px; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px;
  display: grid; grid-template-columns: minmax(0, 380px) minmax(0, 1fr); gap: 16px; }
@media (max-width: 860px) { .card { grid-template-columns: minmax(0, 1fr); } }
.top { display: flex; gap: 10px; align-items: baseline; }
.rank { font-weight: 700; font-size: 20px; min-width: 42px; }
.name { font-weight: 700; font-size: 16px; }
.score { margin-left: auto; font-weight: 700; color: var(--accent); white-space: nowrap; }
.meta { color: var(--muted); font-size: 12px; margin: 2px 0 8px; }
.tag { display: inline-block; font-size: 11px; padding: 1px 7px; border-radius: 6px; background: var(--chip);
  margin-right: 4px; }
.tag.person { color: var(--warn); }
.links { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; font-size: 13px; }
.links a { color: var(--accent); text-decoration: none; }
.links a:hover { text-decoration: underline; }
.igname { font-weight: 600; font-size: 13px; }
.bio { white-space: pre-wrap; font-size: 13px; color: var(--text); margin: 4px 0 10px;
  display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
.bio.open { -webkit-line-clamp: unset; }
.more { border: 0; background: none; color: var(--muted); font: inherit; font-size: 12px; cursor: pointer; padding: 0; }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px 10px; margin-top: 8px; }
.stat { font-size: 12px; color: var(--muted); }
.stat b { display: block; font-size: 14px; color: var(--text); font-weight: 600; }
.stat b.ok { color: var(--good); }
.grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; align-content: start; }
@media (max-width: 560px) { .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.ph { position: relative; display: block; aspect-ratio: 4 / 5; border-radius: 8px; overflow: hidden;
  background: var(--chip); }
.ph img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ph .d, .ph .t { position: absolute; font-size: 10px; color: #fff; background: var(--badge);
  padding: 1px 5px; border-radius: 4px; }
.ph .d { left: 4px; bottom: 4px; }
.ph .t { right: 4px; top: 4px; }
.empty { color: var(--muted); padding: 40px 0; text-align: center; }
</style>
</head>
<body>
<header>
  <h1>인스타 활발 업체 선정 · 미용실 200 · 성형·피부과 100</h1>
  <div class="sub">인스타 수집 시점(11/22~12/3) 기준. 사진은 최근 게시물 12장이고, 누르면 인스타 게시물이 열려요.</div>
  <div class="bar" id="bar"></div>
</header>
<main id="list"></main>
<script id="data" type="application/json">${json}</script>
<script>
const DATA = JSON.parse(document.getElementById('data').textContent);
const KIND = ${JSON.stringify(KIND_LABEL)};
const state = { grp: '미용실', kind: '', type: '', city: '', q: '', sort: 'rank' };
const fmt = (n) => n == null ? '-' : Number(n).toLocaleString('ko-KR');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => /^https?:\\/\\//i.test(u || '') ? u : '';

// 그룹 탭은 전체에서 세고, 나머지 칩은 지금 보고 있는 그룹 안에서 센다
function chips(key, options) {
  return options.map(([v, label]) => {
    const n = DATA.filter((r) => key === 'grp' ? r.grp === v : r.grp === state.grp && (!v || matches(r, key, v))).length;
    return '<button class="chip' + (state[key] === v ? ' on' : '') + '" data-k="' + key + '" data-v="' + esc(v) + '">' + esc(label) + ' ' + n + '</button>';
  }).join('');
}
function matches(r, key, v) {
  if (key === 'kind') return r.kind === v;
  if (key === 'type') return r.account_type === v;
  if (key === 'city') return r.city === v;
  return true;
}
function renderBar() {
  document.getElementById('bar').innerHTML =
    chips('grp', [['미용실', '미용실'], ['성형·피부과', '성형·피부과']]) +
    (state.grp === '성형·피부과'
      ? '<span class="sep"></span>' + chips('kind', [['', '전체'], ['derm', '피부과'], ['plastic', '성형외과']])
      : '') +
    '<span class="sep"></span>' + chips('type', [['', '계정 전체'], ['매장', '매장'], ['원장·디자이너', '원장·디자이너']]) +
    '<span class="sep"></span>' + chips('city', [['', '지역 전체'], ['서울', '서울'], ['부산', '부산']]) +
    '<span class="sep"></span><input type="search" id="q" placeholder="업체명·인스타 검색" value="' + esc(state.q) + '">' +
    '<select id="sort">' + [['rank', '순위순'], ['followers', '팔로워순'], ['last_post', '최근 게시순'], ['naver', '네이버 리뷰순']]
      .map(([v, l]) => '<option value="' + v + '"' + (state.sort === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
}
function card(r) {
  const ig = 'https://www.instagram.com/' + encodeURIComponent(r.handle) + '/';
  const links = ['<a href="' + ig + '" target="_blank" rel="noopener">@' + esc(r.handle) + ' ↗</a>'];
  if (safeUrl(r.naver_url)) links.push('<a href="' + esc(r.naver_url) + '" target="_blank" rel="noopener">네이버 ↗</a>');
  if (safeUrl(r.kakao_url)) links.push('<a href="' + esc(r.kakao_url) + '" target="_blank" rel="noopener">카카오 ↗</a>');
  if (safeUrl(r.ig_link)) links.push('<a href="' + esc(r.ig_link) + '" target="_blank" rel="noopener">바이오 링크 ↗</a>');
  if (safeUrl(r.website)) links.push('<a href="' + esc(r.website) + '" target="_blank" rel="noopener">홈페이지 ↗</a>');
  if (r.phone) links.push('<span>' + esc(r.phone) + '</span>');
  const stat = (label, value, ok) => '<div class="stat"><b' + (ok ? ' class="ok"' : '') + '>' + value + '</b>' + label + '</div>';
  const photos = r.photos.map((p) =>
    '<a class="ph" href="' + esc(safeUrl(p.url)) + '" target="_blank" rel="noopener" title="' +
    // 좋아요는 숨김 계정이 많아(3으로 찍힘) 보여 주지 않음
    esc([p.day, p.comments != null ? '댓글 ' + fmt(p.comments) : ''].filter(Boolean).join(' · ') + (p.caption ? '\\n\\n' + p.caption : '')) + '">' +
    '<img loading="lazy" src="/thumb/' + p.id + '" alt="">' +
    (p.type && p.type !== '사진' ? '<span class="t">' + p.type + '</span>' : '') +
    '<span class="d">' + esc((p.day || '').slice(2)) + '</span></a>').join('');
  return '<article class="card"><div>' +
    '<div class="top"><span class="rank">' + r.rank + '</span><span class="name">' + esc(r.name) + '</span>' +
    '<span class="score">' + r.score.toFixed(1) + '점</span></div>' +
    '<div class="meta"><span class="tag">' + KIND[r.kind] + '</span><span class="tag' + (r.account_type === '매장' ? '' : ' person') + '">' +
    esc(r.account_type) + '</span>' + esc(r.city + ' ' + r.district) + '</div>' +
    '<div class="links">' + links.join('') + '</div>' +
    '<div class="igname">' + esc(r.ig_name) + (r.ig_category ? ' · <span style="color:var(--muted);font-weight:400">' + esc(r.ig_category) + '</span>' : '') + '</div>' +
    '<div class="bio">' + esc(r.bio) + '</div>' +
    (String(r.bio || '').split('\\n').length > 6 || String(r.bio || '').length > 220 ? '<button class="more">소개글 더 보기</button>' : '') +
    '<div class="stats">' +
      stat('팔로워', fmt(r.followers)) + stat('전체 게시물', fmt(r.media)) +
      stat('최근 90일 게시', r.posts_90d + ' / 12', r.posts_90d >= 12) +
      stat('마지막 게시일', esc(r.last_post || '-'), Number(r.days_since_post) <= 3) +
      stat('24시간 내 스토리', r.story_24h ? '있음' : '없음', r.story_24h) +
      stat('하이라이트', r.highlights) +
      stat('평균 댓글', Number(r.avg_comments).toFixed(1)) +
      stat('네이버 리뷰', fmt(r.naver_visitor + r.naver_blog)) +
      stat('네이버 예약', r.naver_booking ? '있음' : '없음', r.naver_booking) +
    '</div></div>' +
    '<div class="grid">' + (photos || '<div class="empty">사진 없음</div>') + '</div></article>';
}
function render() {
  const q = state.q.trim().toLowerCase();
  let rows = DATA.filter((r) => r.grp === state.grp &&
    (!state.kind || r.kind === state.kind) && (!state.type || r.account_type === state.type) &&
    (!state.city || r.city === state.city) &&
    (!q || (r.name + ' ' + r.handle + ' ' + (r.ig_name || '')).toLowerCase().includes(q)));
  const by = {
    rank: (a, b) => a.rank - b.rank,
    followers: (a, b) => b.followers - a.followers,
    last_post: (a, b) => String(b.last_post).localeCompare(String(a.last_post)) || a.rank - b.rank,
    naver: (a, b) => (b.naver_visitor + b.naver_blog) - (a.naver_visitor + a.naver_blog),
  }[state.sort];
  rows = rows.slice().sort(by);
  document.getElementById('list').innerHTML = rows.length ? rows.map(card).join('') : '<div class="empty">조건에 맞는 업체가 없어요</div>';
}
document.getElementById('bar').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  if (b.dataset.k === 'grp') state.kind = '';
  state[b.dataset.k] = b.dataset.v;
  renderBar(); render();
  window.scrollTo(0, 0);
});
document.getElementById('bar').addEventListener('input', (e) => {
  if (e.target.id === 'q') { state.q = e.target.value; render(); }
});
document.getElementById('bar').addEventListener('change', (e) => {
  if (e.target.id === 'sort') { state.sort = e.target.value; render(); }
});
document.getElementById('list').addEventListener('click', (e) => {
  const b = e.target.closest('.more');
  if (!b) return;
  const bio = b.previousElementSibling;
  bio.classList.toggle('open');
  b.textContent = bio.classList.contains('open') ? '접기' : '소개글 더 보기';
});
renderBar(); render();
</script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (req.method === 'GET' && url.pathname === '/') {
      const data = await loadPicks();
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(page(data));
    }
    if (req.method === 'GET' && url.pathname === "/api/picks") {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(await loadPicks()));
    }
    const m = /^\/thumb\/(\d+)$/.exec(url.pathname);
    if (req.method === 'GET' && m) {
      const file = await thumbFor(Number(m[1]));
      if (!file) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'max-age=86400' });
      return fs.createReadStream(file).pipe(res);
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(String(err.message || err));
  }
});

server.listen(PORT, '127.0.0.1', () => console.log(`review: http://127.0.0.1:${PORT}`));
