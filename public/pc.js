// TesFlix for PC's page (/pc): the wall behind it, and the PC once one is linked.
// The wall is our own drawings (the same as in the app's window, pc/ui/index.html); your games' covers take their places.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DRAWN = [
  '<path d="M7.5 7h9a5 5 0 0 1 4.9 4.1l.9 4.7a2.6 2.6 0 0 1-4.7 1.9L16 15.5H8l-1.6 2.2a2.6 2.6 0 0 1-4.7-1.9l.9-4.7A5 5 0 0 1 7.5 7z"/><path d="M8 9.5v3M6.5 11h3"/><circle cx="15" cy="12" r=".7"/><circle cx="17" cy="10" r=".7"/>',
  '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/>',
  '<circle cx="12" cy="5.5" r="2.8"/><circle cx="12" cy="18.5" r="2.8"/><circle cx="5.5" cy="12" r="2.8"/><circle cx="18.5" cy="12" r="2.8"/>',
  '<rect x="8.5" y="4" width="7" height="7" rx="1.6"/><rect x="1" y="12.5" width="7" height="7" rx="1.6"/><rect x="8.5" y="12.5" width="7" height="7" rx="1.6"/><rect x="16" y="12.5" width="7" height="7" rx="1.6"/>',
  '<rect x="6.5" y="3" width="11" height="18" rx="5.5"/><path d="M12 7v3.5"/>',
  '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5.5H3.5a3.5 3.5 0 0 0 3.7 4M17 5.5h3.5a3.5 3.5 0 0 1-3.7 4M12 14v3.5M8.5 20.5h7M9.5 17.5h5"/>',
  '<path d="M12 20s-8-4.9-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.4C20 15.1 12 20 12 20z"/>',
  '<path d="M5 21V4M5 4.5h13l-3 4 3 4H5"/>',
];
const HUES = [215, 265, 190, 340, 20, 150, 240, 300, 45, 170, 280, 0, 200, 100, 320, 60];
const wall = $('wall');
const tile = (i) => `<span><i><span><svg viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.82)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${DRAWN[(i * 5) % DRAWN.length]}</svg></span><b></b></i></span>`;
// (its color set here: the page takes styles from our own files only, not from HTML)
const tint = (t, i) => { const h = HUES[(i * 7) % HUES.length]; t.querySelector('span').style.background = `linear-gradient(135deg, hsl(${h} 58% 40%), hsl(${h + 35} 60% 20%))`; };
// Enough tiles for the window, and more as it grows.
const free = [];
let count = 0, cols = 0;
function lay() {
  if (!count) wall.innerHTML = tile(count++);
  const cs = getComputedStyle(wall);
  cols = cs.gridTemplateColumns.split(' ').length;
  const need = cols * Math.ceil(wall.clientHeight / (wall.firstElementChild.offsetHeight + parseFloat(cs.rowGap)));
  if (need > count) wall.insertAdjacentHTML('beforeend', Array.from({ length: need - count }, () => tile(count++)).join(''));
  [...wall.children].forEach(tint);
  // Covers go first where the page leaves the wall clearest, whole and on screen: right of the middle, mid-height.
  const seen = (t) => { const r = t.parentElement.getBoundingClientRect(); return -Math.hypot((r.left + r.right) / 2 / innerWidth - 0.75, (r.top + r.bottom) / 2 / innerHeight - 0.45); };
  free.splice(0, free.length, ...[...wall.querySelectorAll('i:not([data-u])')].map((t) => ({ t, at: seen(t) })).sort((a, b) => b.at - a.at).map(x => x.t));
}

// A cover only goes up once it has loaded: a missing one never leaves a grey gap.
let popAt = 0;
function put(u, again) {
  const t = free.shift();
  t.dataset.u = again ? 'again' : 'first';
  t.cover = u;
  t.lastElementChild.style.backgroundImage = `url("${u}")`;
  const now = performance.now();
  popAt = Math.max(popAt, now) + 45; // (one after another)
  setTimeout(() => t.classList.add('in'), popAt - now);
}
const up = []; // the covers on the wall, in the order they went up
const cover = (u) => new Promise((done) => {
  const img = new Image();
  img.onload = () => { if (img.naturalWidth >= 100) { up.push(u); if (free.length) put(u); } done(); };
  img.onerror = done;
  img.src = u;
});
// Every cover is up and there is wall left: they go up again, each time the one whose copies are farthest away.
// With only a few games the drawings stay (the same few covers over and over look worse).
let all = false;
function fill() {
  if (!all || up.length < 12) return;
  const tiles = [...wall.querySelectorAll('i')], at = new Map(up.map(u => [u, []]));
  const spot = (t) => { const i = tiles.indexOf(t); return [i % cols, Math.floor(i / cols)]; };
  for (const t of tiles) if (t.dataset.u) at.get(t.cover).push(spot(t));
  while (free.length) {
    const [x, y] = spot(free[0]);
    let best = up[0], far = -1;
    for (const u of up) { const d = Math.min(...at.get(u).map(([a, b]) => Math.hypot(a - x, b - y))); if (d > far) { far = d; best = u; } }
    at.get(best).push([x, y]);
    put(best, true);
  }
}
lay();
addEventListener('resize', () => {
  const was = cols;
  lay();
  if (cols !== was) { for (const t of wall.querySelectorAll('i[data-u="again"]')) delete t.dataset.u; lay(); } // (the tiles moved: the second copies are chosen anew)
  fill();
});

const TICK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
try {
  const r = await fetch('/api/games');
  const pcs = r.ok ? (await r.json()).pcs || [] : [];
  if (pcs.length) {
    const n = (pc) => pc.games.filter(g => g.source === 'steam' || g.source === 'epic').length;
    $('linked').innerHTML = pcs.map(pc => `<div><span class="tick">${TICK}</span><span class="t"><b>${esc(pc.name)}</b><span>${n(pc)} game${n(pc) === 1 ? '' : 's'} in your vehicle</span></span></div>`).join('');
    $('linked').hidden = false;
    $('steps').hidden = true;
    $('new').hidden = false;
    const covers = [...new Set(pcs.flatMap(pc => pc.games.map(g => g.art)).filter(a => /^https:\/\/[^"\\]+$/.test(a || '')))];
    await Promise.all(covers.map(cover));
    all = true;
    fill();
  }
} catch {} // (the page works without it)
