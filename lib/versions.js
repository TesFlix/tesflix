// The versions add-ons give of one title (Stremio, Nuvio): which comes first, and which is no version at all.
//
// An add-on's own order is kept between versions that are as good as each other. What goes before it: a copy filmed in a
// cinema is last; then how tall the picture is, 1080p first (what a vehicle's screen shows; taller is made smaller here, and
// smaller stays small); then a disc or the web over a recording off the air; then, for a title of the last three years, the
// file posted nearest the day it came out. (Usenet: of forty files of two episodes measured, all twenty-two from around the
// air date played, and thirteen of the eighteen posted later were gone.)

const HEIGHTS = [360, 480, 576, 720, 1080, 1440, 2160];
/** What a version's own words say of it: {height, kind: 0 disc or web (or not said), 1 off the air, 2 filmed in a cinema, days since it was posted}. */
export function factsOf(text) {
  const t = String(text || '').slice(0, 2000);
  const h = /\b(2160|1440|1080|720|576|480|360)[pi]\b/i.exec(t);
  const days = /📅\s*(\d{1,5})\s?([dhy])\b/u.exec(t) || /\b(\d{2,5})(d)\b/.exec(t);
  return {
    height: h ? Number(h[1]) : /\b(4k|uhd)\b/i.test(t) ? 2160 : 0,
    kind: /\b(hd-?)?cam(-?rip)?\b|\bhd-?t[sc]\b|\btele(sync|cine)\b|\b(dvd)?scr(eener)?\b/i.test(t) ? 2 : /\b([hsp]dtv|tv-?rip|sat-?rip|dsr)\b/i.test(t) ? 1 : 0,
    days: days ? Math.round(Number(days[1]) * (days[2] === 'h' ? 1 / 24 : days[2] === 'y' ? 365 : 1)) : null,
  };
}
const DAY = 864e5, MONTH = 30;
const heightRank = (h, want) => (!h ? 20 : h === want ? 0 : h > want ? 1 + HEIGHTS.indexOf(h) : 30 - HEIGHTS.indexOf(h));
/** One add-on's versions, best first. Each has `facts`; `cap`: the owner's tallest picture (0: none); `aired`: when the title came out. */
export function ranked(list, { cap = 0, aired = 0, now = Date.now() } = {}) {
  const want = cap && cap < 1080 ? HEIGHTS.filter(h => h <= cap).pop() || 360 : 1080;
  const out = aired > 0 ? (now - aired) / DAY : 0, near = out > 0 && out < 3 * 365;
  const marks = (s) => { const f = s.facts || factsOf(''); return [f.kind === 2 ? 1 : 0, heightRank(f.height, want), f.kind, near && f.days != null ? Math.floor(Math.abs(out - f.days) / MONTH) : 0]; };
  return list.map((s, i) => ({ s, i, m: marks(s) })).sort((a, b) => { for (let k = 0; k < 4; k++) if (a.m[k] !== b.m[k]) return a.m[k] - b.m[k]; return a.i - b.i; }).map(x => x.s);
}
/**
 * Is this the short silent picture an add-on sends in a title's place ("Failed to Download", "Downloading…"), and not the
 * title? `info`: the file as read (lib/probe.js); `length`: the title's own, in seconds (0: not known).
 */
export function standIn(info, length = 0) {
  if (!info || !(info.duration > 0) || !info.videoCodec || (info.audio || []).length) return false;
  return length ? length >= 900 && info.duration <= 300 : info.duration <= 180;
}

/** What a file is, in a line: "1080p · HEVC · HDR · 8.2 Mb/s" (the player's details). `f`: a probe's facts (lib/probe.js), or a library's. */
export function fileLabel(f = {}) {
  const h = Number(f.height) || 0, c = String(f.videoCodec || '').toLowerCase(), codec = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1', vp9: 'VP9', mpeg2video: 'MPEG-2' }[c] || c.toUpperCase();
  return [h >= 2000 ? '4K' : h ? `${h}p` : '', codec, f.hdr ? 'HDR' : '', f.bitrateKbps ? `${Math.round(f.bitrateKbps / 100) / 10} Mb/s` : ''].filter(Boolean).join(' · ');
}
