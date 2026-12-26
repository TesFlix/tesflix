// The report of the last day (GET /api/admin/report; Today's "Copy report"): everything recorded that went wrong or slowly,
// in one block of plain text, for whoever looks after the server to read each day. Like a problem's own report
// (lib/tickets.js bundle) it can be passed on: no names, no addresses, no ids of people, and no titles.
import * as log from './log.js';
import * as sessions from './sessions.js';

const when = (at) => new Date(at).toISOString().replace('T', ' ').slice(0, 16);
const mins = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min` : s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s || 0)} s`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const middle = (a) => (a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
const STARTS = /start|first (picture|sound)|^open$/i;
const ROUGH = 25, FAILED = 40, SLOWEST = 8;

/** `list`: sessions and games kept, each with its verdict; `tickets`: every ticket as kept; `records`: the log's problems and
 *  timings since `from`; `server`: lines about the server; `nameOf`: a service's id to its name. */
export function report({ now = Date.now(), hours = 24, server = [], tickets = [], list = [], records = [], refusals = [], svcName = (s) => s || 'server' }) {
  const from = now - hours * 36e5, people = new Map();
  const person = (w) => { if (!w) return 'someone'; if (w === 'owner') return 'the owner'; if (!people.has(w)) people.set(w, `friend ${people.size + 1}`); return people.get(w); };
  const screen = (car) => (car ? `screen ${log.screenId(car)}` : 'screen not known');
  const out = [`TesFlix report, ${plural(hours, 'hour')} to ${when(now)} UTC`, ...server];
  const part = (title, lines, none) => { out.push('', title); if (lines.length) out.push(...lines); else out.push(`  ${none}`); };

  const open = tickets.filter(t => t.state === 'open'), lately = (t) => t.times.filter(x => x.at >= from).length;
  part(`OPEN PROBLEMS (${open.length})`, open.sort((a, b) => lately(b) - lately(a) || b.last - a.last).map(t => `  #${t.n} ${t.first >= from ? '[new] ' : ''}${t.back ? '[came back] ' : ''}${svcName(t.svc)}, ${t.op || '-'}: ${t.title}${t.code ? ` (${t.code})` : ''}. `
    + `${lately(t)} in this time, ${t.count} in all, ${plural(t.people.length, 'person', 'people')}; last ${when(t.last)}; first on build ${t.firstBuild || '?'}${t.times[0] && t.times[0].detail ? `; ${log.clean(t.times[0].detail)}` : ''}`), 'none');

  const mine = list.filter(s => (s.end || s.start) >= from), before = list.filter(s => s.start < from && s.start >= from - 7 * 864e5);
  const good = (a) => { const j = a.filter(s => s.v !== 'unk'); return j.length ? `${Math.round(j.filter(s => s.v === 'good').length / j.length * 100)}% smooth` : 'not judged'; };
  const id = (s) => s.id || s.svc || '', by = [...new Set(mine.map(id))].sort();
  part(`WATCHED, HEARD AND PLAYED (${mine.length})`, by.map(k => {
    const a = mine.filter(s => id(s) === k), b = before.filter(s => id(s) === k), wait = (l) => middle(l.filter(s => s.wait != null).map(s => s.wait)), w = wait(a), wb = wait(b);
    return `  ${svcName(k)}: ${a.length}, ${mins(a.reduce((n, s) => n + sessions.watched(s), 0))}, ${good(a)}${w != null ? `, starts in ${(w / 1000).toFixed(1)} s` : ''} (the 7 days before: ${b.length ? `${b.length}, ${good(b)}${wb != null ? `, ${(wb / 1000).toFixed(1)} s` : ''}` : 'none'})`;
  }), 'nothing');

  const rough = mine.filter(s => s.rough).sort((a, b) => (b.v === 'bad') - (a.v === 'bad') || b.start - a.start);
  part(`WENT BADLY OR ROUGHLY (${rough.length})`, rough.slice(0, ROUGH).map(s => [`  ${when(s.start)} ${svcName(id(s))}${s.live ? ', live' : ''}, ${mins(sessions.watched(s))}, ${person(s.who)}, ${screen(s.car)}${s.size ? `, ${s.size}` : ''}${s.mode ? `, ${s.mode}` : ''}${s.build ? `, page build ${s.build}` : ''}: ${s.went}`,
    ...[...(s.kind === 'video' ? sessions.troubleFacts(s) : []), ...sessions.paceFacts(s.pace)].map(([k, v]) => `      ${k}: ${v}`)].join('\n')).concat(rough.length > ROUGH ? [`  and ${rough.length - ROUGH} more`] : []), 'none');

  const step = (r) => (r.steps && r.steps.length ? ` [${r.steps.join(', ')}]` : '');
  const failed = records.filter(r => r.kind === 'problem').sort((a, b) => b.at - a.at);
  part(`EACH FAILURE (${failed.length})`, failed.slice(0, FAILED).map(r => `  ${when(r.at)} ${svcName(r.svc)}, ${r.op || '-'}: ${r.error || '-'}${r.code ? ` (${r.code})` : ''}${r.detail ? `; ${r.detail}` : ''}, ${person(r.who)}${r.build ? `, build ${r.build}` : ''}${r.ms != null ? `, after ${r.ms} ms` : ''}${step(r)}${r.ref ? `, ref ${r.ref}` : ''}`)
    .concat(failed.length > FAILED ? [`  and ${failed.length - FAILED} more`] : []), 'none');

  const slow = records.filter(r => r.kind === 'time' && r.ms >= 5000 && r.start !== 'warm-up' && STARTS.test(r.op || '')).sort((a, b) => b.ms - a.ms);
  part(`SLOWEST STARTS, 5 S OR MORE (${slow.length})`, slow.slice(0, SLOWEST).map(r => `  ${when(r.at)} ${svcName(r.svc)}, ${r.op}: ${(r.ms / 1000).toFixed(1)} s${r.start ? `, ${r.start}` : ''}${step(r)}`), 'none');

  const often = refusals.filter(r => r.n >= 20 && r.last >= from);
  part('REFUSED AGAIN AND AGAIN (30 days; likely our own page asking by itself)', often.slice(0, 10).map(r => `  ${r.op}: ${r.n} times, ${person(r.who)}`), 'none');
  return out.join('\n');
}
