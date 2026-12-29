// The pinned games in the scores strip (public/scores.js), at the size of a vehicle's browser beside its map: how much room
// they take, that the longest words fit, a tap for the next, a hold to keep one, the marks beside them, and that their games
// are left out of the moving ones. Drawn by a real Chrome where there is one.
// Usage: node test/scores-strip-test.mjs   (part of npm test). SHOTS=<folder> keeps the pictures.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';

let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
const chrome = findChrome();
if (!chrome) { console.log('skip: no Chrome here'); process.exit(0); }

const team = (id, score, color) => ({ id, abbr: id, nick: id, name: id, score: String(score), color, alt: '', logo: '/logo.svg' });
const game = (id, a, b, more = {}) => ({ id, state: 'in', start: Date.now() - 36e5, detail: '10:35 - 2nd', teams: [team(...a), team(...b)], ...more });
const G = {
  one: game('1', ['WSH', 34, '5a1414'], ['JAX', 31, '006778'], { down: '2nd & Goal at WSH 10', poss: 'WSH', x: { to: [3, 3], spot: 90, dist: 10, red: true, pid: 'a', play: 'Rush' } }),
  two: game('2', ['MIN', 108, '236192'], ['OKC', 124, '007ac1'], { detail: '11:12 - 4th', x: { win: [1, 99] } }),
  three: game('3', ['CHW', 10, '27251f'], ['DET', 12, '0c2340'], { detail: 'Bottom 10th', poss: 'DET', x: { bat: 1, o: 2, b: 3, s: 2, on: [1, 1, 1], q: 10, half: 1, runs: [[], []] } }),
};
const other = game('9', ['GB', 14, '204e32'], ['CHI', 10, 'c83803']);
let settings = { on: true, leagues: ['nfl', 'nba', 'mlb'], teams: [], pages: 'always', move: 'scroll', spoilers: true }, others = [other], extra = [];
const app = express();
app.use(express.json());
app.get('/api/session', (req, res) => res.json({ authed: true, role: 'owner', version: 'stand-in', pins: [], notices: [], friendRequests: 0, friendAsking: [], nameNow: [], newsSeen: '9999', tipsSeen: [], profile: { id: null, chosen: true, ask: false },
  sources: [{ id: 'plex1', kind: 'plex', name: 'Home server', kindLabel: 'Plex', type: 'watch', librariesChosen: true, detail: '' }], scoresOk: true, scores: true }));
app.get('/api/scores', (req, res) => res.json({ on: true, settings, fav: [], pins: [{ league: 'nfl', id: 'WSH', game: G.one }, { league: 'nba', id: 'MIN', game: G.two }, { league: 'mlb', id: 'DET', game: G.three }],
  leagues: [{ id: 'nfl', name: 'NFL', logo: '/logo.svg', games: [G.one, ...others] }, { id: 'nba', name: 'NBA', logo: '', games: [G.two] }, { id: 'mlb', name: 'MLB', logo: '', games: [G.three] }, ...extra] }));
