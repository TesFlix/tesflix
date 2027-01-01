// What plays carries on by itself after the server was away (public/pickup.js): which errors are the server's going and
// which the title's own, how long it is waited for, and, with a real Chrome where there is one, the app's own player over a
// real stop and start of the server: a service's title is opened again in its service and goes on from its second, a paused
// one waits for Play, and a video held ahead plays through it.
// Usage: node test/pickup-test.mjs   (part of npm test)
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';
import { BACK_MS, canPickUp, waitBack } from '../public/pickup.js';
import { buildArgs } from '../lib/ffmpeg-args.js';
import { segments, troubleFacts, verdict } from '../lib/sessions.js';

let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };

ok(['net', 'quiet', 'start', 'ended', 'gone'].every(why => canPickUp({ why })) && canPickUp({ why: 'answer', n: 502, code: '' }), 'the connection lost, nothing arriving, a proxy’s own answer and a service with nothing open are the server’s going');
ok(!canPickUp(null) && !canPickUp({ why: 'decode' }) && !canPickUp({ why: 'answer', n: 409, code: '' }) && !canPickUp({ why: 'answer', n: 404, code: 'X' }) && !canPickUp({ why: 'answer', n: 503, code: 'BUSY' }), '…a title that can’t play, one taken by another screen and a full server are not');
{
  let t = 0, opens = 0;
  const run = (o) => { t = 0; opens = 0; return waitBack({ alive: () => true, up: async () => t >= 40e3, sleep: async (ms) => { t += ms; }, now: () => t, ...o }); };
  const no = (status, code, message = 'no') => Object.assign(new Error(message), { status, code });
  ok(await run({}) === '' && t === 40e3, 'the server is waited for, and played on from as soon as it is back');
  ok(await run({ reopen: async () => { opens++; if (opens < 4) throw no(404, 'NOT_READY'); } }) === '' && opens === 4, '…a service still getting ready is asked again');
  ok(await run({ reopen: async () => { opens++; if (opens < 3) throw no(opens === 1 ? 502 : undefined); } }) === '' && opens === 3, '…and so is a server gone again');
  ok(await run({ reopen: async () => { throw no(409, 'IN_USE', 'Netflix is playing on iPad'); } }) === 'Netflix is playing on iPad', '…a refusal of the service’s own is said, and not asked again');
  ok(/didn’t come back/.test(await run({ up: async () => false })) && t > BACK_MS && t < BACK_MS + 5000, '…given up after five minutes');
  ok(await run({ alive: () => t < 10e3 }) === null, '…and left at once when it is closed or something else plays');
}

