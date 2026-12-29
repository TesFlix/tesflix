// Several YouTube accounts for one person (lib/youtube.js): each screen uses the one chosen on it, for each Plex user, and
// nothing of one account's (Home, history, Continue watching, playlists, YouTube Music) ever shows under another. Then the
// page itself in a real Chrome (skipped without one): the picture, its sheet, and the rows in Settings.
// The server runs here with an empty config; YouTube is made up, nothing is asked of it.
// Usage: node test/ytaccounts-test.mjs   (part of npm test)     SHOTS=<folder>: pictures of each page.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PHONE, VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-ytaccounts-'));
// (As it was kept before there could be several: one sign-in and its history in the person's own YouTube state.)
const creds = (n) => ({ access_token: `at-${n}`, refresh_token: `rt-${n}`, expiry_date: '2099-01-01T00:00:00Z' });
fs.writeFileSync(path.join(dir, 'tesflix.json'), JSON.stringify({ youtube: { credentials: creds('alex'), account: 'alex@example.com', autoplay: false, history: [{ id: 'alexvideo01', title: 'Alex began this', duration: 600, t: 200, at: 1 }] } }));
const PORT = 18093, BASE = `http://127.0.0.1:${PORT}`;
Object.assign(process.env, { CONFIG_DIR: dir, PORT: String(PORT), ACCESS_CODE: 'DEV', UPDATE_CHECK: '0', YTDLP_AUTOUPDATE: '0', PUBLIC_URL: '', SPOTIFY: '0', NETFLIX: '0', PRIMEVIDEO: '0', APPLETV: '0', PLEX_URL: 'http://127.0.0.1:9', YTDLP_CMD: JSON.stringify(['node', '-e', 'process.exit(1)', '--']) });
// (Nothing leaves this machine: only this server is answered.)
const realFetch = globalThis.fetch;
globalThis.fetch = (u, o) => (String(u.url || u).startsWith(BASE) ? realFetch(u, o) : Promise.reject(new Error('no network in this test')));
await import('../server.js');
const youtube = await import('../lib/youtube.js'), config = await import('../lib/config.js'), who = await import('../lib/who.js'), auth = await import('../lib/auth.js'), remote = await import('../lib/remote.js'), notices = await import('../lib/notices.js');
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/healthz`)).status) break; } catch {} await wait(100); }

// A made-up YouTube for one account: its accounts list, and pages of videos named after it.
const asked = [], left = [];
const fake = (n, { email = `${n}@example.com`, handle = `@${n}`, name = n[0].toUpperCase() + n.slice(1) } = {}) => ({
  session: { on() {}, signOut: async () => { left.push(n); }, oauth: { refreshAccessToken: async () => {} } },
  actions: { execute: async (p, body = {}) => {
    asked.push(`${n} ${p} ${body.browseId || ''}`);
    if (p === '/account/accounts_list') return { data: { contents: [{ header: { email: { simpleText: email } }, items: [{ accountItem: { accountName: { simpleText: 'Another channel' }, isSelected: false, channelHandle: { simpleText: '@other' } } }, { accountItem: { accountName: { simpleText: name }, isSelected: true, channelHandle: { simpleText: handle }, accountPhoto: { thumbnails: [{ url: `https://yt3.ggpht.com/${n}=s88` }] } } }] }] } };
    if (p === '/next') return { data: {} };
    return { data: { contents: Array.from({ length: 18 }, (_, k) => ({ videoRenderer: { videoId: `${n}video${String(k + 10)}`.slice(0, 11).padEnd(11, '0'), title: { runs: [{ text: `${name}’s video ${k + 1}` }] }, lengthText: { simpleText: '10:00' }, ownerText: { runs: [{ text: 'A channel' }] } } })) } };
  } },
});
youtube.accountsForTest.client('owner', fake('alex'));

const screen = async (car) => {
  let cookie = '';
  const req = async (method, p, body) => {
    const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', 'X-TC-Car': car, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
    for (const sc of r.headers.getSetCookie()) cookie = sc.split(';')[0];
    let b = null; try { b = JSON.parse(await r.text()); } catch {}
    return { status: r.status, body: b };
  };
  await req('POST', '/api/login', { code: 'DEV' });
  return { req, get cookie() { return cookie; }, session: () => auth.byId(cookie.split('=')[1].split('.')[0]) };
};
const a = await screen('scr-yta-front-0001'), b = await screen('scr-yta-rear-00001');
const names = (r) => (r.body.accounts || []).map(x => `${x.name}${x.on ? '*' : ''}`).join(' ');
const status = async (s) => (await s.req('GET', '/api/yt/status'));

