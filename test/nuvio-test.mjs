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
const nv = { down: false, approved: false, denied: false, exchanges: 0, refresh: 'r1', access: 'a1', n: 1, renewals: 0, early: false, ended: false, pushes: [], watchedPush: [], deletes: [], unwatched: [], saved: [], removed: [], pins: [], pinWait: 0, logout: '', asked: [], nonce: '', bad: [],
  profiles: [{ profile_index: 1, name: 'Alex', uses_primary_addons: false, pin_enabled: false, avatar_id: 'fox' }, { profile_index: 2, name: 'Kids', uses_primary_addons: true, pin_enabled: false }, { profile_index: 3, name: 'Private', uses_primary_addons: false, pin_enabled: true }],
  addons: { 1: [{ url: `${NUVIO}/cat/manifest.json`, name: 'Films', enabled: true, sort_order: 1 }, { url: `${NUVIO}/st/manifest.json?key=s3cret&x=1`, name: 'Streams', enabled: true, sort_order: 2 }, { url: `${NUVIO}/off/manifest.json`, name: 'Off', enabled: false, sort_order: 0 }] },
  progress: { 1: [
    { content_id: 'tt2', content_type: 'series', video_id: 'tt2:1:2', season: 1, episode: 2, position: 600000, duration: 3000000, last_watched: t0 - day, progress_key: 'tt2_s1e2' },
    { content_id: 'tt2', content_type: 'series', video_id: 'tt2:1:1', season: 1, episode: 1, position: 2990000, duration: 3000000, last_watched: t0 - 2 * day, progress_key: 'tt2_s1e1' },
    { content_id: 'tt3', content_type: 'movie', video_id: 'tt3', season: null, episode: null, position: 6900000, duration: 7000000, last_watched: t0, progress_key: 'tt3' }], 2: [] },
  watched: { 1: [{ content_id: 'tt3', content_type: 'movie', title: 'Harbour Light', season: null, episode: null, watched_at: t0 }], 2: [] },
  library: { 1: [{ content_id: 'tt1', content_type: 'movie', name: 'Saltmarsh', poster: `${NUVIO}/p/1.svg`, background: `${NUVIO}/p/b1.svg`, genres: ['Drama'], release_info: '2024' }], 2: [] } };
const TITLES = [['tt1', 'movie', 'Saltmarsh'], ['tt3', 'movie', 'Harbour Light'], ['tt4', 'movie', 'The Long Field'], ['tt5', 'movie', 'Low Water'], ['tt6', 'movie', 'Northbound'], ['tt7', 'movie', 'Paper Kites']];
const meta = (id, type, name) => ({ id, type, name, poster: `${NUVIO}/p/${id.slice(2)}.svg`, background: `${NUVIO}/p/b${id.slice(2)}.svg`, releaseInfo: '2024', runtime: '115 min', imdbRating: '8.1', ageRating: 'PG-13', logo: `${NUVIO}/p/logo.svg`, trailers: [{ source: 'not an id', type: 'Trailer' }, { source: 'aaaaaaaaaaa', type: 'Clip' }, { source: 'bbbbbbbbbbb', type: 'Trailer' }], description: `${name}, made up for this test.`, genres: ['Drama'],
  ...(type === 'series' ? { videos: [[1, 1], [1, 2], [1, 3], [2, 1]].map(([s, e]) => ({ id: `${id}:${s}:${e}`, season: s, episode: e, title: `Part ${e}`, released: '2024-01-01T00:00:00Z', runtime: '48min', rating: '7.4', ...(s === 2 ? { streams: [{ name: 'With the title', url: `${NUVIO}/v/with.mp4` }] } : {}) })) } : {}) });
