// Scores in the player (lib/scores.js): a strip UNDER the picture, for a person who turned it on in Settings → Playback → Scores. The
// scoreboard button in the player's tools (and in a multi-view's layout pill: the tools aren't there) shows and hides it;
// whether it shows is kept on this screen. With it showing, the picture and everything laid over it end above it
// (style.css #player.sc-on): nothing is covered.
//
// Scrolling: the games move left on one layer (a transform, each animation frame), about 60 px a second on a screen 1920
// wide; a drag moves them either way, and they wait 3 s after it is let go. Each league's run starts with its pill, and
// the tab at the left edge names the league whose games are at the left. "A page at a time": one league's games that fit
// whole, 5 s a page, a league with more taking several pages in turn (its tab says which, "2/3"); a swipe goes to the next
// or the last page. With reduced motion, pages and no movement between them.
//
// Never on the small player, a following screen or an upright phone; it asks the server every 20 s while it shows (every
// 10 s while a pinned team is playing), and not at all while it doesn't (hidden, the player put away, the tab hidden).
// Whatever goes wrong, it shows nothing.
//
// Pinned teams (two at most, Settings → Playback → Scores): a card each at the strip's left, in the team's own colour,
// staying while the games move: its game's score and clock (and in football who has the ball, and with one pinned the
// down), when it starts or how it ended. Only on a day the team plays: on any other, no card. A score is a moment (scoresview.js momentOf): the card
// fills with the team's colour from its logo, the moment's name takes the clock's place (never over a number), and it all
// drains back. With spoilers off, a game in play stays blurred and the moment says only "SCORE".
import { $, esc, onPhone, onPhoneChange } from './util.js';
import { api, clock, pref, session, sized } from './core.js';
import { blurred, isFav, loser, momentOf, ordered, pageSteps, pagesOf, pinKey, pinsShown, playsToday, scored, speedFor, stepOn, tabAt } from './scoresview.js';

const EVERY = 20e3, LIVE_EVERY = 10e3, IDLE_EVERY = 60e3, KEEP_FOR = 5 * 60e3, WAIT = 3000, PAGE_MS = 5000, SWIPE = 40;
const motion = matchMedia('(prefers-reduced-motion: reduce)'), reduced = () => motion.matches;
const S = { data: null, at: 0, timer: 0, asking: false, sig: '', mode: '', raf: 0, page: null, held: null, x: 0, half: 0, marks: [], holdUntil: 0, last: 0, lg: '', every: 0, pinSig: '', pinKeys: '', pinTurn: 0, pinHold: null, pinWas: new Map(), tdAt: new Map() };

/** Offered on this server and turned on by this person: the button shows. */
const offered = () => !!session.scoresOk && !!session.scores;
const wanted = () => offered() && pref.get('scoresShown', true);
const visible = () => wanted() && !$('player').hidden && !onPhone() && !document.body.classList.contains('following') && !document.hidden;
// A page of the app, not the player (On pages too): with its bar showing, on a screen of its own, not an upright phone.
const onPages = () => offered() && $('player').hidden && !onPhone() && !document.body.classList.contains('following') && !document.hidden && !!$('bar') && !$('bar').hidden;
const setting = () => (S.data && S.data.settings) || {};
// A favourite team's game today (Only on game days): one being played, or one starting or ended today here.
const favToday = () => ((S.data && S.data.fav) || []).some(g => g.state === 'in' || (g.start && new Date(g.start).toDateString() === new Date().toDateString()));
const favLive = () => ((S.data && S.data.fav) || []).some(g => g.state === 'in');
// The pinned teams shown: only those playing today (a card for a team with no game today says nothing worth its room).
const pinsToday = () => ((S.data && S.data.on && S.data.pins) || []).filter(p => playsToday(p.game));
const pinsOnly = () => !!setting().pinsOnly && pinsToday().length > 0; // (none playing today: every game, as before)
/** Where the strip shows now: 'player', 'page' (the foot of the page, On pages too) or '' (nowhere). */
function place() {
  const st = setting();
  if (st.gameDays && S.data && !favToday()) return ''; // (Only on game days: none of the person's teams plays today)
  if (visible()) return 'player';
  if (onPages() && (st.pages === 'always' || (st.pages === 'playing' && favLive()))) return 'page';
  return '';
}
const buttons = () => [$('p-sc'), $('mv-sc')].filter(Boolean);

