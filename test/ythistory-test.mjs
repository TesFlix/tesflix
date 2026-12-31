// YouTube's History as videos or Shorts (lib/youtube.js historyFeed, public/youtube.js showHistory): YouTube gives a Short there
// as a video without its length, mixed with the rest, a page at a time. Then the page itself in a real Chrome (skipped
// without one). The server runs here with an empty config; YouTube is made up, nothing is asked of it.
// Usage: node test/ythistory-test.mjs   (part of npm test)     SHOTS=<folder>: pictures of each page.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PHONE, VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-ythistory-'));
fs.writeFileSync(path.join(dir, 'tesflix.json'), JSON.stringify({ youtube: { credentials: { access_token: 'at', refresh_token: 'rt', expiry_date: '2099-01-01T00:00:00Z' }, account: 'alex@example.com', name: 'Alex', pic: '' } }));
const PORT = 18094, BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { CONFIG_DIR: dir, PORT: String(PORT), ACCESS_CODE: 'DEV', UPDATE_CHECK: '0', YTDLP_AUTOUPDATE: '0', PUBLIC_URL: '', SPOTIFY: '0', NETFLIX: '0', PRIMEVIDEO: '0', APPLETV: '0', PLEX_URL: 'http://127.0.0.1:9', YTDLP_CMD: JSON.stringify(['node', '-e', 'process.exit(1)', '--']) });

