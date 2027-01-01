# The vehicle's Now Playing card: specification

What TesFlix must do for the vehicle's own Now Playing card to show the title, the picture and working buttons, and for TesFlix to remain the vehicle's media source. The card is driven by the browser's Media Session API. All of this lives in `public/util.js` unless another file is named.

## Requirements

| # | Requirement | Reason |
|---|---|---|
| R1 | A media element is playing in the page for as long as TesFlix has something open, playing or paused. | The vehicle treats a page as its media source only while one of its media elements plays. |
| R2 | That element is never paused or stopped by TesFlix while something is open. | A page whose element stops loses the source. The steering wheel's buttons then go to another source. |
| R3 | A title's picture is in the browser's cache before the card is told of a title change that carries it. | The card takes a picture at the moment the title changes, takes only one the browser already has, and does not look again. |
| R4 | Each title is named twice: once at once, and once after its picture is cached, with a title that differs. | The first naming starts the browser's own fetch of the picture, which is too late for that naming (R3). The second is the title change the card takes it from. |
| R5 | The picture is reachable without the sign-in. | TesFlix's own picture addresses need the session. |

## The source: the hidden silence

`startKeep()`, held by `keepMedia(who, on)`.

- An `<audio>` element on the page (`document.body`), playing ten seconds of silence in a loop. It is made when the first player registers and removed when the last one leaves.
- It keeps playing while TesFlix is paused (R1, R2). Pausing a film or a song stops the picture and the sound, and `keepPlaying(false)` sets `navigator.mediaSession.playbackState` to `paused`, so the card shows the right state.
- If the browser pauses the element (the system taking the sound, or a stop from the card), it is started again. Where no button press came just before, TesFlix pauses what it is playing.
- When nothing is open, the element is removed, the metadata is cleared and the state is set to `none`.

## The title and picture

`cardMeta(m, pic, spare)`: `m` is `{ title, artist, album }`, `pic` the picture's address, `spare` the one to use where `pic` can't be had. A film gives its poster and an episode its show's, with the wide picture as the spare. Called by the video player (`public/playback.js`) and the music player (`public/music.js`).

Sequence for one title:

1. **Skip a repeat.** A call for the title, artist and album already named does nothing.
2. **Resolve the picture** to addresses the card can reach (R5), as a list of `{ src, sizes, type }`:
   - TesFlix's own picture (`/api/src/<source>/img?…`): `POST /api/card-art` with `{ src }` returns public copies.
   - A YouTube video: `https://i.ytimg.com/vi/<id>/mqdefault.jpg`, `320x180`, `image/jpeg`.
   - Any other address: used as it is.
3. **Fetch the picture in the page** (an `Image` for each address), waiting up to 4 s (R3).
4. **Name the title** with the picture: `navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album, artwork })`.
5. **Name it again 1.5 s later**, the same in every way except a zero-width space (U+200B) at the end of the title (R4). The title reads the same on the card.

Steps 4 and 5 are skipped if another title has been asked for in the meantime. Where a title has no picture it is named once, alone. Where a picture has not arrived 6 s after the call, the title is named alone.

Nothing in this sequence pauses or restarts the hidden silence (R2).

## A game

`nameCard(kind, id, name, where)` and `endCard()`, `public/gamesound.js`. A game, or GeForce NOW's wait for one, holds the card under its name, its service as the artist, and its cover (`cardMeta` with `copy`, so the server cuts it as it does a poster). It has no length, so no position. It can't be paused: play, pause and stop turn its sound off and on, and next and previous are not answered. Music or a video of TesFlix's own playing beside it keeps the card.

## The public copy of a picture

`POST /api/card-art` (signed in) and `GET /api/card-art/<token>` (open), `server.js` and `lib/cardart.js`.

- **Input:** `{ src }`, one of TesFlix's own picture addresses, or a game's cover on its service's picture server (the list is `COVERS` in `lib/cardart.js`; any other address is refused). JPEG, PNG, WebP or GIF, up to 3 MB.
- **Output:** `{ pics: [{ url, w, h, type }] }`: up to three JPEGs, the longer side 128, 256 and 512. The card shows a square, so a tall picture (a poster) is cut to one, from a little above its middle. A wide one keeps its shape and the card cuts its sides. Nothing is padded.
- **Address:** `/api/card-art/<token>`, a random token. The page names it with its origin in front.
- **Kept:** in memory, for six hours, the last 120 (40 titles).
- **Served with:** `Cache-Control: public, max-age=21600`, `Access-Control-Allow-Origin: *`, `Cross-Origin-Resource-Policy: cross-origin`.

## The position and the buttons

- **Position:** `keepPosition(duration, position)` calls `setPositionState`, at most every four seconds.
- **Buttons:** `mediaButtons(h)` sets the action handlers. `play`, `pause` and `stop` are always answered. The card offers a web page a stop button in place of pause, so `stop` toggles pause as `pause` does. `nexttrack` and `previoustrack` are answered where there is a queue, and `seekbackward`, `seekforward` and `seekto` where what plays can be moved through.

## Hold vehicle media

Settings → Playback, each screen's own, on unless turned off. It is there while it is found out what a vehicle sends when another source is chosen during a pause: `stop` as a toggle would start TesFlix again over it.

- **On:** everything above. Once something else on the screen was used since the pause (the page's window got shorter, or lost its focus), the first signal only asks for another ("Press again to resume"), and a second within ten seconds resumes: another source starting sends one `pause`, the same as the wheel's. With no second, the silence is let go, and the other source has the wheel until TesFlix plays again.
- **Ended:** a video or the last song that ends with nothing to follow lets go as closing it does (`mediaOver`), until TesFlix plays again.
- **Off:** `pause` and `stop` only ever pause. The silence stops a second after the pause and begins anew when TesFlix plays again (R1 and R2 don't hold), so the wheel may go to another source after a pause, and comes back when Play is tapped on the screen.

What a vehicle sent when another source was started during a pause (2027-01-01): its Spotify tapped, or asked for by voice, one `pause` each. Before it the window went from 856 to 823 high; voice also took the page's focus, a tap in Spotify didn't. Dragging the map did both, so neither tells a source from the wheel. A window already short when TesFlix was paused doesn't change, and isn't caught.

What a vehicle sent (2026-12-31): `pause` for every press of the wheel, playing or paused, and never `play` or `stop`. While the silence runs, the vehicle takes the page for one that plays. With the silence left running through a pause, Play on the screen was no change to it, and the wheel stayed with the source used in between.

The Timeline of a visit (`/admin` → Sessions) keeps the presses for 7 days, over restarts, among everything else done on the screen. `GET /api/admin/server` (owner) has in `media` what each vehicle sent, in order, with what TesFlix was doing and what it did: the presses, the silence stopped and started, the page hidden and shown, its focus lost and back, its size, and how many seconds before a signal the page was last touched. No titles. The last 400, in memory (`noteMedia` in `public/util.js`, `lib/medialog.js`).

## Checking it

- **Settings → About** in the vehicle shows "This screen is behind" when the page is older than the server. Reload it before judging a change.
- **`GET /api/diag`** (owner): `cardArt` lists the card pictures fetched and by which browser, `cardMade` which build of the page asked for each.
- **`tools/media-inspector/`**: a browser extension that shows what a page tells the media controls.