const chrome = findChrome();
if (!chrome) console.log('skip: no Chrome here, so the app’s own player over a restart is not tried');
else {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), FF = process.env.FFMPEG || 'ffmpeg';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-pickup-')), PORT = 18127, INNER = `http://127.0.0.1:${PORT}`;
  fs.writeFileSync(path.join(dir, 'tesflix.json'), '{}');
  let server = null;
  const begin = async (build = '') => {
    server = spawn(process.execPath, ['server.js'], { cwd: root, stdio: 'ignore', env: { ...process.env, CONFIG_DIR: dir, PORT: String(PORT), ACCESS_CODE: 'DEV', TEST_SOURCE: '1', FFMPEG_PATH: FF, UPDATE_CHECK: '0', YTDLP_AUTOUPDATE: '0', PUBLIC_URL: '', SPOTIFY: '0', NETFLIX: '0', PRIMEVIDEO: '0', APPLETV: '0', PLEX_URL: 'http://127.0.0.1:9', WARM: '0', TESFLIX_BUILD: build } });
    for (let i = 0; i < 80; i++) { try { if ((await fetch(`${INNER}/healthz`)).status) return; } catch {} await wait(250); }
  };
  // In front of it, as a proxy is: 502 while it is away. Netflix is a stand-in here, one for each screen: a recording in
  // real time, open until the server stops, then nothing until it is asked to open its title again.
  const tabs = new Map(), encs = new Set();
  let away = false;
  const tabOf = (car) => { if (!tabs.has(car)) tabs.set(car, { open: true, opens: [], asked: [] }); return tabs.get(car); };
  const front = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), json = (n, b) => { r.writeHead(n, { 'content-type': 'application/json' }); r.end(JSON.stringify(b)); };
    if (away) { r.writeHead(502, { 'content-type': 'text/html' }); return r.end('<h1>502</h1>'); }
    const tab = tabOf(u.searchParams.get('car') || q.headers['x-tc-car'] || (/tab=(\w+)/.exec(q.headers.cookie || '') || [])[1] || '');
    if (u.pathname === '/api/health') { let b = ''; for await (const c of q) b += c; tab.told = JSON.parse(b); return json(200, {}); }
    if (u.pathname === '/api/netflix/open') { let b = ''; for await (const c of q) b += c; tab.opens.push(JSON.parse(b).id); tab.open = true; return json(200, { ok: true }); }
    if (u.pathname === '/api/netflix/playing') return json(200, { has: tab.open, watch: tab.open, over: false });
    if (u.pathname === '/api/netflix/subs') return json(200, { subs: [], audio: [] });
    if (u.pathname.startsWith('/api/netflix/')) return json(200, { ok: true });
    if (u.pathname === '/api/src/netflix/item/film') return json(200, { type: 'movie', title: 'Harbor Lights', item: '80012345', duration: 600, viewOffset: 100, top: 720, topSeen: true, tracks: { audio: [], subs: [] } });
    // (an add-on's title that takes its time to be found, and one that isn't)
    if (u.pathname.startsWith('/api/src/nuvio/item/')) { await wait(3000); return /gone/.test(u.pathname) ? json(404, { error: 'None of your add-ons has a stream for this.' }) : json(200, { type: 'movie', title: 'Second Film', year: 2024, duration: 600, file: '1080p · HEVC · 8.2 Mb/s', stream: { name: '⚡ Finder 1080p', addon: 'Mock Streams', lines: ['📁 Second.Film.2024.1080p.WEB-DL', '💾 5.2 GB'], count: 3 }, tracks: { audio: [], subs: [] } }); }
    if (u.pathname === '/api/stream/netflix/film' || u.pathname.startsWith('/api/stream/nuvio/')) {
      const t = Number(u.searchParams.get('t')) || 0; tab.asked.push(t);
      if (!tab.open) return json(409, { error: 'Open Netflix and start something first.', code: 'NF_IDLE' });
      const a = buildArgs({ input: 'testsrc2=size=640x360:rate=24', inputFormat: 'lavfi', extraInputs: [{ input: 'sine=frequency=330:sample_rate=48000', inputFormat: 'lavfi' }], start: 0, duration: 600 - t, maxHeight: 360, maxKbps: 800, encoder: 'libx264' });
      const e = spawn(FF, ['-re', ...a.slice(0, -1), '-tune', 'zerolatency', '-output_ts_offset', String(t), a[a.length - 1]], { stdio: ['ignore', 'pipe', 'ignore'] });
      encs.add(e); r.on('close', () => { encs.delete(e); e.kill(); }); tab.cut = () => r.destroy();
      r.writeHead(200, { 'X-Duration': '600', 'X-Start': String(t), 'X-Realtime': '1', 'X-Live': '0', 'X-Height': '360' }); e.stdout.on('data', c => { (tab.kept = tab.kept || []).push(c); if (!tab.hold) for (const x of tab.kept.splice(0)) r.write(x); }); return e.stdout.on('end', () => r.end());
    }
    const f = http.request(INNER + q.url, { method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); a.on('error', () => r.destroy()); });
    f.on('error', () => { if (r.headersSent) r.destroy(); else json(502, {}); }); r.on('close', () => f.destroy()); q.pipe(f);
  });
  await new Promise(r => front.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${front.address().port}`;
  let b = null;
  try {
    await begin();
    b = await startChrome(chrome, ['--autoplay-policy=no-user-gesture-required']);
    const screen = async (sk, id) => {
      const tab = await openTab(b, VEHICLE, { base });
      await tab.go('healthz');
      await tab.ev('fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: \'{"code":"DEV"}\' }).then(r => r.status)');
      await tab.go('index.html');
      await tab.ev("import('/app.js').then(() => Promise.all([import('/playback.js'), import('/core.js')])).then(([m, c]) => { window.pb = m; window.core = c; })");
      await tab.until('core.session.authed'); await wait(1500); // (its first page drawn: that puts any player away)
      tab.ev(`pb.openPlayer(${JSON.stringify(sk)}, ${JSON.stringify(id)}, true, true).catch(e => { window.why = String(e); })`).catch(() => {});
      if (!await tab.until('window.pb.player && window.pb.player.state === "playing"', 15000)) console.log('  not playing:', await tab.ev('JSON.stringify({ s: window.pb.player && window.pb.player.state, e: document.querySelector("#perror").textContent, why: window.why, at: location.hash, page: document.body.innerText.slice(0, 200) })'));
      return tab;
    };
    const look = (tab) => tab.ev('({ s: pb.player.state, t: pb.player.currentTime, lost: pb.player.lost || null, says: document.querySelector("#perror").hidden ? "" : document.querySelector("#perror-text").textContent })');
    const [slow, film, paused, held, weak] = await Promise.all([screen('netflix', 'film'), screen('netflix', 'film'), screen('netflix', 'film'), screen('test', 'x'), screen('netflix', 'film')]);
    const cars = await Promise.all([film, paused].map(t => t.ev('import("/phones.js").then(m => m.carId)')));
    // The next one opened over it: its own mark and the loading ring from the first moment, not the last one's mark and a Play
    // key; the file it plays in the details; and paused, the controls go as they do while it plays.
    {
      const face = () => slow.ev(`(() => { const $ = (i) => document.getElementById(i), n = $('p-mark'); return { sk: n.dataset.sk, mark: n.innerHTML, shown: !n.hidden, ring: !$('spinner').hidden, title: $('p-title').textContent, says: $('perror').hidden ? '' : $('perror-text').textContent, hid: $('controls').classList.contains('hide'), stats: $('p-stats').textContent }; })()`);
      const shot = async (n) => { if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, `start-${n}.png`), Buffer.from((await slow.s('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
      const nf = await face();
      slow.ev("pb.openPlayer('nuvio', 'movie|tt1', true, true).catch(e => { window.why = String(e); })").catch(() => {});
      await wait(700);
      const first = await face(); await shot('waiting');
      ok(nf.sk === 'netflix' && nf.shown && first.sk === 'nuvio' && first.shown && first.mark !== nf.mark && first.ring && !first.title, `a title that takes a while shows its own service’s mark and the loading ring at once (${first.sk}, ring ${first.ring})`);
      ok(await slow.until('pb.player && pb.player.state === "playing"', 15000) && !(await face()).ring, '…and the ring goes as it plays');
      await slow.ev("document.getElementById('p-stats-btn').click()"); await wait(700);
      const d = (await face()).stats; await shot('details');
      ok(/file +1080p · HEVC · 8\.2 Mb\/s\nversion +Finder 1080p · Mock Streams\n +Second\.Film\.2024\.1080p\.WEB-DL\n +5\.2 GB\n/.test(d), `the details say which file and version plays (${JSON.stringify(d.slice(0, 140))})`);
      await slow.ev('pb.player.pause()'); await wait(1500);
      const early = await face(); await wait(3200);
      ok(!early.hid && (await face()).hid, 'paused, the controls go after the same while as when it plays');
      slow.ev("pb.openPlayer('nuvio', 'movie|gone', true, true).catch(() => {})").catch(() => {});
      await wait(700); const wait2 = await face();
      await slow.until('!document.getElementById("perror").hidden', 8000);
      const no = await face();
      ok(wait2.ring && /None of your add-ons/.test(no.says) && !no.ring, `…one that isn’t found says so, with no ring left (${no.says})`);
      await slow.ev('pb.closePlayer()');
    }
    // A weak connection (2026-12-27): nothing arrives for a moment, and later the stream is cut. Each time it goes on with 4 s in hand.
    const its = tabOf(await weak.ev('import("/phones.js").then(m => m.carId)'));
    await weak.ev('(() => { const p = pb.player; window.went = []; p.addEventListener("state", () => { if (p.state === "playing") went.push(p._soundAhead()); }); })()');
    await wait(1500);
    its.hold = true;
    const dry = await weak.until('pb.player.state === "buffering"', 12000), why = await weak.ev('pb.player.stats.troubles.at(-1)');
    its.hold = false;
    await weak.until('went.length > 0', 12000);
    ok(dry && why[1] === 's' && why[2] === 'quiet', `nothing arriving for a moment is said to be that (${why.slice(1).join(' ')})`);
    its.kept = []; its.cut();
    await weak.until('went.length > 1', 20000);
    const went = await weak.ev('went');
    ok(went.length > 1 && went.every(n => n > 3.8), `…and it goes on with 4 s in hand after that, and after its connection is lost (${went.map(n => n.toFixed(1)).join(' s, ')} s)`);
    // The vehicle goes to sleep with it on: nothing in the page runs until well after the server has been away.
    await weak.ev('pb.player.stats.troubles.length = 0');
    const slept = Date.now(); await weak.s('Debugger.enable'); await weak.s('Debugger.pause');
    await paused.ev('pb.player.pause()');
    await wait(500);
    const was = await look(film), wasPaused = await look(paused);
    ok(was.s === 'playing' && was.t > 100 && wasPaused.s === 'paused', `a service’s title plays (${was.t.toFixed(1)} s), another is paused (${wasPaused.t.toFixed(1)} s)`);
    // The server stops: its streams end, its services' tabs are gone.
    away = true; for (const e of encs) e.kill(); for (const t of tabs.values()) t.open = false;
    server.kill(); await new Promise(r => server.once('close', r));
    await wait(16000);
    const out = await look(film), through = await look(held);
    ok(out.s === 'error' && out.says === 'Reconnecting…', `16 s later it says it is reconnecting (${out.s}, “${out.says}”)`);
    ok(through.s === 'playing' && !through.says, `…a video held ahead plays through it (${through.s})`);
    await begin(); away = false;
    const back = await film.until('pb.player.state === "playing"', 25000);
    const now = await look(film), tab = tabOf(cars[0]), at = tab.asked[tab.asked.length - 1];
    ok(back && !now.says && tab.opens.join() === '80012345', `the server back, the title is opened again in its service, once, and plays by itself (${now.s}; opened ${tab.opens.join() || 'nothing'})`);
    ok(at >= was.t - 1 && at < was.t + 8, `…from the second it stopped at (${was.t.toFixed(1)} s, then ${at.toFixed(1)} s)`);
    const nap = (Date.now() - slept) / 1000; await weak.s('Debugger.resume'); await weak.s('Debugger.disable');
    await wait(6000);
    const woke = await weak.until('pb.player.state === "playing"', 25000);
    await wait(1500); await weak.ev('pb.closePlayer()'); await wait(500);
    const told = its.told, rec = told && { ...told, kind: 'video', done: true }, segs = rec ? segments(rec) : [], asleep = segs.filter(x => x[0] === 'asleep'), wakeAt = rec ? rec.tl.findIndex(e => e[1] === 'i') : -1;
    ok(woke && asleep.length === 1 && Math.abs(asleep[0][1] - nap) < 3 && Math.abs(told.slept - nap) < 3, `a page that was asleep says so, and plays on once awake (${nap.toFixed(0)} s asleep; ${JSON.stringify(segs)})`);
    ok(wakeAt > 0 && !segs.slice(segs.findIndex(x => x[0] === 'asleep')).some(x => x[0] === 'stall') && !/reconnect/.test(verdict({ ...rec, reconnects: rec.troubles.filter(e => e[1] === 'r').length }).went), `…with none of it called a stall or a reconnection (${rec && troubleFacts(rec).map(f => f[1]).join()})`);
    const still = await look(paused), tab2 = tabOf(cars[1]);
    ok(still.s !== 'playing' && !tab2.opens.length, `the paused one stays as it was (${still.s})`);
    await paused.ev('pb.player.play()');
    const played = await paused.until('pb.player.state === "playing"', 25000), at2 = tab2.asked[tab2.asked.length - 1];
    ok(played && tab2.opens.join() === '80012345' && Math.abs(at2 - wasPaused.t) < 3, `…and goes on from its second when Play is pressed (${wasPaused.t.toFixed(1)} s, then ${at2 == null ? '-' : at2.toFixed(1)} s)`);
    // A page left open over an update (renew, public/playback.js): what is pressed on it loads the new page first, then plays.
    const stop = async () => { for (const e of encs) e.kill(); for (const t of tabs.values()) t.open = false; server.kill(); await new Promise(r => server.once('close', r)); };
    // (app.js first: the pages' files need one another, in the order it brings them in)
    const mods = "(async () => { const at = new URL('.', document.querySelector('script[src*=\"app.js\"]').src).href; await import(at + 'app.js'); const [p, c, n, h] = await Promise.all(['playback.js', 'core.js', 'netflix.js', 'phones.js'].map(f => import(at + f))); Object.assign(window, { pb: p, core: c, nf: n, car: h.carId }); return true; })()";
    const ready = async (tab, build) => { for (let i = 0; i < 80; i++) { try { if (await tab.ev(mods) && await tab.ev(`core.session.authed && core.myBuild().startsWith(${JSON.stringify(build)})`)) return true; } catch {} await wait(250); } return false; };
    const button = (tab, js) => tab.ev(`(() => { const b = document.createElement('button'); b.id = 'try-it'; b.style.cssText = 'position:fixed;left:40px;top:300px;width:200px;height:80px;z-index:99999'; b.onclick = () => { b.remove(); ${js}; }; document.body.append(b); })()`);
    const OLD = 'aaaaaa1', NEW = 'bbbbbb2', playing = 'window.pb && pb.player && pb.player.state === "playing"';
    // Awake again with its film still held: the picture catches up with the sound through what came due meanwhile (2027-01-01).
    const nod = await held.ev(`(async () => { const p = pb.player, s = p.stats, was = { d: s.dropped, u: s.unseen }; p.ranAt -= 20000; const end = performance.now() + 3000; while (performance.now() < end); await new Promise(r => setTimeout(r, 4000)); const n = s.drawn; await new Promise(r => setTimeout(r, 1000)); return { s: p.state, slept: s.slept, dropped: s.dropped - was.d, unseen: s.unseen - was.u, drawn: s.drawn - n }; })()`);
    ok(nod.s === 'playing' && nod.slept > 15 && nod.unseen > 20 && nod.dropped < 12 && nod.drawn > 10, `the pictures a waking page catches up through aren’t called dropped, and those after count again (${JSON.stringify(nod)})`);
    await Promise.all([film, paused, held].map(t => t.go('healthz')));
    await stop(); await begin(OLD);
    const page = async () => {
      const t = await openTab(b, VEHICLE, { base });
      await t.go('healthz');
      await t.ev('fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: \'{"code":"DEV"}\' }).then(r => r.status)');
      await t.go('index.html');
      if (!await ready(t, OLD)) throw new Error(`the old page didn’t load: ${await t.ev('JSON.stringify({ at: location.href, src: [...document.scripts].map(s => s.src), b: window.core && core.myBuild(), auth: window.core && core.session.authed, says: document.body.innerText.slice(0, 200) })')}`);
      await wait(1500);
      return { t, its: tabOf(await t.ev('car')) };
    };
    const [tapped, again, alone] = await Promise.all([page(), page(), page()]);
    again.t.ev("nf.playNetflix('80012345')").catch(() => {});
    if (!await again.t.until(playing, 15000)) console.log('  not playing:', await again.t.ev('JSON.stringify({ says: document.querySelector("#perror").textContent, toast: (document.querySelector("#toast") || {}).textContent, s: pb.player && pb.player.state })'), again.its);
    await wait(2000);
    await again.t.ev('pb.player.pause()');
    const was2 = await again.t.ev('pb.player.currentTime');
    await stop(); await begin(NEW);
    const stale = await Promise.all([tapped, again, alone].map(x => x.t.until('core.isStale()', 15000)));
    ok(stale.every(Boolean), `a page left open over an update knows it is older than the server (${stale.join(', ')})`);
    for (const x of [tapped, again, alone]) x.its.opens.length = 0;
    // (One after another: Netflix plays on one screen of a person's at a time, and the next would be asked about it.)
    const done = async (t) => { await t.ev('pb.closePlayer()'); await t.go('healthz'); await wait(500); };
    const asks = (t) => t.ev('document.querySelector("#sheet").hidden ? "" : document.querySelector("#sheet").innerText');
    await again.t.ev('pb.player.dispatchEvent(new CustomEvent("state", { detail: { state: "error", error: "Open Netflix and start something first." } }))');
    await again.t.until('!document.querySelector("#perror").hidden'); await again.t.press('#perror-retry', { stay: true });
    const fresh2 = await ready(again.t, NEW), plays2 = await again.t.until(playing, 15000), at3 = again.its.asked[again.its.asked.length - 1];
    ok(fresh2 && plays2 && again.its.opens.join() === '80012345' && Math.abs(at3 - was2) < 3, `…Try again on it: the new page loads and plays on from the same second (new page ${fresh2}, plays ${plays2}; opened ${again.its.opens.join() || 'nothing'}; ${was2.toFixed(1)} s, then ${at3.toFixed(1)} s) ${await asks(again.t)}`);
    await done(again.t);
    await button(tapped.t, "nf.playNetflix('80055555')"); await tapped.t.press('#try-it', { stay: true });
    const fresh1 = await ready(tapped.t, NEW), plays1 = await tapped.t.until(playing, 15000);
    ok(fresh1 && plays1 && tapped.its.opens.join() === '80055555', `…a title pressed on it: the same, opened once (new page ${fresh1}, plays ${plays1}; opened ${tapped.its.opens.join() || 'nothing'}) ${await asks(tapped.t)}`);
    await done(tapped.t);
    alone.t.ev("nf.playNetflix('80066666')").catch(() => {});
    const plays3 = await alone.t.until(playing, 15000), kept = await alone.t.ev('core.myBuild()');
    ok(plays3 && kept.startsWith(OLD), `…one that starts by itself plays in the page as it is (${kept}) ${await asks(alone.t)}`);
    const errors = [film, paused, held, weak, tapped.t, again.t, alone.t].flatMap(t => t.errors);
    ok(!errors.length, `no script errors (${errors.join('; ') || 'none'})`);
  } finally {
    if (b) await b.cleanup();
    for (const e of encs) e.kill();
    front.closeAllConnections(); front.close();
    if (server && server.exitCode == null) { server.kill(); await new Promise(r => server.once('close', r)); }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}
if (failed) { console.error(`pickup: ${failed} failed`); process.exit(1); }
console.log('pickup: all good');
process.exit(0);
