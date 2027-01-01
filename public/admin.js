// The admin page (/admin): the owner's alone (the server refuses everyone else, lib/admin.js). Its views: Live (who is here
// now and what the server does for them; the page opens on it), Today (what needs you), Problems (tickets), Speed (how long
// things take), People, Sessions (how each video, sitting of music and game went), and Server.
// Labels and figures, not sentences: a state is a dot and a word, and what is seldom needed is on hover (title) or folded.
// No inline styles (the page's content policy allows none): bars get their widths from here after each draw.
import { columns, spark as line, heat, showTip, hideTip, dayDate, wmd, hm, hrs, COLORS, RAMP } from './admin-charts.js';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const say = (t) => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(say.t); say.t = setTimeout(() => { $('toast').hidden = true; }, 2600); };
async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'same-origin' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `The server answered ${r.status}`);
  return j;
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
const clock = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
const date = (at) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' });
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const when = (at) => !at ? '' : sameDay(at, Date.now()) ? clock(at) : date(at);
const full = (at) => !at ? '' : `${sameDay(at, Date.now()) ? '' : `${date(at)}, `}${clock(at)}`;
const dayOf = (at) => sameDay(at, Date.now()) ? '' : sameDay(at, Date.now() - 864e5) ? 'Yesterday' : new Date(at).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
const secs = (ms) => ms >= 10000 ? `${Math.round(ms / 1000)} s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
const span = (s) => s >= 172800 ? `${Math.round(s / 86400)} days` : s >= 7200 ? `${Math.round(s / 3600)} h` : s >= 120 ? `${Math.round(s / 60)} min` : `${Math.max(0, Math.round(s))} s`;
const size = (b) => b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : b > 0 ? 'under 1 MB' : '0';
const cap = (s) => s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : '';
const names = (a) => a.length > 3 ? `${a.slice(0, 3).join(', ')} and ${a.length - 3} more` : a.join(', ');
const pixels = (v) => v && v.screen ? (/^[0-9]+[x×][0-9]+/.exec(v.screen) || [''])[0].replace('x', '×') : ''; // (the page's size, as Settings → People gives it)
// A screen's size as its page said it ("898x739 at 1.65x (screen 1512x982)"): the scale rounded (a browser can say
// 1.649999976158142, which once filled the 40 characters kept and cut the rest off) and the parts set apart.
const sizeText = (s) => { const m = /^(\d+)[x×](\d+) at ([\d.]+)x(?: \(screen (\d+)x(\d+)\)?)?/.exec(String(s || '')); return !m ? String(s || '') : `${m[1]} × ${m[2]}${Number(m[3]) !== 1 ? ` at ${Math.round(Number(m[3]) * 100) / 100}×` : ''}${m[4] && m[5] ? `, screen ${m[4]} × ${m[5]}` : ''}`; };
const vehicleText = (v) => v ? [v.kind, `${v.role === 'rear' ? 'joined screen' : 'main screen'}${v.sid ? ` ${v.sid}` : ''}`].join(', ') : '';
// A screen in a word, the whole of it (main or joined, its ID, its size) on hover. (A Linux computer's browser says what the vehicle's does.)
const KIND = { 'Tesla or Linux': 'Tesla', 'iPhone or iPad': 'iPhone/iPad' };
const kindOf = (k) => KIND[k] || k || '';
const none = '<span class="faint">–</span>';
const screenOf = (v) => v ? `<span title="${esc([vehicleText(v), sizeText(v.screen), v.browser].filter(Boolean).join(', '))}">${esc(kindOf(v.kind))}${v.role === 'rear' ? ', joined' : ''}</span>` : none;
// A table's first five rows, and the button under it that shows the rest.
const few = (rows, n = 5) => rows.map((r, i) => i < n ? r : r.replace('<tr', '<tr hidden')).join('');
const moreOf = (rows, n = 5) => rows.length > n ? `<button class="link more" data-more>${rows.length - n} more</button>` : '';
const widths = (root) => root.querySelectorAll('[data-w]').forEach(e => { e.style.width = `${e.dataset.w}%`; });
// A build's hash opens its commit, the version the code's own page (the server says where: REPO_URL). A build with no hash ("dev") is plain text.
let repo = '';
const outLink = (href, text, cls = '') => `<a class="link ${cls}" href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;
const buildLink = (b) => repo && /^[0-9a-f]{7,40}$/.test(String(b || '')) ? outLink(`${repo}/commit/${b}`, b, 'mono') : `<span class="mono">${esc(b || '')}</span>`;
const versionLink = (v) => repo ? outLink(repo, v) : esc(v || '');
const fail = (el, err) => { el.innerHTML = `<div class="err">${esc(err.message)}</div>`; };

