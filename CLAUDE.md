# Cider (formerly primer-editor) — the docsync draft editor engine

> The GitHub repo is `Hawaii-Appleseed/Cider` (renamed 2026-09). Hub/relay
> documents were migrated to `Hawaii-Appleseed~Cider~<id>` keys on 2026-09-25;
> the old `~primer-editor~` copies were deleted from R2 on 2026-10-06, and no
> allowlist names the old slug any more. A future repo rename
> needs the same: copy the keys, then (or instead) pin it in `stage.RENAMED`.

> Deeper playbook: the **`report-editor` skill** (`.claude/skills/report-editor/`)
> — load it when building or changing anything a report's user should be able
> to edit. This file is the always-on summary.

## Working here: what anyone can do, and what waits for Devin

This file is read by Devin's sessions and by a colleague's Claude that knows
only what is checked in here. Setup is automatic: Claude Code runs
`tools/setup.sh` when a session opens (SessionStart in `.claude/settings.json`;
after a plain `git clone`, run it once by hand). It points git at `.githooks/`
and checks for Node 22+, python3 with PyYAML, `node_modules` and `gh`, printing
one line only when it changed something or something is missing. Every repo
hook hands on to the person's own machine-wide hook (`.githooks/_chain`), so on
Devin's Mac the global pre-commit runs here too, ʻokina lint included: a staged
fake ʻokina (a straight apostrophe in Hawaiʻi, say) refuses the commit, an editor Save included, until
`python3 ~/.config/git-hooks/okina-lint.py --fix`.

**Anyone with push access to Hawaii-Appleseed/Cider:**

- **Branch**: one git worktree per task, `tools/wt new <name>`: a folder
  `<clone>-<name>` beside the main clone, its own Playwright port
  (`tools/wt port <name>`), `node_modules` linked, setup already run. (Devin's
  `~/scripts/cider-wt` runs this same script.) Claude Code's own worktrees are
  fine too; give Playwright a free `PRIMER_TEST_PORT`. Never `git checkout -b`
  in a folder another session may be using.
- **Test**: `python3 docsync/test_docsync.py` and `npm run test:affected`;
  `npm run test:ci` for anything broad (the whole suite on GitHub; needs `gh`
  signed in). Details under "Rules that bite" below.
