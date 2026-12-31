# Design

How TesFlix looks and moves, on every page. Apple's Human Interface Guidelines come first; we leave them where a vehicle screen or speed asks for something else, such as larger text. New work uses the values here. Older pages move to them as they are changed.

What decides, in this order:

1. **It answers at once.** Every touch shows something right away.
2. **It can be read** at a glance, from a seat, in sunlight.
3. **It looks good.** Where looks cost the first two, they give way.

## Spacing

A 4 px base.

| px | For |
|---|---|
| 4 | Icon to its label, title to its subtitle |
| 8 | Items in a tight group: chips, dots |
| 12 | Between buttons; inside a list row |
| 16 | Inside cards, panels and lists; between cards |
| 24 | Inside dialogs; above a group's heading |
| 32 | Between groups |
| 40 | Between sections; the page margin in the vehicle |
| 48 | Above a page's first section |
| 64 | Around a page that holds one thing |
| 80 | Room kept for the dock |

Space inside a thing is never larger than the space around it. 1 and 2 px are for lines and optical fixes only.

## Text

| Style | Size / line | Weight | For |
|---|---|---|---|
| Show | 64 | 700 | One big thing on its own: a clock, a code |
| Billboard | 48 / 52 | 700 | The billboard's title; 80 where the screen is over 1000 px wide |
| Page title | 40 / 42 | 700 | Page titles |
| Large title | 34 / 41 | 700 | Page titles on a phone, cards that fill a screen |
| Title 1 | 28 / 34 | 700 | Dialog digits, big numbers |
| Title 2 | 24 / 30 | 700 | Section headings, dialog titles |
| Title 3 | 20 / 25 | 600 | Main buttons |
| Body | 18 / 24 | 400, 600 | Everything else; 600 for names and buttons |
| Second line | 16 / 22 | 400 | Second lines, times |
| Badge | 15 / 20 | 600 | Badges and tags; the smallest words in the vehicle |
| Footnote | 13 / 18 | 400 | Phones only |

- Nothing is under 15 px in the vehicle, which is read from farther away, or 13 px on a phone.
- Weights are 400, 500, 600 and 700. Headings are written as sentences, never in capitals.
- Words wrap before they are cut. Titles on posters are the exception.

## Color and contrast

- Words have at least 4.5:1 against what is really behind them; icons, the edges of controls and words of 24 px and up, 3:1.
- White is the main button, one to a page. Blue is for focus and on. Red removes. Green is a switch that is on, or done.
- Color is never the only sign: what is chosen or wrong also changes shape or says so.
- `--fg-3` is for lines and marks, not for words.

## Corners

| Radius | For |
|---|---|
| 8 | Thumbnails, badges |
| 16 | Posters, rows, tiles |
| 24 | Panels, groups, menus |
| 32 | Dialogs, sheets |
| Round | Buttons, fields, chips |

A corner inside another is the outer one less the space between them. That may give a number outside the list.

## Touch and controller

- Everything that can be pressed is at least 48 × 48; 56 for a page's main action; 64 for the player. What is drawn may be smaller, the area that answers may not.
- 12 px between buttons that have a shape of their own.
- The whole row answers, not only its end.
- What is pressed shows it. What the controller is on has a white ring, or grows if it is a poster.
- The controller is never moved to another place by itself.

## Page

| | Width | Margin | Columns | Gap |
|---|---|---|---|---|
| Phone | up to 640 | 16 | 4 | 12 |
| Tablet, split screen | 641 to 1000 | 24 | 8 | 16 |
| Vehicle, computer | over 1000 | 40 | 12 | 16 |

One more size: a short screen, 520 px high or less. Pages stop growing at 1680 px; settings and reading at 760 px. A row of posters shows part of the next one.

- What matters most is at the top left. The same things are there at every size.
- When a page opens, nothing is under the dock that cannot be scrolled out from under it.

## Floating panels

- A menu, dialog or notice that holds words has its own dark panel, 90% solid (`--pane`), and its second words are `--fg-on`: that is 4.5:1 even over a white film.
- Blur is decoration. The words read the same with it off.
- A control straight on film or art is an icon with no text. One exception: the buttons of the Join pop-up when its picture fills the screen, each on a dark ground of its own.
- A dialog dims the page. A menu does not.

## Motion

Motion shows what was touched, and where a thing came from.

| Time | For |
|---|---|
| 120 ms | A press, and a change of color |
| 200 ms | A small thing coming or going: a badge, a tick, a hint |
| 300 ms | A menu, a sheet, a notice; a mark going from one choice to the next |
| 400 ms | A big picture changing |
| 900 ms | The billboard's picture, and the light of a page's artwork, changing |

What comes or moves uses `cubic-bezier(.2,.8,.2,1)`; what leaves, `cubic-bezier(.4,0,.8,.4)`.

- **Nothing waits for a motion.** The page answers while something moves.
- **What is done often moves least.** Pressing a key, seeking and changing the volume follow the finger, with nothing added.
- **One thing moves at a time.** Rows and lists do not come in one by one.
- **Only `transform` and `opacity` are animated** (and `translate`, `scale`, `rotate`). Width, height, margins, shadows and blur are drawn again by the processor at each frame. A small mark that moves seldom and alone may be an exception.
- With reduced motion, things fade in place.

## Parts

- **Dock:** places, not actions. One word each.
- **Header:** back and the title on the left; what acts on the page on the right.
- **Dialog:** one at a time. Closed by its button, by a press outside, and by back. The button names what it does.
- **Menu:** icons on all of a group or on none. What removes is last, in red.
- **Choices in a row:** up to five, the same width each. More than five is a menu.
- **Switch:** only in a list row. On says what it does; off needs no words.
- **Field:** what is wrong is said beside it, with how to put it right.
- **Waiting:** the page's shape at once, then its content in the same place. A button that works keeps its size and turns a ring.
- **Empty:** what goes here, and the button that puts it there.
- **Notice:** what happened, in one line. With a button, it stays until it is answered.

## Checked before it is done

1920 × 1080, a phone and a short screen; reduced motion; words over a white picture.
