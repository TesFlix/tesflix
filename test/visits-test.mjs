// Visits (lib/visits.js): who was here, from when to when, kept over a restart and short absences; and as the admin page
// shows them, in Live and over the sessions played in them (a real Chrome, skipped without one). And what the admin page
// lists for a week's or a day's failures (its Problems view).
// Usage: node test/visits-test.mjs   (part of npm test)     SHOTS=<folder>: pictures of both views.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DESK, VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';

const plexSaid = [], plexStand = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/:/timeline') plexSaid.push(u.searchParams.get('ratingKey'), u.searchParams.get('state'), u.searchParams.get('time'));
  res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ MediaContainer: { machineIdentifier: 'stand-in', Directory: [] } }));
});
await new Promise(r => plexStand.listen(0, '127.0.0.1', r)); const plexPort = plexStand.address().port;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-visits-')), PORT = 18198, BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { CONFIG_DIR: dir, PORT: String(PORT), ACCESS_CODE: 'DEV', UPDATE_CHECK: '0', YTDLP_AUTOUPDATE: '0', PUBLIC_URL: '', TEST_SOURCE: '1', ALLOWED_USERS: 'boss@example.com', SPOTIFY: '0', NETFLIX: '0', PRIMEVIDEO: '0', APPLETV: '0', PLEX_URL: `http://127.0.0.1:${plexPort}` });
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
const MIN = 60e3, now = Date.now(), CAR = 'screen-aaaa-0001', car = CAR.slice(0, 12), NIGHT = 'screen-night';
// Kept from before this server started: a visit it stopped during (two minutes ago), and one from yesterday.
fs.writeFileSync(path.join(dir, 'tesflix.json'), JSON.stringify({ plex: { token: 'tok', user: 'boss' } }));
fs.writeFileSync(path.join(dir, 'visits.json'), JSON.stringify({ list: [{ id: 'yester', who: 'owner', car, start: now - 1500 * MIN, end: now - 1425 * MIN }, { id: 'before', who: 'owner', car, start: now - 45 * MIN, end: now - 2 * MIN },
  { id: 'evening', who: 'owner', car: NIGHT, start: now - 3000 * MIN, end: now - 2985 * MIN }, { id: 'morning', who: 'owner', car: NIGHT, start: now - 2600 * MIN, end: now - 2585 * MIN }] }));
const video = (sid, title, start, mins, more = {}) => ({ sid, who: 'owner', car, kind: 'video', svc: 'youtube', title, sub: 'A channel', start, end: start + mins * MIN, secs: mins * 60, done: true, drawn: 1000, dropped: 0, over: 0, stalls: 0, reconnects: 0, songs: 0, errors: 0, tl: [[0, 'p']], waitLooked: true, ...more });
fs.writeFileSync(path.join(dir, 'sessions.json'), JSON.stringify({ list: [video('s0', 'Long before visits', now - 4000 * MIN, 30), video('s1', 'Harbor Lights', now - 1499 * MIN, 20), video('s2', 'Paper Boats', now - 1470 * MIN, 30, { reconnects: 2 }), video('s3', 'The Long Road', now - 40 * MIN, 25),
  // Left open while the screen slept: ten minutes in the evening, and nine more in the morning from a minute before it was heard from.
  video('s4', 'Night Train', now - 2999 * MIN, 408, { car: NIGHT, slept: 23280, tl: [[0, 'p'], [600, 'i'], [398 * 60, 'p'], [407 * 60, 'z']] })] }));
const visits = await import('../lib/visits.js');