// ---- One account, as before --------------------------------------------------------------------------
ok(names(await status(a)) === 'alex@example.com*' && (await a.req('GET', '/api/src/youtube/home')).body.continue[0].id === 'alexvideo01', 'a sign-in kept from before is the first account, with its history');

// ---- One more, and which place a sign-in takes ----------------------------------------------------------
const P = youtube.placeFor, alex = { id: 'main', account: 'alex@example.com', handle: '@alex', credentials: {} }, sam = { id: 'x1', account: 'sam@example.com', handle: '', credentials: null };
ok(P([], { account: null }, { add: true }) === 'main', 'place: the first sign-in is the first account, asked for as one more or not');
ok(P([alex, sam], { account: 'Sam@example.com', handle: '@sam' }, { add: true }) === 'x1', 'place: an account already here is signed in to again, not listed twice');
ok(P([alex], { account: 'alex@example.com', handle: '@band' }, { add: true }) === null, 'place: another channel with the same email is an account of its own');
ok(P([alex], { account: 'sam@example.com' }, { add: false, at: 'main' }) === null && P([alex, sam], { account: 'kim@example.com' }, { add: false, at: 'x1' }) === 'x1' && P([alex, sam], { account: 'kim@example.com' }, { add: true, at: 'x1' }) === null, 'place: never over an account that is signed in; one signed out is taken only when it isn’t “Add account”');
const samId = await youtube.keepSignIn('owner', fake('sam'), creds('sam'), { add: true, at: 'main' });
youtube.accountsForTest.client(`owner~${samId}`, fake('sam'));
ok(names(await status(a)) === 'alex@example.com* Sam', 'a second account is listed; the screen stays on its own');
const shown = (await status(a)).body.accounts;
ok(shown[1].email === 'sam@example.com' && shown[1].pic.startsWith('/api/src/youtube/img?acct=') && !/at-|rt-|token/.test(JSON.stringify(shown)), 'an account is given with its name, email and picture, never its sign-in');
ok(config.get().youtube.credentials.refresh_token === 'rt-alex' && config.get().youtube.history.length === 1, 'the first account is kept where an earlier version looks for it');

ok((await a.req('GET', '/api/yt/signin')).body.state === 'done' && (await a.req('GET', '/api/yt/signin?more=1')).body.state === 'none', 'a code that ran out while adding an account is not taken as signed in');

// ---- Each screen its own choice --------------------------------------------------------------------------
ok((await a.req('POST', '/api/yt/account', { id: 'nobody' })).status === 404, 'an account that isn’t here can’t be chosen');
ok((await a.req('POST', '/api/yt/account', { id: samId })).status === 200 && names(await status(a)) === 'alex@example.com Sam*' && names(await status(b)) === 'alex@example.com* Sam', 'one screen changes; the other stays');
const home = async (s) => ((await s.req('GET', '/api/yt/feed/home')).body.items || []).map(v => v.title).join('|');
const [ha, hb] = [await home(a), await home(b)];
ok(/Sam’s/.test(ha) && !/Alex’s/.test(ha) && /Alex’s/.test(hb) && !/Sam’s/.test(hb), 'Home: each screen its own account’s, kept apart');
ok((await a.req('GET', '/api/src/youtube/home')).body.continue.length === 0 && (await b.req('GET', '/api/src/youtube/home')).body.continue.length === 1, 'Continue watching: each account its own');
for (const [p, what] of [['/api/src/youtube/children/pl.WL', 'Watch later'], ['/api/yt/feed/history', 'History'], ['/api/yt/feed/subs', 'Subscriptions']]) {
  const [x, y] = [await a.req('GET', p), await b.req('GET', p)], t = (r) => JSON.stringify((r.body || {}).items || []);
  ok(/Sam’s/.test(t(x)) && !/Alex’s/.test(t(x)) && /Alex’s/.test(t(y)) && !/Sam’s/.test(t(y)), `${what}: each account its own`);
}
const as = (yt, fn) => who.run(who.make('owner', 'owner', null, yt), fn);
ok(as(samId, youtube.musicKey) !== as('main', youtube.musicKey) && as('main', youtube.musicKey), 'YouTube Music’s pages are kept for each account');
ok(!as(samId, youtube.autoplayOn) && !as('main', youtube.autoplayOn), 'Autoplay is the person’s, whichever account');

