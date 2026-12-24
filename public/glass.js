// Liquid glass on the controls TesFlix already has: seek bars, the tall sliders, switches, choices in
// a row, the dock, the player's buttons and menus, notices, and the sweep from "Who's watching?" to Home. The glass itself, its springs and its light are liquid-glass's (public/glass/,
// MIT), turned from React into plain modules; this file puts it on the page. Every control works as it did without it: the
// input, the button or the menu underneath is the same one. Nothing is drawn while nothing moves.
// Off with "Reduce glass effects" (Settings, Display), and without WebGL 2 on a real graphics chip:
// style.css then draws the controls.
import { onPhone } from './util.js';

let gl2;
const hasGl = () => { if (gl2 === undefined) { try { const g = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); gl2 = !!g; if (g) g.getExtension('WEBGL_lose_context')?.loseContext(); } catch { gl2 = false; } } return gl2; };
const on = () => !document.body.classList.contains('flat') && hasGl();
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const canvasAfter = (el) => { const c = document.createElement('canvas'); c.className = 'gl-cv'; c.setAttribute('aria-hidden', 'true'); el.after(c); return c; };

let kit = null; // the modules, once they are here
const FILES = ['control-runtime', 'control-physics', 'control-draw', 'glass-lens', 'glass-tab-bar', 'glass-popup', 'glass-layer', 'glass-sweep', 'engine', 'glass-gather', 'glass-wave-renderer'];
async function load() {
  const all = await Promise.all(FILES.map(n => import(`./glass/${n}.js`)));
  await ready(all.flatMap(m => m.PROGRAMS || []));
  kit = Object.assign({}, ...all, { spring: all[1].stepSpring }); // (the controls and the engine each have a stepSpring)
}
// The graphics chip builds the glass's programs before any glass is up, away from the page (KHR_parallel_shader_compile):
// asked for by the glass itself, the first of them would hold the page up until it is built, for seconds on some machines.
// The browser keeps what was built, so the glass has its own at once, and so has the next visit.
async function ready(programs) {
  const gl = document.createElement('canvas').getContext('webgl2', { depth: false, stencil: false, antialias: false }), ext = gl && gl.getExtension('KHR_parallel_shader_compile');
  if (!ext) return;
  const shader = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
  const made = programs.map(([v, f, at = {}]) => { const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, v)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f)); for (const n in at) gl.bindAttribLocation(p, at[n], n); gl.linkProgram(p); return p; });
  while (!gl.isContextLost() && made.some(p => !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))) await new Promise(done => setTimeout(done, 100));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  try { localStorage.setItem('glassBuilt', '1'); } catch {}
}
// (The picture's brightness, as the player dims it: what a lens shows is dimmed as much.)
const dimmed = (el) => { const d = el.closest('.player')?.querySelector('.dim'); return d ? Number(d.style.opacity) || 0 : 0; };
const up = new Map(); // element → what takes its glass off again

// One canvas of the controls' renderer over `input`; `gl` on the input hides its own drawing while the glass is up.
function viewOn(canvas, input, spec) {
  let view = null, gone = false;
  kit.getGlassRuntime().then(r => r.createView(canvas, () => spec, (lost) => { canvas.style.visibility = lost ? 'hidden' : ''; input.classList.toggle('liquid', !lost); }))
    .then(v => { if (gone) return v.dispose(); view = v; input.classList.add('liquid'); }).catch(e => console.warn('glass', e));
  return { wake: () => { if (view) view.invalidate(); }, off: () => { gone = true; if (view) view.dispose(); input.classList.remove('liquid'); canvas.remove(); } };
}

// ---- Seek bars (their RangeSlider) ------------------------------------------------------------------------------------------
const TRACK = 32, LENS = { w: 245, h: 120 }, REST = { w: 132, h: 68 }, LEAD = 22, ROOM = { x: 80, top: 80, bottom: 220 };
const U = 12 / TRACK; // (their middle size: a 12 px bar)
const THUMB = 18; // half the input's own handle: where a finger on the bar lands is measured from it

