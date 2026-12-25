// How things come and go (docs/design.md, Motion). What comes in is style.css's; here is what style.css can't do alone: where a
// dialog grows from, a dialog's way out after its page part is already emptied, and one page giving way to the next.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ms = (name) => { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return parseFloat(v) * (/ms$/.test(v) ? 1 : 1000) || 200; };

// The last place that was pressed: a dialog grows out of it. (A controller or a key presses in the middle of what it is on.)
let at = null;
addEventListener('pointerdown', (e) => { at = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { capture: true, passive: true });
addEventListener('click', (e) => { if (e.detail || !(e.target instanceof Element)) return; const r = e.target.getBoundingClientRect(); if (r.width) at = { x: r.left + r.width / 2, y: r.top + r.height / 2, t: performance.now() }; }, true);
const origin = (r) => (at && performance.now() - at.t < 1500 ? `${Math.round(at.x - r.left)}px ${Math.round(at.y - r.top)}px` : '50% 50%');

/** Watches a dialog (`sheet`, with its card in it): it grows out of what was pressed. */
export function opens(sheet) {
  const card = sheet.firstElementChild;
  new MutationObserver(() => { if (!sheet.hidden) card.style.transformOrigin = origin({ left: card.offsetLeft, top: card.offsetTop }); }).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
}

/** Called as a dialog is about to be emptied and hidden: a still copy of it goes back where it came from (`down`: a phone's, off the bottom). The page answers at once. */
export function leaves(sheet, down = false) {
  if (sheet.hidden || !sheet.offsetWidth || !sheet.animate) return;
  const copy = sheet.cloneNode(true), was = [...sheet.querySelectorAll('canvas')];
  copy.querySelectorAll('canvas').forEach((c, i) => { if (c.style.position === 'absolute') return c.remove(); try { c.getContext('2d').drawImage(was[i], 0, 0); } catch {} }); // (the glass's own: the card has style.css's look without it)
  // (Its names stay, for the looks tied to them: it is last on the page, so whoever asks for one gets the real thing.)
  for (const n of copy.querySelectorAll('[name], [autofocus]')) { n.removeAttribute('name'); n.removeAttribute('autofocus'); }
  copy.classList.add('leaving'); copy.setAttribute('aria-hidden', 'true'); copy.setAttribute('data-glass-skip', ''); copy.inert = true; copy.style.pointerEvents = 'none';
  const card = copy.querySelector('#sheet-card') || copy.firstElementChild; card.classList.remove('gl-panel');
  for (const n of copy.querySelectorAll('[data-glass-ready]')) n.removeAttribute('data-glass-ready'); card.style.animation = copy.style.animation = 'none';
  document.body.append(copy);
  const o = { duration: ms('--m-quick'), easing: 'cubic-bezier(.4,0,.8,.4)', fill: 'forwards' };
  if (!calm.matches) card.animate([{ transform: card.style.transform || 'none' }, { transform: down ? 'translateY(100%)' : 'scale(.94)' }], o);
  copy.animate([{ opacity: 1 }, { opacity: 0 }], o).finished.catch(() => {}).then(() => copy.remove());
}

/** The next thing drawn in `view` is another page: it fades in. */
export function turns(view) {
  const mo = new MutationObserver(() => {
    mo.disconnect(); clearTimeout(late);
    if (!document.documentElement.hasAttribute('data-sweep') && view.animate) view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms('--m-quick'), easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
  mo.observe(view, { childList: true });
  const late = setTimeout(() => mo.disconnect(), 5000);
}
