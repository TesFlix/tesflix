// Library pages: a library's grid, a film, a show and its seasons, collections, and Search.
import { $, esc, enc, onPhone, CHOOSE } from './util.js';
import { guestSearched, nextBtn, whereLine } from './guest.js';
import { goTo, routeNow } from './util.js';
import { HELD, backdrop, chrome, gameAttrs, gameSub, gamesIndex, matchGames, route } from './app.js';
import { PLAY_DARK, allSections, api, left, refreshing, sectionCache, session, sized, smooth, sourceName, sources, toast, versionChoice, view } from './core.js';
import { hevcNow } from './playback.js';
import { card, channelTile, fromAddons, epCard, epCode, itemAttr, itemHref, itemKey, itemsByKey, leftLong, pageArt, playHref, skeletonGrid, skeletonRows, skeletonShow } from './cards.js';
import { fitMeta } from './billboard.js';
import { musicResults, showMusic, wireMusicResults } from './music.js';
import { APPS, arrange, isMusic } from './search.js';
import { serviceOf } from './services.js';
import { MORE_SVG, openVersions, setSaved } from './watched.js';

// A phone's title page only (style.css .ph-only): Start over's and Up Next's marks, and the season button's chevron.
const RESTART_SVG = '<svg class="ph-only" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9"></path><path d="M4 4v4.5h4.5"></path></svg>';
const CHECK_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';
const PLUS_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>';
const CHEV_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>';

// ---- Library pages -----------------------------------------------------------------
// Plex and Jellyfin libraries open on Recommended (rows), with Library (the
// full grid: sort, unwatched, A–Z bar, loads as you scroll), Genres and
// Collections. IPTV keeps its plain grid with category chips.

const LIB_SORTS = [['title', 'Title'], ['added', 'Recently added'], ['year', 'Year'], ['rating', 'Rating']];
const libPrefs = {}; // per library: {sort, unwatched}
let libObserver = null;
// One observer loads more as the end of a list comes near; each page replaces the last one's.
export function stopWatchingEnd() { if (libObserver) { libObserver.disconnect(); libObserver = null; } }
export function watchEnd(el, fn, rootMargin) {
  stopWatchingEnd();
  if (!el) return;
  libObserver = new IntersectionObserver(fn, { rootMargin });
  libObserver.observe(el);
}
const GENRE_TINTS = ['#5E5CE6', '#FF375F', '#FF9F0A', '#30D158', '#64D2FF', '#BF5AF2', '#FF6961', '#0A84FF', '#66D4CF', '#FFD60A'];