/** The scoreboard button pressed: the strip shows or goes, and this screen remembers which. */
export function toggleScores() { pref.set('scoresShown', !pref.get('scoresShown', true)); sync(); }
/** Settings → Playback → Scores changed this person's settings (or the session was taken again): drawn as they now are,
 *  a league just unticked gone at once, and the server asked again now (not at the next 20 s). */
export function scoresChanged(settings) {
  if (settings) {
    session.scores = !!settings.on; S.sig = '';
    if (S.data) S.data = { ...S.data, on: !!settings.on, settings, leagues: S.data.leagues.filter(l => (settings.leagues || []).includes(l.id)) };
  }
  sync();
  if (settings && S.timer) ask();
}

/** The buttons drawn again (a multi-view's pill is made after the player opens: multiview.js). */
export const scoresSync = () => sync();

// Whether the strip asks, and shows: worked out again whenever anything it hangs on changes.
function sync() {
  const pressed = wanted();
  for (const b of buttons()) { b.hidden = !offered(); b.classList.toggle('on', pressed); b.setAttribute('aria-pressed', String(pressed)); }
  // Asked while it shows; on a page with On pages too (or not yet known), now and then, to learn when a favourite plays.
  const at = place(), asks = visible() || (onPages() && (!S.data || setting().pages !== 'off'));
  const every = !at ? IDLE_EVERY : S.data && (S.data.pins || []).some(p => p.game && p.game.state === 'in') ? LIVE_EVERY : EVERY; // (a pinned team playing: asked twice as often)
  if (asks && S.timer && S.every !== every) { clearInterval(S.timer); S.timer = 0; }
  if (asks && !S.timer) { if (!S.every) ask(); S.every = every; S.timer = setInterval(ask, every); }
  if (!asks && S.timer) { clearInterval(S.timer); S.timer = 0; S.every = 0; }
  if (S.data && Date.now() - S.at > KEEP_FOR) S.data = null; // (nothing new for a while: nothing shown rather than old scores)
  const games = !!S.data && S.data.on && (S.data.leagues.some(l => l.games.some(g => g.state !== 'pre')) || pinsToday().length > 0); // (scores to show, or a pinned team playing today)
  show(games ? place() : '');
}
async function ask() {
  if (S.asking) return;
  S.asking = true;
  try {
    const r = await api('/api/scores', { timeout: 15000 });
    if (r && Array.isArray(r.leagues)) { S.data = r; S.at = Date.now(); if (!r.on) session.scores = false; }
  } catch {} finally { S.asking = false; } // (nothing to say: the last answer stays a while, then nothing shows)
  sync();
}

// ---- Showing it ------------------------------------------------------------------------------------------------------
// `where`: 'player' (under the picture), 'page' (at the foot of the page, the dock above it) or '' (hidden). The strip is one
// and the same, moved between the two.
function show(where) {
  const strip = $('sc-strip'), pl = $('player');
  if (!strip) return;
  const on = !!where, home = where === 'page' ? document.body : pl, only = on && pinsOnly();
  const moved = on && strip.parentElement !== home, was = !strip.hidden, changed = on !== was || moved || only !== strip.classList.contains('only');
  if (moved) home.appendChild(strip);
  strip.classList.toggle('sc-onpage', where === 'page');
  strip.classList.toggle('only', only);
  document.body.classList.toggle('sc-page-on', where === 'page');
  pl.classList.toggle('sc-on', where === 'player');
  if (changed) {
    strip.hidden = !on;
    S.sig = ''; S.pinSig = '';
    if (!on || only) stop();
    dispatchEvent(new Event('resize')); // (a multi-view lays its tiles' controls over the picture again: multiview.js place)
  }
  if (!on) return;
  const w = $('sc-win').clientWidth;
  drawPins();
  if (only) return; // (pinned teams only: the moving games are hidden)
  draw();
  if (Math.abs($('sc-win').clientWidth - w) > 1) resized(); // (shown first: what is drawn is measured; a pinned card grown or gone, the games' room again)
}

