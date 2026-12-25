# Design

How TesFlix looks and moves, on every page. The glass look is ours to keep; Apple's guidelines are where most of the rules come from, and we leave them where a vehicle screen or speed asks for something else. A value outside these lists needs a reason. The tokens are at the top of `public/style.css`; `pc.css`, `browse.css` and `admin.css` carry a copy.

The three things that decide, in this order:

1. **It answers at once.** Every touch shows something within one frame.
2. **It can be read** at a glance, from a seat, in sunlight.
3. **It looks and moves like glass.** Where glass costs the first two, it gives way.

## Motion

Motion shows what was touched, and where a thing came from.

| Token | Time | For |
|---|---|---|
| `--m-press` | 120 ms | A press, and a change of color |
| `--m-quick` | 200 ms | A small thing coming or going: a badge, a tick, a hint |
| `--m-move` | 300 ms | A menu, a sheet, a notice; a mark going from one choice to the next |
| `--m-page` | 400 ms | A big picture changing |
| `--m-slow` | 900 ms | The light of a page's artwork changing |

| Token | Curve | For |
|---|---|---|
| `--ease` | `cubic-bezier(.2,.8,.2,1)` | Everything that comes or moves |
| `--ease-out` | `cubic-bezier(.4,0,.8,.4)` | What leaves |

- **Nothing just appears.** It grows or fades out of what was touched, and starts soft. The way back is the same motion reversed, in two thirds of the time.
- **Nothing waits for a motion.** The page answers while something moves, and a second touch turns the motion around from where it is.
- **What is done often moves least.** Pressing a key, seeking and changing the volume follow the finger, with nothing added.
- **One thing moves at a time.** The rest of the page stands still. Rows and lists do not come in one by one.
- **Only `transform`, `opacity` and the short names for them** (`translate`, `scale`, `rotate`) are animated. Width, height, margins, shadows and blur are not: each frame of those is drawn again by the processor.
- Glass moves by its own springs (`public/glass/`), and is not given a second motion on top.
- **Two exceptions:** the picture makes room for a strip beside it by changing its height, once; and small marks that move seldom and alone, such as a ball on a field, may move by `left` and `width`.
- A dialog, a page and a notice come and go by `public/motion.js` and the end of `public/style.css`; what is new uses those.
- With reduced motion, things fade in place, in `--m-quick`.

## Speed

Glass is drawn by the processor and the graphics chip of a vehicle, next to a film. Measured with the processor slowed four times:

| | At most |
|---|---|
| Glass on a page that stands still | 10% of the processor over the same page without it |
| Scrolling | 60 frames a second, no frame over 50 ms |
| The page held up by glass, at any time | 50 ms |
| Pieces of glass on the screen | 8 |

- Glass is given a new picture of what is behind it when that changed, not on a timer (`watch` in `public/glass.js`). Over a film it is taken five to seven times a second.
- Until the glass is built, the page wears the plain look and is complete.
- What is not on the screen is not drawn.

## Glass

Two layers: the page, and what floats over it. Glass is only for what floats and is used.

| Glass | Not glass |
|---|---|
| Dock, header buttons, search | Pages, rows, posters, cards |
| Menus, dialogs, sheets, notices, small player | Lists and settings groups |
| Player controls and sliders | Badges and labels on a poster |

The knob of a switch or slider turns to glass only while it is held.

- **Two kinds.** Dark glass where there are many words: a dialog, a notice. Clear glass for the dock, the header, menus over a page, and icons over a film or art. They are not mixed in one bar.
- **Glass never makes words readable by itself.** Without glass, what holds words has a dark panel, 90% solid (`--pane`), and its second words are `--fg-on`: 4.5:1 even over a white film.
- **Glass never lies on glass.** A button on a glass panel is a plain fill, `rgba(255,255,255,.14)`.
- **No block behind glass.** No grey or dark box, border or line is added under it. Where the page passes under the header, it fades.
- **Color marks one thing.** One button on a page may be filled; the glass of the others has no color.
- A dialog dims the page. A menu does not.

## Shape

| Token | Radius | For |
|---|---|---|
| `--r1` | 8 | Thumbnails, badges |
| `--r2` | 16 | Posters, rows, tiles |
| `--r3` | 24 | Panels, groups, menus |
| `--r4` | 32 | Dialogs, sheets |
| `--r-full` | round | Buttons, fields, chips |

A corner inside another is the outer one less the space between them. That may give a number outside the list.

## Spacing

A 4 px base, written as plain numbers.

