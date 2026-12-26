// What plays carries on by itself after the server was away (an update, a restart, a lost connection), from the second it
// stopped at. The player tries again by itself for about 8 s (public/player.js), and a restart takes longer: it then stood
// with an error until someone pressed Try again, and a service's title, whose tab on the server had gone with the restart,
// not even then (2026-12-25). No page here: the tests run it as it is.
export const BACK_MS = 5 * 60e3; // how long the server is waited for: a restart takes under a minute, a service's Chrome a minute or two more
const EVERY = 2000, AWAY = ['net', 'quiet', 'start', 'silent', 'ended', 'gone'];
/** Was it the server or the connection that went, not the title? `lost`: what the player says of its error (player.lost). */
export const canPickUp = (lost) => !!lost && (AWAY.includes(lost.why) || (lost.why === 'answer' && lost.n >= 500 && !lost.code));
/** Waits for the server (`up()`), then opens the title in its service again (`reopen`, where there is one). `alive()`: it is
 *  still wanted. Answers '' when it can play on, null when it is no longer wanted, else what to say. */
export async function waitBack({ alive, up, reopen = null, sleep = (ms) => new Promise(r => setTimeout(r, ms)), now = Date.now }) {
  const until = now() + BACK_MS;
  for (;;) {
    await sleep(EVERY);
    if (!alive()) return null;
    if (await up()) {
      if (!alive()) return null;
      if (!reopen) return '';
      try { await reopen(); return alive() ? '' : null; }
      catch (err) { if (err && err.status < 500 && err.code !== 'NOT_READY') return alive() ? err.message : null; } // (its own answer: signed out, playing on another screen. Not ready, or away again: waited for)
    }
    if (now() > until) return alive() ? 'TesFlix didn’t come back. Try again.' : null;
  }
}
/** Is the server there? */
export const serverUp = () => fetch('/healthz', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then(r => r.ok, () => false);