const read = (req) => new Promise(r => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url, NUVIO), body = await read(req), say = (status, j) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(j === undefined ? '' : JSON.stringify(j)); };
  // Its add-ons. (The one with "?key=" answers only when that comes with every ask.)
  if (u.pathname === '/cat/manifest.json') return say(200, { id: 'cat', name: 'Films add-on', resources: ['catalog', 'meta'], types: ['movie', 'series'], idPrefixes: ['tt'], catalogs: [{ type: 'movie', id: 'top', name: 'Popular', extra: [{ name: 'search' }, { name: 'genre', options: ['Drama', 'Sci-Fi & Fantasy'] }] }, { type: 'series', id: 'top', name: 'Popular' }, { type: 'movie', id: 'year', name: 'Movies by Year', extra: [{ name: 'genre', isRequired: true, options: ['2024', '2023'] }] }] });
  if (/genre=/.test(u.pathname)) { nv.genres = [...(nv.genres || []), u.pathname]; return say(200, { metas: TITLES.slice(0, 2).map(t => meta(...t)) }); }
  if (u.pathname.startsWith('/cat/catalog/movie/')) return say(200, { metas: TITLES.filter(t => !/search=/.test(u.pathname) || t[2].toLowerCase().includes(decodeURIComponent(/search=([^.]+)/.exec(u.pathname)[1]))).map(t => meta(...t)) });
  if (u.pathname.startsWith('/cat/catalog/series/')) return say(200, { metas: [meta('tt2', 'series', 'Ferry Road')] });
  if (u.pathname.startsWith('/cat/meta/')) { const id = decodeURIComponent(u.pathname.split('/').pop()).replace('.json', ''), t = [...TITLES, ['tt2', 'series', 'Ferry Road']].find(x => x[0] === id); return t ? say(200, { meta: meta(...t) }) : say(404, {}); }
  if (u.pathname.startsWith('/st/')) {
    if (u.searchParams.get('key') !== 's3cret' || u.searchParams.get('x') !== '1') { nv.bad.push(req.url); return say(403, {}); }
    if (u.pathname === '/st/manifest.json') return say(200, { id: 'st', name: 'Streams add-on', resources: ['stream'], types: ['movie', 'series'], idPrefixes: ['tt'], catalogs: [] });
    if (/tt5/.test(u.pathname)) return say(200, { streams: ['gone', 'gone2', 'whole'].map(n => ({ name: 'Usenet 1080p', title: `WEB-DL\n${n}`, url: `${NUVIO}/v/${n}.mp4` })) });
    return say(200, { streams: /tt2(%3A|:)2/.test(u.pathname) ? [] : [{ name: 'Streams', title: '1080p', url: `${NUVIO}/v/a.mp4` }, { name: 'Streams 4K', title: 'HEVC\n12.4 GB', url: `${NUVIO}/v/b.mp4` }, { name: 'Peers', title: '720p', infoHash: 'a'.repeat(40), fileIdx: 0 }] });
  }
  if (u.pathname.startsWith('/v/') && nv.files) { const f = nv.files[u.pathname.slice(3)]; nv.read = [...(nv.read || []), u.pathname.slice(3)]; if (!f) return say(404, {}); const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''), a = m ? Number(m[1]) : 0, b = m && m[2] ? Number(m[2]) : f.length - 1; res.writeHead(m ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${b}/${f.length}` } : {}) }); return res.end(f.subarray(a, b + 1)); }
  if (u.pathname.startsWith('/off/')) { nv.bad.push(req.url); return say(200, {}); }
  if (u.pathname === '/storage/v1/object/public/avatars/originals/fox.svg' || u.pathname === '/p/logo.svg') { const l = u.pathname.endsWith('logo.svg'); res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(l ? '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="160"><text x="0" y="120" font-family="Georgia" font-size="120" fill="#fff">Made up</text></svg>' : '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#24507a"/><circle cx="100" cy="110" r="58" fill="#f08a3c"/></svg>'); }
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
  if (name === 'get_avatar_catalog') return say(200, [{ id: 'fox', storage_path: 'originals/fox.svg', bg_color: '#123' }]);
  if (name === 'verify_profile_pin') { nv.pins.push(body); return say(200, [{ unlocked: !nv.pinWait && p === 3 && body.p_pin === '2580', retry_after_seconds: nv.pinWait }]); }
  if (name === 'sync_push_library_items') { nv.saved.push(body); nv.library[p] = [...(nv.library[p] || []), ...body.p_items]; return say(204); }
  if (name === 'sync_delete_library_items') { nv.removed.push(body); nv.library[p] = (nv.library[p] || []).filter(x => !body.p_keys.some(k => k.content_id === x.content_id && k.content_type === x.content_type)); return say(204); }
  if (name === 'addons') return say(200, nv.addons[/eq\.(\d)/.exec(u.search)[1]] || []);
  if (name === 'sync_pull_library') return say(200, nv.library[p] || []);
  if (name === 'sync_pull_watch_progress') return say(200, nv.progress[p] || []);
  if (name === 'sync_pull_watched_items') return say(200, nv.watched[p] || []);
  if (name === 'sync_push_watch_progress') { nv.pushes.push(body); return say(204); }
  if (name === 'sync_push_watched_items') { nv.watchedPush.push(body); nv.watched[p] = [...(nv.watched[p] || []), ...body.p_items]; return say(204); }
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
  const { catalogName } = await import('../lib/addons.js');
  ok([['Popular', 'movie'], ['Popular Movies', 'movie'], ['Movies by Year', 'movie'], ['Airing Today', 'series'], ['New and Returning Series', 'series'], ['Top TV Shows', 'series'], ['Sports', 'tv'], ['Extras', 'other']].map(x => catalogName(...x)).join() === 'Popular Movies,Popular Movies,Movies by Year,Airing Today Series,New and Returning Series,Top TV Shows,Sports TV,Extras', 'a row says what it holds once');
  const c = nuvio.continueOf([{ content_id: 'x', content_type: 'series', season: 1, episode: 4, position: 5000, duration: 100000, last_watched: 5 }, ...nv.progress[1]]);
  ok(c.map(x => x.metaId).join() === 'tt2,x' && c[1].videoId === 'x:1:4' && c[0].time === 600, 'Continue is each title’s last thing watched, if it was left partway, latest first');
  const n = nuvio.continueOf(nv.progress[1], [{ content_id: 'y', content_type: 'series', season: 1, episode: 1, watched_at: t0 }, { content_id: 'y', content_type: 'series', season: 1, episode: 2, watched_at: t0 }, { content_id: 'tt2', content_type: 'series', season: 1, episode: 1, watched_at: t0 - 2 * day }]);
  ok(n.length === 2 && n[0].next && n[0].metaId === 'y' && n[0].episode === 2 && !n[1].next && n[1].videoId === 'tt2:1:2', '…and a show whose last episode was finished is there for the next one');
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
{
  const pick = (body) => a.req('POST', '/api/nuvio/profile', body);
  ok(/\/img\?/.test(list[0].pic) && !list[0].pic.includes(NUVIO) && list[1].pic === null && (await a.req('GET', list[0].pic)).status === 200, 'a profile’s own picture, through the server, before one is chosen; none for one without');
  r = await pick({ id: 3 }); ok(r.status === 400 && r.body.code === 'PIN' && !nv.pins.length && !acc().profile, 'one with a PIN isn’t used without it');
  r = await pick({ id: 3, pin: '1111' }); ok(r.status === 400 && r.body.code === 'WRONG_PIN' && !acc().profile, 'a wrong PIN is refused');
  nv.pinWait = 270; r = await pick({ id: 3, pin: '2580' }); nv.pinWait = 0; ok(r.status === 429 && /in 5 minutes/.test(r.body.error) && !acc().profile, 'too many tries: how long to wait');
  r = await pick({ id: 3, pin: '2580' }); ok(r.status === 200 && acc().profile === 3 && nv.pins.every(x => x.p_profile_id === 3) && !JSON.stringify(config.get()).includes('2580'), 'the right one opens it, checked by Nuvio and kept nowhere');
}
await a.req('POST', '/api/nuvio/profile', { id: 1 });
r = await a.req('GET', '/api/sources');
const src = r.body.sources.find(s => s.id === 'nuvio');
ok(src && src.profile === 'Alex' && src.profilePic === list[0].pic && src.detail === 'Signed in as alex@example.com' && src.server === '' && !/"(a1|r1)"|s3cret/.test(r.text), 'chosen: Nuvio is a source, and pages never get its keys or an add-on’s link');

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

// ---- What a title says, its versions, the library, and the catalogs looked through ------------------------------
{
  const item = (id) => get(`/api/src/nuvio/item/${encodeURIComponent(id)}`), m = await item('movie|tt1'), s = await item('series|tt2');
  ok(m.score === '8.1' && m.contentRating === 'PG-13' && m.trailer === 'bbbbbbbbbbb' && m.saved === true && s.logo && s.genres[0] === 'Drama' && s.saved === false, 'a title: its score, rating, trailer and logo, and whether it is in the library');
  ok(eps[0].duration === 3000 || eps[0].duration === 2880, 'an episode’s length'); ok(eps[2].score === '7.4' && eps[2].aired === Date.parse('2024-01-01T00:00:00Z'), 'its score, and the day it was shown');
  await a.req('POST', '/api/src/nuvio/library', { id: 'series|tt2', on: true });
  const p = nv.saved[0], it = p.p_items[0];
  ok(p.p_profile_id === 1 && p.p_items.length === 1 && it.content_id === 'tt2' && it.content_type === 'series' && it.name === 'Ferry Road' && it.poster === `${NUVIO}/p/2.svg` && (await item('series|tt2')).saved === true && (await get('/api/src/nuvio/section/library')).items.length === 2, 'added to the library: that title alone is sent');
  await a.req('POST', '/api/src/nuvio/library', { id: 'series|tt2', on: false });
  ok(JSON.stringify(nv.removed[0].p_keys) === '[{"content_id":"tt2","content_type":"series"}]' && (await item('series|tt2')).saved === false && (await a.req('POST', '/api/src/nuvio/library', { id: 'series|tt2' })).status === 400, 'taken out again: that one alone');
  const at = `/api/src/nuvio/streams/${encodeURIComponent('movie|tt4')}`; let v = await get(at);
  ok(v.streams.map(x => x.name + (x.playable ? '' : '!')).join() === 'Streams,Streams 4K,Peers!' && v.auto && v.chosen === v.streams[0].key && !JSON.stringify(v).includes(NUVIO), 'every version its add-ons have, the one that would play marked, no address given out');
  await a.req('POST', '/api/src/nuvio/stream', { id: 'movie|tt4', key: v.streams[1].key }); v = await get(at);
  ok(!v.auto && v.chosen === v.streams[1].key && (await nuvio.chosenStream('movie|tt4')).url.endsWith('/b.mp4'), 'one chosen: it is what plays');
  await a.req('POST', '/api/src/nuvio/stream', { id: 'movie|tt4', key: 'auto' });
  // A version whose file is gone answers with a short silent picture: Auto goes on to the next, and it is last from then on.
  {
    const { execFileSync } = await import('node:child_process'), { settings } = await import('../lib/config.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-vers-'));
    const make = (n, sound) => { const f = path.join(dir, `${n}.mp4`); execFileSync(settings.ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:d=4', ...(sound ? ['-f', 'lavfi', '-i', 'sine=d=4'] : []), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-shortest', '-movflags', '+faststart', f]); return fs.readFileSync(f); };
    nv.files = { 'gone.mp4': make('gone'), 'gone2.mp4': make('gone2'), 'whole.mp4': make('whole', true) };
    fs.rmSync(dir, { recursive: true, force: true });
    const id = 'movie|tt5', list = () => get(`/api/src/nuvio/streams/${encodeURIComponent(id)}`), open = () => a.req('GET', `/api/src/nuvio/item/${encodeURIComponent(id)}?q=1080`);
    const was = await list(); let o = await open();
    ok(o.status === 200 && o.body.tracks.audio.length === 1 && o.body.stream.lines.includes('whole'), 'two versions that were only a stand-in are passed over for one that plays');
    let now = await list();
    ok(now.auto && now.streams.map(s => s.lines[1] + (s.dead ? '!' : '')).join() === 'whole,gone!,gone2!' && now.chosen === now.streams[0].key, 'they are last, and said to be');
    nv.read = []; await open(); ok(!nv.read.some(f => f.startsWith('gone')), 'and aren’t asked for again');
    await a.req('POST', '/api/src/nuvio/stream', { id, key: was.streams[0].key }); o = await open();
    ok(o.status === 404 && o.body.code === 'VERSION_GONE' && /Choose another/.test(o.body.error), 'one chosen by name is tried, and said to be gone: nothing else plays in its place');
    await a.req('POST', '/api/src/nuvio/stream', { id, key: 'auto' }); ok((await open()).status === 200, 'back to Auto: the one that plays');
    nv.files = null;
  }
  ok((await get(at)).auto && (await nuvio.chosenStream('movie|tt4')).url.endsWith('/a.mp4') && (await a.req('GET', '/api/src/youtube/streams/x')).status >= 400, 'back to Auto; a source without add-ons has none of this');
  const cats = (await get('/api/src/nuvio/section/x/catalogs')).catalogs, top = cats[0];
  ok(cats.map(c => `${c.kind}/${c.title}/${c.genres.length}${c.always ? '!' : ''}`).join() === 'Movies/Popular/2,Series/Popular/0,Movies/Movies by Year/2!', 'the catalogs to look through, with their genres');
  const g = await get(`/api/src/nuvio/section/${encodeURIComponent(top.key)}?group=${encodeURIComponent('Sci-Fi & Fantasy')}`), y = await get(`/api/src/nuvio/section/${encodeURIComponent(cats[2].key)}`), odd = await get(`/api/src/nuvio/section/${encodeURIComponent(top.key)}?group=x`);
  ok(g.items.length === 2 && g.genre === 'Sci-Fi & Fantasy' && /genre=Sci-Fi%20%26%20Fantasy\.json$/.test(nv.genres[0]) && y.genre === '2024' && /genre=2024/.test(nv.genres[1]) && odd.genre === '' && odd.items.length === 6, 'by genre; one that always needs one starts at its first; one it doesn’t have is left out');
}

// ---- Written back --------------------------------------------------------------------------------------------
await nuvio.progress('series|tt2|tt2:1:3', 'playing', 95, 3000); await nuvio.progress('series|tt2|tt2:1:3', 'playing', 105, 3000);
await nuvio.progress('movie|tt1', 'stopped', 5, 7000); await nuvio.progress('movie|tt1', 'playing', 500, 0);
ok(nv.pushes.length === 1 && nv.pushes[0].p_profile_id === 1 && JSON.stringify(nv.pushes[0].p_entries.map(({ last_watched, ...x }) => x)) === JSON.stringify([{ content_id: 'tt2', content_type: 'series', video_id: 'tt2:1:3', season: 1, episode: 3, position: 95000, duration: 3000000 }]), 'where they are is saved as Nuvio’s apps save it, once a minute; the first seconds and a live channel aren’t');
await nuvio.progress('movie|tt1', 'stopped', 6900, 7000);
ok(nv.pushes[1].p_entries[0].video_id === 'tt1' && !('season' in nv.pushes[1].p_entries[0]) && nv.pushes[1].p_entries[0].position === 6900000, 'a film finished is saved at its end, and Nuvio ticks it');
await a.req('POST', '/api/src/nuvio/watched', { id: 'series|tt2|tt2:1:2', watched: true });
ok(nv.watchedPush[0].p_items[0].episode === 2 && nv.watchedPush[0].p_items[0].title === 'Part 2' && nv.deletes[0].p_keys.join() === 'tt2_s1e2' && (r = (await get('/api/src/nuvio/home')).continue).length === 1 && r[0].id === 'series|tt2|tt2:1:3' && !r[0].viewOffset, 'marked watched from a card: ticked in Nuvio, and Continue has the next episode');
nv.watched[1] = nv.watched[1].filter(x => x.content_id !== 'tt2');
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
{
  // The profile in use deleted in Nuvio, or renamed there.
  const were = nv.profiles, again = () => whoM.withValues({ fresh: true }, () => nuvio.home());
  nv.profiles = [{ ...were[0], name: 'Sam' }, ...were.slice(1)]; await again();
  ok(acc().profile === 1 && acc().profileName === 'Sam', 'renamed in Nuvio: its new name here');
  nv.profiles = were; await a.req('POST', '/api/nuvio/profile', { id: 2 });
  nv.profiles = []; await again();
  ok(acc().profile === 2, 'an empty list doesn’t count as deleted');
  nv.profiles = [were[0], were[2]];
  ok(/^404 That Nuvio profile was deleted/.test(await refusal(again)) && acc().profile === 0 && nuvio.signedIn() && (await get('/api/nuvio/signin')).state === 'profile', 'deleted, with others left: still signed in, and another to choose');
  nv.profiles = were; await a.req('POST', '/api/nuvio/profile', { id: 2 });
  nv.profiles = [were[0]]; const had = nv.progress[1]; nv.watched[1] = []; nv.progress[1] = [{ content_id: 'tt4', content_type: 'movie', video_id: 'tt4', season: null, episode: null, position: 900000, duration: 7000000, last_watched: t0, progress_key: 'tt4' }];
  const h = await again(); nv.progress[1] = had;
  ok(acc().profile === 1 && acc().profileName === 'Alex' && h.continue.map(x => x.title).join() === 'The Long Field' && h.browse[0].title === 'Library', 'deleted, with one left: that one is used, its places and library with it');
  nv.profiles = were;
}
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
      await t.ev('document.querySelectorAll("#sheet .who-p")[2].click()'); await t.until('!!document.querySelector("#sheet .pin-key")', 5000);
      const press = (pin) => t.ev(`[...'${pin}'].forEach(d => document.querySelector('#sheet .pin-key[data-k="' + d + '"]').click())`);
      await press('1111'); await t.until('/Wrong PIN/.test(document.querySelector("#sheet .pin-msg").textContent)', 5000);
      ok(await t.ev('!!document.querySelector("#sheet .pin-key")'), `${label}: one with a PIN asks for it, and says when it is wrong`);
      await shot('2b-pin');
      await t.ev('document.querySelector("[data-ws-back]").click()'); await t.until('document.querySelectorAll("#sheet .who-p").length === 3', 5000);
      ok(await t.ev('!!document.querySelector("#sheet img.who-av")'), `${label}: a profile’s picture in the list`);
      nv.watched[1] = [];
      nv.progress[1] = [{ content_id: 'tt2', content_type: 'series', video_id: 'tt2:1:2', season: 1, episode: 2, position: 600000, duration: 3000000, last_watched: t0 - day, progress_key: 'tt2_s1e2' }];
      await t.ev('document.querySelectorAll("#sheet .who-p")[0].click()');
      await t.until('location.hash === "#/nuvio" && document.querySelectorAll("#st-body .card").length >= 9', 10000);
      const page = await t.ev('JSON.stringify({h:[...document.querySelectorAll("#st-body h2")].map(x=>x.textContent.trim()).join(), who:(b=>b?Math.round(b.getBoundingClientRect().height):0)(document.querySelector("#nv-who")), dock:!!document.querySelector(\'#dock a[href="#/nuvio"]\')})');
      ok(/"h":"Continue,Library,Popular Movies,Popular Series"/.test(page) && JSON.parse(page).who >= 44 && !(await wide()), `${label}: Nuvio’s page: Continue, the library and the catalogs, with the profile button (${page})`);
      await shot('3-page');
      ok(await t.ev('!!document.querySelector("#nv-who img") && document.querySelector("#nv-who img").naturalWidth > 0'), `${label}: the profile’s picture on the button`);
      ok(await t.ev('(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), b = r("#st-browse"), w = r("#nv-who"), h = r(".addon-head h1"); return innerWidth > 640 ? b.left - h.right < 40 && innerWidth - w.right < 60 : b.right < w.left && innerWidth - w.right < 60; })()'), `${label}: Browse beside the name (at the far end on a phone, whose name is in the top bar), the profile at the far end`);
      await t.ev('document.querySelector("#st-browse").click()'); await t.until('document.querySelectorAll(".br-row").length === 2 && document.querySelectorAll("#grid .card").length === 6', 8000);
      await shot('3b-browse');
      await t.ev('[...document.querySelectorAll(".br-row .chip")].find(x => x.textContent === "Sci-Fi & Fantasy").click()'); await t.until('document.querySelectorAll("#grid .card").length === 2 && document.querySelector(".br-row[aria-label=Genre] .on").textContent === "Sci-Fi & Fantasy"', 8000);
      await t.ev('[...document.querySelectorAll(".lib-tabs .chip")].find(x => x.textContent === "Series").click()'); await t.until('document.querySelectorAll("#grid .card").length === 1 && document.querySelector(".lib-tabs .on").textContent === "Series"', 8000);
      ok(!(await wide()), `${label}: Browse: by kind, catalog and genre`);
      ok(await t.ev('document.querySelector("#back-name").textContent === "Nuvio" && document.querySelector("#back-btn").getAttribute("href") === "#/nuvio"'), `${label}: after a few of its tabs, the arrow still goes to Nuvio’s page`);
      await t.ev('history.back()'); await t.until('!!document.querySelector("#nv-who")', 8000); ok(await t.ev('!!document.querySelector("#nv-who")'), `${label}: …and so does the browser’s own Back`);
      await t.ev('location.hash="#/movie/nuvio/" + encodeURIComponent("movie|tt4")'); await t.until('!!document.querySelector("#tp-vers") && !!document.querySelector("#tp-trailer")', 8000);
      await shot('3c-film');
      const saves = nv.saved.length;
      await t.ev('document.querySelector("#tp-lib").click()'); await t.until('/In library/.test(document.querySelector("#tp-lib").textContent)', 5000);
      ok(nv.saved.length === saves + 1 && nv.saved[saves].p_items[0].content_id === 'tt4', `${label}: a film’s page adds it to the library`);
      await t.ev('document.querySelector("#tp-lib").click()'); await t.until('!/In library/.test(document.querySelector("#tp-lib").textContent)', 5000);
      await t.ev('document.querySelector("#tp-vers").click()'); await t.until('document.querySelectorAll(".vers-row").length === 4', 8000);
      ok(await t.ev('document.querySelectorAll(".vers-row:disabled").length === 1 && document.querySelector(".vers-row.on").textContent === "Auto"') && !(await wide()), `${label}: its versions, one that can’t play said so`);
      await shot('3d-versions');
      await t.ev('document.querySelector(".vers .is-cancel").click(); location.hash="#/nuvio"'); await t.until('document.querySelectorAll("#st-body .card").length >= 9', 8000);
      const were = nv.profiles; await a.req('POST', '/api/nuvio/profile', { id: 2 }); nv.profiles = [were[0], were[2]];
      await t.ev('location.hash="#/"'); await wait(400); await t.ev('location.hash="#/nuvio"');
      await t.until('location.hash === "#/nuvio-signin" && document.querySelectorAll("#sheet .who-p").length === 2', 10000);
      ok(true, `${label}: the profile in use deleted in Nuvio: the page goes to choosing another`);
      nv.profiles = were; await t.ev('document.querySelectorAll("#sheet .who-p")[0].click()'); await t.until('location.hash === "#/nuvio" && document.querySelectorAll("#st-body .card").length >= 9', 10000);
      await t.ev('document.querySelector("#st-body h2 a[href*=library]").click()'); await t.until('/Saltmarsh/.test(document.querySelector("#view").textContent) && /Library/.test(document.querySelector("#view h1").textContent)', 8000);
      ok(true, `${label}: a row’s heading opens it in full`);
      await t.ev('location.hash="#/show/nuvio/" + encodeURIComponent("series|tt2")'); await t.until('/Part 2/.test(document.querySelector("#view").textContent)', 10000);
      ok(await t.ev('!!document.querySelector(".title-logo") && /48 min/.test(document.querySelector(".ep").textContent) && !!document.querySelector("#tp-lib") && !!document.querySelector("#tp-trailer")') && !(await wide()), `${label}: a show has its logo, trailer and library button, and its episodes their length`);
      ok(true, `${label}: a show opens on its season with the episode left partway`);
      await shot('4-show');
      // Search: the nearest titles once each with every place that has them (here with two made-up services beside Nuvio).
      await t.ev(`(async () => { const at = performance.getEntriesByType('resource').map(r => r.name).find(n => /\\/core\\.js/.test(n)), { session } = await import(at); session.netflix = session.disney = session.hulu = true;
        const real = window.fetch, say = (items, more) => new Response(JSON.stringify({ items, channels: [], ...more }), { headers: { 'Content-Type': 'application/json' } });
        window.asked = []; window.fetch = (u, o) => { const m = /\\/api\\/src\\/(netflix|disney|hulu|youtube)\\/search/.exec(String(u)); if (!m) return real(u, o); if (m[1] === 'youtube') return Promise.resolve(say([])); window.asked.push(m[1]); return new Promise(r => setTimeout(() => r(m[1] === 'netflix' ? say([{ sk: 'netflix', id: '7', type: 'movie', title: 'The Long Field' }, { sk: 'netflix', id: '8', type: 'movie', title: 'Nothing like it' }]) : m[1] === 'disney' ? say([{ sk: 'disney', id: 'x', type: 'movie', title: 'Long Field Stories' }, { sk: 'disney', id: 'y', type: 'movie', title: 'Tales of a Long Field' }]) : say([], { busy: true })), m[1] === 'disney' ? 1200 : 300)); }; })()`);
      await t.ev('document.querySelector("#search").value = "long field"; document.querySelector("#search").dispatchEvent(new Event("input"))'); await t.until('document.querySelectorAll("#search-drop .sd-row").length === 1 && /Search all services/.test(document.querySelector("#search-drop").textContent)', 8000);
      ok(await t.ev('window.asked.length === 0'), `${label}: the list under the box asks no streaming service`);
      await shot('5-drop');
      if (label === 'vehicle') ok(await t.ev('(() => { const b = document.querySelector("#search-drop .sd-thumb"); b.querySelector("img").src = "/nothing-here.png"; return new Promise(r => setTimeout(() => r(b.textContent === "L" && getComputedStyle(b.querySelector("img")).visibility === "hidden"), 800)); })()'), `${label}: in the list, a picture that doesn’t load leaves the title’s first letter`);
      await shot('5b-drop-nopic');
      await t.ev('document.querySelector("#search-drop .sd-more").click()'); await t.until('/be searched once/.test(document.querySelector(".search-page").textContent) && document.querySelectorAll(".sr-one").length === 1 && document.querySelectorAll(".sr-one .chip").length === 2', 8000);
      ok(await t.ev('/Searching Disney/.test(document.querySelector(".search-page").textContent)'), `${label}: results as they come, and which service is still looking`);
      await t.until('/Tales of a Long Field/.test(document.querySelector(".search-page").textContent)', 8000);
      const sp = JSON.parse(await t.ev('JSON.stringify({ tops: [...document.querySelectorAll(".sr-one")].map(x => x.querySelector("h3").textContent + ":" + [...x.querySelectorAll(".chip")].map(c => c.textContent).join("+")), heads: [...document.querySelectorAll(".search-page h2")].map(x => x.textContent), chips: [...document.querySelectorAll("[data-chip]")].map(x => x.textContent), text: document.querySelector(".search-page").textContent })'));
      ok(sp.tops.join() === 'The Long Field:Netflix+Nuvio' && sp.heads.join() === 'Top result,Disney+' && sp.chips.join() === 'All,Netflix,Disney+,Nuvio' && !/Nothing like it/.test(sp.text) && !/Searching/.test(sp.text) && !(await wide()), `${label}: one entry for a title in two places, then what else each has (${sp.tops})`);
      await shot('6-search');
      ok(await t.ev('(() => { const i = document.querySelector(".sr-one .art img"); i.src = "/nothing-here.png"; return new Promise(r => setTimeout(() => { const n = document.querySelector(".sr-one .art .noart"); r(!!n && n.textContent === "The Long Field"); }, 800)); })()'), `${label}: a title whose picture doesn’t load has its name there`);
      await shot('6b-search-nopic');
      await t.ev('[...document.querySelectorAll("[data-chip]")].find(x => x.textContent === "Netflix").click()');
      ok(await t.ev('/Nothing like it/.test(document.querySelector(".search-page").textContent) && !document.querySelector(".sr-top") && document.querySelector("[data-chip].on").textContent === "Netflix"'), `${label}: one service alone has everything it answered`);
      await shot('7-search-one');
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