export async function showSection(sk, key, a, b, c) {
  await allSections();
  const msec = (sectionCache || []).find(x => x.sk === sk && String(x.key) === String(key));
  if (msec && msec.type === 'music') return showMusic(sk, key, a || 'foryou');
  const src = sources().find(x => x.id === sk) || {};
  if (src.kind !== 'plex' && src.kind !== 'jellyfin') return showGrid(sk, key, a);
  chrome(true, `${sk}/${key}`);
  backdrop(HELD);
  const sec = (sectionCache || []).find(x => x.sk === sk && String(x.key) === String(key)) || { title: 'Library' };
  const tab = ['rec', 'all', 'genres', 'collections', 'genre'].includes(a) ? a : 'rec';
  const tabs = [['rec', 'Recommended'], ['all', 'Library'], ['genres', 'Genres'], ...(src.kind === 'plex' ? [['collections', 'Collections']] : [])];
  const base = `#/lib/${sk}/${enc(key)}`;
  const head = (count = '') => `<div class="lib-head"><h1>${esc(tab === 'genre' ? `${sec.title}: ${c || 'Genre'}` : sec.title)}${count !== '' ? ` <span class="count">${count}</span>` : ''}</h1>
    <nav class="chips lib-tabs" aria-label="${esc(sec.title)}">${tabs.map(([k, l]) => `<a class="chip${k === tab || (tab === 'genre' && k === 'genres') ? ' on' : ''}" href="${base}/${k}">${l}</a>`).join('')}</nav></div>`;
  view.innerHTML = `${head()}${tab === 'rec' ? skeletonRows(3) : tab === 'genres' ? '' : skeletonGrid()}`;
  const x = (what, qs = '') => api(`/api/src/${sk}/section/${enc(key)}/${what}${qs}`);

  if (tab === 'rec') {
    const r = await x('rows');
    if (!r.rows.length) return showSection(sk, key, 'all');
    view.innerHTML = `${head()}${r.rows.map(row => `<h2>${esc(row.title)}</h2><div class="row">${row.items.map(i => card(i)).join('')}</div>`).join('')}`;
    return;
  }
  if (tab === 'genres') {
    const r = await x('genres');
    view.innerHTML = `${head()}${r.genres.length ? `<div class="genre-grid fade-in">${r.genres.map((g, i) => `<a class="genre-tile" data-tint="${GENRE_TINTS[i % GENRE_TINTS.length]}" href="${base}/genre/${enc(g.id)}/${enc(g.title)}">${esc(g.title)}</a>`).join('')}</div>` : '<p class="muted">No genres in this library.</p>'}`;
    return;
  }
  if (tab === 'collections') {
    const r = await x('collections');
    view.innerHTML = `${head(r.items.length || '')}${r.items.length ? `<div class="grid fade-in">${r.items.map(i => card(i)).join('')}</div>` : '<p class="muted">No collections in this library.</p>'}`;
    return;
  }
  // Library grid (tab 'all', or 'genre' with b = genre id)
  const pk = `${sk}/${key}`;
  const p = libPrefs[pk] || (libPrefs[pk] = { sort: 'title', unwatched: false });
  const genre = tab === 'genre' ? b : '';
  const qs = () => `sort=${p.sort}${p.unwatched ? '&unwatched=1' : ''}${genre ? `&genre=${enc(genre)}` : ''}`;
  const q = (s) => `/api/src/${sk}/section/${enc(key)}?start=${s}&${qs()}`;
  const first = await api(q(0));
  view.innerHTML = `${head(first.total)}
    <div class="lib-tools">
      <div class="chips" role="radiogroup" aria-label="Sort">${LIB_SORTS.map(([v, l]) => `<button class="chip${p.sort === v ? ' on' : ''}" role="radio" aria-checked="${p.sort === v}" data-sort="${v}">${l}</button>`).join('')}</div>
      <button class="chip${p.unwatched ? ' on' : ''}" id="lib-unw" aria-pressed="${p.unwatched}">Unwatched</button>
    </div>
    <div class="grid" id="grid"></div><div id="grid-end" class="grid-end"></div>
    <nav class="az" id="az" aria-label="Jump to letter" hidden></nav>`;
  let start = 0, total = first.total, loading = false, ahead = null, gen = 0; // gen: bumped by a letter jump
  let low = 0, upBusy = false; // low: the first title loaded (above it after a letter jump)
  const SKEL = '<div class="card skel"><div class="art sk"></div><div class="sk sk-line"></div></div>';
  const add = (r) => {
    const g = $('grid');
    g.querySelectorAll('.skel').forEach(x => x.remove());
    const was = g.children.length;
    if (!was) low = r.start;
    g.insertAdjacentHTML('beforeend', r.items.map(i => card(i)).join(''));
    for (let i = was; i < g.children.length; i++) g.children[i].dataset.idx = r.start + (i - was); // place in the library, for the A–Z bar
    start = r.start + r.items.length;
    total = r.total;
    if (!r.items.length) start = total;
  };
  add(first);
  if (!first.items.length) $('grid').outerHTML = `<p class="muted">${p.unwatched ? 'Everything here has been watched.' : 'Nothing here.'}</p>`;
  // Stay ahead of a flick: keep loading while the end is within ~5 screens, fetch the
  // next page as soon as one lands, and show grey posters while one is on its way.
  const page = (s) => { if (ahead && ahead.s === s) { const pr = ahead.p; ahead = null; return pr; } return api(q(s)); };
  const prefetch = () => {
    if (start >= total || (ahead && ahead.s === start)) return;
    const s = start;
    ahead = { s, p: api(q(s)) };
    ahead.p.catch(() => { if (ahead && ahead.s === s) ahead = null; });
  };
  const near = () => { const e = $('grid-end'); return !!e && e.getBoundingClientRect().top < innerHeight * 5; };
  const fill = async () => {
    if (loading || !$('grid')) return;
    loading = true;
    const my = gen;
    try {
      while (start < total && $('grid') && near()) {
        const g = $('grid');
        if (!g.querySelector('.skel')) g.insertAdjacentHTML('beforeend', SKEL.repeat(Math.min(21, total - start)));
        const r = await page(start);
        if (my !== gen) break; // a letter jump replaced the grid meanwhile
        add(r);
      }
      if ($('grid') && my === gen) prefetch();
    } catch (err) { if (my === gen) { toast(err.message); if ($('grid')) $('grid').querySelectorAll('.skel').forEach(x => x.remove()); } }
    loading = false;
    if (my !== gen) fill(); // carry on from the new place
  };
  // After a letter jump, scrolling back up loads the titles before it: a page is put in
  // above and the page scrolls down by the same height, so nothing moves on screen.
  const fillUp = async () => {
    const g0 = $('grid');
    if (upBusy || low <= 0 || !g0 || g0.getBoundingClientRect().top < -innerHeight * 2) return;
    upBusy = true;
    const my = gen;
    try {
      const s0 = Math.max(0, low - 60);
      const r = await api(q(s0));
      const g = $('grid');
      if (my !== gen || !g) return;
      const items = r.items.slice(0, low - s0);
      // Keep whatever card is on screen where it is (the browser's own scroll anchoring
      // may already have done it; only make up what's left).
      const anchor = [...g.children].find(c => c.getBoundingClientRect().bottom > 0) || g.firstElementChild;
      const y0 = anchor ? anchor.getBoundingClientRect().top : 0;
      g.insertAdjacentHTML('afterbegin', items.map(i => card(i)).join(''));
      for (let i = 0; i < items.length; i++) g.children[i].dataset.idx = s0 + i;
      low = s0;
      if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - y0);
    } catch {} finally { upBusy = false; }
  };
  watchEnd($('grid-end'), (es) => { if (es[0].isIntersecting) fill(); }, '3000px 0px');
  let fillRaf = 0, lastY = scrollY;
  const onLibScroll = () => {
    if (!$('grid')) { removeEventListener('scroll', onLibScroll); return; }
    const up = scrollY < lastY; lastY = scrollY;
    if (!fillRaf) fillRaf = requestAnimationFrame(() => { fillRaf = 0; fill(); if (up) fillUp(); });
  };
  addEventListener('scroll', onLibScroll, { passive: true });
  fill();
  view.querySelectorAll('[data-sort]').forEach(btn => { btn.onclick = () => { p.sort = btn.dataset.sort; route(); }; });
  $('lib-unw').onclick = () => { p.unwatched = !p.unwatched; route(); };
  // A–Z bar: only for title order, only letters that exist.
  if (p.sort === 'title' && total > 60) {
    x('letters', `?${qs()}`).then(r => {
      const az = $('az'); if (!az || !r.letters.length) return;
      az.innerHTML = r.letters.map(l => `<button data-off="${l.offset}" aria-label="Jump to ${esc(l.letter)}">${esc(l.letter)}</button>`).join('');
      az.hidden = false;
      // Tap a letter, or slide along the bar (a big letter shows where you are) and lift.
      const jump = async (btn) => {
        if (!btn) return;
        const my = ++gen;
        ahead = null;
        az.querySelectorAll('button').forEach(z => z.classList.toggle('on', z === btn));
        try {
          const r2 = await api(q(Number(btn.dataset.off)));
          if (my !== gen || !$('grid')) return;
          $('grid').innerHTML = '';
          add(r2);
          window.scrollTo({ top: Math.max(0, $('grid').offsetTop - 140), behavior: smooth() });
        } catch (err) { toast(err.message); }
        fill();
      };
      let sliding = false, cur = null;
      const bubble = document.createElement('div');
      bubble.className = 'az-bubble glass'; bubble.hidden = true; bubble.setAttribute('aria-hidden', 'true');
      az.after(bubble);
      const pick = (y) => {
        const r = az.getBoundingClientRect();
        const b = (document.elementFromPoint(r.left + r.width / 2, Math.min(r.bottom - 2, Math.max(r.top + 2, y))) || az).closest('#az [data-off]');
        if (!b || b === cur) return;
        cur = b;
        az.querySelectorAll('button').forEach(z => z.classList.toggle('on', z === b));
        bubble.textContent = b.textContent;
        bubble.style.top = `${b.getBoundingClientRect().top + b.offsetHeight / 2}px`;
        bubble.hidden = false;
      };
      az.onpointerdown = (e) => { sliding = true; cur = null; az.setPointerCapture(e.pointerId); pick(e.clientY); e.preventDefault(); };
      az.onpointermove = (e) => { if (sliding) pick(e.clientY); };
      az.onpointerup = az.onpointercancel = () => { if (!sliding) return; sliding = false; bubble.hidden = true; jump(cur); };
      az.onclick = (e) => { if (e.detail === 0) jump(e.target.closest('[data-off]')); }; // keyboard
      // Keep the letter in step with scrolling: the letter of the top row on screen.
      const offs = [...az.querySelectorAll('[data-off]')].map(b => [Number(b.dataset.off), b]);
      let raf = 0;
      const follow = () => {
        raf = 0;
        if (!document.body.contains(az)) { removeEventListener('scroll', onScroll); return; }
        if (sliding || !$('grid')) return;
        const g = $('grid').getBoundingClientRect();
        let el = null;
        for (let y = 150; y < 420 && !el; y += 40) el = (document.elementFromPoint(g.left + 30, y) || document.body).closest('#grid > [data-idx]');
        if (!el) return;
        const idx = Number(el.dataset.idx);
        let on = offs[0][1];
        for (const [o, b] of offs) if (o <= idx) on = b; else break;
        if (!on.classList.contains('on')) az.querySelectorAll('button').forEach(z => z.classList.toggle('on', z === on));
      };
      const onScroll = () => { if (!raf) raf = requestAnimationFrame(follow); };
      addEventListener('scroll', onScroll, { passive: true });
      follow();
    }).catch(() => {});
  }
}