// Six pages of 15: each begins with two videos, the last page has twelve; `premiere`: a video with no length yet that is no Short;
// `noanswer`: YouTube doesn't say. Only this server and the made-up youtube.com/shorts are answered.
const idOf = (page, k) => `${k < (page === 5 ? 12 : 2) ? 'vid' : 'sho'}p${page}k${String(k).padStart(2, '0')}xxx`.slice(0, 11).padEnd(11, 'x');
const PREMIERE = 'premierexx0', NOANSWER = 'noanswerxx0', heads = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o = {}) => {
  const url = String(u.url || u), m = /^https:\/\/www\.youtube\.com\/shorts\/([\w-]{11})$/.exec(url);
  if (url.startsWith(BASE)) return realFetch(u, o);
  if (m && o.method === 'HEAD') {
    heads.push(m[1]);
    if (m[1] === NOANSWER) throw new Error('no answer');
    return m[1].startsWith('sho') ? new Response(null, { status: 200 }) : new Response(null, { status: 303, headers: { location: `https://www.youtube.com/watch?v=${m[1]}` } });
  }
  throw new Error('no network in this test');
};
await import('../server.js');
const youtube = await import('../lib/youtube.js');
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/healthz`)).status) break; } catch {} await wait(100); }

const tile = (id, title, len) => ({ tileRenderer: { contentId: id, contentType: 'TILE_CONTENT_TYPE_VIDEO', metadata: { tileMetadataRenderer: { title: { simpleText: title }, lines: [{ lineRenderer: { items: [{ lineItemRenderer: { text: { simpleText: 'A channel' } } }] } }] } }, ...(len ? { header: { thumbnailOverlays: [{ thumbnailOverlayTimeStatusRenderer: { text: { simpleText: len } } }] } } : {}) } });
let broken = false;
youtube.accountsForTest.client('owner', {
  session: { on() {}, signOut: async () => {}, oauth: { refreshAccessToken: async () => {} } },
  actions: { execute: async (p, body = {}) => {
    const n = body.browseId === 'FEhistory' ? 0 : body.continuation ? Number(String(body.continuation).slice(4)) : -1;
    if (n < 0) return { data: { contents: [] } };
    if (broken && n > 1) throw new Error('YouTube is away');
    const list = Array.from({ length: 15 }, (_, k) => { const id = idOf(n, k), v = id.startsWith('vid'); return tile(id, `${v ? 'Video' : 'Short'} ${n}.${k}`, v ? '2:00' : ''); });
    if (n === 0) list.push(tile(PREMIERE, 'Premiere', ''), tile(NOANSWER, 'Not said', ''));
    return { data: { contents: list, ...(n < 5 ? { more: { continuationCommand: { token: `page${n + 1}` } } } : {}) } };
  } },
});

const screen = async (car) => {
  let cookie = '';
  const req = async (method, p, body) => {
    const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', 'X-TC-Car': car, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
    for (const sc of r.headers.getSetCookie()) cookie = sc.split(';')[0];
    let b = null; try { b = JSON.parse(await r.text()); } catch {}
    return { status: r.status, body: b };
  };
  await req('POST', '/api/login', { code: 'DEV' });
  return { req, get cookie() { return cookie; } };
};
const a = await screen('scr-yth-front-0001');
const ask = async (only, next = '') => (await a.req('GET', `/api/yt/feed/history?only=${only}${next ? `&next=${encodeURIComponent(next)}` : ''}`)).body;

// ---- The server ----------------------------------------------------------------------------------------------
const mixed = (await a.req('GET', '/api/yt/feed/history')).body;
ok(mixed.items.length === 3 && mixed.shorts.length === 14 && mixed.shorts.every(v => v.short && /t=short/.test(v.thumb)), 'a video without its length that YouTube calls a Short is one, with its upright picture');
ok(mixed.items.some(v => v.id === PREMIERE) && mixed.shorts.some(v => v.id === NOANSWER), 'one that is no Short stays a video; one YouTube says nothing about is taken as a Short');
ok(!heads.some(id => id.startsWith('vid')), 'a video with its length is never asked about');
const n1 = heads.filter(id => id.startsWith('shop0')).length; await ask('shorts');
ok(heads.filter(id => id.startsWith('shop0')).length === n1, 'each is asked about once');
const vids = await ask('videos');
ok(vids.items.length === 23 && !vids.shorts.length && vids.items.every(v => !v.short) && !vids.next, `videos are gathered past pages of Shorts (${vids.items.length})`);
const s1 = await ask('shorts'), s2 = await ask('shorts', s1.next);
ok(s1.shorts.length >= 16 && !s1.items.length && s1.next && s2.shorts.length && !s2.shorts.some(v => s1.shorts.some(x => x.id === v.id)), 'Shorts come a screenful at a time, none twice');
broken = true;
const cut = await ask('videos');
ok(cut.items.length === 5 && cut.next, 'a page YouTube fails on leaves what was found, and is asked for again later');
broken = false;

// ---- The page ------------------------------------------------------------------------------------------------
const chrome = findChrome();
if (!chrome) console.log('(no Chrome here: the pages were not looked at)');
else {
  const shots = process.env.SHOTS, br = await startChrome(chrome);
  try {
    for (const [label, d] of [['vehicle', VEHICLE], ['phone', PHONE]]) {
      const s = await screen(`scr-yth-${label}-0001`), t = await openTab(br, d, { base: BASE, reduced: true });
      await t.s('Network.setCookie', { name: s.cookie.split('=')[0], value: s.cookie.slice(s.cookie.indexOf('=') + 1), url: BASE });
      const shot = async (n) => { if (shots) { await wait(400); fs.writeFileSync(path.join(shots, `${label}-${n}.png`), Buffer.from((await t.s('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } };
      const count = (sel) => t.ev(`document.querySelectorAll('#yt-hist-list ${sel}').length`);
      await t.go(''); await t.until('!!document.querySelector("#dock a")', 10000); await wait(500);
      await t.ev('(()=>{const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="Not now"&&x.offsetParent);if(b)b.click();location.hash="#/yt/history"})()');
      await t.until('document.querySelectorAll("#yt-hist-list a.card").length === 23', 15000);
      const box = await t.ev(`(()=>{const b=[...document.querySelectorAll('.yt-hist button')];return {n:b.map(x=>x.textContent+(x.getAttribute('aria-checked')==='true'?'*':'')).join(' '),h:Math.min(...b.map(x=>x.getBoundingClientRect().height)),wide:document.documentElement.scrollWidth>innerWidth}})()`);
      ok(box.n === 'Videos* Shorts' && box.h >= 44 && !box.wide && !(await count('.card.short')), `${label}: History opens on videos, with none of its Shorts`);
      await shot('videos');
      await t.ev('document.querySelector("[data-yt-hist=shorts]").click()');
      await t.until('document.querySelectorAll("#yt-hist-list a.card.short").length >= 16', 15000);
      ok((await count('a.card:not(.short)')) === 0, `${label}: one tap, and it is the Shorts`);
      await shot('shorts');
      for (let i = 0; i < 12 && (await count('a.card.short')) < 69; i++) { await t.ev('window.scrollTo(0, document.documentElement.scrollHeight)'); await wait(300); }
      ok((await count('a.card.short')) === 69 && (await count('.vgrid')) === 1, `${label}: more come as it scrolls, all in one grid (${await count('a.card.short')})`);
      await t.ev('location.hash="#/yt/library"'); await wait(300); await t.ev('location.hash="#/yt/history"');
      await t.until('document.querySelectorAll("#yt-hist-list a.card.short").length >= 16', 15000);
      ok((await t.ev('document.querySelector("[data-yt-hist].on").dataset.ytHist')) === 'shorts', `${label}: the screen keeps its choice`);
      await t.ev('document.querySelectorAll("#yt-hist-list a.card.short")[2].click()');
      await wait(600); // (the page's own copy of its modules, at their versioned address)
      const run = await t.ev('(async()=>{const u=performance.getEntriesByType("resource").map(x=>x.name).find(x=>/\\/shorts\\.js$/.test(x));const [m,g]=await Promise.all([import(u),import(u.replace("shorts.js","util.js"))]);const r=m.shortsRun();return JSON.stringify(r?{at:r.at,n:r.list.length,same:g.routeNow().endsWith(r.list[r.at].id)}:{})})()');
      ok(/^{"at":2,"n":(1[6-9]|[2-6]\d),"same":true}$/.test(run), `${label}: a Short opens in the Shorts player, with the page’s others to swipe to (${run})`);
      // At rest nothing of the one before or after shows, whatever the screen's height; a swipe brings the next to the middle.
      await t.until('!!document.querySelector("#player.shorts")', 10000);
      const peeks = [], [w, h, big] = label === 'phone' ? [390, 844, [[390, 844], [390, 664]]] : [1180, 919, [[1180, 919], [1180, 700], [1920, 1080], [1080, 1920]]];
      const size = (W, H) => t.s('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: label === 'phone' });
      for (const [W, H] of big) {
        await size(W, H); await wait(300);
        peeks.push(await t.ev('(()=>{const r=(i)=>document.getElementById(i).getBoundingClientRect(),a=r("ps-prev"),b=r("ps-next"),s=r("screen");return {on:a.height>0&&b.height>0,over:Math.round(Math.max(a.bottom,innerHeight-b.top)),size:innerWidth+"x"+innerHeight}})()'));
        if (H === big[0][1]) await shot('short');
      }
      ok(peeks.every(p => p.on && p.over <= 0), `${label}: a Short shows nothing of the ones before and after it (${peeks.map(p => `${p.size} ${p.over}`).join(', ')})`);
      await size(w, h); await wait(300);
      const off = await t.ev('(()=>{document.getElementById("ps-down").click();document.getElementById("player").classList.remove("ps-anim");const b=document.getElementById("ps-next").getBoundingClientRect();return Math.abs(b.top+b.height/2-innerHeight/2)})()');
      ok(off <= 2, `${label}: moving on slides the next one to the middle (${off} px off)`);
      ok(!t.errors.length, `${label}: no errors on the pages${t.errors.length ? ` (${t.errors.join('; ')})` : ''}`);
    }
  } finally { await br.cleanup(); }
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
