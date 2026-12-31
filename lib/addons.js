// Add-ons: the open protocol Stremio began (github.com/Stremio/stremio-addon-sdk) and Nuvio shares. An add-on is a small
// web service answering in JSON: its catalogs are rows, its meta the title pages and episodes, its streams what plays, its
// subtitles the captions. This file reads them and makes a source of a person's add-ons; whose add-ons they are, and where
// their place in a title is kept, is each source's own (lib/stremio.js, lib/nuvio.js).
import crypto from 'node:crypto';
import { webUrl, guardedFetch, readCapped } from './netguard.js';
import * as guard from './guardrelay.js';
import * as config from './config.js';
import * as who from './who.js';
import { factsOf, ranked } from './versions.js';

export const bad = (msg, status = 404, code) => Object.assign(new Error(msg), { status, ...(code ? { code } : {}) });

// Addresses from add-ons. Pictures and add-ons a friend uses must be on the internet;
// the owner's may be on the home network too (an add-on they run themselves).
// (The checks themselves are in lib/netguard.js, which Live TV uses too.)
export const lanOk = () => !who.isFriend();
// What ffmpeg is given: the owner's address as it is; a friend's through the relay that checks every address
// on the way (a redirect, a name that stands for a home-network number), since ffmpeg does its own fetching.
export const forFfmpeg = (url, headers = '') => lanOk() ? { url, headers } : { url: guard.wrap(url, headers), headers: '' };

