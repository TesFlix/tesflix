// How a service recorded as it plays (Netflix, Disney+, …: an answer with X-Realtime) got out of the server, for the admin
// page's Sessions. When such a video stalls there are two places to look: the recording stopped giving pictures and sound,
// or it gave them and the connection didn't take them. Only counts are kept, in memory, until the session is reported.
const GAP_MS = 1000;   // (a recording gives a piece about five times a second)
const KEEP = 200, KEEP_MS = 24 * 3600e3;
let list = [];         // {key, at, gaps, gapMax, waited, waitMax, stuck}, a stream each, the oldest first

/** Count `res` (an Express answer) as it is written, for `key` (the person and the screen). */
export function watch(res, key, now = Date.now) {
  let s = null, last = 0;
  const write = res.write;
  const free = () => { if (!s || !s.stuck) return; const ms = now() - s.stuck; s.stuck = 0; s.waited += ms; s.waitMax = Math.max(s.waitMax, ms); last = now(); };
  res.write = function (...a) {
    if (!s && String(res.getHeader('X-Realtime') || '') === '1') {
      s = { key, at: now(), gaps: 0, gapMax: 0, waited: 0, waitMax: 0, stuck: 0 };
      list = list.filter(x => now() - x.at < KEEP_MS).slice(-(KEEP - 1)).concat(s);
      res.on('drain', free); res.on('close', free);
    }
    const ok = write.apply(this, a);
    if (!s) return ok;
    const t = now(), gap = last && !s.stuck ? t - last : 0;
    if (gap > GAP_MS) { s.gaps++; s.gapMax = Math.max(s.gapMax, gap); }
    last = t;
    if (ok === false && !s.stuck) s.stuck = t;
    return ok;
  };
}
/** Every stream of `key` begun since `from`, added up; null when none was a recording. */
export function since(key, from, now = Date.now()) {
  const a = list.filter(s => s.key === key && s.at >= from);
  if (!a.length) return null;
  const out = { gaps: 0, gapMax: 0, waited: 0, waitMax: 0 };
  for (const s of a) {
    const open = s.stuck ? now - s.stuck : 0; // (still waiting)
    out.gaps += s.gaps; out.gapMax = Math.max(out.gapMax, s.gapMax); out.waited += s.waited + open; out.waitMax = Math.max(out.waitMax, s.waitMax, open);
  }
  return out;
}
