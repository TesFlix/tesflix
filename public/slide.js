// Slide to remove: signing out, removing and turning off are a slide to the end of a track, not a press held down. The
// motion is liquid-glass's own (public/glass/glass-slide.js); this file draws its parts and says what happens at the end.
// It works from the first moment as a white disc; once the glass is here, glass.js tells it ('glass'), and the thumb is glass.
// "Hold to allow" and "Hold to sign in" stay holds (holdButton, settings.js): a slide always ends or removes something.
import { esc } from './util.js';
import { toast } from './core.js';
import { mountSlide } from './glass/glass-slide.js';

const SVG = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const part = (name, inner = '') => `<span data-glass-slide="${name}">${inner}</span>`;

/** The slide's markup. `at`: its own attributes (an id, a data-act). `wait`, `done`: what the track says while it works, and after. */
export function slideHtml(text, wait, done, { at = '', name = '', small = false } = {}) {
  const t = esc(text);
  return `<div class="slide${small ? ' sm' : ''}" ${at} data-state="idle" data-wait="${esc(wait)}" data-done="${esc(done)}"><input type="range" min="0" max="100" step="10" value="0" dir="ltr" aria-label="${esc(name || text)}"><canvas aria-hidden="true"></canvas>
    <span aria-hidden="true">${part('track', part('bed') + part('done') + part('status'))}${part('label', `<span class="sl-in"><span class="sl-dim">${t}</span>${part('band', `<span>${t}</span>`)}</span>`)}${part('fill', part('copy', t))}${part('thumb',
    part('disc') + part('mark', part('glyph', `<svg ${SVG} stroke-width="2.25"><path data-glass-slide="ink" d="M9.5 5.5L16 12L9.5 18.5"/></svg>`)) + part('spinner', `<svg ${SVG} stroke-width="2.5" data-glass-spin><path d="M21 12a9 9 0 1 1-6.22-8.56"/></svg>`) + part('check', `<svg ${SVG} stroke-width="2.25"><path d="M4.5 12.75L10.5 18.75L19.5 5.25"/></svg>`))}</span><span class="sr-only" role="status"></span></div>`;
}
/** The same as a row of a settings card. */
export const slideRow = (text, wait, done, at) => `<div class="set-row slide-row">${slideHtml(text, wait, done, { at })}</div>`;

const SEEN = 1200; // how long the check stands before the page moves on
/** `run` does it, and throws if it could not (a notice says why, and the thumb goes back). `then` moves the page on, once the check has been seen. */
export function slideOn(el, run, then) {
  if (!el) return;
  const field = el.querySelector('input'), status = el.querySelector('[data-glass-slide="status"]'), said = el.querySelector('[role="status"]');
  // (The band of light over the words is as wide as they are long: liquid-glass's own measure, 2 px a letter to either side.)
  const band = el.querySelector('[data-glass-slide="band"]');
  band.style.mask = band.style.webkitMask = `linear-gradient(90deg,#0000,#000,#0000) center / ${4 * band.textContent.length}px 100% no-repeat`;
  let slide, glass = false;
  const onState = (state) => {
    el.dataset.state = state;
    el.setAttribute('aria-busy', String(state === 'pending'));
    const words = state === 'pending' ? el.dataset.wait : state === 'success' ? el.dataset.done : '';
    if (words) status.textContent = words;
    said.textContent = words;
    if (state === 'success' && then) setTimeout(() => { if (el.isConnected) then(); }, SEEN);
    if (state === 'idle') mount(glass); // (the glass came while it was busy)
  };
  let has;
  const mount = (want) => {
    glass = want;
    if (slide && (has === want || el.dataset.state !== 'idle' || slide.value())) return;
    slide?.dispose();
    has = want;
    slide = mountSlide(el, { onConfirm: async () => { try { await run(); } catch (err) { if (err.message) toast(err.message); throw err; } }, onState, glass: want });
  };
  mount(document.documentElement.dataset.theme === 'dark' && !document.body.classList.contains('flat'));
  el.addEventListener('glass', (e) => mount(e.detail));
  // The keyboard's arrows move the range itself; a controller's come from nav.js ('slide-by').
  const send = (value) => { if (slide.sendTo(value)) field.value = String(value); };
  field.addEventListener('input', () => { const to = Number(field.value); if (!slide.sendTo(to)) field.value = el.dataset.state === 'idle' ? '0' : '100'; });
  el.addEventListener('slide-by', (e) => send(Math.max(0, Math.min(100, Number(field.value) + e.detail))));
  // Taken off the page: its springs and its place in the glass's list go too.
  const gone = new MutationObserver(() => { if (!el.isConnected) { gone.disconnect(); slide.dispose(); } });
  gone.observe(document.body, { childList: true, subtree: true });
}
