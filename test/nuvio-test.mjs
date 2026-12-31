// Nuvio (lib/nuvio.js, public/nuvio.js): signing in with a code approved on a phone, its profiles, their add-ons, and the place
// in what is watched, read and written back. A made-up Nuvio server and add-ons stand in, on this machine; nothing is asked
// of nuvio.tv. Then the pages in a real Chrome (skipped without one).
// Usage: node test/nuvio-test.mjs   (part of npm test)     SHOTS=<folder>: pictures of each page.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PHONE, VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-nuvio-'));
fs.writeFileSync(path.join(dir, 'tesflix.json'), '{}');
const PORT = 18196, NPORT = 18197, BASE = `http://127.0.0.1:${PORT}`, NUVIO = `http://127.0.0.1:${NPORT}`;
Object.assign(process.env, { CONFIG_DIR: dir, PORT: String(PORT), ACCESS_CODE: 'DEV', UPDATE_CHECK: '0', YTDLP_AUTOUPDATE: '0', PUBLIC_URL: '', SPOTIFY: '0', NETFLIX: '0', PRIMEVIDEO: '0', APPLETV: '0', PLEX_URL: 'http://127.0.0.1:9', NUVIO_SERVER: NUVIO });
delete process.env.NUVIO;
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };

// ---- A made-up Nuvio ------------------------------------------------------------------------------------------
const KEY = 'sb_publishable_made_up_key', day = 864e5, t0 = Date.now();
const nv = { down: false, approved: false, denied: false, exchanges: 0, refresh: 'r1', access: 'a1', n: 1, renewals: 0, early: false, ended: false, pushes: [], watchedPush: [], deletes: [], unwatched: [], logout: '', asked: [], nonce: '', bad: [],
  profiles: [{ profile_index: 1, name: 'Alex', uses_primary_addons: false, pin_enabled: false }, { profile_index: 2, name: 'Kids', uses_primary_addons: true, pin_enabled: false }, { profile_index: 3, name: 'Private', uses_primary_addons: false, pin_enabled: true }],
  addons: { 1: [{ url: `${NUVIO}/cat/manifest.json`, name: 'Films', enabled: true, sort_order: 1 }, { url: `${NUVIO}/st/manifest.json?key=s3cret&x=1`, name: 'Streams', enabled: true, sort_order: 2 }, { url: `${NUVIO}/off/manifest.json`, name: 'Off', enabled: false, sort_order: 0 }] },
  progress: { 1: [
    { content_id: 'tt2', content_type: 'series', video_id: 'tt2:1:2', season: 1, episode: 2, position: 600000, duration: 3000000, last_watched: t0 - day, progress_key: 'tt2_s1e2' },
    { content_id: 'tt2', content_type: 'series', video_id: 'tt2:1:1', season: 1, episode: 1, position: 2990000, duration: 3000000, last_watched: t0 - 2 * day, progress_key: 'tt2_s1e1' },
    { content_id: 'tt3', content_type: 'movie', video_id: 'tt3', season: null, episode: null, position: 6900000, duration: 7000000, last_watched: t0, progress_key: 'tt3' }], 2: [] },
  watched: { 1: [{ content_id: 'tt3', content_type: 'movie', title: 'Harbour Light', season: null, episode: null, watched_at: t0 }], 2: [] },
  library: { 1: [{ content_id: 'tt1', content_type: 'movie', name: 'Saltmarsh', poster: `${NUVIO}/p/1.svg`, background: `${NUVIO}/p/b1.svg`, genres: ['Drama'], release_info: '2024' }], 2: [] } };
const TITLES = [['tt1', 'movie', 'Saltmarsh'], ['tt3', 'movie', 'Harbour Light'], ['tt4', 'movie', 'The Long Field'], ['tt5', 'movie', 'Low Water'], ['tt6', 'movie', 'Northbound'], ['tt7', 'movie', 'Paper Kites']];
const meta = (id, type, name) => ({ id, type, name, poster: `${NUVIO}/p/${id.slice(2)}.svg`, background: `${NUVIO}/p/b${id.slice(2)}.svg`, releaseInfo: '2024', runtime: '115 min', description: `${name}, made up for this test.`, genres: ['Drama'],
  ...(type === 'series' ? { videos: [[1, 1], [1, 2], [1, 3], [2, 1]].map(([s, e]) => ({ id: `${id}:${s}:${e}`, season: s, episode: e, title: `Part ${e}`, released: '2024-01-01T00:00:00Z', ...(s === 2 ? { streams: [{ name: 'With the title', url: `${NUVIO}/v/with.mp4` }] } : {}) })) } : {}) });
