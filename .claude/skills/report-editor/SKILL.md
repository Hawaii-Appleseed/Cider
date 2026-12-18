---
name: report-editor
description: How to build or change ANY report served by the docsync draft editor so its elements stay user-editable and never clash — movable/resizable SVGs and graphics, detachable cards, text, shapes, images, groups, citations, collision-free placement. Use when adding, drawing, placing, or restyling anything in a report bound in docsync.yml, when elements overlap or collide, or when the user says an element "should be movable / editable" or "shouldn't clash."
---

# Building reports the draft editor can edit

Reports bound in `docsync.yml` render through their own `render_report.py` and
are edited live in the **docsync draft editor** (`docsync/editor/edit.html`).
The editor can move, resize, rotate, recolour, group and re-layer elements —
but ONLY elements rendered through the right hook. Raw markup is frozen: the
editor has no handle to select it. When you add anything, render it so the
user can grab it.

Two invariants govern everything this skill builds, and each has a mechanical
gate — neither is satisfied by eyeballing:

- **Every element is editable, and every text box moves and resizes.** All
  text is a slot, every graphic goes through `graphic()`, prose never bakes
  into an SVG — and every slot has a `data-el` on it or around it, so the box
  it sits in can be dragged and given a width, not only typed into. Gate:
  `python3 -m docsync.check --id <slug>` shows a clean `edit-mode draft`
  line (IMMOVABLE TEXT is one of its findings) and the binding says
  `editability: strict` (see "the editability contract" below).
- **No element clashes with another.** Flow first, measured placement,
  grouped composition. Gate: the pilot `audit` verb comes back with zero
  issues (see "Placement: nothing clashes" below).

## The shared building blocks: `docsync.blocks`

Every project can import the engine's helpers — they are staged into the
browser engine automatically:

```python
from docsync.blocks import graphic, card, is_light_bg, pdf_button

# A movable/resizable/rotatable inline SVG. viewBox REQUIRED; w = default
# width in inches (until the user resizes; then layout.json wins).
{graphic(L, "page1.diagram", '<svg viewBox="0 0 200 120">…</svg>', w=2.4)}

# A coloured tile: bold title + bullets, both content.md slots. detachable=True
# renders title/bullets as their own movables (seed a default group, below).
{card(C, L, "page1.card.title", "page1.card.bullets", "#52796F",
      detachable=True, min_h=1.8)}

# ONCE, just inside <body>: the reader-facing "Download PDF" in the upper-right
# corner, plus the print CSS that makes the PDF come out right.
{pdf_button(L, bg="#52796F")}
```

- `L` is the project's `Layout`, `C` its `Content` — every renderer has both.
- `el_id`s must be unique and STABLE (`<page>.<name>`): they key layout.json;
  renaming one orphans wherever the user dragged it.
- Helpers are zero-stylesheet (styles inlined), so they work in a minimal
  scaffolded renderer with no CSS of its own.
- A project MAY keep bespoke equivalents (the Budget Primer's `card()` is
  CSS-styled); the *behavioural* hooks (`ds-graphic`, `ds-detachable`,
  `data-el`/`data-slot`) are what the editor reads either way.

## The one rule for SVGs / graphics

**Any free-standing SVG, diagram, icon-lockup, badge, or drawn graphic MUST go
through `graphic()`** — never a bare `<svg>` in the markup. Glyphs that live
inside another element and shouldn't move on their own stay inline.

