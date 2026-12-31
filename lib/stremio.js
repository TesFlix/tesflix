// Stremio: each person's own Stremio account. Stremio holds no films itself: an account is a
// list of add-ons, and lib/addons.js makes the source of them (rows, title pages, streams,
// subtitles). The account's library is Continue, and what is watched here is written back, so
// the person's other Stremio apps carry on from the same place.
//
// A stream is a web address (played like any other), a YouTube video, or a torrent. A torrent
// plays through the owner's Stremio streaming server (the stremio/server container, or the
// Stremio app on a computer, port 11470), which turns it into a web address, as it does for
// Stremio's own apps.
//
// An add-on can also be added here by its manifest link, kept only in this server's settings and
// never sent to Stremio. With those, the account is optional: titles then come from Cinemeta, Stremio's
// public catalog, and nothing is kept of what was watched.
//
// Signing in is Stremio's TV code (link.stremio.com): the code is approved on the person's
// phone, and only the key Stremio returns is kept, per person.
import crypto from 'node:crypto';
import { isLocalHost, webUrl } from './netguard.js';
import * as engine from './addons.js';
import { bad, forFfmpeg, keepManifest, lanOk, parseId, readManifest, withManifest, words } from './addons.js';
import * as config from './config.js';
import * as who from './who.js';
import * as notices from './notices.js';

const API = 'https://api.strem.io/api';
const LINK = 'https://link.stremio.com/api/v2';
export { isLocalHost, webUrl };
export { catalogsOf, forFfmpeg, image, parseId, pick, serves, streamOf, unseal } from './addons.js';
export const { img, itemOf, episodeOf, seasonsOf, episodesOf } = engine.shape('stremio');

const state = () => (config.get() || {}).stremio || {};

// ---- Signing in (each person their own account) --------------------------------------------
const accountOf = (key) => (state().accounts || {})[key] || null;
function setAccount(key, acc) {
  const all = { ...(state().accounts || {}) };
  if (acc) all[key] = acc; else delete all[key];
  config.update({ stremio: { ...state(), accounts: all } });
  accountDown.delete(key);
  mine.forgetAnswers(key, '');
}
const me = () => accountOf(who.acct());
export const signedIn = () => !!me();
// The add-ons a person added here by link: {id, base, name}. The address is a secret (it can carry the add-on's own
// sign-in): it stays on the server, and pages get the name and the host.
const ownOf = (key) => (state().own || {})[key] || [];
/** Is Stremio one of this person's sources: signed in, or with an add-on added by link? */
export const inUse = () => signedIn() || ownOf(who.acct()).length > 0;
export const ownAddons = () => ownOf(who.acct()).map(a => ({ id: a.id, name: a.name, host: new URL(a.base).host }));
export const account = () => (me() || {}).email || '';

