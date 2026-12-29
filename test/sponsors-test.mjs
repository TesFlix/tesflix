// Skip sponsors on YouTube (lib/sponsors.js, public/playback.js sponsorTick): what is taken from SponsorBlock's answer and
// what it is told, each person's switch, and, with a real Chrome where there is one, the app's own player: the sponsors
// marked on the bar, skipped as they come, taken back with Undo, and played when moved into.
// Usage: node test/sponsors-test.mjs   (part of npm test). SHOT=<file.png> keeps a picture of the bar.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PHONE, VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';
import { buildArgs } from '../lib/ffmpeg-args.js';

let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
const ID = 'abcdefghijk', OTHER = 'zyxwvutsrqp', DUR = 120;
const seg = (a, b, o = {}) => ({ segment: [a, b], UUID: 'x', category: 'sponsor', actionType: 'skip', locked: 0, votes: 1, videoDuration: DUR, description: '', ...o });

// A stand-in for SponsorBlock.
const asked = [];
let answer = () => [200, [{ videoID: OTHER, segments: [seg(0, 90)] }, { videoID: ID, segments: [seg(60, 80), seg(6, 26)] }]];
const block = http.createServer((q, r) => { asked.push({ url: q.url, headers: q.headers }); const [n, b] = answer(q); r.writeHead(n, { 'content-type': 'application/json' }); r.end(typeof b === 'string' ? b : JSON.stringify(b)); });
await new Promise(r => block.listen(0, '127.0.0.1', r));
process.env.SPONSORBLOCK_URL = `http://127.0.0.1:${block.address().port}`;
const { partsOf, sponsorsOf } = await import('../lib/sponsors.js');

const say = (...segments) => JSON.stringify(partsOf([{ videoID: ID, segments }], ID, DUR).marks.map(({ start, end }) => ({ start, end })));
ok(say(seg(60, 80), seg(6, 26)) === '[{"start":6,"end":26},{"start":60,"end":80}]', 'the parts come in order');
ok(say(seg(10, 20), seg(15, 30), seg(30.5, 40)) === '[{"start":10,"end":40}]', 'overlapping or touching parts are one');
ok(say(seg(1, 9, { category: 'intro' }), seg(1, 9, { actionType: 'mute' }), seg(1, 9, { votes: -1 }), seg(1, 1.5), seg(9, 1), seg('a', 'b'), { category: 'sponsor', actionType: 'skip' }, null) === '[]', 'other kinds, parts voted down, tiny ones and nonsense are left out');
ok(say(seg(1, 9, { videoDuration: 150 })) === '[]' && say(seg(1, 9, { videoDuration: 0 })) !== '[]' && say(seg(1, 9, { videoDuration: 121 })) !== '[]', 'times marked on another cut of the video are left out');
ok(say(seg(100, 500)) === '[{"start":100,"end":120}]', 'a part ends with the video');
ok(['x', null, {}, [null], [{ videoID: ID }]].every(a => partsOf(a, ID).parts.length === 0), 'an answer that isn’t one gives nothing');