// ---- charts: days in this browser's own time zone (the server is told it), redrawn as the window changes size ------
const TZ = (() => { try { return encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || ''); } catch { return ''; } })();
const keyOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** The builds begun inside a list of days, as marks on its axis: [{at: index, label}]. */
const buildMarks = (days, builds) => (builds || []).map(b => ({ at: days.indexOf(keyOf(b.at)), label: String(b.build || '').slice(0, 7) })).filter(b => b.at >= 0 && b.label);
const pct = (x) => `${Math.round(x * 100)}%`;
const fullNote = (full) => (i) => full && full[i] ? 'Log full: counts stop early' : '';
let redraw = null;
{ let t = 0; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (redraw) redraw(); }, 120); }); }
// Plain names: services by their own names (the server's list, with these for what isn't a service), what was asked in words.
let NAMES = {};
const AREAS = { avatar: 'TesFlix', car: 'TesFlix', health: 'TesFlix', session: 'TesFlix', remote: 'TesFlix', settings: 'TesFlix', library: 'TesFlix', search: 'TesFlix', admin: 'TesFlix', diag: 'TesFlix', watch: 'Watch along', src: 'TesFlix', browser: 'Hidden browsers', server: 'Server', page: 'Page', games: 'Games', pc: 'PC', ps: 'PlayStation', xbox: 'Xbox Cloud', xhome: 'Xbox', gfn: 'GeForce NOW' };
const svcName = (s) => { s = String(s || ''); return NAMES[s] || NAMES[s.split('-')[0]] || AREAS[s] || cap(s) || 'Server'; };
const OPS = { 'film first picture': 'First picture, film', 'title first picture': 'First picture, title', 'recording first picture': 'First picture, recording', 'channel first picture': 'First picture, channel', 'episode first picture': 'First picture, episode' };
const STARTED = { cold: 'cold', parked: 'waking', warm: 'ready' };
const ROUTES = [[/^GET \/src\/:source\/children\/:id$/, 'Opening a folder, season or album'], [/^GET \/src\/:source\/subs\//, 'Subtitles'], [/^GET \/stream\/:source\//, 'A video’s stream starting'], [/^GET \/src\/:source\/(img|art|thumb)/, 'Pictures'],
  [/^GET \/src\/:source\/search/, 'Search'], [/^GET \/src\/:source\/(hubs|home|library|sections)/, 'Home page'], [/^GET \/src\/:source\/(item|meta|children)\b/, 'A title’s page'], [/^GET \/avatar/, 'A person’s picture'], [/\/home$/, 'Home page'],
  [/\/search\b/, 'Search'], [/^POST \/[a-z]+\/open$/, 'Opening a title'], [/\/guide$/, 'Guide'], [/^POST \/health$/, 'Playback reports'], [/^POST \/car\/state$/, 'A screen’s report'], [/^GET \/session$/, 'Signing in'],
  [/^(GET|POST) \/settings$/, 'Server settings'], [/^GET \/remote\/cars$/, 'Another person’s screens'], [/\/events$/, 'Live updates'], [/\/signin\b/, 'Signing in'], [/\/(img|art|poster|thumb)\b/, 'Pictures']];
const routeName = (op) => { const hit = ROUTES.find(([re]) => re.test(String(op || ''))); return hit ? hit[1] : ''; };
const asked = (op) => { const n = routeName(op); return n ? `<span title="${esc(op)}">${esc(n)}</span>` : `<span class="mono">${esc(op)}</span>`; };

// ---- moving between views ---------------------------------------------------------------------------------------
const VIEWS = ['live', 'today', 'problems', 'speed', 'people', 'sessions', 'server'];
let view = 'live';
function go(id, arg) {
  if (!VIEWS.includes(id)) id = 'live';
  if (id !== 'sessions') tlOpen = ''; // (a Timeline is put away again once its page is left)
  view = id; redraw = null; hideTip();
  document.querySelectorAll('main > section').forEach(s => { s.hidden = s.id !== id; });
  document.querySelectorAll('.rail [data-go]').forEach(b => b.dataset.go === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const hash = `#${id}${arg ? `/${arg}` : ''}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
  if (id === 'live') liveView();
  if (id === 'today') today();
  if (id === 'problems') { if (/^week$|-/.test(arg || '')) { filter = 'span'; period = arg; sel = 0; } else if (arg) sel = Number(arg) || sel; else if (filter === 'span') filter = 'open'; problems(); }
  if (id === 'speed') speed();
  if (id === 'people') people(arg);
  if (id === 'sessions') sessions();
  if (id === 'server') server();
}
document.addEventListener('click', (e) => {
  const l = e.target.closest('[data-totl]'); if (l) { // (from Live: that visit's Timeline, whatever Sessions was narrowed to)
    sWho = 'all'; sKind = 'all'; sRough = false; tlOpen = l.dataset.totl; tlData = null; tlKind = 'all';
    go('sessions'); return;
  }
  const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go, g.dataset.arg); return; }
  const o = e.target.closest('[data-open]'); if (o) { filter = ''; q = ''; $('find').value = ''; go('problems', o.dataset.open); return; }
  const p = e.target.closest('[data-who]'); if (p) { go('people', p.dataset.who); return; }
  const m = e.target.closest('[data-more]'); if (m) { m.previousElementSibling.querySelectorAll('tr[hidden]').forEach(r => { r.hidden = false; }); m.remove(); }
});
// The menu folded to its icons (each then says its name on hover or focus); kept on this computer.
const RAIL = 'tesflix.admin.rail', app = document.querySelector('.app');
function fold(on) {
  app.classList.toggle('sm', on); $('fold').setAttribute('aria-expanded', String(!on)); $('fold').querySelector('.lb').textContent = on ? 'Expand' : 'Collapse';
  if (redraw) redraw();
}
try { fold(localStorage.getItem(RAIL) === 'folded'); } catch {}
requestAnimationFrame(() => requestAnimationFrame(() => app.classList.add('moves'))); // (it opens as it was left, with no movement)
$('fold').addEventListener('click', () => { const on = !app.classList.contains('sm'); fold(on); try { localStorage.setItem(RAIL, on ? 'folded' : 'open'); } catch {} });
app.addEventListener('transitionend', (e) => { if (e.target === app && redraw) redraw(); });

// ---- the line that is always there --------------------------------------------------------------------------------
function status(s) {
  const open = $('n-open'); open.textContent = s.open || ''; open.hidden = !s.open;
  const item = (label, value, more = '') => `<span class="hide-s"${more}>${label}<b>${value}</b></span>`;
  // (The same counts as Live: playing is screens that say they are playing; converting is this server's own conversions.)
  $('status').innerHTML = `<button data-go="problems"><span class="dot ${s.open ? 'bad' : ''}"></span><strong>${s.open ? plural(s.open, 'problem') : 'No problems'}</strong></button>
    <button data-go="live">Here<b>${s.connected}</b></button><span>Playing<b>${s.playing}</b></span>${item('Converting', s.converted || 0)}${item('Sending', rateText(s.sending))}
    ${item('Browsers', `${s.browsers}/${s.browsersMax}`, ' id="st-br"')}${s.memMb ? item('Memory', gbOf(s.memMb), ` title="of ${gbOf(s.memOfMb)}"`) : ''}${item('Up', span(s.upSecs))}`;
  repo = s.repo || repo;
  $('foot').innerHTML = `${versionLink(s.version)} ${buildLink(s.build)}`;
}

// ---- Live ---------------------------------------------------------------------------------------------------------
// Who is here now: a row a screen, with what it plays, how it goes out and how hard the server works for it
// (GET /api/admin/live: from memory only, so it is asked every 5 s while this view is open and the page is seen). Rows keep
// their order: an answer with the same rows changes only what is in their cells; a playing title's place moves on each
// second between answers.
const rateText = (x) => !(x >= 0.05) ? '0 Mb/s' : x >= 10 ? `${Math.round(x)} Mb/s` : `${x.toFixed(1)} Mb/s`;
const gbOf = (mb) => `${(mb / 1024).toFixed(1).replace(/\.0$/, '')} GB`;
const hms = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
const ENC_SHORT = { libx264: 'CPU', h264_qsv: 'Intel GPU', h264_vaapi: 'GPU', h264_nvenc: 'Nvidia GPU' };
const encName = (e) => ENC_SHORT[String(e || '').split(':')[0]] || String(e || '');
let liveD = null, liveTimer = 0, liveSig = '', liveRows = new Map();
// How the picture goes out, in a word or two: [shown, the rest on hover].
function videoOf(h) {
  const at = h.height ? `${h.height}p ` : '', rate = h.kbps ? `${Math.round(h.kbps / 100) / 10} Mb/s` : '';
  if (h.kind === 'copy') return ['Copy', 'The main screen’s own stream'];
  if (h.kind === 'as-is') return [`${at}direct`, h.hevc ? 'HEVC' : ''];
  if (h.kind === 'plex') return [`${at}Plex`, 'Converted by Plex'];
  if (h.kind === 'here') return [`${at}${encName(h.encoder)}`, ['Converted here', rate].filter(Boolean).join(', ')];
  if (h.kind === 'sound') return ['Sound', ''];
  if (h.kind === 'browser') return [h.sound ? 'Browser sound' : `${at}browser`, [h.slot ? `Hidden browser ${h.slot} of ${h.of}` : 'Hidden browser', h.encoder ? encName(h.encoder) : ''].filter(Boolean).join(', ')];
  if (h.kind === 'game') return h.away ? ['NVIDIA', 'Not through this server'] : ['Game', ''];
  return ['', ''];
}
// (Its page reports every few seconds while it is open: asleep, or without a signal. What it shows is the last it said.)
const videoCell = (x) => { if (x.silent) return `<span class="nowrap" title="Last heard ${esc(clock(x.silent))}"><span class="dot warn"></span>No signal</span>`; if (!x.how) return none; const [t, more] = videoOf(x.how); return `<span class="nowrap"${more ? ` title="${esc(more)}"` : ''}>${esc(cap(t))}</span>`; };
const posText = (r) => r.live ? 'Live' : !r.dur ? (r.state === 'paused' ? 'Paused' : '') : `${r.state === 'paused' ? 'Paused ' : r.state === 'buffering' ? 'Loading ' : ''}${hms(r.t)} / ${hms(r.dur)}`;
const posCell = (r) => `<div class="lv-pos ${r.state === 'paused' || r.silent ? 'paused' : ''}">${r.live || !r.dur ? '' : `<div class="lv-meter"><i data-w="${(Math.min(r.t, r.dur) / r.dur * 100).toFixed(2)}"></i></div>`}<span>${esc(posText(r))}</span></div>`;
const cpuCell = (x) => !x ? none : x.cpu != null ? `<span${x.mb > 100 ? ` title="${x.mb} MB"` : ''}>${x.cpu}%</span>` : x.mb ? `${x.mb} MB` : none;
const mbCell = (r) => r >= 0.05 ? `<b>${rateText(r).replace(' Mb/s', '')}</b>` : '<span class="faint">0</span>';
const sinceCells = (v) => !v ? ['', ''] : [`<span class="nowrap" title="${esc(full(v.start))}">${esc(when(v.start))}</span>`, `<span class="nowrap"${v.watched >= 60 ? ` title="Played ${mins(v.watched)}"` : ''}>${mins(Math.max(0, Math.round((Date.now() - v.start) / 1000)))}</span>`];
const troubleCell = (l) => !l ? none : `<span class="nowrap"><span class="dot warn"></span>${[l.stalls ? plural(l.stalls, 'stall') : '', l.problems ? plural(l.problems, 'problem') : ''].filter(Boolean).join(', ')}${l.ticket ? ` <button class="link" data-open="${l.ticket}">#${l.ticket}</button>` : ''}</span>`;
const LEVEL = { watch: 'Watch', control: 'Control', choose: 'Choose' };
function screenRow(x, name, kid) {
  const shows = x.view === 'player' || x.view === 'music' || x.view === 'game', on = shows || x.following;
  const what = x.following ? '<span class="muted">Same</span>' : shows ? `<b>${esc(x.title || (x.view === 'game' ? 'A game' : 'Something'))}</b> <span class="faint">${esc(x.svc || '')}</span>` : '<span class="faint">Browsing</span>';
  const role = x.following ? ', following' : x.role === 'following' ? ', on its own' : '';
  const whole = on && !x.following ? [x.title, x.sub, x.svc].filter(Boolean).join(', ') : '';
  return { k: `s${x.key}`, cls: kid ? 'lv-kid' : '', model: on ? x : null, cells: [name, `<span class="nowrap" title="${esc([x.key, x.following && x.level ? LEVEL[x.level] || x.level : ''].filter(Boolean).join(', '))}">${esc(x.name)}${role}</span>`, whole ? `<span title="${esc(whole)}">${what}</span>` : what, on ? posCell(x) : '', on || x.silent ? videoCell(x) : '',
    on && !x.following ? cpuCell(x.srv) : none, mbCell(x.rate), ...sinceCells(x.visit), troubleCell(x.lately), x.visit ? `<button class="link" data-totl="${esc(x.visit.id)}">Timeline</button>` : ''] };
}
function liveRowsOf(d) {
  const rows = [];
  for (const p of [...d.people, ...d.idle]) {
    let name = `<b>${esc(p.name)}</b>`;
    const add = (r) => { rows.push(r); name = ''; };
    for (const s of p.screens) {
      add(screenRow(s, name));
      for (const f of s.followers || []) { add(screenRow(f, '', true)); guests(f, s); }
      guests(s, s);
    }
    // The tablets and phones with a code: watching along, or a remote.
    function guests(x, main) {
      const shows = main.view === 'player' || main.view === 'music' || main.view === 'game';
      for (const k of x.devices || []) add({ k: `w${k.key}`, cls: 'lv-kid', model: shows ? { ...main, following: main.key } : null, cells: ['', `<span class="nowrap" title="${esc(LEVEL[k.level] || k.level || '')}">${esc(k.name)}, watching</span>`, shows ? 'Same' : '', shows ? posCell(main) : '', 'Copy', none, mbCell(k.rate), '', '', none, ''] });
      for (const k of x.phones || []) add({ k: `p${x.key}${k.name}`, cls: 'lv-kid', cells: ['', `<span class="nowrap">${esc(k.name)}, remote</span>`, '', '', '', none, none, '', '', none, ''] });
    }
  }
  return rows;
}
const LIVE_CLS = ['', '', 'cut', 'hide-s', 'hide-s', 'r hide-m', 'r', 'r hide-m', 'r', 'hide-s', 'r hide-s'];
const rowHtml = (r) => `<tr class="${r.cls}" data-k="${esc(r.k)}">${r.cells.map((c, i) => `<td class="${LIVE_CLS[i]}">${c}</td>`).join('')}</tr>`;
function drawLive() {
  const d = liveD, el = $('live-in');
  status(d.status);
  // (The browsers left open, on hover: what each holds.)
  const held = [...d.people, ...d.idle].flatMap(p => p.browsers.map(b => `${p.name}: ${b.svc}${b.srv && b.srv.mb ? `, ${b.srv.mb} MB` : ''}${b.starting ? ', starting' : `, idle ${span(b.unused / 1000)}`}`));
  if (held.length && $('st-br')) $('st-br').title = held.join('\n');
  const rows = liveRowsOf(d), sig = rows.map(r => `${r.k}|${r.cls}`).join(',');
  liveRows = new Map(rows.filter(r => r.model).map(r => [r.k, r.model]));
  if (sig === liveSig && $('lv-rows')) {
    // The same rows: only what is in them changes.
    for (const r of rows) {
      const tr = el.querySelector(`tr[data-k="${CSS.escape(r.k)}"]`); if (!tr) continue;
      r.cells.forEach((c, i) => { const td = tr.children[i]; if (td && td._html !== c) { td._html = c; td.innerHTML = c; } });
    }
    widths(el);
    return;
  }
  liveSig = sig;
  el.innerHTML = `<div class="top"><h1>Live</h1></div>${rows.length ? `<table class="lv-t"><thead><tr>${['Person', 'Screen', 'Playing', 'Progress', 'Video', 'CPU', 'Mb/s', 'Since', 'Here', 'Last 5 min', ''].map((h, i) => `<th class="${LIVE_CLS[i]}">${h}</th>`).join('')}</tr></thead>
      <tbody id="lv-rows">${rows.map(rowHtml).join('')}</tbody></table>` : '<p class="muted" id="lv-rows">Nobody here</p>'}`;
  widths(el);
}
async function liveView() {
  clearTimeout(liveTimer);
  if (view !== 'live') return;
  if (!document.hidden) {
    try { liveD = await api('/api/admin/live'); if (view === 'live') drawLive(); }
    catch (err) { if (!liveD) fail($('live-in'), err); }
  }
  if (view === 'live') liveTimer = setTimeout(liveView, 5000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'live') liveView(); });
// Between answers a playing title's place moves on by itself.
setInterval(() => {
  if (view !== 'live' || document.hidden || !liveD) return;
  for (const [k, r] of liveRows) {
    if (r.state !== 'playing' || r.silent || !r.dur || r.live) continue;
    r.t = Math.min(r.dur, r.t + 1);
    const tr = document.querySelector(`#lv-rows tr[data-k="${CSS.escape(k)}"]`); if (!tr) continue;
    const s = tr.querySelector('.lv-pos span'), m = tr.querySelector('.lv-meter i');
    if (s) s.textContent = posText(r);
    if (m) m.style.width = `${(r.t / r.dur * 100).toFixed(2)}%`;
  }
}, 1000);

