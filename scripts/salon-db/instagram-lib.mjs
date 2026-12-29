// 인스타 수집 공통: 수집 전용 크롬 띄우기·붙기, 로그인 확인, 프로필 한 개 읽기
import { chromium } from 'playwright-core';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { sleep } from './db.mjs';

// 수집 전용 크롬 프로필. 처음 한 번 이 창에서 직접 로그인하면 이후 유지된다.
const PROFILE_DIR = process.env.PROFILE_DIR || path.join(os.homedir(), 'salon-db', 'chrome-ig');

// Playwright가 띄운 크롬은 자동화 플래그(--enable-automation, --no-sandbox 등) 때문에 인스타가 로그인을 거부한다.
// 그래서 평범한 크롬을 직접 띄우고 디버깅 포트로 붙는다. 이미 떠 있으면(이전 실행이 남긴 창) 그대로 붙는다.
const CDP_PORT = Number(process.env.IG_CDP_PORT || 9333);
const CDP = `http://127.0.0.1:${CDP_PORT}`;
export const cdpUp = () => fetch(`${CDP}/json/version`).then((r) => r.ok, () => false);
let chromeProc = null;
if (!(await cdpUp())) {
  chromeProc = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    `--user-data-dir=${PROFILE_DIR}`, `--remote-debugging-port=${CDP_PORT}`, '--no-first-run',
    '--no-default-browser-check', '--mute-audio', '--disk-cache-size=1', '--media-cache-size=1', '--window-size=1100,900',
    'about:blank',
  ], { stdio: 'ignore' });
  for (let i = 0; i < 60 && !(await cdpUp()); i++) await sleep(500);
}
const browser = await chromium.connectOverCDP(CDP);
const ctx = browser.contexts()[0];
// 실행이 끝나면 크롬을 끈다 (메모리 누적 방지, 다음 실행은 새 창)
export const closeChrome = async () => {
  try {
    const cdp = await browser.newBrowserCDPSession();
    await cdp.send('Browser.close');
  } catch {}
  chromeProc?.kill();
};
export let page = ctx.pages()[0] || (await ctx.newPage());

export async function ensureLogin() {
  await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded' });
  for (let i = 0; ; i++) {
    // 쿠키로 판단: 로그인 중 페이지가 이동해도 깨지지 않는다
    const loggedIn = (await ctx.cookies('https://www.instagram.com')).some((c) => c.name === 'sessionid' && c.value);
    if (loggedIn) return;
    if (i === 0) console.log('>>> 열린 크롬 창에서 인스타그램에 로그인해 주세요. 로그인되면 자동으로 시작합니다.');
    await sleep(5000);
  }
}

export function deepCollect(obj, pred, out = []) {
  if (obj && typeof obj === 'object') {
    if (pred(obj)) out.push(obj);
    for (const v of Object.values(obj)) deepCollect(v, pred, out);
  }
  return out;
}

export const checkBlocked = () => {
  if (/challenge|accounts\/login|suspended/.test(page.url())) throw Object.assign(new Error('blocked'), { stop: true });
};