// IPTV libraries (and anything without the extras): one grid, category chips.
/** A catalog of the person's add-ons (Stremio, Nuvio) among the others: films or series, which catalog, which genre. */
function browseChips(sk, key, genre, list) {
  const cur = list.find(c => c.key === key);
  if (!cur) return ['', '']; // (their library: not one of the catalogs)
  const kinds = [...new Map(list.map(c => [c.type, c.kind])).entries()], of = (t) => list.filter(c => c.type === t);
  const chip = (on, href, label) => `<a class="chip${on ? ' on' : ''}" href="${href}"${on ? ' aria-current="true"' : ''}>${esc(label)}</a>`, at = (c, g) => `#/lib/${sk}/${enc(c.key)}${g ? `/${enc(g)}` : ''}`;
  const row = (name, chips) => chips.length > 1 ? `<nav class="chips br-row" aria-label="${name}">${chips.join('')}</nav>` : '';
  // (The other kind opens on the catalog of the same name, and keeps the genre, where it has them.)
  const twin = (t) => of(t).find(c => c.title === cur.title) || of(t)[0];
  return [kinds.length > 1 ? `<nav class="chips lib-tabs" aria-label="Kind">${kinds.map(([t, k]) => { const c = t === cur.type ? cur : twin(t); return chip(t === cur.type, at(c, c.genres.includes(genre) ? genre : ''), k); }).join('')}</nav>` : '',
    row('Catalog', of(cur.type).map(c => chip(c === cur, at(c, c.genres.includes(genre) ? genre : ''), c.title))) + row('Genre', [...(cur.always || !cur.genres.length ? [] : [chip(!genre, at(cur), 'All')]), ...cur.genres.map(g => chip(g === genre, at(cur, g), g))])];
}
async function showGrid(sk, key, group) {
  chrome(true, sk === 'stremio' || sk === 'nuvio' ? sk : `${sk}/${key}`); // (Stremio's and Nuvio's catalogs belong to their one app)
  backdrop(null);
  view.innerHTML = skeletonGrid();
  let start = 0;
  const q = (s) => `/api/src/${sk}/section/${enc(key)}?start=${s}${group ? `&group=${enc(group)}` : ''}`;
  const addons = fromAddons(sk);
  const [first, cats] = await Promise.all([api(q(0)), addons ? api(`/api/src/${sk}/section/${enc(key)}/catalogs`).then(r => r.catalogs || [], () => []) : []]);
  const [kinds, browse] = addons ? browseChips(sk, key, first.genre || '', cats) : ['', ''];
  const chips = first.groups && first.groups.length > 1
    ? `<div class="chips"><a class="chip${group ? '' : ' on'}" href="#/lib/${sk}/${enc(key)}">All</a>${first.groups.map(g => `<a class="chip${g === group ? ' on' : ''}" href="#/lib/${sk}/${enc(key)}/${enc(g)}">${esc(g)}</a>`).join('')}</div>` : '';
  view.innerHTML = `${kinds ? `<div class="lib-head br-head"><h1>${esc(first.title)}</h1>${kinds}</div>` : `<h1>${esc(first.title)}${first.open ? '' : ` <span class="count">${first.total}</span>`}</h1>`}${browse}${chips}${first.items.length ? '' : '<p class="muted">Nothing here.</p>'}<div class="grid" id="grid"></div><div id="grid-end" class="grid-end"></div>`;
  let total = first.total, loading = false;
  const add = (r) => {
    $('grid').insertAdjacentHTML('beforeend', r.items.map(i => card(i)).join(''));
    start = r.start + r.items.length;
    total = r.items.length ? r.total : start;
  };
  add(first);
  watchEnd($('grid-end'), async (es) => {
    if (!es[0].isIntersecting || loading || start >= total || !$('grid')) return;
    loading = true;
    try { add(await api(q(start))); } catch (err) { toast(err.message); }
    loading = false;
  }, '900px 0px');
}

