// ------------------------------------------------------------ swatches
// One colour picker for every colour control, and the Swatches panel.
//
// A report's colours live in layout.swatches ({name: hex | gradient}) and are
// worn as "@Name" or "@Name 60%" (a tint), resolved when the layout is read
// (layout.py resolve_swatches; INDESIGN_PARITY 40, 64). So a swatch is the
// colour that should be picked: redefine it and everything wearing it follows.
// Before this file every colour control drew its own row: the Fill panel
// offered the palette and generic defaults but no swatch, a table cell the
// palette and a wheel, the type card the palette, swatches and in-use colours.
// colourPicker() is the one row they all draw now, in one order:
//
//   None · eyedropper · custom · save-as-swatch
//   Swatches, each with its 60% and 30% tints under it
//   Palette    the binding's colours no swatch already names
//   Recent     the last colours picked in this report (this browser)
//   Also here  colours the report sets that are not swatches yet
//
// A chip is a button carrying the value it writes (data-value), named for a
// screen reader, reached with the arrow keys (the keymap row below), and, when
// the picker is told what the words sit on (a text colour), marked when the
// pair would be hard to read: the contrast Preflight measures, said at the
// moment of choosing instead of after. A fill gets no marks: a box's words
// change to a readable colour with its fill (boxReadable).

/** Solid swatch names, in the order the report keeps them. */
const solidSwatchNames = () => Object.keys(swatches()).filter(n => !isGradSwatch(n));
/** "@Name" / "@Name 60%". */
const swatchRef = (name, pct) => (pct && pct < 100 ? `@${name} ${pct}%` : `@${name}`);
/** Any stored colour value -> '#RRGGBB', or null (a gradient, an unknown swatch). */
function colourHex(v) {
  if (typeof v !== 'string') return null;
  const h = v.trim().startsWith('@') ? swatchHex(v.trim()) : v.trim();
  return typeof h === 'string' && HEX_RE.test(h) ? normHex(h).slice(0, 7) : null;
}
/** What a value is called: its swatch (and tint), else its hex. */
function colourLabel(v) {
  const m = typeof v === 'string' && /^@(.+?)(?:\s+(\d{1,3})%)?$/.exec(v.trim());
  if (m) return m[2] ? `${m[1].trim()} ${m[2]}%` : m[1].trim();
  return typeof v === 'string' ? v.toUpperCase() : 'gradient';
}
/** Does this value still mean something? (a swatch deleted since it was used) */
const colourValid = v => typeof v === 'string'
  && (v.startsWith('@') ? !!swatches()[(/^@(.+?)(?:\s+\d{1,3}%)?$/.exec(v) || [])[1]?.trim()] : HEX_RE.test(v));

// --- recent colours: per report, in this browser ---------------------------
const RECENT_MAX = 8;
const recentKey = () => 'cider-recent-colours:' + ((typeof M !== 'undefined' && M && M.id) || '');
function recentColours() {
  try {
    const v = JSON.parse(localStorage.getItem(recentKey()) || '[]');
    return Array.isArray(v) ? v.filter(colourValid) : [];
  } catch (e) { return []; /* file: or no storage */ }
}
function rememberColour(v) {
  if (!colourValid(v)) return;
  const list = [v, ...recentColours().filter(x => x !== v)].slice(0, RECENT_MAX);
  try { localStorage.setItem(recentKey(), JSON.stringify(list)); } catch (e) { /* file: */ }
}

// --- contrast ---------------------------------------------------------------
const rgbOfHex = hx => { const c = hexToRgb(hx); return c ? [c.r, c.g, c.b, 1] : null; };
/** WCAG ratio of two hex colours, or null. */
function contrastHex(a, b) {
  const x = rgbOfHex(a), y = rgbOfHex(b);
  return x && y ? contrastOf(x, y) : null;
}
/** The rgba a computed colour string names, as '#RRGGBB' (alpha dropped). */
function hexOfRgba(c) {
  if (!c) return null;
  return rgbToHex(c[0], c[1], c[2]).toUpperCase();
}
/** What an element's words are painted on, as a hex (null: a picture, a
 *  gradient, nothing measured). Preflight's own backdrop reading. */
