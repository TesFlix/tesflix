// X's pages, read as TesFlix's Watch page draws them (lib/webvideo.js reader): video first, as X's own TV app is. The posts
// with a video on the page showing (its tab: For you, Following, a topic the person follows on X, which the page's chips
// pick), and its live broadcasts, are read off the page as it draws them, scrolled through a few screens; text-only posts
// and advertisements are left to X's own page. A video's id is its post's video page (/<user>/status/<id>/video/1), which
// opens X's own viewer, the film handed to the vehicle's player as any service's is.
//
// Seen signed in, 2026-12-20: each post an <article data-testid="tweet"> with User-Name, tweetText, videoPlayer (a <video>
// with a poster on pbs.twimg.com, its picture X's own stream), a <time datetime> in the link to the post; an
// advertisement carries placementTracking and says Ad. The topic tabs switch in place, with no address of their own.

// Run in X's page: {live: [{href, name, text, art}], videos: [{href, name, text, art, dur, when}]} as a JSON string.
export const READ_JS = String.raw`(async () => {
  try {
    const videos = new Map(), live = new Map();
    const txt = (e) => String((e && e.innerText) || '').replace(/\s+/g, ' ').trim();
    const read = () => {
      for (const a of document.querySelectorAll('article[data-testid="tweet"]')) {
        if (a.querySelector('[data-testid="placementTracking"]') && /(^|\n)\s*(Ad|Promoted)\s*(\n|$)/.test(a.innerText || '')) continue;
        const un = a.querySelector('[data-testid="User-Name"]');
        const name = txt(un && (un.querySelector('a span') || un)).split('@')[0].trim();
        const text = txt(a.querySelector('[data-testid="tweetText"]'));
        const bc = a.querySelector('a[href*="/i/broadcasts/"]');
        if (bc) {
          const id = (/\/i\/broadcasts\/([A-Za-z0-9]{6,40})/.exec(bc.getAttribute('href') || '') || [])[1];
          const img = bc.querySelector('img');
          if (id && !live.has(id)) live.set(id, { href: '/i/broadcasts/' + id, name, text: text || txt(bc), art: img ? img.src : '' });
          continue;
        }
        const v = a.querySelector('[data-testid="videoPlayer"] video');
        const t = a.querySelector('a[href*="/status/"] time');
        const m = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d{5,25})/.exec(t ? (t.closest('a').getAttribute('href') || '') : '');
        if (!v || !m || videos.has(m[2])) continue;
        const secs = Number.isFinite(v.duration) && v.duration > 0 && v.duration < 86400 ? Math.round(v.duration) : 0; // (known once X's player has loaded it)
        const dur = secs ? (secs >= 3600 ? Math.floor(secs / 3600) + ':' + String(Math.floor(secs / 60) % 60).padStart(2, '0') : Math.floor(secs / 60)) + ':' + String(secs % 60).padStart(2, '0')
          : [...a.querySelectorAll('[data-testid="videoPlayer"] *')].map(e => (e.childElementCount ? '' : String(e.textContent || '').trim())).find(s => /^\d{1,2}:\d{2}(:\d{2})?$/.test(s)) || '';
        videos.set(m[2], { href: '/' + m[1] + '/status/' + m[2] + '/video/1', name, text, art: v.poster || '', dur, when: t.getAttribute('datetime') || '' });
      }
    };
    read();
    for (let i = 0; i < 8 && videos.size < 30; i++) { scrollBy(0, innerHeight * 1.5); await new Promise(r => setTimeout(r, 700)); read(); }
    scrollTo(0, 0);
    return JSON.stringify({ live: [...live.values()].slice(0, 20), videos: [...videos.values()].slice(0, 40) });
  } catch { return null; }
})()`;

const CTRL = /[\u0000-\u001f\u200b-\u200f\u2066-\u2069]/g;
const str = (v, max) => (typeof v === 'string' ? v.replace(CTRL, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
// A post's video page, or a live broadcast's.
const LINK = /^\/([A-Za-z0-9_]{1,15}\/status\/\d{5,25}\/video\/1|i\/broadcasts\/[A-Za-z0-9]{6,40})$/;
export const linkOf = (v) => (typeof v === 'string' && LINK.test(v) ? v : '');
// X's pictures come from its own picture server.
export const pic = (v) => {
  try {
    const u = new URL(String(v));
    return u.protocol === 'https:' && u.hostname === 'pbs.twimg.com' && /^\/[\w/.-]{1,300}$/.test(u.pathname) ? u.href.slice(0, 600) : '';
  } catch { return ''; }
};
/** How long ago, as X says it: 40m, 5h, 2d. */
export function agoOf(when, now = Date.now()) {
  const t = Date.parse(String(when || ''));
  if (!Number.isFinite(t)) return '';
  const m = Math.max(0, Math.round((now - t) / 60e3));
  return m < 60 ? `${Math.max(1, m)}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

/** What READ_JS gave (a JSON string or the parsed object), checked and cut to size: {hero: [{id, title, about, art}],
 *  rows: [{title, shape, items: [{id, title, sub, art}]}]}, or null. `now` for the times said ("5h"). */
export function homeOf(raw, now = Date.now()) {
  try { if (typeof raw === 'string') raw = JSON.parse(raw); } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const seen = new Set();
  const one = (x, isLive) => {
    const id = linkOf(x && x.href), name = str(x && x.name, 60), text = str(x && x.text, 280);
    if (!id || seen.has(id) || (!name && !text)) return null;
    seen.add(id);
    const dur = typeof x.dur === 'string' && /^\d{1,2}:\d{2}(:\d{2})?$/.test(x.dur) ? x.dur : '';
    const sub = isLive ? [name, 'live now'].filter(Boolean).join(' · ') : [dur, name, agoOf(x.when, now)].filter(Boolean).join(' · ');
    return { id, title: text || `${name}’s video`, sub, art: pic(x.art), name, text };
  };
  const live = (Array.isArray(raw.live) ? raw.live : []).slice(0, 20).map(x => one(x, true)).filter(Boolean);
  const videos = (Array.isArray(raw.videos) ? raw.videos : []).slice(0, 40).map(x => one(x, false)).filter(Boolean);
  const rows = [
    live.length && { title: 'Live', shape: 'wide', items: live },
    videos.length && { title: 'Videos', shape: 'wide', items: videos },
  ].filter(Boolean).map(r => ({ ...r, items: r.items.map(({ id, title, sub, art }) => ({ id, title, sub, art })) }));
  // The page's billboard: its first live broadcast with a picture, else its first video with one.
  const lead = [...live, ...videos].find(x => x.art);
  const hero = lead ? [{ id: lead.id, title: lead.name || lead.title, about: lead.text, art: lead.art }] : [];
  return { hero, rows };
}
