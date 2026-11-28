// Capture the per-language app screens for the store screenshots.
//
// The app's screens are the Next.js web app inside the native WebView, so each
// screen is loaded from a running devbox web server in headless Chrome at iPhone
// size (390x797 pt under the status bar, @3x). Posts and comments come back
// translated into the page's language, the same way the app shows them.
// Pages are loaded signed in as a local-only test account (store-shots@hashchat.test,
// password in .env.local, created in the devbox DB) so on-demand translations and
// people search work. The chat room needs real conversations, so it is drawn from chat.json with the
// app's bubble layout instead. Hash Rush is captured from its live site.
//
//   cd mingle-app/rn/store-screenshots && npm install
//   node capture.mjs [--base http://localhost:8538] [--only ko,en]
//
// Output: captures/<lang>/{translation,comments,chat,dm,voice,booking,search,hash-rush,hash-rush-maps}.png
// `--screens dm,voice,booking` (or chat) draws from JSON alone: no server, no sign-in.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const AVATARS = path.resolve(HERE, '../../public/avatars/animals');
// An avatar is an animal from the app ("fox.svg") or a profile photo here ("people/yuki.jpg": operator accounts' photos).
const avatarSrc = (avatar) => pathToFileURL(avatar.includes('/') ? path.join(HERE, avatar) : path.join(AVATARS, avatar));
const args = process.argv.slice(2);
const argValue = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const BASE = argValue('--base') || 'http://localhost:8538';
const ONLY = argValue('--only')?.split(',');
const SCREENS = argValue('--screens')?.split(','); // e.g. --screens hash-rush,hash-rush-maps
const HASH_RUSH = 'https://minglelabs.github.io/hash-rush/';

// caption language -> app route locale / Hash Rush language
const LANGS = {
  ko: 'ko', en: 'en', ja: 'ja', 'zh-cn': 'zh-CN', 'zh-tw': 'zh-TW', ar: 'ar', de: 'de', es: 'es',
  fr: 'fr', hi: 'hi', it: 'it', pt: 'pt', ru: 'ru', th: 'th', vi: 'vi',
};
const HASH_RUSH_LANG = { ko: 'ko', ja: 'ja', 'zh-cn': 'zh-Hans', 'zh-tw': 'zh-Hant' };

const NATIVE_QUERY = 'nativeUi=1&apiNamespace=ios%2Fv2.2.0&nativeClientVersion=2.2.0&nativeClientBuild=109';
// photo posts written in a language other than the viewer's, so the caption shows a translation
const FEED_POST = { default: 'rs-cmuwrpj9p003esh5c5m0mb54v', ja: 'rs-cmuwrn9lq001ash9ajhqlius5' }; // Tokyo train (ja) / pepper bun (zh-TW)
// a post written in another language than the viewer's (zh-CN -> ko comes back untranslated, so ko gets a ja post)
const TRANSLATE_POST = { default: 'rs-cmuwrmyrd0003sh5c719bjp4l', zh: 'rs-cmutserwb0002shgmkbx9cm8e', ko: 'rs-cmuwrpj9p003dsh5cikp2lqvo' };
const COMMENT_POST = 'rs-cmuwrn9lq0019sh9afs6cpgkt'; // photo: tteokbokki, 3 comments

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chat = JSON.parse(await fs.readFile(path.join(HERE, 'chat.json'), 'utf8'));
const dm = JSON.parse(await fs.readFile(path.join(HERE, 'dm.json'), 'utf8'));
const explore = JSON.parse(await fs.readFile(path.join(HERE, 'explore.json'), 'utf8'));
// Answers the Explore tab's people request with the four people of explore.json, and serves their photos.
async function fixExplorePeople(p, lang) {
  const korean = lang === 'ko';
  const people = (korean ? explore.forKorean : explore.forForeigner).map((person, index) => ({
    id: `shots-${index}`,
    handle: `shots${index}`,
    name: person.name[lang] ?? person.name.default ?? person.name.ko,
    image: `https://shots.local/${person.photo}`,
    imageCropScale: 1, imageCropX: 0, imageCropY: 0,
    age: person.age,
    nationalityCountry: person.country,
    primaryLanguages: person.primary,
    interestLanguages: person.interest,
    badge: 'online',
    live: true,
    bio: person.bio[lang] ?? person.bio.en,
    isFollowing: false,
  }));
  await p.setRequestInterception(true);
  p.on('request', async (req) => {
    const url = req.url();
    if (url.includes('/users/discover')) {
      return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ users: people, nextCursor: null, viewerSide: korean ? 'korean' : 'foreign' }) });
    }
    if (url.startsWith('https://shots.local/')) {
      const file = path.join(HERE, decodeURIComponent(url.slice('https://shots.local/'.length)));
      return req.respond({ status: 200, contentType: 'image/jpeg', body: await fs.readFile(file) });
    }
    return req.continue();
  });
}