// ---- A video keeps the account it began with -------------------------------------------------------------------
youtube.lookupsForTest.anon('sharedvid01', 1080, { id: 'sharedvid01', title: 'Playing', channel: 'C', duration: 600, subs: [] });
const item = (await b.req('GET', '/api/src/youtube/item/sharedvid01?q=1080')).body;
ok(item.yt === 'main', 'a video’s details say the account it plays as');
await b.req('POST', '/api/yt/account', { id: samId });
await b.req('POST', '/api/src/youtube/progress', { id: 'sharedvid01', state: 'paused', time: 120, duration: 600, yt: 'main' });
ok(as('main', youtube.continueList).some(v => v.id === 'sharedvid01') && !as(samId, youtube.continueList).some(v => v.id === 'sharedvid01'), 'changed to another while it plays, its place goes to the account it began with');
await b.req('POST', '/api/src/youtube/progress', { id: 'sharedvid01', state: 'paused', time: 300, duration: 600, yt: 'gonegone' });
ok(as('main', youtube.resumeOf.bind(null, 'sharedvid01')) === 120 && !as(samId, youtube.continueList).length, '…and is dropped when that account was signed out of meanwhile');

// ---- Each Plex user on a screen; its phones ---------------------------------------------------------------------
const events = new AbortController();
await fetch(`${BASE}/api/car/events?car=scr-yta-front-0001`, { headers: { Cookie: a.cookie }, signal: events.signal }); // (the screen is on)
await a.req('POST', '/api/yt/account', { id: 'main' });
const sa = a.session();
auth.setProfile(sa.id, 'kid-profile');
await a.req('POST', '/api/yt/account', { id: samId });
ok(names(await status(a)).endsWith('Sam*'), 'another Plex user on the screen has a choice of their own');
auth.setProfile(sa.id, null);
ok(names(await status(a)) === 'alex@example.com* Sam', '…and the first one’s comes back with them');
const cw = () => (remote.carWhoOf('scr-yta-front-0001') || {}).yt;
await a.req('POST', '/api/yt/account', { id: samId }); const was = cw();
await a.req('POST', '/api/yt/account', { id: 'main' }); events.abort();
ok(was === samId && cw() === 'main', 'the screen’s phones are told which account it uses');

// ---- Google ends one of them -----------------------------------------------------------------------------------
const bad = fake('sam'); bad.session.oauth.refreshAccessToken = async () => { throw new Error('No tokens available'); };
youtube.accountsForTest.client(`owner~${samId}`, bad);
await who.run(who.OWNER, () => youtube.proveSignin());
const after = (await status(a)).body;
ok(after.signedIn && after.accounts.find(x => x.id === samId).ended && !after.accounts[0].ended, 'one ended by Google stays listed as signed out; the other is untouched');
ok(notices.of('owner', () => who.run(who.OWNER, () => youtube.allSignedIn())).some(n => n.id === 'youtube'), '…and its person is told, though another is signed in');
const again = await youtube.keepSignIn('owner', fake('sam'), creds('sam2'), { add: true, at: 'main' });
ok(again === samId && (await status(a)).body.accounts.length === 2 && !notices.of('owner', () => who.run(who.OWNER, () => youtube.allSignedIn())).length, 'signed in to again, it is the same account in the same place, and the notice goes');

// ---- Signing out --------------------------------------------------------------------------------------------------
await a.req('POST', '/api/yt/signout', { id: 'main' });
ok(left.includes('alex') && !left.includes('sam') && names(await status(a)) === 'Sam*' && names(await status(b)) === 'Sam*', 'signing out of one ends that one only; its screens go to the one left');
ok(!(config.get().youtube.history || []).length && !(await a.req('GET', '/api/src/youtube/home')).body.continue.length, '…and its history goes with it');
youtube.setEnabled(true);
await a.req('POST', '/api/yt/enable', { on: false });
ok(left.includes('sam') && !(await status(a)).body.accounts.length && !/rt-/.test(JSON.stringify(config.get().youtube)), 'turning YouTube off signs out of every account');
// One account alone: signed out and in again, its place in a video is still there; someone else's sign-in starts empty.
await a.req('POST', '/api/yt/enable', { on: true });
const own = (fn) => who.run(who.OWNER, fn);
await youtube.keepSignIn('owner', fake('alex'), creds('alex'), {}); own(() => youtube.recordProgress({ id: 'alexvideo02', title: 'V', duration: 600 }, 'paused', 100));
await own(() => youtube.signOut()); await youtube.keepSignIn('owner', fake('alex'), creds('alex'), {});
ok(own(() => youtube.resumeOf('alexvideo02')) === 100, 'one account signed out and in again keeps its history, as before');
await own(() => youtube.signOut()); await youtube.keepSignIn('owner', fake('kim'), creds('kim'), {});
ok(own(() => youtube.resumeOf('alexvideo02')) === 0, '…and another account signed in in its place doesn’t get it');