**And no words go into a drawing as literals — the build refuses them.**
`graphic()` scans the SVG in edit mode (the editor's draft, and
`docsync.check`'s edit-mode pass) and raises `SvgLiteralError` for any
`<text>` that carries words and no hook. Every word inside a drawing is one
of exactly three things:

| The words are… | Write | The person gets |
|---|---|---|
| something they might rephrase (a legend entry, a step name, a bar caption, a note) | `svg_text(C, "<chart>.<what>", "<the wording>", x, y, size, fill, weight=, anchor=)` | double-click edits it on the page; the wording is the default until they do |
| a category or series name that comes from DATA (a department, a bill number, an income bracket) | `<text … {C.derived("<the command that remakes it>")}>` | click tells them where it comes from; it is never retyped |
| the drawing itself (a wordmark, a logo lockup) | `graphic(…, frozen="<why>")` — one declaration per graphic, with the reason | nothing; `docsync.check` lists every such declaration so it stays visible |

Data marks pass on their own: numbers, currency, percentages, a tick such as
`FY26`, `TY23`, `$5M`, `1st`, a month's three letters (`blocks.is_data_mark`).
A whole sentence never passes, not even under `C.derived` — a caption is prose
wherever its numbers came from; put it in a slot (`svg_text` inside, `C.html`
beside). Do not reach for `frozen=` to get past the error on a chart: the
error is the point, and the answer is `svg_text`.

## Every surface has a handle — and what guards it

"Editable" is checked in two places, because two kinds of gap exist:

| Guard | Reads | Catches |
|---|---|---|
| `python3 -m docsync.check` (CI: report-checks.yml; an ERROR under `strict`) | the edit-mode MARKUP | text with no hook; a slot nothing can move; **any words** in a movable block with no slot (the C() trap — short labels too, since 2026-09-24); words inside a drawing; literal descriptions; bars drawn by hand; **an image or drawing nothing can move** |
| `tests/editor/every-element-has-a-handle.spec.js` (CI: the editor suite) | the page a BROWSER draws, per strict report | **a painted surface** (card, band, rule, bordered panel) with no handle; **words drawn by CSS** (`::before`/`::after`); text or pictures a page's script adds |

The spec keeps a shrink-only KNOWN list (the surfaces found on 2026-09-24):
a new finding fails, a fixed one fails until its name is deleted. Never add a
name to quiet a finding.

What each finding wants:

- **Words** → a slot (`C.t`, `C.html`, `C.slot_attr`; for a label the
  renderer names, `C.text_or(key, "<its wording>")` inside `C.slot_attr` so
  it renders unchanged until edited), or `C.derived` for a computed value.
- **An image or drawing** → `blocks.graphic` (drawing), `blocks.chart` /
  `blocks.meter` (chart), `L.attr` on the `<img>` or its figure, `L.wrap`
  round a composite. A glyph inside a link or button is exempt.
- **A painted surface** → the handle that fits what it is: a card, panel,
  list, row or strip that holds fields `L.frame(id)` (⟦F:id⟧ in an imported
  page's body); a full-width band `L.sec(id)` (⟦B:id⟧; height grip); a strip
  whose colour matters `L.fill_attr(id)` (recolour); a bare decoration with
  nothing inside `L.attr(id)`. A link's or button's own surface goes with the
  control; hidden decoration inside a band is the band's.
- **Frames, and what a click takes.** A movable inside a movable is its own
  object whenever it holds words (a slot or a derived value) — the editor's
  `ownObject`: a click on words takes the field, a click on the container's
  padding takes the container, a rubber band round both takes the container.
  So a container handle never glues its fields. It must be `L.frame`, not
  `L.attr`: position:relative from birth, so a field moved inside it keeps
  its place when the container moves later (the spec's "static frame"
  finding). `⟦E⟧` is NOT a frame — its element swallows the slots inside it
  into one field.
- **Site chrome** copied from a website (a nav bar, a footer) is not report
  content: declare each string under `editability_ok`, one reviewable line.
- **Endnotes** go through `C.fn.endnotes_html(L)` (or an editor-placed
  endnotes section), never a hand-built `<li>` list — the hand-built one had
  no hooks, and the `docsync.new` template once added it after the last page
  as a second, duplicate copy.

## Every bar is a chart

**A bar that shows numbers is a chart the Chart panel opens — never sized
`<div>`/`<i>` elements with widths typed in.** A hand-drawn bar looks fine and
is the worst kind of frozen: no panel opens it, retyping the tally beside it
never moves it, and a refreshed count leaves it drawing the old number
(tfc-2027-priorities shipped a bar disagreeing with its own figures this way).
`docsync.check` refuses it under `strict` — "bar(s) drawn by hand".

- **One bar of parts** (agree / pass / disagree, voted / didn't, a split of a
  total): `blocks.meter_spec([(name, value, "#hex"), …], of=<whole>,
  values=<numbers inside?>, label=<grid row name>)`, drawn with
  `blocks.meter(C, L, el_id, spec, w=, h=)`. `of` is what the full bar stands
  for; the rest shows as track (`--ds-meter-track` recolours every track, for
  a dark theme). A meter with no numbers in it keeps its pixel height at any
  width, so it never thins to a hairline on a phone.
- **The words that restate a bar are computed from it.** Read the numbers the
  bar will actually draw with `blocks.meter_values(L, el_id, spec)` — the
  renderer's spec with any Chart-panel edit laid over it — and build the tally
  ("7 of 11 votes agreed · 4 passes"), the totals and the headline counts from
  those, stamped `C.derived("<which bar>")`. Built from the renderer's own
  numbers instead, a panel edit would move the bar and leave the words behind.
- **One editable chart per fact.** A number drawn twice (the same idea in a
  tier list and again in its bucket card) or summed (a card's total, a split
  bar) is `blocks.meter(…, derived="<where it comes from>")`: it draws the
  same, moves and resizes, does not open in the panel, and clicking it names
  its source. Otherwise two panels hold one fact and can disagree.
- **Where the numbers start.** Keep them in a data file the renderer reads
  (list it under the binding's `editor.engine:` so the browser has it), and
  let a sync script write that file. A panel edit is an override in
  layout.json `charts[el_id]`; the pilot's `setChart(id, {points: {Agree: 10}})`
  is the same edit with undo, for a script or an agent.
- A sentence of analysis that quotes the numbers ("65% agree on the credit
  side") stays prose, and goes stale when the bars change. Prefer captions
  that do not restate a figure the page already computes; say at handoff which
  prose still quotes numbers so the author re-reads it after a data refresh.

## Making other elements editable

Everything editable shares one hook: `{L.spacer(el_id)}` before the element +
`{L.attr(el_id)}` on its tag stamps `data-el` (edit mode only) and applies any
layout.json position/size override.

| Want | Use | The user gets |
|---|---|---|
| Free-standing SVG/graphic | `blocks.graphic(L, id, svg, w=)` | move, 4-corner proportional resize, rotate |
| A bar of parts — a vote split, a turnout bar, a share of a whole | `blocks.meter(C, L, id, blocks.meter_spec(parts, of=))` | select it, open **Chart**, type the numbers; the bar redraws |
| Any other chart in the flow of the page | `blocks.chart(L, id, spec, w=, h=)` | the full Chart panel |
| Coloured tile with text | `blocks.card(C, L, …, detachable=)` | recolour, move; pieces pull apart if detachable |
| Editable prose paragraph | `C.html(key, cls)` — stamps `data-slot` AND wraps a movable `para.<key>` | click types (caret where clicked); drag; resize |
| Editable heading / inline text | a slot: `C.t(key)`, or `C.slot_attr`/`C.slot_span` on a tag you build — AND `L.attr` on that tag or on the block holding it | click types; drag; width resize |
| A list (or any block) of one slot's words you build yourself | `C.movable(key, f'<ul{C.ul_attr(key)}>…</ul>')` — the same `para.<key>` block C.html uses | click types; drag; width resize |
| A thing with no single element of its own — a table or paragraph drawn once per year with one hidden, a figure sharing a frame with its callouts | `L.wrap(el_id, markup)` — a movable block that exists only while editing or once moved | the whole block moves and resizes as one |
| An imported page's fields (propose's `⟦A⟧/⟦T⟧/⟦E⟧/⟦S⟧/⟦B⟧` markers) | `blocks.fill_markers(C, L, BODY)` — never your own re.subs | every field (or the unit it is a piece of: a stat's figure + label) moves and resizes |

**A slot is not a box.** `C.t`/`C.slot_attr`/`C.slot_span`/`C.ul_attr` make
words editable and nothing else; with no `data-el` on the element or on
anything holding it, the words type and the box never moves —
`docsync.check`'s IMMOVABLE TEXT, an error under `strict`. Give it one:
`L.attr` on the tag or on the block it sits in (its card, its list, its
table — a table cell is never its own box), `C.movable` for a block you
build, `graphic()` for words in a drawing. Where the element has an inline
style of its own, merge rather than add a second style attribute (the parser
keeps only the first): `merge_attrs(' style="…"', L.attr(id))` from
`docsync.content` — own style first, so the position's `margin:0` wins.

**The `C()` trap — the #1 "why can't I edit this?" cause.** Bare `C(key)` (i.e.
`Content.__call__`) and `C.text(key)` emit prose with **no `data-slot`**, so the
editor has no click-to-edit hook — the text is frozen even when the `<p>` around
it carries `L.attr` (that only makes it *movable*, `data-el`, not *editable*).
For any prose the user should edit, render it through `C.html(key, cls)` (a
whole `<p>`) or wrap the inner text in `C.slot_attr`/`C.slot_span`/`C.t`. A `<p>`
with `data-el` but no `data-slot` is the tell.
**The third answer: `C.derived(source)`.** Some text is not the user's to
type — a tally, a rank, a computed share, anything whose authority comes from
the thing that produced it. Retyping it would only make the page disagree
with its own source. Stamp those spans with
`C.derived("python -m testimony stats")` — the argument is *how the value is
remade*, so the answer travels with the markup. It clears the editability
check (a declaration, not an oversight), and clicking the number in the
editor tells the reader where it comes from instead of doing nothing.

Use it for measured values only. It is not a way to quiet a finding on text
somebody simply forgot to wire — if a person could reasonably rephrase it,
it is prose and belongs in a slot. And it never excuses a sentence drawn
inside an SVG: a caption is prose wherever its numbers came from.

| Photo / raster image | an `<img>` with `L.attr` (see the primer's `img_el`) | move, corner resize, rotate, crop, replace |
| Rect / ellipse / line / text box / table | user adds from the editor; stored in layout.json | move, resize, restyle |
| Coloured background band (a full-width section) | `L.sec(el_id)` on the section tag — NOT `L.attr` (a band must never leave the flow) | bottom-edge grip: stretch taller, or drag back to natural height to reset; override lives in layout.json `sections` |

## Composing NEW visuals: separate primitives, grouped — never fused

Build a labelled box from a layout.json `shapes` rect + a `boxes` text box +
a `groups` entry (`["<shapeId>", "text.<boxId>"]`): it moves as one until the
user hits Ungroup (⌘⇧G) and detaches the text. Never bake sentences inside an
SVG or fuse text + background into one div. For a `card(detachable=True)`,
seed the default group `["card.<bullets_key>", "<title_key>", "<bullets_key>"]`.

## layout.json is an OVERRIDES layer

The renderer's design is the default; layout.json only speaks where the user
moved/resized/recoloured something (`positions`, `shapes`, `boxes`, `tables`,
`groups`, `endnote_order`, and the two stylesheets: `textStyles` — named
text styles a slot/box/table wears with `use` — and `objectStyles` — named
looks for a `shape`, `box` or `table`, each style saying its `kind`; an
object says `use: "<name>"` and its own keys still win, see
`docsync/INDESIGN_PARITY.md`). An empty file = the pristine design. Don't
hand-place by guessing inches — set a sensible default in the renderer and let
the user drag.

## Placement: nothing clashes

Two elements fighting for the same inches is the defect a reader sees before
any other. The discipline, in order of preference:

1. **The flow cannot clash — prefer it.** Content rendered in the renderer's
   own flow (slots, `graphic()`, `card()`, sections) lays out around itself;
   there is nothing to collide with. Reach for `addTextBox` / `addShape` /
   absolute placement only for genuine annotations — a callout, a stamp, a
   label riding a chart — never as a substitute for putting content in the
   renderer.
2. **Measure before you place.** Never guess inches. `inventory()` returns
   every element's bounding box in page inches; read the geometry, pick a
   spot that is actually empty, keep ~0.15in clear of neighbours, and stay
   inside the binding's `margins`. A default that lands "roughly there" and
   waits for the user to fix it is a clash you shipped.
3. **Group what belongs together.** Overlap inside a group is composition —
   `audit` deliberately skips it; the same overlap ungrouped is a collision.
   A lockup built from pieces (rect + text box + icon) gets a `groups` entry
   the moment it exists, not later.
4. **`audit` is the gate, and it must come back empty.** After any build-out
   or placement pass, run the pilot `audit` verb and fix every issue:
   `overlap` (two placed movables sharing >20% of the smaller), `covers-flow`
   (a placed box/table/dragged element parked on flow prose or a flow
   graphic), `off-sheet`, `print-overflow` (Save refuses this one outright),
   `rule-through-glyph`, `orphaned-group-member`, `uncited-source`,
   `immovable-text` (words that type in a box nothing can move — a renderer
   fix: give the slot a `data-el`, see "A slot is not a box"). "Fix"
   means move to clear space or group with intent — never shrink text under
   the legibility floor or hide an element to dodge a finding.

A handoff with a non-empty `audit` is not done, exactly as a conversion with
`[editability]` findings is not done.

## Moving cited text (footnotes travel with it)

A citation is the literal token `[^source-id]`. Move the sentence WITH its
token — into another slot or a text box's `md` — and endnotes renumber by
first appearance in the new reading order automatically. Mid-move states are
edit-tolerant, publish-strict: an uncited source, a typo'd token (renders a
red ? naming the missing id), and an emptied bullet list all RENDER in edit
mode and REFUSE at publish. Never retype a token by hand — copy it exactly.

## Piloting the editor programmatically: `window.docsync.api`

When YOU (an AI, a script) are the one making changes in an open editor,
don't click and drag — drive the pilot API. It is the editor's own verbs,
blessed and held stable (`tests/editor/pilot-api.spec.js` and
`pilot-verbs.spec.js` are the executable contract). Same safety as the UI:
every mutator runs `pushHistory()` first (⌘Z undoes a pilot like a human),
writes land through the one `render()` with all its validation, and every
verb returns plain JSON — geometry in page INCHES — so no screenshot
round-trips.

**Prefer HTTP to a browser eval.** `POST /__pilot` relays a verb to the open
editor, so the whole loop is `curl` — no browser extension, no JS-string
escaping, no dependence on which tab is fronted. The verb still runs *inside*
the editor through `docsync.api`, so it is not an out-of-band write:

```bash
curl -s localhost:8010/__pilot -H 'Content-Type: application/json' \
  -d '{"project":"budget-primer","verb":"setSlot","args":["whopays.p1","…new markdown…"]}'
```

`{ok:true, result:{…}}` wraps the verb's own answer; `{ok:false}` means the
relay failed (no editor tab holding the live stream, or it never answered).
The same thing over MCP is `pilot(project, verb, args)` in
`docsync/mcp_server.py`, which unwraps the envelope for you.

Requires an editor tab open on that project. A hidden one serves too (a
background tab, a Chrome window behind another window, the app's folded
browser pane) while no tab of the same report is in view. A refusal says
which project it looked for, whether an editor of it is open at all, and
which projects do have one: an op that names no `project` goes to the
default, which is the usual reason for "no editor of … is listening".

Only when neither is available (no server) do you fall back to a JS eval in
the editor's top window. If you do eval, put SEVERAL `await docsync.api.*`
calls in ONE eval — each eval is a full round trip, and they compose fine.

Start with `inventory()` (or the cheaper headless `/__inventory`); act by the
ids it returns:

| verb | does |
|---|---|
| `status()` | `{dirty, editing, page:{w,h,pageless}, overflow, selected}` — cheap, poll it |
| `inventory()` | every page: elements `{id, kind, box, locked, text}`, slots `{key, text}`, plus sources and status |
| `audit()` | **every mechanical layout problem as data** — see below |
| `preflight()` | `audit()` plus `missing-image`, `low-res`, `no-alt`, `low-contrast` (WCAG AA, against what is painted behind the words) and `font-failed`, each with a `severity` — the Preflight panel's list |
| `hyperlinks()` / `checkLinks()` / `changeLink(old, new)` / `linkBareUrls()` | every link by address with its uses and `state` (`ok`/`broken`/`unverified`/`unchecked`); `checkLinks` asks the local server; `changeLink` rewrites an address everywhere, sources too; `linkBareUrls` links bare addresses in words |
| `getSlot(key)` / `setSlot(key, md)` | a slot's markdown, read / replaced (renderer's grammar applies) |
| `setBoxText(id, md, {keepStyle})` | a TEXT BOX's words — they live in layout.json, so `setSlot` cannot reach them. A card's look often lives in the md (`**[$2,000]{size=24 color=#1F2A44}**`): plain new words go back inside a style the old words wore end to end (`keepStyle: false` for plain); any other markup lost is named in the answer (`style: 'dropped'`, `style_dropped`, `was`) |
| `replaceText(id, find, replace, {all})` | change words INSIDE a text box's markdown, so the runs around them keep their look; `find` matches the md once (or every match with `all: true`), a miss answers with the md |
| `skew(id, deg)` / `wrap(id, side, shape)` | shear ±60° on any placed thing; a wrapped object's `shape`: `box`, `contour` (the picture's outline) or `ellipse` |
| `defineLayer(name, {hidden, locked, rename})` / `toLayer(ids, name)` / `dropLayer(name)` | document layers, first created at the back; hidden = not drawn anywhere, locked = refuses moves |
| `setGrid({increment, start})` | the baseline grid (pt, in); a style sits on it with `setStyle(key, {grid: true})` |
| `masterOverride(id, on)` | change one page's copy of a shared-layout item (`'text.folio@3'`) without the others; `false` puts it back. Tables may be shared-layout items and anchors too |
| `addPath({page, d, x, y, w})` / `setPath(id, {points \| d \| set, closed})` | `addPath` also takes `d`, an SVG path (several outlines become one path with holes) (M L H V C S Q T A Z; arcs become curves): `w` or `h` fits its points to that many inches at `x, y`, else a unit is `scale` inches (1/96 by default). `setPath` redraws a path that exists and keeps its id, look, stacking and group: whole `points`, a `d` (fitted to the box it had), or `set: [{i, x?, y?, in?, out?}]` to move single points (a `null` handle makes a corner). `inventory()` lists a path's points in page inches under `path`. Refused on a rotated or skewed path |
| `nudge(ids, dx, dy)` | move BY inches (right and down; negative left and up). Positions and sizes hold 0.001 in, so `nudge([id], 0.003, 0)` closes a hairline. In the editor: arrows 0.01 in, Alt 0.001, Shift 0.25; zoom goes to 800% |
| `flatten(id)` | a Pathfinder compound becomes ONE pen path: its real outline, with holes as `rings` (further outlines `read` lists under `path.rings`; `setPath` reaches a point of one with `set: [{ring: 1, i, x, y}]`). Also turns a rectangle, ellipse, triangle, arrow, polygon or star into a path, any rotation worked into the points. Keeps the id, look and stacking. Flatten when the outline needs a stroke that follows the real edge, or points to adjust; `pathfinder` now takes rotated shapes too. |
| `addPath({page, points, closed})` / `pathfinder(ids, op)` / `release(id)` | pen paths (points in page inches, handles as offsets) and Pathfinder (`union` / `subtract` / `intersect` / `exclude`; the lowest shape is the back) |
| `fit(id, mode, align?)` / `fitFrame(id)` | how a picture sits in its frame, on a designed image or a box that is one picture: `cover` fills the frame, `contain` shows it all, `fill` stretches, `none` is actual size; `align` anchors it (`top left` … `bottom right`); `null` clears. The frame keeps its size. `fitFrame` makes the frame's height follow the picture |
| `thread(a, b)` / `unthread(id)` | threaded frames: a's words continue in b when they run out of room (b's own words join the story's end; every frame keeps a fixed `h`). The FIRST frame holds the story, so `setBoxText` on it retexts the whole thread. `audit()` reports `overset` when the last frame overflows. `unthread` removes the empty frames after the break. Nothing that acts may be in a thread except the endnotes section as its FIRST frame, which runs on only into empty frames (`continueEndnotes()` makes them) |
| `describeImage(host, words, src?)` | an image's alt text, written into the markdown that holds it (a text box id or a slot key; `src` picks one of several; `''` = decoration). `audit()` lists every image still described by its file name as `alt-is-filename` — Insert image writes the file name, so describe each image you place |
| `setStyle(key, patch)` | typography for a slot key or `'text.N'`: `{size, font, weight, color, tracking, leading, italic, underline, align, case}`, and the paragraph keys `wrap` (`balance`/`pretty`), `hyphenate`, `keep` (`together`/`next`), `figures` (`tabular`, `tabular-lining`, `lining`, `oldstyle`…), `smallCaps` (`small`/`all`), `ligatures: false`, `dropCap` (2–5 lines), `list: {marker, color, indent}`, automatic formatting `grep: [{pattern, style, case?}]` and `nested: [{style, through}]` (a named text style put on every match / on the start of each paragraph — the style must exist), paragraph rules `ruleAbove`/`ruleBelow` `{color, weight, offset, length}`, `shade`, `paraBorder`, `paraPad`, and `widows` / `orphans` (1–9 lines), `wordSpacing` (em), spacing in inches `spaceBefore`, `spaceAfter`, `indent`, `hang`, `indentLeft`, `indentRight` (they act on the paragraphs, never move a box), `tabs: [{at, align, leader}]` (tab stops: inches, `left`/`right`/`center`/`decimal`, leader `.`/`-`/`_`/`·`; a tab in the markdown is a real tab), and the character keys `strike`, `shift` (baseline shift, pt), `features` (OpenType tags: `frac`, `ordn`, `zero`, `ss01`…); `null` clears one. All of them can live in a named style (`defineStyle`) |
| `splitCell(id, r, c, 'h'\|'v')` / `tableToText(id)` / `defineCellStyle(name, look\|null)` / `cellStyle(id, [[r,c],…], name\|null)` | split a cell (a merged one gives its grid back), turn a table into tab-separated text, and named cell styles (`fill`, `color`, `align`, `valign`, `bold`, `italic`, `inset`), worn by `use` |
| `setTable(id, patch)` / `mergeCells(id, r, c, rows, cols)` / `unmergeCells(id, r, c)` / `textToTable(boxId, sep?)` | a placed table's look and structure: `colAlign` (one entry per column, `left`/`center`/`right`/`decimal`/null), `headerRows`, `footerRows`, `footerFill`, `inset` (inches, one or `[t,r,b,l]`), `valign`, `rowh` (one per row, inches or null), `bandStroke {w, color, style}`, `headerCols`, `bandCols`, `bandColStroke`, `band`, `fill`, `border`, `merges`; null clears a key. A cell's own `align`/`valign`/`inset` (in `cells`) beats the table's. `textToTable` turns a box's lines into a table in its place |
| words, not a verb | **tokens** in any slot's or box's markdown: `{page}` `{pages}` `{section}` (running header) `{title}` `{date}` `{contents}` (a contents list of the headings after its page) `{pageof:<slot key>}` ("see page …") Breaks: `{break:line}`, `{break:optional}`, `{break:column}`, `{break:frame}` (the last two move their paragraph). `{span}` at the start of a paragraph in a multi-column box runs it across every column (a heading over both). Special white space and hyphens are the plain Unicode characters (U+00A0, U+2011, U+2003, U+2002, U+2009, U+200A, U+2007, U+00AD).. Filled after layout by `layout.VARS_JS`. **Character style**: `[these words]{.Style Name}` puts a named text style's letterform keys on a run inside a paragraph; `styles()` counts runs, `dropStyle` unwraps them |
| `stepRepeat(ids, count, dx, dy)` | Step and Repeat: `count` copies of each shape / text box / placed table, each dx, dy inches on from the last |
| `setMargins({top, bottom, left, right, columns, gutter} \| null, master?)` / `createGuides({rows, columns, gutter, fit})` | margins and columns as editor guides that objects snap to (no published change); `createGuides` adds a grid of ruler guides fitted to the `margins` or the `page` |
| `findChange({find, change, grep, cased, whole, inStyle, applyStyle})` / `fontsInUse()` / `replaceFont(from, to)` | Find/Change: `grep` makes `find` a regular expression and `change` may use `$1`; `inStyle` limits it to text wearing a named style; `applyStyle` wraps each change in that character style. Returns `{hits, places}` |
| `links()` / `relink(oldSrc, newSrc)` | every placed picture by file (uses, pages, pixel size, effective ppi, `missing`); relink swaps a file everywhere it is used |
| `colours()` / `replaceColour(from, to)` / `nameAllColours()` | every colour layout.json sets, by value with its uses and swatch; replace one everywhere; make swatches of the unnamed ones and link their uses |
| `loadStyles(project, {textStyles, objectStyles, cellStyles, swatches, variables})` | take another report's styles: per kind `'add'` (default), `'replace'` or `'skip'` |
| `unusedStyles()` / `dropUnusedStyles(kinds?)` / `duplicateStyle(scope, name, newName?)` | text, object and cell styles and swatches nothing uses (worn, a default, or built from by a style in use); delete them (`'text'`, `'object'`, `'cell'`, `'swatches'`, all when omitted); copy a style under a new name |
| `overrides()` / `clearOverrides(key \| [keys] \| null)` / `highlightOverrides(on)` | text whose own keys differ from the style it wears; take them off (null = every one); outline them in the editor (never published) |
| `defaultStyles()` / `setDefaultStyle('text' \| 'box' \| 'shape' \| 'table', name \| null)` | the styles new text boxes, boxes, shapes and tables wear (`layout.defaultStyles`; editor-only, no published byte) |
| `clearTransforms(id \| [ids])` | rotation, skew, flip and scale back to none; place and size kept |
| `quickApplyItems(q?)` / `quickApply(q)` | Quick Apply: what ⌘↩ offers for the selection (styles, swatches, commands), best match first; apply the best match |
| `roundCorners(id, r, [indexes]?)` | a live corner radius (inches) on a path's corners — every one, or the outline points named; 0 takes it off; a rectangle, triangle, arrow, polygon or star becomes a path first |
| `simplifyPath(id, tolerance?)` / `offsetPath(id, by, {join?, copy?})` / `outlineStroke(id, {cap?, join?})` | fewer points for the same outline; a closed path grown or shrunk by inches (`copy: true` leaves a halo behind it); a stroke as a filled shape |
| `repeatAround(ids, count, cx, cy, angle?)` / `repeatGrid(ids, cols, rows, dx, dy)` | `count` in all around a centre, each turned; cols by rows in all — one undo step |
| `recolor(id, {type: "pattern", pattern, color, bg?, size?, weight?, angle?})` | a pattern fill: `stripes`, `grid`, `dots` or `checks`; `size` is the tile in inches |
| `wrapToShape(id, shapeId, {remove?})` | the text beside a wrapping object follows a closed shape drawn over it (`wrap(id, side)` first; `wrap(id, side, 'box')` undoes it) |
| `defineSymbol(name, ids \| null)` / `placeSymbol(name, {page, x, y, w?})` / `detachSymbol(id)` | linked symbols: shapes, text boxes and placed pictures defined once and placed many times; an edit to one instance reaches the others, place and size stay its own; a copy of a whole instance (duplicate, stepRepeat, repeatAround, repeatGrid) is an instance too; define and place may share one batch |
| `importSvg({svg, page?, x?, y?, w? \| h?})` | an SVG file's text as editable shapes: one pen path per drawn element (transforms, holes, colours and opacity kept), grouped; `leftOut` names what was dropped (text, pictures, gradients) |
| `textOnPath(id, {text, size?, font?, weight?, italic?, color?, tracking?, align?, at?, shift?, reverse?} \| null)` | words along a path, an ellipse or a line (a seal: one ellipse over the top, a second with `reverse: true` along the bottom); a partial object changes only what it names |
| `shapeImage(id, {src, fit?, align?} \| null)` / `pasteInto(shapeId, pictureBoxId)` | a picture inside a closed shape, clipped to it; Paste Into moves a picture box's picture in and drops the box |
| `stories()` | every slot and text box as markdown, page by page in reading order (the Story editor) |
| `library()` / `saveToLibrary(name)` / `placeFromLibrary(name, {x, y}?)` / `dropFromLibrary(name)` | the library of reusable pieces, with the styles and swatches they wear |
| `mergeLayers([names], into)` / `dropUnusedLayers()` / `selectLayer(name)` | layer housekeeping: move what is on layers onto one and drop them; drop empty layers; select what is on a layer |
| `fade(id, {angle?, from?, to?} \| null)` | fade to clear (gradient feather) on a text box, table or placed piece; 180 fades toward the bottom |
| `align(ids, mode, {to?, key?})` | Align left / hcenter / right / top / vcenter / bottom; `to` auto / selection / key / page; `key` (one of ids) stays still; returns the boxes after |
| `distribute(ids, 'h' \| 'v', {gap?, key?})` | no gap: spread evenly (3+); `gap` in inches: that exact space, out from the key or the first (2+) |
| `keyObject(id \| null)` / `alignTo(v?)` | the key object in the current selection; the Arrange strip's Align to (remembered per editor) |
| `notes()` / `setNotes(key, [texts])` | writers' notes: HTML comments in a slot's block, never published; `setNotes` replaces a slot's notes and leaves its words alone |
| `flip(id, 'h'\|'v'\|'hv'\|null)` | mirror a shape, box, table or placed piece |
| `setVariable(name, text \| null)` | a text variable: `{var:name}` in any words shows the text, so a bill number used forty times changes once |
| words, not a verb | **linked text**: `{text:<slot key>}` or `{text:text.N}` repeats that slot's or box's first paragraph, kept in step at every render |
| `setPageSection(sheet, {start, style, prefix} \| null)` | page numbering from that sheet (1 = first in reading order): `decimal`, `lower-roman`, `upper-roman`, `lower-alpha`, `upper-alpha`, a start and a prefix; `{page}`, `{pageof}` and the contents follow |
| `setReadingOrder(page, ids \| null)` | the order a screen reader and the tagged PDF read a page's objects in; the rest follow. The PDF export is tagged and bookmarked from the headings |
| `defineSwatch(name, hex \| gradient \| null)` / `setCondition(name, on)` | named swatches (any colour may then say `"@Name"` or `"@Name 40%"`; a gradient swatch only in a fill) / conditional text (`[words]{?name}`; `print` and `web` are built in) |
| shapes, not a verb | a text box may carry `vAlign` (`top`/`middle`/`bottom`/`justify`) and `firstBaseline` (`leading`/`ascent`/`cap`/`x`); `addShape` kinds also include `polygon` (`sides`), `star` (`points`, `inner`) and `qr` (`data`, a link up to 213 bytes); a rect may carry `corner: bevel\|inset` with `r`. Effects on boxes, tables and placed elements: `glow`, `innerShadow`, `innerGlow` `{size, color, alpha}`, `feather` (inches). `{caption:<id>}` in words is that image's description |
| `place(id, {x,y,w,h})` | move/size in inches — placer's coordinate correction, clamps to the page like a drag; returns where it really landed |
| `transform(id, {ref?, link?, X?, Y?, w?, h?, sx?, sy?, scale?, rot?, turn?, flip?})` | the **Control bar's** object fields, by the bar's own code (`applyFrameChange`), all about one reference point `ref` (`tl t tr l c r bl b br`, default `tl`): `X`/`Y` put THAT POINT at those page inches (`place` moves the top-left only); `w`/`h` size in inches (`link:true` keeps the ratio); `sx`/`sy` resize by a PERCENT (50 = half); `scale` is a DRAWING's size as a percent (20–500; drawings have no w/h in the bar); `rot` sets the angle, `turn` ADDS (`turn: 90` is the bar's quarter-turn); `flip: 'h'\|'v'` MIRRORS (a toggle, as the bar's buttons — `flip(id, 'hv' \| null)` sets it outright). One undo step; refused if locked or not drawn yet (add in one call, transform in the next). Returns the reference point, size, scale, rot, flip |
| `setFrame(id, {cols?, gap?, pad?, vAlign?, firstBaseline?})` | a TEXT BOX's own frame, the bar's text-frame group: `cols` 1–4, `gap` (gutter) and `pad` (inset) in inches 0–2, `vAlign` `top\|middle\|bottom\|justify`, `firstBaseline` `leading\|ascent\|cap\|x`; null (or `top`/`leading`) takes one back to its default. Not a picture box (`fit`) |
| `setRun(target, {find, nth?, caretAfter?}, {size?, lead?, track?, kern?, font?, weight?, color?, case?, smcp?, strike?, shift?})` | **character settings on selected words** (`[words]{size=14 lead=18 track=50 kern=-20}` in the markdown, what `applyCharRun` writes; also `font="Lora" weight=700 color=#C0392B case=upper smcp=small strike=1 shift=2` — a family from the font list, a weight it has, a hex colour, upper/lower/title, small/all, strike true/false, baseline shift in points ±24, each meaning what the text-style key of that name means). `target` is a slot key or a text box id; `find` is the words as they READ (run wrappers unwrapped; a phrase split by `**bold**` or a link marker is not found whole), `nth` the n-th match. **Units: `size` and `lead` in POINTS (size 7.9 or more — the 10.5px floor; a multiple like 1.4 is not points), `track` and `kern` in whole THOUSANDTHS OF AN EM** (50 loosens, -50 tightens); null takes a key off. **Kerning is the space after a character, so a pair is `{find: 'AV', caretAfter: 1}` with `{kern: -60}`** (caret patches take `kern` only). Runs are split and merged as the bar does; refuses words ending inside a bold/italic marker, brackets or line breaks. Read the result back with `getSlot` / `stories()` |
| `setType(key, {size?, lead?, leadX?, track?, …setStyle keys})` | `setStyle` in the **bar's units** for a slot, text box (`text.N`) or table: `size` POINTS (the style stores px = pt ÷ 0.75), `lead` POINTS or `leadX` a MULTIPLE of the size (the style stores a multiple), `track` THOUSANDTHS OF AN EM (the style stores px of letter-space = track/1000 × size px); null clears; every other key passes through (font, weight, color, case, align, shift (pt, ±24), spaceBefore/spaceAfter/indent/indentLeft/indentRight/hang (inches), hyphenate, dropCap, list, smallCaps, strike, grid…). Returns the style and `bar: {size, lead, track}` in the bar's units. A plain `setStyle` takes the style's own units: **size px, tracking px, leading a multiple** — that is the unit trap |
| (reads) | `inventory()` elements carry what the bar shows, only where it is not the default: `xf: {rot, skew, flip, scale%}`, `alpha`, `r` (rect corner, inches), `fit: {mode, align}`, `frame: {cols, gap, pad, vAlign, firstBaseline}`, `style` (a text box's own keys) and `type: {size pt, lead pt, track thousandths}` (also on every slot) |
| `recolor(id, fill)` | shape/box/mark id or `'page.<pid>'`; `null` resets to the design |
| `rotate(id, deg)` / `lock(id, on?)` | rotate about the centre (0 clears) / lock out dragging and `place()` |
| `master(page, name)` / `masterFrom(page, name)` / `detachMaster(page)` | master pages — **the person sees these called "shared layouts"**, so say that when you report what you did: a page uses a named set of boxes+shapes (`layout.masters`); `masterFrom` MOVES the page's own items into a new master; a master item renders as `<item>@<page>` and edits as ONE thing across pages (`setBoxText('text.folio@3', …)`); `{page}` in a master box is each page's number |
| `wrap(id, 'left'\|'right')` / `wrap(id, null)` | float an ANCHORED box or designed element beside its paragraph so the lines flow around it (a previous sibling in the same flow, never a child); null puts it back on the text. A wrapped object refuses `place()` and drags |
| `anchor(id, slotKey, {edge})` / `anchor(id, null)` | make a text box or designed element FOLLOW a paragraph (top, or `edge:'bottom'`) — it keeps its distance when the text reflows; null releases it where it stands. Not shapes or tables. Own history step; not a batch verb |
| `group(ids)` / `ungroup(id)` | tie 2+ elements so they move as one (membership is exclusive) / dissolve |
| `remove(ids)` / `duplicate(ids)` | the UI's own Delete and Duplicate, selection handled for you |
| `addTextBox({page,x,y,w,h,md,style,fill})` | returns `'text.<n>'` for further verbs |
| `addChart({page,x,y,w,h,chart})` | a chart the Chart panel opens, as the Chart tool places it; `chart` is the panel's spec (`{type, labels, series: [{name, data, type?, axis?}], title, legend, values, format, rules, labelAngle, …}` — `null` in `data` is a gap); omitted, the tool's starter chart. Returns its id for `setChart`/`place`/`group` |
| `addTable({page,x,y,w,rows, …setTable keys})` | a table as the Table tool places it, cells and look up front: `rows` (numbers become text, ragged rows are padded), plus `headerRows`, `footerRows`, `merges`, `colw`, `colAlign`, `band`, `headerFill`, `cells`… Returns `'table.<id>'` |
| `addShape({page,kind,x,y,w,h,fill,stroke,sw,z,rx})` | a Shapes-panel shape (`rect\|ellipse\|line\|triangle\|arrow`) on ANY page — the way a hairline rule or panel lands on a page `duplicate()` can't reach |
| `applyScheme(idOrHex)` | retint the report to another house scheme ('slate' or a hex) — every use of the current topic colour swaps, one undo step; the Colors rail panel's Apply |
| `addPage(at?)` | blank page; returns its id |
| `duplicatePage(page)` | the strip's Duplicate page: a new page right after it, carrying the movable layer AND — for a designed page or a copy of one — the page's content as its own `copy.<id>.*` slots and elements (see `docsync/pagecopy.py`). Returns `{page, copied}`. Own history step; not a batch verb |
| `removePage(page)` | take a page out: a blank page is deleted with what is on it (`removed` lists the ids); a designed page is left out of the page order and stays in the strip's Hidden group (`hidden: true`). One undo step; the last page is refused. Not a batch verb |
| `addSource(id, text, url)` / `addEndnotesSection()` | declare a source (cite via `[^id]` in slot text) / the synced endnotes section. The section's box words are only its heading: `setBoxText(id, '')` leaves the list with no heading (for one set as its own box), and spacing in its style goes under the heading, never under each note |
| `editSource(id, {text, url})` | rewrite one source's citation and/or link (a field left out keeps its value; url `''` drops the link). The endnote on the page, the Sources panel and any citation pop-up all draw from that one `[[sources]]` line, so they follow; the id, its `[^id]` citations and its number stay put. An empty citation is refused. On the page a person does the same by clicking the endnote |
| `continueEndnotes()` | a list longer than its page runs on onto a NEW page after it: a frame there at the same width threaded after the section's last frame, the page's footer copied, every frame sized to its page. Call again for a third page. `audit()`'s `print-overflow` on the section says when; the composer does this by itself for a long list. Own history step |
| `batch(ops)` | `[{verb, args, as?}]` — one history entry, one render. See below |
| `undo()` / `redo()` | the same history a human's ⌘Z walks |
| `save()` | presses the real Save; refuses (with the pages named) while content overflows the print cut. Push stays with the human |

Mutators refuse while an inline text editor is open (`editing`) — close it
first. Coordinates clamp to the sheet, so read the RETURNED box rather than
assuming the request landed verbatim. `remove`/`duplicate`/`addPage`/
`addEndnotesSection`/`continueEndnotes` push their own history internally and
cannot join a batch; call them singly.

**`batch()` — the multi-edit fast path.** Verbs: `setSlot`, `setBoxText`, `replaceText`, `describeImage`,
`setStyle`, `place`, `transform`, `setFrame`, `setRun`, `setType`, `recolor`, `rotate`, `lock`, `group`, `ungroup`,
`addTextBox`, `addShape`, `addChart`, `addTable`, `addSource`, `editSource`. Name an op with `as` and later ops can say `'@name'`
wherever an id goes — a bare string, an object value, or an item of a list
(`group(['@chart', '@caption'])`) — so create-then-place is ONE call:

```js
await docsync.api.batch([
  { verb: 'addTextBox', args: { page: 3, x: 1, y: 1, w: 2.5, h: 1, md: 'Note' }, as: 'note' },
  { verb: 'place',      args: ['@note', { x: 3, y: 2 }] },
  { verb: 'setStyle',   args: ['@note', { size: 11, color: '#52796F' }] },
])
```

ALL-OR-NOTHING throughout: ops without refs validate before anything mutates,
and a `@ref` op (which cannot be validated until its referent exists) is
validated at apply time — if it fails, the whole batch is rolled back from the
snapshot and the history entry withdrawn. Refs point BACKWARDS only. The
ENGINE is the last check: a batch whose result it will not build (a chart
spec it refuses, column widths that do not match the columns) is rolled back
and answered `{ok: false, error: "the engine would not build the result… —
<its LayoutError>"}`, never `ok` over "This draft does not build".

**A chart or a table is something you MAKE with a verb, not write behind the
editor.** `addChart` / `addTable` land the same objects the toolbar's tools
do, so the person gets the Chart panel, the Table panel, right-click rows and
columns, double-click to retype a title, label, legend entry or reference-line
label — everything they get for one they drew. A figure and its caption are
one batch: `addChart` + `addTextBox` + `group`.

**`audit()` — stop screenshotting for geometry.** Returns
`{issues:[{kind, page, ids, box, note}], counts}` for: `print-overflow` (the
same truth `save()` refuses on), `off-sheet` (a placed element past the page
edge — read from the layout store, because the page visually CLIPS exactly
what you are looking for), `overlap` (>20% of the smaller element covered;
grouped pairs are skipped, being composition not collision, and so is
anything set on a page's BACKDROP — a picture or shape covering at least 90%
of the page and standing behind it, like the report template's cover photo;
brought to the front, or short of the page, it counts again),
`orphaned-group-member`, `uncited-source` (blocks publish), and
`immovable-text` (a slot with no `data-el` on or around it, per page). Reserve
screenshots for taste — and when you want one, `POST /__export` with
`{fmt:'png', page:N, scale:0.25}` returns a single ~50KB page instead of a
full-resolution zip of the whole document. With no `content`/`layout` in the
request it builds the OPEN editor's draft, unsaved edits and all (it asks the
editor through the relay; `tab` aims it), and `saved: true` builds the files
on disk instead. `X-Primer-Draft` on the answer says which it built
(`editor`, `saved` or `request`), and `docsync.api.draft()` hands over the
same pair as JSON.

**Headless (no browser): `GET /__inventory?project=<id>`.** The same document
as data, from the FILES rather than the DOM — every slot's full markdown (not
the browser's 80-char snippet), every source with its citation count, the
geometry of everything placed, and unless `&elements=0`, every addressable
element/slot/fill id plus the page count (discovered by an edit-mode render,
cached per build). `docsync/mcp_server.py` wraps it as a stdlib-only MCP
server — `list_reports`, `status`, `style_guide`, `inventory`,
`get_slot`, `search`, `uncited_sources`, plus `pilot` for the writes.

The boundary worth knowing: layout.json stores geometry only for things
somebody PLACED, so an unmoved designed element has ids here but no
coordinates — those exist only once a browser lays the page out, which is
what `docsync.api.inventory()` (or `pilot` calling it) measures.

**Never write those files behind an open editor's back.** It holds the
document in memory, so an out-of-band write is overwritten by its next Save,
silently and un-undoably. That is exactly what `/__pilot` avoids: it does not
write from outside, it asks the editor to make the edit itself. Decide WHAT to
change with the read tools; make the change with a verb.

Reserve real clicks for what the API doesn't cover, and screenshots for
visual judgement only.

## "Make me a report from this text" — the house-style build-out

The Appleseed house style is DATA, not lore: `docsync.templates.style_guide()`
returns the fonts, page metrics, colour schemes and every pattern — section
heading, hairline, body, callout, pull-quote, figure caption, footer — as the
exact `style` dicts `addTextBox`/`setStyle` accept and `addShape` arguments.
It rides along on `GET /__templates`, and the MCP server serves it as
`style_guide`. Read it first; never invent fonts or sizes.

The flow when a user hands you text and asks for a report:

1. **Write the document as markdown first, then scaffold WITH it** — one
   call lays the whole thing out on the template's pages
   (`docsync/compose.py`): `# title`, optional `Subtitle:` / `Date:` /
   `Author:` lines under it, the paragraphs before the first `##` as the
   executive summary, each `##` a section page in the house pattern
   (headline, hairline, bold-caps lead-in, body, footer), `###` a
   subheading in the topic colour, `> ` a pull quote, bullets as a list,
   `[^id]` citations with `[^id]: Source — https://…` lines anywhere.
   The contents page and `[[sources]]` are filled from it.
   - no editor open: `python3 -m docsync.new --id <slug> --template
     appleseed-report|appleseed-brief [--scheme blue|slate|teal|charcoal]
     --text report.md --build`
   - the editor app running: `POST /__scaffold {slug, name?, template,
     scheme?, text}` — or the local MCP server's `new_report` tool, the
     same call.
   Pagination is an estimate on the generous side; the page is
   `overflow:hidden`, so step 3 is not optional.
2. **The devices the template keeps**: page 3's callout, pull-quote and
   chart placeholder stay when the summary fits beside them — fill them with
   `setBoxText`, replace the chart with the Chart tool, or `remove` them.
   A page whose text the estimate got wrong is fixed with `place`, or a
   paragraph moved onto `addPage`.
3. **Check with `audit()`**, fix what it names (overflow first), then
   `save()`. Push stays with the human.

Building page by page by hand — `addPage(<current page count>)` then one
`batch()` of `addTextBox`/`addShape` per the style guide's patterns — is
still how a section is added to a report that already exists.

## Editing the editor itself (`edit.html`)

It is written as several files (`edit.html` plus the areas it includes from
`docsync/editor/parts/`, e.g. `parts/editor.css`, `parts/pdf.js`) and served as
ONE: `docsync/editor_source.py` inlines the parts wherever the editor is staged
or shipped, so it is still one classic script — a syntax error in any part
kills the ENTIRE editor, which hangs at "loading the render engine…" with no
console error. After ANY editor change run a boot test (`npx playwright test boot-errors.spec.js`)
or at least `node --check` its inline script (`tools/test_render.py` does).
An isolated DOM check that a feature works is NOT proof the file still boots.

## Build & serve rules

- Each binding in `docsync.yml` names its ONE build command; run that, never
  hand-edit generated output (the rendered HTML, the staged `<dir>/engine/`).
- Re-stage after engine changes: `python3 -m docsync.stage --id <id>`.
- Never start or kill a dev server the USER owns (a server launched outside
  their login session cannot reach the keychain, so Push breaks) — ask them to
  relaunch their launcher app instead. Test servers on other ports are fine.
- If an editor origin wedges ("localhost won't load", server healthy), the
  escape hatch is `<origin>/reset.html` — it unregisters the service worker,
  drops caches, and reopens the editor.

## Bringing in an existing static page (e.g. a Squarespace embed)

`projects/rxkids/` is the pattern: copy the original HTML in untouched
(`original.html`), stage it via `editor.engine` in docsync.yml (the browser's
virtual filesystem only has what the manifest lists — a renderer reading a
file it forgot to declare fails with no file-not-found on disk to explain it),
and have `render_report.py` wrap its `<style>`/`<body>` almost verbatim in ONE
`section.page` sized to the page's own natural footprint (measure
`scrollHeight` first) rather than a print page. That gets it OPENABLE with
zero content loss. Making pieces of it editable — moving copy into slots,
wrapping art in `graphic()`/`card()` — is a separate, later pass.