const scr = (id, who = { role: 'owner' }) => ({ id, who, state: {} }), friend = { role: 'friend', uid: 42 };
visits.look([scr('other-screen-1', friend), scr('nobody', null)], now);
visits.look([scr('other-screen-1', friend)], now + 20e3);
ok(visits.list().length === 5 && visits.list()[0].who === 'friend:42' && visits.list()[0].end - visits.list()[0].start === 20e3, 'a screen that opens begins a visit, which goes on while it is there; one nobody is signed in on has none');
visits.look([scr('other-screen-1', friend)], now + 5 * MIN);
ok(visits.list().length === 5, 'gone less than five minutes: the same visit');
visits.look([scr('other-screen-1', friend)], now + 11 * MIN);
ok(visits.list().length === 6 && visits.current('friend:42', 'other-screen-1', now + 12 * MIN).start === now + 11 * MIN && visits.current('friend:42', 'other-screen-1', now + 20 * MIN) === null, 'gone longer: the next is a new one, and then it is over');
visits.look([scr('other-screen-1')], now + 11 * MIN + 1e3);
ok(visits.list().length === 7, 'another person on the same screen is another visit');
ok(visits.of({ who: 'owner', car, start: now - 1470 * MIN }).id === 'yester' && visits.of({ who: 'owner', car: '', start: now - 1470 * MIN }).id === 'yester' && !visits.of({ who: 'owner', car, start: now - 4000 * MIN }) && !visits.of({ who: 'friend:42', car, start: now - 1470 * MIN }), 'a session belongs to the visit it began in, of the same person and screen');
{
  const sessions = await import('../lib/sessions.js'), by = (sid) => sessions.list().find(s => s.sid === sid), across = (sid) => visits.across(by(sid), sessions.played(by(sid)));
  const night = across('s4');
  ok(night.map(v => `${v.id} ${v.secs}`).join() === 'evening 600,morning 540' && night[1].at === now - 2601 * MIN && night[1].end === now - 2592 * MIN, `one left open through a sleep is counted in each visit for what played in it (${night.map(v => `${v.id} ${v.secs} s`).join(', ')})`);
  ok(across('s2').map(v => `${v.id} ${v.secs}`).join() === 'yester 1800' && !across('s0').length, '…one played in one visit, in that one; one from before visits were kept, in none');
}
visits.flush();
const disk = JSON.parse(fs.readFileSync(path.join(dir, 'visits.json'), 'utf8')).list;
ok(disk.length === 7 && Object.keys(disk[0]).sort().join() === 'car,end,id,start,who', 'they are written out, with no name or title');
visits.look([{ ...scr('screen-quiet-1', friend), heard: now + 11 * MIN }], now + 11 * MIN); visits.look([{ ...scr('screen-quiet-1', friend), heard: now + 11 * MIN }], now + 15 * MIN);
ok(visits.current('friend:42', 'screen-quiet-1', now + 12 * MIN).end === now + 11 * MIN, 'a screen not heard from isn’t here, its connection open or not');
// (the made-up ones go again: the page below is read with the kept ones only)
for (const v of visits.list()) if (!['yester', 'before', 'evening', 'morning'].includes(v.id)) { v.start = v.end = now - 50 * 864e5; }