// A collection: its titles in a grid.
export async function showCollection(sk, id) {
  await allSections();
  chrome(true, '');
  backdrop(HELD);
  view.innerHTML = skeletonGrid();
  const r = await api(`/api/src/${sk}/children/${enc(id)}`);
  view.innerHTML = `<h1>${esc(r.title || 'Collection')} <span class="count">${r.items.length}</span></h1><div class="grid fade-in">${r.items.map(i => card(i)).join('')}</div>`;
}

// A title page's facts on a phone (style.css .tp-meta): each its own part, so the line fits by taking parts off its end
// (billboard.js fitMeta), the source's name first; the rating a tag at the end. Wider screens show the same facts as one
// run of words (.tp-plain): split into parts there, the words were set a fraction of a pixel differently.
const tpFacts = (first, genres, rating, source) => [...first.map(f => `<span class="g">${esc(f)}</span>`), ...genres.filter(Boolean).map(g => `<span class="g">${esc(g)}</span>`),
  source ? `<span class="g g-drop tp-src">${esc(source)}</span>` : '', rating ? `<span class="tp-rate">${esc(rating)}</span>` : ''].join('');

// Show page: artwork header, season switcher, a row of episodes.
const logoOr = (m, title) => m && m.logo ? `<img class="title-logo" src="${sized(m.logo, 900, 300)}" alt="${esc(title)}" data-title="${esc(title)}">` : `<h1>${esc(title)}</h1>`;
function wireLogo() {
  const logo = view.querySelector('.title-logo');
  if (logo) logo.onerror = () => { logo.outerHTML = `<h1>${esc(logo.dataset.title)}</h1>`; };
}
// A film's or a show's own buttons where its source is made of add-ons (Stremio, Nuvio): its trailer, their library there,
// and, for a film, the versions the add-ons have (an episode's are in the sheet a long press opens).
const saveSay = (on) => on ? `${CHECK_SVG}In library` : `${PLUS_SVG}Library`;
const moreBtns = (m) => !m || CHOOSE ? '' : `${m.trailer && sources().some(x => x.kind === 'youtube') ? `<a class="btn ghost" id="tp-trailer" href="#/play/youtube/${enc(m.trailer)}">Trailer</a>` : ''}${
  typeof m.saved === 'boolean' ? `<button class="btn ghost tp-lib" type="button" id="tp-lib" aria-label="${m.saved ? 'Remove from library' : 'Add to library'}">${saveSay(m.saved)}</button>` : ''}${
  m.type === 'movie' && fromAddons(m.sk) ? '<button class="btn ghost" type="button" id="tp-vers">Versions</button>' : ''}`;
