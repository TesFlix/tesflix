// Fill: the picture made larger until no black bar is left at the window's edges, and cut where it is then too large.
// A button in the player's tools and a double tap on the picture's middle (dtap.js) turn it on and off. The choice is
// this screen's (its window has a shape of its own) and is kept for every video after.
//
// The bars come from the window's shape, and some also from the file: a wide film stored as a 16:9 picture has them as
// part of it. Those are looked for in a small copy of what is drawn, while Fill is on. What was
// lit there in the last minute is picture, so subtitles lying in a bar are not cut; a dark scene is no bar.
//
// Shared by the player (playback.js), a joined screen (follow.js) and the watch-along page (watch.js). Each one's own (`h`):
//   pic()   the picture's canvas
//   btn()   its button
//   can()   a picture is shown that may be filled (not a Short, a multi-view, or sound alone)
//   on()    it is playing (the bars are only looked for then)
//   key()   the title, whose bars are its own
import { pref, toast } from './core.js';

export const FILL_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="2.5"></rect><path d="M10.5 12H6M8 9.7L5.7 12 8 14.3M13.5 12H18M16 9.7l2.3 2.3-2.3 2.3"></path></svg>';
const MOST = 2.4;          // never larger than this: past it, little of the picture would be left
const SW = 160, SH = 90;   // the small copy
const LIT = 28;            // (0 to 255) darker is black: a bar isn't quite 0 once it has been compressed
const KEEP = 12;           // looks kept, one each five seconds once the bars are known: a minute
const LOOKS = 3;           // times the same bars are seen before the picture moves by itself (a tap needs one)

/** How much larger a `w`×`h` picture, drawn whole in a `W`×`H` box, is made to fill it. `bars`: the part of its width (x) and height (y) that is black at each side. */
export function fillScale(W, H, w, h, { x = 0, y = 0 } = {}) {
  if (!(W > 0 && H > 0 && w > 0 && h > 0)) return 1;
  const s = Math.max(W / (w * (1 - 2 * x)), H / (h * (1 - 2 * y))) / Math.min(W / w, H / h);
  return s < 1.01 ? 1 : Math.min(MOST, s);
}

/** The black at the edges of a small copy (RGBA). {x, y}: lines of it at each side, the lesser of the two; `sure`: these look
 *  like bars, even on both sides with a straight lit edge, not like a dark scene. null: nothing lit at all. */
export function barsIn(d, w, h) {
  const rows = new Array(h).fill(0), cols = new Array(w).fill(0);
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i += 4) if (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 > LIT) { rows[j]++; cols[k]++; }
  const edge = (a, of) => {
    const lit = (n) => n > of * 0.02;
    const from = a.findIndex(lit); if (from < 0) return null;
    let to = a.length - 1; while (!lit(a[to])) to--;
    // (the line at the edge may be half bar: the one inside it is asked)
    const full = (n) => n > of * 0.35;
    return { bar: Math.min(from, a.length - 1 - to), even: Math.abs(from - (a.length - 1 - to)) <= 2, straight: to - from > 4 && full(a[from + 1]) && full(a[to - 1]) };
  };
  const r = edge(rows, w), c = edge(cols, h);
  if (!r || !c) return null;
  // (the lit part of a line is measured against the picture's own width: a small picture has bars all round)
  return { x: c.bar, y: r.bar, sure: r.even && c.even && r.straight && c.straight };
}

/** What has been seen of a title's bars, one look after another: the least of the last KEEP. (Not for the whole title: a
 *  studio's opening over the whole picture would leave the film after it unfilled.) */
export function barKeeper() {
  const last = [];
  let n = 0;
  const least = (k) => Math.min(Infinity, ...last.map(b => b[k]));
  return {
    see(b) {
      if (!b || (!b.sure && (!n || (b.x >= least('x') && b.y >= least('y'))))) return; // (a dark scene says nothing, unless something is lit where the bars were)
      if (b.sure) n++;
      last.push(b); if (last.length > KEEP) last.shift();
    },
    get looks() { return n; },
    /** As parts of the picture; none until seen `need` times. One line more is taken: the edge's own is part bar. */
    bars(need = LOOKS) { const p = (v, of) => (n >= need && v >= 3 ? (v + 1) / of : 0); return { x: p(least('x'), SW), y: p(least('y'), SH) }; },
  };
}

export function wireFill(h) {
  let of = '', seen = barKeeper(), tapped = false, small = null, next = 0, timer = 0;
  const wanted = () => !!pref.get('fill', false);
  function look() {
    const c = h.pic();
    if (!c || !c.width || !c.height) return;
    try {
      // (false, not left out: the browser would otherwise move this copy off the graphics card after a few reads, and each
      // look would then bring the whole picture back from there, not just the small one)
      if (!small) { small = document.createElement('canvas'); small.width = SW; small.height = SH; small = small.getContext('2d', { alpha: false, willReadFrequently: false }); }
      small.drawImage(c, 0, 0, SW, SH);
      seen.see(barsIn(small.getImageData(0, 0, SW, SH).data, SW, SH));
    } catch {}
  }
  function draw() {
    const c = h.pic(), b = h.btn(), can = h.can(), on = can && wanted();
    if (h.key() !== of) { of = h.key(); seen = barKeeper(); tapped = false; next = 0; }
    if (b) { b.hidden = !can; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    if (!c) return 1;
    const s = on ? fillScale(c.offsetWidth, c.offsetHeight, c.width, c.height, seen.bars(tapped ? 1 : LOOKS)) : 1;
    const was = Number(c.dataset.fill) || 1;
    if (Math.abs(was - s) > 0.002) {
      if (s === 1) { delete c.dataset.fill; c.style.transform = ''; c.style.clipPath = ''; }
      else {
        c.dataset.fill = s.toFixed(4); // (dtap.js measures the picture's place without it)
        c.style.transform = `scale(${s.toFixed(4)})`;
        c.style.clipPath = `inset(${((1 - 1 / s) * 50).toFixed(3)}%)`; // (not over what is beside the picture: the scores, a phone's controls)
      }
    }
    clearTimeout(timer); timer = on ? setTimeout(tick, 1000) : 0;
    return s;
  }
  function tick() {
    if (document.visibilityState === 'visible' && h.on() && h.key() === of && performance.now() >= next) {
      look();
      if (seen.looks >= LOOKS) next = performance.now() + 4500; // (known: now and then, for a scene that uses the whole picture)
    }
    draw();
  }
  addEventListener('resize', draw);
  const c = h.pic();
  if (c) { new ResizeObserver(draw).observe(c); new MutationObserver(draw).observe(c, { attributes: true, attributeFilter: ['width', 'height'] }); } // (the scores came or went; a picture of another shape)
  return {
    draw,
    can: () => h.can(),
    toggle() {
      if (!h.can()) return;
      pref.set('fill', !wanted());
      if (wanted()) { draw(); tapped = true; look(); }
      if (draw() === 1 && wanted()) toast('This one already fills the screen');
    },
  };
}