function backdropHex(d, el) {
  try { const b = el && backdropOf(d, el); return b ? hexOfRgba(b) : null; }
  catch (e) { swallowed('backdropHex', e); return null; }
}
// --- the picker --------------------------------------------------------------
const SWP_CSS = `
.swp { display:flex; flex-direction:column; gap:6px; font:12px/1.3 system-ui, sans-serif; color:#2F3E46; }
.swp-h { font-size:11.5px; font-weight:600; color:#5F6D73; margin:4px 0 0; letter-spacing:.02em; }
.swp-row { display:flex; flex-wrap:wrap; gap:5px; align-items:center; }
.swp-ladder { display:grid; gap:4px 5px; grid-auto-flow:column; grid-template-rows:repeat(3, auto); justify-content:start; }
/* .swp first: a host's own button rule (.ds-menu button: block, full width) must not win */
.swp .swp-chip, .swp .swp-tool { display:inline-block; vertical-align:middle; flex:none; text-align:center; width:var(--swp-size, 24px); height:var(--swp-size, 24px); padding:0; margin:0;
  border:1px solid rgba(0,0,0,.18); border-radius:5px; cursor:pointer; position:relative; box-sizing:border-box;
  background:#fff; color:#2F3E46; font:13px/1 system-ui, sans-serif; }
.swp .swp-ladder .swp-chip.t60, .swp .swp-ladder .swp-chip.t30 { height:calc(var(--swp-size, 24px) * .62); }
.swp .swp-chip:hover, .swp .swp-tool:hover { outline:2px solid #2F3E46; outline-offset:1px; }
.swp .swp-chip:focus-visible, .swp .swp-tool:focus-visible { outline:2px solid #1E6194; outline-offset:2px; }
.swp .swp-chip.on { outline:2px solid #52796F; outline-offset:2px; }
.swp .swp-chip.none { background:#fff url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 10 10%27%3E%3Cpath d=%27M1 9L9 1%27 stroke=%27%23C0392B%27/%3E%3C/svg%3E") center/100% no-repeat; }
.swp .swp-chip.low::after { content:""; position:absolute; right:-1px; top:-1px; width:9px; height:9px;
  border-radius:0 5px 0 0; background:linear-gradient(225deg, #C0392B 50%, transparent 50%); }
.swp .swp-tool.custom { overflow:hidden; background:conic-gradient(#f66,#fd6,#6f6,#6ff,#66f,#f6f,#f66); }
.swp .swp-tool.custom input { opacity:0; width:100%; height:100%; padding:0; border:0; cursor:pointer; }
.ds-menu .swp { --swp-size:20px; padding:2px 8px 6px; gap:5px; }
.swp-ratio { min-height:16px; font-size:11.5px; color:#5F6D73; }
.swp-ratio b.bad { color:#B03A2E; }
.swp-ratio b.ok { color:#3D6B4F; }
`;
function ensureSwpCss(d) {
  if (d.getElementById('swp-css')) return;
  const s = d.createElement('style');
  s.id = 'swp-css';
  s.textContent = SWP_CSS;
  (d.head || d.documentElement).appendChild(s);
}

/** Draw the one colour picker into `host` (in the chrome or in the report's
 *  page, `d` says which). Options:
 *    current     the value set now ('@Deep Teal', '#52796F', a gradient, '')
 *    onPick(v)   called with the value to write ('@Name', '@Name 60%', '#hex',
 *                a gradient swatch ref, or null for None)
 *    gradients   offer the gradient swatches too (a fill that can take one)
 *    hexOnly     write plain hex even for a swatch (words in a run, a chart)
 *    none        a label for the None chip; omitted, no None chip
 *    tools       false leaves out None/eyedropper/custom/save (a host that
 *                draws its own)
 *    against     hex the chosen colour's WORDS sit on (a text colour)
 *    on          hex of the words that sit on the chosen FILL
 *    chipClass   extra class on every chip (a host's own hooks)
 *    compact     one wrapping row, no headings, no tint ladder (a right-click
 *                menu, which has to fit the window; the Fill panel has the rest) */