function wireMore(m) {
  if ($('tp-trailer')) $('tp-trailer').onclick = () => { try { sessionStorage.setItem('tf-trailer', m.trailer); } catch {} };
  if ($('tp-vers')) $('tp-vers').onclick = () => openVersions(m);
  const b = $('tp-lib');
  if (b) b.onclick = async () => {
    b.disabled = true;
    await setSaved(m, !m.saved, (on) => { b.innerHTML = saveSay(on); b.setAttribute('aria-label', on ? 'Remove from library' : 'Add to library'); });
    b.disabled = false;
  };
}
export async function showShow(sk, id, seasonId) {
  await allSections();
  chrome(true, '');
  view.innerHTML = skeletonShow();
  const [info, r] = await Promise.all([api(`/api/src/${sk}/item/${enc(id)}`).catch(() => null), api(`/api/src/${sk}/children/${enc(id)}`)]);
  // Specials go last, and never decide where the page opens: it opens on the first
  // numbered season with something left to watch (the one you're in the middle of).
  const isSpecials = (s) => s.index === 0 || /^specials$/i.test(s.title || '');
  const seasons = r.items.length && r.items[0].type === 'season' ? [...r.items.filter(s => !isSpecials(s)), ...r.items.filter(isSpecials)] : null;
  let season = null, eps = r.items;
  if (seasons) {
    season = seasons.find(s => String(s.id) === String(seasonId)) || seasons.find(s => s.unwatched && !isSpecials(s)) || seasons.find(s => !isSpecials(s)) || seasons[0];
    eps = (await api(`/api/src/${sk}/children/${enc(season.id)}`)).items;
  }
  const next = eps.find(e => e.viewOffset > 0 && !e.watched) || eps.find(e => !e.watched) || eps[0];
  const art = (info && (info.bg || info.art || info.thumb)) || (seasons && seasons[0].thumb) || (eps[0] && eps[0].thumb);
  backdrop(art);
  const title = (info && info.type !== 'season' && info.title) || (eps[0] && eps[0].grandparent) || r.title;
  const showKey = info ? itemKey(info) : '';
  const many = seasons && seasons.length > 1;
  const first = [info && info.year, seasons ? `${seasons.length} season${seasons.length > 1 ? 's' : ''}` : ''].filter(Boolean);
  if (info && info.score) first.push(`★ ${info.score}`);
  const plain = [...first, info && info.contentRating, ((info && info.genres) || []).join(', '), sourceName(sk)].filter(Boolean);
  const facts = tpFacts(first, (info && info.genres) || [], info && info.contentRating, sourceName(sk)); // (a phone's line has the genres and rating too)
  const doneSeason = (s) => s.watched || (s.leafCount > 0 && s.unwatched === 0);
  view.innerHTML = `${pageArt(art, 'tp-art')}
    <div class="show-head tp-head">
      <div class="txt">
        ${logoOr(info && info.type === 'show' ? info : null, title)}
        <div class="meta tp-plain">${esc(plain.join(' · '))}</div><div class="meta tp-meta">${facts}</div>
        ${info && info.summary ? `<p class="muted show-sum">${esc(info.summary)}</p>` : ''}
        ${next || showKey || moreBtns(info) ? `<div class="row-btns">${next ? `<a class="btn" href="${playHref(next)}">${PLAY_DARK}${CHOOSE ? `Play ${esc(epCode(next))} for everyone` : `${next.viewOffset ? 'Resume' : 'Play'} ${esc(epCode(next))}`}</a>${CHOOSE ? nextBtn(next) : ''}` : ''}${moreBtns(info)}${showKey ? `<button class="glass-btn more-btn" type="button" data-item-menu="${esc(showKey)}" aria-label="More for ${esc(title)}">${MORE_SVG}</button>` : ''}</div>${CHOOSE ? whereLine() : ''}` : ''}
      </div>
    </div>
    ${many ? `<div class="season-row"><button class="season-pick" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="ss-sheet">${esc(season.title)}${CHEV_SVG}</button><span class="season-n">${eps.length} episode${eps.length === 1 ? '' : 's'}</span></div>` : ''}
    ${many ? `<div class="chips season-chips">${seasons.map(s => `<a class="chip${s === season ? ' on' : ''}" href="#/show/${sk}/${enc(id)}/${enc(s.id)}"${itemAttr(s)}>${esc(s.title)}</a>`).join('')}</div>` : ''}
    <div class="eps tp-eps">${eps.map(ep => epCard(ep, ep === next, itemAttr(ep))).join('')}</div>
    ${many ? `<div class="ss-scrim" id="ss-scrim"></div><div class="ss-sheet" id="ss-sheet" role="dialog" aria-modal="true" aria-label="Seasons"><div class="ss-head"><div class="shelf-grab"></div><h2>Seasons</h2></div>
      <nav class="ss-tiles" aria-label="Seasons">${seasons.map(s => `<a class="ss-tile${s === season ? ' on' : ''}" href="#/show/${sk}/${enc(id)}/${enc(s.id)}"${s === season ? ' aria-current="true"' : ''}><span class="ss-name">${esc(s.title)}</span>${doneSeason(s) ? '<span class="ss-done" aria-hidden="true">✓</span><span class="sr-only">, watched</span>' : ''}</a>`).join('')}</nav></div>` : ''}`;
  fitMeta(view);
  wireLogo();
  wireMore(info);
  wireSeasonSheet();
  const cur = view.querySelector('.ep.current');
  // (A phone's list runs down the page: brought into view, it would scroll the art away. There a season picked from its
  // sheet keeps its place at the list instead.)
  if (onPhone()) { if (seasonId && many) view.querySelector('.season-row').scrollIntoView({ block: 'start' }); }
  else if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
}