- **Land through a pull request**: `main` takes changes only by PR, and only
  once its "Editor tests gate" check passes (a ruleset since 2026-10-21; a
  direct `git push origin main` is refused). `tools/wt land <name>` does it:
  pushes the branch, opens the PR (or reuses an open one) and sets it to merge
  itself when the gate passes (`gh pr create --fill`, `gh pr merge --auto
  --merge`). The 10 test shards run only when the PR touches what they cover
  (docsync/, tests/, the editor shell, serve.py, package.json — the `changes`
  job in editor-tests.yml); otherwise they are skipped and the gate passes
  in about a minute, so a docs-only PR is never stuck waiting on a check
  that will not come. Rebase onto `origin/main` first if it moved. Once it has merged,
  **`tools/wt ship <name>`** does the rest (or `tools/wt land <name> --ship` waits for
  the merge and then does it): vendors into this machine's consumers, vendors the
  editor into a clean copy of the hub's origin/main, commits only what the editor
  change owns, pushes it (a deploy), and removes the worktree. It works from clean
  scratch copies, so the main clone, which the Editor app keeps dirty, is never
  needed. The hub step reads R2, so it is Devin's; `tools/test-ship.sh` tests it
  with stubs. **On Devin's Mac an update to Cider ships to the hub by default
  (2026-11-10):** `tools/wt ship-default on` makes `land` queue a background
  process that waits for the merge and then runs the ship, so nobody has to
  remember it (progress in `~/.cache/cider-wt/ship-<name>.log` and a macOS
  banner; `land <name> --no-ship` skips one landing, `--ship` waits in the
  foreground). A merge made any other way (a colleague's PR, the GitHub
  button) is caught by `tools/wt autoship`, which a launchd agent on Devin's
  Mac (`com.dtomkatsu.cider-autoship`, every ten minutes) runs: once a merge
  that touches what the hub carries has settled for ten minutes it ships,
  while `ship-default` is on, and logs to `~/.cache/cider-wt/autoship.log`.
  Ships take turns (a lock), and `wt ship` never takes a report
  that is NEW to the hub: its engine files alone would be half a report, so it
  waits for its own go-ahead and ships as a commit of its own (the report's
  whole `primer/<id>/` folder and its `projects.json` entry). Devin's own
  sessions land without asking once the tests pass (2026-10-21); another
  person's session lands when its own person says so. A merge to main reaches
  every installed editor (`tools/selfupdate.py` pulls `origin/main` within
  about 20 minutes).
  **`tests/editor/collab-hub.spec.js` runs on GitHub as the `hub` job**
  (since 2026-10-30; before that there was no `staff-updates-internal`
  checkout there and it skipped itself green). `tools/wt land` still runs it locally (one retry) before
  pushing when the branch touches `docsync/editor/`, `collab/`,
  `report2027/tools/serve.py` or `tests/editor/collab*.spec.js` and the hub is
  beside the clone (or at `PRIMER_HUB_DIR`); a failure refuses the landing
  (`--skip-hub-spec` overrides, loudly). The folder beside the clone is only
  read, and at the hub's `origin/main` (fetched first), not at whatever branch
  it has checked out: it is shared and was on a stale feature branch, which
  failed a history test for every landing (2026-11-20). `PRIMER_HUB_REF`
  names another hub ref, `PRIMER_HUB_REF=worktree` serves its files as they
  are, and `PRIMER_HUB_DIR` is still used as it is. No hub checkout: it says so in one line
  and lands anyway. `tools/wt land <name> --check-only` runs just the gate;
  `tools/test-land-gate.sh <name>` tests it.
  **A new editor verb needs a change in the hub, and the `connector` job says so
  on the PR (2026-11-18).** The hub's connector relays the editor's pilot verbs
  to Claude and its own test pins that every verb in `PILOT_BATCH_VERBS` /
  `PILOT_SINGLE_VERBS` is relayed (`PAGE_VERBS` in the hub's
  `functions/api/mcp.js`) or held back on purpose (`HELD` in its
  `dev/test_mcp.mjs`). That test used to be the only check, and it ran in the hub
  after the editor was vendored in, so a verb added here turned the hub's main red
  and held its production deploy back until somebody read the log (addGuide,
  removeGuide and addSpacer: four editor ships, about nine hours).
  `tools/hub-verbs.mjs` runs the hub's `test_mcp.mjs` on a copy of the hub twice,
  with the editor the hub carries and with this one, and fails on a check only
  this editor breaks (a check the hub already fails is reported, not blamed).
  The `connector` job runs it on every editor change and the gate waits for it.
  To land a new verb: put the hub side on a hub branch with the SAME NAME as the
  Cider branch (the job checks that branch out instead of main), then merge the
  hub branch first, or right after, so the hub's main is not left red for long.
  By hand: `node tools/hub-verbs.mjs --ref origin/main` (the hub folder is only
  read; `--ref` because a laptop's hub folder is often on a stale branch).
  `npm run test:hub-verbs` tests the checker.
- An engine commit runs `.githooks/post-commit`, which vendors the engine into
  the consumers THIS machine names in `vendor.local.yml` (gitignored; Devin's
  names `~/BudgetPrimerFinal`). A fresh clone has none, so nothing happens.

**Needs Cloudflare access, which only Devin Thomas has.** Unless you are Devin,
do not try these, make a token, or ask anyone for a key: stop and ask your
person to ask Devin. Each one says so itself when the access is missing.

- Shipping the editor or a report to the staff hub: `python3 -m docsync.hub
  --into <hub worktree>` (its two live checks read R2: a ship that would HIDE
  live words in a slot the renderer stops drawing is refused, and so is one
  whose renderer READS a slot the live report lacks — a seeded room never takes
  a new key from a deployment, so the page would show "new slot" markers;
  `--seed-new` adds those slots to the hub document first, with the project's
  words, through the hub's `POST /api/docs-seed/<room>` — store and room,
  service token from the Keychain). Land the change in Cider; Devin ships it
  to the hub.
- Deploying the relay Worker (`cd collab && npm run deploy` or `npm run
  deploy:staging`), and so `tools/wt stage <name>` for a Cider worktree.
  `tools/wt stage <name> --hub` only pushes a hub branch, which anyone can.
- The hub's `node dev/cf.mjs …` (rollback, restore, backup, staging setup).

Pushing BudgetPrimerFinal publishes the public Budget Primer with no staging in
between: Devin's call, every time.

## Tables in reports are real tables (Devin's rule, 2026-10-19)

Never build tabular data out of `<div>`s and CSS grid in a renderer (UHERO TRC
Table 1 shipped that way and a column of it could not be deleted in the
editor). A table is a table object in layout.json `tables` with `"flow": true`
(`header`, `rows`, optional `headerFill`/`band`/`colw`), drawn where it belongs
by `L.flow_table("<id>", DEFAULT)` — same object, same Table panel, same
right-click rows & columns as a placed table, and it stacks into labelled rows
at phone width. `DEFAULT` only draws while layout.json lacks the entry, and
`docsync.check` flags that (`fake-table`: "drawn from the renderer's default")
along with any 3+ sibling multi-column grid rows (`.row x6 in .rows`; list that
exact line in `editability_ok` if it is genuinely a list, e.g. a contents page).

## Default to driving the editor, not editing files

**A report on the staff hub is changed through the document, never the code
(Devin's rule, 2026-10-28).** "Make this box nicer", "remove that card",
"restyle this section" is a document change: the hub connector's
`read_report`, then `edit_report` (text) or `arrange_report` (remove, place,
recolor, setStyle, addShape, charts, tables) while the report is open in the
editor. It saves in the report itself — no worktree, no PR, no hub push. Do
not edit a report's `render_report.py` / `layout.json`, `docsync/`, or start
`tools/wt new|land` / `docsync.hub` for it; if the editor cannot do it, say so
and ask. `.claude/hooks/guard-report-templates.py` (a PreToolUse hook in
`.claude/settings.json`) DENIES those edits for every session in this repo;
a person who means to work on the code either says so in their message
("change the template", "fix the engine": the hook reads what they typed in
the session, and it opens that session for 2 hours) or runs
`.claude/hooks/allow-template` (a 2-hour window, per person, every session).
Claude never opens it.

The engine, `docsync/**`, is NOT guarded inside a `tools/wt` worktree
(2026-11-10): engine work kept needing an unlock, and a worktree edit reaches
nobody until its PR passes CI. A report's own template and anything in the
main checkout stay locked.

The editor's own UI, `docsync/editor/**`, is NOT guarded (2026-10-28): how
dragging, selecting and typing work is tool work, done in a `tools/wt`
worktree and landed by PR like any other Cider change. It is still never the
way to change one report's look.

When the user asks for a visual/content change — move, resize, restyle,
retext, recolor an element, swap an image, adjust a chart — **drive
`edit.html`** instead of editing `content.md` / `layout.json` / any file
directly. That is what the editor is *for*: a drag writes `layout.json` and
nothing else, Save is a local commit the user reviews before Push, and the
browser session has no reach into `docsync/*.py` or the renderer even by
accident.

**Drive it through `window.docsync.api`, not through clicks.** The editor
exposes a pilot API — one JS eval per action, same safety as the UI (every
verb runs `pushHistory()` first so ⌘Z undoes it, writes land through the one
`render()` with all its validation, and every verb returns plain JSON with
geometry in page inches so no screenshot round-trips are needed). The loop
is: `docsync.api.inventory()` once to learn every element id, slot key and
bounding box, then act by id:

```js
await docsync.api.setSlot('whopays.p1', '…new markdown…')
await docsync.api.place('cover.logo', { x: 1, y: 4 })   // inches; clamps like a drag
await docsync.api.recolor('page.3', '#FFF6D8')          // null = reset
await docsync.api.setChart('bar.idea-4', { points: { Agree: 10 } })  // as the Chart panel
await docsync.api.addTextBox({ page: 3, x: 1, y: 1, w: 2.5, md: 'Note' })
await docsync.api.addChart({ page: 3, x: 1, y: 4, w: 6, h: 3,
  chart: { type: 'bar', labels: ['FY25', 'FY26'], series: [{ name: 'GF', data: [9.8, 10.5] }] } })
await docsync.api.addTable({ page: 3, x: 1, y: 7.5, w: 6, headerRows: 1,
  rows: [['Program', 'FY26'], ['SNAP', '14.75']] })    // any setTable key too
await docsync.api.select('cover.logo')                  // as a click would; null clears
docsync.api.save()      // presses the real Save; Push stays with the human

// Several edits as ONE undo step and ONE render — batch() over separate
// calls whenever the edits are related. All-or-nothing: a bad op refuses
// the whole batch before anything mutates, and a result the ENGINE will not
// build is rolled back and refused with its error (never ok over a broken
// draft). Verbs: setSlot, place, recolor, addTextBox, addChart, addTable,
// group, addSource… — not addPage/addEndnotesSection, which push their
// own history internally and so cannot join one.
await docsync.api.batch([
  { verb: 'setSlot', args: ['whopays.p1', '…new markdown…'] },
  { verb: 'place', args: ['cover.logo', { x: 1, y: 4 }] },
])
```

**Prefer HTTP over a browser eval.** `POST /__pilot` relays a verb to the open
editor, so the whole loop is `curl` — no browser extension, no JS escaping, no
dependence on which tab is fronted. The verb still runs *inside* the editor
through `docsync.api`, so it is not an out-of-band write:

```bash
curl -s localhost:8010/__pilot -H 'Content-Type: application/json' \
  -d '{"project":"budget-primer","verb":"audit"}'
```

Needs an editor tab open on that project; a hidden one (a background tab, a
covered window) serves while no tab of the report is in view. A refusal names
the project it looked for and which ones have an editor open (an op with no
`project` goes to the default). `POST /__export` with no `content`/`layout`
builds that open editor's draft, unsaved edits included (`saved: true` builds
the files on disk instead).

**Without a browser at all** — a CI check, a shell script, an MCP client —
read the document over HTTP: `GET /__inventory?project=<id>` returns every
slot's full markdown, every source with its citation count, the geometry of
everything placed, and (unless `&elements=0`) every addressable element id.
`docsync/mcp_server.py` wraps both halves as an MCP server (stdlib only:
`claude mcp add primer -- python3 docsync/mcp_server.py`) — read tools plus
`pilot`. Don't write content.md/layout.json directly while an editor is open
when a pilot verb can express the change — the verbs get validation, one
render, and ⌘Z for free. For a change the pilot CANNOT express (a NEW slot
key, or renderer + content edited together — `setSlot` refuses unknown keys),
the sanctioned file route exists: **announce first** with
`POST /__agent/change {"project": id, "by": "Claude", "summary": …}`, then
edit the files. Live mode adopts external edits into open editors (that is
what "edits here and from Claude land in the same files" means): a same-file
conflict prompts the user to choose, and the announce records base=HEAD so
the "Claude edited this" chip can rewind the whole change. Editing the files
withOUT announcing still gets adopted but surfaces as an anonymous
"edited outside the editor" chip — always announce.

Full verb list and contract: `pilot-api.spec.js` is the executable spec;
the `report-editor` skill documents it. Reserve clicking/dragging for what
the API doesn't cover, and screenshots for visual judgement calls only.

Only edit repo files directly when the user's instruction is explicitly about
the files or the code — "edit content.md", "fix the renderer", "change how
tables render", "update layout.py", or similar. If a request is ambiguous
("make the intro shorter"), prefer the UI; it is reversible in the same way a
human's own edit would be, and never risks touching engine code that vendors
out to every consumer repo on commit (see below). Say which mode you're in if
it isn't obvious from the request.

This repo is the **canonical home of the editor engine**: `docsync/` (content,
layout, blocks, stage, fragment), `docsync/editor/edit.html`, and
`report2027/tools/serve.py`. The `report2027/` report here is a **test
fixture** — a full copy of the Budget Primer used by the Playwright suite —
not the live report. The live report lives in its own repo, BudgetPrimerFinal
(Devin's `~/BudgetPrimerFinal`), which **vendors** engine files from here.

Rules that bite:

- **Engine changes are made HERE, and vendoring is automatic.** A commit that
  touches `docsync/` or `report2027/tools/serve.py` triggers
  `.githooks/post-commit`, which runs `python3 -m docsync.vendor`: it copies
  every git-tracked engine file (the package IS the manifest — no list to
  maintain) into each consumer in `vendor.yml` (tracked, deliberately empty)
  and this machine's gitignored `vendor.local.yml`, restages that repo's
  editors, and commits the engine paths there (local only; deploying stays
  each repo's own Push). New consumer = one line in vendor.local.yml. The
  hook is installed by `tools/setup.sh` (`core.hooksPath .githooks`); a commit
  in a worktree vendors nothing, because the worktree has no
  vendor.local.yml: after landing, run `python3 -m docsync.vendor` from the
  main clone. The vendor refuses a
  consumer whose engine paths are dirty — engine edits must never originate
  in a consumer, and content/design changes in a report repo never flow back.
- **`docs/` is generated, not source.** Each report's `edit.html` and
  `engine/` there, and the built report itself, are written by
  `make -C report2027 pub` (which the live server runs on startup) and are
  untracked. Edit `docsync/editor/edit.html` and re-stage; never edit a staged
  copy. Only the editor's shell — `start.html`, `sw.js`, icons, the manifest —
  is tracked under `docs/`.
- **The editor is written as several files and served as ONE (2026-11-22).**
  `docsync/editor/edit.html` includes its areas from `docsync/editor/parts/`
  with a line that holds only `//@include parts/x.js` (in the script) or
  `/*@include parts/x.css*/` (in the stylesheet); `docsync/editor_source.py`
  inlines them, and `stage` and `docsync.hub` write that assembled file, so a
  browser, the service worker and the hub's version check see byte for byte
  the single file they always did (same globals, same hoisting, one script).
  Every Node tool that reads the editor as text (the four ratchets, the
  typecheck, the test picker, the impact map, the spec fixture) reads
  `tools/editor-source.cjs`'s `assembled()` and reports lines as
  `parts/x.js:N`; test_docsync.py checks the two assemblers agree. Edit the
  part, never a staged copy. To move another area out, `python3
  tools/editor-extract.py parts/<name>.js --from '<its banner>' --to '<the next
  banner>'` (it refuses a cut that changes the assembled bytes). The old note
  that the stylesheet was a JS template literal was stale: it is a plain
  `<style>` (now `parts/editor.css`). After any editor edit still run
  `npx playwright test boot-errors.spec.js`, or minimum
  `python3 report2027/tools/test_render.py` (`node --check` of the assembled
  script).
- **Everything visible has a handle.** `docsync.check` reads the markup
  (words, slots, drawings, images); `every-element-has-a-handle.spec.js`
  reads the drawn page (painted cards/bands/rules, CSS-drawn words, script-
  added content) for every strict report. New bindings are `strict`. Fixes
  per kind: the report-editor skill, "Every surface has a handle".
- **Nothing Claude (or anyone) changes may leave a report less editable —
  enforced as it happens (2026-10-21).** `tools/editability-guard.py` runs
  `docsync.check` for exactly the reports a file feeds: after every
  Edit/Write Claude makes (a PostToolUse hook in `.claude/settings.json`;
  a finding comes back as a blocking message, so it is fixed before moving
  on), at every commit (`.githooks/pre-commit` refuses it), and in CI (the
  `reports` job, which the required gate waits on). Strict bindings fail on
  any finding. A non-strict one (`budget-primer`, `wfc-credits`, a new
  `wip` scaffold) fails on any finding past `docsync/editability-baseline.json`
  — the ratchet: findings may shrink, never grow, and a non-strict binding
  with no baseline fails until `python3 -m docsync.check --id <id>
  --write-baseline` records it. Recording progress lowers counts freely;
  raising one needs `--allow-raise` and shows in the diff. Never raise the
  baseline or add to `editability_ok` to get past a finding: give the thing
  a handle.
- **Every bar is a chart.** A bar showing numbers is `blocks.meter` (one bar
  of parts) or `blocks.chart`, so it opens in the Chart panel — never sized
  divs with typed-in widths, which `docsync.check` refuses under strict. Text
  restating a bar (tallies, totals) is computed from `blocks.meter_values` and
  marked `C.derived`. The report-editor skill, "Every bar is a chart".
- **Shared building blocks live in `docsync/blocks.py`** (`graphic()`,
  `card(detachable=…)`, `is_light_bg`) — zero-stylesheet, importable by any
  project renderer, staged into the browser engine automatically. Add new
  reusable capabilities there, not in one report's renderer.
- **Two seams with one owner each (2026-10-22).** Every object chord (⌘Z,
  ⌘D, ⌘C/⌘V, ⌘G, ⌘], ⌘⇧], ⌘A, ⌘X, Delete, Enter, arrows…) is a row of
  `CHORDS` in edit.html, and both key listeners — the page's (`keysFor`) and
  the chrome's — do their own field guards and then call `objectChord`.
  Never add a chord to a listener: add a row, and `tests/editor/seams.spec.js`
  presses it from both documents. Every change to the document goes
  through `changeDoc(() => { … })` (2026-11-21): it marks the undo step, runs
  the change, marks it for saving and renders (`{ render: false }` for a
  change that only repaints); a change that returns `false` or `{ ok: false }`
  or throws, having changed nothing, leaves no step. Never write
  `pushHistory(); …; markDirty(); await render()` at a new site:
  `tools/edit-ratchet.mjs` counts the bare `pushHistory()` calls still to be
  moved over and CI fails when the count rises (`--write` lowers the bar
  after a batch). Everything the status line says goes through
  `tell(text, { kind, title, ms, sticky, keep, flash, click })`, which owns
  `#stat`'s words, red look and timers and lets an error hold the line
  against a routine message a moment later; never write `$('stat')`
  directly (`tools/status-ratchet.mjs` holds the count at 0). Every keyboard shortcut is a `keymap.bind((e, d) => …, { scope, inText, when, doc, phase })` row: one listener pair per document, scopes run popup, then text, then global, and `keymap.inText(e)` alone decides when a key belongs to a field; never add a `keydown`/`keyup` listener except on one element owned by one popup or field (`tools/key-ratchet.mjs` holds the rest at 20).
  Undo has one
  path, `undoHistory` (open, withdraw, undo, redo, canUndo, steps…), whose two
  backends — snapshot stacks alone, the room's Y.UndoManager in a session — sit
  between `// history backends: begin/end`; nothing else tests `collab` to undo
  or touches `past`/`future`/`collab.undoManager` (`tools/undo-ratchet.mjs`
  holds that at 0). Every width or height lands through
  `commitSize(d, el, {w, h})` — a handle drag, a group's corner, the pilot's
  `place()` — which knows where each kind keeps its size (a text box's
  height floor, a paragraph's `hmin`, a table's width only). Never write
  `.w`/`.h` on a store from a new site: call it. Three more: an action that
  pushed a step and then did nothing calls `withdrawStep()` (never
  `past.pop()` — in a hub session there is no snapshot to pop, and batch()
  once JSON.parse'd undefined there); a listener the page's document needs
  is registered with `onEachDocument(fn)` (the document is replaced by most
  renders, and `wire()` runs the list on each fresh one — a listener added
  anywhere else works exactly once); and `writeSlot` returns false when it
  refused the words, so a caller never assumes they landed. And four
  more: ask the render pipeline by name — `renderState()` (running, loading,
  parked, pulling), `renderBusy()`, `await renderIdle()` — never the flags
  `renderRunning` / `pendingFrame` / `pendingResolve` directly; a batch ref
  is `@` + a name an op in that batch gives itself with `as`, and any other
  `@…` is a value for its verb (a swatch); every mounted sheet carries
  `data-page` = the number its placed things are keyed by (`stampPageIds` in
  `wire()`), so `pageIdOf` and `pageNumOf` agree; and an error swallowed on
  purpose goes through `swallowed(where, e)`, which says so once and counts
  it (`window.__dsSwallowed()`), never a bare `catch (e) {}` except for a
  localStorage write on a file: URL.
- **A spec waits on the editor, not on a timer (2026-10-22).** `gotoEditor`
  returns when the editor says it is settled (`window.__dsSettled()`: the
  local probe answered, the first catch-up ping applied and any pull it
  started done, no render running, no twin iframe loading), where it used to
  sleep 1.5s after every boot. In a spec, `settled(page)` from the fixture
  replaces a sleep after anything whose render you already awaited (a pilot
  verb, `undo()`, `render()`); `afterRender(page, act, { maybe })` wraps an
  action whose render starts later (a click, a paste, an upload) and waits
  exactly for it (`#out[data-ds-render]` counts renders). Reach for
  `waitForTimeout` only for a CSS transition or a debounce — and say which.
  The sweep takes `DS_PART=k/n` (every nth field from the kth), which is how
  CI splits a big report across jobs (`pick()` in editor-tests.yml's `changes` job).
- **Run the tests your change needs, not the suite: `npm run test:affected`.**
  It runs the specs whose code the change touches, each with the reason, plus
  `boot-errors.spec.js` and the Python checks below when the change calls for
  them (`--since origin/main` for unpushed commits, `--list` to only look).
  It picks from an impact map — per spec, the `edit.html` functions its tests
  called and the engine functions the renderer called in Pyodide — which
  `npm run test:full` records into `.impact/` (local, gitignored) while running
  the whole suite. A new spec that drives no editor code (reads a published
  page, spawns its own server) says what it depends on with a
  `// affected-by: <glob> …` comment, or the picker can only find it by name.
  How it decides: README, "Test it".
- **The whole suite runs on GitHub, not here: `npm run test:ci`.** Locally it
  is ~20 minutes and saturates the machine; `tools/ci-test.mjs` snapshots the
  working tree (committed or not, without touching HEAD or the index), pushes
  it to a throwaway `ci/…` branch, runs editor-tests.yml's 10 shards there
  (a few minutes), prints each failing test with its error, and deletes the
  branch. `test:affected` hands off to it by itself when a change needs
  everything (`--local` keeps it here). The branch is public, so untracked
  files outside the source directories are left out, and listed. Run it when
  the picker says to, before calling a broad refactor done, and whenever you
  would otherwise have run `npx playwright test`.
  **A pull request's gate runs the picked specs, not the suite** (2026-11-10):
  `changes` in editor-tests.yml runs `tools/affected.mjs --ci` against the
  impact map main last built and cuts the pick into as few shards as it is
  worth (`tools/ci-shard.mjs --count --only`). Top-level editor code, a
  fixture, the workflow, the picker, no map or one over 14 days old still run
  all ten. The push to main after a picked merge runs all ten (after a
  merge that already ran all ten, shard 1), plus the sweep of every report
  for an editor or engine change; a red run on main opens the issue "main:
  the editor suite failed after a merge". The map is rebuilt by the nightly
  run on main, which records what each spec ran (`impact`; recording costs
  half again the time, so pushes do not). `gh workflow run editor-tests.yml
  --ref main` rebuilds it by hand. So a merged change is NOT fully tested
  until that run is green, and the hub ship does not wait for it: for a
  change the picker cannot see well (new top-level wiring, CSS nothing names),
  run `npm run test:ci` before landing.
  **Shards are planned by file, not by Playwright's `--shard`** (2026-10-30):
  `tools/ci-shard.mjs K N` hands out whole spec files by weight from
  `tests/editor/shard-weights.json`, which cut the spread between the fastest
  and slowest shard from 209–541 s to a few percent. A NEW spec file works
  with no entry (it gets the median weight); `node tools/shard-weights.mjs`
  refreshes the numbers: each file's median over the last four runs of all
  ten shards (one run is too noisy: a spec's time swings by half between runs). Never pass `--shard` in the workflow.
  The per-field sweep's six jobs are packed the same way, by report, from
  `tests/editor/sweep-weights.json` (`node tools/sweep-weights.mjs [run]`
  refreshes it from a run that swept every report; run it after binding a
  new report). A report's two sweep passes share one editor (`sharedTest`),
  so each part boots once.
- **Tests:** `npx playwright test` (editor behaviour; ~780 tests, ~20 min here —
  `npm run test:ci` runs the same suite on GitHub),
  `python3 docsync/test_docsync.py` (engine round-trip),
  `python3 report2027/tools/test_render.py` (render tolerances + edit.html
  syntax guard),
  `python3 -m docsync.chart_parity` (after ANY change to `chart_svg()`: draws
  20k charts with the working tree's engine and with HEAD's and prints what
  moved — a published report must not move because the engine grew, and every
  render it reports has to be accounted for in `docsync/CHART_PARITY.md`),
  `python3 -m docsync.build_parity` (the same property for whole pages: every
  bound report built by the working tree and by HEAD, date pinned, byte for
  byte; a page that moved is explained by its own files changing, else in
  `docsync/BUILD_PARITY.md`). Both run in CI as the `Engine parity` job
  against the commit the PR started from, and the gate waits for them: a
  chart that moved without `CHART_PARITY.md` changing, or a page the engine
  moved without `BUILD_PARITY.md` changing, fails the PR (2026-10-21),
  `python3 -m docsync.check` (every report's rendered OUTPUT:
  citation integrity, unrendered markdown, chart content outside its viewBox,
  text below the legibility floor — plus an `edit-mode draft` pass per binding
  that builds with DOCSYNC_EDIT=1 and warns on DEAD TEXT (visible strings with
  no data-slot/data-el hook) and FROZEN PROSE (sentences drawn inside an SVG),
  plus: words in a `<foreignObject>`, empty `data-fixed`/`data-restates`
  declarations, slot hooks the renderer never read or that hold words the
  slot never served (held to `DOCSYNC_SLOTLOG`), and text only the PUBLISH
  build has (it builds both modes and diffs them); and, an ERROR in any
  binding, a start tag that names an attribute twice — the browser keeps the
  first, so a renderer's own `style="…"` beside `L.attr`'s drops a MOVE, and
  beside a slot's text style drops one or the other. Only an edit makes
  those, so a third build (`stress_layout`: every `data-el` moved, every
  `data-slot` styled) is scanned too. Give a tag its style through
  `L.attr(id, extra)`, or join attribute strings with `merge_attrs`.
  A conversion/ingestion is not done until that line is clean AND its binding
  says `editability: strict` (findings become ERRORS, so CI fails a push that
  regresses; deliberate exceptions go in `editability_ok`, one exact string
  per line; scaffolds start as `wip`) — see the report-editor skill's
  "editability contract" section).
  Run the last one after touching any renderer — it walks docsync.yml, so a
  new report is covered the day it is bound, and it caught two shipped pages
  whose sources were built and never placed. Errors fail; warnings don't.
  `make -C report2027 validate` chains the older three but its build_data step
  needs fixture data files this repo doesn't carry — run them directly.
  If you inherit a full-suite failure, attribute it by
  running the suspect spec IN ISOLATION with and without your change —
  never from one full-suite run. Two known intermittents remain under
  parallel load (content-update's documented boot hang on a freshly adopted
  project — see the note in that spec — and toolbar's font-pick wedge);
  both pass in isolation. The old docsync.yml scaffold race (zz-spec-*
  residue, stomped registries) is FIXED: server writes hold a cross-process
  lock and specs clean up surgically — see tests/editor/fixtures/
  host-state.js before writing any spec that scaffolds or adopts. The three
  collab specs claim their ports in beforeAll (`tests/editor/fixtures/
  ports.js`: `PRIMER_COLLAB_PORT`, `PRIMER_DRAFTS_PORT`, `PRIMER_HUB_RELAY_PORT`,
  `PRIMER_HUB_PORT`, `PRIMER_HUB_ADA_PORT`, `PRIMER_HUB_GRACE_PORT`, else the
  first free port from 8792/8793/8794/8798/8799/8800, every tenth), so they
  run on a machine that already uses those numbers; and a relay they start
  (`collab/devserver.mjs`) is killed with its process group when the worker
  that started it dies, hook timeout included — never left holding a port.
- **Text size has a floor, and it is stated in POINTS.** `docsync/layout.py`
  holds `MIN_TEXT_PT` / `MIN_LABEL_PT` / `MIN_SUBLABEL_PT`; everything else
  converts off them. This exists because one page carries three units and
  only one is what the reader sees: CSS px (x0.75 = pt on paper), SVG user
  units in the page's INCH system (x72 = pt — a chart label written as `0.07`
  was five-point type), and `.page{zoom:1.25}` above 1120px, which flatters
  every desktop review and applies to neither the PDF nor a phone.
  `_check_text()` REFUSES an authored size under the floor rather than
  clamping it; `_lfs()` floors every chart label, so shrinking a chart box no
  longer shrinks its type into nothing; the editor's stepper stops at 10.5px.
  Two gates, both already in CI: `docsync.check`'s `check_text_size` reads
  sizes out of the markup, and `tests/editor/text-legibility.spec.js`
  measures COMPUTED sizes at phone/tablet/desktop/print — the only place the
  sheet's mobile scale-down and the CSS cascade are visible at all. **If you
  add a size anywhere, work it out in points first.** The phone case is held
  up by `blocks.py`'s `chart_scroll()` / `chart_scroll_css()`: an SVG with a
  viewBox shrinks with the sheet and its text goes with it, so below the
  sheet's own width a chart stops shrinking at the point its smallest label
  reaches the floor and its wrapper scrolls instead (the shape `mobile_css()`
  already uses for a too-wide table), with CSS-only scroll shadows so a
  clipped figure reads as scrollable rather than broken. **A chart added
  without that wrapper fails text-legibility.spec.js at 375px** — wrap it,
  passing the smallest font-size it uses in its own user units.
- **Never launch or kill a dev server the user owns**; Playwright starts its
  own throwaway servers and that's fine.
- **A change to the relay, the editor or the engine meets its first real
  room on STAGING, not on a report somebody has open.** `npm run
  deploy:staging` (in `collab/`) deploys `primer-collab-staging` — the
  `env.staging` in `collab/wrangler.jsonc`: its own rooms and bucket, no
  cron, no GitHub credential. `tools/wt stage <name>` does the whole
  thing from a worktree: that relay, plus this worktree's editor and engine
  vendored over the hub's `origin/main` and pushed to the hub's `staging`
  branch → `https://staging.staff-updates-internal.pages.dev` (the hub side
  is the hub's `node dev/cf.mjs staging`). Every deploy here needs Cloudflare,
  so it is Devin's (see "Working here"). `npm run deploy` (production)
  drops every open socket: editors reconnect and merge on their own, and a
  reconnect re-says `hello`, so pilot ops and the connector keep working —
  but an editor build the room or the hub no longer understands is still a
  break, so a change has to work with the previous editor until the hub's
  open tabs have reloaded (they are told: `offerEditorReload`).
- **Real-time collaboration lives in `collab/`** (`collab/README.md` is the
  design record: Phases 0–4 done, the relay deployed, and the editor served
  from the staff hub by `python3 -m docsync.hub` — its docstring is the
  contract; it runs when the editor ships, `--into` a clean checkout of
  the hub's origin/main (NOT on every commit: vendor.local.yml names no hub,
  because the hub's own folder is shared and a hook writing there put Cider
  work into somebody's branch), the hub commit takes only the files that
  change owns, and it FAILS if a project's page links a file its hub copy
  lacks. On the hub
  the document lives in R2 via `/api/docs`, decided once in
  `docStoreDecide()`; Publish there = one commit to `hub/<id>` by the
  Worker's `src/export.js`, nightly sweep too — the Worker holds the only
  GitHub credential on that path, a GitHub App (the Cider Publisher: id and
  private key as Worker secrets, a one-hour token minted per repository by
  `src/githubApp.js`; `GITHUB_EXPORT_TOKEN` is only the fallback); Share… there is the hub's share list,
  and a viewer is told `view only` — the room and store enforce it;
  History/Comments there read the hub's store, not the Yjs doc). The editor's state model is
  deliberately untouched — `source`/`layout` are MIRRORED onto a Yjs doc by
  `collab/client/session.mjs`: `renderOnce()` flushes local → doc as a diff,
  `collabAdopt()` paints doc → local, and in a session `pushHistory()` marks
  an undo step on a `Y.UndoManager` instead of snapshotting. So a new
  mutation site needs nothing special AS LONG AS it ends in `render()` and
  starts with `pushHistory()`. Two rules: after touching
  `collab/client/session.mjs` or `collab/serialize.mjs`, run `cd collab &&
  npm run build:client` — `docsync/editor/collab-client.js` is a committed
  bundle the editor `import()`s, and only `collab.spec.js` notices it being
  stale; and `?collab=` / `?collabroom=` are honoured by a LOCAL editor only
  (a dev room on a loopback relay; the hub's door is a path, never a URL
  from a link).
- **Two runtimes only (2026-10-30): local (`serve.py`) and the hub.** The
  hosted GitHub-Pages mode — `gh()` against api.github.com from the browser,
  draft branches, `?draft=` Share links, Publish by pull request, the OAuth
  device flow and its relay, File ▸ Connect GitHub, `/__oauth/*` and
  `/__connect` on the server — was removed. Do not reintroduce a GitHub
  token in the browser. An editor that is neither local nor on the hub is a
  static viewer: renders, edits in memory, Download works, Save is disabled.
  Local Push uses the machine's own git credentials. The hub spec
  (`collab-hub.spec.js`) now runs on GitHub too (the `hub` job in
  editor-tests.yml clones the hub with the org's publishing App token), so
  a CI skip there is no longer silent.
- A report is bound in **`docsync.yml`** (id, content, build command, editor
  block); `python3 -m docsync.stage --id <id>` stages the editor + engine next
  to that report's published dir.
- **A project can name the Google Doc it was drafted in** (`doc:` on its
  binding; set it from File ▸ Google Doc, not by hand). File ▸ Import text
  from the Doc reads that doc and proposes where each section lands — by its
  `[[key]]` markers if it has them, otherwise by matching its headings to what
  the slots currently say. One-way: the doc is never written to, so there is no
  conflict to detect, and the approved rows apply as ONE pilot `batch` — one
  undo step, the same validation as typing them. Matching lives in
  `docsync/docimport.py` (pure, tested in `test_docsync.py`); the endpoints are
  `/__doc` and `/__doc/import`, and they are local-only because
  docs.google.com serves no CORS headers. The old two-way `docsync.sync` is
  not what this is and is not coming back.
- **Report templates live in `docsync/templates/`** (registry + logo assets;
  engine files, so they vendor to consumers like the rest of the package).
  "+ New report" offers them beside the blank canvas — editor File ▸ Open ▸
  New report and start.html both read `GET /__templates`; `/__scaffold`
  takes a `template` field; `docsync.new.create(template=…)` does the work.
  **A written document lays itself out at creation (2026-10-24):**
  `python3 -m docsync.new --id <slug> --template appleseed-report --text
  report.md --build` (`docsync/compose.py`; `/__scaffold` takes `text`, the
  local MCP server's `new_report` tool is the same call) turns `# title`,
  `## sections`, `###`, `> quotes`, bullets and `[^id]` citations with their
  `[^id]: source` lines into the template's own section pages — headline,
  hairline, body, footer, contents and sources filled — so the editor opens
  on a report, not a pattern page. The styles come off the template's
  elements (`templates.section_pattern`), never restated. Pagination is a
  generous estimate; the editor's `audit()` is the measurement. The
  binding now carries `name:`, so `docsync.hub` lists the project.
  A template is DATA riding the one blank renderer (layout.json + palette +
  copied assets), never a different renderer. The three shipped templates
  are digested from Hawaiʻi Appleseed's PUBLISHED 2025–26 reports
  (hiappleseed.org/research — "A Fairer Tax Code" Jan 2026, "Keiki Ride
  Free" Feb 2026, "Pedestrian Head Start" Mar 2026, "Stalled" Oct 2025)
  and the cycle's web one-pagers: report (tax-blue #1E6194 cover/contents/
  body), policy brief (charcoal #232322 + gold #FDCF21), one-pager. The
  PDFs set Glober + Source Sans Pro. Glober is commercial (Fontfabric,
  $39/style — scoped 2026-08, no free weights); report/brief display is
  Barlow (OFL, same DIN-grotesque genre, checked against the real specimen,
  and already the live primer's own display face per layout.py's
  BRAND_FONTS). Source Sans 3 IS Source Sans Pro (Adobe OFL, renamed at
  v3). Only the one-pager keeps the website brand pair Manrope/Poppins.
  Palettes ride the bindings (which is what fills every colour
  menu's swatches); the logo SVGs land in the project's assets — Insert
  image lists a project's bundled images (manifest `images`, staged by
  docsync.stage into `docs/<id>/assets/`) before offering the file dialog.
  `font_link()` scans box styles as well as slot styles, and the scaffolded
  renderer emits it. If you add a template, keep every element inside the
  page (`check_bounds()` refuses a draft that hangs off it — that would
  brick the first render). Templates carry colour SCHEMES (the topic
  colours; `create(scheme=)`, both pickers offer them), and the report's
  page 4 is the replicable SECTION PAGE. The whole house style is data:
  `docsync.templates.style_guide()` — patterns as ready `addTextBox`/
  `addShape` dicts plus the build-out recipe — rides on `GET /__templates`
  and the MCP `style_guide` tool. When a user says "make a report from this
  text", start there (the report-editor skill's "Make me a report from this
  text" section is the walkthrough).
- **A project can publish to a public site that lives in ANOTHER repo**
  (`publish:` on its binding; `docsync/publish.py`). Save/Push only ever
  commit to the repo the editor runs from, so a website deployed from
  elsewhere (the Estimates pages in Census-Forecaster) needs this: when the
  binding's `when:` (`save` or `push`; NOT `on:`, which YAML reads as `true`)
  fires, the server runs `command` against the engine's own clone of the site
  repo (`~/.cider/publish/…`, reset to the remote branch each time — never a
  person's checkout), stages only the declared `paths`, commits and pushes the
  branch, and the site's own deploy does the rest. The Save is already safe
  before it runs and a failed publish never undoes it; the editor's message
  says whether the public site was updated. `POST /__publish {"project": id}`
  re-runs it on demand. `docsync/publish_page.py` is the ready-made `command`
  for a scaffolded page (project -> the page's own shell). A site with its own
  generator must stop rewriting the page (Census-Forecaster lists such slugs in
  `site/cider-managed.txt`). Setup recipe: the report-editor skill, "Publishing
  a website project".
  **On the staff hub** the same block applies, by another trigger: Publish
  there makes the Worker commit the saved content to `hub/<id>`
  (collab/src/export.js), and `.github/workflows/publish-sites.yml` runs
  `python3 -m docsync.publish --hub-branch hub/<id>` — the default branch's
  code, with only that project's content, layout and assets overlaid from the
  hub branch (a branch's own docsync.yml never runs with the token). The
  credential is ONE GitHub App installed on the whole organization (Contents:
  read and write): the job reads the project's `publish.repo`, mints a one-hour
  token for that repository alone, and pushes — so any repository in the org
  works with no per-site secret, and nothing to renew. The app's id and private
  key are ORGANIZATION secrets `PUBLISH_APP_ID` / `PUBLISH_APP_PRIVATE_KEY`
  (repository secret `SITE_PUBLISH_TOKEN`, a fine-grained token, is the
  fallback). The workflow is also reusable: a repository that keeps website
  projects runs `python3 -m docsync.publish --init-workflow` to get a caller of
  a few lines, and its source repo must be in the Worker's `ALLOWED_REPOS`.
  A binding also needs a `name:` so `docsync.hub` vendors the project, and
  `home: hub` (one editing home per page; the editor app skips a hub-home page,
  the job skips a local-home one). `python3 -m docsync.publish --doctor --id
  <id>` checks the setup; `--pull-hub` moves a page's content back from the
  hub. A project with no `publish:` block is ignored.
- **Bringing in a static HTML page**: `python3 -m docsync.scaffold page.html
  --id <slug>` does STAGE ONE (openable) automatically — project dir, wrapper
  renderer, docsync.yml binding, build + stage. Then `python3 -m
  docsync.propose --id <slug>` mechanically wires every substantial text
  leaf as an editable slot (worked example: `projects/our-mission`). The
  remaining STAGE TWO judgment work (renames, chrome pruning, widget
  restructuring) and what's still automatable is scoped in
  `docsync/STAGE2_AUTOMATION.md`.
  **Do not call a project done — or hand it back as "ready to edit" —
  once propose finishes.** Slots and movable images are all it wires;
  everything else in the page (stat cards, poll bars, any structural
  "content box") stays completely inert: no selection, no floating mini
  toolbar, and nothing anywhere says so unless you do. `propose` prints
  this same warning at the end of every run — it is not a courtesy note.
  Before finishing an ingestion, either do the STAGE TWO widget pass
  (`docsync/blocks.py`'s `graphic()`/`card()`, the report-editor skill)
  or tell the person plainly what remains unwired and why. The editor
  itself now carries a standing amber notice for this (`#s2` /
  `checkStage2()` in `edit.html`, keyed off `body.slotted.html` in the
  engine list, dismissible per project) — a net for the case this gets
  skipped anyway, not a substitute for saying so.

## Recent architecture (2026-07), so you don't rediscover it

- **The fact ledger: one number per fact, pointed at from every report
  (2026-11-23).** `docsync/ledger/<issue area>.json` (one file per staff-hub
  issue key: tax-and-budget, housing, food-equity, labor, transportation,
  public-health, education, social-justice, criminal-justice, native-hawaiian;
  `ledger.AREAS`) holds each figure Hawaiʻi Appleseed states, with its source,
  status (proposed | confirmed, and `checked`: who and when), `since` and a
  `history` of earlier values. Words point at it with `{fact:<id>}`,
  `{fact:<id>|<format>}` (pct, percent, n, $M, $M1, $million, $billion) and
  `{fact:<id>@<date>}` (pinned: the value the ledger stood behind on that date,
  for testimony and anything already said). `docsync/ledger.py` writes the
  number in at build (Content.raw and Layout.resolve_text, so slots, boxes and
  table cells all take it); published output is plain words, and an unknown fact
  or a format for the wrong unit refuses a published build and shows `⚠` in the
  editor. `[^fact.<id>]` cites the fact's own source with no `[[sources]]` line
  (`content.FactSources`). The data is staged with the engine
  (`stage.ledger_files()`), so the editor reads the same files: `parts/facts.js`
  draws the chip (ⓕ and the number), offers Insert fact ▸ by issue area (pinned
  to today in a testimony project), and adds three Preflight kinds:
  `fact-unknown` (error), `fact-proposed`, and `fact-changed` (the ledger's value
  differs from `layout.factsSeen[id]`, what the report last agreed it said; the
  draft already shows the new number, and Mark reviewed records it).
  `python3 -m docsync.facts check DIR…` finds typed-in numbers that disagree with
  a fact. **The staff hub holds the ledger (2026-11-24): change a fact on its
  Facts page (/facts), never in these files.** Hub editors read it live
  (`docsync.hub` points their manifests at `/api/facts/area/<area>.json`), and
  once an hour the hub's `facts-export.yml` commits the area files to its
  branch `facts-export` (the hub is private on the free plan, so it never gets
  the org's App secrets, but it holds the Access token), and ten minutes later
  `facts-from-hub.yml` here (public: it gets the App) runs
  `tools/ledger_from_hub.py` over them, pushes the branch `hub-facts` and opens
  its pull request, which merges itself when the gate passes. The App opens it
  (it needs "Pull requests: read and write"), and a run that cannot goes red. A hand edit here is
  overwritten by the next sync, and one that removes a fact makes the sync
  refuse until it is put back.

- **The Squarespace block is a FROZEN render, not a responsive one.**
  `exportHtml(true)` emits a fixed-width design scaled into the host's column,
  so anything in the CSS that re-asks a question about the viewport is a leak:
  once pasted, it is answered by *Squarespace's* page, not by the report.
  Three things therefore happen at export time, in `edit.html`:
  `flattenMedia()` resolves every width-conditional `@media` at `VIEW_W` (the
  width the report is composed against) and inlines the winner — the primer's
  own `@media (min-width:1120px){.page{zoom:1.25}}` used to fire on a desktop
  host page and blow the sheet up 25% inside a wrapper built for 1×, with
  `overflow:hidden` eating the right-hand inch; `freezeViewportUnits()` turns
  `vw` lengths into px at the same width; and `measureDesignWidth()` renders
  the export offscreen and reads the width off `section.page` instead of
  taking it from the manifest, so a resize, a zoom or a bleed page can't put
  the wrapper and its contents at different sizes. `@media print` is dropped
  (a fragment in someone else's page is not a printed sheet). The scaled box
  is centred in the column — pinned left, a wide column read as skewed.
  **If you add a report-level media query or a `vw` length, it will be
  resolved, not carried** — that is deliberate. Chrome that should adapt
  (toolbars, download bars) belongs OUTSIDE `section.page`, which is the only
  element the design width is measured from.
- **Page resize is real, not cosmetic.** `layout.py`'s `Layout` reads an
  optional `"page": {"w": 8.5, "h": 11}` (or `"h": null` for pageless) from
  layout.json and emits matching `.page`/`@page` CSS via `layer()`'s
  `_page_style_once()` — so the preview, the published HTML and the printed
  PDF all agree. The editor's `File ▸ Resize` writes that field and calls
  `syncPageSize()`, which keeps the JS globals `PAGE_W_IN`/`PAGE_H_IN` (every
  clamp, guide and align rule) in step. **`syncPageSize()` must run in
  `boot()`**, not in `restoreCachedDraft()` — a stray anchor once put it in
  the wrong one and a resized report silently kept the OLD geometry for every
  drag/clamp rule while rendering the new sheet. If you touch boot-time
  layout normalisation, grep for `syncPageSize()` and confirm both call
  sites still make sense before you commit.
- **The File menu** (`#file` / `#filepop`) is the top-left entry point:
  Open (switch project — the old `#proj` `<select>` is gone), Resize, and
  Download/Token moved in from the bar (same ids, same handlers). `+ Section`
  is hidden via `#add { display:none }` only — still fully wired.
- **File > Download > PDF works without a server (2026-11-12).** Local mode
  (`serve.py`) still prints with headless Chrome. On the hub or a static copy
  `doExport()` calls `exportPdfInBrowser()` (not `print()`, which opened the
  browser's print dialog and saved nothing). It takes the published render
  (`renderClean` + `inlineEverything` with fonts), resolves @media for print at
  the sheet's width (`flattenMedia(css, w, 'print')`), loads that into a hidden
  iframe, and for each wanted sheet draws it at 3x through an SVG
  `<foreignObject>` onto a canvas; `buildPdf()` lays the JPEGs in a PDF with the
  page's words as invisible text (render mode 3, a ToUnicode table so the okina
  and kahako copy right), the links as annotations, and the sheet's own size as
  the page size. **It is NOT vector**: the words are pictures at 288 dpi. Vector
  needs a real browser print (the local server) or a server-side Chrome on the
  hub. Two traps, both measured: an SVG image paints its fonts and pictures on
  its first paint, so `drawSvg()` repaints until two paints agree; and Chrome
  lays text out differently in an SVG image than in a page unless both carry
  `text-rendering:geometricPrecision` (the export document does). PNG, zip,
  package and bleed marks are still local-only.
- **The left rail is tools + one palette (2026-11-18).** `nav#leftrail` holds
  the toolbox (Select `V`, Type `T`, Hand `H`: `setTool()` is the only place the
  tool changes; the rows are in `CHORDS`, so both key listeners hear them), the
  green `+` that opens the Insert palette (`openPalette()`, also ⌘K), whatever
  the person pinned from it (`railPins()`, kept in `localStorage['cider-rail-pins']`,
  default Shapes, Chart, Image) and Colors. The palette (`palRows()`) runs the
  code the old buttons ran, so there is still one way to place anything. The six
  original buttons (`#text #shape #icon #ar-img #table #chart`) keep their ids:
  pinned, they sit on the rail; unpinned, they wait hidden in `#rail-cmds`, and
  every handler and spec binds to them as before (the spec fixture pins all six).
  **A new placeable thing = one row in `palRows()`.** Type's press is
  `wireTypeTool` (capture phase, like the hand's); a new tool is a key in
  `TOOL_HINT`, a button with `data-tool`, a chord row and an `applyTool` class.
  `tests/editor/rail-tools.spec.js` covers it.
- **Auto-update + rollback** (`tools/selfupdate.py`, `serve.py`'s
  `/__update` and `/__rollback`, the editor's version chip `#ver`/`#upd`):
  an update REBASES the user's local Save commits on top when their files
  don't overlap with the incoming ones, refuses (naming the file) when they
  do. `apply_update()` records the pre-update SHA in
  `.primer-previous-version` (gitignored) so `--rollback` can `reset --hard`
  back to it — safe there specifically because that commit already includes
  the user's own prior saves. The server checks in the background every 20
  min (`UPDATE_POLL`), not just at launch.
- **Dismiss-on-outside-click** (`closeOnOutsideClick` /
  `closeOnOutsideClick`'s per-render twin `bindOutsideClose`): a click
  inside the report iframe does NOT bubble to the parent document, so it
  needs its own listener, rebound every render. Table/Chart/Colour panels
  are deliberately exempt (`RAIL_PICKERS` only covers Text/Shape/Icon) —
  they describe a selection and are used WHILE clicking the canvas. A click
  while any `dialog[open]` exists is ignored outright.
- **Chrome is one system now**: `--canvas` is the single grey behind the
  report, the contextual toolbar card, and `#work`'s background (the last
  one exists specifically so the rail's rounded corners don't show white
  wedges). `--r-ctl`/`--r-card`/`--r-edge` are the only three border-radius
  values anything should use. `--rail-w` is border-box — if you add another
  surface anchored to `left: var(--rail-w)`, this is why it lines up.
- **Contextual strip never shows an element's raw id** (`cover.logo` etc.)
  — it showed a count or nothing, with the id on `title=` only. If you add a
  new selection-summary field, keep that rule.
- **Page strip folds and remembers per project**
  (`localStorage['primer-rail-folded:'+M.id]`, restored in `boot()`).
- **Duplicate page copies a DESIGNED page's content (2026-09).** The
  renderer owns designed content, so the editor snapshots the page's pristine
  edit-mode markup (a render with none of the document's overrides on that
  page), moves every hook under `copy.<bid>.` and stores it on the blank
  page's entry (`layout.pages.blanks[].copy.html`), writing each slot's words
  into content.md under the new key. `docsync/pagecopy.py` redraws it from
  `Layout.layer()` — the one call every renderer emits inside every sheet —
  so no renderer changed. Rules: a new `docsync/*.py` module must be added
  to `stage.PACKAGE` or the draft dies with ModuleNotFoundError while the
  published build is fine (this one bit); `copy.` is a reserved id/key
  prefix; `Content` binds itself to its Layout (`bind_content`), which is
  how the layer reaches the words. **Words inside a chart are slots now**:
  `blocks.svg_text()` puts `data-slot` on the `<text>` and reads through
  `C.text_or(key, default)` (the renderer's wording stands when the document
  lacks the slot — a seeded hub room never shows a "new slot" marker in a
  chart); the editor edits an SVG slot in a floated field (`editSvgSlot`),
  and `edit()` seeds a slot the document has not got from the words on the
  page. rxkids-fiscal is the worked example (38 chart labels, the benefit
  pills as one list slot).
- **Every renderer draws the pages the editor adds, and two clean starting
  points exist (2026-11-12).** A renderer that writes its own `<section
  class="page">` blocks never read `layout.pages`, so an added or duplicated
  page was saved and never drawn, and a pilot's `addShape`/`addTextBox`/
  `addChart`/`addTable` on it was refused ("page p1 does not draw placed
  objects"): retitc, uhero-trc-summary, dotax-itep, tax-testimony and demo-report
  (PR #135 patched that one renderer by hand). `docsync.layout.finish_html()`
  now does it for ALL of them: after a render, every blank page `layout.pages`
  puts in its order that the markup lacks is drawn by `L.sheet()` and spliced in
  after the sheet before it in the order (`top_sheets()` finds the sheets, looking
  past comments/scripts/styles). The page-size/print head needs nothing extra —
  it rides out with the first `layer()` call, and `L.sheet()` makes one — and an
  added sheet gets the report's HEIGHT inline when the report was resized, so a
  renderer whose own CSS pins `.page{height:11in}` still follows File ▸ Page
  size. A render with no added page comes back as the SAME string
  (`docsync.build_parity`: 0 moved). It is wired in two places, so a report
  builds the same either way: the editor's three renderer runners
  (`renderOnce`, `renderWith`, `renderClean`) call `finish_output()` on the file
  the renderer wrote, and a native run (`python3 render_report.py` with
  `DOCSYNC_OUT`, which `docsync.check`, `docsync.hub` and `serve.py` all set) does
  it itself at exit (`atexit`, registered by `Layout.__init__`; Pyodide has no
  exit, hence the explicit call). A renderer therefore needs NO change to take
  added pages; one that wants them somewhere else (demo-report's endnotes sheet
  last) still calls `L.page_order()`/`L.sheet()` itself and the pass finds nothing
  to add. Known gap, left alone on purpose: demo-report's renderer never calls
  `L.font_link()`, so a style naming Manrope or Poppins (both are in the font
  list) draws as the browser's serif there; one `{L.font_link()}` in its head
  fixes it, but re-wraps every existing deck built on it, so it waits for
  Devin's go-ahead. **The starting
  points** are `projects/blank-document` (US Letter, one empty page) and
  `projects/slides` (4:3, 10 x 7.5in, one empty slide), plus seven more sizes
  (2026-11-12): `slides-widescreen` (13.333 x 7.5in), `social-square` (1080 x
  1080), `social-portrait` (1080 x 1350), `social-story` (1080 x 1920),
  `link-card` (1200 x 630), `letter-landscape` (11 x 8.5in) and `poster-tabloid`
  (11 x 17in). All are bound in `docsync.yml` and listed by the hub's
  `new_report` under their own ids: the blank placed-canvas renderer with NO
  placeholder source (an empty `[[sources]]` now builds when published too; a
  citation with no source still refuses), no endnotes page and nothing designed.
  Social, link-card and widescreen canvases are drawn at 96 px per inch, so the
  sheet IS its pixel size; a new text box starts at the base's own body size
  (`font:` in its renderer: 32px on the 1080-1280px canvases, 28px on the
  poster, 16px on landscape Letter, 15px on the two documents-and-4:3 originals)
  rather than 15px everywhere. File > Resize only offers Letter, A4, A3, Legal,
  4:3, 16:9 and Pageless; the connector's `setPageSize({w, h})` takes any size
  from 2 to 60in, which is why these exist as starting points. PNG export is the
  local server's only (`/__export`, headless Chrome); it defaults to scale 2 (so
  a 1080px canvas exports at 2160) and the Download menu passes no `scale`, though
  the server takes 0.1-4 (`exportBlob({fmt:'png', page, scale})`). The hub has no
  PNG export at all. Their specs are
  `tests/editor/multi-page-everywhere.spec.js` (added pages on seven templates of
  every shape, page size on added sheets, every base clean at its size, a new
  text box at the base's size, removing the born page still presents and exports
  a PDF) and, in real Chrome through the server's own screenshotter,
  `report2027/tools/test_export_chrome.py` (every base's page PNG is the canvas
  in pixels at 1x and twice that at 2x; the editor specs mock `/__export`, so only
  this one can see it); `text-boxes-move` and `text-legibility` know they are
  born empty. A NEW report is not shipped to the hub with an editor
  update (`wt ship` leaves it alone): it takes its own `docsync.hub` commit of
  `primer/<id>/` and the `projects.json` entry.
- **Four BRANDED starting points (2026-11-12): `fact-sheet` (one-page fact
  sheet), `report` (cover, summary, two sections, recommendations, numbered
  endnotes: 6 pages), `testimony` (the house format, one page that grows to two)
  and `deck-branded` (16:9, six slides).** Unlike the blank sizes they are
  DESIGNED, as data on the same blank renderer: `layout.json` holds placed text
  boxes, shapes, a real chart object and real tables (so everything moves and
  edits like anything the editor places), the Appleseed logos are in the
  project's `assets/`, and the words are stand-ins that say what goes there
  (never a figure, a bill number or a name). Brand guide colours (Dark Slate
  Grey `#354F52`, Deep Teal `#52796F`, Muted Teal `#84A98C`, Ash Grey `#CAD2C5`,
  Charcoal Blue `#2F3E46`, a 40% Ash tint for cards) and fonts: Manrope for
  headings, Poppins for body, requested by `L.font_link()` (it reads box styles,
  and each base also defines named text styles so Poppins 700 loads for
  **bold**). Seven rules they keep, each learned the hard way: a card, band or
  pill and its words are one `groups` entry (otherwise Preflight reports "100% of
  the smaller element is covered" for every label on a card) and the background
  shapes sit at `z: 0`; text colours clear the contrast check (Muted Teal on
  white or on Dark Slate does not; Ash Grey on Dark Slate does); the logo is at
  most 2.8in wide (Preflight reads an SVG's 424px width as ppi and warns under
  150); a frame in a thread needs a fixed `h`; the testimony's page 2 is a
  DESIGNED page left out of `pages.order` (hidden; `showPage(2)` brings it back)
  whose frame `ty-body2` is threaded from `ty-body`, so one page grows to two
  when the words need it; and the report's endnotes are an `act: endnotes` box
  with the sources cited from the prose, so none is uncited; and no thin shape is
  flush against the left edge of a canvas as wide as the stage (the deck's): its
  resize handle sits under the editor's tool rail, no pointer reaches it, and the
  every-field sweep fails (the deck's accents run along the top instead). The deck is sized
  from the 1280px canvas (titles 53px+, bullets 32px+, hero number 80px+,
  nothing under 18px); a chart's own labels are the engine's, and since
  2026-11-13 they grow with the canvas (`chart_svg(…, canvas_w=)`,
  `layout.chart_text_scale`: the page's width over Letter's 8.5in, never under
  1), so the deck's chart reads at 23-25px, not 15. A chart drawn with no page
  to ask (`blocks.chart`) keeps the old sizes. On such a page a ROW chart's
  long names wrap onto a second (or third) line at the size the short ones
  have, rather than shrinking to a gutter capped at 0.4 of the chart's width
  (`layout._wide_row_names`); Letter and narrower pages still shrink them.
  `tests/editor/branded-bases.spec.js` holds all of it. To change one
  of these as a TEMPLATE (not one report made from it), edit its `layout.json`
  and rerun that spec.
- **Words inside a drawing are refused at the build (2026-09-21).**
  `blocks.graphic()` raises `SvgLiteralError` in edit mode for any `<text>`
  with words and no hook — so the editor's draft does not render and
  `docsync.check` fails until each label is `svg_text` (a slot), carries
  `C.derived(…)` (a category/series name from data; never a sentence), or
  the graphic is declared `frozen="<why>"` (listed by the check, always
  visible). `is_data_mark` / `is_sentence` in blocks.py are the one rule,
  shared with check.py. Publishing never refuses. This exists because the
  check's old sentence-only warning let 224 labels across five reports
  ship frozen; all five now pass with zero literals. The staff toolkit's
  `_t()` helper routes every diagram label through a slot keyed by the
  wording's slug — the pattern for any renderer with a label helper.
- **A figure's DESCRIPTION is content, and a figure INSIDE a drawing is data
  (2026-09-21).** Two shapes the hook-counting could not see, both now
  editability findings that follow `editability: strict`.
  `aria-label` / `alt` / an SVG `<title>` are words in an ATTRIBUTE, so no
  slot on the element's text reaches them — and under `role="img"` a screen
  reader is told the description and nothing inside, so it is the WHOLE
  figure for anyone not looking at it. `blocks.describe(C, key, default)`
  makes it a slot (`data-desc`, read through `C.text_or`, so published bytes
  are unchanged until somebody edits one and no room needs reseeding);
  `blocks.slot_descriptions(C, html, prefix)` does a whole static body at
  once, keyed in document order — tfc-2027-priorities' 38 CSS bars go
  through it. Brand art and site nav are declared in the binding's
  `editability_ok`, not wired.
  The second: making a chart's labels slots made a NEW failure possible —
  retype `$3.0M` to `$4.1M` and the bar keeps its height, so the drawing
  disagrees with itself silently. `blocks.is_quantity` (the one rule, shared
  with check.py) flags a slotted `<text>` that states a figure;
  `svg_text(…, restates="<how it is remade>")` declares where the number
  comes from, exactly as `C.derived` does, and a SENTENCE is exempt — a
  caption is prose wherever its numbers came from. Worked examples:
  rxkids-fiscal (17), staff-toolkit (15), retitc and dotax-itep.
  A `data-desc` slot has no glyphs to float a field over, so it edits from
  the figure's right-click menu (Description (for screen readers)…). An
  image that came in through MARKDOWN (Insert image's box, a picture in a
  paragraph) keeps its alt in that markdown instead: the same menu item
  rewrites it there, the pilot verb is `describeImage(host, words, src?)`,
  and `audit()` / `docsync.check` flag an alt that is a file name
  (`alt_is_filename`, twinned in edit.html). INDESIGN_PARITY.md (16).
- **Every field opens, takes words, and every object moves — tested one by
  one (2026-10-21).** `tests/editor/every-field-opens.spec.js` opens EVERY
  slot of every bound report in the real editor (click, type, Escape,
  commit, undo), then again with the real pointer, double-clicks every table
  cell, opens every chart's and table's panel, moves every object through
  `place()` and drags a resize handle on each. CI runs it one job per
  report (editor-tests.yml's `sweep`, which the required gate waits on): every
  report when docsync/, the editor or the sweep changes, only the touched
  report when one project changes, and all of them nightly. Locally it is
  opt-in, about 20 minutes for everything:
  `DS_ONLY=rxkids npx playwright test every-field-opens.spec.js`
  (`DS_SWEEP=1` for every report). A new report is covered the day it is
  bound. What it
  found and the fixes, each pinned by `tests/editor/field-reach.spec.js`:
  a page's own click handler stealing a just-opened field (the primer's
  department popover), a field in a closed `<details>`, stand-ins wider than
  their paragraph, empty block slots at zero height, an invisible phrase
  stacked over a visible one taking the click (our-mission), icons measured
  by their glyph, a patched page's pictures collapsing to zero height
  until they reloaded, the mini toolbar lying across a small object at the
  top of a page, resize handles on endnote entries, and rxkids' childcare
  bars sized by a script the editor never runs (now `blocks.meter`).
- **Every text box moves and resizes, and a click in text types there
  (2026-09-22).** Reported on tfc-2027-priorities: a single click selected
  every word in the field (edit() selected the host's contents), and not one
  of its 141 fields could be moved — docsync.propose wired each as a slot and
  never as an object. The interaction model is now a slide tool's: a press
  that does not travel TYPES, with the caret where it landed (`caretAt`,
  `typeOnClick` from startDrag's release); a press that travels MOVES; the
  handles resize; Escape leaves the words and keeps the box selected (the way
  to align, lock or delete it — shift-click also selects without typing);
  and while the words are open, a grip beside the box (`.ds-movegrip`; under it, it covered the next paragraph) moves
  it without closing them. Words in a group take a click to select the
  group and a second to type (drilled in, handles and all); a double-click
  types at once, and from open words one click types in a grouped box
  (2026-12-10, group-text-click.spec.js); words inside a drawing keep their
  double-click.
  The guarantee has three nets: `docsync.check`'s IMMOVABLE TEXT (a
  `data-slot` with no `data-el` on it or above it — an error under
  `editability: strict`), the editor's own `#immov` chip and `audit()`'s
  `immovable-text` issues, and `tests/editor/text-boxes-move.spec.js`, which
  opens every bound report and drags a field on each strict one. The fixes
  that go with it: an imported page's markers are filled by
  `blocks.fill_markers` (every field, or the unit it is a piece of, gets
  `field.<key>`; published bytes unchanged until something moves), a list
  the renderer builds goes in `C.movable(key, markup)` (the `para.<key>`
  block C.html uses), and a moved flow element's strut holds its MARGIN box
  (`reserveMargin`/`reserveInline`, `strut_extra`) — a border-box strut let
  the line under a moved heading rise by the heading's margin. The live
  Budget Primer in ~/BudgetPrimerFinal still has 23 such fields (legend,
  table headers, the process ring's labels); its binding is `warn`, so they
  show as a warning there until its renderer is wired.
- **A rewritten test that only asserts a CSS declaration (`justify-content:
  center`, a class name, a boundingBox read right after a CSS transition
  starts) can pass against the exact bug it's meant to catch.** This bit us
  three times in one session — always verify a new/rewritten assertion FAILS
  on the pre-fix code before trusting it, not just that it passes on the fix.