// ---- Today --------------------------------------------------------------------------------------------------------
let last = null;
async function today() {
  const el = $('today-in');
  let d;
  try { d = last = await api(`/api/admin/today?tz=${TZ}`); } catch (err) { return fail(el, err); }
  status(d.status);
  const back = '<span class="tag x">came back</span>';
  const todo = d.todo.map(x => x.kind === 'update'
    ? `<tr class="clk" data-go="server"><td class="w-dot"><span class="dot warn"></span></td><td><b>Update ready</b></td><td class="muted mono">${esc(x.latest)}</td><td></td><td></td><td></td><td class="r"><button class="link" data-go="server">Server</button></td></tr>`
    : `<tr class="clk" data-open="${x.ticket.n}"><td class="w-dot"><span class="dot bad"></span></td><td><b>${esc(x.ticket.title)}</b>${x.ticket.back ? ` ${back}` : ''}</td><td class="muted">${esc(svcName(x.ticket.svc))}</td><td class="muted">${esc(names(x.ticket.people))}</td><td class="r muted nowrap">×${x.ticket.count}</td><td class="r muted nowrap">${esc(when(x.ticket.last))}</td><td class="r"><button class="link" data-open="${x.ticket.n}">Open</button></td></tr>`);
  const good = (t) => `<span class="nowrap"><span class="dot"></span>${t}</span>`, trouble = (t) => `<span class="nowrap"><span class="dot bad"></span>${t}</span>`;
  const dealt = d.dealt.map(x => `<tr><td class="faint w-time nowrap">${esc(clock(x.at))}</td>${
    x.kind === 'worked' ? `<td>${esc(x.ticket.title)} <button class="link" data-open="${x.ticket.n}">#${x.ticket.n}</button></td><td class="muted">${esc(names(x.ticket.people))}</td><td class="r">${good('Worked on retry')}</td>`
    : x.kind === 'signedout' ? `<td>${esc(svcName(x.svc))} signed out</td><td class="muted">${esc(x.who)}</td><td class="r muted">Needs to sign in</td>`
    : `<td>Server started</td><td class="muted mono">${esc(x.build)}</td><td class="r">${x.ok ? good('Checks passed') : trouble('Check failed')}</td>`}</tr>`);
  el.innerHTML = `<div class="top"><h1>Today</h1><span class="grow"></span><button class="btn" id="day-copy">Copy report</button></div>
    <h2>To do</h2>${todo.length ? `<table><tbody>${todo.join('')}</tbody></table>${d.more ? `<button class="link more" data-go="problems">${d.more} more</button>` : ''}` : `<p class="muted">${good('Nothing to do')}</p>`}
    ${d.week ? `<h2>This week</h2><div class="tiles" id="tw">${['sessions', 'sessions', 'speed', 'problems'].map((g, k) => `<button class="tile" data-go="${g}"${k === 3 ? ' data-arg="week"' : ''}><div class="l">${['Watched', 'Smooth', 'First picture', 'Failures'][k]}</div><div class="v" id="tw-v${k}"></div><div id="tw-s${k}"></div></button>`).join('')}</div>` : ''}
    ${dealt.length ? `<h2>Activity</h2><table><tbody>${dealt.join('')}</tbody></table>` : ''}
    ${d.refusals.length ? `<h2>Refused, 30 days</h2><table><thead><tr><th>Who</th><th>Request</th><th class="r">Count</th><th class="r">Last</th></tr></thead><tbody>${d.refusals.map(r => `<tr><td>${esc(r.name)}</td><td>${asked(r.op)}</td><td class="r ${r.often ? 'am' : ''}">${r.n}</td><td class="r muted">${esc(when(r.last))}</td></tr>`).join('')}</tbody></table>` : ''}`;
  $('day-copy').addEventListener('click', async () => {
    try { const r = await fetch('/api/admin/report', { credentials: 'same-origin' }); if (!r.ok) throw new Error(); await navigator.clipboard.writeText(await r.text()); say('Copied, without names or titles'); } catch { say('Couldn’t copy'); }
  });
  if (d.week) { redraw = () => weekTiles(d.week); redraw(); }
}
// This week's four tiles, each with its last 14 days (the week before in grey) and how far it moved.
function weekTiles(w) {
  const days = w.days.map(dayDate), sum = (a) => a.reduce((x, y) => x + (y || 0), 0), now7 = (a) => a.slice(7), was7 = (a) => a.slice(0, 7);
  const share = (list) => { const g = sum(list.map(x => x.good)), n = sum(list.map(x => x.n)); return n ? { p: Math.round(g / n * 100), n, rough: n - g } : null; };
  const sw = share(now7(w.smooth)), sp = share(was7(w.smooth)), fw = sum(now7(w.fails)), fp = sum(was7(w.fails)), ww = sum(now7(w.watched)), wp = sum(was7(w.watched));
  // `better`: +1 where more is better, -1 where less is.
  const moved = (a, b, fmt, better) => a == null || b == null || fmt(Math.abs(a - b)) === fmt(0) ? '' : `<span class="d ${(a > b) === (better > 0) ? 'up' : 'dn'}" title="Week before: ${esc(fmt(b))}">${a > b ? '▲' : '▼'} ${esc(fmt(Math.abs(a - b)))}</span>`;
  const tiles = [
    { v: hrs(ww), d: moved(ww, wp, hrs, 1), vals: w.watched, fmt: hrs, name: 'watched' },
    { v: sw ? `${sw.p}%` : '–', d: moved(sw && sw.p, sp && sp.p, (v) => `${v}%`, 1), more: sw ? `${sw.rough} of ${sw.n} rough` : '', vals: w.smooth.map(x => x.n ? Math.round(x.good / x.n * 100) : null), fmt: (v) => `${v}%`, name: 'smooth', zero: false },
    { v: w.firstWeek == null ? '–' : secs(w.firstWeek), d: moved(w.firstWeek, w.firstBefore, secs, -1), vals: w.first, fmt: secs, name: 'typical' },
    { v: String(fw), d: moved(fw, fp, String, -1), vals: w.fails, fmt: String, name: 'failures', color: COLORS.bad },
  ];
  tiles.forEach((t, k) => {
    const v = $(`tw-v${k}`); if (!v) return;
    v.innerHTML = `<span${t.more ? ` title="${esc(t.more)}"` : ''}>${esc(t.v)}</span>${t.d}`;
    line($(`tw-s${k}`), { values: t.vals, from: 7, fmt: t.fmt, name: t.name, color: t.color, zero: t.zero, title: (i) => wmd(days[i]), label: `${t.name}, the last 14 days`, note: k === 3 ? fullNote(w.full) : null });
  });
}

// ---- Problems -----------------------------------------------------------------------------------------------------
let list = [], filter = 'open', sel = 0, q = '', shownTicket = 0, period = 'week'; // (`period`: this week, or one day, 'YYYY-MM-DD': what failed then, whatever became of it)
const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]/g, '');
const found = (p) => !q || plain([p.n, p.title, p.svc, p.op, p.code, ...p.people].join(' ')).includes(q);
const shown = () => (filter === 'span' ? inSpan() : list.filter(p => p.state === filter)).filter(found);
const spanDays = () => { const n = fails ? fails.days.length : 0, i = fails ? fails.days.indexOf(period) : -1; return i >= 0 ? [i, i] : [Math.max(0, n - 7), n - 1]; };
const failsOn = (i) => Object.values((fails && fails.bySvc[i]) || {}).reduce((a, b) => a + b, 0);
// What failed in that span, the most often first: one line for a service and what was said, whichever requests it was
// (each its own problem: `all`, the most often first), with the times in the span only.
function inSpan() {
  const [a, b] = spanDays(), by = new Map();
  for (const p of list) {
    let c = 0, at = 0;
    for (const [i, [n, t]] of Object.entries(p.days || {})) if (i >= a && i <= b) { c += n; at = Math.max(at, t); }
    if (!c) continue;
    const k = `${p.svc}|${p.title}`, g = by.get(k) || { all: [] };
    g.all.push({ ...p, count: c, last: at }); by.set(k, g);
  }
  return [...by.values()].map(({ all }) => {
    all.sort((x, y) => y.count - x.count || y.last - x.last);
    return { ...all[0], all, count: all.reduce((n, p) => n + p.count, 0), last: Math.max(...all.map(p => p.last)), people: [...new Set(all.flatMap(p => p.people))], back: all.some(p => p.back), state: ['open', 'fixed', 'ignored'].find(s => all.some(p => p.state === s)) };
  }).sort((x, y) => y.count - x.count || y.last - x.last);
}
const holds = (p, n) => p.n === n || (p.all || []).some(x => x.n === n);
let fails = null, ranBuilds = [];
async function problems() {
  try { const d = await api(`/api/admin/tickets?tz=${TZ}`); list = d.list; fails = d.fails; ranBuilds = d.builds || []; for (const k of ['open', 'fixed', 'ignored']) $(`c-${k}`).textContent = d.counts[k] || 0; $('n-open').textContent = d.counts.open || ''; $('n-open').hidden = !d.counts.open; }
  catch (err) { return fail($('rows'), err); }
  if (!filter) filter = (list.find(p => p.n === sel) || {}).state || 'open'; // (opened by its number: the list it is in)
  redraw = failsChart;
  draw();
}
// Failures a day for 30 days; a day's own builds are in its tip.
function failsChart() {
  const el = $('fails'); if (!fails) { el.innerHTML = ''; return; }
  const focused = el.contains(document.activeElement);
  el.innerHTML = '<h2>Failures, 30 days</h2><div id="fails-c"></div>';
  const [a, b] = spanDays(), svg = columns($('fails-c'), { days: fails.days.map(dayDate), height: 96, label: 'Failures a day, 30 days. Enter lists a day', pick: (i) => { if (failsOn(i)) { filter = 'span'; period = fails.days[i]; sel = 0; draw(); } }, picked: (i) => filter === 'span' && i >= a && i <= b, pickedColor: COLORS.bad, series: [{ name: 'failures', color: COLORS.past, values: fails.days.map((_, i) => failsOn(i)) }],
    fmt: (v) => String(Math.round(v)), builds: buildMarks(fails.days, ranBuilds), min: 4, note: fullNote(fails.full) });
  if (focused) svg.focus();
}
function draw() {
  const rows = shown();
  if (!rows.some(p => holds(p, sel))) sel = rows.length ? rows[0].n : 0;
  const [a, b] = spanDays(); let total = 0; for (let i = a; i <= b; i++) total += failsOn(i);
  $('c-when').textContent = a === b && fails ? date(dayDate(period)) : 'This week'; $('c-span').textContent = total;
  const more = filter === 'span' && !q ? total - rows.reduce((n, p) => n + p.count, 0) : 0; // (a problem keeps its last 50 times, and 500 problems are kept)
  document.querySelectorAll('.chips [data-f]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === filter)));
  $('split').classList.toggle('one', !sel);
  $('rows').innerHTML = rows.length ? rows.map(p => `<div class="t ${p.state !== 'open' ? 'done' : ''}" role="option" aria-selected="${holds(p, sel)}" data-n="${p.n}">
      <span class="dot ${p.state === 'open' ? 'bad' : p.state === 'fixed' ? '' : 'off'}"></span><span class="ttl" title="${esc(p.title)}">${esc(p.title)}</span>${p.back ? '<span class="tag x">came back</span>' : '<span></span>'}<span class="sub">${esc(svcName(p.svc))}</span><span class="sub">${esc(names(p.people))}</span><span class="when">${p.count > 1 ? `×${p.count}` : ''}</span><span class="when">${esc(when(p.last))}</span></div>`).join('') + (more > 0 ? `<p class="empty">${more} more, details not kept</p>` : '')
    : `<div class="empty">${q ? 'No match' : filter === 'open' ? 'No open problems' : filter === 'span' ? 'Nothing failed' : 'None'}</div>`;
  if (sel || filter === 'span') history.replaceState(null, '', `#problems/${filter === 'span' ? period : sel}`);
  $('clear-row').hidden = filter !== 'fixed' || !!q || !rows.length;
  failsChart();
  detail();
}
// The fixed ones cleared: asked first, and only those that were listed then.
$('clear').addEventListener('click', () => { const ns = list.filter(p => p.state === 'fixed').map(p => p.n); if (!ns.length) return; $('ask')._ns = ns; $('ask-t').textContent = `Clear ${plural(ns.length, 'fixed problem')}?`; $('ask').showModal(); });
$('ask').addEventListener('close', async () => {
  const yes = $('ask').returnValue === 'clear'; $('ask').returnValue = '';
  if (!yes) return;
  try { say(`${plural((await api('/api/admin/tickets/clear', { ns: $('ask')._ns })).cleared, 'problem')} cleared`); } catch (err) { say(err.message); }
  problems();
});
async function detail() {
  const el = $('detail');
  if (!sel) { shownTicket = 0; el.innerHTML = ''; return; }
  const want = sel;
  let p;
  try { p = await api(`/api/admin/tickets/${want}`); } catch (err) { return fail(el, err); }
  if (want !== sel) return; // (another was picked meanwhile)
  shownTicket = want;
  const fact = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '', also = (((filter === 'span' && shown().find(x => holds(x, sel))) || {}).all || []).filter(x => x.n !== sel), times = p.times.map(t => `<tr><td class="nowrap">${esc(full(t.at))}</td><td>${esc(t.name)}</td><td class="muted">${screenOf(t.vehicle)}</td><td class="mono muted hide-s">${esc((t.vehicle && t.vehicle.build) || '')}</td><td class="r mono muted hide-s">${esc(t.ref || '')}</td></tr>`);
  el.innerHTML = `<div class="head"><h1>${esc(p.title)} <span class="num">#${p.n}</span>${p.back ? ' <span class="tag x">came back</span>' : ''}</h1></div>
    <div class="act">${p.state === 'open' ? '<button class="btn go" data-set="fixed" title="F">Mark fixed</button><button class="btn" data-set="ignored" title="I">Ignore</button>' : '<button class="btn" data-set="open">Reopen</button>'}<button class="btn" id="copy">Copy report</button></div>
    <dl class="facts">${fact('Service', esc(svcName(p.svc)))}${fact('Count', p.count)}${fact('First', esc(full(p.first)))}${fact('Last', esc(full(p.last)))}${fact('Since build', p.firstBuild ? buildLink(p.firstBuild) : '')}${fact('Request', p.op ? `<span class="mono">${esc(p.op)}</span>` : '')}${fact('Code', p.code ? `<span class="mono">${esc(p.code)}</span>` : '')}</dl>
    ${also.length ? `<h2>Same failure</h2><table><tbody>${also.map(x => `<tr><td class="mono">${esc(x.op)}</td><td class="muted">${cap(x.state)}</td><td class="r muted">×${x.count}</td><td class="r"><button class="link" data-pick="${x.n}">#${x.n}</button></td></tr>`).join('')}</tbody></table>` : ''}
    ${p.around.length ? `<h2>Around then</h2><ol class="steps">${p.around.map(r => `<li class="${r.kind === 'problem' ? 'fail' : ''}"><span class="faint">${esc(clock(r.at))}</span><span>${esc([cap(r.svc), r.op].filter(Boolean).join(': '))}${r.error ? `: ${esc(r.error)}` : ''}${r.text ? `: ${esc(r.text)}` : ''}${r.steps ? ` <span class="faint">[${esc(r.steps.join(', '))}]</span>` : ''}</span><span class="ms">${r.ms != null ? secs(r.ms) : ''}</span></li>`).join('')}</ol>` : ''}
    <h2>Occurrences${p.count > p.times.length ? ` <span class="num">latest ${p.times.length}</span>` : ''}</h2>
    <table><thead><tr><th>When</th><th>Who</th><th>Screen</th><th class="hide-s">Page build</th><th class="r hide-s">Ref</th></tr></thead><tbody>${few(times)}</tbody></table>${moreOf(times)}
    <h2>Notes</h2><textarea id="notes" aria-label="Notes">${esc(p.notes || '')}</textarea>
    <details id="rep"><summary>Report</summary><pre class="bundle" id="bundle">${esc(p.bundle || '')}</pre></details>`;
  $('notes').addEventListener('change', async (e) => { try { await api(`/api/admin/tickets/${p.n}`, { notes: e.target.value }); say('Saved'); } catch (err) { say(err.message); } });
  $('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('bundle').textContent); say('Copied'); } catch { $('rep').open = true; say('Couldn’t copy. Select the report’s text'); } });
}
async function setState(st) {
  if (!sel) return;
  try { await api(`/api/admin/tickets/${sel}`, { state: st }); } catch (err) { return say(err.message); }
  say(`#${sel} ${st === 'open' ? 'reopened' : st}`);
  problems();
}
function move(d) { const l = shown(), i = l.findIndex(p => holds(p, sel)), n = l[Math.max(0, Math.min(l.length - 1, i + d))]; if (n && n.n !== sel) { sel = n.n; draw(); const el = document.querySelector('.t[aria-selected="true"]'); if (el) el.scrollIntoView({ block: 'nearest' }); } }
$('rows').addEventListener('click', (e) => { const t = e.target.closest('.t'); if (t) { sel = Number(t.dataset.n); draw(); } });
$('detail').addEventListener('click', (e) => { const b = e.target.closest('[data-set]'); if (b) setState(b.dataset.set); const k = e.target.closest('[data-pick]'); if (k) { sel = Number(k.dataset.pick); draw(); } });
document.querySelector('.chips').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { if (b.dataset.f === 'span' && filter === 'span') period = 'week'; filter = b.dataset.f; sel = 0; draw(); } });
$('find').addEventListener('input', (e) => { q = plain(e.target.value.trim()); draw(); });
// Keys: J and K (or the arrows) move, F fixed, I ignore, / find.
document.addEventListener('keydown', (e) => {
  if (view !== 'problems' || $('ask').open || e.ctrlKey || e.metaKey || e.altKey) return;
  const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
  if (e.key === 'Escape' && typing) { e.target.blur(); return; }
  if (typing) return;
  const k = e.key.toLowerCase();
  if (k === 'j' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
  else if (k === 'k' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
  else if (k === 'f') setState('fixed');
  else if (k === 'i') setState('ignored');
  else if (e.key === '/') { e.preventDefault(); $('find').focus(); }
});

// ---- Speed --------------------------------------------------------------------------------------------------------
// How long things take to start: the slow ones in the open (over their target, one in ten far over it, or slower this week
// than this server's own 30 days), the rest folded. What opens ahead by itself (lib/warm.js) keeps nobody waiting: apart.
let spDays = 30, spData = null;
const ahead = (r) => r.svc === 'warm' || r.start === 'warm-up';
const expectOf = (r) => ahead(r) ? Infinity : /first picture|first sound|^video start$/.test(r.op) ? 2000 : r.op === 'game start' ? 15000 : r.start === 'warm' || r.start === 'parked' ? 1000 : /^(open|start|catalogue|player ready)$/.test(r.op) ? 10000 : 2000;
// Which group a row is in, and which of its figures put it there.
function judge(r, withWeek) {
  const w = withWeek && r.week && r.week.n >= 5 ? r.week.typical : null, up = w != null && w > r.typical * 1.3 && w - r.typical > 200, down = w != null && w < r.typical * 0.75 && r.typical - w > 100;
  const j = { week: up || down ? `${up ? '▲' : '▼'} ${Math.round(Math.abs(w / Math.max(50, r.typical) - 1) * 100)}%` : '', up, typical: r.typical > r.expect, most: r.most > r.expect * 2 };
  return { ...j, g: ahead(r) ? 'back' : r.times <= 5 ? 'few' : up || j.typical || j.most ? 'look' : 'fine' };
}
const msText = (v) => v < 10 ? '<10 ms' : secs(v);
const stepOf = (r) => r.svc === 'browser' && r.op === 'start' ? ['Browser', 'Start'] : r.svc === 'warm' ? [svcName(r.op), 'Open ahead'] : [svcName(r.svc), OPS[r.op] || cap(r.op)];
async function speed() {
  const el = $('speed-in');
  try { spData = await api(`/api/admin/speed?days=${spDays}&tz=${TZ}`); } catch (err) { return fail(el, err); }
  NAMES = spData.names || NAMES;
  drawSpeed();
}
const speedRows = () => spData.list.map(r => ({ ...r, expect: expectOf(r) })).sort((a, b) => b.typical - a.typical);
function drawSpeed() {
  const el = $('speed-in'), d = spData, week = d.days === 30, t = d.tiles, s = t.slow, slow = d.requests;
  const rows = speedRows().map((r, i) => ({ r, i, j: judge(r, week) })), of = (g) => rows.filter(x => x.j.g === g);
  const tile = (label, v, more) => `<div class="tile"><div class="l">${label}</div><div class="v"><span${more ? ` title="${esc(more)}"` : ''}>${v}</span></div><div class="tk"></div></div>`;
  const table = (a) => `<table class="speedt"><thead><tr><th>Service</th><th>Step</th><th class="r">Typical</th><th class="r hide-s">Target</th><th class="r hide-s">Slowest 10%</th>${week ? '<th class="r">This week</th>' : ''}<th class="r hide-s">Count</th></tr></thead><tbody>${a.map(({ r, i, j }) => { const [svc, step] = stepOf(r);
    return `<tr class="row" tabindex="0" data-i="${i}"><td><b>${esc(svc)}</b></td><td class="muted">${esc(step)}${STARTED[r.start] ? `, ${STARTED[r.start]}` : ''}</td><td class="r ${j.typical ? 'am' : ''}"><b>${msText(r.typical)}</b></td><td class="r faint hide-s">${r.expect < Infinity ? secs(r.expect) : none}</td><td class="r hide-s ${j.most ? 'am' : 'muted'}">${msText(r.most)}</td>${week ? `<td class="r ${j.up ? 'am' : 'up'}">${j.week || none}</td>` : ''}<td class="r faint hide-s">${r.times.toLocaleString()}</td></tr>`; }).join('')}</tbody></table>`;
  const folded = (title, n, html) => n ? `<details><summary><b>${title}</b> ${n}</summary>${html}</details>` : '';
  el.innerHTML = `<div class="top"><h1>Speed</h1><span class="grow"></span><div class="chips" role="group" aria-label="Range">${[7, 30].map(n => `<button data-sd="${n}" aria-pressed="${n === d.days}">${n} days</button>`).join('')}</div></div>
    <div class="tiles three" id="sp-t">${tile('First picture', t.first ? secs(t.first.typical) : '–', t.first ? `90% under ${secs(t.first.most)}` : '')}${tile('Service opening, cold', t.cold ? secs(t.cold.typical) : '–', t.cold ? `90% under ${secs(t.cold.most)}` : '')}${tile('Requests over 3 s', s.n ? `${(s.share * 100).toFixed(1)}%` : '–', s.n ? `${s.slow.toLocaleString()} of ${s.n.toLocaleString()}` : '')}</div>
    ${!rows.length ? '<h2>Starts</h2><p class="muted">Nothing timed yet</p>' : `<h2>Slow <span class="num">${of('look').length}</span></h2>${of('look').length ? table(of('look')) : '<p class="muted"><span class="dot"></span>All on target</p>'}`}
    <div class="folds">${folded('On target', of('fine').length, table(of('fine')))}${folded('Too few to judge', of('few').length, table(of('few')))}${folded('Background', of('back').length, table(of('back')))}
    ${folded('Slow requests', slow.length, `<table><thead><tr><th>Service</th><th>Request</th><th class="r">Count</th><th class="r">Over 3 s</th><th class="r">Failed</th><th class="r">Longest</th><th class="r">People</th></tr></thead><tbody>${slow.map(r => `<tr><td><b>${esc(svcName(r.svc))}</b></td><td class="muted">${asked(r.op)}</td><td class="r">${r.n.toLocaleString()}</td><td class="r ${r.n > 5 && r.slow / r.n >= 0.25 ? 'am' : ''}">${r.slow.toLocaleString()}</td><td class="r">${r.failed || '<span class="faint">0</span>'}</td><td class="r">${secs(r.max)}</td><td class="r muted">${r.people}</td></tr>`).join('')}</tbody></table>`)}</div>`;
  redraw = speedCharts;
  redraw();
}
function speedCharts() {
  const d = spData, days = d.daily.days.map(dayDate), k = $('speed-in').querySelectorAll('#sp-t .tk'), title = (i) => wmd(days[i]);
  line(k[0], { values: d.daily.first, fmt: secs, name: 'typical', title, zero: false, label: 'First picture, typical each day' });
  line(k[1], { values: d.daily.cold, fmt: secs, name: 'typical', title, zero: false, label: 'Service opening, typical each day' });
  line(k[2], { values: d.daily.slow, fmt: (v) => plural(v, 'request'), name: 'over 3 s', title, color: COLORS.warn, label: 'Requests over 3 s each day', note: fullNote(d.daily.full) });
}
// A row's other figures on hover or focus: the slowest, this week, and its steps.
function speedTip(tr, cx, cy) {
  const r = speedRows()[Number(tr.dataset.i)]; if (!r) return;
  showTip(cx, cy, stepOf(r).join(', '), [{ value: msText(r.slowest), label: 'slowest' }, ...(spData.days === 30 && r.week ? [{ value: msText(r.week.typical), label: `this week, ×${r.week.n}` }] : []), ...r.steps.map(s => ({ value: secs(s.typical), label: s.name }))]);
}
$('speed-in').addEventListener('click', (e) => { const b = e.target.closest('[data-sd]'); if (b) { spDays = Number(b.dataset.sd); speed(); } });
$('speed-in').addEventListener('pointermove', (e) => { const tr = e.target.closest('tr.row'); if (tr) speedTip(tr, e.clientX, e.clientY); });
$('speed-in').addEventListener('pointerout', (e) => { const tr = e.target.closest('tr.row'); if (tr && !tr.contains(e.relatedTarget)) hideTip(); });
$('speed-in').addEventListener('focusin', (e) => { const tr = e.target.closest('tr.row'); if (tr) { const b = tr.getBoundingClientRect(); speedTip(tr, b.left + Math.min(420, b.width / 2), b.top + 4); } });
$('speed-in').addEventListener('focusout', (e) => { if (e.target.closest('tr.row')) hideTip(); });

// ---- People -------------------------------------------------------------------------------------------------------
async function people(who) {
  const el = $('people-in');
  try { last = await api(`/api/admin/today?tz=${TZ}`); } catch (err) { return fail(el, err); }
  if (view !== 'people') return;
  status(last.status);
  if (!last.people.some(p => p.who === who)) who = last.people[0].who;
  history.replaceState(null, '', `#people/${who}`);
  el.innerHTML = `<div class="split"><div class="list"><div class="top"><h1>People</h1></div><table class="pick"><thead><tr><th>Person</th><th>Last here</th><th class="r" title="30 days">Watched</th><th class="r hide-s" title="This month">Data</th><th class="r">Open problems</th></tr></thead><tbody>${last.people.map(p => `<tr class="clk" data-who="${esc(p.who)}" aria-selected="${p.who === who}"><td><button class="plain"><b>${esc(p.name)}</b></button></td>
    <td class="nowrap">${p.connected ? '<span class="dot"></span>Now' : p.seen ? `<span class="muted">${esc(when(p.seen))}</span>` : none}</td><td class="r nowrap">${p.watched ? mins(p.watched) : none}</td><td class="r nowrap hide-s">${p.month ? size(p.month) : none}</td><td class="r">${p.problems ? `<b class="dn">${p.problems}</b>` : '<span class="faint">0</span>'}</td></tr>`).join('')}</tbody></table></div><div class="detail" id="person"></div></div>`;
  let p;
  try { p = await api(`/api/admin/person?who=${encodeURIComponent(who)}`); } catch (err) { return $('person') && fail($('person'), err); }
  if (!$('person') || !location.hash.endsWith(`/${who}`)) return; // (another was picked meanwhile)
  const screens = p.vehicles.map(v => `<tr><td class="nowrap"><span class="dot ${v.online ? '' : 'off'}"></span>${screenOf(v)}</td><td class="muted nowrap" title="${esc(sizeText(v.screen))}">${esc(pixels(v).replace('×', ' × '))}</td><td class="muted">${esc(v.browser)}</td><td class="r muted nowrap">${v.online ? 'Now' : esc(when(v.seen))}</td></tr>`);
  const probs = p.tickets.map(t => `<tr class="clk" data-open="${t.n}"><td><button class="plain"><b>${esc(t.title)}</b></button></td><td class="muted nowrap">${esc(svcName(t.svc))}</td><td class="nowrap"><span class="dot ${t.state === 'open' ? 'bad' : t.state === 'fixed' ? '' : 'off'}"></span>${cap(t.state)}</td><td class="r muted nowrap">×${t.count}</td><td class="r muted nowrap">${esc(when(t.last))}</td></tr>`);
  $('person').innerHTML = `<div class="top"><h1>${esc(p.name)}</h1></div>
    <h2>Screens</h2>${screens.length ? `<table><thead><tr><th>Screen</th><th>Size</th><th>Browser</th><th class="r">Last here</th></tr></thead><tbody>${few(screens)}</tbody></table>${moreOf(screens)}` : '<p class="muted">None</p>'}
    <h2>Problems</h2>${probs.length ? `<table><tbody>${few(probs)}</tbody></table>${moreOf(probs)}` : '<p class="muted">None</p>'}
    <div class="folds">${p.requests.length ? `<details><summary><b>Slow requests</b> ${p.requests.length}</summary><table><thead><tr><th>Service</th><th>Request</th><th class="r">Count</th><th class="r">Over 3 s</th><th class="r">Failed</th><th class="r">Longest</th></tr></thead><tbody>${p.requests.map(r => `<tr><td>${esc(svcName(r.svc))}</td><td class="muted">${asked(r.op)}</td><td class="r">${r.n}</td><td class="r">${r.slow}</td><td class="r">${r.failed}</td><td class="r">${secs(r.max)}</td></tr>`).join('')}</tbody></table></details>` : ''}
    ${p.refusals.length ? `<details><summary><b>Refused</b> ${p.refusals.length}</summary><table><tbody>${p.refusals.map(r => `<tr><td>${asked(r.op)}</td><td class="r muted">×${r.n}</td><td class="r muted">${esc(when(r.last))}</td></tr>`).join('')}</tbody></table></details>` : ''}</div>`;
}

// ---- Server -------------------------------------------------------------------------------------------------------
// Each build over its first three days (or until the next began); a figure clearly worse than the build before's is amber.
function buildRows(list) {
  const rate = (b) => b.fails == null ? null : b.span >= 864e5 ? b.fails / (b.span / 864e5) : null;
  return list.map((b, i) => {
    const p = list[i + 1], r = rate(b), pr = p ? rate(p) : null, was = (t) => p && t ? ` title="Before: ${esc(t)}"` : '';
    const worse = [r != null && r > 0 && pr != null && r > pr * 1.5 && r - pr >= 1, b.smooth != null && p && p.smooth != null && b.judged >= 5 && p.smooth - b.smooth >= 0.05, b.first != null && p && p.first != null && b.first > p.first * 1.3 && b.first - p.first > 200];
    return `<tr><td title="${esc(b.version || '')}">${buildLink(b.build)}</td><td class="muted nowrap hide-s">${esc(sameDay(b.at, Date.now()) ? clock(b.at) : `${date(b.at)}, ${clock(b.at)}`)}</td><td class="r nowrap">${b.until ? esc(span((b.until - b.at) / 1000)) : 'Now'}</td>
      <td class="r ${worse[0] ? 'am' : ''}"${was(pr == null ? '' : pr.toFixed(1))}>${b.fails == null ? none : r == null ? b.fails : r.toFixed(1)}</td><td class="r ${worse[1] ? 'am' : ''}"${was(p && p.smooth != null ? pct(p.smooth) : '')}>${b.smooth == null ? none : pct(b.smooth)}</td><td class="r nowrap ${worse[2] ? 'am' : ''}"${was(p && p.first != null ? secs(p.first) : '')}>${b.first == null ? none : secs(b.first)}</td></tr>`;
  });
}
// How it is connected is a guess from its addresses (lib/games/ps.js network()).
const NET_MODES = { host: 'Host', bridge: 'Docker bridge', container: 'Own network', plain: 'No container' };
// The hidden browsers' memory over 7 days (lib/browsermem.js, a sample a minute): each service's usual while in use and idle, and its peak.
function browserMemPart(m) {
  if (!m || !m.services.length) return '<p class="muted">Nothing measured yet</p>';
  const cell = (f) => `<td class="r">${f ? f.typical : none}</td>`;
  return `<table><thead><tr><th>Service</th><th class="r">In use</th><th class="r">Idle</th><th class="r">Peak</th></tr></thead><tbody>${m.services.map(x => { const s = x.states; return `<tr><td>${esc(svcName(x.svc))}</td>${cell(s.using)}${cell(s.idle || s.away)}<td class="r">${Math.max(...Object.values(s).filter(Boolean).map(f => f.max))}</td></tr>`; }).join('')}</tbody></table>`;
}
const ENC = { libx264: 'CPU', h264_qsv: 'Intel QSV', h264_vaapi: 'Intel/AMD (VAAPI)', h264_nvenc: 'Nvidia' };
async function server() {
  const el = $('server-in');
  let d;
  try { d = await api('/api/admin/server'); } catch (err) { return fail(el, err); }
  repo = d.repo || repo;
  const bad = d.checks.filter(c => !c.ok), up = d.update || {}, n = d.network, m = d.browserMemory, builds = buildRows(d.builds);
  const checks = (a) => `<table><tbody>${a.map(c => `<tr><td><span class="dot ${c.ok ? '' : 'bad'}"></span>${esc(c.name)}</td><td class="muted">${esc(c.ok ? c.detail : [c.detail, c.fix].filter(Boolean).join('. '))}</td></tr>`).join('')}</tbody></table>`;
  const kv = (title, rows) => `<div><h2>${title}</h2><dl class="kv">${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></div>`;
  const home = n ? n.nets.filter(x => !/inner network/.test(x.from)) : [];
  el.innerHTML = `<div class="top"><h1>Server</h1><span class="muted" title="${esc(full(d.at))}"><span class="dot ${bad.length ? 'bad' : ''}"></span>${bad.length ? `${plural(bad.length, 'check')} failed` : 'All checks passed'}</span></div>
    ${bad.length ? checks(bad) : ''}
    <div class="cols three">${kv('System', [['Version', `${versionLink(d.version)} ${buildLink(d.build)}`], ...(up.available ? [['Update', `<span class="am">Ready</span> ${buildLink(up.latest)}`]] : []), ['Up', span(d.upSecs)], ['Memory', `<span title="TesFlix ${d.memoryMb} MB, browsers ${d.browsersMemMb || 0} MB">${gbOf(d.memoryMb + (d.browsersMemMb || 0))}</span>`],
      ['Browsers', `<span title="${d.browsersEach} a person">${d.browsers} of ${d.browsersMax}</span>`], ['Browser profiles', gbOf(d.browserDiskMb)], ['User', `<span class="mono">${esc(d.runsAs || '–')}</span>`], ['Node', esc(String(d.node).replace(/^v/, ''))]])}
    <div><h2>Encoders</h2><dl class="kv" id="sv-enc"><div><dt>Testing…</dt><dd></dd></div></dl></div>
    ${n ? kv('Network', [['Type', esc(NET_MODES[n.mode] || '–')], ['Address', `<span class="mono">${esc(n.own.join(', ') || '–')}</span>`], ['Home network', home.length ? home.map(x => `<span class="mono" title="From ${esc(x.from)}">${esc(x.net)}</span>`).join('<br>') : '<span title="Set PS_SCAN on the container">Not found</span>'], ['Report', '<button class="link" id="net-copy">Copy</button>']]) : ''}</div>
    <div class="cols"><div><h2>Builds</h2><table><thead><tr><th>Build</th><th class="hide-s">Started</th><th class="r">Ran</th><th class="r">Failures/day</th><th class="r">Smooth</th><th class="r">First picture</th></tr></thead><tbody>${few(builds)}</tbody></table>${moreOf(builds)}</div>
    <div><div class="hrow"><h2>Browser memory</h2><span class="sub"${m ? ` title="Limit ${gbOf(m.allowMb)}"` : ''}>MB, 7 days</span></div>${browserMemPart(m)}</div></div>
    <div class="folds"><details><summary><b>Checks</b> ${d.checks.length}</summary>${checks(d.checks)}</details>${d.startup.length ? `<details><summary><b>Startup log</b></summary><pre class="bundle">${esc(d.startup.join('\n'))}</pre></details>` : ''}</div>`;
  if ($('net-copy')) $('net-copy').onclick = async () => { try { await navigator.clipboard.writeText(`TesFlix ${d.version} (${d.build}). ${n.line}`); say('Copied'); } catch { say('Couldn’t copy'); } };
  const into = (html) => { if ($('sv-enc')) $('sv-enc').innerHTML = html; };
  api('/api/diag/encoders').then(t => into(t.list.map(x => ({ x, used: x.name === t.inUse })).sort((a, b) => b.used - a.used || b.x.ok - a.x.ok).map(({ x, used }) => `<div><dt>${esc(ENC[x.name] || x.name)}</dt><dd title="${esc(x.ok ? `${(x.ms / 1000).toFixed(1)} s test` : !t.gpu && /qsv|vaapi/.test(x.name) ? 'The GPU isn’t passed to the container (/dev/dri)' : x.why || '')}">${used ? `<span class="dot ${x.ok ? '' : 'bad'}"></span>${x.ok ? 'In use' : 'In use, failing'}` : x.ok ? 'Available' : '<span class="faint">Unavailable</span>'}</dd></div>`).join(''))).catch(err => into(`<div><dt>${esc(err.message)}</dt><dd></dd></div>`));
}

// ---- Sessions -----------------------------------------------------------------------------------------------------
// Each video, sitting of music and game: one row that opens to what happened along it. Only what was recorded is
// shown: a row with no timeline has no strip, and a game's record doesn't say which vehicle.
const sOpen = new Map(); // (the visits opened or closed by hand, by id: lib/visits.js)
let sData = null, sKind = 'all', sRough = false, sWho = 'all';
const mins = (s) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : s >= 60 ? `${m} min` : `${s || 0} s`; };
const SEG = { wait: 'Starting', ok: 'Playing', low: 'Playing at a lower picture', stall: 'Stalled', pause: 'Paused', error: 'Stopped by an error', end: 'After its end', asleep: 'Page asleep', gap: 'Not recorded', lag: 'Slow to respond', slow: 'Pictures lost' };
const SEG_ORDER = Object.keys(SEG);
// The filters are the server's (lib/sessions.js view): the counts beside them and the line under them follow all three.
async function sessions() {
  const el = $('sessions-in');
  try { sData = await api(`/api/admin/sessions?who=${encodeURIComponent(sWho)}&kind=${sKind}&rough=${sRough ? 1 : 0}&tz=${TZ}`); } catch (err) { return fail(el, err); }
  drawSessions();
}
// A row's phrases ("Rough: 6.5% dropped; 1 stall, 10 s", the vehicle's parts) break only between them; the dot stays with the first.
const phrases = (list, sep, dot) => list.filter(Boolean).map((p, i) => `<span class="nowrap">${!i && dot != null ? `<span class="dot ${dot}"></span>` : ''}${esc(p)}</span>`).join(sep);
const wentHtml = (x) => phrases(String(x.went || '').replace(/^Rough: /, '').split('; '), '; ', x.v === 'good' ? '' : x.v);
// A session's bar (lib/sessions.js segments: [kind, seconds] in order): each stretch at its place in time, with ticks under
// it, the key, and above it whose it was, on which screen, and how much of it played. Each stretch says what it was, from
// when to when, on hover, tap or focus (the tip: tipAt).
const clockS = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }).toLowerCase();
const TICKS = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];
function bar(x) {
  const total = x.segs.reduce((n, [, v]) => n + v, 0) || 1, short = total < 600, ck = short ? clockS : clock;
  let from = 0;
  const parts = x.segs.map(([k, n]) => { const p = { k, from, n }; from += n; return p; });
  const step = TICKS.find(t => total / t <= 6) || 7200, unit = (t) => t >= 3600 ? `${t / 3600} h` : t >= 60 ? `${t / 60} min` : `${t} s`, ticks = [];
  for (let t = step; t < total; t += step) if (t / total > 0.1 && t / total < 0.84) ticks.push(`<span data-x="${(t / total * 100).toFixed(3)}">${unit(t)}</span>`);
  return `<div class="tl-bar" role="list" aria-label="The session from start to end" data-at="${x.at}" data-short="${short ? 1 : 0}">${parts.map(p => `<i role="listitem" tabindex="0" class="${p.k}" data-from="${p.from}" data-n="${p.n}" data-total="${total}"
      aria-label="${esc(`${SEG[p.k] || p.k}, ${ck(x.at + p.from * 1000)} to ${ck(x.at + (p.from + p.n) * 1000)}, ${mins(p.n)}`)}"></i>`).join('')}${parts.filter(p => p.k === 'error').map(p => `<b data-x="${(p.from / total * 100).toFixed(3)}"></b>`).join('')}</div>
    <div class="tl-ticks" aria-hidden="true"><span class="first" data-x="0">${esc(ck(x.at))}</span>${ticks.join('')}<span class="last" data-x="100">${x.going ? 'now' : esc(ck(x.at + total * 1000))}</span></div>
    <div class="tl-key">${[...new Set(x.segs.map(s => s[0]))].sort((a, b) => SEG_ORDER.indexOf(a) - SEG_ORDER.indexOf(b)).map(k => `<span><i class="${k}"></i>${esc((SEG[k] || k).toLowerCase())}</span>`).join('')}${parts.some(p => p.k === 'error') ? '<span><span class="x">×</span>the error</span>' : ''}</div>`;
}
// Each stretch placed (no inline styles: the page's content policy allows none), 2 px apart and never under 3 px.
const placeBars = (root) => {
  root.querySelectorAll('.tl-bar i').forEach(e => { const f = +e.dataset.from, n = +e.dataset.n, t = +e.dataset.total; e.style.left = `${(f / t * 100).toFixed(4)}%`; e.style.width = `max(3px, calc(${(n / t * 100).toFixed(4)}% - 2px))`; });
  root.querySelectorAll('.tl-bar b, .tl-ticks span').forEach(e => { e.style.left = `${e.dataset.x}%`; });
};
// The line above the bar: how much of it played (playing, at any picture). Whose it was and what is in the row above.
const whose = (x) => x.segs.length ? `<p class="tl-who"><span>Played <b>${mins(x.secs)}</b>, open ${mins(x.open ?? x.secs)}</span></p>` : '';
// A game's delay: how much, and where it comes from (lib/sessions.js gameDelay).
const delayHtml = (d) => `<div class="gd"><div class="gd-h"><b>Delay ${d.usual} ms</b> usually<span class="muted">, ${d.worst} ms at worst${d.unmeasured ? `; ${esc(d.unmeasured)} not measured` : ''}</span></div>
          <div class="gd-bar" aria-hidden="true">${d.parts.map((p, i) => `<i class="p${i + 3 - d.parts.length}" data-w="${d.usual ? p[1] / d.usual * 100 : 0}"></i>`).join('')}</div>
          <div class="tl-key">${d.parts.map((p, i) => `<span><i class="p${i + 3 - d.parts.length}"></i>${esc(p[0])} <b>${p[1]} ms</b></span>`).join('')}</div></div>`;