// A phone's seasons: one button, its sheet over the dimmed page, two to a row (style.css .ss-sheet), as Watch and Music's
// are. A season, the dimmed page, the button again, Escape or a drag down from the handle past 80 px closes it.
function wireSeasonSheet() {
  const pick = view.querySelector('.season-pick'), sheet = $('ss-sheet'), scrim = $('ss-scrim');
  if (!pick || !sheet || !scrim) return;
  const onKey = (e) => { if (e.key === 'Escape') set(false); };
  const set = (open) => {
    sheet.classList.toggle('open', open); scrim.classList.toggle('open', open);
    pick.setAttribute('aria-expanded', String(open));
    if (open && sheet.isConnected) { addEventListener('keydown', onKey); (sheet.querySelector('.ss-tile.on') || sheet.querySelector('.ss-tile')).focus({ preventScroll: true, focusVisible: false }); }
    else { removeEventListener('keydown', onKey); if (sheet.isConnected && sheet.contains(document.activeElement)) pick.focus({ preventScroll: true, focusVisible: false }); }
  };
  pick.onclick = () => set(!sheet.classList.contains('open'));
  scrim.onclick = () => set(false);
  sheet.addEventListener('click', (e) => { if (e.target.closest('.ss-tile')) set(false); });
  const head = sheet.querySelector('.ss-head');
  let y0 = null;
  head.onpointerdown = (e) => { y0 = e.clientY; sheet.classList.add('dragging'); try { head.setPointerCapture(e.pointerId); } catch {} };
  head.onpointermove = (e) => { if (y0 != null) sheet.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; };
  head.onpointerup = head.onpointercancel = (e) => { if (y0 == null) return; const d = e.clientY - y0; y0 = null; sheet.classList.remove('dragging'); sheet.style.transform = ''; if (d > 80) set(false); };
}

// A movie: its art fills the screen, the title (its logo when there is one), a few facts,
// three lines of summary, and Play / Resume (with Start over when partly watched).
export async function showMovie(sk, id) {
  await allSections();
  chrome(true, '');
  view.innerHTML = skeletonShow();
  const m = await api(`/api/src/${sk}/item/${enc(id)}${hevcNow() ? `?hevc=${hevcNow()}` : ''}`); // (hevc: which version Auto would play here)
  const art = m.bg || m.art || m.thumb;
  backdrop(art);
  const key = itemKey(m);
  const resume = m.viewOffset > 30 && (!m.duration || m.viewOffset < m.duration - 60);
  const len = m.duration ? `${Math.floor(m.duration / 3600) ? `${Math.floor(m.duration / 3600)} h ` : ''}${Math.round(m.duration % 3600 / 60)} min` : '';
  const score = m.score ? `★ ${m.score}` : '';
  const plain = [m.year, len, score, m.contentRating, (m.genres || []).join(', '), sourceName(sk)].filter(Boolean);
  const facts = tpFacts([m.year, len, score].filter(Boolean), m.genres || [], m.contentRating, sourceName(sk));
  view.innerHTML = `${pageArt(art, 'tp-art')}
    <div class="show-head movie-head tp-head">
      <div class="txt">
        ${logoOr(m, m.title)}
        <div class="meta tp-plain">${esc(plain.join(' · '))}</div><div class="meta tp-meta">${facts}</div>
        ${m.summary ? `<p class="muted show-sum">${esc(m.summary)}</p>` : ''}
        <div class="row-btns">
          <a class="btn" href="${playHref(m)}">${PLAY_DARK}${CHOOSE ? 'Play for everyone' : resume ? `Resume <span class="btn-sub"><span class="ph-no">${esc(left(m.duration - m.viewOffset))}</span><span class="ph-only">${esc(leftLong(m.duration - m.viewOffset))}</span></span>` : 'Play'}</a>
          ${CHOOSE ? nextBtn(m) : ''}
          ${resume && !CHOOSE ? `<button class="btn ghost" type="button" id="start-over">${RESTART_SVG}Start over</button>` : ''}
          ${moreBtns(m)}
          ${key ? `<button class="glass-btn more-btn" type="button" data-item-menu="${esc(key)}" aria-label="More for ${esc(m.title)}">${MORE_SVG}</button>` : ''}
          ${key && !CHOOSE ? `<button class="btn ghost ph-only tp-queue" type="button" data-item-queue="${esc(key)}">${PLUS_SVG}Up Next</button>` : ''}
        </div>
        ${CHOOSE ? whereLine() : versionRow(sk, id, m)}
      </div>
    </div>`;
  if (key) itemsByKey.set(key, m);
  fitMeta(view);
  wireLogo();
  wireMore(m);
  wireVersions(sk, id);
  if ($('start-over')) $('start-over').onclick = () => {
    try { sessionStorage.setItem('tc-resume', JSON.stringify({ sk, id, t: 0, at: Date.now() })); } catch {}
    goTo(playHref(m));
  };
}

// A title with more than one version (Plex, Jellyfin): which one plays, chosen here and kept for this title on this screen
// (core.js versionChoice). Auto names the one the server picks for this screen; the player's Quality menu has the same choice.
function versionRow(sk, id, m) {
  if (!Array.isArray(m.versions) || m.versions.length < 2) return '';
  const now = versionChoice.get(sk, id), auto = (m.versions[m.autoVersion] || {}).label;
  const chip = (on, label, v) => `<button class="chip${on ? ' on' : ''}" type="button" data-ver="${v}" aria-pressed="${on}">${esc(label)}</button>`;
  return `<div class="tp-ver" role="group" aria-label="Version"><div class="muted tp-ver-h">Version</div><div class="chips">${chip(now == null, auto ? `Auto (${auto})` : 'Auto', 'auto')}${m.versions.map(x => chip(now === x.id, x.label, x.id)).join('')}</div></div>`;
}
function wireVersions(sk, id) {
  const row = view.querySelector('.tp-ver');
  if (row) row.onclick = (e) => {
    const b = e.target.closest('[data-ver]'); if (!b) return;
    versionChoice.set(sk, id, b.dataset.ver === 'auto' ? null : Number(b.dataset.ver));
    for (const x of row.querySelectorAll('[data-ver]')) { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }
  };
}

