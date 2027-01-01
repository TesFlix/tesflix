// A visit's Timeline (lib/actions.js, public/actions.js): what is done on a screen, kept 7 days on disk, and shown under its
// visit at /admin → Sessions. Nothing typed or searched for is in it (a real Chrome, skipped without one).
// Usage: node test/actions-test.mjs   (part of npm test)     SHOTS=<folder>: pictures of it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DESK, VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-actions-')), PORT = 18199, BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { CONFIG_DIR: dir, PORT: String(PORT), ACCESS_CODE: 'DEV', UPDATE_CHECK: '0', YTDLP_AUTOUPDATE: '0', PUBLIC_URL: '', TEST_SOURCE: '1', ALLOWED_USERS: 'boss@example.com', SPOTIFY: '0', NETFLIX: '0', PRIMEVIDEO: '0', APPLETV: '0', PLEX_URL: 'http://127.0.0.1:9' });
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
const MIN = 60e3, DAY = 864e5, now = Date.now(), CAR = 'screen-aaaa-0001', car = CAR.slice(0, 12);
const folder = path.join(dir, 'actions'), file = (at) => path.join(folder, `${new Date(at).toISOString().slice(0, 10)}.jsonl`);
fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync(file(now - 9 * DAY), '{}\n'); fs.writeFileSync(path.join(folder, 'mine.txt'), 'not ours');
fs.writeFileSync(file(now - 26 * 60 * MIN), JSON.stringify({ at: now - 26 * 60 * MIN, who: 'owner', car, what: 'page', v: 'home' }) + '\nnot json\n');
fs.writeFileSync(path.join(dir, 'visits.json'), JSON.stringify({ list: [{ id: 'yester', who: 'owner', car, start: now - 27 * 60 * MIN, end: now - 25 * 60 * MIN }, { id: 'before', who: 'owner', car, start: now - 45 * MIN, end: now - 2 * MIN }] }));
const actions = await import('../lib/actions.js');

actions.note('friend:42', 'other-screen-1', { list: [{ what: 'page', v: 'search', ago: 5000, title: 'Secret', q2: 'x' }, { what: 'pause', by: 'touch', ago: -50 }, null, 'x', { nothing: 1 }] }, now);
const got = await actions.read('friend:42', 'other-screen', now - MIN, now + MIN);
ok(got.length === 2 && got[0].at === now - 5000 && got[1].at === now && !JSON.stringify(got).includes('Secret'), 'a report is kept with when each happened, without words it has no place for');
ok((await actions.read('owner', car, now - MIN, now + MIN)).length === 0, 'another screen’s are not in it');
ok(!fs.existsSync(file(now - 9 * DAY)) && fs.existsSync(path.join(folder, 'mine.txt')), 'days past 7 are deleted, and nothing else');
ok((await actions.read('owner', car, now - 27 * 60 * MIN, now - 25 * 60 * MIN)).length === 1, 'an earlier day is read from disk, past a line that is broken');
for (let i = 0; i < 6; i++) actions.note('friend:7', 'flood', { list: Array.from({ length: 300 }, () => ({ what: 'tap', v: 'x' })) }, now);
ok((await actions.read('friend:7', 'flood', now - MIN, now + MIN)).length === 900, 'one person can write 900 a minute at most');
const say = (r) => actions.say(r).text;
ok(say({ what: 'pause', by: 'wheel' }) === 'Paused from the vehicle’s media controls' && say({ what: 'pause' }) === 'Paused by itself' && say({ what: 'seek', from: 65, to: 3700, by: 'touch' }) === 'Skipped from 1:05 to 1:01:40 on the screen' && /^Ran dry, /.test(say({ what: 'trouble', k: 's', why: 'quiet', n: 4 })) && say({ what: 'trouble', k: 's', why: 'constructor' }) === 'Ran dry, ', `in words (${say({ what: 'trouble', k: 's', why: 'quiet', n: 4 })})`);

const { pageWord } = await import('../public/actions.js');
ok(pageWord('#/search/harbor lights') === 'search' && pageWord('#/yt/search/harbor') === 'yt search' && pageWord('#/movie/plex-abc/123') === 'movie plex' && pageWord('') === 'home' && pageWord('#/artist/spotify/Name') === 'artist spotify', 'a page is named by what it is, not what it is of');