{
  const promo = (a, b) => seg(a, b, { category: 'selfpromo' }), of = (kinds) => partsOf([{ videoID: ID, segments: [promo(41, 62), seg(46, 62), promo(90, 95)] }], ID, DUR, kinds);
  ok(JSON.stringify(of(['sponsor', 'selfpromo']).parts) === '[{"start":41,"end":62,"kinds":["sponsor","selfpromo"]},{"start":90,"end":95,"kinds":["selfpromo"]}]', 'a sponsor inside self-promotion is one jump, of both kinds');
  ok(JSON.stringify(of(['sponsor', 'selfpromo']).marks.map(m => `${m.kind} ${m.start}-${m.end}`)) === '["sponsor 46-62","selfpromo 41-62","selfpromo 90-95"]', '…and each is marked as its own');
  ok(JSON.stringify(of(['sponsor']).parts) === '[{"start":46,"end":62,"kinds":["sponsor"]}]' && !of([]).parts.length, '…and only the kinds chosen are taken');
}
const got = (await sponsorsOf(ID, DUR)).parts; await sponsorsOf(ID, DUR);
ok(got.length === 2 && got[0].end === 26, 'only this video’s parts are taken from an answer for several');
ok(asked.length === 1, 'asked once, then kept');
ok(asked[0].url.startsWith(`/api/skipSegments/${createHash('sha256').update(ID).digest('hex').slice(0, 5)}?`) && !JSON.stringify(asked[0]).includes(ID) && !/tesflix/i.test(asked[0].headers['user-agent']), 'SponsorBlock is told five characters of a hash, not the video or who asks');
{
  const warn = console.warn; let said = ''; console.warn = (s) => { said += s; };
  answer = () => [404, []]; ok((await sponsorsOf('none1234567', 60)).parts.length === 0 && !said, 'none marked is no failure');
  answer = () => [500, 'x']; ok((await sponsorsOf('down1234567', 60)).parts.length === 0 && /SponsorBlock: answered 500/.test(said) && !said.includes('down1234567'), 'SponsorBlock down: none, said once in the log without the video');
  answer = () => [200, '<html>']; ok((await sponsorsOf('junk1234567', 60)).parts.length === 0, '…and so is an answer that can’t be read');
  console.warn = warn;
}
ok(await sponsorsOf('../../etc').then(() => false, e => e.status === 400), 'not a video id: refused');

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), FF = process.env.FFMPEG || 'ffmpeg';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-sponsors-')), PORT = 18131, INNER = `http://127.0.0.1:${PORT}`;
fs.writeFileSync(path.join(dir, 'tesflix.json'), '{}');
answer = () => [200, [{ videoID: ID, segments: [seg(6, 26), seg(60, 80), seg(4, 26, { category: 'selfpromo' })] }]];
const server = spawn(process.execPath, ['server.js'], { cwd: root, stdio: 'ignore', env: { ...process.env, CONFIG_DIR: dir, PORT: String(PORT), ACCESS_CODE: 'DEV', TEST_SOURCE: '1', FFMPEG_PATH: FF, UPDATE_CHECK: '0', YTDLP_AUTOUPDATE: '0', PUBLIC_URL: '', SPOTIFY: '0', NETFLIX: '0', PRIMEVIDEO: '0', APPLETV: '0' } });
const encs = new Set();
// In front of it: one YouTube video, two minutes long, made here.
const front = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), json = (b) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(b)); };
  if (u.pathname === `/api/src/youtube/item/${ID}`) return json({ type: 'video', title: 'Building a cabin', channel: 'Workshop', duration: DUR, viewOffset: 0, tracks: { audio: [], subs: [] } });
  if (/^\/api\/src\/(one|two)\/item\/ep$/.test(u.pathname)) return json({ type: 'movie', title: 'Harbor Lights', duration: DUR, viewOffset: 0, tracks: { audio: [], subs: [] }, markers: [{ type: 'intro', start: 1, end: 30 }] });
  if (u.pathname.startsWith('/api/yt/next/')) return json({ on: false, next: null });
  if (u.pathname.startsWith('/api/yt/related/')) return json({ items: [] });
  if (u.pathname === `/api/stream/youtube/${ID}` || /^\/api\/stream\/(one|two)\/ep$/.test(u.pathname)) {
    const t = Number(u.searchParams.get('t')) || 0;
    const a = buildArgs({ input: `testsrc2=size=640x360:rate=24`, inputFormat: 'lavfi', extraInputs: [{ input: 'sine=frequency=330:sample_rate=48000', inputFormat: 'lavfi' }], start: 0, duration: DUR - t, maxHeight: 360, maxKbps: 800, encoder: 'libx264' });
    const e = spawn(FF, [...a.slice(0, -1), '-output_ts_offset', String(t), a[a.length - 1]], { stdio: ['ignore', 'pipe', 'ignore'] });
    encs.add(e); r.on('close', () => { encs.delete(e); e.kill(); });
    r.writeHead(200, { 'X-Duration': String(DUR), 'X-Start': String(t), 'X-Live': '0', 'X-Height': '360' }); return e.stdout.pipe(r);
  }
  const f = http.request(INNER + q.url, { method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); a.on('error', () => r.destroy()); });
  f.on('error', () => r.destroy()); r.on('close', () => f.destroy()); q.pipe(f);
});
await new Promise(r => front.listen(0, '127.0.0.1', r));
let b = null;
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${INNER}/healthz`)).status) break; } catch {} await wait(250); }
  const login = await fetch(`${INNER}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"code":"DEV"}' });
  const cookie = (login.headers.getSetCookie() || []).map(c => c.split(';')[0]).join('; ');
  const call = async (p, body) => (await fetch(INNER + p, { method: body ? 'POST' : 'GET', headers: { cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).json();
  const before = asked.length, off = await call(`/api/yt/sponsors/${ID}?d=${DUR}`);
  const mine = async () => JSON.stringify((await call('/api/session')).ytSponsors);
  ok(!off.parts.length && asked.length === before && await mine() === '{"on":false,"kinds":["sponsor"]}', 'off to begin with, and SponsorBlock isn’t asked');
  await call('/api/yt/sponsors', { on: true });
  const on = await call(`/api/yt/sponsors/${ID}?d=${DUR}`);
  ok(on.parts.length === 2 && on.parts[0].start === 6 && on.marks.every(m => m.kind === 'sponsor') && await mine() === '{"on":true,"kinds":["sponsor"]}', 'turned on, the sponsors are given, and no self-promotion');
  await call('/api/yt/sponsors', { selfpromo: true });
  const both = await call(`/api/yt/sponsors/${ID}?d=${DUR}`);
  ok(both.parts[0].start === 4 && both.parts[0].kinds.length === 2 && await mine() === '{"on":true,"kinds":["sponsor","selfpromo"]}', '…until that is chosen too');
  await call('/api/yt/sponsors', { sponsor: false, selfpromo: false });
  ok(!(await call(`/api/yt/sponsors/${ID}?d=${DUR}`)).parts.length, 'nothing chosen: nothing is skipped');
  await call('/api/yt/sponsors', { sponsor: true });
  await call('/api/yt/sponsors', { on: false });

  const chrome = findChrome();
  if (!chrome) console.log('skip: no Chrome here, so the app’s own player is not tried');
  else {
    b = await startChrome(chrome, ['--autoplay-policy=no-user-gesture-required']);
    const tab = await openTab(b, VEHICLE, { base: `http://127.0.0.1:${front.address().port}` });
    await tab.go('healthz');
    await tab.ev('fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: \'{"code":"DEV"}\' }).then(r => r.status)');
    await tab.go('index.html');
    // (the page's own copy of the app, under its build's address: a second copy would have settings and a player of its own)
    await tab.until('performance.getEntriesByType("resource").some(e => /\\/v\\/[^/]+\\/playback\\.js/.test(e.name))', 8000);
    await tab.ev('(() => { const at = performance.getEntriesByType("resource").map(e => e.name).find(n => /\\/v\\/[^/]+\\/playback\\.js/.test(n)); return import(at.replace("playback.js", "app.js")).then(() => Promise.all([import(at), import(at.replace("playback.js", "core.js"))])).then(([m, c]) => { window.pb = m; window.core = c; }); })()');
    await tab.until('core.session.authed'); await wait(1500);
    const T = () => tab.ev('pb.player ? pb.player.currentTime : -1'), marks = () => tab.ev('[...document.querySelectorAll("#p-marks i")].map(i => i.style.left + " " + i.style.width).join(", ")');
    const toast = () => tab.ev('document.querySelector("#toast").hidden ? "" : document.querySelector("#toast").textContent');
    const open = async () => { tab.ev(`pb.openPlayer('youtube', '${ID}', true, true).catch(e => { window.why = String(e); })`).catch(() => {}); return tab.until('window.pb.player && window.pb.player.state === "playing"', 15000); };

    ok(await open(), 'a YouTube video plays');
    await tab.until('pb.player.currentTime > 7', 12000);
    ok(await T() < 12 && !await marks() && !await toast(), 'the switch off: its sponsor plays, and nothing is marked');

    await tab.ev('location.hash = "#/settings/source/youtube"'); await tab.until('!!document.querySelector("[data-sb=on]")', 5000);
    const at = await tab.ev('(() => { const i = document.querySelector("[data-sb=on]"); const was = i.checked || !document.querySelector("#sb-kinds").inert; i.click(); return was; })()');
    await tab.until('core.session.ytSponsors.on', 3000); await wait(300);
    const kinds = await tab.ev('(() => { const k = document.querySelector("#sb-kinds"); return !k.inert && k.offsetHeight > 100 && [...k.querySelectorAll("input")].map(i => i.checked).join(); })()');
    ok(at === false && kinds === 'true,false' && await mine() === '{"on":true,"kinds":["sponsor"]}', `Settings → Sources → YouTube turns it on, kept by the server, and what it skips opens under it (${kinds})`);
    if (process.env.SHOT) { await tab.ev('document.querySelector("#sb-kinds").scrollIntoView({ block: "center" })'); await wait(300); const s = await tab.s('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT.replace('.png', '-set.png'), Buffer.from(s.data, 'base64')); }

    await open();
    const two = 'document.querySelectorAll("#p-marks i").length === 2';
    await tab.until(two, 5000);
    ok(await marks() === '50% 16.67%, 5% 16.67%', `its sponsors are marked on the bar (${await marks()})`);
    const gap = () => tab.ev('(() => { const mid = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top + r.height / 2; }; return mid("#p-marks") - mid("#p-seek"); })()');
    const wide = await gap();
    await tab.s('Emulation.setDeviceMetricsOverride', { width: PHONE.width, height: PHONE.height, deviceScaleFactor: 1, mobile: false }); await wait(300);
    const narrow = await gap();
    await tab.s('Emulation.setDeviceMetricsOverride', { width: VEHICLE.width, height: VEHICLE.height, deviceScaleFactor: 1, mobile: false });
    ok(Math.abs(wide) < 1 && Math.abs(narrow) < 1, `…on its line, on a vehicle’s screen and a phone’s (${wide} and ${narrow} px off)`);
    await tab.ev('window.sbWas = core.session.ytSponsors; core.session.ytSponsors = { on: false, kinds: ["sponsor"] }'); const cleared = await tab.until('!document.querySelector("#p-marks i")', 3000);
    await tab.ev('core.session.ytSponsors = window.sbWas');
    ok(cleared && await tab.until(two, 3000), 'turned off and on with a video open, it is so for that one at once');
    await tab.ev('fetch("/api/yt/sponsors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ selfpromo: true }) }).then(r => r.json()).then(r => { core.session.ytSponsors = r; })');
    const three = await tab.until('document.querySelectorAll("#p-marks i").length === 3', 3000), top = await tab.ev('document.querySelector("#p-marks i:last-child").className');
    ok(three && top === 'sb-sponsor', 'self-promotion chosen too: marked in its own colour, under the sponsors');
    await tab.ev('pb.player.seek(1)'); await tab.until('pb.player.state === "playing" && pb.player.currentTime < 4', 8000);
    await tab.ev('(() => { window.waits = []; let from = 0; const p = pb.player; p.addEventListener("state", () => { if (p.state === "buffering") from = performance.now(); else if (p.state === "playing" && from) { waits.push(Math.round(performance.now() - from)); from = 0; } }); })()');
    const skipped = await tab.until('pb.player.currentTime >= 25.9', 12000), t1 = await T();
    ok(skipped && t1 < 28 && /^Skipped sponsor and self-promotion 22 s\s*Undo$/.test(await toast()), `playing comes to one: skipped to its end (${t1.toFixed(1)} s), saying “${await toast()}”`);
    await tab.until('pb.player.state === "playing"', 5000); await wait(300);
    const waits = await tab.ev('waits');
    ok(waits.length > 0 && waits[0] < 1500, `…with hardly a pause, as what follows was held (${waits.join(', ')} ms)`);
    if (process.env.SHOT) { await tab.ev('document.querySelector("#player").dispatchEvent(new PointerEvent("pointermove", { bubbles: true }))'); await wait(400); const s = await tab.s('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT, Buffer.from(s.data, 'base64'));
      await tab.s('Emulation.setDeviceMetricsOverride', { width: PHONE.width, height: PHONE.height, deviceScaleFactor: 2, mobile: false }); await wait(400); const m = await tab.s('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT.replace('.png', '-phone.png'), Buffer.from(m.data, 'base64'));
      await tab.s('Emulation.setDeviceMetricsOverride', { width: VEHICLE.width, height: VEHICLE.height, deviceScaleFactor: 1, mobile: false }); }

    await tab.ev('document.querySelector("#toast .toast-act").click()');
    await wait(3000);
    const t2 = await T();
    ok(t2 > 4 && t2 < 10, `Undo goes back to its start, and it plays (${t2.toFixed(1)} s)`);
    await tab.ev('pb.player.seek(70)'); await tab.until('pb.player.state === "playing"', 8000); await wait(2000);
    const t3 = await T();
    ok(t3 > 70 && t3 < 78, `moved into another: it plays (${t3.toFixed(1)} s)`);
    await tab.ev('pb.player.seek(57)'); await tab.until('pb.player.currentTime >= 79.9', 15000);
    const t4 = await T();
    ok(t4 >= 79.9 && t4 < 83, `…and come to again from before it, it is skipped (${t4.toFixed(1)} s)`);
    await tab.ev('pb.player.pause()'); await tab.ev('pb.player.seek(6.2)'); await wait(1200);
    ok(await T() < 7, 'paused, nothing moves');
    // Skip intros, each server's own choice.
    await tab.ev('core.pref.set("skipIntro.one", true)');
    const film = async (sk) => { tab.ev(`pb.openPlayer('${sk}', 'ep', true, true).catch(e => { window.why = String(e); })`).catch(() => {}); await wait(300); await tab.until('pb.player && pb.player.state === "playing"', 12000); await tab.until('pb.player.currentTime > 6', 9000); return T(); };
    const atOne = await film('one'), atTwo = await film('two');
    ok(atOne >= 29.9 && atTwo > 6 && atTwo < 12, `a server whose intros are skipped skips one, another’s plays (${atOne.toFixed(1)} s, ${atTwo.toFixed(1)} s)`);
    await tab.ev('pb.player.destroy()');
  }
} finally {
  if (b) await b.cleanup();
  for (const e of encs) e.kill();
  front.close(); front.closeAllConnections(); block.close(); block.closeAllConnections();
  server.kill(); await wait(500);
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