// ---- Pinned teams ----------------------------------------------------------------------------------------------------
const numOf = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
function pinHtml(p, st, one, only) {
  const g = p.game, me = g && g.teams.find(t => t.id === p.id), op = g && g.teams.find(t => t.id !== p.id);
  const c = /^[0-9a-f]{6}$/.test(p.color || '') ? `#${p.color}` : '#5a5a62';
  const ball = (t) => (g && g.poss && t && g.poss === t.id ? '<span class="sc-ball" aria-label="Has the ball"></span>' : '');
  const score = (t) => (g && g.state !== 'pre' && t ? `<span class="sc-s">${esc(t.score)}</span>` : '');
  let say = '', live = false;
  if (g && g.state === 'in') { say = g.detail; live = true; }
  else if (g && g.state === 'pre') say = said(g);
  else if (g && g.state === 'post') { const a = numOf(me && me.score), b = numOf(op && op.score); say = a != null && b != null && a !== b ? `${a > b ? 'Won' : 'Lost'} · ${g.detail}` : g.detail; }
  // (Each team named the same way: its short name with the strip to itself, else as every game in the strip is, by its letters.)
  const down = live && (only || one) ? [g.down, only && !blurred(g, st.spoilers) ? g.last : ''].filter(Boolean).join(' · ') : '';
  const nameOf = (t, pinned) => (only ? (pinned ? p.nick : t && t.nick) || (t || p).abbr : (t || p).abbr);
  return `<div class="sc-pin${g && blurred(g, st.spoilers) ? ' hide' : ''}" data-pin="${esc(`${p.league}|${p.id}`)}" data-c="${c}">
    <span class="sc-t">${logo(p.logo, 'sc-me')}${esc(nameOf(me, true))}</span>${score(me)}${ball(me)}
    ${op ? `<span class="sc-t sc-op">${logo(op.logo)}<span>${esc(nameOf(op))}</span></span>${score(op)}${ball(op)}` : ''}
    <span class="sc-slot"><span class="sc-st${live ? ' live' : ''}">${esc(say)}</span><span class="sc-what"></span></span>${down ? `<span class="sc-down">${esc(down)}</span>` : ''}</div>`;
}
// Drawn again when what they show changes; then each pinned team's moment since the last answer, if it had one. Two cards
// at most: more pinned teams playing today take turns, the next two pushing the shown ones out every 10 s, as the league's
// name is pushed (pinsShown); a team that scores comes in at once and stays through its moment.
const TURN_MS = 10e3, HOLD_MS = 4500;
function drawPins() {
  const box = $('sc-pins'), d = S.data;
  if (!box) return;
  const all = pinsToday(), st = (d && d.settings) || {}, only = $('sc-strip').classList.contains('only');
  const moments = [];
  for (const p of all) { // (every pinned team's, shown or not: one not showing comes in for it)
    const k = pinKey(p), was = S.pinWas.get(k), g = p.game;
    S.pinWas.set(k, g ? JSON.parse(JSON.stringify(g)) : null);
    if (!g || !was) continue;
    const m = momentOf(p.league, was, g, p.id, { tdAt: S.tdAt.get(g.id) || 0, hide: blurred(g, st.spoilers) });
    if (!m) continue;
    if (m.text === 'TOUCHDOWN' || (m.text === 'SCORE' && /^(nfl|cfb)$/.test(p.league))) S.tdAt.set(g.id, Date.now());
    moments.push({ k, m });
  }
  if (moments.length) S.pinHold = { keys: moments.map(x => x.k).slice(0, 2), until: Date.now() + HOLD_MS };
  const held = S.pinHold && S.pinHold.until > Date.now() ? S.pinHold.keys : [];
  const pins = pinsShown(all, S.pinTurn, held);
  const sig = JSON.stringify([pins, st.spoilers, only, new Date().toDateString()]);
  if (sig === S.pinSig && !moments.length) return;
  S.pinSig = sig;
  const keys = pins.map(pinKey).join(), moved = !!S.pinKeys && keys !== S.pinKeys && !box.hidden;
  S.pinKeys = keys;
  box.hidden = !pins.length;
  box.classList.toggle('many', pins.length > 1);
  const pg = putPins(box, pins.map(p => pinHtml(p, st, pins.length === 1, only)).join(''), moved, only);
  pg.querySelectorAll('[data-c]').forEach(el => el.style.setProperty('--c', el.dataset.c)); // (its colour, set here: the page takes no style written in it)
  for (const { k, m } of moments) { const card = pg.querySelector(`[data-pin="${CSS.escape(k)}"]`); if (card) flood(card, m); }
}
// The cards in a holder of their own; `moved` (other teams now): the new holder pushes the old one out to the left, the
// box as wide as the wider of them meanwhile (380 ms, the league name's easing).
function putPins(box, html, moved, only) {
  const old = box.querySelector('.sc-pinset'), pg = document.createElement('div');
  pg.className = 'sc-pinset'; pg.innerHTML = html;
  if (!moved || !old || reduced() || !box.offsetWidth) { box.replaceChildren(pg); return pg; }
  for (const a of old.getAnimations()) a.finish();
  const w0 = old.offsetWidth;
  box.appendChild(pg);
  const w1 = pg.offsetWidth;
  box.style.width = `${Math.max(w0, w1)}px`; box.style.overflow = 'hidden';
  for (const el of [old, pg]) { el.style.position = 'absolute'; el.style.top = '0'; el.style.bottom = '0'; el.style.left = '0'; if (only) el.style.right = '0'; }
  const ease = 'cubic-bezier(.3,0,.2,1)';
  old.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-100%)' }], { duration: 380, easing: ease, fill: 'forwards' });
  pg.animate([{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }], { duration: 380, easing: ease }).onfinish = () => {
    old.remove();
    for (const p of ['position', 'top', 'bottom', 'left', 'right']) pg.style[p] = '';
    box.style.width = ''; box.style.overflow = '';
  };
  return pg;
}
// Their turns: every 10 s while more than two play today, unless a moment is showing.
setInterval(() => {
  if (pinsToday().length <= 2 || (S.pinHold && S.pinHold.until > Date.now()) || document.hidden) return;
  const strip = $('sc-strip');
  if (!strip || strip.hidden) return;
  S.pinTurn++;
  drawPins();
}, TURN_MS);
// The colour flood: from the team's logo across the card, its words turning white and the moment's name in the clock's
// place, held, and drained back the way it came. With reduced motion, the colour and the name only, at once.
function flood(card, m) {
  const ease = 'cubic-bezier(.3,0,.2,1)', hold = m.big ? 3000 : 2200, slow = reduced();
  const clockEl = card.querySelector('.sc-st'), what = card.querySelector('.sc-what'), me = card.querySelector('.sc-me') || card.querySelector('.sc-t');
  what.textContent = m.text;
  const f = document.createElement('span'); f.className = 'sc-flood'; card.prepend(f);
  const r = card.getBoundingClientRect(), lr = me.getBoundingClientRect();
  f.style.left = `${lr.left - r.left + lr.width / 2}px`;
  const far = (Math.hypot(r.width, r.height) * 2.2) / Math.max(1, f.offsetWidth);
  const play = (el, frames, ms, delay = 0) => el.animate(frames, { duration: slow ? 1 : ms, delay: slow ? 0 : delay, easing: ease, fill: 'forwards' });
  play(f, [{ transform: 'scale(0)' }, { transform: `scale(${far.toFixed(1)})` }], 520);
  setTimeout(() => card.classList.add('lit'), slow ? 0 : 220);
  play(clockEl, [{ opacity: 1 }, { opacity: 0 }], 200);
  play(what, [{ opacity: 0, transform: 'scale(.55)' }, { opacity: 1, transform: 'scale(1)' }], 380, 80);
  setTimeout(() => {
    if (!card.isConnected) return;
    play(what, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.55)' }], 380);
    play(clockEl, [{ opacity: 0 }, { opacity: 1 }], 260, 240);
    card.classList.remove('lit');
    play(f, [{ transform: `scale(${far.toFixed(1)})` }, { transform: 'scale(0)' }], 520).onfinish = () => f.remove();
  }, hold);
}
function stop() { cancelAnimationFrame(S.raf); S.raf = 0; clearInterval(S.page && S.page.timer); S.page = null; S.held = null; }