await import('../server.js');
const { startSession } = await import('../lib/auth.js');
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/healthz`)).status) break; } catch {} await wait(100); }
const chrome = findChrome();
if (!chrome) console.log('(no Chrome here: the pages were not looked at)');
else {
  let cookie = '';
  startSession({ get: () => '' }, { cookie: (n, v) => { cookie = `${n}=${v}`; } }, 'boss@example.com', { ident: { provider: 'plex', id: 'uuid-boss', email: 'boss@example.com', username: 'boss' } });
  const shots = process.env.SHOTS, br = await startChrome(chrome, ['--autoplay-policy=no-user-gesture-required']);
  const tab = async (d) => { const t = await openTab(br, d, { base: BASE }); await t.s('Network.setCookie', { name: cookie.split('=')[0], value: cookie.slice(cookie.indexOf('=') + 1), url: BASE }); return t; };
  const shot = async (t, name) => { if (shots) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await t.s('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
  try {
    const t = await tab(VEHICLE), a = await tab(DESK);
    await t.s('Page.addScriptToEvaluateOnNewDocument', { source: `try{for(const k of ['tesflix.carId'])localStorage.setItem(k,JSON.stringify(${JSON.stringify(CAR)}))}catch{}` });
    await t.go(''); await t.until('!!document.querySelector("#dock a")', 10000); await wait(800);
    const online = (await import('../lib/remote.js')).online();
    console.log('     screens:', JSON.stringify(online.map(c => c.id)));
    await a.go('admin#live'); await a.until('document.querySelector("#lv-rows tr")', 15000); await wait(300);
    const idle = await a.ev('(r=>r.innerText+" | "+r.querySelector("[title^=Played]").title)(document.querySelector("#lv-rows tr"))');
    ok(/Browsing/.test(idle) && /\d:\d\d [ap]m|[A-Z][a-z]{2} \d/.test(idle) && /45 min/.test(idle) && /Played 25 min/.test(idle), `Live: here and not playing says since when, over the restart (${idle.replace(/\s+/g, ' ').slice(0, 120)})`);
    await shot(a, 'live-idle');
    await t.ev('location.hash="#/play/test/test"'); await a.until('document.querySelector("#lv-rows .lv-pos")', 20000); await wait(500);
    const head = await a.ev('document.querySelector("#lv-rows tr").innerText.replace(/\\s+/g," ")+" | "+document.getElementById("status").innerText.replace(/\\s+/g," ")');
    ok(/Test stream/.test(head) && / \/ \d+:\d\d/.test(head) && /45 min/.test(head) && /Here ?1 Playing ?1/.test(head), `Live: …and while it plays, with its place; the line above counts it (${head.slice(0, 220)})`);
    await shot(a, 'live-playing');

    // The vehicle falls asleep mid-film: its page says nothing more, its connection still looks open.
    const remote = await import('../lib/remote.js');
    await t.ev('window.realFetch=window.fetch;window.fetch=(u,o)=>/car\\/state|progress/.test(String(u))?new Promise(()=>{}):realFetch(u,o);1'); await wait(400);
    const real = Date.now, heard = remote.online()[0].heard; Date.now = () => real() + 40e3;
    await a.until('/No signal/.test(document.querySelector("#live-in").innerText)', 9000); const silent = await a.ev('document.body.innerText.replace(/\\s+/g," ")+document.querySelector("#live-in [title^=Last]").title'); Date.now = real;
    ok(/Last heard \d/.test(silent) && /Playing ?0/.test(silent), `Live: a screen that stopped reporting isn’t called playing (${silent.slice(0, 60)})`);
    // (as its film were Plex's: a stand-in server hears what it is told)
    Object.assign(remote.stateOf(CAR), { sk: 'plex', id: '77', time: 57, duration: 1326 });
    remote.dropSilent(real() + 80e3); await wait(100);
    ok(remote.online().length === 1, '…a minute and a bit: still held, as a hidden page reports once a minute');
    remote.dropSilent(real() + 100e3); await wait(400);
    ok(remote.stateOf(CAR).view === 'offline' || !remote.online().length, '…longer: let go, as if its page had closed');
    ok(plexSaid.join() === '77,stopped,57000', `…and Plex is told it stopped, where it last was (${plexSaid.join()})`);
    ok(visits.current('owner', CAR, real()).end === heard, '…its visit ended when it was last heard');
    await t.ev('window.fetch=realFetch;1'); await t.until('1', 10); for (let i = 0; i < 60 && !/player/.test((remote.stateOf(CAR) || {}).view); i++) await wait(250);
    ok(remote.stateOf(CAR).view === 'player' && remote.online().length === 1, 'awake again: back by itself, playing on');

    await a.ev('[...document.querySelectorAll(".rail button")].find(b=>/^Sessions/.test(b.textContent)).click()'); await a.until('document.querySelector("#sessions-in tr.vis")', 15000); await wait(300);
    const rows = () => a.ev('[...document.querySelectorAll("#sessions-in .sess tbody tr.clk")].filter(r=>r.offsetParent).map(r=>r.innerText.replace(/\\s+/g," ").trim())');
    const shut = await rows();
    ok(shut.length === 5 && /to now .*1 video/.test(shut[0]) && await a.ev('!!document.querySelector("#sessions-in tr.vis .live[title=\\"Here now\\"]")') && /Yesterday|\d/.test(shut[1]) && /2 videos.*played 50 min.*1 h 15 min.*1 of 2 rough/.test(shut[1]) && /1 video ?played 9 min/.test(shut[2]) && /1 video ?played 10 min/.test(shut[3]) && /Long before visits/.test(shut[4]), `Sessions: a row a visit, and what came before visits on its own (${shut.join(' | ')})`);
    await shot(a, 'sessions-shut');
    await a.ev('document.querySelectorAll("#sessions-in .vis-b")[1].click()'); await wait(200);
    const open = await rows();
    ok(open.length === 7 && /Harbor Lights/.test(open[2]) && /Paper Boats/.test(open[3]) && / to .*[ap]m/.test(open[2]), `a visit opens to what was played in it, in order, each from when to when (${open[2]})`);
    await a.ev('document.querySelectorAll("#sessions-in tr.in:not(.exp)")[1].click()'); await wait(200);
    ok(await a.ev('[...document.querySelectorAll("#sessions-in tr.exp")].filter(r=>!r.hidden).length') === 1, '…and a session to its own record, as before');
    await shot(a, 'sessions-open');
    await a.ev('document.querySelectorAll("#sessions-in .vis-b")[1].click()'); await wait(200);
    ok((await rows()).length === 5 && await a.ev('[...document.querySelectorAll("#sessions-in tr.exp")].every(r=>r.hidden)'), 'put away again, with what was open in it');
    await a.ev('for(const i of [2,3])document.querySelectorAll("#sessions-in .vis-b")[i].click()'); await wait(200);
    const night = (await rows()).filter(r => /Night Train/.test(r));
    await a.ev('document.querySelectorAll("#sessions-in tr.in[data-x]")[[...document.querySelectorAll("#sessions-in tr.in[data-x]")].findIndex(r=>/Night Train/.test(r.innerText)&&r.offsetParent)].click()'); await wait(200);
    ok(night.length === 2 && / 9 min/.test(night[0]) && / 10 min/.test(night[1]) && await a.ev('(l=>l.length===1&&l[0].dataset.in==="morning"&&/Page asleep/.test(l[0].innerText))([...document.querySelectorAll("#sessions-in tr.exp")].filter(r=>!r.hidden))'), `one played in two visits is a row in each, with its time there, and each opens by itself (${night.join(' | ')})`);
    await a.ev('document.querySelector("#sessions-in [data-rough]").click()'); await wait(700);
    const rough = await rows();
    ok(rough.length === 2 && /Paper Boats/.test(rough[1]), `Rough: the visits it happened in, open (${rough.length})`);
    // What failed this week: the same words on two requests are one line, fixed or not; a day of the chart lists that day.
    const log = await import('../lib/log.js'), tickets = await import('../lib/tickets.js'), before = tickets.raw().reduce((n, x) => n + x.count, 0);
    const fell = (op, n, error = 'The server at home didn’t answer') => { let x; for (let i = 0; i < n; i++) x = log.problem({ ref: log.ref(), svc: 'plex', op, who: 'owner', error }); return x.ticket; };
    const one = fell('GET /library', 3), two = fell('GET /home', 2); fell('playback', 1, 'The picture stopped'); tickets.set(one, { state: 'fixed' }); await wait(1500);
    await a.go('admin?fails#today'); await a.until('!!document.querySelector("#tw-v3 span")', 15000);
    const tile = Number(await a.ev('document.querySelector("#tw-v3 span").textContent'));
    await a.ev('document.querySelectorAll("#tw .tile")[3].click()'); await a.until('document.querySelectorAll("#rows .t").length>1', 15000); await wait(400);
    const week = JSON.parse(await a.ev('JSON.stringify({rows:[...document.querySelectorAll("#rows .t")].map(r=>r.innerText.replace(/\\s+/g," ")),chip:document.querySelector("[data-f=span]").innerText.replace(/\\s+/g," "),on:document.querySelector("[data-f=span]").getAttribute("aria-pressed"),hash:location.hash,also:document.querySelector("#detail [data-pick]").textContent,head:document.querySelector("#detail h1").textContent})'));
    ok(tile === before + 6 && week.on === 'true' && week.hash === '#problems/week' && new RegExp(`^This week ?${tile}$`).test(week.chip) && /didn’t answer.*×5/.test(week.rows[0]) && week.also === `#${two}` && week.head.includes(`#${one}`), `Today’s failures open what failed this week, the most often first (${JSON.stringify(week)})`);
    await a.ev('document.querySelector("#detail [data-pick]").click()'); await wait(500);
    ok(await a.ev('document.querySelector("#detail h1").textContent').then(h => h.includes(`#${two}`)) && await a.ev('document.querySelector("#rows .t").getAttribute("aria-selected")') === 'true', '…each request of it a press away, the same line still picked');
    await shot(a, 'failures-week');
    await a.ev('(s=>{const r=s.getBoundingClientRect();s.dispatchEvent(new MouseEvent("click",{bubbles:true,clientX:r.right-8,clientY:r.top+20}))})(document.querySelector("#fails-c svg"))'); await wait(400);
    const day = JSON.parse(await a.ev('JSON.stringify([location.hash,document.querySelector("[data-f=span]").innerText,document.querySelectorAll("#rows .t").length])'));
    ok(/^#problems\/\d{4}-\d\d-\d\d$/.test(day[0]) && !/This week/.test(day[1]) && day[2] > 1, `a day of the chart lists that day (${day.join(', ')})`);
    await a.ev('document.querySelector("[data-f=open]").click()'); await wait(300);
    ok(await a.ev('document.querySelector("[data-f=open]").getAttribute("aria-pressed")+" "+document.querySelector("#rows").innerText.includes("didn’t answer")+" "+location.hash') .then(x => /^true true #problems\/\d+$/.test(x)), '…and Open is the open ones again');
    // Clear fixed: asked first; then they are gone from the list and the counts.
    const count = () => a.ev('Number(document.getElementById("c-span").textContent)'), dlg = (js) => a.ev(`(d=>${js})(document.getElementById("ask"))`);
    const had = await count(), hidden = await a.ev('document.getElementById("clear-row").hidden');
    await a.ev('document.querySelector("[data-f=fixed]").click()'); await wait(300);
    await a.ev('document.getElementById("clear").click()'); await wait(200);
    const asks = await dlg('d.open+" "+d.querySelector("h1").textContent+" "+document.activeElement.textContent'); await shot(a, 'clear-ask');
    await dlg('d.querySelector("button").click()'); await wait(500);
    ok(hidden && asks === 'true Clear 1 fixed problem? Cancel' && await dlg('!d.open') && !!tickets.get(one) && await count() === had, `Clear fixed asks first, and Cancel leaves everything (${asks})`);
    await a.ev('document.getElementById("clear").click()'); await wait(200); await dlg('d.querySelector("[value=clear]").click()'); await wait(1500);
    ok(!tickets.get(one) && !!tickets.get(two) && await count() === had - 3 && await a.ev('document.getElementById("c-fixed").textContent') === '0' && await a.ev('document.getElementById("clear-row").hidden'), `…cleared, they leave the list and the counts (${had}, then ${await count()})`);
    await a.ev('document.getElementById("fold").click()'); await wait(400);
    const menu = () => a.ev('JSON.stringify([document.querySelector(".rail").offsetWidth,document.getElementById("fold").getAttribute("aria-expanded"),document.querySelector(".rail [data-go=speed]").textContent.trim()])');
    const folded = await menu(); await a.go('admin?again#today'); await a.until('!!document.querySelector("#tw .tile")', 15000); await wait(200);
    ok(folded === '[53,"false","Speed"]' && await menu() === folded, `the menu folds to its icons, keeps its names for a screen reader, and stays folded (${folded})`);
    await a.ev('document.getElementById("fold").click()'); await wait(400); ok(await menu() === '[184,"true","Speed"]', '…and opens again');
    ok(!a.errors.length && !t.errors.length, `no errors on the pages${a.errors.length ? ` (${a.errors.join('; ')})` : ''}`);
  } finally { await br.cleanup(); }
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