// Screens drawn from JSON here; they need no devbox server and no sign-in.
const DRAWN_SCREENS = ['chat', 'dm', 'voice', 'booking', 'group', 'trip', 'women'];
const NEEDS_SERVER = !SCREENS || SCREENS.some((name) => !DRAWN_SCREENS.includes(name) && !name.startsWith('hash-rush'));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--allow-file-access-from-files'],
});

async function signIn() {
  const env = Object.fromEntries((await fs.readFile(path.join(HERE, '.env.local'), 'utf8'))
    .split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  const p = await browser.newPage();
  await p.goto(`${BASE}/api/auth/csrf`);
  const status = await p.evaluate(async (email, password) => {
    const { csrfToken } = await (await fetch('/api/auth/csrf')).json();
    const body = new URLSearchParams({ email, password, csrfToken, json: 'true', callbackUrl: '/' });
    const res = await fetch('/api/auth/callback/email-password', { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    const session = await (await fetch('/api/auth/session')).json();
    return `${res.status} ${session?.user?.email || 'no session'}`;
  }, env.SHOTS_EMAIL, env.SHOTS_PASSWORD);
  await p.close();
  console.log('sign-in:', status);
}
if (NEEDS_SERVER) await signIn();

async function newPage(lang) {
  const p = await browser.newPage();
  await p.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
  await p.setExtraHTTPHeaders({ 'Accept-Language': lang });
  await p.setViewport({ width: 390, height: 797, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  // the first-visit "swipe up" hint has already been seen
  await p.evaluateOnNewDocument((k) => { try { localStorage.setItem(k, '1'); } catch {} }, 'mingle:feed-swipe-hint-done');
  return p;
}

// Post language buttons run [original, viewer's language, others...]. When the
// viewer's translation is not cached yet the original stays selected, so ask for it.
async function showViewerTranslation(p) {
  const clicked = await p.evaluate(() => {
    const flags = [...document.querySelectorAll('button[data-feed-action]')]
      .filter((b) => b.hasAttribute('aria-pressed') && b.getBoundingClientRect().width > 0);
    const mine = flags[1];
    if (!mine || mine.getAttribute('aria-pressed') === 'true') return false;
    mine.click();
    return true;
  });
  if (clicked) await sleep(9000);
}

async function capture(lang, dir, name, url, after, { translatePost = false, setup = null } = {}) {
  if (SCREENS && !SCREENS.includes(name)) return;
  const p = await newPage(LANGS[lang]);
  if (setup) await setup(p);
  // networkidle can wait forever on a busy dev server; load the DOM and give the feed time to fill
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await sleep(url.startsWith('file:') ? 600 : 9000);
  if (translatePost) await showViewerTranslation(p);
  if (after) await after(p);
  await p.screenshot({ path: path.join(dir, `${name}.png`) });
  await p.close();
  console.log(lang, name);
}

async function clickWhere(p, predicateSource) {
  const handle = await p.evaluateHandle((src) => {
    const match = new Function('el', `return (${src})(el)`);
    return [...document.querySelectorAll('button,[role=button],a,div')].find(
      (el) => el.getBoundingClientRect().width > 0 && match(el),
    );
  }, predicateSource);
  const el = handle.asElement();
  if (!el) throw new Error(`nothing to click for ${predicateSource}`);
  await el.click();
}

function chatHtml(lang) {
  const [a, b] = chat.partners[lang];
  const room = [lang, a, b];
  const speakers = [{ lang: a, avatar: 'rabbit.svg' }, { lang: b, avatar: 'elk.svg' }];
  const rel = new Intl.RelativeTimeFormat(LANGS[lang], { numeric: 'auto' });
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const bubbles = chat.lines.map((line, i) => {
    const speaker = speakers[i % 2];
    const order = [speaker.lang, ...room.filter((l) => l !== speaker.lang)];
    const rows = order.map((l, k) => `
      <div class="row${k === 0 ? ' original' : ''}">
        <span class="flag${l === lang ? ' mine' : ''}">${chat.flags[l]}${k === 0 ? '<i>”</i>' : ''}</span>
        <span class="text" dir="auto">${esc(line[l])}</span>
      </div>`).join('');
    return `
    <div class="msg">
      <img class="avatar" src="${pathToFileURL(path.join(AVATARS, speaker.avatar))}">
      <div class="bubble">${rows}</div>
      <div class="meta">${rel.format(-(4 - i) * 2, 'minute')}<br>${chat.collapse[lang]}</div>
    </div>`;
  }).join('');
  return `<!doctype html><html lang="${LANGS[lang]}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
  *{box-sizing:border-box}
  html,body{margin:0;width:390px;height:797px;overflow:hidden;background:#F7F7F8;
    font-family:-apple-system,"SF Pro Text","Apple SD Gothic Neo","Hiragino Sans","PingFang SC","Geeza Pro","Kohinoor Devanagari","Thonburi",sans-serif;color:#111}
  header{height:52px;background:#fff;border-bottom:1px solid #EEE;display:flex;align-items:center;padding:0 14px;gap:10px}
  .back{font-size:26px;color:#333;width:22px}
  .title{font-size:16px;font-weight:600;max-width:96px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .pill{margin-left:6px;border:1px solid #E5E5E5;border-radius:14px;padding:6px 10px;display:flex;gap:10px;align-items:center;font-size:19px}
  .pill b{font-size:12px;color:#444}
  .icons{margin-left:auto;display:flex;gap:18px;color:#333}
  main{padding:14px 8px 0 12px;display:flex;flex-direction:column;gap:9px;height:647px;overflow:hidden}
  .msg{display:flex;align-items:flex-end;gap:8px}
  .avatar{width:36px;height:36px;border-radius:50%;background:#fff;border:1px solid #EEE;align-self:flex-start;padding:3px}
  .bubble{background:#fff;border:1px solid #E8E8E8;border-radius:16px;padding:2px 10px;max-width:258px;box-shadow:0 1px 2px rgba(0,0,0,.05)}
  .row{display:flex;gap:9px;padding:8px 0;font-size:14.5px;line-height:1.35;border-top:1px solid #EFEFEF}
  .row:first-child{border-top:0}
  .row.original .text{color:#111}
  .text{color:#333}
  .flag{position:relative;font-size:17px;line-height:1.1;flex:none;height:21px}
  .flag i{position:absolute;right:-6px;top:-6px;font-style:normal;font-weight:900;font-size:15px;color:#111}
  .flag.mine{border-bottom:2.5px solid #F5A400}
  .meta{font-size:10.5px;color:#9A9A9A;line-height:1.5;flex:none;width:44px}
  footer{position:absolute;bottom:0;left:0;right:0;height:96px;background:#fff;border-top:1px solid #EEE;display:flex;align-items:flex-start;padding:16px 22px 0;gap:18px;color:#555}
  .stat{font-size:12px;color:#8E8E8E;line-height:1.4;width:58px}
  .start{margin:0 auto;background:linear-gradient(90deg,#FFB400,#FF7A00);color:#fff;border-radius:24px;height:46px;width:112px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:17px;font-weight:600;box-shadow:0 6px 14px rgba(255,140,0,.3)}
  svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  </style></head><body>
  <header><span class="back">‹</span><span class="title">${esc(chat.title[lang])}</span>
    <span class="pill">${room.map((l) => chat.flags[l]).join('')}<b>⌄</b></span>
    <span class="icons"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><rect x="11" y="11" width="8" height="6" rx="1.5"/></svg>
    <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></span></header>
  <main>${bubbles}</main>
  <footer><div class="stat">8m 34s<br>12 msgs</div>
    <svg viewBox="0 0 24 24" style="margin-top:8px"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/></svg>
    <div class="start"><svg viewBox="0 0 24 24" style="width:20px;height:20px"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>Start</div>
    <svg viewBox="0 0 24 24" style="margin-top:8px"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>
    <svg viewBox="0 0 24 24" style="margin-top:8px"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>
  </footer></body></html>`;
}

// A room with one other person, as the viewer sees it: their lines on the left
// (their language, then the viewer's), the viewer's own on the right in the
// app's own-bubble tint (viewer's language, then theirs). `kind`:
//   dm      - typed chat with a friend
//   voice   - the same room while speaking: the last line is still being heard
//   booking - a booking call on speaker, the shop on the other side
// `call`: the same room during a voice talk (the app's voice call), drawn the
// way the voice talk build shows it (src/components/LivePhoneDemo/VoiceTalkPanel.tsx
// on main since #377): the call panel under the top bar with
// the people in the call and one open seat (the speaker's avatar ringed by the
// soft gray ripple, each seat's language flag at its bottom left), and the four
// round icon buttons of a joined call: mic on (red), interpretation on (green),
// read-aloud on (amber), leave (gray); the room's talk under it, every line in both
// languages; the phone button bottom left in green with its dot. The words are
// the app's own (src/i18n/voice-talk-copy.ts there), in every language.
const VOICE_TALK_COPY = {
  ko: { name: '보이스톡', me: '나', empty: '빈 자리' },
  en: { name: 'Voice talk', me: 'Me', empty: 'Open seat' },
  ja: { name: 'ボイストーク', me: '自分', empty: '空き席' },
  'zh-cn': { name: '语音通话', me: '我', empty: '空位' },
  'zh-tw': { name: '語音通話', me: '我', empty: '空位' },
  fr: { name: 'Appel vocal', me: 'Moi', empty: 'Place libre' },
  de: { name: 'Sprachanruf', me: 'Ich', empty: 'Freier Platz' },
  es: { name: 'Llamada de voz', me: 'Yo', empty: 'Lugar libre' },
  pt: { name: 'Chamada de voz', me: 'Eu', empty: 'Lugar livre' },
  it: { name: 'Chiamata vocale', me: 'Io', empty: 'Posto libero' },
  ru: { name: 'Голосовой звонок', me: 'Я', empty: 'Свободно' },
  ar: { name: 'مكالمة صوتية', me: 'أنا', empty: 'مقعد فارغ' },
  hi: { name: 'वॉइस कॉल', me: 'मैं', empty: 'खाली जगह' },
  th: { name: 'โทรด้วยเสียง', me: 'ฉัน', empty: 'ที่ว่าง' },
  vi: { name: 'Gọi thoại', me: 'Tôi', empty: 'Chỗ trống' },
};
function voiceTalkPanel(lang, { partner, partnerName, partnerAvatar, meAvatar, speaking, group = null }) {
  const copy = VOICE_TALK_COPY[lang] || VOICE_TALK_COPY.en;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const seat = (who) => `
    <div class="vt-seat">
      <span class="vt-ring">
        ${who.speaking ? '<span class="vt-ripple r1"></span><span class="vt-ripple r2"></span><span class="vt-glow"></span>' : ''}
        <span class="vt-face${who.avatar.includes('/') ? ' photo' : ''}"><img src="${avatarSrc(who.avatar)}"></span>
        <span class="vt-flag">${chat.flags[who.lang]}</span>
      </span>
      <span class="vt-label">${esc(who.label)}</span>
    </div>`;
  const empty = `<div class="vt-seat"><span class="vt-ring"><span class="vt-face vt-empty"><svg viewBox="0 0 24 24" class="vt-plus"><path d="M12 5v14M5 12h14"/></svg></span></span><span class="vt-label">${copy.empty}</span></div>`;
  const seatList = group
    ? [
      seat({ avatar: meAvatar, lang, label: copy.me, speaking: speaking === 'me' }),
      ...group.map((who) => seat({ avatar: who.avatar, lang: who.lang, label: who.name, speaking: speaking === who.key })),
    ]
    : [
      seat({ avatar: meAvatar, lang, label: copy.me, speaking: speaking === 'me' }),
      seat({ avatar: partnerAvatar, lang: partner, label: partnerName, speaking: speaking === 'friend' }),
    ];
  const filled = seatList.length;
  const seats = [...seatList, ...(filled < 8 ? [empty] : [])].join('');
  const icon = (paths) => `<svg viewBox="0 0 24 24" class="vt-icon">${paths}</svg>`;
  const mic = icon('<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>');
  const languages = icon('<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>');
  const volume = icon('<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5Z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/>');
  const phoneOff = icon('<path d="M10.7 13.3a16 16 0 0 0 3.4 2.6l1.3-1.3a2 2 0 0 1 2.1-.5c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 4.2 2 2 0 0 1 5.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L8.9 9.7"/><path d="M22 2 2 22"/>');
  return `
  <div class="vt-panel">
    <div class="vt-top"><span class="vt-dot"><i></i><b></b></span><span class="vt-title">${copy.name} · ${filled}/8</span>
      <svg viewBox="0 0 24 24" class="vt-chev"><path d="m18 15-6-6-6 6"/></svg></div>
    <div class="vt-grid">${seats}</div>
    <div class="vt-buttons" dir="ltr"><span class="vt-btn vt-mic">${mic}</span><span class="vt-btn vt-interpret">${languages}</span><span class="vt-btn vt-listen">${volume}</span><span class="vt-btn vt-leave">${phoneOff}</span></div>
  </div>`;
}
const VOICE_TALK_CSS = `
  .vt-panel{position:absolute;left:8px;right:8px;top:56px;z-index:5;background:rgba(255,255,255,.96);border:1px solid #F3F4F6;border-radius:16px;
    box-shadow:0 10px 28px rgba(15,23,42,.12);overflow:hidden}
  .vt-top{display:flex;align-items:center;gap:8px;padding:8px 12px}
  .vt-dot{position:relative;width:8px;height:8px;flex:none}
  .vt-dot i{position:absolute;inset:-3px;border-radius:50%;background:rgba(52,211,153,.35)}
  .vt-dot b{position:absolute;inset:0;border-radius:50%;background:#10B981}
  .vt-title{flex:1;font-size:14px;font-weight:600;color:#111827;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vt-chev{width:18px;height:18px;color:#6B7280;stroke-width:2.4}
  .vt-grid{display:flex;flex-wrap:wrap;justify-content:center;column-gap:8px;row-gap:10px;padding:4px 12px 8px}
  .vt-grid .vt-seat{width:calc(25% - 6px)}
  .vt-seat{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0}
  .vt-ring{position:relative;width:48px;height:48px;display:inline-flex}
  .vt-ripple{position:absolute;inset:0;border-radius:50%;background:rgba(148,163,184,.25)}
  .vt-ripple.r1{transform:scale(1.32);opacity:.55}
  .vt-ripple.r2{transform:scale(1.58);opacity:.3}
  .vt-glow{position:absolute;inset:-3px;border-radius:50%;background:rgba(203,213,225,.3)}
  .vt-face{position:relative;width:48px;height:48px;border-radius:50%;background:#FEF3C7;overflow:hidden;display:flex;align-items:center;justify-content:center}
  .vt-face img{width:40px;height:40px}
  .vt-face.photo img{width:100%;height:100%;object-fit:cover}
  .vt-empty{background:#F9FAFB;border:1px dashed #D1D5DB}
  .vt-plus{width:18px;height:18px;fill:none;stroke:#D1D5DB;stroke-width:2.2;stroke-linecap:round}
  .vt-flag{position:absolute;left:-2px;bottom:-2px;min-width:18px;height:18px;padding:0 2px;border-radius:9px;background:#fff;box-shadow:0 0 0 1px #E5E7EB;
    display:flex;align-items:center;justify-content:center;font-size:11px;line-height:1}
  .vt-label{width:100%;text-align:center;font-size:11.2px;font-weight:500;color:#4B5563;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vt-buttons{display:flex;justify-content:center;gap:16px;border-top:1px solid #F3F4F6;padding:12px}
  .vt-btn{width:64px;height:48px;border-radius:24px;display:inline-flex;align-items:center;justify-content:center}
  .vt-icon{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .vt-mic{background:#EF4444;color:#fff;box-shadow:0 1px 2px rgba(0,0,0,.08)}
  .vt-interpret{background:#10B981;color:#fff;box-shadow:0 1px 2px rgba(0,0,0,.08)}
  .vt-listen{background:#FBBF24;color:#fff;box-shadow:0 1px 2px rgba(0,0,0,.08)}
  .vt-leave{background:#F3F4F6;color:#374151}
  .vt-phone{position:relative;color:#10B981;margin-top:4px}
  .vt-phone i{position:absolute;right:-3px;top:-2px;width:7px;height:7px;border-radius:50%;background:#10B981;box-shadow:0 0 0 2px #fff}
`;

function dmHtml(lang, kind, { call = false } = {}) {
  const partner = chat.partners[lang][0];
  const group = kind === 'group' ? dm.group : null;
  // A viewer can have its own lines (the Korean viewer talks with a foreign friend).
  const lines = group ? group.lines : (dm.viewerOverrides?.[lang]?.[kind] ?? dm[kind]);
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  // In a group the seats are the same for every viewer; a line in the viewer's own language shows once.
  const others = group ? group.seats : null;
  const seatOf = (key) => others?.find((who) => who.key === key);
  const title = group ? group.title[lang] : kind === 'booking' ? dm.bookingTitle[lang] : dm.friendName[partner];
  const avatar = kind === 'booking' ? 'squirrel.svg' : 'rabbit.svg';
  const listening = kind !== 'dm' && kind !== 'trip';
  // In the group voice room every seat is a person's photo, the viewer's too.
  const meAvatar = group ? 'people/me.jpg' : 'fox.svg';
  // In a call the last line is the one being spoken.
  const lastBy = lines[lines.length - 1]?.by;
  const speaking = group ? lastBy : lastBy === 'me' ? 'me' : 'friend';
  const partnerName = kind === 'booking' ? dm.bookingTitle[lang] : dm.friendName[partner];
  const bubbles = lines.map((line) => {
    const mine = line.by === 'me';
    const who = group && !mine ? seatOf(line.by) : null;
    const theirs = who ? who.lang : partner;
    const order = theirs === lang ? [lang] : mine ? [lang, theirs] : [theirs, lang];
    const shown = line.live ? order.slice(0, 1) : order;
    const rows = shown.map((l, k) => `
      <div class="row${k === 0 ? ' original' : ''}">
        <span class="flag${l === lang ? ' mine' : ''}">${chat.flags[l]}${k === 0 ? '<i>”</i>' : ''}</span>
        <span class="text" dir="auto">${esc(line.text[l])}${line.live ? '<b class="caret"></b>' : ''}</span>
      </div>`).join('');
    const pending = line.live ? '<div class="row"><span class="dots"><b></b><b></b><b></b></span></div>' : '';
    return mine
      ? `<div class="msg own"><div class="bubble">${rows}${pending}</div></div>`
      : who
        ? `<div class="msg"><img class="avatar${who.avatar.includes('/') ? ' photo' : ''}" src="${avatarSrc(who.avatar)}"><div><div class="who">${esc(who.name)}</div><div class="bubble">${rows}</div></div></div>`
        : `<div class="msg"><img class="avatar" src="${pathToFileURL(path.join(AVATARS, avatar))}"><div class="bubble">${rows}</div></div>`;
  }).join('');
  const micIcon = '<svg viewBox="0 0 24 24" style="width:20px;height:20px"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  const stopIcon = '<svg viewBox="0 0 24 24" style="width:18px;height:18px"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>';
  return `<!doctype html><html lang="${LANGS[lang]}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
  *{box-sizing:border-box}
  html,body{margin:0;width:390px;height:797px;overflow:hidden;background:#F7F7F8;
    font-family:-apple-system,"SF Pro Text","Apple SD Gothic Neo","Hiragino Sans","PingFang SC","Geeza Pro","Kohinoor Devanagari","Thonburi",sans-serif;color:#111}
  header{height:52px;background:#fff;border-bottom:1px solid #EEE;display:flex;align-items:center;padding:0 14px;gap:10px}
  .back{font-size:26px;color:#333;width:22px}
  .title{font-size:16px;font-weight:600;max-width:150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .pill{margin-left:6px;border:1px solid #E5E5E5;border-radius:14px;padding:6px 10px;display:flex;gap:10px;align-items:center;font-size:19px}
  .pill b{font-size:12px;color:#444}
  .icons{margin-left:auto;display:flex;gap:18px;color:#333}
  main{padding:18px 12px 0 12px;display:flex;flex-direction:column;gap:14px;height:647px;overflow:hidden}
  .msg{display:flex;align-items:flex-start;gap:8px}
  .msg.own{justify-content:flex-end}
  .avatar{width:36px;height:36px;border-radius:50%;background:#fff;border:1px solid #EEE;padding:3px;flex:none}
  .bubble{background:#fff;border:1px solid #E8E8E8;border-radius:0 16px 16px 16px;padding:2px 12px;max-width:272px;box-shadow:0 1px 2px rgba(0,0,0,.05)}
  .own .bubble{background:#FFF8E6;border-color:#F6E3B0;border-radius:16px}
  .row{display:flex;gap:9px;padding:9px 0;font-size:15.5px;line-height:1.38;border-top:1px solid #EFEFEF}
  .own .row{border-top-color:#F3E4BC}
  .row:first-child{border-top:0}
  .row.original .text{color:#111}
  .text{color:#333}
  .flag{position:relative;font-size:17px;line-height:1.1;flex:none;height:21px}
  .flag i{position:absolute;right:-6px;top:-6px;font-style:normal;font-weight:900;font-size:15px;color:#111}
  .flag.mine{border-bottom:2.5px solid #F5A400}
  .caret{display:inline-block;width:3px;height:15px;margin-left:3px;border-radius:2px;background:#F5A400;vertical-align:-2px}
  .dots{display:flex;gap:4px;padding:5px 0 3px 30px}
  .dots b{width:5px;height:5px;border-radius:50%;background:#F5A400}
  footer{position:absolute;bottom:0;left:0;right:0;height:96px;background:#fff;border-top:1px solid #EEE;display:flex;align-items:flex-start;padding:16px 22px 0;gap:18px;color:#555}
  .stat{font-size:12px;color:#8E8E8E;line-height:1.4;width:58px}
  .start{margin:0 auto;background:linear-gradient(90deg,#FFB400,#FF7A00);color:#fff;border-radius:24px;height:46px;width:112px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:17px;font-weight:600;box-shadow:0 6px 14px rgba(255,140,0,.3)}
  .start.live{background:#1F2430;box-shadow:0 6px 14px rgba(31,36,48,.25)}
  svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .who{font-size:12px;color:#6B7280;margin:0 0 3px 4px}
  .avatar.photo{padding:0;object-fit:cover}
  ${call ? `${VOICE_TALK_CSS} main{padding-top:${group ? 268 : 200}px}` : ''}
  ${group ? 'main{justify-content:flex-end;padding-bottom:14px} .vt-panel{background:#fff}' : ''}
  </style></head><body>
  <header><span class="back">‹</span><span class="title">${esc(title)}</span>
    <span class="pill">${(group ? [...new Set([lang, ...others.map((who) => who.lang)])].slice(0, 3) : [lang, partner]).map((l) => chat.flags[l]).join('')}<b>⌄</b></span>
    <span class="icons"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><rect x="11" y="11" width="8" height="6" rx="1.5"/></svg>
    <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></span></header>
  ${call ? voiceTalkPanel(lang, { partner, partnerName, partnerAvatar: avatar, meAvatar, speaking, group: others }) : ''}
  <main>${bubbles}</main>
  <footer>${call
    ? '<span class="vt-phone"><svg viewBox="0 0 24 24" style="width:20px;height:20px"><path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 4.2 2 2 0 0 1 5.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L9 9.6a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2z"/></svg><i></i></span>'
    : `<div class="stat">${listening ? '0m 42s' : '3m 10s'}<br>${lines.length} msgs</div>`}
    <svg viewBox="0 0 24 24" style="margin-top:8px"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/></svg>
    <div class="start${listening ? ' live' : ''}">${listening ? `${stopIcon}Stop` : `${micIcon}Start`}</div>
    <svg viewBox="0 0 24 24" style="margin-top:8px"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>
    <svg viewBox="0 0 24 24" style="margin-top:8px"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>
  </footer></body></html>`;
}

// 05: the friend finder with the "Women only" chip on: a note that only women
// see each other here, and a two-column grid of women's profile cards (photo,
// name and age, their language flag and the one they're learning, "Say hi").
// The cards are the same for every viewer; the words follow the viewer.
function womenHtml(lang) {
  const w = dm.women;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const cards = w.cards.map((card) => `
    <div class="card"><div class="ph" style="background-image:url('${avatarSrc(card.avatar)}')"><span class="dot"></span></div>
      <div class="info"><div class="nm" dir="auto">${esc(card.name)} <span>${card.age}</span></div>
      <div class="lg" dir="ltr">${chat.flags[card.lang]}<span>→</span>${chat.flags[card.learn]}</div>
      <div class="hi">${esc(w.say[lang])}</div></div></div>`).join('');
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  return `<!doctype html><html lang="${LANGS[lang]}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
  *{box-sizing:border-box}
  html,body{margin:0;width:390px;height:797px;overflow:hidden;background:#F7F7F8;
    font-family:-apple-system,"SF Pro Text","Apple SD Gothic Neo","Hiragino Sans","PingFang SC","Geeza Pro","Kohinoor Devanagari","Thonburi",sans-serif;color:#111}
  header{height:52px;background:#fff;display:flex;align-items:center;padding:0 18px;font-size:19px;font-weight:700}
  .chips{display:flex;gap:8px;padding:6px 16px 12px;background:#fff;border-bottom:1px solid #EEE}
  .chip{border:1px solid #E5E5E5;border-radius:16px;padding:7px 13px;font-size:14px;color:#444;white-space:nowrap}
  .chip.on{background:#FFE7F0;border-color:#F9A8C9;color:#D6336C;font-weight:700}
  .note{margin:12px 14px 4px;padding:10px 12px;border-radius:12px;background:#FFF0F6;color:#C2255C;font-size:13px;line-height:1.4;display:flex;gap:8px;align-items:center}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:10px 14px}
  .card{background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08)}
  .ph{position:relative;height:170px;background:center/cover no-repeat}
  .dot{position:absolute;right:9px;top:9px;width:11px;height:11px;border-radius:50%;background:#22C55E;border:2px solid #fff}
  .info{padding:8px 10px 10px}
  .nm{font-size:15px;font-weight:700}
  .nm span{font-weight:500;color:#6B7280;font-size:14px}
  .lg{font-size:15px;margin-top:3px;display:flex;gap:4px;align-items:center}
  .lg span{font-size:11px;color:#9CA3AF}
  .hi{margin-top:7px;height:30px;border-radius:15px;background:#FFF1CC;color:#B45309;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center}
  </style></head><body>
  <header>${esc(w.title[lang])}</header>
  <div class="chips"><span class="chip">${esc(w.all[lang])}</span><span class="chip on">♀ ${esc(w.womenOnly[lang])}</span><span class="chip">🇰🇷</span><span class="chip">🇯🇵</span></div>
  <div class="note">🔒 <span>${esc(w.banner[lang])}</span></div>
  <div class="grid">${cards}</div>
  </body></html>`;
}

async function hashRush(lang, dir, name, map) {
  if (SCREENS && !SCREENS.includes(name)) return;
  const p = await newPage(LANGS[lang]);
  const hl = HASH_RUSH_LANG[lang] || 'en';
  await p.goto(`${HASH_RUSH}?lang=${hl}`, { waitUntil: 'networkidle2', timeout: 120000 });
  await sleep(2500);
  await p.click(`#mapSel [data-map="${map}"]`); // the game remembers the last map, so always pick one
  await p.click('#start');
  await sleep(map === 'beach' ? 11000 : 13000); // bots spread out, someone grabs a seed
  await p.screenshot({ path: path.join(dir, `${name}.png`) });
  await p.close();
  console.log(lang, name);
}

for (const lang of Object.keys(LANGS)) {
  if (ONLY && !ONLY.includes(lang)) continue;
  const route = LANGS[lang];
  const dir = path.join(HERE, 'captures', lang);
  await fs.mkdir(dir, { recursive: true });
  const translatePost = lang.startsWith('zh') ? TRANSLATE_POST.zh : (TRANSLATE_POST[lang] || TRANSLATE_POST.default);

  await capture(lang, dir, 'translation', `${BASE}/${route}/feed?postId=${translatePost}&${NATIVE_QUERY}`, null, { translatePost: true });
  await capture(lang, dir, 'comments', `${BASE}/${route}/feed?postId=${COMMENT_POST}&${NATIVE_QUERY}`, async (p) => {
    // the comment button is the second round icon button on the active card
    await clickWhere(p, `(el) => el.tagName === 'BUTTON' && /comment|댓글|コメント|评论|評論|留言|comentario|commentaire|kommentar|commento|comentário|коммент|تعليق|टिप्पण|कमेंट|ความคิดเห็น|bình luận/i.test(el.getAttribute('aria-label') || '')`);
    await sleep(6000);
    // the three comments are Korean; languages without a stored translation ask for one
    if (lang !== 'ko') {
      const asked = await p.evaluate(() => {
        let n = 0;
        for (const item of document.querySelectorAll('[data-comment-id]')) {
          const toggle = item.querySelector('button[aria-live="polite"]');
          if (toggle && /[가-힣]/.test(item.textContent || '')) { toggle.click(); n += 1; }
        }
        return n;
      });
      if (asked) await sleep(10000);
    }
  });
  // 02 (owner, 2026-11-29): the Explore tab's people cards, the friends you can meet. The page
  // is the real app; only the list of people is fixed (explore.json, photos in explore/), so
  // every language shows the same four people with their introductions in that language.
  await capture(lang, dir, 'explore', `${BASE}/${route}/explore?${NATIVE_QUERY}`, async (p) => {
    await p.evaluate(() => {
      document.querySelector('[data-qa="tab-banner-slot"]')?.remove();
      document.querySelector('[data-qa="profile-start-card"]')?.remove();
    });
    await p.evaluate(() => Promise.race([
      Promise.all([...document.images].filter((img) => !img.complete).map((img) => new Promise((r) => { img.onload = r; img.onerror = r; }))),
      new Promise((r) => setTimeout(r, 8000)),
    ]));
    await sleep(1000);
  }, { setup: (p) => fixExplorePeople(p, lang) });
  await capture(lang, dir, 'search', `${BASE}/${route}/connect?${NATIVE_QUERY}`, async (p) => {
    const input = await p.waitForSelector('input');
    await input.click();
    await input.type('ki');
    await p.keyboard.press('Enter');
    await sleep(6000);
    await p.evaluate(() => document.activeElement?.blur());
  });

  const tmp = path.join(os.tmpdir(), `hashchat-chat-${lang}.html`);
  await fs.writeFile(tmp, chatHtml(lang));
  await capture(lang, dir, 'chat', pathToFileURL(tmp).href);
  for (const kind of ['dm', 'voice', 'booking', 'group', 'trip']) {
    const page = path.join(os.tmpdir(), `hashchat-${kind}-${lang}.html`);
    // 03: the voice talk call itself; 04 puts the booking call on a phone in its scene.
    await fs.writeFile(page, dmHtml(lang, kind, { call: kind !== 'dm' && kind !== 'trip' }));
    await capture(lang, dir, kind, pathToFileURL(page).href);
  }
  const womenPage = path.join(os.tmpdir(), `hashchat-women-${lang}.html`);
  await fs.writeFile(womenPage, womenHtml(lang));
  await capture(lang, dir, 'women', pathToFileURL(womenPage).href);

  await hashRush(lang, dir, 'hash-rush', 'meadow');
  await hashRush(lang, dir, 'hash-rush-maps', 'beach');
}
await browser.close();
