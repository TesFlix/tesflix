// What the vehicles' own media controls sent (the steering wheel, the Now Playing card, another source chosen), as each
// vehicle's page saw it (public/util.js noteMedia): for telling a press from a change of source. The last 400, in memory
// only, with no titles. On the admin page they are in each visit's Timeline (lib/actions.js), kept for longer; these, in
// order over every screen, are in GET /api/admin/server (media).
import { screenId } from './log.js';
import * as actions from './actions.js';

const KEEP = 400, EACH = 60;
const list = [];
const word = (x, n) => String(x == null ? '' : x).replace(/[^\w ,-]/g, '').slice(0, n);

/** One page's report: {list: [{what, was, did, hold, ago, touch}], build}, `ago` in ms before it was sent (its clock may be off), `touch` the seconds since the page was last touched. */
export function note(who, car, body) {
  const b = body || {}, now = Date.now(), screen = screenId(car), build = word(b.build, 12);
  for (const x of (Array.isArray(b.list) ? b.list : []).slice(-EACH)) {
    if (!x || !word(x.what, 40)) continue;
    // (…and into the visit's Timeline, which outlasts a restart. The page's own moments are in that already.)
    if (!/^(playing|paused|hidden|shown|focus lost|focus back|size .*)$/.test(x.what)) actions.add(who, car, { what: 'media', k: x.what, was: x.was, did: x.did, n: Number.isFinite(x.touch) ? x.touch : undefined }, now - Math.max(0, Math.min(3600e3, Math.round(Number(x.ago) || 0))));
    list.push({ at: now - Math.max(0, Math.min(3600e3, Math.round(Number(x.ago) || 0))), who, screen, build, what: word(x.what, 40), was: word(x.was, 10), did: word(x.did, 60), hold: x.hold !== false, ...(Number.isFinite(x.touch) ? { touch: Math.max(0, Math.min(86400, Math.round(x.touch))) } : {}) });
  }
  if (list.length > KEEP) list.splice(0, list.length - KEEP);
}
export const recent = () => list.slice().sort((a, b) => a.at - b.at);
