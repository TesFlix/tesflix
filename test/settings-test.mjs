// Settings: what works everywhere is in Playback, and what only one source does is on that source's page: skipping intros
// and credits on each Plex and Jellyfin server's (above the libraries of one shared with you), SponsorBlock on YouTube's.
// Drawn by a real Chrome where there is one, at a vehicle's size and a phone's.
// Usage: node test/settings-test.mjs   (part of npm test). SHOTS=<folder> keeps the pictures.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { PHONE, VEHICLE, findChrome, openTab, startChrome, wait } from './headless-chrome.mjs';

let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
const chrome = findChrome();
if (!chrome) { console.log('skip: no Chrome here'); process.exit(0); }

const app = express();
app.use(express.json());
const src = (id, kind, name, more = {}) => ({ id, kind, name, kindLabel: { plex: 'Plex', jellyfin: 'Jellyfin', youtube: 'YouTube', twitch: 'Twitch' }[kind], type: 'watch', librariesChosen: true, detail: '', ...more });
let friend = false; // (whether a friend is asking, not the owner)
app.get('/api/session', (req, res) => res.json({ authed: true, role: friend ? 'friend' : 'owner', ...(friend ? { friend: { state: 'on', name: 'Kim' } } : {}), version: 'stand-in', pins: [], notices: [], friendRequests: 0, friendAsking: [], nameNow: [], newsSeen: '9999', tipsSeen: [], profile: { id: null, chosen: true, ask: false },
  ytSponsors: { on: true, kinds: ['sponsor'] }, sources: friend ? [src('plex', 'plex', 'The owner’s server'), src('plex-kim', 'plex', 'Kim’s server')] : [src('plex1', 'plex', 'Home server'), src('jf1', 'jellyfin', 'Cabin server'), src('shared1', 'plex', 'Sam’s server', { shared: true, from: 'Sam' }), src('youtube', 'youtube', 'YouTube', { signedIn: true }), src('twitch', 'twitch', 'Twitch', { signedIn: true })] }));
