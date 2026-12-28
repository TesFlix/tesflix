// Paid sponsors inside YouTube videos, from SponsorBlock (https://sponsor.ajay.app): times its volunteers mark, which the
// player skips and marks on its bar (public/playback.js sponsorTick). Each person's own switch, off until they turn it
// on; off, nothing is asked. The server asks, never the vehicle, and with the first five characters of the video id's
// SHA-256: SponsorBlock answers for every video that begins so, and the one meant is picked out here.
// Its data is CC BY-NC-SA 4.0: named by the switch, in README.md and in THIRD-PARTY.md.
import { createHash } from 'node:crypto';
import { readCapped } from './netguard.js';

const SRC = () => (process.env.SPONSORBLOCK_URL || 'https://sponsor.ajay.app').replace(/\/+$/, '');
const UA = 'Mozilla/5.0 (compatible)'; // (a plain one: nothing of this server or its people)
const TIMEOUT = 5000, MAX_ANSWER = 2 * 2 ** 20, KEEP = 60 * 60e3, KEEP_FAILED = 60e3, MOST = 500;
const LEAST = 1;   // seconds: a shorter part isn't worth a jump, and two closer together than this are one
const CHANGED = 2; // seconds: marked on a video this much longer or shorter, its times are another cut's

const ID = /^[\w-]{11}$/;
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : NaN);

/** The parts of video `id` to skip, out of SponsorBlock's answer: [{start, end}] in seconds, in order, none overlapping.
 *  `dur`: the video's length, 0 when it isn't known. */
export function partsOf(answer, id, dur = 0) {
  const mine = Array.isArray(answer) ? answer.find(v => v && v.videoID === id) : null, out = [];
  const list = (mine && Array.isArray(mine.segments) ? mine.segments : []).slice(0, 200)
    .filter(s => s && s.category === 'sponsor' && s.actionType === 'skip' && Array.isArray(s.segment) && !(num(s.votes) < 0))
    .filter(s => !(dur > 0 && num(s.videoDuration) > 0 && Math.abs(s.videoDuration - dur) > CHANGED))
    .map(s => ({ start: Math.max(0, num(s.segment[0])), end: dur > 0 ? Math.min(dur, num(s.segment[1])) : num(s.segment[1]) }))
    .filter(p => p.end - p.start >= LEAST).sort((a, b) => a.start - b.start);
  for (const p of list) {
    const last = out[out.length - 1];
    if (last && p.start - last.end < LEAST) last.end = Math.max(last.end, p.end); else out.push(p);
  }
  return out;
}

// One answer for everyone, kept an hour (a failure a minute): what is kept is the video's own part of it.
const kept = new Map(); // id -> {at, for, job}
async function ask(id) {
  const prefix = createHash('sha256').update(id).digest('hex').slice(0, 5);
  const r = await fetch(`${SRC()}/api/skipSegments/${prefix}?category=sponsor&actionType=skip`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) {
    if (r.body) r.body.cancel().catch(() => {});
    if (r.status === 404) return []; // (none marked)
    throw new Error(`answered ${r.status}`);
  }
  const all = JSON.parse((await readCapped(r, MAX_ANSWER)).toString('utf8'));
  return Array.isArray(all) ? all.filter(v => v && v.videoID === id) : [];
}
let warnedAt = 0; // (said once a minute at most, and never which video)
export async function sponsorsOf(id, dur = 0) {
  if (!ID.test(String(id))) throw Object.assign(new Error('Bad video'), { status: 400 });
  let hit = kept.get(id);
  if (!hit || Date.now() - hit.at > hit.for) {
    const mine = hit = { at: Date.now(), for: KEEP };
    hit.job = ask(id).catch((err) => {
      mine.for = KEEP_FAILED;
      if (Date.now() - warnedAt > 60e3) { warnedAt = Date.now(); console.warn(`SponsorBlock: ${err && err.name === 'TimeoutError' ? `no answer in ${TIMEOUT / 1000} s` : (err && err.message) || 'failed'}`); }
      return [];
    });
    kept.delete(id); kept.set(id, hit);
    if (kept.size > MOST) kept.delete(kept.keys().next().value);
  }
  return partsOf(await hit.job, id, dur);
}
