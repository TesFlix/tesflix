// Chrome brought up behind its pretend screen, and what is done when it doesn't come (lib/browser.js start()). One that
// closes as it starts is noticed at once, not waited for; it is tried once more; and why it didn't come is kept for the
// Problems page. (2026-12-25: a Chrome that never answered was waited for 32 seconds, not tried again, and nothing said why.)
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// How long each try is waited for. A Chrome answers within 2.4 s at the slowest seen (900 starts); the first gets longer
// than any needed, the second longer still: a server short of time is the likeliest reason for the first.
export const TRIES = [12e3, 20e3];

/** Why a program that has ended did, in a few words: "closed (21): its last words". `end`: what child().over gave. */
export function howEnded(name, end) {
  const how = end.error ? `couldn’t be started: ${end.error}` : `closed (${end.signal || end.code})`;
  return `${name} ${how}${end.said && !end.error ? `: ${end.said}` : ''}`;
}

/** Bring one up. `screen()` and `chrome()` start the two programs (child(): `over` settles as it ends, stop() ends it),
 *  `answers()` says whether Chrome answers, `alive()` whether it is still wanted. → {screen, chrome, tries, why}: the two
 *  running, and why the first try failed if it did. Throws {detail} when it doesn't come, {letGo} when it is no longer
 *  wanted; nothing it started is left running then. `up(name)`: told as each part is up. */
export async function bringUp({ screen, chrome, answers, alive, up = () => {}, tries = TRIES, settle = 600, every = 400 }) {
  const whys = [];
  for (const wait of tries) {
    const has = {};
    const drop = async () => { const all = Object.values(has); for (const p of all) p.stop(); await Promise.all(all.map(p => p.over)); };
    const letGo = async () => { await drop(); throw Object.assign(new Error('let go'), { letGo: true }); };
    let why = '', t = null;
    const watch = (p, name) => { p.over.then((end) => { why = why || howEnded(name, end); }); return p; };
    if (!alive()) await letGo();
    has.screen = watch(screen(), 'The screen');
    await sleep(settle);
    if (!alive()) await letGo();
    if (!why) {
      if (!whys.length) up('sound and screen');
      has.chrome = watch(chrome(), 'Chrome');
      t = Date.now();
      while (!why && Date.now() - t < wait) {
        const ok = await answers();
        if (!alive()) await letGo();
        if (ok && !why) return { ...has, tries: whys.length + 1, why: whys.join('; ') };
        if (!why) await Promise.race([sleep(every), has.chrome.over, has.screen.over]);
      }
      if (!why) why = `Chrome ran but didn’t answer in ${Math.round(wait / 1000)} s${has.chrome.said() ? `: ${has.chrome.said()}` : ''}`;
    }
    whys.push(why);
    await drop(); // (its port, its screen and its profile are free again before the next)
  }
  throw Object.assign(new Error('Chrome didn’t start'), { detail: whys.length > 1 && whys.every(w => w === whys[0]) ? `${whys[0]} (${whys.length} times)` : whys.join('; then ') });
}