// ---- Search -------------------------------------------------------------------

// Search as you type: each source's results appear as soon as it answers
// (your library first, YouTube when it's back); older answers are ignored.
let searchSeq = 0;
// A search's answers are kept ten minutes: come back to (closing what was opened from them, Back), they show as they were,
// where they were, and only what hadn't answered is asked. Pulled down to refresh, everything is asked again.
const searchKept = new Map(); // `${only}|${q}` -> {at, answers: Map(sk -> answer), games, chip}
const SEARCH_KEPT = 10 * 60e3;
const SHORT = { prime: 'Prime Video' };
/** The streaming services signed in to here that a search asks: each search is a page read in the service's own tab on the
 *  server, so the results page asks them, and never what is typed as it is typed. A guest's are fewer (guest.js). */
export const searchedApps = () => (CHOOSE ? guestSearched().map(s => s.id) : APPS.filter(id => session[id])).map(id => ({ id, kind: id, app: true, name: placeName(id) }));
export const placeName = (sk) => SHORT[sk] || sourceName(sk) || (serviceOf(sk) || {}).name || sk;
/** Places in the order they are named: your own libraries, the streaming services, then what add-ons have, then the rest. */
export const ownKind = (s) => s.kind === 'plex' || s.kind === 'jellyfin';
export const inOrder = (list) => { const at = (s) => ownKind(s) ? 0 : s.app ? 1 : s.kind === 'nuvio' ? 2 : s.kind === 'stremio' ? 3 : s.kind === 'youtube' ? 5 : s.kind === 'twitch' ? 6 : s.kind === 'spotify' || s.kind === 'ytmusic' ? 7 : 4; return list.map((s, i) => ({ s, i })).sort((a, b) => at(a.s) - at(b.s) || a.i - b.i).map(x => x.s); };
const listed = (names) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