export async function scrape(handle) {
  const jsons = [];
  const onResp = async (r) => {
    const u = r.url();
    if (!/graphql|\/api\/v1\//.test(u)) return;
    try {
      jsons.push(await r.json());
    } catch {}
  };
  // 로그인 중 탭이 바뀌거나 닫히면 살아 있는 탭으로 갈아탄다
  if (page.isClosed()) page = ctx.pages().find((p) => !p.isClosed()) || (await ctx.newPage());
  page.on('response', onResp);
  try {
    await page.goto(`https://www.instagram.com/${handle}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    checkBlocked();
    await page
      .waitForSelector('main a[href*="/p/"] img, main a[href*="/reel/"] img, main h2, main span', { timeout: 15000 })
      .catch(() => {});
    await sleep(2500);
    const notFound = await page.evaluate(() => /페이지를 사용할 수 없습니다|Sorry, this page/.test(document.body.innerText));
    if (notFound) return { notFound: true };

    const users = jsons.flatMap((j) =>
      deepCollect(j, (o) => o.username?.toLowerCase?.() === handle.toLowerCase() && ('follower_count' in o || 'biography' in o)),
    );
    const user = Object.assign({}, ...users);
    const media = jsons
      .flatMap((j) => deepCollect(j, (o) => o.code && (o.image_versions2 || o.carousel_media) && o.taken_at))
      .filter((m, i, arr) => arr.findIndex((x) => x.code === m.code) === i)
      // 홈 피드 미리받기(내 계정 게시물·광고)가 같은 응답 흐름에 섞여 온다 → 이 계정이 올렸거나 공동 작성한 것만
      .filter((m) => [m.user, m.owner, ...(m.coauthor_producers || [])].some((x) => x?.username?.toLowerCase() === handle.toLowerCase()))
      .sort((x, y) => y.taken_at - x.taken_at)
      .slice(0, 12)
      .map((m) => {
        // 폭 640 이상 중 가장 작은 것 (원본은 장당 250KB라 디스크를 많이 씀)
        const cands = (m.image_versions2 || m.carousel_media?.[0]?.image_versions2)?.candidates || [];
        const img = (cands.filter((c) => c.width >= 640).sort((x, y) => x.width - y.width)[0] || cands[0])?.url;
        return {
          code: m.code,
          url: `https://www.instagram.com/p/${m.code}/`,
          img,
          likes: m.like_count ?? null,
          comments: m.comment_count ?? null,
          caption: m.caption?.text?.slice(0, 500) ?? null,
          taken_at: m.taken_at ? new Date(m.taken_at * 1000).toISOString() : null,
          type: m.media_type,
          tagged: [...new Map([...(m.usertags?.in || []).map((t) => t.user), ...(m.coauthor_producers || [])]
            .filter((x) => x?.username).map((x) => [x.username, { username: x.username, full_name: x.full_name ?? null }])).values()],
        };
      });

    // JSON을 못 잡았을 때를 위한 화면 값
    const dom = await page.evaluate(() => {
      const hd = document.querySelector('header');
      const txt = hd?.innerText || '';
      const grab = (label) => (txt.match(new RegExp(`${label}\\s*([\\d,.]+\\s*[만천]?)`)) || [])[1] || null;
      return {
        text: txt.slice(0, 1500),
        posts: grab('게시물'),
        followers: grab('팔로워'),
        following: grab('팔로우'),
        links: [...(hd?.querySelectorAll('a') || [])].map((a) => a.href).filter((h) => !/instagram\.com/.test(h)),
        grid: [...document.querySelectorAll('main a[href*="/p/"], main a[href*="/reel/"]')]
          .slice(0, 12)
          .map((a) => ({ url: a.href, img: a.querySelector('img')?.src, alt: a.querySelector('img')?.alt })),
      };
    });
    return { user, media, dom };
  } finally {
    page.off('response', onResp);
  }
}

export const toNum = (s) => {
  if (s == null) return null;
  if (typeof s === 'number') return s;
  const n = parseFloat(String(s).replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round(/만/.test(s) ? n * 10000 : /천/.test(s) ? n * 1000 : n);
};

// \u0000·짝 없는 서로게이트는 Postgres json이 거부 → 제거
export const toJson = (o) =>
  JSON.stringify(o).replace(/\\u0000/g, '')
    .replace(/\\ud[89ab][0-9a-f]{2}(?!\\ud[c-f])/gi, '').replace(/(?<!\\ud[89ab][0-9a-f]{2})\\ud[c-f][0-9a-f]{2}/gi, '');

// 종료 코드: 챌린지·로그인 화면이면 BLOCKED → instagram-cycle.mjs 가 완전히 멈춘다 (계정 보호).
// 연속 실패면 RETRY → 오래 쉬었다가 다시, 세 번 이어지면 멈춘다.
export const EXIT_BLOCKED = 42;
export const EXIT_RETRY = 43;
