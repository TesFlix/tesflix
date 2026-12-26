// Chrome's start when it goes wrong (lib/bringup.js): one that closes is noticed at once and tried again, one that never
// answers is given up on, why is kept, and nothing is left running. The programs are real ones (small stand-ins).
//   node test/bringup-test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tesflix-bringup-'));
(await import('../lib/config.js')).load();
const { child } = await import('../lib/browser.js');
const { bringUp } = await import('../lib/bringup.js');
const log = await import('../lib/log.js');

let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
const RUNS = 'setInterval(() => {}, 1000)', CLOSES = 'console.error("noise\\nno room for its files"); process.exit(21)';
const alive = (p) => { try { process.kill(p.pid, 0); return true; } catch { return false; } };

/** One start: `chromes` is what each try's Chrome does; `answersAt` the try that answers. */
async function run({ chromes = [RUNS], screens = [RUNS], answersAt = 0, wanted = () => true, cmd = process.execPath }) {
  const all = [], n = { screen: 0, chrome: 0 }, t0 = Date.now(), ups = [];
  const make = (kind, list) => () => { const p = child(kind, kind === 'chrome' ? cmd : process.execPath, ['-e', list[Math.min(n[kind]++, list.length - 1)]]); all.push(p); return p; };
  const r = await bringUp({ screen: make('screen', screens), chrome: make('chrome', chromes), answers: async () => n.chrome === answersAt, alive: wanted, up: (x) => ups.push(x), tries: [2500, 2500], settle: 300, every: 50 })
    .then(got => ({ got }), err => ({ err }));
  return { ...r, n, ms: Date.now() - t0, ups, left: all.filter(alive).length, end: async () => { for (const p of all) p.stop(); await Promise.all(all.map(p => p.over)); } };
}
const [good, once, never, hung, gone, noScreen, missing] = await Promise.all([
  run({ answersAt: 1 }),
  run({ chromes: [CLOSES, RUNS], answersAt: 2 }),
  run({ chromes: [CLOSES] }),
  run({}),
  (async () => { let want = true; setTimeout(() => { want = false; }, 900); return run({ wanted: () => want }); })(),
  run({ screens: ['process.exit(1)', RUNS], answersAt: 1 }),
  run({ cmd: 'no-such-program-here' }),
]);
ok(good.got && good.got.tries === 1 && !good.got.why && good.left === 2 && good.ups.join() === 'sound and screen', 'one that starts is started once');
ok(once.got && once.got.tries === 2 && once.n.chrome === 2 && once.left === 2, 'one that closes as it starts is tried again, and that one kept');
ok(once.got && once.got.why === 'Chrome closed (21): no room for its files', `…why the first closed is kept (${once.got && once.got.why})`);
ok(never.err && never.n.chrome === 2 && never.err.detail === 'Chrome closed (21): no room for its files (2 times)', `closed both times: given up, with why (${never.err && never.err.detail})`);
ok(never.ms < 2500, `…without waiting for a Chrome that has gone (${never.ms} ms)`);
ok(hung.err && hung.n.chrome === 2 && /^Chrome ran but didn’t answer in 3 s/.test(hung.err.detail), `one that runs and never answers is tried again, then given up (${hung.err && hung.err.detail})`);
ok(gone.err && gone.err.letGo && gone.n.chrome === 1 && gone.ms < 2500, 'one no longer wanted is left at once, and not tried again');
ok(noScreen.got && noScreen.got.tries === 2 && noScreen.n.chrome === 1 && /^The screen closed \(1\)/.test(noScreen.got.why), `its screen gone: no Chrome is put on it, both are tried again (${noScreen.got && noScreen.got.why})`);
ok(missing.err && /^Chrome couldn’t be started: .*ENOENT/.test(missing.err.detail), 'a Chrome that isn’t there says so');
ok([never, hung, gone, missing].every(r => r.left === 0), 'nothing a failed start began is left running');
await Promise.all([good, once, noScreen].map(r => r.end()));

// What is recorded: a failure with why, one let go by the person as no problem at all.
const seen = [];
log.setOnProblem((r) => { seen.push(r); return 0; });
log.timer('browser', 'start').fail(Object.assign(new Error('Chrome didn’t start on the server.'), { status: 502, detail: 'Chrome closed (21)' }));
log.timer('browser', 'start').fail(Object.assign(new Error('Chrome was let go as it started.'), { status: 409, code: 'LET_GO' }));
ok(seen.length === 1 && seen[0].detail === 'Chrome closed (21)', 'the Problems page is told why; one let go as it started isn’t a problem');

fs.rmSync(process.env.CONFIG_DIR, { recursive: true, force: true });
console.log(failed ? `\n${failed} failed` : '\nbringing Chrome up: all passed');
process.exit(failed ? 1 : 0);