function colourPicker(d, host, opts = {}) {
  ensureSwpCss(d);
  const onPick = opts.onPick || (() => {});
  const cur = typeof opts.current === 'string' ? opts.current.trim() : '';
  const curKey = cur.toUpperCase();
  const wrap = d.createElement('div');
  wrap.className = 'swp';
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Colours');
  const readout = d.createElement('div');
  readout.className = 'swp-ratio';
  readout.setAttribute('aria-live', 'polite');
  const pair = hx => !hx ? null : opts.against ? [hx, opts.against] : opts.on ? [opts.on, hx] : null;
  const ratioOf = hx => { const p = pair(hx); return p ? contrastHex(p[0], p[1]) : null; };
  const say = (label, hx) => {
    const r = ratioOf(hx);
    readout.textContent = '';
    if (r == null) { readout.textContent = label; return; }
    const ok = r >= 4.5, big = r >= 3;
    const b = d.createElement('b');
    b.className = ok ? 'ok' : 'bad';
    b.textContent = `${r.toFixed(1)}:1`;
    readout.append(`${label} · contrast `, b,
      ok ? ' reads well' : big ? ' large text only' : ' hard to read');
  };
  const out = v => {
    if (v == null) return null;
    if (opts.hexOnly && typeof v === 'string' && v.startsWith('@')) return colourHex(v);
    return v;
  };
  const pick = v => { const w = out(v); if (w) rememberColour(w); onPick(w); };
  const chip = (row, value, label, cls = '') => {
    const b = d.createElement('button');
    b.type = 'button';
    const hx = colourHex(value);
    const r = ratioOf(hx);
    const low = r != null && r < 4.5;
    b.className = 'swp-chip' + (cls ? ' ' + cls : '') + (opts.chipClass ? ' ' + opts.chipClass : '')
      + (cur && value.toUpperCase() === curKey ? ' on' : '') + (low ? ' low' : '');
    b.dataset.value = value;
    b.style.background = cssFill(value);
    const hexNote = hx && label.toUpperCase() !== hx ? ` ${hx}` : '';
    b.title = label + hexNote + (r != null ? ` · contrast ${r.toFixed(1)}:1` : '');
    b.setAttribute('aria-label', label + (low ? ', hard to read here' : '')
      + (cur && value.toUpperCase() === curKey ? ', current' : ''));
    b.addEventListener('mouseenter', () => say(label, hx));
    b.addEventListener('focus', () => say(label, hx));
    b.addEventListener('click', () => pick(value));
    row.appendChild(b);
    return b;
  };
  const head = text => { const h = d.createElement('div'); h.className = 'swp-h'; h.textContent = text; wrap.appendChild(h); };
  const row = () => { const r = d.createElement('div'); r.className = 'swp-row'; wrap.appendChild(r); return r; };

  // tools: None, eyedropper, custom, save this colour as a swatch
  if (opts.tools !== false) {
    const t = row();
    if (opts.none) {
      const n = d.createElement('button');
      n.type = 'button';
      n.className = 'swp-chip none' + (opts.chipClass ? ' ' + opts.chipClass : '') + (cur ? '' : ' on');
      n.title = opts.none; n.setAttribute('aria-label', opts.none);
      n.addEventListener('click', () => onPick(null));
      t.appendChild(n);
    }
    if (hasEyeDropper()) {
      const e = d.createElement('button');
      e.type = 'button'; e.className = 'swp-tool'; e.textContent = '⦿';
      e.title = 'Pick a colour from anywhere on screen';
      e.setAttribute('aria-label', e.title);
      e.addEventListener('click', () => eyedrop(c => pick(c.toUpperCase())));
      t.appendChild(e);
    }
    const lab = d.createElement('label');
    lab.className = 'swp-tool custom';
    lab.title = 'Custom colour';
    const inp = d.createElement('input');
    inp.type = 'color';
    inp.setAttribute('aria-label', 'Custom colour');
    inp.value = colourHex(cur) || '#6B9E78';
    inp.addEventListener('change', () => pick(inp.value.toUpperCase()));
    lab.appendChild(inp);
    t.appendChild(lab);
    if (HEX_RE.test(cur) && !opts.hexOnly) {
      const s = d.createElement('button');
      s.type = 'button'; s.className = 'swp-tool'; s.textContent = '+';
      s.title = `Save ${cur.toUpperCase()} as a named swatch`;
      s.setAttribute('aria-label', s.title);
      s.addEventListener('click', async () => {
        const name = await askSwatchName(cur.toUpperCase());
        if (!name) return;
        await uiVerb('defineSwatch', name, normHex(cur));
        tell(`swatch "${name}" saved — every colour menu offers it now`);
      });
      t.appendChild(s);
    }
    if (!t.children.length) t.remove();
  }

  // swatches, each a column: the colour, then its 60% and 30% tints
  const names = solidSwatchNames();
  const named = new Set(names.map(n => colourHex('@' + n)).filter(Boolean));
  if (opts.compact) {
    const r = row();
    const seen = new Set();
    const add = (v, label) => { if (seen.has(v.toUpperCase()) || r.children.length >= 18) return; seen.add(v.toUpperCase()); chip(r, v, label); };
    names.forEach(n => add('@' + n, n));
    if (opts.gradients) Object.keys(swatches()).filter(isGradSwatch).forEach(n => add('@' + n, `${n} (gradient)`));
    (M.palette || []).map(c => normHex(c).slice(0, 7)).filter(c => !named.has(c)).forEach(c => add(c, c));
    recentColours().filter(v => opts.gradients || !(v.startsWith('@') && isGradSwatch(v.slice(1).replace(/\s+\d{1,3}%$/, ''))))
      .forEach(v => add(opts.hexOnly ? (colourHex(v) || v) : v, colourLabel(v)));
    if (opts.against || opts.on) wrap.appendChild(readout);
    host.appendChild(wrap);
    return wrap;
  }
  if (names.length || (opts.gradients && Object.keys(swatches()).some(isGradSwatch))) {
    head('Swatches');
    if (names.length) {
      for (let i = 0; i < names.length; i += 9) {
        const lad = d.createElement('div');
        lad.className = 'swp-ladder';
        names.slice(i, i + 9).forEach(n => SWP_TINTS.forEach(t =>
          chip(lad, swatchRef(n, t), t === 100 ? n : `${n} ${t}%`, t === 100 ? '' : 't' + t)));
        wrap.appendChild(lad);
      }
    }
    if (opts.gradients) {
      const g = Object.keys(swatches()).filter(isGradSwatch);
      if (g.length) { const r = row(); g.forEach(n => chip(r, '@' + n, `${n} (gradient)`)); }
    }
  }
  // the binding's palette, for a report whose colours are not named yet
  const pal = [...new Set((M.palette || []).map(c => normHex(c).slice(0, 7)))].filter(c => !named.has(c));
  if (pal.length) {
    head(names.length ? 'Palette' : 'Report palette');
    const r = row();
    pal.forEach(c => chip(r, c, c));
  }
  const shown = new Set([...named, ...pal]);
  const rec = recentColours().filter(v => opts.gradients || !(v.startsWith('@') && isGradSwatch(v.slice(1).replace(/\s+\d{1,3}%$/, ''))));
  if (rec.length) {
    head('Recent');
    const r = row();
    rec.forEach(v => chip(r, opts.hexOnly ? (colourHex(v) || v) : v, colourLabel(v)));
  }
  let also = [];
  try {
    also = coloursInUse().filter(c => c.raw && !c.named && !shown.has(c.hex.slice(0, 7))).slice(0, 8);
  } catch (e) { swallowed('colourPicker: colours in use', e); }
  if (also.length) {
    head('Also in this report');
    const r = row();
    also.forEach(c => chip(r, c.hex.slice(0, 7), c.hex.slice(0, 7)));
  }
  if (opts.against || opts.on) {
    wrap.appendChild(readout);
    const hx = colourHex(cur);
    if (hx) say(colourLabel(cur), hx);
  }
  host.appendChild(wrap);
  return wrap;
}
const SWP_TINTS = [100, 60, 30];