const read = (req) => new Promise(r => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url, NUVIO), body = await read(req), say = (status, j) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(j === undefined ? '' : JSON.stringify(j)); };
  // Its add-ons. (The one with "?key=" answers only when that comes with every ask.)
  if (u.pathname === '/cat/manifest.json') return say(200, { id: 'cat', name: 'Films add-on', resources: ['catalog', 'meta'], types: ['movie', 'series'], idPrefixes: ['tt'], catalogs: [{ type: 'movie', id: 'top', name: 'Popular', extra: [{ name: 'search' }] }, { type: 'series', id: 'top', name: 'Popular' }] });
  if (u.pathname.startsWith('/cat/catalog/movie/')) return say(200, { metas: TITLES.filter(t => !/search=/.test(u.pathname) || t[2].toLowerCase().includes(decodeURIComponent(/search=([^.]+)/.exec(u.pathname)[1]))).map(t => meta(...t)) });
  if (u.pathname.startsWith('/cat/catalog/series/')) return say(200, { metas: [meta('tt2', 'series', 'Ferry Road')] });
  if (u.pathname.startsWith('/cat/meta/')) { const id = decodeURIComponent(u.pathname.split('/').pop()).replace('.json', ''), t = [...TITLES, ['tt2', 'series', 'Ferry Road']].find(x => x[0] === id); return t ? say(200, { meta: meta(...t) }) : say(404, {}); }
  if (u.pathname.startsWith('/st/')) {
    if (u.searchParams.get('key') !== 's3cret' || u.searchParams.get('x') !== '1') { nv.bad.push(req.url); return say(403, {}); }
    if (u.pathname === '/st/manifest.json') return say(200, { id: 'st', name: 'Streams add-on', resources: ['stream'], types: ['movie', 'series'], idPrefixes: ['tt'], catalogs: [] });
    return say(200, { streams: /tt2(%3A|:)2/.test(u.pathname) ? [] : [{ name: 'Streams', title: '1080p', url: `${NUVIO}/v/a.mp4` }] });
  }
  if (u.pathname.startsWith('/off/')) { nv.bad.push(req.url); return say(200, {}); }
  if (u.pathname.startsWith('/p/')) { const wide = u.pathname.includes('/b'), n = parseInt(u.pathname.replace(/\D/g, ''), 10) || 1; res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${wide ? 1280 : 300}" height="${wide ? 720 : 450}"><rect width="100%" height="100%" fill="hsl(${n * 47},45%,38%)"/><circle cx="50%" cy="60%" r="90" fill="hsl(${n * 47 + 40},60%,60%)"/></svg>`); }
  if (nv.down) return say(503, {});
  if (u.pathname === '/.well-known/nuvio') return say(200, { version: 1, service: 'nuvio', self_hosted: true, backend_url: NUVIO, publishable_key: KEY, capabilities: { tv_login: true } });
  if (req.headers.apikey !== KEY) return say(401, { message: 'No API key found in request' });
  const auth = String(req.headers.authorization || '').replace('Bearer ', ''), name = u.pathname.split('/').pop();
  nv.asked.push(name);
  if (name === 'start_device_login_session') { nv.nonce = body.p_device_nonce; return body.p_device_nonce.length >= 12 && body.p_redirect_base_url === `${NUVIO}/link` && body.p_device_type === 'tv' ? say(200, [{ device_code: 'device-code-1', user_code: 'K7M2QX', verification_uri_complete: `${NUVIO}/link?code=K7M2QX`, expires_at: new Date(Date.now() + 300e3).toISOString(), poll_interval_seconds: 3 }]) : say(400, {}); }
  if (name === 'poll_tv_login_session') return body.p_code === 'device-code-1' && body.p_device_nonce === nv.nonce ? say(200, [{ status: nv.denied ? 'rejected' : nv.approved ? 'approved' : 'pending' }]) : say(400, {});
  if (name === 'tv-logins-exchange') { nv.exchanges++; if (!nv.approved || body.code !== 'device-code-1' || body.device_nonce !== nv.nonce) return say(400, { error: 'TV login not approved or expired' }); nv.approved = false; return say(200, { access_token: nv.access, refresh_token: nv.refresh, token_type: 'bearer', expires_in: 3600 }); }
  if (u.pathname === '/auth/v1/token') {
    nv.renewals++; await wait(60);
    if (nv.ended || body.refresh_token !== nv.refresh) return say(400, { code: 400, error_code: nv.ended ? 'refresh_token_not_found' : 'refresh_token_already_used', msg: 'Invalid Refresh Token' });
    nv.n++; nv.refresh = `r${nv.n}`; nv.access = `a${nv.n}`; nv.early = false;
    return say(200, { access_token: nv.access, refresh_token: nv.refresh, expires_in: 3600 });
  }
  if (auth !== nv.access || nv.early) return say(401, { code: 'PGRST301', message: 'JWT expired' });
  const p = body.p_profile_id;
  if (name === 'user') return say(200, { email: 'alex@example.com' });
  if (name === 'logout') { nv.logout = u.search; return say(204); }
  if (name === 'sync_pull_profiles') return say(200, nv.profiles);
  if (name === 'addons') return say(200, nv.addons[/eq\.(\d)/.exec(u.search)[1]] || []);
  if (name === 'sync_pull_library') return say(200, nv.library[p] || []);
  if (name === 'sync_pull_watch_progress') return say(200, nv.progress[p] || []);
  if (name === 'sync_pull_watched_items') return say(200, nv.watched[p] || []);
  if (name === 'sync_push_watch_progress') { nv.pushes.push(body); return say(204); }
  if (name === 'sync_push_watched_items') { nv.watchedPush.push(body); return say(204); }
  if (name === 'sync_delete_watch_progress') { nv.deletes.push(body); nv.progress[p] = (nv.progress[p] || []).filter(x => !body.p_keys.includes(x.progress_key)); return say(204); }
  if (name === 'sync_delete_watched_items') { nv.unwatched.push(body); return say(204); }
  say(404, {});
});
await new Promise(r => srv.listen(NPORT, '127.0.0.1', r));