/** An add-on's manifest, asked for now. `q`: what followed its link's "?", which goes on every ask. */
export async function readManifest(base, q = '') {
  const url = `${base}/manifest.json${q}`;
  const local = () => bad('That address is on a home network. It has to be one on the internet.', 400);
  if (!webUrl(url, { lan: lanOk() })) throw local();
  let r;
  try { r = await guardedFetch(url, { signal: AbortSignal.timeout(6000), lan: lanOk() }); }
  catch (e) { throw e.code === 'LOCAL_ADDRESS' ? local() : bad('That add-on didn’t answer. Check that this server can reach its address.', 400); }
  if (!r.ok) { if (r.body) r.body.cancel().catch(() => {}); throw bad(`That add-on answered ${r.status}. Check the link.`, 400); }
  let m = null;
  try { m = JSON.parse((await readCapped(r, 2 * 1024 * 1024)).toString('utf8')); } catch {}
  if (!m || typeof m !== 'object' || typeof m.id !== 'string' || typeof m.name !== 'string' || !Array.isArray(m.resources)) throw bad('That link didn’t give an add-on.', 400);
  if (m.behaviorHints && m.behaviorHints.configurationRequired) throw bad('That add-on isn’t set up yet. Finish its setup page, then copy its manifest link.', 400);
  return { ...m, types: Array.isArray(m.types) ? m.types : [], catalogs: Array.isArray(m.catalogs) ? m.catalogs : [] };
}
// Their manifests: read again every ten minutes, one ask at a time however many wait for it. An add-on that doesn't answer
// is left alone for a minute, its last manifest standing in, so it holds nothing else up.
const manifests = new Map(); // `${person}|${base}${q}` -> {at, down, manifest, going}
function manifestOf(base, q = '') {
  const k = `${who.acct()}|${base}${q}`, had = manifests.get(k) || { at: 0 };
  if (had.going) return had.going;
  if (Date.now() - had.at < (who.fresh() ? 10e3 : had.down ? 60e3 : 10 * 60e3)) return Promise.resolve(had.manifest || null);
  const next = { ...had };
  next.going = readManifest(base, q).then(m => { next.manifest = m; next.down = false; }, () => { next.down = true; })
    .then(() => { next.at = Date.now(); next.going = null; return next.manifest || null; });
  manifests.set(k, next);
  return next.going;
}
/** The add-on at this address with its manifest, or null when it has never answered. */
export const withManifest = async (a, own) => { const manifest = await manifestOf(a.base, a.q); return manifest && { base: a.base, ...(a.q ? { q: a.q } : {}), name: a.name || words(manifest.name, 60) || 'Add-on', manifest, own }; };
export const keepManifest = (a, manifest) => manifests.set(`${who.acct()}|${a.base}${a.q || ''}`, { at: Date.now(), manifest });
export const dropManifest = (a) => manifests.delete(`${who.acct()}|${a.base}${a.q || ''}`);
export function forgetManifests(match) { for (const k of [...manifests.keys()]) if (match(k)) manifests.delete(k); }
/** An add-on's link as its address: {base, q}. `q` is what follows its "?" (some keep their settings there), or ''. */
export function linkOf(link) {
  const m = /^(https?:\/\/[^?#]+?)(?:\/manifest\.json|\/)?(\?[^#]*)?(?:#.*)?$/i.exec(String(link || '').trim());
  return m ? { base: m[1], q: m[2] && m[2].length > 1 ? m[2] : '' } : null;
}

// Does this add-on answer `resource` for this type and id? (A resource is a name, or
// {name, types, idPrefixes} narrowing the manifest's own types and idPrefixes.)
export function serves(manifest, resource, type, id) {
  for (const r of manifest.resources || []) {
    const name = typeof r === 'string' ? r : r && r.name;
    if (name !== resource) continue;
    const types = (typeof r === 'object' && r.types) || manifest.types || [];
    const prefixes = (typeof r === 'object' && r.idPrefixes) || manifest.idPrefixes;
    if (types.length && !types.includes(type)) continue;
    if (id != null && Array.isArray(prefixes) && prefixes.length && !prefixes.some(p => String(id).startsWith(p))) continue;
    return true;
  }
  return false;
}

async function fromAddon(a, resource, type, id, extra = '', { timeout = 12000 } = {}) {
  const url = `${a.base}/${resource}/${encodeURIComponent(type)}/${encodeURIComponent(id)}${extra ? `/${extra}` : ''}.json${a.q || ''}`;
  if (!webUrl(url, { lan: lanOk() })) throw bad('That add-on’s address can’t be used here.', 400);
  // (a friend's add-on is fetched with the checks of lib/netguard.js at every step; the owner's as before)
  const r = await guardedFetch(url, { signal: AbortSignal.timeout(timeout), lan: lanOk() }).catch(e => { throw e.code === 'LOCAL_ADDRESS' ? bad('That add-on’s address can’t be used here.', 400) : e; });
  if (!r.ok) { if (r.body) r.body.cancel().catch(() => {}); throw bad(`answered ${r.status}`, 502); }
  try { return JSON.parse((await readCapped(r, 6 * 1024 * 1024)).toString('utf8')); } // (an add-on's answer, up to a size)
  catch (e) { throw bad(e.code === 'TOO_LARGE' ? 'That add-on sent too much.' : 'That add-on sent something that isn’t an answer.', 502); }
}

// ---- What TesFlix shows --------------------------------------------------------------------
// Item ids: "<type>|<meta id>" for a title, "…|<video id>" for an episode, and
// "…|#<season>" for a season (add-ons have no seasons of their own: episodes carry a number).
export function parseId(id) {
  const parts = String(id || '').split('|');
  const [type, metaId] = parts;
  const rest = parts.slice(2).join('|');
  if (!/^[a-z][a-z0-9_]{1,20}$/.test(type || '') || !metaId || metaId.length > 300 || rest.length > 300) throw bad('That isn’t here any more.');
  return { type, metaId, season: /^#\d{1,4}$/.test(rest) ? Number(rest.slice(1)) : null, videoId: rest && !rest.startsWith('#') ? rest : null };
}

// Pictures are fetched by the server (the vehicle never asks add-on hosts), and only ones an
// add-on sent. The address is sealed: it can carry the add-on's own key, and the picture route
// can't be used to fetch others. The same address always gives the same one, so browsers keep the picture.
const picKey = (what) => crypto.createHmac('sha256', String((config.get() || {}).secret || '')).update(`stremio pictures ${what}`).digest();
function seal(u) {
  const iv = crypto.createHmac('sha256', picKey('iv')).update(u).digest().subarray(0, 12);
  const c = crypto.createCipheriv('aes-256-gcm', picKey('key'), iv);
  const body = Buffer.concat([c.update(u, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}
/** The address inside a sealed one, or '' when it isn't one of ours. */
export function unseal(t) {
  try {
    const b = Buffer.from(String(t || ''), 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', picKey('key'), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return ''; }
}
export async function image(q) {
  const u = unseal(q.u);
  if (!u || !webUrl(u, { lan: lanOk() })) throw bad('Bad image', 400);
  return guardedFetch(u, { signal: AbortSignal.timeout(12000), lan: lanOk() });
}

const TYPE = { movie: 'movie', series: 'show', channel: 'show', tv: 'movie' };
const yearOf = (m) => { const y = /\b(19|20)\d{2}\b/.exec(String(m.releaseInfo || m.year || m.released || '').slice(0, 60)); return y ? Number(y[0]) : undefined; };
const minutesOf = (r) => { r = String(r || '').slice(0, 40); const h = /(\d+)\s*h/i.exec(r), mm = /(\d+)\s*m/i.exec(r); return (h ? Number(h[1]) * 60 : 0) + (mm ? Number(mm[1]) : 0); };
export const words = (s, n) => String(s || '').slice(0, n);

/** A title's score out of ten as add-ons send it ("9.0"), or ''. */
const scoreOf = (v) => { const n = Number(v); return n > 0 && n <= 10 ? n.toFixed(1) : ''; };
/** Its trailer, as a YouTube video's id (trailers: [{source}], or trailerStreams: [{ytId}]), or ''. */
export function trailerOf(m) {
  const list = [...(Array.isArray(m.trailers) ? m.trailers : []), ...(Array.isArray(m.trailerStreams) ? m.trailerStreams : [])].filter(t => t && typeof t === 'object');
  const id = (t) => [t.ytId, t.source].find(x => typeof x === 'string' && /^[\w-]{11}$/.test(x)) || '';
  return id(list.find(t => id(t) && /^trailer$/i.test(t.type || '')) || list.find(id) || {});
}
const released = (v) => !v.released || Date.parse(v.released) <= Date.now() + 864e5;

/** What an add-on says, as the items of the source `sk` ('stremio', 'nuvio'). */
export function shape(sk) {
  const img = (raw) => { const u = webUrl(raw, { lan: true }); return u ? `/api/src/${sk}/img?u=${seal(u)}` : null; };
  /** A title from a catalog or a meta answer. */
  function itemOf(m) {
    const type = TYPE[m.type] || (Array.isArray(m.videos) && m.videos.length ? 'show' : 'movie');
    const poster = img(m.poster), back = img(m.background) || poster;
    return {
      sk, id: `${m.type}|${m.id}`, type,
      title: words(m.name, 200), year: yearOf(m), summary: words(m.description, 1200),
      genres: (Array.isArray(m.genres) ? m.genres : Array.isArray(m.genre) ? m.genre : []).slice(0, 3).map(g => words(g, 30)),
      contentRating: words(m.ageRating || m.certification || (m.app_extras || {}).certification, 12), score: scoreOf(m.imdbRating), trailer: trailerOf(m), duration: minutesOf(m.runtime) * 60, viewOffset: 0, watched: false,
      thumb: poster || back, poster: poster || back, art: back, bg: back, logo: img(m.logo),
      ...(m.type === 'tv' ? { live: true } : {}),
    };
  }
  /** One of a title's videos (an episode). */
  function episodeOf(m, v) {
    const n = v.episode ?? v.number;
    return {
      sk, id: `${m.type}|${m.id}|${v.id}`, type: 'episode',
      title: words(v.title || v.name || (n != null ? `Episode ${n}` : m.name), 200),
      index: n ?? undefined, parentIndex: v.season ?? undefined,
      showId: `${m.type}|${m.id}`, grandparent: words(m.name, 200), parent: v.season != null ? (v.season ? `Season ${v.season}` : 'Specials') : '',
      summary: words(v.overview || v.description, 1200), duration: minutesOf(v.runtime) * 60, score: scoreOf(v.rating || v.imdbRating), aired: Date.parse(v.released) || undefined, viewOffset: 0, watched: false,
      thumb: img(v.thumbnail) || img(m.background) || img(m.poster), poster: img(m.poster), art: img(v.thumbnail) || img(m.background), bg: img(m.background) || img(m.poster), logo: img(m.logo),
    };
  }
  /** A title's seasons, in order (null when its videos carry no season numbers). */
  function seasonsOf(m) {
    const vids = (m.videos || []).filter(released);
    if (!vids.length || !vids.some(v => v.season != null)) return null;
    const nums = [...new Set(vids.map(v => Number(v.season) || 0))].sort((a, b) => a - b);
    return nums.map(n => ({ sk, id: `${m.type}|${m.id}|#${n}`, type: 'season', title: n ? `Season ${n}` : 'Specials', index: n, parent: '', grandparent: words(m.name, 200), thumb: img(m.poster), poster: img(m.poster), unwatched: 0 }));
  }
  /** A season's episodes (or every video, when there are no seasons), in order. */
  function episodesOf(m, season) {
    const vids = (m.videos || []).filter(released).filter(v => season == null || (Number(v.season) || 0) === season);
    const num = (v) => Number(v.episode ?? v.number) || 0;
    if (season != null) vids.sort((a, b) => num(a) - num(b));
    return vids.map(v => episodeOf(m, v));
  }
  return { img, itemOf, episodeOf, seasonsOf, episodesOf };
}

// The catalogs a person's add-ons offer for browsing: the ones that need nothing typed
// (search catalogs only answer a search).
const kindWord = { movie: 'Movies', series: 'Series', channel: 'Channels', tv: 'TV' };
const saysKind = { movie: /\b(movies?|films?)\b/i, series: /\b(series|shows?|tv)\b/i, channel: /\bchannels?\b/i, tv: /\b(tv|channels?)\b/i };
/** A catalog's name as a row's: "Popular" says what it holds ("Popular Movies"), "Popular Movies" already does. */
export const catalogName = (name, type) => words(kindWord[type] && !saysKind[type].test(name) ? `${name} ${kindWord[type]}`.trim() : name, 80);
/** …and beside the kind itself, where saying it again would be noise: "Popular Movies" under Movies is "Popular". */
export const shortName = (name, type) => words((kindWord[type] && name.replace(new RegExp(`\\s+${kindWord[type]}$`, 'i'), '').trim()) || name, 60);
export function catalogsOf(list) {
  const out = [];
  for (const a of list) {
    for (const c of a.manifest.catalogs || []) {
      if (!c || !c.id || !c.type) continue;
      const extra = Array.isArray(c.extra) ? c.extra : [];
      const byGenre = extra.find(e => e && e.name === 'genre') || {}, genres = (Array.isArray(byGenre.options) ? byGenre.options : Array.isArray(c.genres) ? c.genres : []).filter(g => typeof g === 'string' && g).slice(0, 80).map(g => words(g, 60));
      const required = [...extra.filter(e => e && e.isRequired).map(e => e.name), ...(c.extraRequired || [])];
      const searchable = extra.some(e => e && e.name === 'search') || (c.extraSupported || []).includes('search');
      const key = crypto.createHash('sha1').update(`${a.base}${a.q || ''}|${c.type}|${c.id}`).digest('hex').slice(0, 12);
      out.push({ key, addon: a, type: c.type, id: c.id, title: catalogName(String(c.name || a.name), c.type), browse: !required.length, needsGenre: required.length > 0 && required.every(n => n === 'genre') && genres.length > 0, genres, short: shortName(String(c.name || a.name), c.type), searchable, skip: extra.some(e => e && e.name === 'skip') || (c.extraSupported || []).includes('skip') });
    }
  }
  return out;
}

// ---- Streams -------------------------------------------------------------------------------
// One add-on stream as TesFlix reads it. `how`: 'url' | 'torrent' | 'youtube' | null (can't play here).
export function streamOf(s, addonName) {
  if (!s || typeof s !== 'object') return null;
  const hints = s.behaviorHints || {};
  const lines = String(s.title || s.description || '').split('\n').map(x => x.trim()).filter(Boolean);
  const base = { addon: words(addonName, 60), name: words(String(s.name || addonName).replace(/\n/g, ' '), 80), lines: lines.slice(0, 3).map(x => words(x, 120)), group: hints.bingeGroup ? words(hints.bingeGroup, 200) : '' };
  const all = `${base.name}\n${words(lines.join('\n'), 1500)}\n${words(hints.filename, 300)}`;
  // (What it says of itself, and a mark of all it says, to know it again under a new address.)
  base.facts = factsOf(all); base.says = crypto.createHash('sha1').update(`${base.addon}\n${all}`).digest('hex').slice(0, 16);
  if (typeof s.infoHash === 'string' && /^[0-9a-f]{40}$/i.test(s.infoHash)) {
    // (as Stremio's apps pass them to the server: "tracker:<address>" and "dht:<hash>")
    const trackers = (Array.isArray(s.sources) ? s.sources : []).map(x => String(x)).filter(x => /^(tracker:(udp|https?|wss?):\/\/[^\s]{3,300}|dht:[0-9a-f]{40})$/i.test(x)).slice(0, 40);
    const fileIdx = Number.isInteger(s.fileIdx) && s.fileIdx >= 0 ? s.fileIdx : -1;
    return { ...base, how: 'torrent', key: `t:${s.infoHash.toLowerCase()}:${fileIdx}`, infoHash: s.infoHash.toLowerCase(), fileIdx, trackers, file: hints.filename ? words(hints.filename, 200) : '' };
  }
  if (typeof s.ytId === 'string' && /^[\w-]{11}$/.test(s.ytId)) return { ...base, how: 'youtube', key: `y:${s.ytId}`, ytId: s.ytId };
  if (typeof s.url === 'string') {
    const m = /^magnet:\?.*xt=urn:btih:([0-9a-f]{40})/i.exec(s.url);
    if (m) return { ...base, how: 'torrent', key: `t:${m[1].toLowerCase()}:-1`, infoHash: m[1].toLowerCase(), fileIdx: -1, trackers: [], file: '' };
    if (/^https?:\/\//i.test(s.url)) {
      const req = (hints.proxyHeaders && hints.proxyHeaders.request) || {};
      const headers = Object.entries(req).filter(([k, v]) => /^[\w-]{1,60}$/.test(k) && typeof v === 'string' && !/[\r\n]/.test(v)).slice(0, 10).map(([k, v]) => `${k}: ${v}\r\n`).join('');
      return { ...base, how: 'url', key: `u:${crypto.createHash('sha1').update(s.url).digest('hex').slice(0, 16)}`, url: s.url, headers };
    }
  }
  return { ...base, how: null, key: `x:${crypto.createHash('sha1').update(JSON.stringify(s).slice(0, 2000)).digest('hex').slice(0, 16)}` };
}
// (A link's key is made from its address, so the same stream with a new link has a new key: `like` finds it by add-on, name and lines.)
const sameAs = (s, like) => !!like && s.addon === like.addon && s.name === like.name && (s.lines || []).join('\n') === like.lines;
export function pick(list, { chosen, group, like } = {}) {
  const ok = list.filter(s => s.playable), live = ok.filter(s => !s.dead); // (`dead`: it didn't play; one chosen by name is tried all the same)
  return ok.find(s => chosen && s.key === chosen) || live.find(s => sameAs(s, like)) || live.find(s => group && s.group === group) || live[0] || null;
}
// Catalogs that are another cut of the ones beside them, by a year or a language chosen there: for Browse, not rows.
const FILTERS = /\bby (year|decade|language|country|genre)\b/i;

/**
 * One source made of add-ons. What is each source's own comes from `o`:
 *   sk, name    its id, and what it is called
 *   person()    whose answers are kept apart (the person, and whatever else changes what they see)
 *   addons()    their add-ons, in order: {base, q, name, manifest, own}
 *   left()      what they left partway, latest first: {type, metaId, videoId, time, duration, at, name, poster}; `next`: a show whose
 *               last episode ({videoId} or {season, episode}) was finished, so the one after it is offered
 *   places(id)  where they are in one title: {at: the video in progress, of(videoId, season, episode): {time, duration, watched}}
 *   saved(type, metaId)   whether a title is in their library (optional: left out, or not known, there is no library button)
 *   rows(), section(key, start)   rows of its own before the catalogs, and one of them in full (optional)
 *   canPlay(stream), torrentsOk(), server()   what the owner's streaming server allows
 */
export function create(o) {
  const { itemOf, episodeOf, seasonsOf, episodesOf } = shape(o.sk);

  // What a person's own calls are kept for a while: `${person}|${what}` -> {at, value}.
  const kept = new Map();
  let keptSize = 0;
  async function keep(what, ms, fn, { shared = false } = {}) {
    // (Shared answers are shared among those who may reach the same add-ons: the owner's home-network ones aren't handed to a friend.)
    const k = `${shared ? (lanOk() ? '*' : '*f') : o.person()}|${what}`, hit = kept.get(k);
    if (hit && !who.fresh() && Date.now() - hit.at < ms) return hit.value;
    const value = await fn();
    let size = 0; try { size = JSON.stringify(value).length; } catch {}
    const old = kept.get(k); if (old) keptSize -= old.size || 0;
    kept.delete(k);
    kept.set(k, { at: Date.now(), value, size });
    keptSize += size;
    // No more than 3,000 answers or 96 MB of them: the oldest go first.
    while (kept.size > 1 && (kept.size > 3000 || keptSize > 96 * 1024 * 1024)) { const first = kept.keys().next().value; keptSize -= kept.get(first).size || 0; kept.delete(first); }
    return value;
  }

  function forgetAnswers(key, what) {
    for (const [k, v] of [...kept]) if (k.startsWith(`${key}|${what}`)) { keptSize -= v.size || 0; kept.delete(k); }
  }

  const catalogs = async () => catalogsOf(await o.addons());
  async function catalogPage(c, start = 0, genre = '') {
    const extra = [genre && `genre=${encodeURIComponent(genre)}`, start && c.skip && `skip=${start}`].filter(Boolean).join('&');
    const j = await keep(`cat|${c.key}|${genre}|${start}`, 10 * 60e3, () => fromAddon(c.addon, 'catalog', c.type, c.id, extra), { shared: true });
    return (j && Array.isArray(j.metas) ? j.metas : []).filter(m => m && m.id && m.type).map(itemOf);
  }

  // A title's full meta: from the first add-on in the person's order that has it.
  const metaOf = async (type, metaId) => (await metaFrom(type, metaId)).meta;
  async function metaFrom(type, metaId) {
    const list = (await o.addons()).filter(a => serves(a.manifest, 'meta', type, metaId));
    for (const a of list) {
      try {
        const j = await keep(`meta|${a.base}${a.q || ''}|${type}|${metaId}`, 30 * 60e3, () => fromAddon(a, 'meta', type, metaId), { shared: true });
        if (j && j.meta && j.meta.id) return { meta: j.meta, own: !!a.own };
      } catch {}
    }
    throw bad('None of your add-ons knows this title.');
  }

  async function home() {
    const [left, cats, first] = await Promise.all([o.left().catch(() => []), catalogs(), o.rows ? o.rows().catch(() => []) : []]);
    const cont = await Promise.all(left.slice(0, 24).map(async x => {
      if (x.next) return upNext(x);
      const m = await metaOf(x.type, x.metaId).catch(() => null);
      if (!m && !x.name) return null; // (no add-on of theirs knows it, and nothing here says what it is)
      const v = m && x.videoId ? (m.videos || []).find(e => e.id === x.videoId) : null;
      const base = v ? episodeOf(m, v) : m ? itemOf(m) : itemOf({ id: x.metaId, type: x.type, name: x.name, poster: x.poster, background: x.background });
      return { ...base, ...(x.videoId && !v ? { id: `${x.type}|${x.metaId}|${x.videoId}` } : {}), viewOffset: begun(x.time), duration: x.duration || base.duration, at: x.at };
    }));
    const rows = await homeRows(cats.filter(c => c.browse && !FILTERS.test(c.title)));
    // The catalogs are the source's own page (one app in the dock, however many add-ons there are);
    // Home gets only what is left partway.
    return { continue: cont.filter(Boolean).slice(0, 12), sections: [], browse: [...first, ...rows].filter(r => r && r.items.length) };
  }

  // The page's rows: twelve at most, asked for a few at a time. A row most of whose titles are in the rows of the same
  // add-on above it is left to Browse, and the next catalog has its place; in the others the titles already shown go last.
  // (Among one add-on's own rows only: a short list of the person's own is shown whatever else is popular.)
  async function homeRows(cats) {
    const rows = [], shown = new Map(); // add-on -> the titles its rows have
    for (let at = 0; at < Math.min(cats.length, 30) && rows.length < 12; at += 12) {
      const part = cats.slice(at, Math.min(at + 12, 30)), pages = await Promise.all(part.map(c => catalogPage(c, 0).catch(() => [])));
      for (const [i, c] of part.entries()) {
        const items = pages[i].slice(0, 24), a = `${c.addon.base}${c.addon.q || ''}`, had = shown.get(a) || shown.set(a, new Set()).get(a);
        const again = items.filter(x => had.has(x.id));
        if (!items.length || rows.length >= 12 || again.length > items.length / 2) continue;
        rows.push({ title: c.title, section: c.key, library: c.title, items: [...items.filter(x => !had.has(x.id)), ...again] });
        for (const x of items) had.add(x.id);
      }
    }
    return rows;
  }

  /** Every catalog that can be looked through, for the Browse page: {key, type, kind, title, genres}. */
  const browsing = async () => (await catalogs()).filter(c => c.browse || c.needsGenre).map(c => ({ key: c.key, type: c.type, kind: kindWord[c.type] || words(c.type, 30), title: c.short, genres: c.genres, ...(c.needsGenre ? { always: true } : {}) }));
  async function section(key, start = 0, group) {
    const own = o.section && await o.section(String(key), start);
    if (own) return own;
    const c = (await catalogs()).find(x => x.key === String(key) && (x.browse || x.needsGenre));
    if (!c) throw bad('That isn’t here any more.');
    const genre = c.genres.includes(group) ? group : c.needsGenre ? c.genres[0] : '';
    const items = await catalogPage(c, c.skip ? start : 0, genre);
    const more = c.skip && items.length > 0;
    return { title: c.title, start, items: !c.skip && start ? [] : items, total: start + items.length + (more ? 1 : 0), open: true, genre };
  }

  async function search(q) {
    const cats = (await catalogs()).filter(c => c.searchable);
    const pages = await Promise.all(cats.slice(0, 12).map(c => keep(`search|${c.key}|${q}`, 5 * 60e3, () => fromAddon(c.addon, 'catalog', c.type, c.id, `search=${encodeURIComponent(q)}`), { shared: true })
      .then(j => (j && Array.isArray(j.metas) ? j.metas : []).filter(m => m && m.id && m.type).map(itemOf)).catch(() => [])));
    const seen = new Set();
    return pages.flat().filter(it => !seen.has(it.id) && seen.add(it.id)).slice(0, 40);
  }

  // Where a title was left, on what the source answered for it: {time, duration, watched}.
  const begun = (t) => t >= 1 ? t : 0; // (a moment in is the next episode waiting, Stremio's own mark: not begun)
  const placed = (it, p) => p ? { ...it, viewOffset: begun(p.time), duration: p.duration || it.duration, ...(p.watched ? { watched: true } : {}) } : it;
  const noPlaces = { at: null, of: () => null };
  async function children(id) {
    const { type, metaId, season } = parseId(id);
    const [m, places] = await Promise.all([metaOf(type, metaId), o.places(metaId).catch(() => noPlaces)]);
    const mark = (ep) => placed(ep, places.of(parseId(ep.id).videoId, ep.parentIndex, ep.index));
    const seasons = seasonsOf(m);
    if (seasons && season == null) {
      // The show page opens on a season with something left: the one with the episode in progress.
      const at = places.at && (m.videos || []).find(v => v.id === places.at);
      return { title: m.name, items: seasons.map(x => at && x.index === (Number(at.season) || 0) ? { ...x, unwatched: 1 } : x) };
    }
    return { title: season != null ? `${m.name} · ${season ? `Season ${season}` : 'Specials'}` : m.name, items: episodesOf(m, season).map(mark) };
  }

  /** A title's page, or (for an episode) the episode. */
  async function info(id) {
    const { type, metaId, videoId, season } = parseId(id);
    const [m, places] = await Promise.all([metaOf(type, metaId), o.places(metaId).catch(() => noPlaces)]);
    if (videoId) {
      const v = (m.videos || []).find(e => e.id === videoId);
      const ep = v ? episodeOf(m, v) : { ...itemOf(m), id, type: 'episode', showId: `${type}|${metaId}`, grandparent: m.name };
      return placed(ep, places.of(videoId, ep.parentIndex, ep.index));
    }
    if (season != null) return { ...itemOf(m), id, type: 'season', title: season ? `Season ${season}` : 'Specials', grandparent: m.name };
    const saved = o.saved ? await o.saved(type, metaId).catch(() => undefined) : undefined;
    const it = { ...itemOf(m), ...(typeof saved === 'boolean' ? { saved } : {}) };
    return it.type === 'show' ? it : placed(it, places.of(null));
  }

  // The episode after this one (in season order, then the next season).
  /** The episode after this one in a title's own list, released already, or null. `ok(v)`: which may be it. */
  function after(m, isIt, ok = () => true) {
    const vids = (m.videos || []).filter(released).sort((a, b) => ((Number(a.season) || 0) - (Number(b.season) || 0)) || ((Number(a.episode ?? a.number) || 0) - (Number(b.episode ?? b.number) || 0)));
    const at = vids.findIndex(isIt);
    return at >= 0 ? vids.slice(at + 1).find(v => ((Number(v.season) || 0) > 0 || !(Number(vids[at].season) > 0)) && ok(v)) || null : null;
  }
  async function nextEpisode(id) {
    const { type, metaId, videoId } = parseId(id);
    if (!videoId) return null;
    const m = await metaOf(type, metaId), next = after(m, v => v.id === videoId);
    return next ? episodeOf(m, next) : null;
  }
  /** Continue, for a show whose last episode was finished: the next one not watched yet, or null (none out, or no add-on knows it). */
  async function upNext(x) {
    const m = await metaOf(x.type, x.metaId).catch(() => null);
    if (!m) return null;
    const p = await o.places(x.metaId).catch(() => noPlaces), of = (v) => p.of(v.id, v.season, v.episode ?? v.number);
    const next = after(m, v => v.id === x.videoId || (x.episode != null && Number(v.season) === Number(x.season) && Number(v.episode ?? v.number) === Number(x.episode)), v => !(of(v) || {}).watched);
    return next ? { ...placed(episodeOf(m, next), of(next)), at: x.at } : null;
  }

  /** Every add-on's streams for one video, each with `playable`: those added here first (they were added to be used), then the account's in its order; an add-on's own best first (lib/versions.js), and the ones that didn't play last of all (`dead`). */
  async function streams(id) {
    const { type, metaId, videoId } = parseId(id);
    const vid = videoId || metaId;
    const list = (await o.addons()).filter(a => serves(a.manifest, 'stream', type, vid)).sort((a, b) => Number(!!b.own) - Number(!!a.own));
    const answers = await Promise.all(list.map(a => keep(`streams|${a.base}${a.q || ''}|${type}|${vid}`, 10 * 60e3, () => fromAddon(a, 'stream', type, vid, '', { timeout: 15000 }))
      .then(j => (j && Array.isArray(j.streams) ? j.streams : []).slice(0, 100).map(s => streamOf(s, a.name)).filter(Boolean)).catch(() => [])));
    // (An add-on can also give an episode's streams with the title itself: used when no other has one.)
    if (!answers.some(l => l.length)) {
      const v = await metaOf(type, metaId).then(m => (m.videos || []).find(x => x.id === vid), () => null);
      if (v && Array.isArray(v.streams)) answers.push(v.streams.slice(0, 100).map(s => streamOf(s, 'Add-on')).filter(Boolean));
    }
    const m = answers.some(l => l.length > 1) ? await metaOf(type, metaId).catch(() => null) : null, v = m && videoId ? (m.videos || []).find(x => x.id === vid) : m;
    const aired = Date.parse((v || {}).released) || 0, cap = config.settings.maxHeight;
    const seen = new Set();
    const all = answers.flatMap(l => ranked(l, { cap, aired })).filter(s => !seen.has(s.key) && seen.add(s.key)).map(s => ({ ...s, playable: o.canPlay(s) }));
    const gone = goneOf(id);
    if (!gone) return all;
    // (Found again by what it says where its address is new, unless two say the same.)
    const isGone = (s) => gone.has(s.key) || ([...gone.values()].some(g => g.says === s.says) && all.filter(x => x.says === s.says).length === 1);
    const marked = all.map(s => isGone(s) ? { ...s, dead: true } : s);
    return [...marked.filter(s => !s.dead), ...marked.filter(s => s.dead)];
  }
  // The versions whose add-on had only a stand-in for them (standIn), a day each: `${person}|${id}` -> Map(key -> {at, says}).
  const goneBy = new Map();
  function goneOf(id) {
    const k = `${o.person()}|${id}`, g = goneBy.get(k);
    if (!g) return null;
    for (const [key, x] of [...g]) if (Date.now() - x.at > 864e5) g.delete(key);
    if (!g.size) { goneBy.delete(k); return null; }
    return g;
  }
  /** This version didn't play: Auto passes over it, and Versions says so. (`st`: from chosenStream; the kind of the episode before stays the one looked for.) */
  function markGone(id, st) {
    const { type, metaId } = parseId(id), k = `${o.person()}|${id}`, g = goneOf(id) || new Map();
    g.set(st.key, { at: Date.now(), says: st.says });
    goneBy.delete(k); goneBy.set(k, g);
    if (goneBy.size > 500) goneBy.delete(goneBy.keys().next().value);
    const gk = `${o.person()}|${type}|${metaId}`;
    if (st.was) groups.set(gk, st.was); else groups.delete(gk);
  }

  // Which stream plays: the one chosen for this video, else one from the add-on and group the
  // last episode of this title played from (as Stremio does), else the first that can play here.
  const choices = new Map(); // `${person}|${id}` -> stream key
  const groups = new Map(); // `${person}|${type}|${metaId}` -> bingeGroup
  const relinked = new Map(); // `${person}|${id}` -> {addon, name, lines}: the stream whose link was refused (dropStreams)
  function choose(id, key) {
    parseId(id);
    if (key === 'auto') { const { type, metaId } = parseId(id); choices.delete(`${o.person()}|${id}`); groups.delete(`${o.person()}|${type}|${metaId}`); return; } // (the first that plays again)
    if (!/^[tuyx]:[\w:-]{1,80}$/.test(String(key))) throw bad('That stream isn’t here any more.', 400);
    choices.set(`${o.person()}|${id}`, String(key));
    relinked.delete(`${o.person()}|${id}`);
    const gone = goneOf(id); if (gone) gone.delete(String(key)); // (asked for by name: tried again)
    if (choices.size > 2000) choices.delete(choices.keys().next().value);
  }
  /**
   * An add-on's link refused by its host before any video (403, 404, 410: an expired or withdrawn address; the stream route).
   * This person's kept answers for this video go, so the add-ons are asked again; the stream that played is remembered, so
   * the try that follows plays the same one with its new link where the add-on still gives it.
   */
  function dropStreams(id, st) {
    const { type, metaId, videoId } = parseId(id);
    const pre = `${o.person()}|streams|`, end = `|${type}|${videoId || metaId}`;
    for (const [k, v] of [...kept]) if (k.startsWith(pre) && k.endsWith(end)) { keptSize -= v.size || 0; kept.delete(k); }
    if (st) {
      relinked.set(`${o.person()}|${id}`, { addon: st.addon, name: st.name, lines: (st.lines || []).join('\n') });
      if (relinked.size > 200) relinked.delete(relinked.keys().next().value);
    }
  }
  async function chosenStream(id) {
    const { type, metaId } = parseId(id);
    const list = await streams(id);
    const st = pick(list, { chosen: choices.get(`${o.person()}|${id}`), like: relinked.get(`${o.person()}|${id}`), group: groups.get(`${o.person()}|${type}|${metaId}`) });
    if (!st) {
      if (list.some(s => s.how === 'torrent') && !o.torrentsOk()) throw bad('Only torrent streams were found for this, and those aren’t switched on for friends here.', 404);
      if (list.some(s => s.how === 'torrent') && !o.server()) throw bad(`These streams need a Stremio streaming server. Add its address in Settings → Sources → ${o.name}.`, 409, 'NO_STREAM_SERVER');
      if (list.some(s => s.playable && s.dead)) { goneBy.delete(`${o.person()}|${id}`); throw bad('None of the versions your add-ons have of this would play.', 404); } // (tried afresh when it is asked for again)
      throw bad(list.length ? 'None of these streams can play here.' : 'None of your add-ons has a stream for this.', 404);
    }
    const gk = `${o.person()}|${type}|${metaId}`, was = groups.get(gk) || '';
    if (st.group) groups.set(gk, st.group);
    return { ...st, list, was, picked: choices.get(`${o.person()}|${id}`) === st.key };
  }
  /** The streams for the player's sheet, and which one plays now. */
  async function streamChoices(id) {
    const { type, metaId } = parseId(id);
    const list = await streams(id);
    const cur = pick(list, { chosen: choices.get(`${o.person()}|${id}`), like: relinked.get(`${o.person()}|${id}`), group: groups.get(`${o.person()}|${type}|${metaId}`) });
    return { chosen: cur ? cur.key : null, auto: !choices.has(`${o.person()}|${id}`), server: !!o.server(), streams: list.map(s => ({ key: s.key, name: s.name, addon: s.addon, lines: s.lines, playable: s.playable, torrent: s.how === 'torrent', ...(s.dead ? { dead: true } : {}) })) };
  }
  // Subtitles from the person's subtitle add-ons: a few per language, at most 40.
  async function addonSubtitles(id) {
    const { type, metaId, videoId } = parseId(id);
    const vid = videoId || metaId;
    const list = (await o.addons()).filter(a => serves(a.manifest, 'subtitles', type, vid));
    const answers = await Promise.all(list.map(a => keep(`subs|${a.base}${a.q || ''}|${type}|${vid}`, 30 * 60e3, () => fromAddon(a, 'subtitles', type, vid, '', { timeout: 8000 }))
      .then(j => (j && Array.isArray(j.subtitles) ? j.subtitles : [])).catch(() => [])));
    const per = new Map(), out = [];
    for (const s of answers.flat()) {
      const url = s && webUrl(s.url, { lan: lanOk() });
      if (!url) continue;
      const lang = String(s.lang || '').slice(0, 12);
      const n = (per.get(lang) || 0) + 1;
      per.set(lang, n);
      if (n > 3 || out.length >= 40) continue;
      out.push({ url, lang, n });
    }
    return out;
  }

  /** What is kept of the people whose key matches goes (signed out, another account or profile, a friend turned away). */
  function forget(match) {
    for (const [k, v] of [...kept]) if (match(k)) { keptSize -= v.size || 0; kept.delete(k); }
    for (const map of [choices, groups, relinked]) for (const k of [...map.keys()]) if (match(k)) map.delete(k);
  }
  const lastKept = (what) => (kept.get(`${o.person()}|${what}`) || {}).value || null;
  const dropKept = (what) => { const k = `${o.person()}|${what}`, v = kept.get(k); if (v) { keptSize -= v.size || 0; kept.delete(k); } };
  return { keep, lastKept, dropKept, forgetAnswers, metaFrom, home, browsing, section, search, children, info, nextEpisode, streams, choose, dropStreams, markGone, chosenStream, streamChoices, addonSubtitles, forget };
}
