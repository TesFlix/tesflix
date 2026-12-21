// What the Scores strip shows, worked out without the page (public/scores.js draws it; test/parsers-test.mjs checks it):
// which games lead a league, whose score is blurred, which league is at the strip's left edge, and which games go on which
// page in "A page at a time".

/** Is this team one of the person's favourites (`favs`: [{league, id}])? */
export const isFav = (favs, league, team) => !!team && (favs || []).some(f => f.league === league && String(f.id) === String(team.id));
/** A league's games as the strip lists them: as they came, or with "Favourites first" a favourite's games first (each
 *  group in the order it came). */
export function ordered(games, league, favs, favFirst) {
  const list = Array.isArray(games) ? games : [];
  if (!favFirst) return list.slice();
  const mine = (g) => (g.teams || []).some(t => isFav(favs, league, t));
  return [...list.filter(mine), ...list.filter(g => !mine(g))];
}
/** A score kept out of sight: with spoilers off, only those of games still being played. */
export const blurred = (game, spoilers) => !spoilers && !!game && game.state === 'in';
/** The team that lost a game that is over (dimmed): 0 or 1, or -1 for none (a draw, a game not over, a score that isn't a number). */
export function loser(game) {
  if (!game || game.state !== 'post' || !game.teams || game.teams.length !== 2) return -1;
  const [a, b] = game.teams.map(t => (/^\d+$/.test(String(t.score)) ? Number(t.score) : NaN));
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return -1;
  return a < b ? 0 : 1;
}
/** Which league's games are at the strip's left edge, scrolled `x` px (0 or less) along a run `half` px long that comes
 *  round again. `marks`: each league's start in the run, [{left, id}] in order. */
export function leagueAt(marks, x, half) {
  if (!marks || !marks.length) return null;
  const edge = half > 0 ? ((-x % half) + half) % half : -x;
  let cur = marks[marks.length - 1]; // (before the first mark: the last league, coming round)
  for (const m of marks) if (m.left <= edge + 4) cur = m;
  return cur.id;
}
/** The moving strip's games, scores only: those being played, then those ended; games not yet started are left out
 *  (a pinned team's card still says when its game starts). Each group as `ordered` lists it. */
export const scored = (games, league, favs, favFirst) => [...ordered((games || []).filter(g => g.state === 'in'), league, favs, favFirst), ...ordered((games || []).filter(g => g.state === 'post'), league, favs, favFirst)];
/** The league box at the strip's left, as the games move under it (the push): {id: the league it names, next: the league
 *  whose marker is going in behind it, p: how far, 0–1}. A marker is wholly behind the box once its back edge has passed
 *  the box's edge; while it goes in, the old name is pushed out by as much (`marks`: [{left, w, id}] of one pass of the
 *  run; `x`: the run's offset; `half`: one pass's width, so the run comes round). */
export function tabAt(marks, x, half) {
  if (!marks || !marks.length) return { id: null, next: null, p: 0 };
  const edge = half > 0 ? ((-x % half) + half) % half : -x;
  let id = marks[marks.length - 1].id, next = null, p = 0; // (before the first mark: the last league, coming round)
  for (const m of marks) {
    const w = Math.max(1, m.w || 0);
    if (m.left + w <= edge) id = m.id;
    else if (m.left < edge) { next = m.id; p = Math.min(1, (edge - m.left) / w); }
  }
  return next === id ? { id, next: null, p: 0 } : { id, next, p };
}
/** "A page at a time": the games' widths (px) in order, in pages of whole games that fit `avail` px: [[i, …], …]. A game
 *  wider than the strip has a page to itself (it can't be split). */
export function pagesOf(widths, avail) {
  const pages = [];
  let page = [], used = 0;
  (widths || []).forEach((w, i) => {
    if (page.length && used + w > avail) { pages.push(page); page = []; used = 0; }
    page.push(i); used += w;
  });
  if (page.length) pages.push(page);
  return pages;
}
/** Every league's pages in turn, as [{league, page, of}]: `counts` is [{id, pages}]. */
export const pageSteps = (counts) => (counts || []).flatMap(c => Array.from({ length: c.pages }, (_, page) => ({ league: c.id, page, of: c.pages })));
/** The step `d` on from `i` of `n`, coming round at either end. */
/** Which pinned teams' cards show (two at most, the owner's choice of 2026-12-21: any favourite may be pinned): those
 *  playing today in play first, then about to start (the soonest first), then finished, each kept in the person's order
 *  otherwise. More than two take turns, two at a time from `turn` × 2 (wrapping round); `held` (keys, `league|id`): ones
 *  whose moment is showing come first, whatever the turn. */
