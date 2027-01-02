// Fill (public/fill.js): the picture made larger until no black bar is left. How much larger, and which bars a file has in
// its picture; then in a real Chrome (skipped without one), with the built-in test stream: the button, a double tap in the
// middle, the sides still skipping, and a wide film stored with bars. Usage: node test/fill-test.mjs   (part of npm test)
// SHOTS=<folder> keeps the pictures.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PHONE, VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-fill-')), PORT = 18103, BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { CONFIG_DIR: dir, PORT: String(PORT), ACCESS_CODE: 'DEV', UPDATE_CHECK: '0', YTDLP_AUTOUPDATE: '0', PUBLIC_URL: '', TEST_SOURCE: '1', ALLOWED_USERS: 'boss@example.com', SPOTIFY: '0' });
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
const chrome = findChrome(), ff = !spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version']).error;
if (!chrome || !ff) { console.log(`skip: no ${chrome ? 'ffmpeg' : 'Chrome'} here`); process.exit(0); }
await import('../server.js');
const { startSession } = await import('../lib/auth.js');
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/healthz`)).status) break; } catch {} await wait(100); }
let cookie = '';
startSession({ get: () => '' }, { cookie: (n, v) => { cookie = `${n}=${v}`; } }, 'boss@example.com', { ident: { provider: 'plex', id: 'uuid-boss', email: 'boss@example.com', username: 'boss' } });
const shots = process.env.SHOTS, br = await startChrome(chrome, ['--autoplay-policy=no-user-gesture-required']);
if (shots) fs.mkdirSync(shots, { recursive: true });
// (the stream's pictures as a film's would be: bars of `barY` of the height painted in, a dark scene, or as they come)
const PAINT = `window.barY=0;window.dark=false;const was=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(f,...a){was.call(this,f,...a);
  if(this.canvas.id==='screen'&&f instanceof VideoFrame){const c=this.canvas;this.fillStyle='#060606';if(barY){this.fillRect(0,0,c.width,c.height*barY);this.fillRect(0,c.height*(1-barY),c.width,c.height);}if(dark)this.fillRect(0,0,c.width,c.height*.7);}};`;
async function open(d) {
  const t = await openTab(br, d, { base: BASE, shots });
  await t.s('Network.setCookie', { name: cookie.split('=')[0], value: cookie.slice(cookie.indexOf('=') + 1), url: BASE });
  await t.s('Page.addScriptToEvaluateOnNewDocument', { source: PAINT });
  await t.go(''); await t.until('!!document.querySelector("#dock a")', 10000); await wait(400);
  await t.ev('(async()=>{const at=(n)=>performance.getEntriesByType("resource").map(x=>x.name).find(x=>x.endsWith("/"+n));window.pb=await import(at("playback.js"));window.fl=await import(at("fill.js"));[...document.querySelectorAll("button")].filter(x=>/not now|skip|got it/i.test(x.textContent)).forEach(x=>x.click())})()');
  await t.ev('location.hash="#/play/test/test"');
  await t.until('(()=>{const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="Play here"&&x.offsetWidth);if(b)b.click();return !!b||(pb.player&&pb.player.state==="playing")})()', 8000);
  ok(await t.until('pb.player&&pb.player.state==="playing"', 15000), `${d.id}: the test stream plays`);
  return t;
}
const shot = async (t, name) => { if (shots) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await t.s('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
// Black left at the edges of the window, by what is really on it.
const scale = (t) => t.ev('Number(document.getElementById("screen").dataset.fill)||1');
const near = (a, b) => Math.abs(a - b) < 0.02;
try {
  const t = await open(VEHICLE);
  const size = async (w, h) => { await t.s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await wait(450); };
  const tap = async (x, y) => { await t.s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await t.s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const twice = async (x, y) => { await tap(x, y); await wait(110); await tap(x, y); };
  const shown = () => t.ev('!document.getElementById("controls").classList.contains("hide")'), show = (on) => t.ev(`pb.${on ? 'showControls' : 'hideControls'}()`);

  const u = await t.ev(`(()=>{const S=fl.fillScale,pic=(f)=>{const d=new Uint8ClampedArray(160*90*4);for(let y=0;y<90;y++)for(let x=0;x<160;x++){const v=f(x,y);d.set([v,v,v,255],(y*160+x)*4);}return fl.barsIn(d,160,90);};
    const late=fl.barKeeper(),keep=fl.barKeeper(),wide=pic((x,y)=>y>=11&&y<79?120:8);for(let i=0;i<3;i++)keep.see(wide);const three=keep.bars();keep.see(pic((x,y)=>(y>=11&&y<79)||(y>=82&&y<86&&x>50&&x<110)?120:8));
    const few=fl.barKeeper();few.see(wide);for(let i=0;i<4;i++)late.see(pic(()=>120));const early=late.bars();for(let i=0;i<12;i++)late.see(wide);
    return {same:S(1600,900,1920,1080),wide:S(1600,900,1920,804),tall:S(1200,900,1920,1080),most:S(1600,900,600,1400),none:S(0,0,1,1),bars:S(1600,900,1920,1080,{x:0,y:.1277}),pic:wide,dark:pic((x,y)=>x>40&&x<70&&y>30&&y<80?120:5),black:pic(()=>8),box:pic((x,y)=>x>=20&&x<140?120:8),three,after:keep.bars(),few:few.bars(),early,late:late.bars(),tapped:few.bars(1)};})()`);
  ok(u.same === 1 && near(u.wide, 1.343) && near(u.tall, 1.333) && u.most === 2.4 && u.none === 1, 'how much larger: nothing to do, a wide film, a window less wide than the picture, never past 2.4 times');
  ok(near(u.bars, 1.343), '…and a wide film stored with its bars, as much as one without');
  ok(u.pic.sure && u.pic.y === 11 && u.pic.x === 0 && u.box.sure && u.box.x === 20, 'bars above and below, and at the sides, are seen');
  ok(!u.dark.sure && u.black === null, 'a dark scene is not taken for bars');
  ok(u.few.y === 0 && u.tapped.y > 0.12 && u.three.y > 0.12, 'seen three times before the picture moves by itself, once after a tap');
  ok(u.after.y < 0.06, 'subtitles in a bar are picture from then on: they are not cut');

  ok(u.early.y === 0 && u.late.y > 0.12, 'an opening over the whole picture is forgotten a minute into a wide film');

  // The window beside the vehicle's map: less wide than the picture.
  await size(1131, 856); await show(true); await wait(200); await shot(t, 'whole');
  ok(await t.ev('!document.getElementById("p-fill").hidden') && await scale(t) === 1, 'the button is there, and the picture is whole');
  ok(await t.ev('(()=>{const a=document.querySelector(".p-tools").getBoundingClientRect(),b=document.getElementById("p-back").getBoundingClientRect();return a.left>b.right&&a.right<=innerWidth})()'), 'the tools still fit beside close');
  await t.ev('document.getElementById("p-fill").click()'); await wait(450); await shot(t, 'filled');
  const r = await t.ev('(()=>{const r=document.getElementById("screen").getBoundingClientRect();return [r.height*9/16>0,document.getElementById("p-fill").getAttribute("aria-pressed")]})()');
  ok(near(await scale(t), (856 / 9) / (1131 / 16)) && r[1] === 'true', `a press fills the window (${await scale(t)})`);
  const mid = await t.ev('(()=>{const r=document.getElementById("p-play").getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()'); // (on Play: the first tap brings it up under the finger)
  await show(false); await wait(300); await twice(...mid); await wait(500);
  ok(await scale(t) === 1 && !(await t.ev('pb.player.paused')) && !(await shown()), 'a double tap in the middle with the controls hidden: the whole picture, still playing, the controls still hidden');
  await show(true); await wait(200); await twice(565, 250); await wait(500);
  ok(await scale(t) > 1.3 && await shown(), '…with them shown: filled again, and they stay');
  await show(false); await wait(300); const at = await t.ev('pb.player.currentTime'); await twice(930, 430); await wait(200); await shot(t, 'skip-filled'); await wait(1400); await t.until('pb.player.state==="playing"', 8000);
  ok(await t.ev('pb.player.currentTime') - at > 8 && await scale(t) > 1.3, 'a double tap at the side still skips, by the thirds of the window');
  await show(false); await wait(300); await tap(...mid); await wait(600); ok(await shown() && await scale(t) > 1.3, 'one tap only shows the controls'); await tap(...mid); await wait(400);
  ok(await t.ev('pb.player.paused'), `…and a later one on Play pauses (${await t.ev('pb.player.state')})`); await t.ev('pb.player.play()');

  // The same shape as the picture: nothing to fill until the film brings bars of its own.
  await size(1280, 720); ok(await scale(t) === 1, 'a window of the picture’s own shape: nothing is cut');
  await t.ev('barY=.1277;pb.current.id="wide"'); await wait(4200); await shot(t, 'bars-filled');
  ok(near(await scale(t), 1.38), `a wide film with bars in the picture is filled by itself (${await scale(t)})`);
  await t.ev('dark=true'); await wait(5200); await t.ev('dark=false'); ok(await scale(t) > 1.3, 'a dark scene changes nothing');
  await t.ev('barY=0'); await wait(6500); ok(await scale(t) === 1, 'a scene that uses the whole picture is shown whole');
  await t.ev('barY=.1277'); await wait(5500); ok(await scale(t) === 1, '…and the film stays so');
  const ms = await t.ev('(async()=>{const c=document.getElementById("screen"),s=Object.assign(document.createElement("canvas"),{width:160,height:90}).getContext("2d",{alpha:false,willReadFrequently:false});let most=0;for(let i=0;i<12;i++){await new Promise(r=>setTimeout(r,60));const a=performance.now();s.drawImage(c,0,0,160,90);fl.barsIn(s.getImageData(0,0,160,90).data,160,90);most=Math.max(most,i?performance.now()-a:0);}return most})()');
  console.log(`     (one look for bars took ${ms.toFixed(1)} ms at most)`);
  // Kept for the next time.
  await t.ev('location.hash="#/"'); await wait(600); await size(1131, 856); await t.ev('location.hash="#/play/test/test"'); await t.until('pb.player&&pb.player.state==="playing"', 15000); await wait(500);
  ok(await scale(t) > 1.3, 'the next video opens filled');
  ok(!t.errors.length, `no errors on the page${t.errors.length ? ` (${t.errors.join('; ')})` : ''}`);

  // A tablet watching along, at Watch: its own Fill, and the vehicle's picture is left as it is.
  await t.ev('localStorage.setItem("tesflix.fill","false");dispatchEvent(new Event("resize"))'); await wait(400);
  const car = await t.ev('JSON.parse(localStorage.getItem("tesflix.carId"))');
  const made = await (await fetch(`${BASE}/api/car/watch-code`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie, 'x-tc-car': car }, body: JSON.stringify({ car, level: 'watch' }) })).json();
  const w = await openTab(br, { ...VEHICLE, id: 'tablet', width: 1024, height: 768 }, { base: BASE, shots, incognito: true });
  await w.go(`watch.html#c=${made.code}`); await w.until('!document.getElementById("join-now").hidden', 8000); await wait(400); await w.press('#join-go');
  const joined = await w.until('!document.getElementById("wv").hidden&&!document.getElementById("wv-fill").hidden&&document.getElementById("wv-screen").width>600', 15000); await wait(1500);
  const way = () => w.ev('Number(document.getElementById("wv-screen").dataset.fill)||1');
  await w.ev('document.getElementById("wv-fill").click()'); await wait(500); await shot(w, 'watch'); const filledW = await way();
  ok(joined && near(filledW, 4 / 3) && await scale(t) === 1, `a tablet watching along fills its own screen (${filledW}), not the vehicle's`);
  await w.ev('document.querySelector("#wv").click()'); await wait(300); await w.press('', { point: { x: 512, y: 200 } }); await wait(110); await w.press('', { point: { x: 512, y: 200 } }); await wait(500);
  ok(await way() === 1, '…and a double tap in the middle shows it whole');
  ok(!w.errors.length, `no errors on the tablet${w.errors.length ? ` (${w.errors.join('; ')})` : ''}`);

  const p = await open(PHONE); await wait(300);
  await p.ev('localStorage.setItem("tesflix.fill","false");dispatchEvent(new Event("resize"));barY=.1277'); await wait(400); await p.ev('document.getElementById("p-fill").click()'); await wait(700); await shot(p, 'phone');
  ok(await scale(p) > 1.3 && await p.ev('getComputedStyle(document.getElementById("screen")).clipPath.startsWith("inset")'), 'an upright phone: filled within the picture’s own place');
  ok(!p.errors.length, `no errors on the phone${p.errors.length ? ` (${p.errors.join('; ')})` : ''}`);
} finally { await br.cleanup(); }
for (const f of ['playback.js', 'follow.js', 'watch.js']) {
  const s = fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
  ok(/wireFill\(/.test(s) && /mid: \{ can: [^\n]*go: \(\) => fill\.toggle\(\) \}/.test(s) && /fill\.draw\(\)/.test(s), `${f}: has Fill, by its button and a double tap in the middle`);
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