Known interop quirk: scroll-triggered reveal animations (an IntersectionObserver
or scroll-listener that adds an "active"/visible class) may not fire inside the
editor's iframe the way they do on the live site — confirmed on rxkids: the
hero (first section) revealed correctly, sections further down stayed at
opacity:0 even after scrolling. Not a build error; a rendering interop wrinkle
worth fixing (or stripping the reveal-gating for the editor context) if it
matters for editing that content.

## Publishing a website project to its own repo

A project whose page is deployed from ANOTHER repo (a GitHub Pages site) is
published by a `publish:` block on its binding — see `docsync/publish.py`. To
make a new website project publish on Save, in this order:

1. **Make the project** — `docsync.scaffold` + `docsync.propose` (+ the stage-two
   pass for tables, citations and figures; `projects/wfc-credits/` is the worked
   example, with `wire_stage_two.py`). The project's own build is an editor sheet,
   NOT the page: it keeps no `<link>` tags and fixes the width.
2. **Say where the page goes** in `docsync.yml`:

   ```yaml
   publish:
     repo: Hawaii-Appleseed/Some-Site       # owner/name, a git URL or a local path
     branch: main                           # the branch the site deploys from
     when: save                             # save | push. NOT `on:` (YAML reads it as true)
     command: >-
       python3 -m docsync.publish_page --id my-page
       --shell "$CIDER_SITE/site/my-page/index.html" --write
     paths: [site/my-page/index.html]       # the only files a publish may change
     message: "docs(site): my page edited in Cider"
     url: https://example.github.io/Some-Site/my-page/
   ```

   `publish_page` renders the project and puts it inside the site's existing page
   (`--shell`), so the live head, fonts and responsive layout stay. `--env K=V`
   tells a renderer to draw the site's own markup (wfc-credits' tables and
   endnotes); `--swap-asset FILE=>URL` turns an image the project carries inline
   back into the site's own URL; `--replace OLD=>NEW` fixes a link. A different
   kind of site writes a different `command` — anything that writes `paths` into
   `$CIDER_SITE`.
