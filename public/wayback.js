// The pages opened from another page that have a way back in the brand's place (public/app.js), besides the titles
// (a film, a show, an album…): a game service's full list, a YouTube channel or playlist, a Twitch channel or category,
// a library's genre, a Stremio catalog. An app's own pages and their tabs have none: the dock is the way about those.

const INNER = [
  // The page, what stays the same from one of its tabs to another, and where Back goes with no page before it.
  [/^#\/games\/lib\/[^/]+/, () => ({ hash: '#/games', name: 'Games' })],
  [/^#\/yt\/(ch|pl)\/[^/]+/, () => ({ hash: '#/yt', name: 'YouTube' })],
  [/^#\/twitch\/(ch|cat)\/[^/]+/, () => ({ hash: '#/twitch', name: 'Twitch' })],
  [/^#\/lib\/stremio(?=\/)/, () => ({ hash: '#/stremio', name: 'Stremio' })],
  [/^#\/lib\/nuvio(?=\/)/, () => ({ hash: '#/nuvio', name: 'Nuvio' })],
  [/^(#\/lib\/[^/]+\/[^/]+)\/genre\/[^/]+/, (m) => ({ hash: `${m[1]}/genres`, name: 'Genres' })],
];

/** {key, home: {hash, name}} for such a page, else null. `key` is the same on every tab of it. */
export function innerPage(hash) {
  for (const [re, home] of INNER) { const m = re.exec(hash || ''); if (m) return { key: m[0], home: home(m) }; }
  return null;
}
// Every other page with tabs of its own: a show's seasons, a library's views, an app's tabs, Live TV's groups. What is opened
// from one of them (a channel, a playlist, a category, a row in full) is another page.
const TABBED = [
  /^#\/show\/[^/]+\/[^/]+/, /^#\/lib\/[^/]+\/[^/]+/, /^#\/tv(?=\/|$)/,
  /^#\/yt(?=\/|$)(?!\/(ch|pl|search)\/)/, /^#\/twitch(?=\/|$)(?!\/(ch|cat)\/)/, /^#\/prime(?=\/|$)(?!\/row\/)/, /^#\/ytv(?=\/|$)(?!\/(show|row|ch)\/)/,
];
const pageKey = (hash) => { const p = innerPage(hash); if (p) return p.key; for (const re of TABBED) { const m = re.exec(hash || ''); if (m) return m[0]; } return ''; };
/** Two addresses of one page (a channel's Videos and its Shorts, a show's seasons): Back leaves the page, not the tab. */
export const samePage = (a, b) => { const k = pageKey(a); return !!k && k === pageKey(b); };