// One title and every place that has it: pressed on its picture or first place, the first one opens.
function topCard(g) {
  const pic = g.items.find(i => i.poster) || g.items.find(i => i.art || i.thumb) || g.items[0], art = pic.poster || pic.art || pic.thumb;
  return `<article class="sr-one"><a class="art" href="${itemHref(g.items[0])}" tabindex="-1" aria-hidden="true">${art ? `<img src="${sized(art, 300, 450)}" alt="" loading="lazy" data-onerr="noart" data-name="${esc(g.title)}">` : `<span class="noart">${esc(g.title)}</span>`}</a>
    <div class="sr-txt"><h3>${esc(g.title)}</h3><p>${esc([g.type === 'show' ? 'Show' : g.type === 'movie' ? 'Movie' : '', g.year || ''].filter(Boolean).join(', '))}</p>
    <div class="sr-at">${g.items.map((i, n) => `<a class="chip${n ? '' : ' on'}" href="${itemHref(i)}"${itemAttr(i)} aria-label="${esc(`${g.title} on ${placeName(i.sk)}`)}">${esc(placeName(i.sk))}</a>`).join('')}</div></div></article>`;
}
const filmCard = (i) => card(i, !i.poster);
const gameCard = (g) => `<a class="card g-card" ${gameAttrs(g)}><div class="art g-art g-${esc(g.source)}">${g.art ? `<img src="${esc(g.art)}" alt="" loading="lazy">` : `<span class="g-name">${esc(g.name)}</span>`}</div><span class="t">${esc(g.name)}</span><span class="s">${esc(gameSub(g))}</span></a>`;
// The page's parts put in place: one that is the same as before is left alone (a row stays where it was scrolled to).
function place(page, parts) {
  const had = new Map([...page.children].map(e => [e.dataset.k, e])), keep = new Set(parts.map(p => p.k));
  for (const [k, e] of had) if (!keep.has(k)) e.remove();
  parts.forEach((p, i) => {
    let e = had.get(p.k);
    if (!e || e.drawn !== p.html) {
      const held = e && e.contains(document.activeElement) && document.activeElement.dataset.chip, n = document.createElement('section');
      n.dataset.k = p.k; n.drawn = p.html; n.innerHTML = p.html;
      if (e) e.replaceWith(n);
      e = n;
      if (p.wire) p.wire(n);
      if (held !== undefined && held !== false && held !== null) { const b = [...n.querySelectorAll('[data-chip]')].find(x => x.dataset.chip === held); if (b) b.focus({ preventScroll: true }); }
    }
    if (page.children[i] !== e) page.insertBefore(e, page.children[i] || null);
  });
}
export async function showSearch(q, only) {
  const seq = ++searchSeq;
  await allSections();
  if (seq !== searchSeq) return;
  chrome(true, '');
  backdrop(null);
  if (document.activeElement !== $('search')) $('search').value = q;
  if (!view.querySelector('.search-page')) view.innerHTML = '<div class="search-page"></div>';
  const page = view.querySelector('.search-page');
  const srcs = inOrder(only ? sources().filter(x => x.kind === only) : [...sources(), ...searchedApps()]);
  const k = `${only || ''}|${q}`, kept = searchKept.get(k), entry = kept && !refreshing() && Date.now() - kept.at < SEARCH_KEPT ? kept : { at: Date.now(), answers: new Map(), games: [], chip: '' };
  searchKept.delete(k); searchKept.set(k, entry);
  if (searchKept.size > 20) searchKept.delete(searchKept.keys().next().value);
  const asked = srcs.filter(s => !entry.answers.has(s.id)), waiting = new Set(asked), busy = [], failed = [];
  const here = () => seq === searchSeq && page.isConnected && routeNow().startsWith('#/search/');

  const draw = () => {
    if (!here()) return;
    const got = srcs.filter(s => entry.answers.has(s.id)).map(s => ({ s, sk: s.id, own: ownKind(s), ...entry.answers.get(s.id) }));
    const { top, rows } = arrange(got, q), of = (sk) => rows.find(r => r.sk === sk) || { all: [], films: [] };
    const chans = got.flatMap(g => g.channels || []), chips = [];
    const parts = [{ k: 'title', html: `<h1>${only ? `On ${esc(placeName(only))}: ` : 'Results for '}“${esc(q)}”</h1>${only ? `<p class="search-all"><a class="btn ghost" href="#/search/${enc(q)}">Search everything</a></p>` : ''}` }];
    const body = [];
    if (!only && !entry.chip && top.length) body.push({ k: 'top', html: `<h2>Top result${top.length > 1 ? 's' : ''}</h2><div class="sr-top">${top.map(topCard).join('')}</div>` });
    // (One place alone, by its chip or on its own search page: everything it answered, in a grid.)
    for (const g of got) {
      const alone = only || entry.chip === g.sk, f = alone ? of(g.sk).all : of(g.sk).films.slice(0, 20), vids = (g.items || []).filter(i => i.type === 'video'), tunes = (g.items || []).filter(isMusic), name = placeName(g.sk);
      if (of(g.sk).all.length || vids.length || tunes.length) chips.push([g.sk, name]);
      if (!alone && entry.chip) continue;
      const head = (t) => alone ? '' : `<h2>${esc(t)}</h2>`;
      if (f.length) body.push({ k: `${g.sk}/films`, html: `${head(name)}<div class="${alone ? (f.some(i => i.poster) ? 'grid' : 'vgrid') : 'row'}">${f.map(alone && f.some(i => i.poster) ? i => card(i) : filmCard).join('')}</div>` });
      if (vids.length) body.push({ k: `${g.sk}/videos`, html: `${f.length ? '' : head(name)}<div class="${alone ? 'vgrid' : 'row'}">${(alone ? vids : vids.slice(0, 12)).map(i => card(i, true)).join('')}</div>` });
      if (tunes.length) body.push({ k: `${g.sk}/music`, html: `${head(of(g.sk).all.length ? `${name} · Music` : name)}<div class="search-music">${musicResults(alone ? tunes : tunes.filter(i => i.type === 'track').slice(0, 4).concat(tunes.filter(i => i.type !== 'track').slice(0, 16)))}</div>`, wire: (el) => wireMusicResults(el, alone ? tunes : tunes.filter(i => i.type === 'track').slice(0, 4)) });
    }
    if (chans.length) { chips.push([':live', 'Live TV']); if (!entry.chip || entry.chip === ':live') body.push({ k: 'chans', html: `<h2>Channels</h2><div class="row">${chans.map(channelTile).join('')}</div>` }); }
    if (entry.games.length) { chips.push([':games', 'Games']); if (!entry.chip || entry.chip === ':games') body.push({ k: 'games', html: `<h2>Games</h2><div class="row g-row">${entry.games.map(gameCard).join('')}</div>` }); }
    if (!only && chips.length > 1) parts.push({ k: 'chips', html: `<div class="chips br-row" role="group" aria-label="Show">${[['', 'All'], ...chips].map(([v, l]) => `<button class="chip${v === entry.chip ? ' on' : ''}" type="button" data-chip="${esc(v)}" aria-pressed="${v === entry.chip}">${esc(l)}</button>`).join('')}</div>`,
      wire: (el) => { el.onclick = (e) => { const b = e.target.closest('[data-chip]'); if (b) { entry.chip = b.dataset.chip; draw(); } }; } });
    const left = [...waiting], apps = left.filter(s => s.app).map(s => s.name);
    const say = left.length ? (left.length === apps.length && apps.length < 4 ? `Searching ${listed(apps)}…` : 'Searching…') : !chips.length ? 'No matches. Try fewer letters.' : '';
    const notes = [say, busy.length ? `${listed(busy)} can be searched once what’s playing there stops.` : '', failed.length ? `${listed(failed)} didn’t answer.` : ''].filter(Boolean);
    place(page, [...parts, ...body, ...(notes.length ? [{ k: 'say', html: notes.map(t => `<p class="muted" role="status">${esc(t)}</p>`).join('') }] : [])]);
  };
  if (!only) gamesIndex().then(list => { entry.games = matchGames(list, q); draw(); });
  draw();
  const ask = async (s) => {
    try {
      const r = await api(`/api/src/${s.id}/search?q=${enc(q)}`, s.app ? { timeout: 45000 } : {});
      if (r.busy) busy.push(s.name); else entry.answers.set(s.id, r);
    } catch { if (s.app) failed.push(s.name); }
    waiting.delete(s);
    draw();
  };
  // The streaming services a few at a time, and a moment after the page is up: a title opened from the list under the box
  // has this page behind it for an instant, and nothing is asked for that.
  const apps = asked.filter(s => s.app);
  const lane = async () => { for (let s; here() && (s = apps.shift());) await ask(s); };
  await Promise.all([...asked.filter(s => !s.app).map(ask), new Promise(r => setTimeout(r, 400)).then(() => Promise.all([lane(), lane(), lane()]))]);
}
