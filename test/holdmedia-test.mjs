// Settings → Playback → Hold vehicle media, and the record of what the vehicle's media controls sent (public/util.js,
// lib/medialog.js): in a real Chrome (skipped without one) with the built-in test stream playing. A press is TesFlix's own
// handler called, as the browser calls it, and what Chrome does at a stop (it pauses the silence) is done after it.
// Usage: node test/holdmedia-test.mjs   (part of npm test)     SHOTS=<folder>: pictures of the setting and the record.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DESK, PHONE, VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-holdmedia-')), PORT = 18104, BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { CONFIG_DIR: dir, PORT: String(PORT), ACCESS_CODE: 'DEV', UPDATE_CHECK: '0', YTDLP_AUTOUPDATE: '0', PUBLIC_URL: '', TEST_SOURCE: '1', ALLOWED_USERS: 'boss@example.com', SPOTIFY: '0', NETFLIX: '0', PRIMEVIDEO: '0', APPLETV: '0', PLEX_URL: 'http://127.0.0.1:9' });
await import('../server.js');
const medialog = await import('../lib/medialog.js'), { startSession } = await import('../lib/auth.js');
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/healthz`)).status) break; } catch {} await wait(100); }

medialog.note('owner', 'scr-a', { build: 'b<1>', list: [{ what: 'stop<script>', was: 'paused', did: 'played', ago: 500, touch: '<b>' }, { what: '' }, null] });
const first = medialog.recent();
ok(first.length === 1 && first[0].what === 'stopscript' && first[0].build === 'b1' && first[0].hold === true && !('touch' in first[0]) && !JSON.stringify(first).includes('scr-a'), 'the record keeps plain words, and no screen’s own id');
medialog.note('owner', 'scr-a', { list: 'x' }); medialog.note('owner', '', null);
for (let i = 0; i < 12; i++) medialog.note('owner', 'scr-a', { list: Array.from({ length: 90 }, () => ({ what: 'pause' })) });
ok(medialog.recent().length === 400, 'the last 400 are kept');
ok((await fetch(`${BASE}/api/media-log`, { method: 'POST' })).status === 401, 'nobody writes to it without signing in');

const chrome = findChrome(), ff = !spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version']).error;
if (!chrome || !ff) console.log(`(no ${chrome ? 'ffmpeg' : 'Chrome'} here: the page was not tried)`);
else {
  let cookie = '';
  startSession({ get: () => '' }, { cookie: (n, v) => { cookie = `${n}=${v}`; } }, 'boss@example.com', { ident: { provider: 'plex', id: 'uuid-boss', email: 'boss@example.com', username: 'boss' } });
  const shots = process.env.SHOTS, br = await startChrome(chrome, ['--autoplay-policy=no-user-gesture-required']);
  const tab = async (d) => { const t = await openTab(br, d, { base: BASE, shots }); await t.s('Network.setCookie', { name: cookie.split('=')[0], value: cookie.slice(cookie.indexOf('=') + 1), url: BASE }); return t; };
  const shot = async (t, name) => { if (shots) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await t.s('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
  try {
    const t = await tab(VEHICLE);
    await t.s('Page.addScriptToEvaluateOnNewDocument', { source: 'window.acts={};const was=navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);navigator.mediaSession.setActionHandler=(n,f)=>{acts[n]=f;was(n,f);};' });
    await t.go(''); await t.until('!!document.querySelector("#dock a")', 10000); await wait(500);
    await t.ev('(async()=>{const u=performance.getEntriesByType("resource").map(x=>x.name).find(x=>/\\/playback\\.js$/.test(x));window.pb=await import(u);const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="Not now"&&x.offsetParent);if(b)b.click();})()');
    await t.ev('location.hash="#/play/test/test"');
    const playing = () => t.until('pb.player&&pb.player.state==="playing"', 15000), paused = () => t.ev('pb.player.paused'), silent = () => t.ev('document.querySelector("body > audio").paused');
    const press = (n) => t.ev(`acts[${JSON.stringify(n)}]({action:${JSON.stringify(n)}})`), taken = () => t.ev('document.querySelector("body > audio").pause()');
    const started = await playing(); await wait(300); ok(started && !(await silent()), `the test stream plays, with the silence (${await t.ev('pb.player.state+" "+(pb.player.error&&pb.player.error.message||document.getElementById("perror").innerText)')})`);

    await press('pause'); await wait(500); ok(await paused(), 'held: a pause pauses');
    await press('stop'); await taken(); await wait(900); ok(await playing() && !(await silent()), 'held: a stop while paused plays, and the silence goes on (as before)');
    await taken(); await wait(900); ok(await paused() && !(await silent()), 'held: the sound taken from outside pauses, and the silence goes on');
    await wait(1000);

    await t.ev('localStorage.setItem("tesflix.holdMedia","false")');
    await t.ev('pb.player.play()'); await playing();
    // (the vehicle of 2026-12-31: `pause` for every press, and nothing stops the silence but TesFlix)
    await press('pause'); await wait(500); const soon = await silent(); await wait(1000); ok(!soon && await paused() && await silent(), 'not held: a pause stops the silence with it, a moment on');
    await press('pause'); await wait(4000); ok(await paused() && await silent(), '…another press leaves it so');
    await t.ev('document.getElementById("p-play").click()'); await playing(); await wait(500); ok(await playing() && !(await silent()), '…and Play on the screen begins it anew, for the vehicle to take the page as its source again');
    await t.ev('pb.player.pause()'); await wait(300); await t.ev('pb.player.play()'); await playing(); await wait(1500); ok(!(await silent()), '…a pause that only passes leaves it on');
    await press('stop'); await taken(); await wait(900); ok(await paused() && await silent(), 'not held: a stop pauses, and the silence stays stopped');
    await press('stop'); await press('pause'); await wait(5000); ok(await paused() && await silent(), 'not held: more of them, and it stays so');
    await t.ev('document.getElementById("p-play").click()'); await playing(); await wait(500); ok(await playing() && !(await silent()), 'not held: Play on the screen plays, and the silence with it');
    await taken(); await wait(900); ok(await paused() && await silent(), 'not held: the sound taken from outside pauses and is not taken back');
    await press('play'); await wait(700); ok(await playing() && !(await silent()), 'not held: a play still plays');
    await press('stop'); await taken(); await wait(700); await t.ev('localStorage.setItem("tesflix.holdMedia","true")'); await wait(1600);
    ok(await paused() && !(await silent()), 'turned on again while paused: held again, still paused');

    // Another source started during a pause, as the vehicle sent it on 2027-01-01: its window shorter, then one `pause`.
    {
      const [W, H] = await t.ev('[innerWidth,innerHeight]'), size = async (h) => { await t.s('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 1, mobile: false }); await wait(300); };
      const says = () => t.ev('document.getElementById("toast").hidden?"":document.getElementById("toast").textContent'), onScreen = () => t.ev('document.getElementById("p-play").click()');
      await onScreen(); await playing(); await press('pause'); await wait(500); await press('pause');
      ok(await playing() && !(await says()), 'held: nothing else used since the pause, one press resumes');
      await press('pause'); await wait(500); await size(H - 33); await press('pause'); await wait(1200);
      const asks = await says(); await shot(t, 'press-again');
      ok(await paused() && asks === 'Press again to resume' && !(await silent()), `another source started: the video stays paused, and a second press is asked for (${asks})`);
      await press('pause'); ok(await playing() && !(await says()) && !(await silent()), '…the second press resumes, and the words go');
      await press('pause'); await wait(500); await press('pause');
      ok(await playing(), 'paused again with the window still short: one press resumes');
      await press('pause'); await wait(300); await size(H); await size(H - 33); await press('pause'); await wait(50); await press('pause'); await wait(600);
      ok(await paused(), 'two signals at once count as one');
      await onScreen(); await playing(); await wait(150); const off = await silent(); await wait(1200);
      ok(off && !(await silent()) && await playing() && !(await says()), 'Play on the screen meanwhile begins the silence anew, for the wheel to come back');
      await press('pause'); await wait(300); await size(H); await size(H - 33); await press('pause'); await wait(9000); const before = await silent(); await wait(2500);
      ok(!before && await paused() && await silent(), 'no second press in ten seconds: the silence is let go, and stays so');
      await onScreen(); await playing(); await wait(500); ok(await playing() && !(await silent()), '…until Play on the screen');
      await press('pause'); await wait(300); await size(H); await size(H - 33); await size(H); await press('pause'); await wait(500);
      ok(await playing(), 'back on TesFlix in full before the press: one is enough');
      await press('pause'); await wait(300); await t.ev('dispatchEvent(new Event("blur"))'); await t.ev('dispatchEvent(new Event("focus"))'); await press('pause'); await wait(300);
      ok(await playing(), '…and so with the focus gone and back');
      await press('pause'); await wait(300); ok(await paused(), '(paused for what follows)');
    }

    // Ended with nothing to follow: let go, as closing it does. With a next episode counted to, held.
    {
      const end = async () => { await t.ev('pb.player.seek(pb.player.duration-2)'); await t.until('pb.player&&pb.player.state==="ended"', 20000); await wait(700); };
      await t.ev('document.getElementById("p-play").click()'); await playing(); await end();
      const gone = await silent(); await press('pause'); await wait(1500);
      ok(gone && await silent() && await t.ev('pb.player.state') === 'ended', 'a video over with nothing to follow: the silence is let go, and a press starts nothing');
      await t.ev('document.getElementById("p-play").click()'); await playing(); await wait(400); ok(!(await silent()), '…Play on the screen plays it again, and holds');
      await t.ev('localStorage.setItem("tesflix.autoNext","true");pb.current.nextEp={id:"x",title:"Next one"}'); await end();
      const held = !(await silent()); await t.ev('pb.current.nextDismissed=true;document.getElementById("un-cancel")&&document.getElementById("un-cancel").click();pb.current.nextEp=null');
      ok(held, 'a video over with the next episode counted to: still held');
      await t.ev('document.getElementById("p-play").click()'); await playing(); await t.ev('pb.player.pause()'); await wait(500); const was = await silent();
      await t.ev('(async()=>{const u=performance.getEntriesByType("resource").map(x=>x.name).find(x=>/\\/music\\.js$/.test(x));(await import(u)).nextTrack(true);})()'); await wait(1300);
      ok(!was && await silent(), 'the last song over with nothing to follow: let go too');
      await t.ev('document.getElementById("p-play").click()'); await playing(); await t.ev('pb.player.pause()'); await wait(300);
    }

    // What may tell another source chosen from a press: the page's focus and size around it, and when it was last touched.
    const [W, H] = await t.ev('[innerWidth,innerHeight]'), size = (h) => t.s('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 1, mobile: false });
    await t.ev('dispatchEvent(new PointerEvent("pointerdown"));dispatchEvent(new Event("blur"))'); await size(H - 200); await wait(1100);
    await press('pause'); await taken(); await wait(900); await t.ev('dispatchEvent(new Event("focus"))'); await size(H);

    await wait(1800);
    const all = medialog.recent().filter(x => x.build !== 'b1').slice(-14), whats = all.map(x => x.what), at = whats.lastIndexOf('focus lost');
    ok(at >= 0 && whats[at + 1] === `size ${W}x${H - 200}` && whats.indexOf('pause', at) > at + 1 && whats.indexOf('silence paused', at) > at && whats.indexOf('focus back', at) > at && whats.includes(`size ${W}x${H}`), `the page’s focus, its size and the silence are in the record around a press (${whats.slice(at).join(', ')})`);
    const touch = all.slice(at).find(x => x.what === 'pause').touch;
    ok(touch >= 1 && touch <= 3, `…and how long since the page was touched (${touch} s)`);
    const got = medialog.recent().filter(x => x.build !== 'b1' && x.did), says = (what, did, hold) => got.some(x => x.what === what && x.did === did && x.hold === hold);
    ok(says('pause', 'paused', true) && says('stop', 'played', true) && says('stop', 'nothing', false) && says('silence stopped from outside', 'paused, left it stopped', false) && got.every((x, i) => !i || x.at >= got[i - 1].at), `each is in the record, in order, with what was done (${got.length})`);
    ok(!t.errors.length, `no errors on the page${t.errors.length ? ` (${t.errors.join('; ')})` : ''}`);
    await t.ev('location.hash="#/"');

    for (const d of [VEHICLE, PHONE]) {
      const s = d === VEHICLE ? t : await tab(d);
      if (s !== t) { await s.go(''); await s.until('!!document.querySelector("#dock a")', 10000); }
      await s.ev('location.hash="#/settings/playback"'); await s.until('!!document.querySelector("[data-pref=holdMedia]")', 8000); await wait(400);
      await s.ev('document.querySelector("[data-pref=holdMedia]").click()');
      ok((await s.ev('localStorage.getItem("tesflix.holdMedia")+","+(document.documentElement.scrollWidth>innerWidth)')) === 'false,false', `${d.id}: the switch turns it off`);
      await s.ev('document.querySelector("[data-pref=holdMedia]").scrollIntoView({block:"center"})'); await wait(300); await shot(s, `setting-${d.id}`);
    }
    const a = await tab(DESK);
    await a.go('admin#sessions'); await a.until('!!document.querySelector("#sessions-in [data-tl]")', 15000);
    let told = ''; // (the phone had a visit too: the one with the presses is the vehicle's)
    for (const id of await a.ev('[...document.querySelectorAll("#sessions-in [data-tl]")].map(b=>b.dataset.tl)')) {
      await a.ev(`document.querySelector('[data-tl="${id}"]').click()`); await a.until(`!!document.querySelector('tr[data-tlrow="${id}"] .tl-list')`, 8000); await wait(200);
      told = await a.ev(`document.querySelector('tr[data-tlrow="${id}"]').innerText`); if (/media controls: /.test(told)) break;
    }
    ok((told.match(/Vehicle’s media controls: /g) || []).length >= 5 && /last touched \d+ s before/.test(told), `the visit’s Timeline on the admin page lists them (${(told.match(/Vehicle’s media controls: [^\n]*/) || [''])[0]})`);
    await wait(300); await shot(a, 'admin');
    ok(!a.errors.length, `no errors on the admin page${a.errors.length ? ` (${a.errors.join('; ')})` : ''}`);
  } finally { await br.cleanup(); }
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