const said = (g) => {
  if (g.state !== 'pre' || !g.start) return g.detail;
  const d = new Date(g.start), today = new Date();
  return d.toDateString() === today.toDateString() ? clock(g.start) : `${d.toLocaleDateString([], { weekday: 'short' })} ${clock(g.start)}`;
};
const logo = (u, cls = '') => (u ? `<img${cls ? ` class="${cls}"` : ''} src="${esc(sized(u, 96, 96))}" alt="" draggable="false">` : '');
// A football game being played also says who has the ball (a dot by that team's score) and the down, under the clock.
const FOOTBALL = new Set(['nfl', 'cfb', 'ufl']);
function gameHtml(g, lg, st) {
  const lose = loser(g), pre = g.state === 'pre', field = FOOTBALL.has(lg) && g.state === 'in';
  const team = (t, k) => `<span class="sc-t${k === lose ? ' lose' : ''}${isFav(st.teams, lg, t) ? ' fav' : ''}">${logo(t.logo)}${esc(t.abbr)}</span>${pre ? '' : `<span class="sc-s">${esc(t.score)}</span>`}${field && g.poss && g.poss === t.id ? '<span class="sc-ball" aria-label="Has the ball"></span>' : ''}`;
  const down = field && g.down ? `<small class="sc-dn">${esc(g.down)}</small>` : '';
  return `<span class="sc-g${blurred(g, st.spoilers) ? ' hide' : ''}">${g.teams.map(team).join('')}<span class="sc-st${g.state === 'in' ? ' live' : ''}${down ? ' two' : ''}"><span>${esc(said(g))}</span>${down}</span></span>`;
}
const markHtml = (l) => `${logo(l.logo)}<span>${esc(l.name)}</span>`;
function setTab(l, page = '') {
  const tab = $('sc-tab'), k = `${l.id}|${page}`;
  if (S.lg === k) return;
  S.lg = k;
  tab.innerHTML = `<span class="sc-tl">${markHtml(l)}${page ? `<small class="sc-pg">${esc(page)}</small>` : ''}</span>`;
}
// The push: while a league's marker goes in behind the box, the box's name is pushed out to the left by as much and the
// marker's own comes in from the right, in step with the strip (and a drag by hand, both ways); once the marker is wholly
// behind it, the box names that league. Nothing moves before the marker reaches the box.
function pushTab(t) {
  const tab = $('sc-tab'), l = S.leagues.find(x => x.id === t.id), n = t.next && S.leagues.find(x => x.id === t.next);
  if (!l) return;
  setTab(l);
  const cur = tab.querySelector('.sc-tl:not(.in)');
  let inc = tab.querySelector('.sc-tl.in');
  if (!n || !t.p) { if (cur) { cur.style.transform = ''; cur.style.opacity = ''; } if (inc) inc.remove(); return; }
  if (!inc || inc.dataset.l !== n.id) { if (inc) inc.remove(); inc = document.createElement('span'); inc.className = 'sc-tl in'; inc.dataset.l = n.id; inc.innerHTML = markHtml(n); tab.appendChild(inc); }
  const w = tab.clientWidth, d = t.p * w;
  if (cur) { cur.style.transform = `translate3d(${(-d).toFixed(1)}px, 0, 0)`; cur.style.opacity = (1 - t.p).toFixed(3); }
  inc.style.transform = `translate3d(${(w - d).toFixed(1)}px, 0, 0)`; inc.style.opacity = t.p.toFixed(3);
}