function seekBar(input) {
  const wrap = input.parentElement, canvas = canvasAfter(input), aborter = new AbortController(), { signal } = aborter;
  wrap.classList.add('gl-in');
  let w = 0, shown = -1, screen = null, room = ROOM.x; // (room: beside the bar, for the lens past its ends; never past the screen's edge)
  const s = { value: { x: 0, v: 0 }, press: { x: 0, v: 0 }, stretch: 0, held: false, fresh: true };
  const place = () => {
    w = input.offsetWidth;
    const r = input.getBoundingClientRect(); room = Math.max(0, Math.min(ROOM.x, Math.min(r.left, innerWidth - r.right) / U));
    Object.assign(canvas.style, { left: `${input.offsetLeft - room * U}px`, top: `${input.offsetTop + input.offsetHeight / 2 - ROOM.top * U}px`, width: `${w + 2 * room * U}px`, height: `${(ROOM.top + ROOM.bottom) * U}px` });
  };
  const at = () => { const min = Number(input.min || 0), span = Number(input.max) - min || 1; return w ? (THUMB + (Number(input.value) - min) / span * (w - 2 * THUMB)) / w : 0; };
  // The film under the held lens, as it is on the screen behind it (dimmed as the player's shade dims it).
  const film = (bg, cx, y, lens) => {
    const r = screen.getBoundingClientRect(), c = canvas.getBoundingClientRect(), sw = screen.width, sh = screen.height;
    if (!sw || !sh || !r.width) return;
    const k = Math.min(r.width / sw, r.height / sh), ox = r.left + (r.width - sw * k) / 2 - c.left, oy = r.top + (r.height - sh * k) / 2 - c.top;
    bg.save();
    kit.roundRect(bg, cx - lens.hx * U, y - lens.hy * U, 2 * lens.hx * U, 2 * lens.hy * U, lens.radius * U); bg.clip();
    bg.fillStyle = '#000'; bg.fillRect(cx - 200, y - 100, 400, 200);
    try { bg.drawImage(screen, ox, oy, sw * k, sh * k); } catch {}
    bg.fillStyle = `rgba(0,0,0,${1 - .55 * (1 - dimmed(input))})`; bg.fillRect(cx - 200, y - 100, 400, 200);
    bg.restore();
  };
  const view = viewOn(canvas, input, {
    get width() { return w + 2 * room * U; }, height: (ROOM.top + ROOM.bottom) * U, unit: U, cursorLight: true,
    step(dt, reduced) {
      const goal = at(), far = Math.abs(goal - s.value.x) * w;
      // (A film playing on moves it by less than a pixel at a time: it is put there. Only a move that can be seen springs.)
      if (reduced || s.fresh || (!s.held && far < 3 && s.press.x === 0 && s.value.v === 0)) { s.value = { x: goal, v: 0 }; s.stretch = 0; s.fresh = false; }
      if (reduced) { s.press = { x: s.held ? 1 : 0, v: 0 }; return false; }
      const moving = kit.spring(s.value, goal, 30, 1, dt), speed = s.value.v * w / U;
      s.stretch += (Math.max(-.04, Math.min(.04, speed * 9e-5)) - s.stretch) * Math.min(1, dt * 18);
      const pressing = kit.spring(s.press, s.held ? 1 : 0, kit.PRESS.omega, kit.PRESS.zeta, dt);
      return moving || pressing || Math.abs(s.stretch) > 1e-4 || (s.held && !!screen); // (held over a film: the film goes on in the glass)
    },
    draw(bg) {
      const x0 = room * U, y = ROOM.top * U, h = TRACK * U, long = w / U;
      const lens = kit.pressedLens(s.press.x, REST, LENS, 1), pc = kit.saturate(s.press.x), inset = lens.hx * (1 - .44 * pc);
      const cx = room + Math.min(long - inset, Math.max(inset, s.value.x * long - LEAD * pc));
      if (screen && s.press.x > .02) film(bg, cx * U, y, lens);
      bg.save(); kit.roundRect(bg, x0, y - h / 2, w, h, h / 2); bg.clip();
      const end = s.value.x * w, part = (a, b, c) => { if (b > a) { bg.fillStyle = c; bg.fillRect(x0 + a, y - h / 2, b - a, h); } };
      if (input.classList.contains('prog')) { // (a live channel's programme: style.css .seek.prog)
        const pct = (n, d) => { const v = parseFloat(input.style.getPropertyValue(n)); return (Number.isFinite(v) ? v : d) / 100 * w; }, from = pct('--from', 0), live = pct('--live', 100);
        part(0, w, 'rgba(255,255,255,.12)'); part(end, live, 'rgba(255,255,255,.42)'); part(from, end, '#f5f5f7'); part(live, live + 5, '#ff3b30');
      } else { part(0, w, 'rgba(255,255,255,.22)'); part(0, end, '#f5f5f7'); }
      bg.restore();
      return { ...lens, x: cx, y: ROOM.top, stretchX: 1 + Math.abs(s.stretch), stretchY: 1 - Math.abs(s.stretch) * .45, shiftX: s.stretch * -60, frostCenter: '#ffffff', frostEdge: '#e9ebef', visible: !input.disabled };
    },
  });
  const redraw = () => {
    if (!input.offsetWidth) return;
    if (input.closest('.controls.hide')) { shown = -1; s.fresh = true; return; } // (out of sight: nothing is drawn until the controls are back)
    const now = `${Math.round(at() * w * 2)}|${input.disabled}|${input.className}|${input.style.getPropertyValue('--live')}`;
    if (now === shown && !s.held) return; // (nothing on the bar moved)
    shown = now; view.wake();
  };
  const lift = () => { if (s.held) { s.held = false; view.wake(); } };
  input.addEventListener('pointerdown', () => { s.held = true; screen = input.closest('#player') && document.getElementById('screen'); redraw(); }, { signal });
  input.addEventListener('input', redraw, { signal });
  for (const ev of ['pointerup', 'pointercancel', 'blur']) input.addEventListener(ev, lift, { signal });
  const mo = new MutationObserver(redraw), box = input.closest('.controls');
  mo.observe(input, { attributes: true, attributeFilter: ['style', 'class', 'disabled', 'hidden'] });
  if (box) mo.observe(box, { attributes: true, attributeFilter: ['class'] });
  const ro = new ResizeObserver(() => { place(); s.fresh = true; view.wake(); }); ro.observe(input); ro.observe(wrap);
  place();
  return () => { aborter.abort(); mo.disconnect(); ro.disconnect(); view.off(); wrap.classList.remove('gl-in'); };
}

