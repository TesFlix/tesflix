// What is done on this screen, in order, for the owner's Timeline of a visit (lib/actions.js, /admin → Sessions): pages
// opened, play, pause, skips, what was pressed, the page put aside, the connection lost. Only which page, which button and
// numbers: never a title, a name, a key pressed, or what is typed or searched for.
// `actions.send(list, leaving)` is set by the page that has a visit (app.js); without it nothing is kept.
export const actions = { send: null };
const MOST = 300, EVERY = 5000;
let box = [], timer = null, last = { at: 0, by: '' };

/** What did what comes next: 'touch', 'keyboard', 'controller', 'phone', 'wheel' (the vehicle's own media controls). */
export function by(who) { last = { at: Date.now(), by: who }; }
/** `what` happened; `more`: short words and numbers that go with it. `self`: it had no one behind it, whatever was pressed just before. */
export function act(what, more = {}, self = false) {
  if (!actions.send) return;
  const now = Date.now(), who = !self && now - last.at < 1500 ? last.by : '';
  box.push({ at: now, what, ...(who ? { by: who } : {}), ...more });
  if (box.length > MOST) box = box.slice(-MOST);
  if (!timer) timer = setTimeout(tell, EVERY);
}
async function tell(leaving = false) {
  clearTimeout(timer); timer = null;
  if (!box.length || !actions.send) return;
  const list = box, now = Date.now();
  box = [];
  let sent = false;
  try { sent = await actions.send(list.map(({ at, ...x }) => ({ ...x, ago: now - at })), leaving === true); } catch {}
  // (Not taken, the connection gone say: kept for when it is back, with when each happened.)
  if (!sent) { box = [...list, ...box].slice(-MOST); if (!timer) timer = setTimeout(tell, 15e3); }
}
// The button pressed, by the name its page gives it in its code ("p-play", "card"): not by what is written on it, which can be a title.
const WORD = /^[a-z][a-z-]{1,30}$/i;
function nameOf(el) {
  const b = el && el.closest && el.closest('button, a, input, select, [role="button"], [role="slider"]');
  if (!b) return '';
  if (WORD.test(b.id)) return b.id;
  return [...b.classList].find(c => WORD.test(c)) || b.tagName.toLowerCase();
}
/** A page by what it is, without what it is of: "#/search/…" is "search", "#/movie/plex/123" is "movie plex". */
export function pageWord(hash) {
  const p = String(hash || '').replace(/^#\/?/, '').split('/'), a = p[0] || 'home';
  if (!WORD.test(a)) return 'other';
  const kind = ['settings', 'yt', 'games', 'w', 'add', 'lib', 'show', 'movie', 'album', 'artist', 'mpl', 'pod', 'coll'].includes(a) ? (p[1] || '').replace(/-.*$/, '') : '';
  return /^[a-z]{1,14}$/.test(kind) ? `${a} ${kind}` : a;
}
/** Begin to note what the browser itself tells: touches, the page put aside, its size, the connection. */
export function watchScreen() {
  const on = (t, name, fn) => t.addEventListener(name, fn, { capture: true, passive: true });
  on(window, 'pointerdown', (e) => { if (e.isTrusted) by('touch'); });
  on(window, 'keydown', (e) => { if (e.isTrusted) by('keyboard'); });
  on(window, 'click', (e) => { if (!e.isTrusted) return; const n = nameOf(e.target); if (n) act('tap', { v: n }); });
  on(document, 'visibilitychange', () => { act(document.hidden ? 'hidden' : 'shown', {}, true); if (document.hidden) tell(true); });
  on(window, 'blur', (e) => { if (e.target === window) act('blur', {}, true); });
  on(window, 'focus', (e) => { if (e.target === window) act('focus', {}, true); });
  on(window, 'online', () => act('online', {}, true));
  on(window, 'offline', () => act('offline', {}, true));
  let sizing = null;
  on(window, 'resize', () => { clearTimeout(sizing); sizing = setTimeout(() => act('size', { v: `${innerWidth}x${innerHeight}` }, true), 400); });
  on(window, 'pagehide', () => { act('left', {}, true); tell(true); });
}
