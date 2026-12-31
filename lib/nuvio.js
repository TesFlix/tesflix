// Nuvio (nuvio.tv): each person's own Nuvio account. Like Stremio's, it holds no films: it has up to six profiles, each a
// list of add-ons (lib/addons.js makes the source of them), a library, and a place in what was watched. What is watched
// here is written back, so the person's other Nuvio apps carry on from the same place.
//
// Signing in is Nuvio's TV code: a QR code opened on the phone and approved there. What Nuvio returns is kept per person: a
// key that lasts about an hour, and the one that renews it, which is new at every renewal (so there is one renewal at a
// time, and the new one is kept at once). No password is typed here.
//
// Nuvio's server is a Supabase one: its accounts under /auth/v1, its tables and functions under /rest/v1. It says itself
// where those are (/.well-known/nuvio). A server of one's own (github.com/NuvioMedia/self-host) works the same: NUVIO_SERVER.
//
// Add-ons and profiles are only read. The functions that replace a whole list (sync_push_addons, sync_push_profiles,
// sync_push_library) are never called: a short list sent by mistake would delete the rest.
import crypto from 'node:crypto';
import * as engine from './addons.js';
import { bad, parseId, words } from './addons.js';
import { addressOf, canPlay, server, torrentsOk } from './stremio.js'; // (a torrent plays through the owner's one streaming server, whichever app its add-on is in)
import { readCapped } from './netguard.js';
import * as config from './config.js';
import * as notices from './notices.js';
import { stage } from './stage.js';
import * as who from './who.js';

export const on = () => stage('NUVIO') !== 'off';
const home0 = () => String(process.env.NUVIO_SERVER || 'https://api.nuvio.tv').trim().replace(/\/+$/, '');

const state = () => (config.get() || {}).nuvio || {};
// {server, access, until, refresh, email, profile, profileName}
const accountOf = (key) => { const a = (state().accounts || {})[key]; return a && a.server === home0() ? a : null; }; // (a sign-in belongs to the server that gave it)
function setAccount(key, acc) {
  const all = { ...(state().accounts || {}) };
  if (acc) all[key] = acc; else delete all[key];
  config.update({ nuvio: { ...state(), accounts: all } });
}
const me = () => accountOf(who.acct());
export const signedIn = () => on() && !!me();
/** Is Nuvio one of this person's sources: signed in, with a profile chosen? */
export const inUse = () => signedIn() && me().profile > 0;
export const account = () => (me() || {}).email || '';
export const profileName = () => (me() || {}).profileName || '';