// ---- The tall sliders: volume and brightness (their RangeSlider, stood up) ----------------------------------------------------
// At rest they are style.css's. Held, a lens comes up at the level, wider than the slider, and bends the slider and the film
// under it. The level is read off the slider's own fill, so every rule about it stays where it was (playback.js, follow.js).
const TALL = { lens: { w: 245, h: 120 }, rest: { w: 150, h: 40 }, wide: 1.36, room: 150 };
function tall(el) {
  if (el.closest('.p-tools')) return () => {}; // (an upright phone's: a button in the bar)
  const fill = el.querySelector('.vfill'), canvas = canvasAfter(el), aborter = new AbortController(), { signal } = aborter;
  const css = getComputedStyle(el), full = getComputedStyle(fill);
  let w = 0, h = 0, U = 1, screen = null;
  const s = { value: { x: 0, v: 0 }, press: { x: 0, v: 0 }, held: false, fresh: true };
  const place = () => {
    w = el.offsetWidth; h = el.offsetHeight; U = w * TALL.wide / TALL.lens.w || 1;
    const m = new DOMMatrix(css.transform), at = TALL.room * U;
    Object.assign(canvas.style, { left: `${el.offsetLeft + m.e - at}px`, top: `${el.offsetTop + m.f - at}px`, width: `${w + 2 * at}px`, height: `${h + 2 * at}px` });
  };
  const level = () => (parseFloat(fill.style.height) || 0) / 100;
  const icon = (bg, svg, x, y) => {
    const k = svg.clientWidth / 24 || 1;
    bg.save(); bg.translate(x, y); bg.scale(k, k); bg.lineWidth = 2.2; bg.lineCap = bg.lineJoin = 'round';
    for (const n of svg.children) { if (getComputedStyle(n).display === 'none') continue; const p = new Path2D(n.getAttribute('d') || undefined); if (n.localName === 'circle') p.arc(12, 12, Number(n.getAttribute('r')), 0, 7); bg.stroke(p); }
    bg.restore();
  };
  const view = viewOn(canvas, el, {
    get width() { return w + 2 * TALL.room * U; }, get height() { return h + 2 * TALL.room * U; }, get unit() { return U; }, cursorLight: true,
    step(dt, reduced) {
      const goal = level();
      if (reduced || s.fresh) { s.value = { x: goal, v: 0 }; s.fresh = false; }
      if (reduced) { s.press = { x: s.held ? 1 : 0, v: 0 }; return false; }
      const a = kit.spring(s.value, goal, 30, 1, dt), b = kit.spring(s.press, s.held ? 1 : 0, kit.PRESS.omega, kit.PRESS.zeta, dt);
      return a || b || (s.held && !!screen);
    },
    draw(bg) {
      const room = TALL.room * U, lens = kit.pressedLens(s.press.x, TALL.rest, TALL.lens, 1), up = s.press.x > .02, hy = lens.hy * U;
      const cx = room + w / 2, cy = room + Math.min(h - hy * .7, Math.max(hy * .7, (1 - s.value.x) * h));
      if (up) {
        const c = canvas.getBoundingClientRect(), radius = parseFloat(css.borderTopLeftRadius) || 0, top = room + (1 - level()) * h, dark = 'rgba(40,40,44,.55)';
        bg.save(); kit.roundRect(bg, cx - lens.hx * U, cy - hy, 2 * lens.hx * U, 2 * hy, lens.radius * U); bg.clip();
        bg.fillStyle = '#000'; bg.fillRect(0, 0, w + 2 * room, h + 2 * room);
        if (screen && screen.width) {
          const r = screen.getBoundingClientRect(), k = Math.min(r.width / screen.width, r.height / screen.height);
          try { bg.drawImage(screen, r.left + (r.width - screen.width * k) / 2 - c.left, r.top + (r.height - screen.height * k) / 2 - c.top, screen.width * k, screen.height * k); } catch {}
          bg.fillStyle = `rgba(0,0,0,${dimmed(el)})`; bg.fillRect(0, 0, w + 2 * room, h + 2 * room);
        }
        kit.roundRect(bg, room, room, w, h, radius); bg.clip();
        bg.fillStyle = dark; bg.fillRect(room, room, w, h);
        const boost = el.classList.contains('boost'), svg = [...el.querySelectorAll(':scope > .sun')].find(x => getComputedStyle(x).display !== 'none');
        const sign = (color) => { if (!svg) return; const r = svg.getBoundingClientRect(); bg.strokeStyle = color; icon(bg, svg, r.left - c.left, r.top - c.top); };
        if (svg) sign(getComputedStyle(svg).color);
        bg.save(); bg.beginPath(); bg.rect(room, top, w, room + h - top); bg.clip();
        bg.fillStyle = '#f5f5f7'; bg.fillRect(room, top, w, h);
        if (el.classList.contains('boosted')) { bg.fillStyle = css.getPropertyValue('--blue').trim() || '#0a84ff'; bg.fillRect(room, top, w, room + h / 2 - top); }
        sign(boost || !el.classList.contains('low') ? '#1c1c1e' : '#f5f5f7');
        bg.restore();
        if (boost) { bg.fillStyle = el.classList.contains('reached') ? 'rgba(12,12,14,.28)' : 'rgba(255,255,255,.6)'; bg.fillRect(room + w * .22, room + h / 2 - 1, w * .56, 2); }
        if (boost && el.classList.contains('drag')) { bg.font = `600 15px ${css.fontFamily}`; bg.textAlign = 'center'; bg.textBaseline = 'middle'; bg.fillStyle = '#f5f5f7'; bg.fillText(el.dataset.pct || '', room + w / 2, room + 21); }
        bg.restore();
      }
      return { ...lens, x: cx / U, y: cy / U, stretchX: 1, stretchY: 1, shiftX: 0, frostCenter: '#ffffff', frostEdge: '#e9ebef', visible: up };
    },
  });
  const lift = () => { if (s.held) { s.held = false; view.wake(); } };
  el.addEventListener('pointerdown', () => { s.held = true; s.fresh = s.press.x === 0; const p = el.closest('.player'); screen = p && p.querySelector('canvas:not(.gl-cv)'); place(); view.wake(); }, { signal });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, lift, { signal });
  const mo = new MutationObserver(() => { if (s.held || s.press.x) view.wake(); });
  mo.observe(fill, { attributes: true, attributeFilter: ['style'] });
  const ro = new ResizeObserver(() => { place(); view.wake(); }); ro.observe(el);
  place();
  return () => { aborter.abort(); mo.disconnect(); ro.disconnect(); view.off(); };
}