const PIN_ORDER = { in: 0, pre: 1, post: 2 };
export const pinKey = (p) => `${p.league}|${p.id}`;
export function pinsShown(pins, turn = 0, held = []) {
  const all = [...(pins || [])].sort((a, b) => (PIN_ORDER[a.game.state] - PIN_ORDER[b.game.state]) || (a.game.state === 'pre' ? a.game.start - b.game.start : 0));
  if (all.length <= 2) return all;
  const at = ((turn * 2) % all.length + all.length) % all.length, page = [all[at], all[(at + 1) % all.length]];
  const first = all.filter(p => held.includes(pinKey(p)));
  return [...first, ...page.filter(p => !first.includes(p))].slice(0, 2);
}
export const stepOn = (i, d, n) => (n > 0 ? (((i + d) % n) + n) % n : 0);
/** How fast the strip moves, px a millisecond: about 60 px a second on a screen 1920 wide, in step with its width. */
export const speedFor = (width) => 0.06 * Math.max(320, Number(width) || 1920) / 1920;

// ---- A pinned team's moments (public/scores.js plays them: the card floods with the team's colour) ----------------------
// (Volleyball as basketball: points too often for a moment each, a lead taken is one. Lacrosse's goals as hockey's.)
const SPORT = { nfl: 'football', cfb: 'football', ufl: 'football', nhl: 'hockey', chock: 'hockey', pll: 'hockey', epl: 'soccer', mls: 'soccer', nwsl: 'soccer', ucl: 'soccer', uel: 'soccer', laliga: 'soccer', bund: 'soccer', seriea: 'soccer', ligue1: 'soccer', ligamx: 'soccer', wc: 'soccer',
  mlb: 'baseball', cbase: 'baseball', nba: 'basketball', wnba: 'basketball', cbb: 'basketball', cbbw: 'basketball', cvb: 'basketball' };
/** Does a pinned team play today (`game`: its card's)? Being played, or starting or ended today here. Only then is its card shown. */
export const playsToday = (game, now = new Date()) => !!game && (game.state === 'in' || (!!game.start && new Date(game.start).toDateString() === now.toDateString()));
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
/** What a pinned team just did, from its card's game before and now: {text, big} or null. `me`: the team's id; `tdAt`: when
 *  it last scored a touchdown in this game (a 2 soon after is a conversion, not a safety); `hide`: spoilers kept out of
 *  sight, so only that something happened ("SCORE"), never what. Football: TOUCHDOWN, FIELD GOAL, SAFETY, TWO-POINT, EXTRA
 *  POINT; hockey and soccer: GOAL; baseball: HOME RUN (when the last play says so), RUN, 2 RUNS; basketball: LEAD when it
 *  goes ahead (a basket alone is too often for a moment); and at the end, WIN or FINAL. */
export function momentOf(league, before, after, me, { tdAt = 0, now = Date.now(), hide = false } = {}) {
  if (!before || !after || before.id !== after.id) return null;
  const side = (g) => { const t = (g.teams || []).find(x => String(x.id) === String(me)), o = (g.teams || []).find(x => String(x.id) !== String(me)); return t && o ? [num(t.score), num(o.score)] : null; };
  const was = side(before), is = side(after);
  if (!was || !is || is[0] == null || is[1] == null) return null;
  if (before.state === 'in' && after.state === 'post') return is[0] > is[1] ? { text: 'WIN', big: true } : { text: 'FINAL', big: false };
  if (before.state !== 'in' || after.state !== 'in' || was[0] == null || was[1] == null) return null; // (a game just starting: no moment)
  const d = is[0] - was[0], sport = SPORT[league] || '';
  if (sport === 'basketball') return was[0] <= was[1] && is[0] > is[1] ? { text: hide ? 'SCORE' : 'LEAD', big: false } : null;
  if (d <= 0) return null;
  const say = (text, big) => ({ text: hide ? 'SCORE' : text, big });
  if (sport === 'football') {
    if (d >= 6) return say('TOUCHDOWN', true);
    if (d === 3) return say('FIELD GOAL', false);
    if (d === 2) return say(tdAt && now - tdAt < 5 * 60e3 ? 'TWO-POINT' : 'SAFETY', false);
    if (d === 1) return say('EXTRA POINT', false);
    return null;
  }
  if (sport === 'hockey' || sport === 'soccer') return say('GOAL', true);
  if (sport === 'baseball') return /home run|homers?\b|homered|grand slam/i.test(String(after.last || '')) ? say('HOME RUN', true) : say(d === 1 ? 'RUN' : `${d} RUNS`, false);
  return say('SCORE', false);
}