app.get('/logo.svg', (req, res) => res.type('image/svg+xml').send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="19" fill="#889"/></svg>'));
app.get('/api/car/events', (req, res) => res.status(204).end());
app.use('/api', (req, res) => res.json({}));
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')));
const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
const SHOTS = process.env.SHOTS || '';
let b = null;
try {
  b = await startChrome(chrome);
  const tab = await openTab(b, { ...VEHICLE, width: 1180 }, { base: `http://127.0.0.1:${server.address().port}`, reduced: false });
  const open = async () => { await tab.go('index.html'); return tab.until('!!document.querySelector("#sc-pins .sc-face")', 8000); };
  const look = () => tab.ev(`(() => { const q = (s) => [...document.querySelectorAll(s)], w = (s) => document.querySelector(s).offsetWidth;
    return { shown: q('#sc-pins .sc-face').map(f => f.querySelector('.sf-nm').textContent), cards: q('#sc-pins .sc-pinset').length, marks: document.querySelector('#sc-rail').hidden ? '' : q('#sc-rail i').map(i => (i.matches('.kept') ? 'k' : i.matches('.on') ? 'o' : i.matches('.hot') ? 'h' : '.')).join(''),
      share: w('#sc-pins') / w('#sc-strip'), only: document.querySelector('#sc-strip').matches('.only'), moving: [...new Set(q('#sc-win [data-g]').map(g => g.dataset.g))].join(), pills: [...new Set(q('#sc-win .sc-div').map(d => d.dataset.l))].join() }; })()`);
  const cut = () => tab.ev(`[...document.querySelectorAll('#sc-pins .sc-face')].map(f => { const d = f.querySelector('.sf-dn'), i = f.querySelector('.sf-info'), m = f.querySelector('.sf-mid'); return d.scrollWidth > d.clientWidth + 1 || i.scrollWidth > i.clientWidth + 1 ? f.querySelector('.sf-nm').textContent + ' ' + Math.max(d.scrollWidth - d.clientWidth, i.scrollWidth - i.clientWidth) + 'px ' : ''; }).join('')`);
  const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const s = await tab.s('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(s.data, 'base64')); };
  const touch = async (hold = 60, sel = '#sc-pins') => { await tab.press(sel, { hold, stay: true }); await wait(520); };

  ok(await open(), 'the strip shows on a page, with a pinned game');
  let l = await look(); await shot('one');
  ok(l.share > .33 && l.share < .4, `the pinned game takes ${Math.round(l.share * 100)}% of the strip`);
  ok(l.moving === 'nfl|9' && l.pills === 'nfl', `the pinned games are left out of the moving ones, and a league with no others (${l.moving}; ${l.pills})`);
  ok(l.marks === 'o..' && l.shown.join() === 'WSH', `a mark for each, the shown one bright (${l.marks})`);
  ok(await tab.ev('document.querySelector("#sc-pins .sf-line").offsetHeight <= 8 && document.querySelector("#sc-pins .sf-line").matches(".sf-field")'), 'football’s field is a thin line along the foot');
  let short = await cut();
  await touch(); l = await look(); await shot('two'); short += await cut();
  ok(l.marks === '.o.' && l.shown.join() === 'MIN' && l.cards === 1, 'a tap brings the next');
  await touch(); l = await look(); await shot('three'); short += await cut();
  ok(l.marks === '..o' && l.shown.join() === 'CHW', '…and the next');
  ok(!short, `the longest words fit in football, basketball and baseball${short ? ` (cut: ${short})` : ''}`);
  await tab.press('#sc-pins', { stay: true }); await wait(120); await tab.press('#sc-pins', { stay: true }); await wait(600); l = await look();
  ok(l.cards === 1 && l.marks === '.o.', `tapped twice quickly, one card is left (${l.cards}, ${l.marks})`);

  await touch(700); l = await look(); await shot('kept');
  ok(l.marks === '.k.' && l.shown.join() === 'MIN', 'held, it is kept, and letting go is no tap');
  await wait(10200); l = await look();
  ok(l.shown.join() === 'MIN', '…past its 10 seconds');
  G.one = { ...G.one, poss: '', down: '', teams: [team('WSH', 40, '5a1414'), G.one.teams[1]], x: { ...G.one.x, pid: 'b', play: 'Passing Touchdown' } };
  ok(await tab.until('!!document.querySelector("#sc-rail i.hot")', 24000), 'another pinned team scores: its mark turns gold');
  l = await look(); await shot('scored');
  ok(l.marks === 'hk.' && l.shown.join() === 'MIN', '…and the kept one stays');
  await open(); l = await look();
  ok(l.marks === '.k.', 'the page loaded again, it is still kept');
  await touch(700); l = await look();
  ok(l.marks === '.o.', 'held again, they take turns');
  await touch(700); await tab.ev('0'); await touch(); l = await look();
  ok(l.marks === '..o', 'a tap lets a kept one go, to the next');

  // The league box: its name under its logo, as wide as the widest of the leagues that move.
  const box = () => tab.ev(`(() => { const t = document.querySelector('#sc-tab'), r = t.getBoundingClientRect(), l = t.querySelector('.sc-tl'), k = [...l.children].map(e => e.getBoundingClientRect());
    return { w: r.width, inside: k.every(e => e.left >= r.left + 2 && e.right <= r.right - 2 && e.top >= r.top && e.bottom <= r.bottom), under: k[1].top >= k[0].bottom - 1, text: l.textContent }; })()`);
  let t = await box();
  ok(t.w <= 62 && t.inside && t.under, `the league box is narrow, its name under its logo (${Math.round(t.w)} px)`);
  const set = (names) => { extra = names.map(n => ({ id: n.toLowerCase().replace(' ', ''), name: n, logo: '/logo.svg', games: [1, 2, 3, 4].map(i => ({ ...other, id: `${n}${i}` })) })); };
  set(['NCAAM', 'WORLD CUP']); await open(); await wait(300); t = await box(); await shot('box-wide');
  ok(t.w <= 92 && t.inside, `…with the longest names too (${Math.round(t.w)} px)`);
  settings = { ...settings, move: 'page' }; await open(); await wait(300); t = await box(); await shot('box-pages');
  ok(/^NFL/.test(t.text) && t.inside, `a page at a time (${t.text})`);
  await tab.until('/WORLD CUP\\d/.test(document.querySelector("#sc-tab").textContent)', 26000); t = await box(); await shot('box-page-no');
  ok(/^WORLD CUP\d\/\d$/.test(t.text) && t.inside && t.under, `…a page's number fits beside the longest name (${t.text}, ${Math.round(t.w)} px)`);
  settings = { ...settings, move: 'scroll' }; extra = [];

  others = []; await open(); await wait(300); l = await look(); await shot('alone');
  ok(l.only && l.shown.length === 2 && l.marks === 'oo.', `no other games: the pinned ones fill the strip (${l.shown}; ${l.marks})`);
  await touch(700, '#sc-pins .sc-face + .sc-face'); await touch(60, '#sc-pins .sc-face'); l = await look(); await shot('alone-kept');
  ok(l.shown.length === 2 && l.shown[1] === 'MIN' && l.shown[0] === 'CHW' && l.marks === '.ko', `one of two kept, a tap on the other changes only that (${l.shown}; ${l.marks})`);
  ok(!tab.errors || !tab.errors.length, `no errors in the page${tab.errors && tab.errors.length ? `: ${tab.errors[0]}` : ''}`);
} finally { if (b) await b.cleanup(); server.close(); server.closeAllConnections(); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
