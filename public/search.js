// What a search found, put in order (the results page and the list under the box: library.js, app.js). No page is touched here.
//
// Every service answers in its own way, some with titles that only share a word with what was typed. So: how near a title is
// to the words is worked out here, the same for all; the nearest titles come first, one entry each with every place that
// has it; and once something near was found, titles that aren't near are left to that service's own chip.

/** A name as plain words: "Amélie: 2" -> ['amelie', '2']. */
export const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
const NUMBER = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
const bare = (s) => { const w = words(s); return w.length > 1 && ['the', 'a', 'an'].includes(w[0]) ? w.slice(1) : w; };
const said = (s) => bare(s).map(x => NUMBER[x] || x);
/** How near a title is to what was typed: 0 the same, 1 begins with it (or the same but for a number said the other way), 2 has it, 3 has a word beginning with each word, 9 none of these. */
export function nearness(title, q) {
  const t = said(title), w = said(q);
  if (!w.length || !t.length) return 9;
  const at = (i) => w.every((x, n) => t[i + n] !== undefined && (n === w.length - 1 ? t[i + n].startsWith(x) : t[i + n] === x));
  if (bare(title).join(' ') === bare(q).join(' ')) return 0;
  if (at(0)) return 1;
  if (t.some((_, i) => at(i))) return 2;
  return w.every(x => t.some(y => y.startsWith(x))) ? 3 : 9;
}

/** The services whose titles come from their own pages (lib/relayed.js): they don't say which is a film and which a show. */
export const APPS = ['netflix', 'prime', 'appletv', 'disney', 'hbomax', 'paramount', 'hulu', 'crunchyroll'];
const MUSIC = ['track', 'album', 'artist', 'mplaylist', 'podcast'];
export const isMusic = (i) => MUSIC.includes(i.type);
const isFilm = (i) => i.type !== 'video' && !isMusic(i);
const kindOf = (i) => APPS.includes(i.sk) ? '' : i.type;
const near = (i, q) => Math.min(nearness(i.title, q), i.grandparent ? nearness(i.grandparent, q) : 9);

/**
 * `found`: [{sk, own, items}], in the order places are named; `own`: a library of one's own, first among titles equally near. Answers {top, rows}:
 *   top    [{title, year, type, near, items}], the title looked for, `items` one from each place that has it; with it only those as
 *          likely: near, and in one's own library or in two places. The rest are in their places' rows
 *   rows   [{sk, films, all}], `films` what else of the place's is near, `all` every film and show it answered, nearest first
 */
export function arrange(found, q, { tops = 4 } = {}) {
  const lists = found.map(f => ({ sk: f.sk, own: !!f.own, all: (f.items || []).filter(isFilm).map((it, i) => ({ it, i, n: near(it, q) })).sort((a, b) => a.n - b.n || a.i - b.i) }));
  const best = Math.min(9, ...lists.flatMap(l => l.all.slice(0, 1).map(x => x.n)));
  const enough = best <= 2 ? 2 : best; // (nothing near anywhere, as for an actor's name: everything is shown)
  const groups = [];
  if (best <= 2) for (const l of lists) for (const x of l.all) {
    if (x.n > Math.min(best + 1, 2) || !['movie', 'show'].includes(x.it.type)) continue;
    const name = words(x.it.title).join(' '), kind = kindOf(x.it), year = Number(x.it.year) || 0;
    const g = groups.find(o => o.name === name && (!kind || !o.type || kind === o.type) && (!year || !o.year || Math.abs(year - o.year) <= 1));
    if (!g) { groups.push({ name, title: x.it.title, type: kind, year, near: x.n, own: l.own, items: [x.it] }); continue; }
    g.own = g.own || l.own; g.type = g.type || kind; g.year = g.year || year;
    if (!g.items.some(i => i.sk === l.sk)) g.items.push(x.it);
  }
  // The very title typed, where it is held (one's own library, or two places); one place's of that name, unless the same
  // name with its number said the other way is held; then what else is held; and only when there is none of these, the nearest.
  const name = said(q).join(' '), held = (g) => g.own || g.items.length > 1, same = groups.some(g => held(g) && said(g.title).join(' ') === name);
  const rank = (g) => held(g) ? (g.near ? 2 : 0) : !g.near && !same ? 1 : 3;
  const ranked = groups.map((g, i) => ({ g, i, r: rank(g) })).sort((a, b) => a.r - b.r || a.g.near - b.g.near || b.g.own - a.g.own || b.g.items.length - a.g.items.length || a.i - b.i);
  const top = ranked.filter((x, i) => !i || x.r === 0 || x.r === 2).slice(0, tops).map(x => x.g);
  const shown = new Set(top.flatMap(g => g.items.map(i => `${i.sk}/${i.id}`)));
  return { top, rows: lists.filter(l => l.all.length).map(l => ({ sk: l.sk, all: l.all.map(x => x.it), films: l.all.filter(x => x.n <= enough && !shown.has(`${x.it.sk}/${x.it.id}`)).map(x => x.it) })) };
}