// ---- The player's round buttons (their Button) ------------------------------------------------------------------------------
// Pressed, one swells, takes a flash of light, bends the film and gives after the finger. Its glass follows the film only then.
const behind = () => { const p = [...document.querySelectorAll('.player')].find(x => !x.hidden && x.offsetWidth); return p || document.body; };
function round(el) {
  const aborter = new AbortController(), { signal } = aborter;
  const layer = kit.mountLayer(el, { material: 'clear', tint: .3, blur: 1.5, backdrop: '.player' });
  if (!layer.on) { layer.dispose(); return () => {}; }
  let end = 0;
  el.classList.add('liquid');
  el.addEventListener('pointerdown', () => { if (el.closest('.follow.locked')) return; clearTimeout(end); const d = dimmed(el); layer.canvas.style.filter = d ? `brightness(${1 - .7 * d})` : ''; layer.setLive(true); el.classList.add('gl-held'); }, { signal }); // (the light of a press is turned down with the picture)
  const lift = () => { clearTimeout(end); end = setTimeout(() => { el.classList.remove('gl-held'); end = setTimeout(() => layer.setLive(false), 320); }, 420); }; // (it swings back before its glass goes)
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (el.classList.contains('gl-held')) lift(); }, { signal });
  // (The app puts another picture in the play button: the glass goes back in under it.)
  const mo = new MutationObserver(() => { if (!layer.canvas.isConnected) el.prepend(layer.canvas); }); mo.observe(el, { childList: true });
  return () => { clearTimeout(end); aborter.abort(); mo.disconnect(); layer.dispose(); el.classList.remove('liquid', 'gl-held'); };
}

// ---- Notices (their Toast) --------------------------------------------------------------------------------------------------
// Their glass, spring and leave; the page stays still as one arrives. core.js's toast() says when one is up, by `hidden`.
const PANE = { bendMode: 'radial', frame: true, borderColor: '#000000', borderAlpha: 0, borderWidth: .3, frostMix: .89, frostEdge: 1.15, saturation: 1.5, refraction: 1, bendDepth: .7, bendCurve: 12, dispersion: 0, magnify: 0, light: 0, cursorLight: false, shadow: 0, dark: { tintColor: '#1c1c20', borderColor: '#ffffff', borderAlpha: 0 } };
const RISE = { omega: 16, zeta: .6 }; // (their toast's spring, as an easing the browser runs)
const riseTime = Math.log(500) / (RISE.zeta * RISE.omega);
const riseEase = () => { const n = 24, wd = RISE.omega * Math.sqrt(1 - RISE.zeta ** 2), at = (t) => 1 - Math.exp(-RISE.zeta * RISE.omega * t) * (Math.cos(wd * t) + RISE.zeta * RISE.omega / wd * Math.sin(wd * t)); return `linear(${Array.from({ length: n + 1 }, (_, i) => (i === n ? 1 : at(riseTime * i / n).toFixed(3))).join(',')})`; };
function notice(el) {
  const aborter = new AbortController(), { signal } = aborter;
  let live = null, d = null, swallow = false;
  // Its glass goes where the browser moves it: measured on every frame while it moves.
  const follow = () => { if (!live) return; live.until = performance.now() + 900; if (live.driving) return; live.driving = true; live.stop = kit.getGlassEngine().drive(() => { if (!live) return false; el.dispatchEvent(new Event('glass-measure')); live.driving = performance.now() < live.until; return live.driving; }); };
  const clean = () => { if (!live) return; const l = live; live = null; clearTimeout(l.end); clearInterval(l.timer); if (l.stop) l.stop(); l.layer.dispose(); l.shade.remove(); el.classList.remove('liquid', 'gl-closing', 'gl-swiped', 'gl-back'); el.removeAttribute('data-glass-skip'); for (const n of ['--gl-dx', '--gl-way']) el.style.removeProperty(n); };
  const open = () => {
    if (live && !live.closing) { if (!live.layer.canvas.isConnected) { el.prepend(live.layer.canvas, live.shade); follow(); } return; } // (another, over the one that is up)
    clean();
    el.style.setProperty('--gl-time', `${riseTime.toFixed(3)}s`); el.style.setProperty('--gl-spring', riseEase());
    el.setAttribute('data-glass-skip', '');
    const layer = kit.mountLayer(el, { material: 'clear', tint: .9, blur: 10.25, swell: false, slack: { x: 96, y: 96, fixedWidth: true }, optics: PANE, backdrop: behind });
    if (!layer.on) return layer.dispose();
    const shade = document.createElement('span'); shade.className = 'gl-shadow'; shade.setAttribute('aria-hidden', 'true'); layer.canvas.after(shade);
    live = { layer, shade, closing: false };
    el.classList.add('liquid');
    // (What is behind it moves: a film, or Home's big picture changing.)
    live.timer = setInterval(() => { layer.setLive(true); requestAnimationFrame(() => layer.setLive(false)); }, behind() === document.body ? 300 : 150);
    follow();
  };
  const close = () => { if (!live || live.closing) return; live.closing = true; el.classList.add('gl-closing'); follow(); live.end = setTimeout(clean, el.classList.contains('gl-swiped') ? 300 : 170); };
  const mo = new MutationObserver(() => { if (el.hidden) close(); else open(); });
  mo.observe(el, { attributes: true, attributeFilter: ['hidden'], childList: true });
  el.addEventListener('pointerdown', (e) => { if (live && !live.closing && !e.button) { d = { id: e.pointerId, x: e.clientX, dx: 0, t: e.timeStamp, moved: false }; el.classList.remove('gl-back'); } }, { signal });
  addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    if (!d.moved) { if (Math.abs(dx) < 8) return; d.moved = true; try { el.setPointerCapture(d.id); } catch {} }
    d.speed = (dx - d.dx) / Math.max(1, e.timeStamp - d.t); d.t = e.timeStamp; d.dx = dx;
    el.style.setProperty('--gl-dx', `${dx}px`); follow();
  }, { signal });
  const lift = (e) => {
    if (!d || e.pointerId !== d.id) return;
    const was = d; d = null;
    if (!was.moved) return;
    swallow = true; setTimeout(() => { swallow = false; }, 60);
    if (e.type === 'pointerup' && (Math.abs(was.dx) > el.offsetWidth * .35 || Math.abs(was.speed) > .5)) { el.style.setProperty('--gl-way', String(Math.sign(was.dx) || 1)); el.classList.add('gl-swiped'); el.hidden = true; }
    else { el.classList.add('gl-back'); el.style.setProperty('--gl-dx', '0px'); follow(); }
  };
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, lift, { signal });
  el.addEventListener('click', (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, { signal, capture: true });
  if (!el.hidden) open();
  return () => { aborter.abort(); mo.disconnect(); clean(); };
}

