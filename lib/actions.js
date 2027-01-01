// What was done on each screen, in order: a visit's Timeline (/admin → Sessions), for finding out what led up to a fault. A
// screen's page sends it (public/actions.js, POST /api/actions); what its vehicle's media controls sent joins it
// (lib/medialog.js), and when it is read, the failures the server recorded (lib/log.js) and the titles its sessions hold.
//
// Kept in <config>/actions, a file a day, 7 days, 10 MB a day at most. People are kept as lib/log.js keeps them ('owner' or
// 'friend:<id>'). No title, no name, nothing typed or searched for: words outside the few a record has are dropped.
import fs from 'node:fs';
import path from 'node:path';
import { settings } from './config.js';
import { WHY } from './sessions.js';

export const DAYS = 7;
const DAY_BYTES = 10 * 1024 * 1024, EACH = 300, PER_MINUTE = 900, SHOWN = 4000;
const dir = () => path.join(settings.configDir, 'actions');
const nameFor = (at) => `${new Date(at).toISOString().slice(0, 10)}.jsonl`, NAME = /^\d{4}-\d{2}-\d{2}\.jsonl$/;
let waiting = [], timer = null, tidied = '', perMinute = new Map();
const word = (x, n = 32) => String(x == null ? '' : x).replace(/[^\w ,.-]/g, '').slice(0, n);
const WORDS = ['by', 'v', 'q', 'k', 'why', 's', 'sid', 'ref', 'was', 'did', 'build'], NUMBERS = ['n', 'ms', 'from', 'to'];

function put(rec) {
  waiting.push(rec);
  if (!timer) { timer = setTimeout(flush, 2000); if (timer.unref) timer.unref(); }
}
/** Written out now (before it is read, and as the server stops). */
export function flush() {
  clearTimeout(timer); timer = null;
  tidy();
  if (!waiting.length) return;
  const byDay = new Map();
  for (const r of waiting) { const f = nameFor(r.at); byDay.set(f, (byDay.get(f) || '') + JSON.stringify(r) + '\n'); }
  waiting = [];
  try {
    fs.mkdirSync(dir(), { recursive: true });
    for (const [f, text] of byDay) { const p = path.join(dir(), f); let size = 0; try { size = fs.statSync(p).size; } catch {} if (size + text.length <= DAY_BYTES) fs.appendFileSync(p, text); }
  } catch {}
}
/** Days past their keeping are deleted (the folder holds only this record's own files). */
function tidy(now = Date.now()) {
  const today = nameFor(now);
  if (tidied === today) return;
  tidied = today;
  const oldest = nameFor(now - DAYS * 864e5);
  try { for (const f of fs.readdirSync(dir())) if (NAME.test(f) && f < oldest) fs.unlinkSync(path.join(dir(), f)); } catch {}
}
export function add(who, car, x, at = Date.now()) {
  const what = word(x && x.what, 40);
  if (!what) return;
  const rec = { at, who, car: word(car, 12), what };
  for (const k of WORDS) if (x[k]) { const v = word(x[k]); if (v) rec[k] = v; }
  for (const k of NUMBERS) if (Number.isFinite(x[k])) rec[k] = Math.round(Math.max(-1e9, Math.min(1e9, x[k])) * 10) / 10;
  put(rec);
}
/** One page's report: {list: [{what, ago, …}], build}, `ago` in ms before it was sent (its clock may be off). */
export function note(who, car, body, now = Date.now()) {
  const list = (body && Array.isArray(body.list) ? body.list : []).slice(-EACH), minute = Math.floor(now / 60e3), seen = perMinute.get(who);
  if (!seen || seen[0] !== minute) { if (perMinute.size > 500) perMinute = new Map(); perMinute.set(who, [minute, 0]); }
  const count = perMinute.get(who);
  for (const x of list) {
    if (!x || typeof x !== 'object' || ++count[1] > PER_MINUTE) continue; // (nobody can fill it)
    add(who, car, x, now - Math.max(0, Math.min(6 * 3600e3, Math.round(Number(x.ago) || 0))));
  }
}
/** What a screen did from `from` to `to` (ms), and what the server itself did then (no `who`), the first first. */
export async function read(who, car, from, to) {
  flush();
  const out = [];
  let files = [];
  try { files = (await fs.promises.readdir(dir())).filter(f => NAME.test(f) && f >= nameFor(from) && f <= nameFor(to)).sort(); } catch {}
  for (const f of files) {
    let text = '';
    try { text = await fs.promises.readFile(path.join(dir(), f), 'utf8'); } catch { continue; }
    for (const line of text.split('\n')) { if (!line) continue; try { const r = JSON.parse(line); if (r.at >= from && r.at <= to && (!r.who || (r.who === who && r.car === car))) out.push(r); } catch {} }
  }
  return out.sort((a, b) => a.at - b.at);
}