// ---- The pages ------------------------------------------------------------------------------------------------------
const chrome = findChrome();
if (!chrome) console.log('(no Chrome here: the pages were not looked at)');
else {
  await own(() => youtube.signOut()); await youtube.keepSignIn('owner', fake('alex'), creds('alex'), {});
  const more = await youtube.keepSignIn('owner', fake('sam'), creds('sam'), { add: true }), third = await youtube.keepSignIn('owner', fake('family'), creds('family'), { add: true });
  // (No pictures from YouTube in a test: the initials. The first is given none, the others fail to load.)
  const yt = config.get().youtube; yt.pic = ''; yt.more[more].pic = ''; yt.more[third].pic = '';
  yt.more[third].credentials = null; yt.more[third].ended = true;
  const shots = process.env.SHOTS, br = await startChrome(chrome);
  try {
    for (const [label, d] of [['vehicle', VEHICLE], ['phone', PHONE]]) {
      const s = await screen(`scr-yta-${label}-0001`);
      const t = await openTab(br, d, { base: BASE, reduced: true });
      await t.s('Network.setCookie', { name: s.cookie.split('=')[0], value: s.cookie.slice(s.cookie.indexOf('=') + 1), url: BASE });
      const shot = async (n) => { if (shots) { await wait(400); fs.writeFileSync(path.join(shots, `${label}-${n}.png`), Buffer.from((await t.s('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } };
      await t.go(''); await t.until('!!document.querySelector("#view .card")', 10000);
      await t.ev('(()=>{const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="Not now"&&x.offsetParent);if(b)b.click();location.hash="#/yt"})()'); // (the first visit's welcome put away)
      await t.until('!!document.querySelector("#yta-btn") && !!document.querySelector("#yt-body .card")', 15000);
      const box = await t.ev(`(()=>{const b=document.getElementById('yta-btn').getBoundingClientRect(),n=document.querySelector('.lib-tabs').getBoundingClientRect();return {right:innerWidth-b.right,w:b.width,over:n.right>b.left+1,wide:document.documentElement.scrollWidth>innerWidth}})()`);
      ok(box.w >= 44 && box.right >= 0 && !box.over && !box.wide, `${label}: the picture is at the end of the tabs, over none of them (${Math.round(box.w)} px)`);
      await shot('page');
      await t.ev('document.getElementById("yta-btn").click()'); await t.until('document.querySelectorAll("#sheet .who-p").length === 4', 5000);
      const sheet = await t.ev('({h:document.querySelector(".ws-h").textContent, n:[...document.querySelectorAll("#sheet .who-name")].map(x=>x.textContent).join(), on:(document.querySelector("#sheet .who-p.on .who-name")||{}).textContent, link:!!document.querySelector("#sheet .ws-link")})');
      ok(sheet.h === 'YouTube account' && sheet.n === 'Alex,Sam,Family,Add account' && sheet.on === 'Alex' && !sheet.link, `${label}: the sheet lists the accounts, the one in use marked, then Add account`);
      await shot('sheet');
      await t.ev('document.querySelectorAll("#sheet .who-p")[1].click()');
      await t.until('document.getElementById("sheet").hidden && /Sam/.test((document.getElementById("yta-btn")||{ariaLabel:""}).ariaLabel) && /Sam’s/.test(document.getElementById("yt-body").textContent)', 8000);
      ok(!(await t.ev('/Alex’s/.test(document.getElementById("yt-body").textContent)')), `${label}: one tap, and the page is the other account’s`);
      await t.ev('location.hash="#/settings/source/youtube"'); await t.until('document.querySelectorAll(".yta-row").length === 3', 8000);
      const set = await t.ev('({on:[...document.querySelectorAll(".yta-row")].filter(r=>r.querySelector(".av.on")).map(r=>r.querySelector(".set-label").textContent).join(), out:document.querySelectorAll(".yta-row")[2].textContent.replace(/\\s+/g," "), cut:[...document.querySelectorAll(".yta-row .set-label")].some(x=>x.scrollWidth>x.clientWidth+1), wide:document.documentElement.scrollWidth>innerWidth})');
      ok(set.on === 'Sam' && /Signed out.*Sign in.*Hold to remove/.test(set.out) && !set.cut && !set.wide, `${label}: Settings lists them, the ring on the one in use, the one signed out with its way back in`);
      await t.ev('document.querySelector(".yta-row").scrollIntoView({block:"center"})'); await shot('settings');
      ok(!t.errors.length, `${label}: no errors on the pages${t.errors.length ? ` (${t.errors.join('; ')})` : ''}`);
    }
  } finally { await br.cleanup(); }
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