// ---- Switches (their Switch) ------------------------------------------------------------------------------------------------
const SW = { w: 137, h: 60 }, KNOB = { w: 81, h: 51 }, SPAD = (SW.h - KNOB.h) / 2, SROOM = { x: 60, top: 50, bottom: 130 }, FLICK = { speed: .11, window: 80 };
const SU = 28 / SW.h, TRAVEL = SW.w - KNOB.w - SPAD * 2, SWELL = 1.55;
const checked = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked');

function toggle(input) {
  const wrap = input.parentElement, canvas = canvasAfter(input), aborter = new AbortController(), { signal } = aborter;
  const made = getComputedStyle(wrap).position === 'static';
  if (made) wrap.classList.add('gl-in');
  const isOn = () => checked.get.call(input), s = { pos: { x: isOn() ? 1 : 0, v: 0 }, press: { x: 0, v: 0 }, held: false, drag: null };
  let d = null, swallow = false;
  const place = () => Object.assign(canvas.style, { left: `${input.offsetLeft + (input.offsetWidth - SW.w * SU) / 2 - SROOM.x * SU}px`, top: `${input.offsetTop + (input.offsetHeight - SW.h * SU) / 2 - SROOM.top * SU}px`, width: `${(SW.w + SROOM.x * 2) * SU}px`, height: `${(SW.h + SROOM.top + SROOM.bottom) * SU}px` });
  const green = getComputedStyle(input).getPropertyValue('--ok').trim() || '#30d158';
  const optics = { ...kit.scaleOptics(kit.sliderOptics, KNOB.h * SWELL / 120), refraction: 26, cornerRadius: 999 };
  const view = viewOn(canvas, input, {
    width: (SW.w + SROOM.x * 2) * SU, height: (SW.h + SROOM.top + SROOM.bottom) * SU, unit: SU, cursorLight: true,
    step(dt, reduced) {
      const goal = s.drag ?? (isOn() ? 1 : 0);
      if (reduced) { s.pos = { x: goal, v: 0 }; s.press = { x: s.held ? 1 : 0, v: 0 }; return false; }
      const going = s.drag === null && Math.abs(s.pos.x - goal) > .08;
      const a = s.drag !== null ? kit.spring(s.pos, goal, 40, 1, dt) : kit.spring(s.pos, goal, 15, .7, dt);
      return kit.spring(s.press, s.held || going ? 1 : 0, kit.PRESS.omega, kit.PRESS.zeta, dt) || a;
    },
    draw(bg, fg, tokens) {
      kit.drawTrack(bg, { x: SROOM.x * SU, y: (SROOM.top + SW.h / 2) * SU, length: SW.w * SU, height: SW.h * SU, fillEnd: (SROOM.x + SW.w) * SU, track: tokens.track, accent: green, fillOpacity: kit.saturate(s.pos.x) });
      return { ...kit.pressedLens(s.press.x, KNOB, { w: KNOB.w * SWELL, h: KNOB.h * SWELL }, 1, optics), x: SROOM.x + SPAD + KNOB.w / 2 + s.pos.x * TRAVEL, y: SROOM.top + SW.h / 2, stretchX: 1, stretchY: 1, shiftX: 0, frostCenter: '#ffffff', frostEdge: '#e9ebef' };
    },
  });
  const xOf = (e) => e.clientX - input.getBoundingClientRect().left;
  input.addEventListener('pointerdown', (e) => {
    if (input.disabled || e.button || d) return;
    try { input.setPointerCapture(e.pointerId); } catch {}
    s.held = true; d = { id: e.pointerId, x: xOf(e), from: isOn() ? 1 : 0, moved: false, trail: [{ x: xOf(e), t: e.timeStamp }] }; view.wake();
  }, { signal });
  input.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    d.trail.push({ x: xOf(e), t: e.timeStamp });
    while (d.trail.length > 2 && e.timeStamp - d.trail[0].t > FLICK.window) d.trail.shift();
    if (!d.moved && Math.abs(xOf(e) - d.x) < 6) return;
    d.moved = true; s.drag = kit.saturate(d.from + (xOf(e) - d.x) / (TRAVEL * SU)); view.wake();
  }, { signal });
  // A tap is the checkbox's own. A slide sets it as it was left, or as it was flicked, and the click that follows does nothing.
  const lift = (e) => {
    if (!d || e.pointerId !== d.id) return;
    const was = d; d = null; s.held = false;
    if (was.moved && e.type === 'pointerup') {
      const first = was.trail[0], span = e.timeStamp - first.t, speed = span > 0 && span <= FLICK.window * 2 ? (xOf(e) - first.x) / span : 0;
      const next = Math.abs(speed) >= FLICK.speed ? speed > 0 : s.drag > .5;
      swallow = true; setTimeout(() => { swallow = false; }, 60);
      if (next !== isOn()) { input.checked = next; for (const ev of ['input', 'change']) input.dispatchEvent(new Event(ev, { bubbles: true })); }
    }
    s.drag = null; view.wake();
  };
  for (const ev of ['pointerup', 'pointercancel']) input.addEventListener(ev, lift, { signal });
  input.addEventListener('click', (e) => { if (swallow && e.isTrusted) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, { signal, capture: true });
  input.addEventListener('change', view.wake, { signal });
  // (Code that sets it, such as a change the server refused, moves the glass too.)
  Object.defineProperty(input, 'checked', { configurable: true, get: checked.get, set(v) { checked.set.call(this, v); view.wake(); } });
  const ro = new ResizeObserver(place); ro.observe(wrap); ro.observe(input);
  place();
  return () => { aborter.abort(); ro.disconnect(); delete input.checked; view.off(); if (made) wrap.classList.remove('gl-in'); };
}