3. **In the site repo**, if it has a generator that also writes this page, stop it
   (Census-Forecaster: add the slug to `site/cider-managed.txt`), and make sure a
   push to the branch deploys it.
4. **Choose `when`.** `save` publishes on every Save — the editor's Save is the
   publish, with no review step. `push` waits for the editor's Push button.
5. Check it without GitHub: point `repo:` at a bare clone of the site, run
   `publish.run(...)` (as `test_docsync.py` does), and look at the commit.

6. **The staff hub** publishes the same project once the binding says
   `home: hub`: Publish there commits to `hub/<id>`, and the `Publish sites`
   workflow turns that branch into the public page. The credential is one GitHub
   App installed on the whole organization, its id and private key held as
   ORGANIZATION secrets `PUBLISH_APP_ID` / `PUBLISH_APP_PRIVATE_KEY` — the job mints
   a token for the one target repository each run, so a new site repo needs no
   secret of its own. Also needed: a `name:` on the binding (for `docsync.hub`) and
   an `assets:` path on the editor block (so uploaded images land in the project).
   A source repo other than Cider runs `python3 -m docsync.publish --init-workflow`
   for a caller of a few lines, and is added to the Worker's `ALLOWED_REPOS`.
   `python3 -m docsync.publish --doctor --id <id>` checks all of it.
   Test it without GitHub: `python3 -m docsync.publish --hub-branch hub/<id>
   --site-repo <local bare clone>` from a clone with the hub branch fetched.