// The tab as wide as the widest league's (with room for "2/3" in pages): the games' room doesn't change as it changes,
// so a page measured for it is still whole when its tab is shown, and the run doesn't jump.
function fixTab(leagues, paged) {
  const tab = $('sc-tab');
  tab.style.minWidth = '';
  let w = 0;
  tab.classList.add('sizing'); // (its names laid out in the box, not over it, to be measured)
  for (const l of leagues) { tab.innerHTML = `<span class="sc-tl">${markHtml(l)}${paged ? '<small class="sc-pg">8/8</small>' : ''}</span>`; w = Math.max(w, tab.getBoundingClientRect().width); }
  tab.classList.remove('sizing');
  tab.style.minWidth = `${Math.ceil(w)}px`;
  S.lg = '';
}

// The strip drawn afresh when what it shows changes (scores, settings, mode), not with every answer.
function draw() {
  const d = S.data;
  if (!d) return;
  const st = d.settings || {}, mode = reduced() || st.move === 'page' ? 'page' : 'scroll';
  const leagues = d.leagues.map(l => ({ ...l, games: scored(l.games, l.id, st.teams, st.favFirst) })).filter(l => l.games.length); // (scores only; a league with none, left out)
  const sig = JSON.stringify([mode, st.spoilers, st.favFirst, st.teams, leagues, new Date().toDateString()]);
  if (sig === S.sig) return;
  S.sig = sig;
  const keep = S.mode === mode;
  S.mode = mode;
  if (mode === 'scroll') drawRun(leagues, st, keep); else drawPages(leagues, st, keep);
}