// What a session opens to: whose it was, its bar, its facts, and Copy report. `k` names it for Copy report: a row's number, or row.part.
function sessionDetails(x, k) {
  return `${whose(x)}${x.segs.length ? bar(x) : x.kind === 'video' ? '<p class="faint">No record</p>' : ''}
        ${x.delay ? delayHtml(x.delay) : ''}<dl class="facts">${x.facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
        <div class="acts"><button class="btn" data-copys="${k}">Copy report</button>${x.file ? `<a class="btn" href="/api/games/telemetry/${encodeURIComponent(x.file)}" target="_blank" rel="noopener">Full record</a>` : ''}${x.ticket ? `<button class="btn" data-open="${x.ticket}">Open #${x.ticket}</button>` : ''}</div>`;
}
// The tip: what a stretch of a bar was. One for the page, by the pointer or the focused stretch.
function tipAt(e) {
  const tip = $('tip'), seg = e.target.closest && e.target.closest('.tl-bar i');
  if (!seg) { tip.hidden = true; return; }
  const b = seg.parentElement, at = Number(b.dataset.at), ck = b.dataset.short === '1' ? clockS : clock, f = +seg.dataset.from, n = +seg.dataset.n;
  tip.innerHTML = `${esc(SEG[seg.classList[0]] || '')} <span>${esc(ck(at + f * 1000))} to ${esc(ck(at + (f + n) * 1000))}, ${esc(mins(n))}</span>`;
  tip.hidden = false;
  const r = seg.getBoundingClientRect(), x = e.type === 'focusin' || e.clientX == null ? r.left + r.width / 2 : e.clientX;
  tip.style.left = `${Math.min(innerWidth - tip.offsetWidth - 8, Math.max(8, x - tip.offsetWidth / 2))}px`; tip.style.top = `${r.top - 34}px`;
}
for (const ev of ['pointermove', 'pointerdown', 'focusin']) document.addEventListener(ev, tipAt);
document.addEventListener('scroll', () => { $('tip').hidden = true; }, true);
function drawSessions() {
  const el = $('sessions-in'), d = sData, list = d.list, n = d.counts, who = d.people;
  const chip = (attr, v, label, on, c) => `<button data-${attr}="${esc(v)}" aria-pressed="${on}">${esc(label)}${c == null ? '' : `<i>${c}</i>`}</button>`;
  // From when to when: "7:01 to 7:46 pm" (today); one still going, "to now".
  const til = (x, on) => { const a = clock(x.at), b = clock(x.end), half = / [ap]m$/; return `${[dayOf(x.at).replace(/^(\w+day), /, '')].filter(Boolean).map(d => `${d} `).join('')}${on ? `${a} to now` : a === b && sameDay(x.at, x.end) ? a : `${sameDay(x.at, x.end) && (a.match(half) || [1])[0] === (b.match(half) || [2])[0] ? a.replace(half, '') : a} to ${sameDay(x.at, x.end) ? '' : `${date(x.end)} `}${b}`}`; };
  // The visits, each over what was played in it; what was played before visits were recorded is a row of its own.
  const visits = d.visits || [], held = new Set(visits.map(v => v.id)), isOpen = (v) => sOpen.get(v.id) ?? (sRough || sKind !== 'all');
  const KINDS = { video: 'video', music: 'sitting of music', game: 'game' };
  const visitRow = (v) => `
      <tr class="clk vis" data-visit="${esc(v.id)}"><td class="nowrap">${esc(til(v, v.here))}</td><td class="nowrap"><b>${esc(v.name)}</b></td>
        <td class="what"><div class="wt">${v.n ? `<button class="vis-b" data-vis="${esc(v.id)}" aria-expanded="${isOpen(v)}">${esc(Object.keys(KINDS).filter(k => v.kinds[k]).map(k => plural(v.kinds[k], KINDS[k], k === 'music' ? 'sittings of music' : undefined)).join(', '))}</button><span class="muted">played ${mins(v.secs)}</span>` : '<span class="faint">Nothing played</span>'}</div></td><td class="muted nowrap">${screenOf(v.vehicle)}</td>
        <td class="r nowrap">${v.here ? `<span class="live" title="Here now">${mins(Math.round((v.end - v.at) / 1000))}</span>` : mins(Math.round((v.end - v.at) / 1000))}</td><td></td><td class="went">${v.rough ? `<span class="nowrap"><span class="dot warn"></span>${v.rough} of ${v.n} rough</span>` : v.n > v.unk ? '<span class="nowrap"><span class="dot"></span>Smooth</span>' : ''}</td><td class="r"><button class="link tl-b" data-tl="${esc(v.id)}" aria-expanded="${tlOpen === v.id}">Timeline</button></td></tr>
      <tr class="exp" data-tlrow="${esc(v.id)}"${tlOpen === v.id ? '' : ' hidden'}><td colspan="8"><div class="tline"></div></td></tr>`;
  // (one that went on in a later visit is a row in each: when and how long it played in that one)
  const row = (x, i, v) => {
    const n = v ? x.visits.findIndex(p => p.id === v.id) : 0, k = n > 0 ? `${i}-${n}` : i, many = v && x.visits.length > 1, t = many ? x.visits[n] : x, on = x.going && (!many || n === x.visits.length - 1);
    return `
      <tr class="clk${v ? ' in' : ''}" data-x="${k}"${v ? ` data-in="${esc(v.id)}"${isOpen(v) ? '' : ' hidden'}` : ''}><td class="muted nowrap">${esc(til(t, on))}</td><td class="nowrap">${v ? '' : (x.name ? `<b>${esc(x.name)}</b>` : none)}</td>
        <td class="what"${v ? ' colspan="2"' : ''} title="${esc([x.what, x.svc].filter(Boolean).join(' · '))}"><div class="wt">${x.what ? `<b>${esc(x.what)}</b>` : ''}<span class="muted">${esc(x.svc)}</span></div></td>${v ? '' : `<td class="muted nowrap">${screenOf(x.vehicle)}</td>`}
        <td class="r nowrap">${on ? `<span class="live" title="Playing now">${mins(t.secs)}</span>` : mins(t.secs)}${x.starts ? ` <span class="faint">×${x.starts}</span>` : ''}</td><td class="r nowrap">${x.wait == null || n > 0 ? '' : `${(x.wait / 1000).toFixed(1)} s`}</td>
        <td class="went">${wentHtml(x)}${x.ticket ? ` <button class="link" data-open="${x.ticket}">#${x.ticket}</button>` : ''}</td><td></td></tr>
      <tr class="exp" id="sx-${k}"${v ? ` data-in="${esc(v.id)}"` : ''} hidden><td colspan="8"><div class="sx">
        ${x.parts ? `<div class="starts">${x.parts.map((p, j) => `<div class="start"><button class="srow" data-part="${k}.${j}" aria-expanded="false"><span class="nowrap">${esc(til(p, p.going))}</span><span class="nowrap">${mins(p.secs)}</span><span>${wentHtml(p)}</span></button>
          <div class="sdet" id="sp-${k}-${j}" hidden>${sessionDetails(p, `${k}.${j}`)}</div></div>`).join('')}</div>` : sessionDetails(x, k)}</div></td></tr>`;
  };
  el.innerHTML = `<div class="top"><h1>Sessions</h1>
      <div class="chips" role="group" aria-label="Kind">${[['all', 'All'], ['video', 'Video'], ['music', 'Music'], ['game', 'Games']].map(([k, l]) => chip('sk', k, l, k === sKind, n[k])).join('')}</div>
      <div class="chips">${chip('rough', '1', 'Rough', sRough, n.rough)}</div>
      ${who.length > 1 ? `<div class="chips" role="group" aria-label="Person">${chip('sw', 'all', 'Everyone', sWho === 'all')}${who.map(([w, nm]) => chip('sw', w, nm, w === sWho)).join('')}</div>` : ''}
      ${d.since && d.charts ? `<span class="grow"></span><div class="chips range" role="group" aria-label="Range">${[7, 30].map(n => chip('sr', n, `${n} days`, n === sRange)).join('')}</div>` : ''}
    </div>${d.since || visits.length ? '' : '<p class="muted">Nothing played yet</p>'}
    ${d.since && d.charts ? sessionChartsHtml(d.charts) : ''}
    ${d.since || visits.length ? `<div class="over"><table class="sess"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Screen</th><th class="r">Length</th><th class="r">Start</th><th title="Rough: over 1% of pictures dropped, a stall over 2 s, a reconnect or an error">Result</th><th></th></tr></thead><tbody>${[...visits.map(v => ({ at: v.at, html: () => visitRow(v) + list.map((x, i) => (x.visits.some(p => p.id === v.id) ? row(x, i, v) : '')).reverse().join('') })), ...list.map((x, i) => (x.visits.some(p => held.has(p.id)) ? null : { at: x.at, html: () => row(x, i) })).filter(Boolean)].sort((a, b) => b.at - a.at).map(r => r.html()).join('') || '<tr><td colspan="8" class="muted">No match</td></tr>'}</tbody></table></div>` : ''}`;
  placeBars(el); widths(el);
  el._list = list;
  if (tlOpen) timeline().then(() => { if (!tlData && !el.querySelector(`tr[data-tlrow="${CSS.escape(tlOpen)}"]`)) say('Listed after its first minute'); });
  if (d.since && d.charts) { redraw = () => sessionCharts(d.charts); redraw(); widths(el); }
}
// Watched a day by kind, the hours of the week, and how video went on each kind of screen: everyone together, over the picked days.
let sRange = 30;
const KINDS_W = [['video', 'Video'], ['music', 'Music'], ['game', 'Games']];
function sessionChartsHtml(c) {
  const v = c.vehicles[sRange] || [], sum = (a) => a.reduce((x, y) => x + (y || 0), 0), judged = sum(v.map(x => x.judged)), all = sum(KINDS_W.map(([k]) => sum(c.watched[k].slice(-sRange)))), kinds = KINDS_W.filter(([k]) => sum(c.watched[k].slice(-sRange)));
  return `<div class="cols three"><div><div class="hrow"><h2>Watched</h2><span class="key">${kinds.length > 1 ? kinds.map(([k, l]) => `<i class="sw-${k}"></i>${l}`).join(' ') : ''}</span><span class="grow"></span><b>${hrs(all)}</b></div><div id="ss-w"></div></div>
    <div><div class="hrow"><h2>By hour</h2><span class="grow"></span><span class="key">Less <i class="sw-none"></i>${RAMP.map((_, i) => `<i class="sw-r${i}"></i>`).join('')} More</span></div><div id="ss-h"></div></div>
    <div><div class="hrow"><h2>Smooth</h2><span class="grow"></span><b>${judged ? pct(sum(v.map(x => x.good)) / judged) : '–'}</b></div>${v.length ? `<table><thead><tr><th>Screen</th><th class="r">Smooth</th><th class="r">Start</th><th class="r">Sound gaps/h</th></tr></thead><tbody>${v.map(x => `<tr><td title="${plural(x.n, 'session')}">${esc(x.name === 'Not recorded' ? 'Unknown' : x.name.replace(/, main screen$/, '').replace(', joined screen', ', joined').replace(/^(Tesla or Linux|iPhone or iPad)/, kindOf))}</td>
      <td class="r ${x.smooth != null && x.smooth < 0.8 ? 'am' : ''}"${x.dropped == null ? '' : ` title="${x.dropped.toFixed(1)}% dropped"`}><b>${x.smooth == null ? '–' : pct(x.smooth)}</b></td><td class="r">${x.first == null ? none : secs(x.first)}</td><td class="r">${x.gaps == null ? none : x.gaps.toFixed(1)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No video</p>'}</div></div>`;
}
function sessionCharts(c) {
  const n = sRange, keys = c.days.slice(-n), before = c.games.kept >= 60 && c.games.since ? keyOf(c.games.since) : '';
  columns($('ss-w'), { days: keys.map(dayDate), height: 146, label: `Time watched each day by kind, ${n} days`, series: KINDS_W.map(([k, name]) => ({ name, color: COLORS[k], values: c.watched[k].slice(-n) })), fmt: (m, axis) => axis ? (m ? `${Math.round(m / 60)} h` : '0') : (m ? hm(m) : 'nothing'), total: 'in all', min: 120, scale: 60,
    note: (i) => before && keys[i] < before ? 'Games: only the newest 60 are kept' : '' });
  heat($('ss-h'), { grid: c.hours[n], name: 'watched', label: `Time watched by weekday and hour, ${n} days`, cell: 18 });
}
// A visit's Timeline (lib/actions.js): what was done on that screen, the first first. While the person is here it goes on.
let tlOpen = '', tlData = null, tlKind = 'all', tlTimer = 0;
const TL_KINDS = { all: () => true, play: (x) => x.tone, bad: (x) => x.tone === 'bad' || x.tone === 'warn' };
const tlText = (list, names) => list.map(x => `${clockS(x.at)}  ${x.text}${names && x.title ? ` (${x.title})` : ''}`).join('\n');
async function timeline(id = tlOpen) {
  clearTimeout(tlTimer);
  const row = id && $('sessions-in').querySelector(`tr[data-tlrow="${CSS.escape(id)}"]`); if (!row) return;
  let d;
  try { d = await api(`/api/admin/visit?id=${encodeURIComponent(id)}`); } catch (err) { row.querySelector('.tline').innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
  if (tlOpen !== id || !row.isConnected) return;
  const was = tlData; tlData = d; drawTimeline(row, !was || was.id !== id);
  if (!was) row.scrollIntoView({ block: 'nearest' });
  if (d.here && view === 'sessions') tlTimer = setTimeout(() => (document.hidden ? (tlTimer = setTimeout(timeline, 5000)) : timeline()), 5000);
}
function drawTimeline(row, fresh) {
  const d = tlData, box = row.querySelector('.tline'), old = box.querySelector('.tl-list'), foot = !old || old.scrollHeight - old.scrollTop - old.clientHeight < 30, top = old ? old.scrollTop : 0;
  const n = (k) => d.list.filter(TL_KINDS[k]).length, list = d.list.filter(TL_KINDS[tlKind]);
  const html = `<div class="tl-top"><div class="chips" role="group" aria-label="Show">${[['all', 'Everything'], ['play', 'Playback'], ['bad', 'Trouble']].map(([k, l]) => `<button data-tlk="${k}" aria-pressed="${k === tlKind}">${l}<i>${n(k)}</i></button>`).join('')}</div><span class="grow"></span><button class="btn" data-tlcopy>Copy timeline</button></div>
    ${list.length ? `<div class="tl-list" tabindex="0" role="log" aria-label="Timeline">${list.map(x => `<div><time>${esc(clockS(x.at))}</time><span class="${x.tone === 'bad' || x.tone === 'warn' ? 'hit' : ''}">${x.tone === 'bad' || x.tone === 'warn' ? `<span class="dot ${x.tone}"></span>` : ''}${esc(x.text)}${x.title ? ` <span class="muted">${esc(x.title)}</span>` : ''}${x.ticket ? ` <button class="link" data-open="${x.ticket}">#${x.ticket}</button>` : ''}</span></div>`).join('')}</div>` : `<p class="muted">${d.list.length ? 'None' : `Nothing recorded. Kept ${d.days} days`}</p>`}`;
  if (box._html === html) return;
  box._html = html; box.innerHTML = html;
  const l = box.querySelector('.tl-list'); if (l) l.scrollTop = d.here && (fresh || foot) ? l.scrollHeight : top;
}
function openTimeline(id) {
  const root = $('sessions-in'), shut = tlOpen === id;
  tlOpen = shut ? '' : id; tlData = null; tlKind = 'all'; clearTimeout(tlTimer);
  for (const r of root.querySelectorAll('tr[data-tlrow]')) r.hidden = r.dataset.tlrow !== tlOpen;
  for (const b of root.querySelectorAll('[data-tl]')) b.setAttribute('aria-expanded', String(b.dataset.tl === tlOpen));
  timeline();
}
// A visit's own sessions shown or put away (each keeps to its own row: what it opens to is put away with it).
function openVisit(tr) {
  const b = tr.querySelector('.vis-b'); if (!b) return;
  const on = b.getAttribute('aria-expanded') !== 'true';
  sOpen.set(tr.dataset.visit, on); b.setAttribute('aria-expanded', String(on));
  for (const x of $('sessions-in').querySelectorAll(`tr[data-in="${CSS.escape(tr.dataset.visit)}"]`)) x.hidden = !on || x.classList.contains('exp');
}
$('sessions-in').addEventListener('click', (e) => {
  const k = e.target.closest('[data-sk]'); if (k) { sKind = k.dataset.sk; sOpen.clear(); return sessions(); }
  const w = e.target.closest('[data-sw]'); if (w) { sWho = w.dataset.sw; return sessions(); }
  const rg = e.target.closest('[data-sr]'); if (rg) { sRange = Number(rg.dataset.sr); return drawSessions(); }
  if (e.target.closest('[data-rough]')) { sRough = !sRough; sOpen.clear(); return sessions(); }
  const sp = e.target.closest('[data-part]');
  if (sp) { const [i, j] = sp.dataset.part.split('.'), d = $(`sp-${i}-${j}`); d.hidden = !d.hidden; sp.setAttribute('aria-expanded', String(!d.hidden)); return; }
  const c = e.target.closest('[data-copys]');
  if (c) {
    // What is passed on has no name and no title: the person is "the owner" or "a friend".
    const [i, j] = String(c.dataset.copys).split('.'), row = $('sessions-in')._list[parseInt(i, 10)], x = j == null ? row : row.parts[Number(j)];
    const text = [`TesFlix session: ${x.kind} on ${x.svc}, ${x.who === 'owner' ? 'the owner' : x.who ? 'a friend' : 'person not recorded'}${x.vehicle ? `, ${vehicleText(x.vehicle)} ${x.vehicle.screen || ''} ${x.vehicle.browser || ''}`.trimEnd() : ''}`,
      `Began ${new Date(x.at).toISOString().replace('T', ' ').slice(0, 19)} UTC   Length ${mins(x.secs)}${x.wait == null ? '' : `   Wait to start ${(x.wait / 1000).toFixed(1)} s`}`, `How it went: ${x.went}`,
      ...(x.delay ? [`Delay: ${x.delay.usual} ms usually, ${x.delay.worst} ms at worst (${x.delay.parts.map(([a, n]) => `${a.toLowerCase()} ${n}`).join(', ')})`] : []), ...x.facts.map(([a, b]) => `${a}: ${b}`), ...(x.segs.length ? [`Along it: ${x.segs.map(([s, n]) => `${SEG[s].toLowerCase()} ${mins(n)}`).join(', ')}`] : [])].join('\n');
    if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    return say('Copied');
  }
  const tl = e.target.closest('[data-tl]'); if (tl) return openTimeline(tl.dataset.tl);
  const tk = e.target.closest('[data-tlk]'); if (tk && tlData) { tlKind = tk.dataset.tlk; return drawTimeline(tk.closest('tr'), true); }
  if (e.target.closest('[data-tlcopy]') && tlData) {
    // What is passed on has no name and no title, as a session's report.
    const d = tlData, off = -new Date(d.at).getTimezoneOffset() / 60, text = [`TesFlix timeline: ${d.who === 'owner' ? 'the owner' : 'a friend'}${d.vehicle ? `, ${vehicleText(d.vehicle)} ${d.vehicle.screen || ''} ${d.vehicle.browser || ''}`.trimEnd() : ''}, server build ${d.build}`, `${new Date(d.at).toISOString().replace('T', ' ').slice(0, 19)} UTC, ${mins(Math.round((d.end - d.at) / 1000))}${d.here ? ', still here' : ''}. Times below are UTC${off < 0 ? '-' : '+'}${Math.abs(off)}.`, tlText(d.list.filter(TL_KINDS[tlKind]))].join('\n');
    if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    return say('Copied, without names or titles');
  }
  const vb = e.target.closest('[data-vis]'); if (vb) return openVisit(vb.closest('tr'));
  if (e.target.closest('a, button')) return;
  const vr = e.target.closest('tr.vis'); if (vr) return openVisit(vr);
  const r = e.target.closest('tr.clk'); if (r) { const x = $(`sx-${r.dataset.x}`); x.hidden = !x.hidden; }
});

// ---- Words cut off -------------------------------------------------------------------------------------------------
// Words cut off with "…" (a title or a line too long for its column, anywhere on the page, as drawn now or later): held
// under the pointer a moment, they slide along to show the rest at an easy pace, wait, and slide back, again and again
// while the pointer stays; it leaves, they slide back, quicker. With reduced motion, the whole of them as the pointer's tip instead.
const SLIDE = { speed: 45, wait: 350, end: 1200, start: 800 }; // (px a second; ms before it starts, at the end, at the start)
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function cutOf(t) {
  for (let e = t, i = 0; e && e.nodeType === 1 && e !== document.body && i < 4; e = e.parentElement, i++) {
    if (getComputedStyle(e).textOverflow === 'ellipsis') return e.scrollWidth > e.clientWidth + 1 ? e : null;
  }
  return null;
}
// One slide of `el`'s words to `to` (px along), eased at both ends; a newer slide of it ends this one.
function slideTo(el, to, after = 0, fast = false) {
  const from = el.scrollLeft, d = Math.abs(to - from), me = (el._slide || 0) + 1;
  el._slide = me;
  if (!d) return new Promise(r => setTimeout(r, after));
  const ms = Math.max(fast ? 300 : 600, d / (SLIDE.speed * (fast ? 3 : 1)) * 1000);
  return new Promise((done) => {
    const t0 = performance.now() + after;
    const tick = (now) => {
      if (el._slide !== me) return done();
      const k = Math.min(1, Math.max(0, (now - t0) / ms)), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      el.scrollLeft = from + (to - from) * e;
      if (k < 1) requestAnimationFrame(tick); else done();
    };
    requestAnimationFrame(tick);
  });
}
let held = null;
document.addEventListener('pointerover', async (e) => {
  if (e.pointerType === 'touch') return;
  const el = cutOf(e.target);
  if (!el || el === held) return;
  if (calm()) { if (!el.title) el.title = el.textContent.trim(); return; }
  held = el;
  let first = true;
  while (held === el) {
    await slideTo(el, el.scrollWidth - el.clientWidth, first ? SLIDE.wait : SLIDE.start);
    first = false;
    if (held !== el) break;
    await slideTo(el, 0, SLIDE.end);
  }
});
document.addEventListener('pointerout', (e) => {
  if (!held || (e.relatedTarget && held.contains(e.relatedTarget))) return;
  if (!held.contains(e.target)) return;
  const el = held; held = null;
  slideTo(el, 0, 0, true); // (back to the start quicker than it read)
});

// ---- start --------------------------------------------------------------------------------------------------------
// The page opens on Live (no address after #); a link to any other view (#people/owner, #problems/12) opens that one.
{ const [id, arg] = location.hash.slice(1).split('/'); go(id || 'live', arg ? decodeURIComponent(arg) : ''); if (view !== 'today' && view !== 'live') api('/api/admin/today').then(d => { last = d; status(d.status); }).catch(() => {}); }
// The line at the top kept current each minute; while Live is open, Live's own answers keep it current instead.
setInterval(() => { if (document.hidden || view === 'live') return; if (view === 'today') today(); else api('/api/admin/today').then(d => { last = d; status(d.status); }).catch(() => {}); }, 60000);