/** A colour <select> (a list marker, a paragraph rule): none, the swatches,
 *  the palette colours no swatch names, and the current value even when it is
 *  none of those. */
function fillColourSelect(sel, cur, none) {
  sel.textContent = '';
  const names = solidSwatchNames();
  const opts = [['', none], ...names.map(n => ['@' + n, n])];
  const named = new Set(names.map(n => colourHex('@' + n)));
  (M.palette || []).forEach(c => {
    const h = normHex(c).slice(0, 7);
    if (!named.has(h) && !opts.some(o => o[0] === h)) opts.push([h, h]);
  });
  const have = cur ? (String(cur).startsWith('@') ? String(cur).trim() : normHex(String(cur))) : '';
  if (have && !opts.some(o => o[0] === have)) opts.push([have, colourLabel(have)]);
  opts.forEach(([v, t]) => {
    const o = sel.ownerDocument.createElement('option');
    o.value = v; o.textContent = t;
    if (v) o.style.color = colourHex(v) || '';
    sel.appendChild(o);
  });
  sel.value = have;
}

/** Ask for a swatch name (letters, digits, spaces, - and _), or null. */
async function askSwatchName(hex, value = '') {
  const got = await dsForm('New swatch', [{ name: 'name', type: 'text', label: `Name for ${hex}`, value }],
    { okLabel: 'Save', validate: v => {
      const n = asciiName(v.name).trim();
      if (!/^[A-Za-z0-9 _-]{1,30}$/.test(n)) return 'letters, digits, spaces, - and _';
      return swatches()[n] ? `there is already a swatch called ${n}` : '';
    } });
  return got == null ? null : asciiName(got.name).trim();
}