async function getJson(url, { timeout = 12000, method = 'GET', body } = {}) {
  const r = await fetch(url, {
    method, signal: AbortSignal.timeout(timeout),
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw bad(`answered ${r.status}`, 502);
  return r.json();
}

// Stremio's own API: {result} or {error: {message, code}}. A key Stremio no longer knows
// (signed out everywhere, the password changed) signs the person out here too.
async function call(method, body) {
  const acc = me();
  if (!acc) throw bad('Sign in to Stremio first.', 401, 'NO_SOURCE');
  let j;
  try { j = await getJson(`${API}/${method}`, { method: 'POST', body: { authKey: acc.authKey, ...body } }); }
  catch { throw bad('Stremio didn’t answer. Try again in a moment.', 502); }
  if (j && j.error) {
    if (signedOutAnswer(j.error)) { setAccount(who.acct(), null); notices.ended(who.acct(), 'stremio'); throw bad('Stremio signed you out. Sign in again in Settings.', 401, 'NO_SOURCE'); }
    throw bad('Stremio didn’t accept that. Try again in a moment.', 502);
  }
  if (!acc.email && method !== 'getUser') learnEmail(who.acct(), acc);
  return j ? j.result : null;
}
/** Stremio's own answer for a key it no longer knows: {code: 1, message: "Session does not exist"} (asked 2026-12-08). Nothing else ends a sign-in. */
export const signedOutAnswer = (e) => !!e && Number(e.code) === 1 && /session does not exist/i.test(String(e.message || ''));
/** For lib/signins.js: Stremio is asked who this person is with their kept key. Resolves when it knows them, or when it
 *  doesn't any more (the sign-in is ended: cleared, the person told); throws when Stremio couldn't be asked. */
export async function proveSignin() {
  if (!signedIn()) return;
  try { await call('getUser', { type: 'GetUser' }); }
  catch (err) { if (signedIn()) throw err; }
}
// The account's email, for Settings, when the sign-in's own ask for it (signInStatus) came back without one: asked again
// behind, with the kept key (a plain call to Stremio), whenever Stremio is used, at most every ten minutes.
const emailAt = new Map(); // person -> when it was last asked for
function learnEmail(key, acc) {
  if (Date.now() - (emailAt.get(key) || 0) < 10 * 60e3) return;
  emailAt.set(key, Date.now());
  getJson(`${API}/getUser`, { method: 'POST', body: { type: 'GetUser', authKey: acc.authKey } }).then((j) => {
    const email = j && j.result && j.result.email, now = accountOf(key);
    if (!email || !now || now.authKey !== acc.authKey || now.email) return;
    const all = { ...(state().accounts || {}) }; all[key] = { ...now, email: String(email).slice(0, 120) };
    config.update({ stremio: { ...state(), accounts: all } }); // (not setAccount: what was kept of the person's add-ons stays)
  }).catch(() => {});
}

const pending = new Map(); // person -> {code, link, until, last, state, message}
/** A code to approve at link.stremio.com. {code, url} */
export async function startSignIn() {
  let j;
  try { j = await getJson(`${LINK}/create?type=Create`); } catch { j = null; }
  const r = j && j.result;
  if (!r || !/^[A-Z0-9]{3,12}$/.test(String(r.code || ''))) throw bad('Stremio didn’t give a code. Try again in a moment.', 502);
  const url = `https://link.stremio.com/${r.code}`;
  pending.set(who.acct(), { code: r.code, url, until: Date.now() + 15 * 60e3, last: 0, state: 'waiting', message: '' });
  return { code: r.code, url };
}
/** How the sign-in is going: {state: 'none'|'waiting'|'done'|'error', message}. */
export async function signInStatus() {
  const key = who.acct(), p = pending.get(key);
  if (!p) return { state: signedIn() ? 'done' : 'none' };
  if (p.state !== 'waiting') { if (p.state === 'done') pending.delete(key); return { state: p.state, message: p.message }; }
  if (Date.now() > p.until) { pending.delete(key); return { state: 'none' }; }
  if (Date.now() - p.last < 2500) return { state: 'waiting' };
  p.last = Date.now();
  try {
    const j = await getJson(`${LINK}/read?type=Read&code=${encodeURIComponent(p.code)}`);
    const authKey = j && j.result && j.result.authKey;
    if (typeof authKey === 'string' && authKey.length > 8) {
      const acc = { authKey, email: '' };
      setAccount(key, acc);
      try { const u = await call('getUser', { type: 'GetUser' }); if (u && u.email) setAccount(key, { ...acc, email: String(u.email).slice(0, 120) }); } catch {}
      p.state = 'done';
    }
  } catch { /* not approved yet, or a dropped connection: the next ask tries again */ }
  return { state: p.state, message: p.message };
}
export async function signOut() {
  const key = who.acct(), acc = accountOf(key);
  pending.delete(key);
  if (acc) await getJson(`${API}/logout`, { method: 'POST', body: { type: 'Logout', authKey: acc.authKey } }).catch(() => {});
  setAccount(key, null);
}

// ---- The streaming server (the owner's) ----------------------------------------------------
export const server = () => state().server || '';
// A torrent plays from the owner's streaming server, so the owner's home connection joins it. For friends that is off
// unless the owner turns it on (Settings → Sources → Stremio): their other streams (direct ones, a debrid service's) play all the same.
export const friendTorrents = () => !!state().friendTorrents;
export function setFriendTorrents(on) { config.update({ stremio: { ...state(), friendTorrents: !!on } }); return !!on; }
export const torrentsOk = () => lanOk() || friendTorrents();
/** The address as typed ("192.168.1.20", "stremio:11470", "http://…"): checked by asking it for its settings. */
export async function setServer(raw) {
  const text = String(raw || '').trim();
  if (!text) { config.update({ stremio: { ...state(), server: '' } }); return ''; }
  let u;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`); } catch { throw bad('That isn’t an address. Try one like 192.168.1.20:11470.', 400); }
  if (!/^https?:$/.test(u.protocol)) throw bad('That isn’t an address. Try one like 192.168.1.20:11470.', 400);
  if (!u.port && u.protocol === 'http:') u.port = '11470';
  const base = u.origin;
  try {
    const j = await getJson(`${base}/settings`, { timeout: 6000 });
    if (!j || !(j.options || j.values)) throw new Error('not it');
  } catch { throw bad(`No Stremio streaming server answered at ${base}. Is it running, on port 11470?`, 400); }
  config.update({ stremio: { ...state(), server: base } });
  return base;
}

export const canPlay = (st) => !!st && (st.how === 'url' || st.how === 'youtube' || (st.how === 'torrent' && !!server() && torrentsOk()));

// ---- Add-ons ---------------------------------------------------------------------------------
const mine = engine.create({ sk: 'stremio', name: 'Stremio', person: () => who.acct(), addons: () => addons(), left: () => left(), places: (id) => places(id), canPlay: (st) => canPlay(st), torrentsOk: () => torrentsOk(), server: () => server(),
  saved: async (type, metaId) => signedIn() ? (await library()).some(x => x && x._id === metaId && !x.removed) : undefined });
export const { home, browsing, section, search, children, info, nextEpisode, streams, choose, dropStreams, markGone, chosenStream, streamChoices, addonSubtitles } = mine;
/** The add-ons in a person's collection, in their order, as {base, name, manifest}. */
export function addonsOf(result) {
  const list = (result && Array.isArray(result.addons)) ? result.addons : [];
  const out = [];
  for (const a of list) {
    const m = a && a.manifest;
    const t = String((a && a.transportUrl) || '');
    if (!m || !/\/manifest\.json(\?.*)?$/.test(t)) continue;
    const { base, q } = engine.linkOf(t) || {};
    if (!base) continue;
    out.push({ base, ...(q ? { q } : {}), name: String(m.name || 'Add-on').slice(0, 60), manifest: m });
  }
  return out;
}
const accountAddons = () => mine.keep('addons', 10 * 60e3, async () => addonsOf(await call('addonCollectionGet', { type: 'AddonCollectionGet', update: true })));

// ---- Add-ons added by link -------------------------------------------------------------------
const MAX_OWN = 10;
const CINEMETA = { base: 'https://v3-cinemeta.strem.io', name: 'Cinemeta' };
/** A manifest link as pasted (https, http or Stremio's own stremio://), as the add-on's base address. */
export function baseOf(raw) {
  const text = String(raw || '').trim().replace(/^stremio:\/\//i, 'https://');
  let u = null;
  try { u = new URL(text); } catch {}
  if (!u || !/^https?:$/.test(u.protocol)) throw bad('Paste the add-on’s manifest link. It starts with http and ends in manifest.json.', 400);
  if (/\/configure\/?$/.test(u.pathname)) throw bad('That’s the add-on’s setup page. Finish the setup there, then copy its manifest link.', 400);
  if (!/\/manifest\.json$/.test(u.pathname)) throw bad('That isn’t a manifest link. It ends in manifest.json.', 400);
  if (u.username || u.password) throw bad('A link with a name and password before the address can’t be used.', 400);
  return `${u.origin}${u.pathname.replace(/\/manifest\.json$/, '')}`;
}
const askedWith = (raw) => new URL(String(raw).trim().replace(/^stremio:\/\//i, 'https://')).search; // (what follows the link's "?": some add-ons keep their settings there)
function setOwn(key, list) {
  const all = { ...(state().own || {}) };
  if (list.length) all[key] = list; else delete all[key];
  config.update({ stremio: { ...state(), own: all } });
}
/** Add one by its link, once it has answered. {id, name} */
export async function addAddon(raw) {
  const key = who.acct(), base = baseOf(raw), q = askedWith(raw);
  const manifest = await readManifest(base, q);
  const list = ownOf(key), was = list.find(a => a.base === base && (a.q || '') === q); // (added again: the same one, its name brought up to date)
  if (!was && list.length >= MAX_OWN) throw bad(`You can add up to ${MAX_OWN} add-ons by link. Remove one first.`, 400);
  const one = { id: was ? was.id : crypto.randomBytes(4).toString('hex'), base, ...(q ? { q } : {}), name: words(manifest.name, 60) || 'Add-on' };
  setOwn(key, was ? list.map(a => a === was ? one : a) : [...list, one]);
  keepManifest(one, manifest);
  mine.forgetAnswers(key, 'streams|');
  return { id: one.id, name: one.name };
}
export function removeAddon(id) {
  const key = who.acct(), list = ownOf(key), gone = list.find(a => a.id === id);
  if (!gone) return;
  setOwn(key, list.filter(a => a !== gone));
  engine.dropManifest(gone);
}
/** This person's add-ons: the account's in its order (Cinemeta alone without one), then those added here (`own`). */
const accountDown = new Map(); // person -> when Stremio last didn't answer
async function addons() {
  const added = ownOf(who.acct());
  if (!added.length) return accountAddons();
  const key = who.acct(), last = () => mine.lastKept('addons'); // (Stremio not answering: what it last said, and not asked again for a minute)
  const account = !signedIn() ? null : Date.now() - (accountDown.get(key) || 0) < 60e3 ? last() : accountAddons().catch(() => { accountDown.set(key, Date.now()); return last(); });
  const [first, ...own] = await Promise.all([Promise.resolve(account).then(async l => l || [await withManifest(CINEMETA, false)]), ...added.map(a => withManifest(a, true))]);
  const at = (a) => a.base + (a.q || ''), here = new Set(added.map(at));
  return [...first.filter(a => a && !here.has(at(a))), ...own.filter(Boolean)];
}

// The person's Stremio library (what they added, and what they watched without adding).
const library = () => mine.keep('library', 60e3, async () => {
  const r = await call('datastoreGet', { collection: 'libraryItem', ids: [], all: true });
  return Array.isArray(r) ? r : [];
});
/** Continue: what was left partway, latest first (Stremio's own rule). */
export function continueOf(items) {
  return items.filter(x => x && x.type !== 'other' && (!x.removed || x.temp) && x.state && x.state.timeOffset > 0)
    .sort((a, b) => String((b.state || {}).lastWatched || b._mtime || '').localeCompare(String((a.state || {}).lastWatched || a._mtime || '')));
}
const left = async () => continueOf(await library()).slice(0, 12).map(x => ({
  type: x.type, metaId: x._id, videoId: x.state.video_id && x.state.video_id !== x._id ? x.state.video_id : null, name: x.name, poster: x.poster,
  time: x.state.timeOffset / 1000, duration: x.state.duration / 1000, at: Date.parse(x.state.lastWatched || x._mtime || '') || undefined }));
// Where they are in one title: Stremio keeps one place for each, a film's or the episode watched last.
async function places(metaId) {
  const x = (await library()).find(i => i && i._id === metaId), st = x && x.state;
  if (!st) return { at: null, of: () => null };
  const here = { time: st.timeOffset / 1000, duration: st.duration / 1000 };
  return { at: st.video_id || null, of: (videoId) => videoId ? (st.video_id === videoId ? here : null) : (!st.video_id || st.video_id === metaId) && st.timeOffset > 0 ? here : null };
}

/** Where ffmpeg reads a stream from: {url, headers} or {ytId}. */
export function addressOf(st, base = server()) {
  if (st.how === 'youtube') return { ytId: st.ytId };
  if (st.how === 'torrent') {
    if (!torrentsOk()) throw bad('Torrent streams aren’t switched on for friends here.', 403);
    if (!base) throw bad('Add your Stremio streaming server’s address in Settings → Sources → Stremio.', 409, 'NO_STREAM_SERVER');
    const q = new URLSearchParams(st.trackers.map(t => ['tr', t]));
    return { url: `${base}/${st.infoHash}/${st.fileIdx}${q.toString() ? `?${q}` : ''}`, headers: '' };
  }
  if (st.how === 'url') {
    // An add-on that answers with the streaming server's own address on the machine it runs on.
    // (The owner's own add-ons only: a friend's add-on doesn't get to choose a path on the owner's streaming server.)
    const local = lanOk() && /^https?:\/\/(127\.0\.0\.1|localhost):11470(\/.*)?$/i.exec(st.url);
    if (local && base) return { url: `${base}${local[2] || '/'}`, headers: st.headers };
    if (!webUrl(st.url, { lan: lanOk() })) throw bad('That stream’s address can’t be used here.', 400);
    return forFfmpeg(st.url, st.headers);
  }
  throw bad('That stream can’t play here.', 400);
}

// ---- Progress, written back to the person's Stremio library --------------------------------
// The same fields Stremio's apps write (stremio-core: LibraryItem). Everything else about the
// item is kept as it was; a title not in the library yet is added as Stremio adds one that was
// only watched (removed, temp), so it shows in Continue without joining their library.
export function progressed(item, { meta, videoId, timeSec, durationSec, now = new Date(), finished = false, nextId = null }) {
  const base = item || {
    _id: meta.id, name: String(meta.name || ''), type: meta.type, poster: meta.poster || null, posterShape: meta.posterShape || 'poster',
    removed: true, temp: true, _ctime: now.toISOString(), behaviorHints: {},
    state: { lastWatched: null, timeWatched: 0, timeOffset: 0, overallTimeWatched: 0, timesWatched: 0, flaggedWatched: 0, duration: 0, video_id: null, watched: null, noNotif: false },
  };
  const st = { ...base.state };
  const ms = Math.max(0, Math.round(timeSec * 1000));
  st.lastWatched = now.toISOString();
  st.video_id = videoId || meta.id;
  if (durationSec > 0) st.duration = Math.round(durationSec * 1000);
  if (finished) { st.timeOffset = 0; st.timesWatched = (st.timesWatched || 0) + 1; if (!videoId) st.flaggedWatched = 1; }
  else st.timeOffset = ms;
  if (finished && nextId) { st.video_id = nextId; st.timeOffset = 1; st.duration = 0; } // (the next episode, a moment in: so it stays in Continue, here and in Stremio's own apps)
  return { ...base, _mtime: now.toISOString(), state: st };
}
/** Marked watched or unwatched from a card: the place is forgotten, so the title leaves Continue (Stremio's own
 *  rule: something left partway). Watched also counts a film as seen, as finishing it does. An episode's own
 *  tick in Stremio's apps is kept in a field of the whole series, which is left as it was. */
export function marked(item, { watched, videoId, now = new Date() }) {
  const st = { ...item.state, timeOffset: 0 };
  if (watched) { st.timesWatched = (st.timesWatched || 0) + 1; if (!videoId) st.flaggedWatched = 1; }
  return { ...item, _mtime: now.toISOString(), state: st };
}
export async function setWatched(id, watched) {
  if (!signedIn()) throw bad('Sign in to Stremio to keep what you’ve watched.', 400);
  const { metaId, videoId } = parseId(id);
  const got = await call('datastoreGet', { collection: 'libraryItem', ids: [metaId], all: false });
  const item = (Array.isArray(got) ? got : []).find(x => x && x._id === metaId);
  if (!item || !item.state) return; // (never played here: nothing is kept about it)
  await call('datastorePut', { collection: 'libraryItem', changes: [marked(item, { watched, videoId })] });
  mine.dropKept('library');
  lastSave.delete(`${who.acct()}|${id}`);
}
const lastSave = new Map();
export async function progress(id, stateName, timeSec, durationSec) {
  const { type, metaId, videoId } = parseId(id);
  if (!signedIn()) return; // (add-ons added by link alone: there is no library to keep it in)
  const k = `${who.acct()}|${id}`;
  if (stateName === 'playing' && Date.now() - (lastSave.get(k) || 0) < 60e3) return;
  if (stateName === 'playing' && timeSec < 30) return; // (only once something has been watched)
  lastSave.set(k, Date.now());
  if (lastSave.size > 2000) lastSave.delete(lastSave.keys().next().value);
  const finished = stateName === 'stopped' && durationSec > 0 && timeSec > durationSec * 0.9;
  const [got, from] = await Promise.all([call('datastoreGet', { collection: 'libraryItem', ids: [metaId], all: false }), mine.metaFrom(type, metaId).catch(() => ({ meta: { id: metaId, type, name: '' } }))]);
  const meta = from.own ? { ...from.meta, poster: null } : from.meta; // (a picture's address from an add-on added here can carry its link: not sent to Stremio)
  const item = (Array.isArray(got) ? got : []).find(x => x && x._id === metaId) || null;
  const next = finished && videoId ? await nextEpisode(id).catch(() => null) : null;
  await call('datastorePut', { collection: 'libraryItem', changes: [progressed(item, { meta: { ...meta, type }, videoId, timeSec, durationSec, finished, nextId: next ? parseId(next.id).videoId : null })] });
  mine.dropKept('library');
}
/** In their Stremio library or out of it, as Stremio's apps mark it. What was watched stays with the item. */
export async function setSaved(id, on) {
  if (!signedIn()) throw bad('Sign in to Stremio to use its library.', 400);
  const { type, metaId } = parseId(id), now = new Date();
  const got = await call('datastoreGet', { collection: 'libraryItem', ids: [metaId], all: false });
  let item = (Array.isArray(got) ? got : []).find(x => x && x._id === metaId);
  if (!item && !on) return;
  if (!item) {
    const from = await mine.metaFrom(type, metaId), made = progressed(null, { meta: { ...from.meta, type, ...(from.own ? { poster: null } : {}) }, timeSec: 0, durationSec: 0, now });
    item = { ...made, state: { ...made.state, lastWatched: null, video_id: null } }; // (added, not watched)
  }
  await call('datastorePut', { collection: 'libraryItem', changes: [{ ...item, removed: !on, temp: false, _mtime: now.toISOString() }] });
  mine.dropKept('library');
}

/** A friend who is switched off or declined: their sign-in here, and what is kept of it in memory, goes. */
export function forget(uid) {
  const m = who.keyOf(uid);
  config.dropKeys('stremio', m);
  mine.forget(m); engine.forgetManifests(m);
  for (const map of [pending, accountDown, lastSave]) for (const k of [...map.keys()]) if (m(k)) map.delete(k);
}