// ---- Choices in a row (their Tabs lens) -------------------------------------------------------------------------------------
function choices(root) {
  const mark = document.createElement('span'); mark.setAttribute('data-glass-highlight', ''); mark.setAttribute('aria-hidden', 'true');
  let held = null;
  // The mark is the chosen one's own background, moved into an element the lens can take over.
  const put = () => {
    const b = root.querySelector(':scope > .on');
    if (b === held) return false;
    held = b; root.classList.remove('liquid');
    if (b) { mark.style.background = getComputedStyle(b).backgroundColor; b.prepend(mark); } else mark.remove();
    root.classList.add('liquid');
    return true;
  };
  put();
  const lens = kit.mountLens(root, { overPage: true }), off = () => { lens.dispose(); mark.remove(); root.classList.remove('liquid'); };
  if (!lens.on) { off(); return () => {}; }
  const mo = new MutationObserver(() => { if (put()) lens.sync(true); });
  mo.observe(root, { subtree: true, attributes: true, attributeFilter: ['class'] });
  return () => { mo.disconnect(); off(); };
}

// ---- The dock (their TabBar) ------------------------------------------------------------------------------------------------
function dock(el) {
  const pill = document.createElement('span'), canvas = document.createElement('canvas'), mine = (n) => n === pill || n === canvas;
  pill.className = 'gl-pill'; canvas.className = 'gl-lens';
  for (const x of [pill, canvas]) x.setAttribute('aria-hidden', 'true');
  let bar = null;
  const off = () => { if (bar) bar.dispose(); bar = null; pill.remove(); canvas.remove(); el.classList.remove('liquid'); };
  const spills = () => [...el.children].some(c => !mine(c) && c.offsetWidth && c.offsetLeft + c.offsetWidth > el.clientWidth + 1);
  // The app draws the dock again on every page: the pill and the lens go back in before that is shown.
  const put = () => {
    if (el.hidden || !el.offsetWidth) return;
    if (spills()) return off(); // (more tabs than fit: it scrolls, and keeps the browser's look)
    if (!pill.isConnected) el.append(pill, canvas);
    el.classList.add('liquid');
    const t = [...el.querySelectorAll(':scope > .on')].find(x => x.offsetWidth);
    pill.classList.toggle('none', !t);
    if (t) { pill.style.setProperty('--gl-x', `${t.offsetLeft - 4}px`); pill.style.setProperty('--gl-w', `${t.offsetWidth + 8}px`); }
    if (bar) return bar.select();
    bar = kit.mountTabBar(el, pill, canvas, { lens: 'frosted' });
    if (!bar.on) off();
  };
  put();
  const mo = new MutationObserver((list) => { if (list.some(m => m.type === 'attributes' || [...m.addedNodes].some(n => !mine(n)))) put(); });
  mo.observe(el, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  const ro = new ResizeObserver(put); ro.observe(el);
  return () => { mo.disconnect(); ro.disconnect(); off(); };
}

// ---- The player's menus (their Popup) ---------------------------------------------------------------------------------------
// The menu swells out of the tools' bar and goes back into it. Its glass is up only while it is open: at rest the bar is the
// browser's own blur over the film. A phone's menus are sheets, and stay as they are.
const FLAGS = ['data-glass-popup', 'data-glass-skip', 'data-glass-tone', 'data-open', 'data-ending-style', 'data-glass-off', 'data-glass-arriving'];
function menus(m) {
  const bar = document.querySelector('#player .p-tools');
  let live = null;
  const make = (tag, attr) => { const n = document.createElement(tag); n.setAttribute('aria-hidden', 'true'); if (attr) n.setAttribute(attr, ''); return n; };
  const layer = () => { const c = make('canvas'); Object.assign(c.style, { position: 'absolute', zIndex: '-1', maxWidth: 'none', pointerEvents: 'none', width: '0', height: '0' }); return c; };
  const wrap = () => {
    const list = document.createElement('div'); list.className = 'gl-list'; list.setAttribute('data-glass-list', '');
    list.append(...[...m.childNodes].filter(n => !live.own.includes(n)));
    [...list.children].forEach((c, i) => { c.setAttribute('data-glass-item', ''); c.style.setProperty('--glass-i', String(i)); });
    m.append(...live.own, list); live.list = list;
  };
  const clean = () => {
    if (!live) return;
    const l = live; live = null;
    clearInterval(l.timer); clearTimeout(l.end); l.undo.forEach(f => f()); [...l.own, l.under].forEach(n => n.remove());
    for (const a of FLAGS) m.removeAttribute(a);
    for (const n of [...m.style]) if (n.startsWith('--glass')) m.style.removeProperty(n);
    m.classList.remove('liquid', 'gl-closing'); bar.removeAttribute('data-glass-host');
    for (const c of l.list.children) c.removeAttribute('data-glass-item');
    l.list.replaceWith(...l.list.childNodes);
  };
  const open = () => {
    if (live) { // (drawn again while it is open, or opened again as it closes)
      if (!live.list.isConnected) wrap();
      if (live.closing) { live.closing = false; clearTimeout(live.end); m.classList.remove('gl-closing'); m.removeAttribute('data-ending-style'); m.setAttribute('data-open', ''); }
      return;
    }
    if (calm.matches || onPhone() || !bar || !bar.offsetWidth) return;
    const under = layer(), over = layer(), hold = make('span', 'data-glass-hold'), shade = make('span', 'data-glass-card-shadow');
    live = { own: [over, hold, shade], under, undo: [], list: null, closing: false };
    m.classList.add('liquid'); m.setAttribute('data-glass-popup', ''); m.setAttribute('data-glass-skip', '');
    wrap();
    bar.setAttribute('data-glass-host', ''); bar.prepend(under);
    const pop = kit.createMorph(false, 'stretch', 'top');
    pop.setSurface('liquid');
    live.undo.push(pop.setTrigger(under), pop.setPanel(over, hold, shade));
    m.removeAttribute('data-glass-off');
    m.setAttribute('data-open', '');
    live.timer = setInterval(pop.refresh, 150); // (the film goes on behind it)
  };
  const close = () => {
    if (!live || live.closing) return;
    const me = live, done = () => { if (live === me && me.closing) clean(); };
    me.closing = true;
    m.classList.add('gl-closing'); m.setAttribute('data-ending-style', ''); m.removeAttribute('data-open');
    requestAnimationFrame(() => { for (const a of me.own[1].getAnimations()) a.finished.then(done, () => {}); });
    me.end = setTimeout(done, 1200);
  };
  const mo = new MutationObserver(() => { if (m.hidden) close(); else open(); });
  mo.observe(m, { attributes: true, attributeFilter: ['hidden'], childList: true });
  return () => { mo.disconnect(); clean(); };
}

// ---- Sheets and notices about a following screen (follow.js) ----------------------------------------------------------------
// The same dark pane as a notice's, under what they hold. Measured on every frame while it comes up; over a film, what is
// behind it goes on.
function pane(el) {
  const layer = kit.mountLayer(el, { material: 'clear', tint: .9, blur: 10.25, swell: false, slack: { x: 96, y: 96, fixedWidth: true }, optics: PANE, backdrop: behind });
  if (!layer.on) { layer.dispose(); return () => {}; }
  el.setAttribute('data-glass-skip', '');
  const measure = () => el.dispatchEvent(new Event('glass-measure')), until = performance.now() + 900;
  const stop = kit.getGlassEngine().drive(() => { measure(); return performance.now() < until; });
  const ro = new ResizeObserver(measure); ro.observe(el);
  const film = behind() !== document.body, timer = film && setInterval(() => { layer.setLive(true); requestAnimationFrame(() => layer.setLive(false)); }, 150);
  return () => { clearInterval(timer); ro.disconnect(); if (stop) stop(); layer.dispose(); el.removeAttribute('data-glass-skip'); };
}

// The buttons of the full-screen look: a clear bar over the picture, with the dock's lens. style.css keeps the picture darker
// under it, so its words are 4.5:1 over a white film (docs/design.md, Glass).
const BAR = { ...PANE, frostMix: .3, saturation: 1.7, refraction: 1.2, bendDepth: .8, bendCurve: 9, dispersion: .05, light: .25, dark: { tintColor: '#2a2a31', borderColor: '#ffffff', borderAlpha: .34 } };
function followBar(el) {
  const layer = kit.mountLayer(el, { material: 'clear', tint: .64, blur: 3.5, swell: false, slack: { x: 96, y: 96, fixedWidth: true }, optics: BAR, backdrop: '.f-sheet' });
  if (!layer.on) { layer.dispose(); return () => {}; }
  el.setAttribute('data-glass-skip', '');
  const measure = () => el.dispatchEvent(new Event('glass-measure')), until = performance.now() + 900;
  const stop = kit.getGlassEngine().drive(() => { measure(); return performance.now() < until; });
  const timer = setInterval(() => { layer.setLive(true); requestAnimationFrame(() => layer.setLive(false)); }, 1000); // (a new still every 3 s)
  const pill = document.createElement('span'), canvas = document.createElement('canvas'), chosen = () => el.querySelector(':scope > .on');
  let bar = null, mo = null, ro = null;
  if (!calm.matches && el.querySelectorAll(':scope > button').length > 1 && chosen()) {
    pill.className = 'gl-pill'; canvas.className = 'gl-lens';
    for (const x of [pill, canvas]) x.setAttribute('aria-hidden', 'true');
    el.append(pill, canvas); el.classList.add('liquid');
    let at = null;
    const put = () => { const b = chosen(); if (!b) return; pill.style.setProperty('--gl-x', `${b.offsetLeft}px`); pill.style.setProperty('--gl-w', `${b.offsetWidth}px`); if (bar && b !== at) bar.select(); at = b; };
    put();
    bar = kit.mountTabBar(el, pill, canvas, { lens: 'liquid' });
    if (bar.on) { mo = new MutationObserver(put); mo.observe(el, { subtree: true, attributes: true, attributeFilter: ['class'] }); ro = new ResizeObserver(put); ro.observe(el); }
    else { bar.dispose(); bar = null; pill.remove(); canvas.remove(); el.classList.remove('liquid'); }
  }
  return () => { clearInterval(timer); if (stop) stop(); if (mo) mo.disconnect(); if (ro) ro.disconnect(); if (bar) bar.dispose(); pill.remove(); canvas.remove(); el.classList.remove('liquid'); layer.dispose(); el.removeAttribute('data-glass-skip'); };
}

// ---- The sweep --------------------------------------------------------------------------------------------------------------
/** Turns the page behind their wave, out of what was pressed: `work` is waited for, then `change` turns the page. False: nothing plays, and the caller turns it. */
export function sweep(from, work, change) {
  if (!kit || !on() || !from || !from.isConnected) return false;
  try { return kit.sweepPage({ ...kit.sweepFrom(from, 'center'), work, change }); } catch { return false; }
}

// ---- Putting it on the page -------------------------------------------------------------------------------------------------
// ("Who's watching?": the sweep is made ready while the page is idle, so the press isn't kept waiting for it.)
const who = (el) => kit.warmSweep(el, 'center');
// (Choices in a menu or a notice keep style.css's look: it is glass itself, and glass never lies on glass.)
const KINDS = [['input.seek', seekBar], ['input.switch', toggle], ['.seg:is([role="radiogroup"], [role="tablist"]):not(.menu *, .f-ask *)', choices], ['#dock', dock], ['#p-menu', menus], ['.vbright', tall], ['.t-btn', round], ['#toast', notice], ['.f-sheet:not(.full) > .fs-card, .f-ask', pane], ['.f-sheet.full .fs-acts', followBar], ['.who-list > :first-child > .who-p', who]];
let queued = false;
function scan() {
  queued = false;
  const want = on();
  const locked = (el) => el.matches('.follow.locked .seek'); // (a guest's bar that only shows: a thin line, as style.css has it)
  for (const [el, undo] of up) if (!want || !el.isConnected || locked(el)) { up.delete(el); try { undo(); } catch {} }
  if (!want) return;
  for (const [sel, make] of KINDS) for (const el of document.querySelectorAll(sel)) {
    if (up.has(el) || locked(el) || (make !== menus && make !== dock && make !== notice && !el.offsetWidth)) continue; // (out of sight: when it is shown)
    try { up.set(el, make(el)); } catch (e) { up.set(el, () => {}); console.warn('glass', e); }
  }
}
const later = () => { if (!queued) { queued = true; requestAnimationFrame(scan); } };

/** Fetches the glass once the page is up and quiet, and keeps it on what comes and goes. */
let started = false;
export function startGlass() {
  if (started) return;
  started = true;
  // A browser that has never built it waits a little: a page left while the first build runs holds the next one up until it is done.
  let built = false; try { built = !!localStorage.getItem('glassBuilt'); } catch {}
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 300));
  setTimeout(() => idle(async () => {
    if (!on()) { // (turned on later in Settings: then)
      const wait = new MutationObserver(() => { if (on()) { wait.disconnect(); started = false; startGlass(); } });
      if (hasGl()) wait.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      return;
    }
    try { await load(); } catch (e) { console.warn('glass', e); return; }
    document.documentElement.dataset.theme = 'dark'; // (theirs to read: glass for a dark page)
    later();
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    idle(() => { if (on()) kit.getGlassEngine()?.prepare(); });
  }), built ? 0 : 12000);
}