// Scrolling: the leagues one after another, twice, on one layer that comes round.
function drawRun(leagues, st, keep) {
  if (!keep) stop();
  clearInterval(S.page && S.page.timer); S.page = null;
  const win = $('sc-win');
  const one = leagues.map(l => `<span class="sc-div" data-l="${esc(l.id)}">${markHtml(l)}</span>${l.games.map(g => gameHtml(g, l.id, st)).join('')}`).join('');
  win.innerHTML = `<div class="sc-run" id="sc-run">${one}${one}</div>`;
  S.leagues = leagues;
  fixTab(leagues, false);
  measure();
  if (!S.raf) { S.last = performance.now(); S.raf = requestAnimationFrame(step); }
}
function measure() {
  const run = $('sc-run');
  if (!run) return;
  S.half = run.scrollWidth / 2;
  const divs = [...run.querySelectorAll('.sc-div')].slice(0, S.leagues.length);
  S.marks = divs.map(el => ({ left: el.offsetLeft, w: el.offsetWidth, id: el.dataset.l }));
  S.fits = S.half <= $('sc-win').clientWidth; // (all of it fits: it stands still)
  put();
}
function put() {
  const run = $('sc-run');
  if (!run || !S.half) return;
  if (S.fits) S.x = 0; else S.x = ((S.x % S.half) - S.half) % S.half;
  run.style.transform = `translate3d(${S.x.toFixed(1)}px, 0, 0)`;
  pushTab(tabAt(S.marks, S.x, S.half));
}
function step(now) {
  const dt = Math.min(100, now - S.last); // (a tab hidden for a while doesn't jump the strip on)
  S.last = now;
  if (!S.held && now > S.holdUntil && !S.fits) S.x -= dt * speedFor($('sc-strip').clientWidth);
  put();
  S.raf = requestAnimationFrame(step);
}

