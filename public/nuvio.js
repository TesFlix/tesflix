// Nuvio: the add-ons of the person's profile as rows (one app in the dock, as Stremio's: stremio.js), which profile that is,
// and signing in: a QR code approved on the phone, then the profile to use here (lib/nuvio.js).
import { $, esc, goTo, routeNow } from './util.js';
import { chrome, codeTiles } from './app.js';
import { allSections, api, forgetHome, reloadSession, signedOutBy, sources, toast } from './core.js';
import { BRAND } from './icons.js';
import { setupPage, waitLine } from './setup.js';
import { whoPic } from './profiles.js';
import { whoSheet } from './svcwho.js';
import { addonPage } from './stremio.js';

const mine = () => sources().find(x => x.kind === 'nuvio');

/** Who's watching: the account's profiles. `done`: one was picked. `dismissed`: put away with none. */
export function pickNuvioProfile({ done, dismissed } = {}) {
  whoSheet({
    list: async () => (await api('/api/nuvio/profiles')).profiles,
    pick: async (p) => {
      if (p.on) return 'same';
      if (p.locked) return { pin: 4 };
      try { await api('/api/nuvio/profile', { body: { id: p.id } }); } catch (err) { err.refused = true; throw err; }
      return 'ok';
    },
    // (Nuvio checks it, and says when there were too many tries.)
    pin: async (p, digits) => {
      try { await api('/api/nuvio/profile', { body: { id: p.id, pin: digits } }); } catch (err) { err[/PIN/.test(err.code || '') ? 'wrong' : 'refused'] = true; throw err; }
      return 'ok';
    },
    done: async () => { forgetHome(); await reloadSession().catch(() => {}); if (done) done(); },
    dismissed,
  });
}

export async function showNuvio() {
  await allSections();
  if (!mine()) return goTo('#/nuvio-signin'); // (no profile chosen yet, or signed out)
  await addonPage({ id: 'nuvio', name: 'Nuvio', head: `<button class="who-btn svc-who" id="nv-who" type="button" aria-label="Nuvio profile: ${esc(mine().profile)}">${whoPic({ thumb: mine().profilePic, title: mine().profile }, 'who-btn-av')}</button>`,
    none: 'This profile’s add-ons have no catalogs to show. Add some in Nuvio’s app.',
    lost: async (err) => { toast(err.message); forgetHome(); await reloadSession(); goTo('#/nuvio-signin'); } }); // (the profile was deleted, or Nuvio signed them out)
  if ($('nv-who')) $('nv-who').onclick = () => pickNuvioProfile({ done: () => { if (routeNow() === '#/nuvio') showNuvio(); } });
}

let timer = null;
export async function showNuvioSignin() {
  await allSections();
  chrome(false);
  clearTimeout(timer);
  const opts = { close: '#/settings/sources' };
  const here = () => routeNow() === '#/nuvio-signin';
  const signedIn = async () => { toast('Signed in to Nuvio'); forgetHome(); await reloadSession(); if (here()) goTo('#/nuvio'); };
  const choose = () => {
    setupPage(`<div class="sc-body sc-center"><h1>Choose a Nuvio profile</h1><button class="btn" type="button" id="nv-pick">Profiles</button></div>`, { ...opts, narrow: true });
    const open = () => pickNuvioProfile({ done: signedIn });
    $('nv-pick').onclick = open;
    open();
  };
  setupPage(`<div class="sc-body sc-center">${waitLine('Getting a code from Nuvio…')}</div>`, { ...opts, narrow: true });
  let r;
  try {
    if ((await api('/api/nuvio/signin')).state === 'profile') return here() && choose(); // (signed in before, no profile chosen)
    r = await api('/api/nuvio/signin', { body: {} });
  } catch (err) {
    if (here()) setupPage(`<div class="sc-body sc-center"><h1>Couldn’t start the sign-in</h1><p class="err">${esc(err.message)}</p><button class="btn" type="button" id="nv-again">Try again</button></div>`, { ...opts, narrow: true });
    if ($('nv-again')) $('nv-again').onclick = showNuvioSignin;
    return;
  }
  if (!here()) return;
  setupPage(`<div class="sc-qr"><div class="qr">${r.qr}</div></div>
    <div class="sc-body">
      <div class="sc-title"><span class="ob-ico kind-nuvio">${BRAND.nuvio}</span><h1>${signedOutBy('nuvio') ? 'Nuvio signed you out' : 'Sign in to Nuvio'}</h1></div>
      <ol class="sc-steps">
        <li><span>1</span><span class="st-say">Scan the code, or open <b>${esc(r.at)}</b></span></li>
        <li><span>2</span>${codeTiles(r.code)}</li>
        <li><span>3</span>Sign in and approve it</li>
      </ol>
      ${waitLine('Waiting for Nuvio…', 'nv-state')}
    </div>`, opts);
  const poll = async () => {
    if (!here()) return;
    try {
      const s = await api('/api/nuvio/signin');
      if (!here()) return;
      if (s.state === 'done') return void await signedIn();
      if (s.state === 'profile') return choose();
      if (s.state === 'none') return showNuvioSignin(); // (the code ran out, or was refused: a new one)
    } catch {}
    timer = setTimeout(poll, 3000);
  };
  timer = setTimeout(poll, 3000);
}