The first publish also normalises the page's markup (slot spans, `<b>` for
`<strong>`): one cosmetic diff, then only real edits. Numbers in a published
page are the project's text — a model rerun does not update them.

## Handing over a conversion: the editability contract

**You are checked as you work.** After every Edit/Write you make to a
renderer, a project's content or layout, the engine or docsync.yml, the
PostToolUse hook runs `docsync.check` on the reports that file feeds
(`tools/editability-guard.py`) and blocks with the finding if the change left
anything without a handle; the pre-commit hook refuses the commit the same
way, and CI's required gate runs it again. A non-strict binding may not get
worse than `docsync/editability-baseline.json`. When the hook fires, give the
thing a handle — never quiet it with `editability_ok` or `--allow-raise`. A new
`wip` binding needs its baseline recorded in the change that binds it
(`python3 -m docsync.check --id <id> --write-baseline`).

A converted document (a PDF rebuilt as a renderer, a scaffolded page after
`propose`, any "make this editable" request) is **not done when it renders —
it is done when `python3 -m docsync.check --id <slug>` shows a clean
`edit-mode draft` line AND the binding says `editability: strict`** in
docsync.yml. Strict makes any future finding a build ERROR — CI
(report-checks.yml) fails the push — so the page cannot quietly regress.
Deliberate exceptions (page-number chrome, a data-frozen label) are listed
per exact string under `editability_ok:`, one reviewable decision per line;
never downgrade a binding to `warn` to get past a finding. `docsync.new` and
`docsync.ingest` write `strict` into every project they create;
`docsync.scaffold` writes `wip` (STAGE ONE is expected to be unwired) — the
STAGE TWO pass ends by flipping it to `strict`. The check builds the edit-mode
draft and finds the two shapes of silent uneditability that every earlier net
missed (the audit and the amber notice count wiring that EXISTS, never text
left with none):