// A page at a time: each league's games, measured as drawn, in pages of whole games that fit; every page in turn.
function drawPages(leagues, st, keep) {
  cancelAnimationFrame(S.raf); S.raf = 0;
  const win = $('sc-win'), at = keep && S.page ? S.page.steps[S.page.i] : null;
  clearInterval(S.page && S.page.timer);
  fixTab(leagues, true);
  // (Measured on one line, out of sight, then put in pages.)
  win.innerHTML = `<div class="sc-measure" aria-hidden="true">${leagues.map(l => l.games.map(g => gameHtml(g, l.id, st)).join('')).join('')}</div>`;
  const widths = [...win.firstChild.children].map(el => el.getBoundingClientRect().width), avail = win.clientWidth;
  let k = 0;
  const html = leagues.map(l => l.games.map(g => gameHtml(g, l.id, st)));
  const counts = leagues.map(l => { const w = widths.slice(k, k + l.games.length); k += l.games.length; return { id: l.id, pages: pagesOf(w, avail) }; });
  const steps = pageSteps(counts.map(c => ({ id: c.id, pages: c.pages.length })));
  let i = at ? steps.findIndex(s => s.league === at.league && s.page === Math.min(at.page, s.of - 1)) : 0;
  S.page = { leagues, html, counts, steps, i: Math.max(0, i), avail, timer: 0 };
  win.innerHTML = '';
  turn(0);
}
function turn(d) {
  const P = S.page;
  if (!P || !P.steps.length) return;
  P.i = stepOn(P.i, d, P.steps.length);
  const s = P.steps[P.i], li = P.leagues.findIndex(l => l.id === s.league), l = P.leagues[li];
  const idx = P.counts[li].pages[s.page];
  setTab(l, s.of > 1 ? `${s.page + 1}/${s.of}` : '');
  $('sc-win').innerHTML = `<div class="sc-page${reduced() || !d ? '' : ' sc-in'}">${idx.map(n => P.html[li][n]).join('')}</div>`;
  clearInterval(P.timer);
  P.timer = setInterval(() => turn(1), PAGE_MS);
}
// The pages again when the strip's width changes (the vehicle's screen turned, the window resized), and the run's length.
function resized() {
  if ($('sc-strip').hidden || !S.data) return;
  if (S.mode === 'page' && S.page && Math.abs($('sc-win').clientWidth - S.page.avail) > 1) { S.sig = ''; draw(); }
  else if (S.mode === 'scroll' && S.leagues) { fixTab(S.leagues, false); measure(); }
}

// ---- Touch: a drag moves the strip, a swipe turns the page; neither is a tap on the picture or a tile's drag ---------
function wire() {
  const strip = $('sc-strip'), win = $('sc-win');
  if (!strip) return;
  // (Its own presses: the player doesn't show or hide its controls, a multi-view doesn't take them for a tile's drag
  //  (multiview.js OWN) and the player isn't swiped down into the small one (playback.js).)
  // (Not its pointer moves: a swipe of the player or a tile's drag passing over it with a mouse carries on.)
  for (const ev of ['click', 'dblclick']) strip.addEventListener(ev, (e) => e.stopPropagation());
  win.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button > 0) return;
    e.preventDefault();
    try { win.setPointerCapture(e.pointerId); } catch {}
    S.held = { id: e.pointerId, x0: e.clientX, at: S.x, on: S.mode === 'scroll' };
    win.classList.toggle('held', S.held.on);
  });
  win.addEventListener('pointermove', (e) => {
    const h = S.held;
    if (!h || e.pointerId !== h.id || !h.on) return;
    S.x = h.at + e.clientX - h.x0;
    put();
  });
  const end = (e) => {
    const h = S.held;
    if (!h || e.pointerId !== h.id) return;
    S.held = null;
    win.classList.remove('held');
    if (h.on) { S.holdUntil = performance.now() + WAIT; return; } // (it waits, then moves on)
    const dx = e.clientX - h.x0;
    if (e.type === 'pointerup' && Math.abs(dx) > SWIPE) turn(dx < 0 ? 1 : -1);
  };
  win.addEventListener('pointerup', end);
  win.addEventListener('pointercancel', end);
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => resized()).observe(strip);
  // What it hangs on: the player shown, put away or closed, the tab, an upright phone. (Not the player's class: this
  // changes it. A multi-view's pill asks for its button itself: scoresSync.)
  new MutationObserver(() => sync()).observe($('player'), { attributes: true, attributeFilter: ['hidden'] });
  if ($('bar')) new MutationObserver(() => sync()).observe($('bar'), { attributes: true, attributeFilter: ['hidden'] }); // (a page with its bar, or not: On pages too)
  document.addEventListener('visibilitychange', sync);
  onPhoneChange(sync);
  motion.addEventListener('change', () => { S.sig = ''; if (!$('sc-strip').hidden) draw(); }); // (hidden: drawn as it shows, show)
}
wire();