// Arrow keys move between the chips of one picker, by where they sit (a
// ladder is a grid, the other rows wrap), in the chrome and in the page.
keymap.bind((e, d) => {
  if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key) || e.metaKey || e.ctrlKey || e.altKey) return false;
  const a = d.activeElement;
  if (!a || !a.classList || !(a.classList.contains('swp-chip') || a.classList.contains('swp-tool'))) return false;
  const root = a.closest('.swp');
  if (!root) return false;
  const all = [...root.querySelectorAll('.swp-chip, .swp-tool input, button.swp-tool')]
    .filter(x => x.getClientRects().length);
  const me = a.getBoundingClientRect(), mx = me.left + me.width / 2, my = me.top + me.height / 2;
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  let best = null, bestScore = Infinity;
  all.forEach(x => {
    if (x === a) return;
    const r = x.getBoundingClientRect();
    const dx = r.left + r.width / 2 - mx, dy = r.top + r.height / 2 - my;
    const along = dx * dir[0] + dy * dir[1];
    if (along <= 2) return;
    const across = Math.abs(dir[0] ? dy : dx);
    const score = along + across * 3;
    if (score < bestScore) { bestScore = score; best = x; }
  });
  if (best) best.focus();
  return true;
}, { doc: 'both', scope: 'popup', inText: false, name: 'colour picker arrows' });

// --- swatch upkeep: uses, rename, delete with a replacement ------------------
/** Every string in the layout (and in the gradient swatches' stops) that
 *  names swatch `name`: fn(holder, key, pct) may rewrite it. */
function walkSwatchRefs(name, fn) {
  const re = /^@([A-Za-z0-9 _-]{1,30}?)(?:\s+(\d{1,3})%)?$/;
  const walk = o => {
    if (Array.isArray(o)) { o.forEach((v, i) => visit(o, i, v)); return; }
    if (!o || typeof o !== 'object') return;
    Object.keys(o).forEach(k => visit(o, k, o[k]));
  };
  const visit = (holder, k, v) => {
    if (typeof v === 'string') {
      const m = v.startsWith('@') && re.exec(v.trim());
      if (m && m[1].trim() === name) fn(holder, k, m[2] ? +m[2] : null);
      return;
    }
    walk(v);
  };
  Object.keys(layout).forEach(k => { if (k !== 'swatches') walk(layout[k]); });
  Object.keys(swatches()).forEach(n => { if (n !== name && isGradSwatch(n)) walk(swatches()[n]); });
}
function swatchUses(name) { let n = 0; walkSwatchRefs(name, () => { n++; }); return n; }
/** Rename a swatch: the key moves (keeping its place in the list) and every
 *  use follows. */
function renameSwatchCore(from, to) {
  const sw = layout.swatches || {};
  if (!(from in sw) || from === to) return 0;
  let n = 0;
  walkSwatchRefs(from, (h, k, pct) => { h[k] = swatchRef(to, pct); n++; });
  layout.swatches = Object.fromEntries(Object.entries(sw).map(([k, v]) => [k === from ? to : k, v]));
  return n;
}
/** Delete a swatch, its uses taking another swatch (same tint), or, with no
 *  replacement, the colour it stood for (swatchUnlink). */
function deleteSwatchCore(name, replacement) {
  let n = 0;
  if (replacement) walkSwatchRefs(name, (h, k, pct) => { h[k] = swatchRef(replacement, pct); n++; });
  else { n = swatchUses(name); swatchUnlink(name); }
  delete layout.swatches[name];
  if (!Object.keys(layout.swatches).length) delete layout.swatches;
  return n;
}

// --- what may wear a swatch --------------------------------------------------
// layout.py resolves "@Name" only in a colour key it knows (resolve_swatches'
// COLOR_KEYS) holding ONE colour, and in the fill map ({"page.2": …}); a list (a chart's colors, bandCols) and a
// chart's own looks are read as written. Linking anything else would leave
// "@Name" where the engine wants a colour.
const LINKABLE_KEYS = new Set(['fill', 'stroke', 'color', 'shade', 'headerFill', 'headerColor', 'footerFill', 'band', 'bg']);
const linkablePath = path => {
  if (path.length === 2 && path[0] === 'fill') return true;   // a page's or placed element's fill
  const k = path[path.length - 1];
  return typeof k === 'string' && LINKABLE_KEYS.has(k)
    && !path.some(p => p === 'chart' || p === 'charts' || p === 'swatches');
};