- **dead text** — visible strings with no `data-slot`/`data-fixed`/`data-el`
  ancestor: carried-over widget markup, stat cards, footers. Wire them,
  declare measured values with `C.derived(…)`, or call them chrome out loud.
  Reach for `editability_ok` last: it matches on the exact string, so a list
  of tallies there goes stale the first time the numbers are regenerated —
  that is what `C.derived` exists to avoid.
- **frozen prose** — sentences drawn inside an SVG. The graphic moves; the
  sentence can only be changed by editing the renderer. Captions and notes
  render as slots BESIDE the graphic (`C.html`), never inside it — and any
  WORDS that must sit inside the drawing (a legend entry, a step name, a
  bar's caption) go through `blocks.svg_text()`, below, so they edit in place.

Two conversion rules that prevent the warnings in the first place:

1. **Only data-derived marks live inside a chart as literals** (axis ticks,
   tick values). Anything a person would rephrase — a legend entry, a step
   label, a bar caption — is drawn with
   `svg_text(C, "<chart>.<what>", "<the renderer's wording>", x, y, size, fill,
   weight=, anchor=)`: `data-slot` on the `<text>`, words read through
   `C.text_or(key, default)` so a document that never listed the label still
   renders the renderer's wording and publishing does not raise. The editor
   floats a field over the glyphs on double-click (`editSvgSlot`). Captions,
   takeaway lines and method notes stay slots OUTSIDE the `<svg>` (`C.html`).
   A value label may be an `svg_text` too, defaulted from the DATA constant —
   say at handoff that retyping it changes the label and not the bar.
2. **A bar is a chart** — see "Every bar is a chart": `blocks.meter`, with
   every restating number computed from `blocks.meter_values`.
3. **Match the chart to its nature.** A *presentational* chart (numbers the
   user may legitimately retype) should be a native editor chart — a
   layout.json shape `kind:"chart"` (bar/column/pie/donut), fully editable in
   the Chart panel. A *model-driven* chart (numbers reproduced from a
   pipeline, e.g. rxkids-fiscal's TANF figures) stays a `graphic()` with DATA
   constants in the renderer — retyping "$52.1M" by hand would make the chart
   lie — but then SAY SO at handoff: tell the user those figures change by
   re-running the model, not by clicking.

The handoff message itself must state what is editable how: a click in text
types there (the caret goes where you click), a drag moves the box, the
handles resize it, Escape (or shift-click) selects it without typing, a
chart's labels open on a double-click, and which graphics are data-frozen
and why.

## Where code lives

The engine (`docsync/`, `edit.html`, `serve.py`, this skill) is canonical in
the **Cider** repo (formerly primer-editor); report repos vendor copies. Fix engine bugs there
first, then copy over. Report content (its pages, prose, its renderer's
bespoke design) is owned by each report's repo and never flows back.