// ---- Nuvio's server ------------------------------------------------------------------------
const down = () => bad('Nuvio didn’t answer. Try again in a moment.', 502);
/** One request: {status, body}. A redirect isn't followed: the keys go to this server alone. Throws when there is no answer. */
async function ask(url, { method = 'GET', headers = {}, body, timeout = 15000 } = {}) {
  let r, text;
  try {
    r = await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
    text = (await readCapped(r, 8 * 1024 * 1024)).toString('utf8');
  } catch { throw down(); }
  let j = null;
  try { j = text ? JSON.parse(text) : null; } catch { if (r.ok) throw down(); }
  return { status: r.status, body: j };
}
/** What a server says of itself, read: {base, key, link} or null when it isn't a Nuvio server. */
export function serverOf(j, from) {
  if (!j || j.service !== 'nuvio' || typeof j.publishable_key !== 'string' || !/^[\x21-\x7e]{10,4000}$/.test(j.publishable_key)) return null;
  let u, f;
  try { u = new URL(j.backend_url); f = new URL(from); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || (f.protocol === 'https:' && u.protocol !== 'https:')) return null;
  const base = `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  // (Nuvio's own server says "self_hosted" too, and has no /link page: its page is on nuvio.tv.)
  return { base, key: j.publishable_key, link: j.self_hosted && u.hostname !== 'api.nuvio.tv' ? `${base}/link` : 'https://nuvio.tv/link', qr: !j.capabilities || j.capabilities.tv_login !== false };
}
let known = null; // {from, at, value}
async function nuvio() {
  const from = home0();
  if (known && known.from === from && Date.now() - known.at < 6 * 3600e3) return known.value;
  try {
    const r = await ask(`${from}/.well-known/nuvio`), value = r.status === 200 ? serverOf(r.body, from) : null;
    if (!value) throw down();
    known = { from, at: Date.now(), value };
    return value;
  } catch (e) { if (known && known.from === from) return known.value; throw e; } // (what it said before still stands)
}
const withKey = (s, token) => ({ apikey: s.key, Authorization: `Bearer ${token || s.key}` });

// ---- The sign-in kept ----------------------------------------------------------------------
/** Nuvio saying a sign-in is over. Nothing else ends one: not a timeout, not a 5xx, not another refusal. */
export function refusedRenewal(status, body) {
  if (![400, 401, 403].includes(status) || !body) return false;
  const code = String(body.error_code || body.code || body.error || ''), said = String(body.msg || body.message || body.error_description || '').toLowerCase();
  return ['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired', 'user_not_found', 'user_banned'].includes(code) || /refresh token (is not valid|not found)|invalid refresh token/.test(said);
}
const fromTokens = (j) => j && typeof j.access_token === 'string' && typeof j.refresh_token === 'string' && j.access_token && j.refresh_token
  ? { access: j.access_token, refresh: j.refresh_token, until: Date.now() + (Number(j.expires_in) > 0 ? Number(j.expires_in) : 3600) * 1000 } : null;

const renewing = new Map(); // person -> the renewal under way (its key is good for one)
function renew(key) {
  if (renewing.has(key)) return renewing.get(key);
  const going = (async () => {
    const was = accountOf(key), s = await nuvio();
    if (!was) throw bad('Sign in to Nuvio first.', 401, 'NO_SOURCE');
    const r = await ask(`${s.base}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: s.key }, body: { refresh_token: was.refresh } });
    const now = accountOf(key);
    if (!now || now.refresh !== was.refresh) throw bad('Sign in to Nuvio first.', 401, 'NO_SOURCE'); // (signed out, or in afresh, meanwhile)
    if (refusedRenewal(r.status, r.body)) { drop(key); notices.ended(key, 'nuvio'); throw bad('Nuvio signed you out. Sign in again in Settings.', 401, 'NO_SOURCE'); }
    const t = r.status === 200 ? fromTokens(r.body) : null;
    if (!t) throw down();
    setAccount(key, { ...now, ...t });
    return t.access;
  })().finally(() => renewing.delete(key));
  renewing.set(key, going);
  return going;
}
async function token(key) {
  const acc = accountOf(key);
  if (!acc) throw bad('Sign in to Nuvio first.', 401, 'NO_SOURCE');
  return Date.now() < acc.until - 60e3 ? acc.access : renew(key);
}
/** A call as the person. A key refused early (the clock, a restart of Nuvio's) is renewed once. */
async function call(path, { method = 'POST', body } = {}) {
  const key = who.acct(), s = await nuvio();
  const go = async (t) => ask(`${s.base}${path}`, { method, body, headers: withKey(s, t) });
  let r = await go(await token(key));
  if (r.status === 401) r = await go(await renew(key));
  if (r.status < 200 || r.status > 299) throw r.status >= 500 ? down() : bad('Nuvio didn’t accept that. Try again in a moment.', 502);
  return r.body;
}
const rpc = (name, body = {}) => call(`/rest/v1/rpc/${name}`, { body });
const rowsOf = (j) => Array.isArray(j) ? j.filter(x => x && typeof x === 'object') : [];

/** For lib/signins.js: the sign-in renewed. Resolves when it holds, or when Nuvio ended it (cleared, the person told); throws when Nuvio couldn't be asked. */
export async function proveSignin() {
  if (!signedIn()) return;
  try { await renew(who.acct()); } catch (err) { if (signedIn()) throw err; }
}

