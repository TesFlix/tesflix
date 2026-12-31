// Stremio: the person's own add-ons' catalogs as rows (one app in the dock), and signing in
// like a TV (a code approved on their phone). Titles open the usual movie and show pages; the
// first stream that can play here plays (lib/stremio.js).
import { $, esc, enc } from './util.js';
import { goTo, routeNow } from './util.js';
import { HELD, backdrop, chrome, codeTiles } from './app.js';
import { allSections, api, reloadSession, signedOutBy, sources, toast, view } from './core.js';
import { BRAND } from './icons.js';
import { setupPage, waitLine } from './setup.js';
import { card, skeletonRows } from './cards.js';

export const showStremio = () => addonPage({ id: 'stremio', name: 'Stremio', none: 'Your add-ons have no catalogs to show.' });
/** The page of a source made of add-ons (Stremio, Nuvio). `head`: what stands at the end of its heading. `none`: said when it has no rows. */
export async function addonPage({ id, name, head = '', none, lost }) {
  await allSections();
  chrome(true, id);
  backdrop(HELD);
  const here = routeNow();
  view.innerHTML = `<div class="lib-head addon-head"><h1>${esc(name)}</h1><a class="chip addon-browse" id="st-browse" hidden>Browse</a>${head}</div><div id="st-body">${skeletonRows(3)}</div>`;
  try {
    const h = await api(`/api/src/${id}/home`);
    if (routeNow() !== here || !$('st-body')) return;
    const rows = h.browse || [], first = rows.find(r => r.section !== 'library');
    if (first) { $('st-browse').href = `#/lib/${id}/${enc(first.section)}`; $('st-browse').hidden = false; }
    $('st-body').innerHTML = `${h.continue && h.continue.length ? `<h2>Continue</h2><div class="row">${h.continue.map(i => card(i, true, true)).join('')}</div>` : ''}
      ${rows.map(r => `<h2><a href="#/lib/${id}/${enc(r.section)}">${esc(r.title)}</a></h2><div class="row">${r.items.map(i => card(i)).join('')}</div>`).join('')}
      ${rows.length ? '' : `<p class="muted">${esc(none)}</p>`}`;
  } catch (err) {
    if (routeNow() === here && lost && err.code === 'NO_SOURCE') return void await lost(err);
    if (routeNow() === here && $('st-body')) $('st-body').innerHTML = `<p class="err">${esc(err.message)}</p>`;
  }
}

// Signing in: Stremio gives a code; the phone opens link.stremio.com with it and approves.
export let stTimer = null;
export async function showStremioSignin() {
  await allSections();
  chrome(false);
  clearTimeout(stTimer);
  const opts = { close: '#/settings/sources' };
  setupPage(`<div class="sc-body sc-center">${waitLine('Getting a code from Stremio…')}</div>`, { ...opts, narrow: true });
  let r;
  try { r = await api('/api/stremio/signin', { body: {} }); }
  catch (err) { setupPage(`<div class="sc-body sc-center"><h1>Couldn’t start the sign-in</h1><p class="err">${esc(err.message)}</p><a class="btn" href="#/settings/sources">Back</a></div>`, { ...opts, narrow: true }); return; }
  setupPage(`<div class="sc-qr"><div class="qr">${r.qr}</div></div>
    <div class="sc-body">
      <div class="sc-title"><span class="ob-ico kind-stremio">${BRAND.stremio}</span><h1>${signedOutBy('stremio') ? 'Stremio signed you out' : 'Sign in to Stremio'}</h1></div>
      <ol class="sc-steps">
        <li><span>1</span><span class="st-say">Scan the code, or open <b>link.stremio.com</b></span></li>
        <li><span>2</span>${codeTiles(r.code)}</li>
        <li><span>3</span>Sign in and tap <b>Confirm</b></li>
      </ol>
      ${waitLine('Waiting for Stremio…', 'st-state')}
      ${sources().some(x => x.kind === 'stremio') ? '' : '<a class="btn ghost" href="#/add/stremio">Add an add-on by link instead</a>'}
    </div>`, opts);
  const poll = async () => {
    if (routeNow() !== '#/stremio-signin') return;
    try {
      const s = await api('/api/stremio/signin');
      if (s.state === 'done') { toast('Signed in to Stremio'); await reloadSession(); goTo('#/stremio'); return; }
      if (s.state === 'error') { $('st-state').className = 'err'; $('st-state').textContent = s.message || 'Stremio didn’t accept the sign-in.'; return; }
      if (s.state === 'none') return showStremioSignin();
    } catch {}
    stTimer = setTimeout(poll, 3000);
  };
  stTimer = setTimeout(poll, 3000);
}