await import('../server.js');
const nuvio = await import('../lib/nuvio.js'), config = await import('../lib/config.js'), whoM = await import('../lib/who.js'), { friendAllowed } = await import('../lib/friends.js');
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/healthz`)).status) break; } catch {} await wait(100); }
const screen = async (car) => {
  let cookie = '';
  const req = async (method, p, body) => {
    const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', 'X-TC-Car': car, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
    for (const sc of r.headers.getSetCookie()) cookie = sc.split(';')[0];
    const text = await r.text(); let b = null; try { b = JSON.parse(text); } catch {}
    return { status: r.status, body: b, text };
  };
  await req('POST', '/api/login', { code: 'DEV' });
  return { req, get cookie() { return cookie; } };
};
const a = await screen('scr-nuvio-front-01');
const get = async (p) => (await a.req('GET', p)).body;
const acc = () => ((config.get().nuvio || {}).accounts || {}).owner;
const refusal = async (fn) => { try { await fn(); return ''; } catch (e) { return `${e.status} ${e.message}`; } };
const settled = async () => { for (let i = 0; i < 40; i++) { const s = await get('/api/nuvio/signin'); if (s.state !== 'waiting') return s.state; await wait(300); } return 'waiting'; };

// ---- Reading what it says ------------------------------------------------------------------------------------
{
  const said = { service: 'nuvio', backend_url: 'https://n.test/', publishable_key: KEY };
  ok(nuvio.serverOf(said, 'https://n.test').link === 'https://nuvio.tv/link' && nuvio.serverOf({ ...said, self_hosted: true }, 'https://n.test').link === 'https://n.test/link' && nuvio.serverOf({ ...said, backend_url: 'https://api.nuvio.tv', self_hosted: true }, 'https://api.nuvio.tv').link === 'https://nuvio.tv/link', 'a server says where it is; the phone goes to nuvio.tv, or to a server of one’s own');
  ok(!nuvio.serverOf({ ...said, service: 'x' }, 'https://n.test') && !nuvio.serverOf({ ...said, backend_url: 'http://n.test' }, 'https://n.test') && !nuvio.serverOf({ ...said, backend_url: 'file:///x' }, 'https://n.test') && !nuvio.serverOf({ ...said, publishable_key: 'a\r\nb: c d e' }, 'https://n.test') && !nuvio.serverOf(null, 'https://n.test'), 'one that isn’t Nuvio’s, or sends a secure address on to a plain one, is refused');
  ok(nuvio.refusedRenewal(400, { error_code: 'refresh_token_not_found' }) && nuvio.refusedRenewal(400, { msg: 'Invalid Refresh Token: Refresh Token Not Found' }) && !nuvio.refusedRenewal(500, { error_code: 'refresh_token_not_found' }) && !nuvio.refusedRenewal(429, { msg: 'Too many requests' }) && !nuvio.refusedRenewal(400, { msg: 'Database error' }) && !nuvio.refusedRenewal(401, null), 'only Nuvio saying a sign-in is over ends it');
  const rows = nuvio.addonsOf([{ url: 'stremio://b.test/x/manifest.json', sort_order: 2 }, { url: 'https://a.test/manifest.json?k=1', name: 'A', sort_order: 1 }, { url: 'https://a.test/manifest.json?k=1', sort_order: 3 }, { url: 'https://c.test', sort_order: 4 }, { url: 'https://d.test/manifest.json', enabled: false }, { url: 'nonsense' }, null]);
  ok(rows.map(r => r.base + r.q).join() === 'https://a.test?k=1,https://b.test/x,https://c.test', 'add-ons in Nuvio’s order, with what follows a link’s “?”; none twice, none switched off');
  ok(nuvio.profilesOf([]).length === 1 && nuvio.profilesOf(null)[0].id === 1, 'an account with no profile listed yet has its first');
  const c = nuvio.continueOf([{ content_id: 'x', content_type: 'series', season: 1, episode: 4, position: 5000, duration: 100000, last_watched: 5 }, ...nv.progress[1]]);
  ok(c.map(x => x.metaId).join() === 'tt2,x' && c[1].videoId === 'x:1:4' && c[0].time === 600, 'Continue is each title’s last thing watched, if it was left partway, latest first');
}

// ---- Signing in ----------------------------------------------------------------------------------------------
ok((await get('/api/session')).nuvioOk === true && !(await get('/api/sources')).sources.some(s => s.id === 'nuvio') && (await get('/api/nuvio/signin')).state === 'none', 'offered on this server, and nobody’s until they sign in');
let r = (await a.req('POST', '/api/nuvio/signin', {})).body;
ok(r.code === 'K7M2QX' && r.url === `${NUVIO}/link?code=K7M2QX` && r.at === `127.0.0.1:${NPORT}/link` && /<svg/.test(r.qr) && !JSON.stringify(r).includes('device-code') && !JSON.stringify(r).includes(nv.nonce), 'a code and its QR; what redeems it stays on the server');
ok((await get('/api/nuvio/signin')).state === 'waiting' && !nv.exchanges, 'not approved yet: waiting');
nv.denied = true; ok((await settled()) === 'none', 'turned down on the phone: a new code is needed'); nv.denied = false;
await a.req('POST', '/api/nuvio/signin', {});
nv.approved = true;
ok((await settled()) === 'profile' && nv.exchanges === 1 && acc().email === 'alex@example.com', 'approved: signed in, and a profile to choose');
ok(!(await get('/api/sources')).sources.some(s => s.id === 'nuvio'), 'not a source before a profile is chosen');
const list = (await get('/api/nuvio/profiles')).profiles;
ok(list.map(p => `${p.name}${p.locked ? '*' : ''}`).join() === 'Alex,Kids,Private*' && !list.some(p => p.on), 'its profiles, one with a PIN');
r = await a.req('POST', '/api/nuvio/profile', { id: 3 });
ok(r.status === 400 && /has a PIN/.test(r.body.error) && !acc().profile, 'one with a PIN is refused, in words');
await a.req('POST', '/api/nuvio/profile', { id: 1 });
r = await a.req('GET', '/api/sources');
const src = r.body.sources.find(s => s.id === 'nuvio');
ok(src && src.profile === 'Alex' && src.detail === 'Signed in as alex@example.com' && src.server === '' && !/"(a1|r1)"|s3cret/.test(r.text), 'chosen: Nuvio is a source, and pages never get its keys or an add-on’s link');

// ---- Its rows, titles and places -----------------------------------------------------------------------------
r = await a.req('GET', '/api/src/nuvio/home');
const h = r.body;
ok(h.browse.map(x => `${x.title}:${x.items.length}`).join() === 'Library:1,Popular Movies:6,Popular Series:1' && h.sections.length === 0, 'its library, then its add-ons’ catalogs');
ok(h.continue.length === 1 && h.continue[0].id === 'series|tt2|tt2:1:2' && h.continue[0].sk === 'nuvio' && h.continue[0].viewOffset === 600 && h.continue[0].title === 'Part 2' && h.continue[0].at === nv.progress[1][0].last_watched, 'Continue: the episode left partway, where it was left; a finished film isn’t there');
ok(!r.text.includes(NUVIO) && !nv.bad.length, 'pictures come through the server; an add-on’s “?…” goes on every ask, and one switched off is never asked');
ok((await get('/api/src/nuvio/section/library')).items[0].title === 'Saltmarsh' && (await get('/api/src/nuvio/search?q=field')).items.map(i => i.title).join() === 'The Long Field', 'the library in full, and search');
const eps = (await get(`/api/src/nuvio/children/${encodeURIComponent('series|tt2|#1')}`)).items;
ok(eps.length === 3 && eps[0].watched && !eps[0].viewOffset && eps[1].viewOffset === 600 && !eps[1].watched && !eps[2].watched, 'a season: what was finished is ticked, and what was left has its place');
ok((await get(`/api/src/nuvio/item/${encodeURIComponent('movie|tt3')}`)).watched === true, 'a film watched is ticked');
ok((await nuvio.chosenStream('movie|tt1')).url === `${NUVIO}/v/a.mp4` && (await nuvio.chosenStream('series|tt2|tt2:2:1')).url === `${NUVIO}/v/with.mp4`, 'a stream from the add-on that gives them; from the title itself when none has one');
const img = await a.req('GET', h.browse[1].items[0].poster);
ok(img.status === 200 && (await a.req('GET', '/api/src/nuvio/img?u=aHR0cDovLzEyNy4wLjAuMS8')).status >= 400, 'its pictures open; an address that isn’t one of ours doesn’t');

// ---- Written back --------------------------------------------------------------------------------------------
await nuvio.progress('series|tt2|tt2:1:3', 'playing', 95, 3000); await nuvio.progress('series|tt2|tt2:1:3', 'playing', 105, 3000);
await nuvio.progress('movie|tt1', 'stopped', 5, 7000); await nuvio.progress('movie|tt1', 'playing', 500, 0);
ok(nv.pushes.length === 1 && nv.pushes[0].p_profile_id === 1 && JSON.stringify(nv.pushes[0].p_entries.map(({ last_watched, ...x }) => x)) === JSON.stringify([{ content_id: 'tt2', content_type: 'series', video_id: 'tt2:1:3', season: 1, episode: 3, position: 95000, duration: 3000000 }]), 'where they are is saved as Nuvio’s apps save it, once a minute; the first seconds and a live channel aren’t');
await nuvio.progress('movie|tt1', 'stopped', 6900, 7000);
ok(nv.pushes[1].p_entries[0].video_id === 'tt1' && !('season' in nv.pushes[1].p_entries[0]) && nv.pushes[1].p_entries[0].position === 6900000, 'a film finished is saved at its end, and Nuvio ticks it');
await a.req('POST', '/api/src/nuvio/watched', { id: 'series|tt2|tt2:1:2', watched: true });
ok(nv.watchedPush[0].p_items[0].episode === 2 && nv.watchedPush[0].p_items[0].title === 'Part 2' && nv.deletes[0].p_keys.join() === 'tt2_s1e2' && !(await get('/api/src/nuvio/home')).continue.length, 'marked watched from a card: ticked in Nuvio, and out of Continue');
await a.req('POST', '/api/src/nuvio/watched', { id: 'movie|tt3', watched: false });
ok(JSON.stringify(nv.unwatched[0].p_keys) === '[{"content_id":"tt3"}]' && nv.deletes[1].p_keys.join() === 'tt3', 'marked unwatched: the tick is taken off');
ok(!nv.asked.some(x => /^sync_push_(addons|profiles|library|collections)$|delete_profile/.test(x)), 'nothing that replaces a whole list in Nuvio is ever called');

// ---- Another profile, and the keys ---------------------------------------------------------------------------
await a.req('POST', '/api/nuvio/profile', { id: 2 });
r = await get('/api/src/nuvio/home');
ok(r.browse.map(x => x.title).join() === 'Popular Movies,Popular Series' && !r.continue.length, 'another profile: its own library and places, and the first one’s add-ons where it shares them');
await a.req('POST', '/api/nuvio/profile', { id: 1 });
const n0 = nv.renewals;
config.update({ nuvio: { accounts: { owner: { ...acc(), until: Date.now() - 1000 } } } });
await whoM.withValues({ fresh: true }, () => Promise.all([nuvio.home(), nuvio.home(), nuvio.profiles()]));
ok(nv.renewals === n0 + 1 && acc().refresh === nv.refresh && acc().access === nv.access && acc().profile === 1, 'a key that ran out is renewed once however many wait for it, and the new one kept');
nv.early = true;
ok((await nuvio.profiles()).length === 3 && nv.renewals === n0 + 2, 'one refused early is renewed too');
nv.down = true;
ok(/^502 Nuvio didn’t answer/.test(await refusal(() => nuvio.proveSignin())) && nuvio.signedIn(), 'Nuvio not answering ends nothing');
r = await whoM.withValues({ fresh: true }, () => nuvio.home());
ok(r.browse.length === 3 && (await nuvio.chosenStream('movie|tt4')).url, '…and what it last said stands in: its rows and add-ons still work');
nv.down = false;
const friend = whoM.make('friend', '88', null);
ok(!whoM.run(friend, () => nuvio.signedIn()) && friendAllowed('POST', '/api/nuvio/signin') && friendAllowed('GET', '/api/nuvio/profiles') && friendAllowed('POST', '/api/nuvio/profile') && !friendAllowed('POST', '/api/nuvio/profiles') && !friendAllowed('GET', '/api/nuvio/anything'), 'a friend signs in to their own; the owner’s isn’t theirs');
config.update({ nuvio: { accounts: { ...config.get().nuvio.accounts, 'f:88': { ...acc() } } } });
nuvio.forget('88');
ok(Object.keys(config.get().nuvio.accounts).join() === 'owner', 'a friend turned away: their sign-in goes, and only theirs');
process.env.NUVIO_SERVER = 'http://127.0.0.1:9';
ok(!nuvio.signedIn(), 'a sign-in is for the server that gave it');
process.env.NUVIO_SERVER = NUVIO; process.env.NUVIO = '0';
ok((await a.req('GET', '/api/nuvio/signin')).status === 404 && (await get('/api/session')).nuvioOk === false && !(await get('/api/sources')).sources.some(s => s.id === 'nuvio'), 'NUVIO=0: not on this server');
delete process.env.NUVIO;

// ---- The pages -----------------------------------------------------------------------------------------------
const chrome = findChrome();
if (!chrome) console.log('(no Chrome here: the pages were not looked at)');
else {
  const shots = process.env.SHOTS, br = await startChrome(chrome);
  try {
    for (const [label, d] of [['vehicle', VEHICLE], ['phone', PHONE]]) {
      await nuvio.signOut();
      const s = await screen(`scr-nuvio-${label}-01`), t = await openTab(br, d, { base: BASE, reduced: true });
      await t.s('Network.setCookie', { name: s.cookie.split('=')[0], value: s.cookie.slice(s.cookie.indexOf('=') + 1), url: BASE });
      const shot = async (n) => { if (shots) { await wait(600); fs.writeFileSync(path.join(shots, `${label}-${n}.png`), Buffer.from((await t.s('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } };
      const wide = () => t.ev('document.documentElement.scrollWidth > innerWidth');
      await t.go(''); await t.until('!!document.querySelector("#dock a, .sc-body, #view > *")', 10000); await wait(500);
      await t.ev('(()=>{const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="Not now"&&x.offsetParent);if(b)b.click();location.hash="#/nuvio-signin"})()');
      await t.until('!!document.querySelector(".kind-nuvio") && !!document.querySelector(".code-tiles")', 10000);
      ok(/K.*7.*M.*2.*Q.*X/s.test(await t.ev('document.querySelector(".code-tiles").textContent')) && !(await wide()), `${label}: the sign-in shows a QR code and the code to type`);
      await shot('1-signin');
      nv.approved = true;
      await t.until('document.querySelectorAll("#sheet .who-p").length === 3', 15000);
      ok((await t.ev('document.querySelectorAll("#sheet .who-lock").length')) === 1, `${label}: approved, and the profiles open by themselves, the one with a PIN marked`);
      await shot('2-profiles');
      await t.ev('document.querySelectorAll("#sheet .who-p")[2].click()'); await t.until('/has a PIN/.test(document.querySelector("#sheet").textContent)', 5000);
      await t.ev('document.querySelector("[data-ws-close]").click()'); await wait(200);
      await t.ev('document.querySelector("#nv-pick").click()'); await t.until('document.querySelectorAll("#sheet .who-p").length === 3', 5000);
      ok(true, `${label}: the one with a PIN says why it can’t be used, and another can be chosen`);
      nv.progress[1] = [{ content_id: 'tt2', content_type: 'series', video_id: 'tt2:1:2', season: 1, episode: 2, position: 600000, duration: 3000000, last_watched: t0 - day, progress_key: 'tt2_s1e2' }];
      await t.ev('document.querySelectorAll("#sheet .who-p")[0].click()');
      await t.until('location.hash === "#/nuvio" && document.querySelectorAll("#st-body .card").length >= 9', 10000);
      const page = await t.ev('JSON.stringify({h:[...document.querySelectorAll("#st-body h2")].map(x=>x.textContent.trim()).join(), who:(b=>b?Math.round(b.getBoundingClientRect().height):0)(document.querySelector("#nv-who")), dock:!!document.querySelector(\'#dock a[href="#/nuvio"]\')})');
      ok(/"h":"Continue,Library,Popular Movies,Popular Series"/.test(page) && JSON.parse(page).who >= 44 && !(await wide()), `${label}: Nuvio’s page: Continue, the library and the catalogs, with the profile button (${page})`);
      await shot('3-page');
      await t.ev('document.querySelector("#st-body h2 a[href*=library]").click()'); await t.until('/Saltmarsh/.test(document.querySelector("#view").textContent) && /Library/.test(document.querySelector("#view h1").textContent)', 8000);
      ok(true, `${label}: a row’s heading opens it in full`);
      await t.ev('location.hash="#/show/nuvio/" + encodeURIComponent("series|tt2")'); await t.until('/Part 2/.test(document.querySelector("#view").textContent)', 10000);
      ok(true, `${label}: a show opens on its season with the episode left partway`);
      await shot('4-show');
      await t.ev('location.hash="#/settings/source/nuvio"'); await t.until('!!document.querySelector("[data-act=nv-signout]")', 8000);
      ok(/ProfileAlex/.test((await t.ev('document.querySelector("[data-act=nv-profile]").textContent')).replace(/\s/g, '')) && !(await wide()), `${label}: Settings has the profile, the streaming server and signing out`);
      await shot('5-settings');
      await t.ev('location.hash="#/settings/sources"'); await wait(700); await shot('6-sources');
      ok(!t.errors.length, `${label}: no errors on the pages${t.errors.length ? ` (${t.errors.join('; ')})` : ''}`);
    }
  } finally { await br.cleanup(); }
}

// ---- The end of a sign-in ------------------------------------------------------------------------------------
if (!nuvio.inUse()) { await a.req('POST', '/api/nuvio/signin', {}); nv.approved = true; await settled(); await a.req('POST', '/api/nuvio/profile', { id: 1 }); }
nv.ended = true;
await nuvio.proveSignin();
r = await get('/api/session');
ok(!nuvio.signedIn() && (r.notices || []).some(n => n.id === 'nuvio'), 'Nuvio ending the sign-in clears it, and tells the person');
nv.ended = false; nv.logout = '';
await a.req('POST', '/api/nuvio/signin', {}); nv.approved = true; await settled();
await a.req('POST', '/api/nuvio/signout', {});
ok(nv.logout === '?scope=local' && !acc(), 'signing out ends this sign-in alone, not the person’s other Nuvio apps');

srv.close(); srv.closeAllConnections();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
