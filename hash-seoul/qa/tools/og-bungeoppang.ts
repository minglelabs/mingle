// Draws the two preview pictures a fish pastry's link shows in a messenger
// (public/og-boong-uh-pang-redbean.jpg and -custard.jpg; in English only: a link's preview shows no Korean): `pnpm tsx qa/tools/og-bungeoppang.ts`.

import { chromium } from 'playwright-core';
import { join } from 'node:path';

const card = (cream: boolean) => `<!doctype html><html><body style="margin:0">
<div style="width:1200px;height:630px;position:relative;overflow:hidden;font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;
  background:radial-gradient(900px 520px at 28% 46%, #fff6dc 0%, #ffe3ae 55%, #f6c57c 100%)">
  ${Array.from({ length: 46 }, (_, i) => {
    const x = (i * 263) % 1200, y = (i * 149) % 630, r = 3 + (i % 4) * 2;
    return `<i style="position:absolute;left:${x}px;top:${y}px;width:${r}px;height:${r}px;border-radius:50%;background:#fff;opacity:${0.5 + (i % 3) * 0.2}"></i>`;
  }).join('')}
  <svg viewBox="0 0 240 128" style="position:absolute;left:36px;top:118px;width:640px;filter:drop-shadow(0 18px 22px #8a4a1244)">
    <ellipse cx="120" cy="116" rx="92" ry="7" fill="#b77b4033"/>
    <g stroke="#91451b" stroke-width="4" stroke-linejoin="round" fill="#eda447">
      <path d="M166 62Q205 30 219 33L210 64L219 98Q192 93 166 68Z"/>
      <ellipse cx="109" cy="63" rx="78" ry="44"/>
      <path d="M87 24Q116 65 87 102M52 73Q63 84 75 70" fill="none"/>
      <circle cx="63" cy="53" r="5" fill="#53290d"/>
      <path d="M106 44q18 8 0 18q18 9 0 19M128 44q18 8 0 18q18 9 0 19M150 44q18 8 0 18q18 9 0 19" fill="none"/>
    </g>
    <g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85">
      <path d="M70 12q-8 -10 0 -20"/><path d="M108 6q-8 -10 0 -20"/><path d="M146 12q-8 -10 0 -20"/>
    </g>
  </svg>
  <div style="position:absolute;left:700px;top:150px;width:460px;color:#4a2408">
    <div style="display:inline-block;padding:10px 22px;border-radius:999px;background:${cream ? '#fff3a8' : '#7c2f33'};color:${cream ? '#6b4a00' : '#fff'};font-weight:800;font-size:30px">${cream ? 'Custard' : 'Red bean'} Boong-Uh-Pang</div>
    <div style="margin-top:26px;font-size:62px;line-height:1.14;font-weight:900;letter-spacing:-1.5px">A warm gift<br/>is here for you</div>
    <div style="margin-top:24px;font-size:30px;font-weight:600;opacity:.8">Get it at Gwanghwamun Square, Seoul, before it gets cold</div>
  </div>
  <div style="position:absolute;right:44px;bottom:34px;font-size:30px;font-weight:900;color:#4a2408">Hash Seoul <span style="color:#f59e0b">●</span></div>
</div></body></html>`;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const cream of [false, true]) {
  await page.setContent(card(cream));
  await page.screenshot({ path: join('public', `og-boong-uh-pang-${cream ? 'custard' : 'redbean'}.jpg`), type: 'jpeg', quality: 88 });
}
await browser.close();