app.get('/api/sources/:sk/libraries', (req, res) => res.json({ libraries: [{ key: '1', title: 'Films', type: 'movie' }, { key: '2', title: 'Shows', type: 'show', hidden: true }] }));
app.get('/api/games', (req, res) => res.json({ pcs: [] }));
app.get('/api/car/events', (req, res) => res.status(204).end());
app.use('/api', (req, res) => res.json({}));
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')));
const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
const SHOTS = process.env.SHOTS || '';
let b = null;
try {
  b = await startChrome(chrome);
  const tab = await openTab(b, VEHICLE, { base: `http://127.0.0.1:${server.address().port}` });
  await tab.go('index.html'); await tab.until('!!document.querySelector("#dock")', 8000);
  await tab.ev('localStorage.setItem("tesflix.skipIntro", "true")'); // (chosen for every server, before each had its own)
  await tab.go('index.html#/settings/playback'); await wait(500);
  const at = async (hash, ready) => { await tab.ev(`document.querySelector('#view').replaceChildren(); location.hash = ${JSON.stringify(hash)}`); if (!await tab.until(`!!document.querySelector(${JSON.stringify(ready)})`, 6000)) ok(false, `${hash} opens`); await wait(150); }; // (the page takes the address off the bar: the view is emptied, and filled again is there)
  // What a page shows: its headings, its groups' rows, its switches; and whether anything sticks out sideways.
  const look = () => tab.ev(`(() => { const v = document.querySelector('#view') || document.body, t = (e) => e.textContent.replace(/\\s+/g, ' ').trim();
    return { heads: [...v.querySelectorAll('.group-h')].map(t), groups: [...v.querySelectorAll('.set-main .group, .libs-page .group')].map(g => [...g.querySelectorAll('.set-label, .lbl, .set-row.act')].map(t)),
      on: Object.fromEntries([...v.querySelectorAll('input.switch[data-pref], input.switch[data-sb]')].map(i => [i.dataset.pref || i.dataset.sb, i.checked])), wide: document.documentElement.scrollWidth - innerWidth,
      fell: [...v.querySelectorAll('label.set-row > .switch')].filter(i => i.offsetHeight && i.getBoundingClientRect().left < innerWidth / 2).length }; })()`);
  const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const s = await tab.s('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(s.data, 'base64')); };

  await at('#/settings/playback', '[data-pref="resume"]');
  let p = await look(); await shot('playback');
  ok(p.heads.join() === 'Quality,Watching,Subtitles' && p.groups[0].includes('Video') && p.groups[0].includes('Games'), `Playback is Quality, Watching and Subtitles (${p.heads.join(', ')})`);
  ok(!Object.keys(p.on).some(k => /skip|sponsor|^on$/.test(k)), '…with nothing only one source does');

  await at('#/settings/source/plex1', '[data-pref="skipIntro.plex1"]');
  p = await look(); await shot('plex');
  ok(p.on['skipIntro.plex1'] === true && p.on['skipCredits.plex1'] === false, 'a Plex server’s page has both, begun with what was chosen for all of them');
  ok(p.heads.join() === 'Playback,Server' && p.groups.at(-1).join() === 'Hold to remove source', 'the button that removes it is in a group alone, last');
  await tab.ev('document.querySelector(\'[data-pref="skipIntro.plex1"]\').click()');
  await at('#/settings/source/jf1', '[data-pref="skipIntro.jf1"]');
  p = await look(); await shot('jellyfin');
  const kept = await tab.ev('import("/core.js").then(c => JSON.stringify([c.skipsOf("plex1"), c.skipsOf("jf1")]))');
  ok(p.on['skipIntro.jf1'] === true && kept === '[{"intro":false,"credits":false},{"intro":true,"credits":false}]', 'turned off on one server, it stays on for another');

  await at('#/settings/source/youtube', '[data-sb="on"]');
  p = await look(); await shot('youtube');
  ok(p.heads.join() === 'Playback,Account' && p.on.on && p.on.sponsor && !p.on.selfpromo && p.groups.at(-1).join() === 'Hold to turn off YouTube', 'YouTube’s page has SponsorBlock, then the account');
  await at('#/settings/source/twitch', '[data-act="tw-remove"]');
  p = await look();
  ok(!p.heads.length && p.groups.length === 2, 'a source with nothing of its own to choose has no headings');

  await at('#/settings/libraries/shared1', '[data-pref="skipIntro.shared1"]');
  p = await look(); await shot('shared');
  ok(p.on['skipIntro.shared1'] === true && p.heads.join() === 'Playback,Libraries', 'a server shared with you has them above its libraries');
  await tab.ev('document.querySelector(\'[data-pref="skipCredits.shared1"]\').click()');
  ok(await tab.ev('import("/core.js").then(c => c.skipsOf("shared1").credits && !c.skipsOf("plex1").credits)'), '…and they are kept');
  await at('#/settings/libraries/plex1', '#libs');
  ok(!Object.keys((await look()).on).length, 'your own server’s libraries have only the libraries');

  await tab.s('Emulation.setDeviceMetricsOverride', { width: PHONE.width, height: PHONE.height, deviceScaleFactor: 2, mobile: false });
  const wide = [];
  for (const [n, h, r] of [['playback', '#/settings/playback', '[data-pref="resume"]'], ['plex', '#/settings/source/plex1', '[data-pref="skipIntro.plex1"]'], ['youtube', '#/settings/source/youtube', '[data-sb="on"]'], ['shared', '#/settings/libraries/shared1', '[data-pref="skipIntro.shared1"]']]) { await at(h, r); p = await look(); if (p.wide > 0 || p.fell) wide.push(n); await shot(`${n}-phone`); }
  ok(!wide.length, `on a phone nothing sticks out sideways, and every switch is beside its words${wide.length ? ` (${wide.join(', ')})` : ''}`);

  friend = true;
  await tab.go('index.html#/settings/sources'); await tab.until('!!document.querySelector(".src-row")', 6000);
  await at('#/settings/source/plex-kim', '[data-pref="skipIntro.plex-kim"]');
  p = await look();
  ok(p.heads.join() === 'Playback,Server' && !p.groups.flat().includes('Hold to remove source'), 'a friend’s own server opens its page, with both');
  await at('#/settings/libraries/plex', '[data-pref="skipIntro.plex"]');
  ok((await look()).heads.join() === 'Playback,Libraries', '…and the one shared with them has both above its libraries');
} finally { if (b) await b.cleanup(); server.close(); server.closeAllConnections(); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