// ---- Signing in ----------------------------------------------------------------------------
const pending = new Map(); // person -> {code, nonce, url, until, every, last, asking, state, message}
/** A code to approve on a phone: {code, url, at}. `at`: the page to open without the camera. */
export async function startSignIn() {
  const s = await nuvio(), nonce = crypto.randomBytes(24).toString('base64url');
  if (!s.qr) throw bad('This Nuvio server has no QR sign-in.', 400);
  const r = await ask(`${s.base}/rest/v1/rpc/start_device_login_session`, { method: 'POST', headers: withKey(s), body: { p_device_nonce: nonce, p_redirect_base_url: s.link, p_device_type: 'tv', p_device_name: 'TesFlix' } });
  const d = rowsOf(r.body)[0] || (r.body && !Array.isArray(r.body) ? r.body : {});
  let url = null;
  try { url = new URL(d.verification_uri_complete); } catch {}
  if (r.status !== 200 || !d.device_code || !/^[A-Z0-9-]{4,12}$/i.test(String(d.user_code || '')) || !url || url.origin !== new URL(s.link).origin) throw bad('Nuvio didn’t give a code. Try again in a moment.', 502); // (the phone is only ever sent to Nuvio's own page)
  const ends = Date.parse(d.expires_at || '');
  pending.set(who.acct(), { code: String(d.device_code), nonce, until: ends > Date.now() ? Math.min(ends, Date.now() + 15 * 60e3) : Date.now() + 5 * 60e3, every: Math.min(15, Math.max(3, Number(d.poll_interval_seconds) || 3)) * 1000, last: 0, state: 'waiting' });
  return { code: String(d.user_code).toUpperCase(), url: url.href, at: s.link.replace(/^https?:\/\//, '') };
}
/** How the sign-in is going: {state: 'none'|'waiting'|'profile'|'done'}. 'profile': signed in, a profile to choose. */
export async function signInStatus() {
  const key = who.acct(), p = pending.get(key);
  const now = () => ({ state: inUse() ? 'done' : signedIn() ? 'profile' : 'none' });
  if (!p) return now();
  if (Date.now() > p.until) { pending.delete(key); return now(); }
  if (p.asking || Date.now() - p.last < p.every - 500) return { state: 'waiting' };
  p.last = Date.now(); p.asking = true;
  try {
    const s = await nuvio();
    if (p.state === 'waiting') {
      const r = await ask(`${s.base}/rest/v1/rpc/poll_tv_login_session`, { method: 'POST', headers: withKey(s), body: { p_code: p.code, p_device_nonce: p.nonce } });
      const said = String((rowsOf(r.body)[0] || {}).status || '').toLowerCase();
      if (r.status === 200 && ['expired', 'rejected', 'denied', 'cancelled', 'used'].includes(said)) { pending.delete(key); return { state: 'none' }; }
      if (said !== 'approved') return { state: 'waiting' };
      p.state = 'approved';
    }
    const r = await ask(`${s.base}/functions/v1/tv-logins-exchange`, { method: 'POST', headers: withKey(s), body: { code: p.code, device_nonce: p.nonce } });
    const t = r.status === 200 ? fromTokens(r.body) : null;
    if (!t) { if (r.status >= 400 && r.status < 500) pending.delete(key); return { state: r.status >= 400 && r.status < 500 ? 'none' : 'waiting' }; }
    if (pending.get(key) !== p) return now(); // (another sign-in was started, or it was put away)
    pending.delete(key); drop(key);
    setAccount(key, { server: home0(), ...t, email: '', profile: 0, profileName: '' });
    const [u, list] = await Promise.all([call('/auth/v1/user', { method: 'GET' }).catch(() => null), profiles().catch(() => [])]);
    if (u && u.email && accountOf(key)) setAccount(key, { ...accountOf(key), email: words(u.email, 120) });
    if (list.length === 1 && !list[0].locked) await setProfile(list[0].id); // (nothing to choose)
    return now();
  } catch { return { state: pending.has(key) ? 'waiting' : now().state }; } // (a dropped connection: the next ask tries again)
  finally { p.asking = false; }
}
function drop(key) {
  setAccount(key, null);
  mine.forget(k => k.startsWith(`${key}|`));
}
/** Signed out here alone: their other Nuvio apps stay signed in. */
export async function signOut() {
  const key = who.acct(), acc = accountOf(key);
  pending.delete(key);
  if (acc) { try { const s = await nuvio(); await ask(`${s.base}/auth/v1/logout?scope=local`, { method: 'POST', headers: withKey(s, await token(key)), timeout: 6000 }); } catch {} }
  drop(key);
}

// ---- Profiles ------------------------------------------------------------------------------
/** The account's profiles: {id, name, locked, on, shares, avatar}. `locked`: it has a PIN (setProfile). `shares`: it uses the first profile's add-ons. */
export function profilesOf(rows, current = 0) {
  const list = rowsOf(rows).filter(p => Number.isInteger(p.profile_index) && p.profile_index > 0).sort((a, b) => a.profile_index - b.profile_index)
    .map(p => ({ id: p.profile_index, name: words(p.name, 60) || `Profile ${p.profile_index}`, locked: !!p.pin_enabled, on: p.profile_index === current, shares: p.profile_index !== 1 && !!p.uses_primary_addons, avatar: { id: words(p.avatar_id, 100), url: words(p.avatar_url, 1000) } }));
  return list.length ? list : [{ id: 1, name: 'Profile 1', locked: false, on: current === 1, shares: false }]; // (an account that has never opened Nuvio's app has none listed yet)
}
// Their pictures: one of the profile's own, or one of Nuvio's set, named there by its id.
let faces = null; // {server, at, of: Map id -> address}
async function faceOf({ id, url }) {
  if (url || !id) return url || '';
  if (!faces || faces.server !== home0() || Date.now() - faces.at > 6 * 3600e3) {
    const s = await nuvio(), rows = rowsOf(await rpc('get_avatar_catalog').catch(() => null));
    if (rows.length || !faces || faces.server !== home0()) faces = { server: home0(), at: rows.length ? Date.now() : Date.now() - 6 * 3600e3 + 60e3, of: new Map(rows.filter(r => r.id && r.storage_path).map(r => [String(r.id), /^https?:/.test(r.storage_path) ? String(r.storage_path) : `${s.base}/storage/v1/object/public/avatars/${String(r.storage_path).replace(/^\/+/, '')}`])) };
  }
  return faces.of.get(id) || '';
}
/** The account's profiles, each with its picture (`face`: its address; `pic`: the same through this server, for pages). */
export async function profiles() {
  const rows = await rpc('sync_pull_profiles'), list = profilesOf(rows, (me() || {}).profile);
  await Promise.all(list.map(async p => { p.face = p.avatar ? await faceOf(p.avatar).catch(() => '') : ''; p.pic = p.face ? img(p.face) : null; }));
  return Object.assign(list, { listed: rowsOf(rows).length > 0 });
}
export const profilePic = () => { const f = (me() || {}).face; return f ? img(f) : null; };
/** Use this profile. One with a PIN needs it: Nuvio checks it, and it is kept nowhere here. */
export async function setProfile(id, pin) {
  const key = who.acct(), p = (await profiles()).find(x => x.id === Number(id));
  if (!p) throw bad('That profile isn’t there any more.', 404);
  if (p.locked) {
    if (!/^\d{4}$/.test(String(pin || ''))) throw bad(`${p.name} needs its PIN.`, 400, 'PIN');
    const r = rowsOf(await rpc('verify_profile_pin', { p_profile_id: p.id, p_pin: String(pin) }))[0] || {};
    if (r.unlocked !== true) {
      const mins = Math.ceil(Number(r.retry_after_seconds) / 60);
      throw mins > 0 ? bad(`Too many tries. Try again in ${mins} ${mins === 1 ? 'minute' : 'minutes'}.`, 429, 'PIN_WAIT') : bad('Wrong PIN', 400, 'WRONG_PIN');
    }
  }
  if (accountOf(key)) setAccount(key, { ...accountOf(key), profile: p.id, profileName: p.name, face: p.face });
}

// ---- Its add-ons, library and places -------------------------------------------------------
/** The add-ons as Nuvio lists them, those switched on, in their order: {base, q, name}. */
export function addonsOf(rows) {
  const seen = new Set(), out = [];
  for (const r of rowsOf(rows).filter(r => r.enabled !== false).sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))) {
    const at = engine.linkOf(String(r.url || '').trim().replace(/^stremio:\/\//i, 'https://'));
    if (!at || seen.has(at.base + at.q)) continue;
    seen.add(at.base + at.q);
    out.push({ ...at, name: words(r.name, 60) });
  }
  return out.slice(0, 40);
}
const prof = () => me().profile;
/** The profile in use, from the account's own list. One deleted in Nuvio: the only one left takes its place, else another has to be chosen. */
async function profileNow() {
  const key = who.acct(), list = await profiles(), p = list.find(x => x.id === prof());
  if (p && (p.name !== me().profileName || p.face !== (me().face || ''))) setAccount(key, { ...accountOf(key), profileName: p.name, face: p.face }); // (renamed in Nuvio, or another picture)
  if (p || !list.listed) return p; // (an empty list doesn't say it was deleted)
  if (list.length === 1 && !list[0].locked) { await setProfile(list[0].id); return list[0]; }
  setAccount(key, { ...accountOf(key), profile: 0, profileName: '' });
  throw bad('That Nuvio profile was deleted. Choose another.', 404, 'NO_SOURCE');
}
// (Nuvio not answering: what it last said stands in, so what plays goes on playing.)
const orLast = (what, ms, fn) => mine.keep(what, ms, fn).catch(e => { const was = signedIn() && mine.lastKept(what); if (was) return was; throw e; });
async function addons() {
  const list = await orLast('addons', 10 * 60e3, async () => {
    const p = await profileNow();
    return addonsOf(await call(`/rest/v1/addons?select=*&profile_id=eq.${p && p.shares ? 1 : prof()}&order=sort_order`, { method: 'GET' }));
  });
  return (await Promise.all(list.map(a => engine.withManifest(a, false)))).filter(Boolean);
}
const TYPE_OK = /^[a-z][a-z0-9_]{1,20}$/;
const progressRows = () => orLast('progress', 60e3, async () => rowsOf(await rpc('sync_pull_watch_progress', { p_profile_id: prof(), p_limit: 500 })));
const watchedRows = () => orLast('watched', 5 * 60e3, async () => rowsOf(await rpc('sync_pull_watched_items', { p_profile_id: prof(), p_page: 1, p_page_size: 5000 })));
const libraryRows = () => orLast('library', 5 * 60e3, async () => rowsOf(await rpc('sync_pull_library', { p_profile_id: prof(), p_limit: 500, p_offset: 0 })).filter(x => x.content_id && TYPE_OK.test(x.content_type)));

const DONE = 0.9; // (the part of a title after which Nuvio counts it as watched)
const isDone = (x) => Number(x.duration) > 0 && Number(x.position) >= Number(x.duration) * DONE;
const epOf = (x) => x.season != null && x.episode != null;
/** Continue: the last thing watched of each title, latest first: its place if it was left partway, or, of a show whose last
 *  episode was finished, that episode (`next`: the one after it is offered, lib/addons.js upNext). `ticks`: what was watched. */
export function continueOf(rows, ticks = []) {
  const seen = new Set(), out = [], when = (t) => Number(t) || Date.parse(t) || 0;
  const all = [...rowsOf(rows), ...rowsOf(ticks).map(x => ({ ...x, last_watched: when(x.watched_at), ticked: true }))].filter(x => x.content_id && TYPE_OK.test(x.content_type));
  // (A season ticked at once has one time for all of it: the furthest episode counts as the last.)
  all.sort((a, b) => when(b.last_watched) - when(a.last_watched) || (Number(b.season) || 0) - (Number(a.season) || 0) || (Number(b.episode) || 0) - (Number(a.episode) || 0));
  for (const x of all) {
    if (seen.has(x.content_id)) continue;
    seen.add(x.content_id);
    if ((x.ticked || isDone(x)) && epOf(x) && Number(x.season) > 0) { out.push({ next: true, type: x.content_type, metaId: String(x.content_id), videoId: x.video_id || null, season: x.season, episode: x.episode, at: when(x.last_watched) || undefined }); continue; }
    if (x.ticked || isDone(x) || !(Number(x.position) > 0)) continue;
    const vid = x.video_id && x.video_id !== x.content_id ? String(x.video_id) : epOf(x) ? `${x.content_id}:${x.season}:${x.episode}` : null; // (the way most add-ons name an episode)
    out.push({ type: x.content_type, metaId: String(x.content_id), videoId: vid, time: Number(x.position) / 1000, duration: Number(x.duration) / 1000 || 0, at: Number(x.last_watched) || undefined });
  }
  return out;
}
/** Where they are in one title, from what was left partway and what was watched: {at, of(videoId, season, episode)}. */
export function placesOf(progress, watched, metaId) {
  const left = rowsOf(progress).filter(x => x.content_id === metaId).sort((a, b) => Number(b.last_watched) - Number(a.last_watched));
  const seen = rowsOf(watched).filter(x => x.content_id === metaId);
  const isIt = (x, videoId, s, e) => videoId ? (!!x.video_id && x.video_id === videoId) || (epOf(x) && s != null && e != null && Number(x.season) === Number(s) && Number(x.episode) === Number(e)) : !epOf(x);
  return {
    at: left[0] && !isDone(left[0]) ? left[0].video_id || null : null,
    of(videoId, s, e) {
      const l = left.find(x => isIt(x, videoId, s, e)), w = seen.some(x => isIt(x, videoId, s, e)) || (!!l && isDone(l));
      if (!l && !w) return null;
      return { time: l && !isDone(l) ? Number(l.position) / 1000 : 0, duration: l ? Number(l.duration) / 1000 || 0 : 0, watched: w };
    },
  };
}
const { itemOf, img } = engine.shape('nuvio');
const libraryItem = (x) => itemOf({ id: x.content_id, type: x.content_type, name: x.name, poster: x.poster, background: x.background, description: x.description, releaseInfo: x.release_info, genres: x.genres });
const LIBRARY = 'library';

const mine = engine.create({
  sk: 'nuvio', name: 'Nuvio', person: () => `${who.acct()}|p${(me() || {}).profile || 0}`,
  addons, canPlay, torrentsOk, server,
  left: async () => { const [p, w] = await Promise.all([progressRows(), watchedRows().catch(() => [])]); return continueOf(p, w); },
  saved: async (type, metaId) => (await libraryRows()).some(x => x.content_id === metaId && x.content_type === type),
  places: async (metaId) => { const [p, w] = await Promise.all([progressRows().catch(() => []), watchedRows().catch(() => [])]); return placesOf(p, w, metaId); },
  rows: async () => { const l = await libraryRows(); return [{ title: 'Library', section: LIBRARY, library: 'Library', items: l.slice(0, 24).map(libraryItem) }]; },
  section: async (key, start) => { if (key !== LIBRARY) return null; const l = await libraryRows(); return { title: 'Library', start, items: l.slice(start, start + 100).map(libraryItem), total: l.length, open: true }; },
});
export const { browsing, section, search, children, info, nextEpisode, streams, choose, dropStreams, markGone, chosenStream, streamChoices, addonSubtitles } = mine;
/** Its rows. (The add-ons first: that is where a deleted profile shows, and the places are asked for after it.) */
export async function home() { await addons(); return mine.home(); }
export { addressOf };
export { image, forFfmpeg } from './addons.js';

// ---- Written back --------------------------------------------------------------------------
/** What an item is called in Nuvio: {content_id, content_type, video_id, season, episode, key, title}. */
async function named(id) {
  const { type, metaId, videoId } = parseId(id);
  const m = await mine.metaFrom(type, metaId).then(r => r.meta, () => null);
  const v = videoId && m ? (m.videos || []).find(x => x.id === videoId) : null, tail = /:(\d+):(\d+)$/.exec(videoId || '');
  const season = v ? v.season ?? null : tail ? Number(tail[1]) : null, episode = v ? v.episode ?? v.number ?? null : tail ? Number(tail[2]) : null;
  const ep = videoId && season != null && episode != null;
  return { content_id: metaId, content_type: type, video_id: videoId || metaId, ...(ep ? { season: Number(season), episode: Number(episode) } : {}), key: ep ? `${metaId}_s${Number(season)}e${Number(episode)}` : metaId, title: words((v && (v.title || v.name)) || (m && m.name), 200), loose: !!videoId && !ep };
}
const lastSave = new Map();
export async function progress(id, stateName, timeSec, durationSec) {
  const at = Date.now(), profile = prof(), k = `${who.acct()}|p${profile}|${id}`;
  if (!(durationSec >= 60) || !(timeSec >= 30)) return; // (a live channel, a clip, or only just begun)
  if (stateName === 'playing' && at - (lastSave.get(k) || 0) < 60e3) return;
  lastSave.delete(k); lastSave.set(k, at);
  if (lastSave.size > 2000) lastSave.delete(lastSave.keys().next().value);
  const { key, title, loose, ...what } = await named(id);
  if (loose) return; // (a video with no episode number would be kept as the whole title's place)
  await rpc('sync_push_watch_progress', { p_profile_id: profile, p_entries: [{ ...what, position: Math.round(Math.min(timeSec, durationSec) * 1000), duration: Math.round(durationSec * 1000), last_watched: at }] }); // (Nuvio itself marks what is past 90% as watched)
  mine.dropKept('progress');
  if (timeSec >= durationSec * DONE) mine.dropKept('watched');
}
/** Marked watched or not from a card: its place goes, so it leaves Continue, and Nuvio's own tick is set or taken off. */
export async function setWatched(id, watched) {
  const { key, title, loose, video_id, ...what } = await named(id), profile = prof();
  if (loose) return;
  if (watched) await rpc('sync_push_watched_items', { p_profile_id: profile, p_items: [{ ...what, title, watched_at: Date.now() }] });
  else await rpc('sync_delete_watched_items', { p_profile_id: profile, p_keys: [{ content_id: what.content_id, ...(what.season != null ? { season: what.season, episode: what.episode } : {}) }] });
  await rpc('sync_delete_watch_progress', { p_profile_id: profile, p_keys: [key] });
  lastSave.delete(`${who.acct()}|p${profile}|${id}`);
  mine.dropKept('progress'); mine.dropKept('watched');
}

/** In their Nuvio library or out of it: this title alone (the call that sends a whole list replaces all of it, and is never used). */
export async function setSaved(id, on) {
  const { type, metaId } = parseId(id), profile = prof();
  if (!on) await rpc('sync_delete_library_items', { p_profile_id: profile, p_keys: [{ content_id: metaId, content_type: type }] });
  else {
    const { meta: m, own } = await mine.metaFrom(type, metaId), pic = (u) => typeof u === 'string' && /^https?:/.test(u) && !own ? words(u, 1000) : null;
    await rpc('sync_push_library_items', { p_profile_id: profile, p_items: [{ content_id: metaId, content_type: type, name: words(m.name, 200), poster: pic(m.poster), poster_shape: 'POSTER', background: pic(m.background), description: words(m.description, 2000), release_info: words(m.releaseInfo, 60), imdb_rating: Number(m.imdbRating) || null, genres: (Array.isArray(m.genres) ? m.genres : []).slice(0, 10).map(g => words(g, 40)), added_at: Date.now() }] });
  }
  mine.dropKept('library');
}

/** A friend who is switched off or declined: their sign-in here, and what is kept of it in memory, goes. */
export function forget(uid) {
  const m = who.keyOf(uid);
  config.dropKeys('nuvio', m);
  mine.forget(m); engine.forgetManifests(m);
  for (const map of [pending, renewing, lastSave]) for (const k of [...map.keys()]) if (m(k)) map.delete(k);
}