await import('../server.js');
const { startSession } = await import('../lib/auth.js');
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/healthz`)).status) break; } catch {} await wait(100); }
ok([401, 403].includes((await fetch(`${BASE}/api/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"list":[]}' })).status) && [401, 403].includes((await fetch(`${BASE}/api/admin/visit?id=before`)).status), 'nobody signed out writes or reads it');
const chrome = findChrome();
if (!chrome) console.log('(no Chrome here: the pages were not looked at)');
else {
  let cookie = '';
  startSession({ get: () => '' }, { cookie: (n, v) => { cookie = `${n}=${v}`; } }, 'boss@example.com', { ident: { provider: 'plex', id: 'uuid-boss', email: 'boss@example.com', username: 'boss' } });
  const shots = process.env.SHOTS, br = await startChrome(chrome, ['--autoplay-policy=no-user-gesture-required']);
  const tab = async (d) => { const t = await openTab(br, d, { base: BASE }); await t.s('Network.setCookie', { name: cookie.split('=')[0], value: cookie.slice(cookie.indexOf('=') + 1), url: BASE }); return t; };
  const shot = async (t, name) => { if (shots) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await t.s('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
  const press = async (t, sel) => {
    const [x, y] = await t.ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await t.s('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  try {
    const t = await tab(VEHICLE), a = await tab(DESK);
    await t.s('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('tesflix.carId',${JSON.stringify(JSON.stringify(CAR))})}catch{}` });
    await t.go(''); await t.until('!!document.querySelector("#dock a")', 10000); await wait(600);
    await t.ev('(async()=>{const u=(n)=>performance.getEntriesByType("resource").map(x=>x.name).find(x=>x.endsWith("/"+n+".js"));window.pb=await import(u("playback"));window.acts=await import(u("actions"));return 1})()'); // (the page’s own, wherever its address has them)
    await t.ev('location.hash="#/search/harbor%20lights"'); await wait(900);
    await t.ev('location.hash="#/play/test/test"'); await t.until('!!pb.player&&pb.player.state==="playing"', 20000); await wait(1600);
    await t.ev('pb.showControls();1'); await wait(300);
    await press(t, '#p-play'); await wait(1800);
    await t.ev('pb.player.play();1'); await wait(1700);
    await t.ev('pb.player.seek(20);1'); await wait(600);
    // The connection gone for a while: what happened meanwhile comes when it is back.
    await t.ev('(()=>{const m=acts,s=m.actions.send;m.actions.send=async()=>false;m.act("offline",{},true);setTimeout(()=>{m.actions.send=s},5500);return 1})()');
    const read = async () => (await actions.read('owner', car, now - 1000, Date.now())).filter(r => r.who);
    let list = [];
    for (let i = 0; i < 60; i++) { list = await read(); if (list.some(r => r.what === 'offline')) break; await wait(500); }
    const words = list.map(say);
    console.log('     ' + words.join('\n     '));
    const has = (re) => words.findIndex(w => re.test(w));
    ok(has(/^Opened TesFlix, /) === 0 && has(/^Opened Home/) > 0 && has(/^Opened Search$/) > has(/^Opened Home/) && has(/^Opened a video/) > has(/^Opened Search/) && has(/^First picture after/) > has(/^Opened a video/), 'the pages and the video, in order');
    ok(has(/^Tapped Play\/Pause/) > 0 && has(/^Paused on the screen/) > 0 && has(/^Resumed by itself/) > has(/^Paused on the screen/), 'a pause says it was pressed; what nobody pressed says so');
    ok(words.filter(w => /^Skipped from .* to 0:20/.test(w)).length === 1, 'a skip, once, from where to where');
    ok(list.some(r => r.what === 'offline'), 'kept while the server can’t be reached, and sent after');
    ok(!fs.readdirSync(folder).some(f => /harbor/i.test(fs.readFileSync(path.join(folder, f), 'utf8'))), 'the words searched for are nowhere in it');
    const post = (p, body) => t.ev(`fetch('${p}',{method:'POST',headers:{'Content-Type':'application/json','X-TC-Car':${JSON.stringify(CAR)}},body:${JSON.stringify(JSON.stringify(body))}}).then(r=>r.status)`);
    await post('/api/media-log', { list: [{ what: 'pause', was: 'playing', did: 'paused', ago: 0, touch: 12 }, { what: 'hidden', ago: 0 }] });
    ok((await read()).filter(r => r.what === 'media').map(say).filter(w => !/^Hold vehicle media: silence/.test(w)).join() === 'Vehicle’s media controls: pause, paused (was playing); last touched 12 s before', 'what the vehicle’s media controls sent is in it, without the page’s own moments twice');

    await a.go('admin#live'); await a.until('document.querySelector("#live-in [data-totl]")', 15000); await wait(300);
    await shot(a, 'tl-live');
    await a.ev('document.querySelector("#live-in [data-totl]").click()');
    await a.until('document.querySelector("#sessions-in .tl-list")', 15000); await wait(400);
    const text = () => a.ev('document.querySelector("#sessions-in tr[data-tlrow]:not([hidden]) .tline").innerText');
    ok(/Paused on the screen/.test(await text()) && await a.ev('!document.querySelector("#sessions").hidden'), 'Live leads to the Timeline of the visit going on');
    ok(await a.ev('(()=>{const l=document.querySelector(".tl-list");return l.scrollHeight-l.scrollTop-l.clientHeight<30})()'), '…at its latest');
    await shot(a, 'tl-open');
    await t.ev('location.hash="#/settings"'); await a.until('/Opened Settings/.test(document.querySelector(".tl-list").innerText)', 20000);
    ok(true, '…and goes on while it is open');
    await t.ev('location.hash="#/settings/playback"'); await t.until('!!document.querySelector(".seg[data-pref] button:not(.on)")&&!!document.querySelector("input.switch[data-pref]")', 10000);
    const [segged, switched] = await t.ev('(()=>{const b=document.querySelector(".seg[data-pref] button:not(.on)"),i=document.querySelector("input.switch[data-pref]");b.click();i.click();return [b.closest(".seg").dataset.pref,i.dataset.pref]})()');
    await a.until(`/Setting ${segged} set to/.test(document.querySelector(".tl-list").innerText)&&/Setting ${switched} set to (on|off)/.test(document.querySelector(".tl-list").innerText)`, 20000);
    ok(true, `a setting changed is in it, by either kind of control (${segged}, ${switched})`);
    await a.ev('window.copied="";Object.defineProperty(navigator,"clipboard",{value:{writeText:async(x)=>{window.copied=x}}});document.querySelector("[data-tlcopy]").click()');
    const copied = await a.ev('window.copied');
    ok(/^TesFlix timeline: the owner/.test(copied) && /Paused on the screen/.test(copied) && !/boss|harbor|Test video/i.test(copied), `Copy has no name and no title (${copied.split('\n').slice(0, 2).join(' / ')})`);
    await a.ev('document.querySelector("[data-tlk=play]").click()'); await wait(150);
    ok(!/Opened Home/.test(await text()) && /First picture/.test(await text()), 'Playback: only what played');
    const rows = await a.ev('[...document.querySelectorAll("#sessions-in tr.vis [data-tl]")].map(b=>b.dataset.tl).join()');
    ok(/before,yester/.test(rows), `each visit has one, a visit with nothing played too (${rows})`);
    await a.ev('document.querySelector("[data-tl=yester]").click()'); await a.until('/Opened Home/.test(document.querySelector("tr[data-tlrow=yester] .tline").innerText)', 8000); await wait(150);
    ok(await a.ev('document.querySelectorAll("tr[data-tlrow]:not([hidden])").length') === 1, 'yesterday’s too; one is open at a time');
    await a.ev('document.querySelector("[data-tl=yester]").click()'); await wait(150);
    ok(await a.ev('document.querySelectorAll("tr[data-tlrow]:not([hidden])").length') === 0, 'pressed again, it is put away');
    await a.ev('document.querySelector("[data-tl=yester]").click()'); await wait(200);
    await a.ev('document.querySelector(".rail [data-go=live]").click();document.querySelector(".rail [data-go=sessions]").click()'); await a.until('!!document.querySelector("#sessions-in tr.vis")', 8000); await wait(700);
    ok(await a.ev('document.querySelectorAll("tr[data-tlrow]:not([hidden])").length') === 0, 'Sessions opens with every Timeline put away');
    await shot(a, 'tl-shut');
    ok(!a.errors.length && !t.errors.length, `no errors on the pages${[...a.errors, ...t.errors].length ? ` (${[...a.errors, ...t.errors].join('; ')})` : ''}`);
  } finally { await br.cleanup(); }
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
