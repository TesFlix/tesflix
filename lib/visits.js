// Visits: from when a person opens TesFlix on a screen until that screen has been gone five minutes, whatever they do
// there. A session (lib/sessions.js) is one video, game or sitting of music; a visit holds those played during it. Shorter
// absences (a dropped connection, a page reloaded, this server restarting for an update) are part of the visit.
//
// Kept in <config>/visits.json for 30 days (the newest 3,000): {id, who, car, start, end}, `who` as lib/sessions.js keeps
// it ('owner' or 'friend:<id>', never a name) and `end` when the screen was last seen.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { settings } from './config.js';
import * as remote from './remote.js';

export const GAP = 5 * 60e3;
const MAX = 3000, KEEP_MS = 30 * 864e5, LOOK = 10e3, SAVE = 60e3;
const SLACK = 2 * 60e3; // a session's start is reckoned from its page's report: it may fall a little outside its visit
const file = () => path.join(settings.configDir, 'visits.json');
let data = null, dirty = false, saved = 0, timer = null;

function load() {
  if (data) return data;
  try { data = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { data = null; }
  if (!data || !Array.isArray(data.list)) data = { list: [] };
  return data;
}
/** Written out now (the server is stopping). */
export function flush() {
  if (!data || !dirty) return;
  try { const tmp = `${file()}.tmp`; fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, file()); dirty = false; } catch {}
}
const whoOf = (w) => (w.role === 'friend' ? `friend:${w.uid}` : 'owner');
const latest = (who, car) => { const l = load().list; for (let i = l.length - 1; i >= 0; i--) if (l[i].who === who && l[i].car === car) return l[i]; return null; };

/** The screens open now (lib/remote.js online()): each one's visit goes on, or one begins. */
export function look(online = remote.online(), now = Date.now()) {
  const d = load();
  for (const c of online) {
    if (!c.who || remote.silent(c, now)) continue; // (not heard from: it isn't here, whatever its connection says)
    const who = whoOf(c.who), car = String(c.id).slice(0, 12), v = latest(who, car);
    if (v && now - v.end <= GAP) v.end = Math.max(v.end, now);
    else d.list.push({ id: crypto.randomBytes(6).toString('base64url'), who, car, start: now, end: now });
    dirty = true;
  }
  if (!dirty || now - saved < SAVE) return;
  saved = now;
  d.list = d.list.filter(v => v.end >= now - KEEP_MS).slice(-MAX);
  flush();
}
/** A screen not heard from since `at` (lib/remote.js dropSilent): its visit ended then, not when that was noticed. */
export function left(who, id, at) {
  const v = who && latest(whoOf(who), String(id).slice(0, 12));
  if (v && v.end > at && v.start <= at) { v.end = at; dirty = true; }
}
export function start() {
  if (timer) return;
  timer = setInterval(() => look(), LOOK);
  if (timer.unref) timer.unref();
}
/** The visit a screen is on now, or null. */
export function current(who, car, now = Date.now()) { const v = latest(who, String(car).slice(0, 12)); return v && now - v.end <= GAP ? v : null; }
/** The visit a session was played in, or null (before visits were kept, or the record doesn't say which screen). */
export function of(s) {
  const car = s.car ? String(s.car).slice(0, 12) : '', hit = load().list.filter(v => v.who === s.who && (!car || v.car === car) && s.start >= v.start - SLACK && s.start <= v.end + SLACK);
  return car ? hit[hit.length - 1] || null : hit.length === 1 ? hit[0] : null;
}
/** The visits a session was played in, [{id, at, end, secs}]: the one it began in (always the first), and each later one it
 *  went on in, left open while the screen slept. `played` is when it played (lib/sessions.js played); what played just
 *  outside a visit (a page awake a little before it was heard from) is the nearest one's. */
export function across(s, played) {
  const first = of(s);
  if (!first) return [];
  const last = played.length ? played[played.length - 1][1] : s.start;
  const l = s.car ? load().list.filter(v => v.who === first.who && v.car === first.car && v.start >= first.start && v.start <= last + SLACK).sort((a, b) => a.start - b.start) : [first];
  return l.map((v, i) => {
    const from = i ? (l[i - 1].end + v.start) / 2 : -Infinity, to = i < l.length - 1 ? (v.end + l[i + 1].start) / 2 : Infinity;
    const mine = played.map(([a, b]) => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a);
    return { id: v.id, at: i || !mine.length ? (mine[0] || [s.start])[0] : s.start, end: mine.length ? mine[mine.length - 1][1] : s.start, secs: Math.round(mine.reduce((n, [a, b]) => n + b - a, 0) / 1000) };
  }).filter((v, i) => !i || v.secs > 0);
}
/** Every visit kept, the latest to begin first. */
export const list = () => load().list.slice().sort((a, b) => b.start - a.start);