| px | For |
|---|---|
| 4 | Icon to its label, title to its subtitle |
| 8 | Items in a tight group |
| 12 | Between buttons; inside a list row |
| 16 | Inside cards, panels and lists; between cards |
| 24 | Inside dialogs; above a group's heading |
| 32 | Between groups |
| 40 | Between sections; the page margin in the vehicle |
| 48 | Above a page's first section |
| 64 | Around a page that holds one thing |
| 80 | Room kept for the dock |

Space inside a thing is never larger than the space around it. 1 and 2 px are for lines and optical fixes.

## Text

| Token | Size / line | Weight | For |
|---|---|---|---|
| `--t-show` | 64 | 700 | One big thing on its own: a clock, a code |
| `--t-hero` | 48 / 52 | 700 | The big picture's title; 80 where the screen is over 1000 px |
| `--t-title` | 40 / 42 | 700 | Page titles |
| `--t-large` | 34 / 41 | 700 | Page titles on a phone, cards that fill a screen |
| `--t-1` | 28 / 34 | 700 | Dialog digits, big numbers |
| `--t-2` | 22 / 28 | 700 | Section headings, dialog titles |
| `--t-3` | 20 / 25 | 600 | Main buttons |
| `--t-body` | 17 / 22 | 400, 600 | Everything else; 600 for names and buttons |
| `--t-sub` | 15 / 20 | 400 | Second lines, times, badges |
| `--t-foot` | 13 / 18 | 400 | Phones only |

- Nothing is under 15 px in the vehicle, or 13 px on a phone.
- Weights are 400, 500, 600 and 700. Headings are written as sentences, never in capitals.
- Words wrap before they are cut. Titles on posters are the exception.

## Color and contrast

- Words have 4.5:1 against what is really behind them; 22 px and up, icons and the edges of controls 3:1.
- White is the main button. Blue is on, and focus. Red removes. Green is a switch that is on, or done. One color, one meaning.
- Color is never the only sign: what is chosen or wrong also changes shape or says so.
- `--fg-3` is for lines and marks, not for words.
- A device set to more contrast gets lighter second words, clearer edges and solid panels.

## Touch and controller

- Everything that can be pressed is at least 48 × 48; 56 for a page's main action; 64 for the player. What is drawn may be smaller, the area that answers may not.
- 12 px between buttons that have a shape of their own.
- The whole row answers, not only its end.
- What is pressed shows it, wherever it is. What the controller is on has a white ring, or grows if it is a poster.
- The controller is never moved to another place by itself.

## Page

| | Width | Margin | Columns | Gap |
|---|---|---|---|---|
| Phone | up to 640 | 16 | 4 | 12 |
| Tablet, split screen | 641 to 1000 | 24 | 8 | 16 |
| Vehicle, computer | over 1000 | 40 | 12 | 16 |

One more size: a short screen, 520 px high or less. Pages stop growing at 1680 px, so rows of posters use a wide screen; settings and reading at 760. A row of posters shows part of the next one.

- What matters most is at the top left. The same things are there at every size.
- One main button to a page.
- When a page opens, nothing is under the dock that cannot be scrolled out from under it.

## Parts

- **Dock:** places, not actions. Always there, except under a dialog or a film. One word each.
- **Header:** back and the title on the left; what acts on the page on the right. Search is glass like the buttons beside it. A page scrolled up fades out behind it (`.bar-fade`).
- **Dialog:** one at a time. It grows out of what was pressed. Closed by its button, by a press outside, and by back. The button names what it does.
- **Menu:** grows out of its button. Icons on all of a group or on none. What removes is last, in red.
- **Choices in a row:** up to five, the same width each. More than five is a menu.
- **Switch:** only in a list row. On says what it does; off needs no words.
- **Field:** a clear button at the end. What is wrong is said beside it, with how to put it right.
- **Waiting:** the page's shape at once, then its content in the same place. A button that works keeps its size and turns a ring.
- **Empty:** what goes here, and the button that puts it there.
- **Notice:** what happened, in one line. With a button, it stays until it is answered.

## Checked before it is done

Glass on and off; 1920 × 1080, a phone, a short screen; reduced motion; words over a white picture; the numbers under Speed.

## Where it comes from

Apple's Human Interface Guidelines: Materials, Motion, Layout, Typography, Color, Dark Mode, Accessibility, Tab bars, Toolbars, Sheets, Menus, Buttons, Playing video, CarPlay; and Adopting Liquid Glass. Ours: text of 15 px and up and 48 px touch areas in the vehicle, the 90% panel under words, the main button in white, and everything under Speed.