// --- the topic colour ----------------------------------------------------------
// A report's topic colour is the swatch called Topic: the accent that says
// which issue it is about (the cycle keys a report to one: tax blue, transit
// slate…). The scheme switch is that swatch's value (applySchemeColor).
const TOPIC = 'Topic';
/** Make `value` (a swatch ref or a hex) the topic colour: a Topic swatch of
 *  its colour, and every use of it wearing "@Topic" (a tint keeps its tint). */
function makeTopicCore(value) {
  const hx = colourHex(value);
  if (!hx) return 0;
  layout.swatches = { [TOPIC]: hx, ...(layout.swatches || {}) };
  layout.swatches[TOPIC] = hx;
  let n = 0;
  const m = /^@(.+?)(?:\s+\d{1,3}%)?$/.exec(value);
  if (m) walkSwatchRefs(m[1].trim(), (h, k, pct) => { h[k] = swatchRef(TOPIC, pct); n++; });
  else walkColours((v, path) => {
    if (HEX_RE.test(v) && normHex(v) === hx && linkablePath(path)) { n++; return '@' + TOPIC; }
  });
  return n;
}

// --- the Swatches panel ----------------------------------------------------------
// InDesign's Swatches panel, cut to what a report needs: the topic colour and
// what it can change to; every swatch with its uses (click to fill the
// selection, edit to recolour everything wearing it, rename, delete with a
// replacement); then the colours set but not named yet (select, name,
// replace), the tidy-up tools, and the published palettes.
function coloursRender() {
  const topicHost = $('cl-topic'), tools = $('cl-tools'), list = $('cl-list');
  topicHost.textContent = ''; tools.textContent = ''; list.textContent = '';
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const button = (text, title, fn, host) => {
    const b = el('button', null, text);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', fn);
    if (host) host.appendChild(b);
    return b;
  };
  const after = () => coloursRender();
  const chipFor = (value, label, onClick) => {
    const c = el('button', 'cl-chip');
    c.type = 'button';
    c.style.background = cssFill(value);
    c.dataset.value = value;
    c.title = label;
    c.setAttribute('aria-label', label);
    c.addEventListener('click', onClick);
    return c;
  };
  // A swatch clicked here fills the selection, as in InDesign's panel.
  const fillSel = async v => {
    const ids = [...selIds].filter(id => !isLocked(id));
    if (!ids.length) { tell('select something on the page, then click a swatch to fill it'); return; }
    await changeDoc(() => { ids.forEach(id => fillTargets(id).set(v)); });
    rememberColour(v);
    paintSel($('out').contentDocument);
  };

  // --- the topic colour ---
  const sw = swatches();
  const topic = typeof sw[TOPIC] === 'string' ? normHex(sw[TOPIC]).slice(0, 7) : null;
  topicHost.appendChild(el('h4', 'cl-h', 'Topic colour'));
  if (topic) {
    const r = el('div', 'cl-row');
    r.appendChild(chipFor('@' + TOPIC, `Topic ${topic}`, () => fillSel('@' + TOPIC)));
    const same = solidSwatchNames().find(n => n !== TOPIC && colourHex('@' + n) === topic);
    const mid = el('div');
    mid.append(el('div', null, same ? `${same} · ${topic}` : topic),
      el('div', 'cl-meta', (n => `${n} use${n === 1 ? ' follows' : 's follow'} it`)(swatchUses(TOPIC))));
    r.appendChild(mid);
    topicHost.appendChild(r);
    topicHost.appendChild(el('p', 'cl-note', 'Change the topic colour: everything wearing it follows, in one undo step.'));
  } else {
    topicHost.appendChild(el('p', 'cl-note',
      'No topic colour yet. Pick the colour that marks this report’s topic; everything in that colour will follow it from then on.'));
  }
  const choices = d => {
    const g = el('div', 'cl-choices');
    const seen = new Set(topic ? [topic] : []);
    const offer = (value, label) => {
      const hx = colourHex(value);
      if (!hx || seen.has(hx)) return;
      const [r1, g1, b1] = rgbOfHex(hx);
      if (lumOf([r1, g1, b1]) > 0.8) return;       // paper and pale tints are not a topic
      seen.add(hx);
      g.appendChild(chipFor(value, `${label} ${hx}`, () => d(value, label)));
    };
    solidSwatchNames().filter(n => n !== TOPIC).forEach(n => offer('@' + n, n));
    return { g, offer };
  };
  if (topic) {
    const { g, offer } = choices(async (v, label) => {
      const r = await applySchemeColor(colourHex(v));
      tell(r.ok ? `topic colour is ${label} now — ${r.swapped} use${r.swapped === 1 ? '' : 's'} followed; ⌘Z undoes` : r.error);
      after();
    });
    topicHost.appendChild(g);
    templatesInfo().then(info => {
      ((info.style && info.style.schemes) || []).forEach(s => offer(s.color, s.name));
    });
  } else {
    const { g, offer } = choices(async (v, label) => {
      const n = await changeDoc(() => makeTopicCore(v));
      tell(`${label} is the topic colour — ${n || 0} use${n === 1 ? '' : 's'} linked; ⌘Z undoes`);
      after();
    });
    coloursInUse().filter(c => c.raw && !c.named).slice(0, 10).forEach(c => offer(c.hex.slice(0, 7), c.hex.slice(0, 7)));
    if (g.children.length) topicHost.appendChild(g);
  }

  // --- the swatches ---
  const names = Object.keys(sw);
  const head = el('div', 'cl-headrow');
  head.appendChild(el('h4', 'cl-h', 'Swatches'));
  button('+ New swatch…', 'Name a colour so every menu offers it and a change to it changes every use', async () => {
    const start = (() => {
      const id = [...selIds][0];
      const v = id ? fillTargets(id).get() : null;
      return colourHex(v) || '#52796F';
    })();
    const got = await dsForm('New swatch', [
      { name: 'name', label: 'Name', value: '' },
      { name: 'hex', label: 'Colour (#RRGGBB)', value: start },
    ], { okLabel: 'Save', validate: v => {
      const n = asciiName(v.name).trim();
      if (!/^[A-Za-z0-9 _-]{1,30}$/.test(n)) return 'a name of letters, digits, spaces, - and _';
      if (swatches()[n]) return `there is already a swatch called ${n}`;
      return /^#?[0-9a-f]{6}$/i.test(v.hex.trim()) ? '' : 'a colour like #52796F';
    } });
    if (got == null) return;
    await uiVerb('defineSwatch', asciiName(got.name).trim(), '#' + got.hex.trim().replace('#', '').toUpperCase());
    after();
  }, head);
  list.appendChild(head);
  if (!names.length) list.appendChild(el('p', 'cl-note', 'No swatches yet. Name a colour below, or make a new one.'));
  names.forEach(n => {
    const grad = isGradSwatch(n);
    const hx = grad ? null : colourHex('@' + n);
    const row = el('div', 'cl-row');
    row.dataset.swatch = n;
    row.appendChild(chipFor('@' + n, `${n} — fill the selection`, () => fillSel('@' + n)));
    const mid = el('div');
    const uses = swatchUses(n);
    mid.append(el('div', null, grad ? `${n} · gradient` : `${n} · ${hx}`),
      el('div', 'cl-meta', uses ? `${uses} use${uses === 1 ? '' : 's'}` : 'not used'));
    row.appendChild(mid);
    const acts = el('div', 'cl-acts');
    if (!grad) button('Edit…', 'Change its colour (everything wearing it follows) or its name', async () => {
      const got = await dsForm(`Swatch ${n}`, [
        { name: 'name', label: 'Name', value: n },
        { name: 'hex', label: 'Colour (#RRGGBB)', value: hx || '' },
      ], { okLabel: 'Save', validate: v => {
        const nn = asciiName(v.name).trim();
        if (!/^[A-Za-z0-9 _-]{1,30}$/.test(nn)) return 'a name of letters, digits, spaces, - and _';
        if (nn !== n && swatches()[nn]) return `there is already a swatch called ${nn}`;
        if (n === TOPIC && nn !== n) return 'Topic is the topic colour; give another swatch a new name instead';
        return /^#?[0-9a-f]{6}$/i.test(v.hex.trim()) ? '' : 'a colour like #52796F';
      } });
      if (got == null) return;
      const nn = asciiName(got.name).trim(), nh = '#' + got.hex.trim().replace('#', '').toUpperCase();
      await changeDoc(() => {
        if (nn !== n) renameSwatchCore(n, nn);
        layout.swatches[nn] = nh;
      });
      tell(nn !== n ? `${n} is ${nn} now` : `${n} is ${nh} now — ${uses} use${uses === 1 ? '' : 's'} followed`);
      after();
    }, acts);
    button('Delete…', 'Delete it; what wears it takes another swatch, or keeps the colour', async () => {
      const others = names.filter(o => o !== n && isGradSwatch(o) === grad);
      const got = await dsForm(`Delete swatch ${n}`, [{
        name: 'to', type: 'select', label: uses ? `Its ${uses} use${uses === 1 ? '' : 's'} take` : 'It is not used',
        value: '', options: [{ value: '', label: grad ? 'the gradient it stands for' : `its colour, ${hx}` },
          ...others.map(o => ({ value: o, label: `the swatch ${o}` }))],
      }], { okLabel: 'Delete' });
      if (got == null) return;
      await changeDoc(() => deleteSwatchCore(n, got.to || null));
      tell(`swatch ${n} deleted`);
      after();
    }, acts);
    row.appendChild(acts);
    list.appendChild(row);
  });

  // --- colours set but not named ---
  const cs = coloursInUse().filter(c => c.raw && !c.named);
  const uh = el('div', 'cl-headrow');
  uh.appendChild(el('h4', 'cl-h', 'Not yet swatches'));
  const nameAll = button(`Name all ${cs.length}`, 'Make a swatch of each, and link its uses to it', async () => {
    const r = await uiVerb('nameAllColours');
    if (r) tell(`${r.made} swatch${r.made === 1 ? '' : 'es'} made, ${r.linked} use${r.linked === 1 ? '' : 's'} linked`);
    after();
  }, uh);
  nameAll.disabled = !cs.length;
  list.appendChild(uh);
  if (!cs.length) list.appendChild(el('p', 'cl-note', 'Every colour this report sets is a swatch.'));
  cs.forEach(c => {
    const hex = c.hex.slice(0, 7);
    const row = el('div', 'cl-row');
    row.dataset.hex = c.hex;
    row.appendChild(chipFor(c.hex, `${c.hex} — fill the selection`, () => fillSel(c.hex)));
    const u = [...new Set(c.uses)];
    const mid = el('div');
    mid.append(el('div', null, c.hex),
      el('div', 'cl-meta', `${c.uses.length} use${c.uses.length === 1 ? '' : 's'}: ${u.slice(0, 4).join(', ')}${u.length > 4 ? '…' : ''}`));
    row.appendChild(mid);
    const acts = el('div', 'cl-acts');
    button('Select', 'Select what wears it', () => {
      const d = $('out').contentDocument;
      const ids = u.filter(i => d.querySelector(`[data-el="${CSS.escape(i)}"], [data-shape="${CSS.escape(i)}"]`));
      if (ids.length) setSel(d, ids);
      tell(ids.length ? `${ids.length} selected` : 'nothing on the page to select — it is a style or a page colour');
    }, acts);
    button('Name…', 'Make it a swatch; its uses wear the swatch', async () => {
      const name = await askSwatchName(hex);
      if (!name) return;
      await changeDoc(() => {
        (layout.swatches = layout.swatches || {})[name] = hex;
        walkColours((v, path) => (HEX_RE.test(v) && normHex(v) === c.hex && linkablePath(path) ? '@' + name : undefined));
      });
      after();
    }, acts);
    button('Replace…', 'Replace it everywhere with another colour or a swatch', async () => {
      const got = await dsForm(`Replace ${c.hex} everywhere`, [{ name: 'to', label: 'With (a #hex, or @Swatch)', value: c.hex }], {
        okLabel: 'Replace', validate: v => (HEX_RE.test(v.to.trim()) || (/^@/.test(v.to.trim()) && swatches()[v.to.trim().slice(1)])) ? '' : 'a colour like #1E6194, or @ and a swatch name' });
      if (got == null) return;
      const r = await uiVerb('replaceColour', c.hex, got.to.trim());
      if (r) tell(`replaced in ${r.replaced} place${r.replaced === 1 ? '' : 's'}`);
      after();
    }, acts);
    row.appendChild(acts);
    list.appendChild(row);
  });

  // --- tidy up, and the published palettes ---
  const du = button('Delete unused…', 'Swatches, and styles, nothing in this report uses', () => deleteUnusedDialog().then(after), tools);
  du.disabled = !unusedStyles().swatches.length && !Object.keys(swatches()).length;
  templatesInfo().then(info => {
    const pals = (info.templates || []).filter(t => (t.palette || []).length);
    if (!pals.length || !list.isConnected) return;
    const det = el('details', 'cl-pals');
    det.appendChild(el('summary', null, 'Published palettes'));
    det.appendChild(el('p', 'cl-note', 'From the 2025–26 Hawaiʻi Appleseed reports. Click one to fill the selection.'));
    pals.forEach(t => {
      det.appendChild(el('div', 'cl-meta', t.name));
      const g = el('div', 'cl-choices');
      t.palette.forEach(c => g.appendChild(chipFor(c, c, () => fillSel(c))));
      det.appendChild(g);
    });
    list.appendChild(det);
  });
}