// ---- In words -----------------------------------------------------------------------------------------------------
const PAGE = { home: 'Home', search: 'Search', settings: 'Settings', yt: 'YouTube', games: 'Games', lib: 'a library', show: 'a show', movie: 'a film', album: 'an album', artist: 'an artist', mpl: 'a playlist', pod: 'a podcast', coll: 'a collection', tv: 'Live TV', ytv: 'YouTube TV',
  netflix: 'Netflix', prime: 'Prime Video', appletv: 'Apple TV', twitch: 'Twitch', stremio: 'Stremio', nuvio: 'Nuvio', who: 'Who’s watching', add: 'Add a source', other: 'a page' };
const BY = { touch: 'on the screen', keyboard: 'with the keyboard', controller: 'with a controller', phone: 'from a phone or another screen', wheel: 'from the vehicle’s media controls' };
const TAP = { 'p-play': 'Play/Pause', 'p-rew': 'Back 10 s', 'p-fwd': 'Forward 30 s', 'p-back': 'Close (player)', 'p-next': 'Next', 'p-q': 'Quality', 'p-cc': 'Subtitles', 'p-au': 'Audio', 'p-speed': 'Speed', 'p-more': 'More like this', 'p-fs': 'Full screen', 'fs-btn': 'Full screen', 'p-pip': 'Small player', 'p-seek': 'the time bar', 'p-stats-btn': 'Playback details', 'perror-retry': 'Try again', 'perror-close': 'Close (error)', 'ps-up': 'The Short before', 'ps-down': 'The next Short', card: 'a card', ep: 'an episode' };
const clock = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
/** One record as {text, tone}: what happened, in a line; tone 'bad', 'warn', 'play' (playback) or ''. `svc`: a service's name from its key. */
export function say(r, svc = (s) => s) {
  const how = r.by && BY[r.by] ? ` ${BY[r.by]}` : '', plain = (text, tone = '') => ({ text, tone });
  switch (r.what) {
    case 'open': return plain(`Opened TesFlix${r.v ? `, ${r.v.replace('x', ' × ')}` : ''}${r.build ? `, page build ${r.build}` : ''}`);
    case 'page': { const [a, b] = String(r.v || '').split(' '); return plain(`Opened ${a === 'w' ? svc(b) : PAGE[a] || a}${b && a !== 'w' ? (a === 'settings' || a === 'yt' || a === 'games' ? `, ${b}` : ` from ${svc(b)}`) : ''}`); }
    case 'tap': return plain(`Tapped ${TAP[r.v] || r.v}`);
    case 'video': return plain(`Opened a video${r.s ? ` on ${svc(r.s)}` : ''}`, 'play');
    case 'first': return plain(`First picture after ${secs(r.ms || 0)}${r.n ? `, ${r.n}p asked for` : ''}`, 'play');
    case 'song': return plain(`A song began${r.s ? ` on ${svc(r.s)}` : ''}`, 'play');
    case 'songsoff': return plain(`Music closed${how}`, 'play');
    case 'pause': return plain(`Paused${how || ' by itself'}`, 'play');
    case 'resume': return plain(`Resumed${how || ' by itself'}`, 'play');
    case 'again': return plain('Playing again', 'play');
    case 'ended': return plain('Played to its end', 'play');
    case 'close': return plain(`Player closed${how}`, 'play');
    case 'seek': return plain(`Skipped from ${clock(r.from)} to ${clock(r.to)}${how}`, 'play');
    case 'level': return plain(`Quality ${r.q === 'auto' && !how ? 'changed by itself' : 'set'} to ${r.n}p${how}${r.q === 'auto' && how ? ' (Auto)' : ''}`, 'play');
    case 'speed': return plain(`Speed set to ${r.n}×${how}`, 'play');
    case 'sub': return plain(`Subtitles ${r.v}${how}`, 'play');
    case 'audio': return plain(`Sound track changed${how}`, 'play');
    case 'trouble': { const w = Object.hasOwn(WHY, r.why || '') ? WHY[r.why](r.n || 0) : '';
      return r.k === 's' ? plain(`Ran dry, ${w}`, 'warn') : r.k === 'r' ? plain(`Connected again, ${w}`, 'warn') : r.k === 'e' ? plain(`Stopped, ${w}`, 'bad') : r.k === 'b' ? plain(`Arriving again after ${r.n || 0} s`, 'play') : plain(`The page was asleep for ${clock(r.n || 0)}`); }
    case 'error': return plain(`Playback error shown${r.ref ? ` (ref ${r.ref})` : ''}`, 'bad');
    case 'game': return plain(`Opened a game${r.s ? ` on ${svc(r.s)}` : ''}`, 'play');
    case 'gameover': return plain('Game closed', 'play');
    case 'setting': return plain(`Setting ${r.k} set to ${r.v}`);
    case 'command': return plain(`From a phone or another screen: ${r.v}`);
    case 'hidden': return plain('The page was put aside'); case 'shown': return plain('The page is in view again');
    case 'blur': return plain('The page lost focus'); case 'focus': return plain('The page has focus again');
    case 'size': return plain(`The page is ${String(r.v || '').replace('x', ' × ')} now`);
    case 'online': return plain('The screen is online again'); case 'offline': return plain('The screen went offline', 'warn');
    case 'lost': return plain('Lost the connection to the server', 'warn'); case 'back': return plain('Connected to the server again');
    case 'silent': return plain('Not heard from after this: the screen went to sleep or lost its signal', 'warn');
    case 'left': return plain('Left the page');
    case 'server': return plain(`The server started${r.build ? `, build ${r.build}` : ''}`);
    case 'media': return plain(`${/^silence/.test(r.k || '') ? 'Hold vehicle media' : 'Vehicle’s media controls'}: ${r.k}${r.did ? `, ${r.did}` : ''}${r.was ? ` (was ${r.was})` : ''}${r.n != null ? `; last touched ${r.n} s before` : ''}`);
    default: return plain(r.what);
  }
}
/** A visit's timeline: [{at, text, tone, title?, what}], from its `acts` (read), the `problems` the server recorded for that screen
 *  and its `sessions` (for their titles, by id). The latest 4,000. */
export function timeline({ acts = [], problems = [], sessions = [], svc }) {
  const titles = new Map(sessions.map(s => [s.sid, [s.title, s.sub].filter(Boolean).join(', ')]));
  const out = acts.map(r => { const t = r.sid && titles.get(r.sid); return { at: r.at, what: r.what, ...say(r, svc), ...(t ? { title: t } : {}) }; });
  for (const p of problems) out.push({ at: p.at, what: 'problem', tone: 'bad', text: `Failed: ${[p.svc ? svc(p.svc) : '', p.op, p.code].filter(Boolean).join(', ')}${p.ref ? ` (ref ${p.ref})` : ''}`, ...(p.error ? { title: p.error } : {}), ...(p.ticket ? { ticket: p.ticket } : {}) });
  return out.sort((a, b) => a.at - b.at).slice(-SHOWN);
}
