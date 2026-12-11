#!/usr/bin/env node
// The headless editor: lays out a report nobody has open, for the staff hub.
//
// The page is laid out — measured, clamped, drawn — only by the editor, a
// browser program (Pyodide renders the report). So the hub's connector could
// change a page, or say what is on it, only while somebody had the report open
// in a tab: arrange_report, check_report and read_report's page map all
// refused with "nobody has this report open". This is the editor with nobody
// at it. The hub POSTs a job here; this opens the hub's OWN deployed editor in
// headless Chromium on that report, runs the job with the functions an open
// tab runs for the same request — hubPilot() for ops, the docsync.api reads
// for questions — and answers with what that editor measured on the page it
// rendered, plus the files it ended with. The hub saves those as the person.
// Nothing here estimates anything: it is the same editor, the same verbs, the
// same layout checks (layout.new, fit), on the same files.
//
// --- where the files come from: the door --------------------------------------
//
// The hub sits behind Cloudflare Access, and this machine has no key to it and
// needs none. Each job carries a DOOR: a token the hub signed for one person,
// one report, three minutes. Every request the headless editor makes to the
// hub's origin is answered from GET <origin>/api/mcp?door=<token>&path=<path>,
// which hands out only what one editor needs to open that one report, as that
// person, read only (functions/api/mcp.js doorGet in the hub). A job whose
// door the hub does not honour fails on its first file. So a stranger who
// reaches this server can make it do nothing but ask the hub and be refused,
// and this machine holds no secret. Writes never leave the page: every
// non-GET request (autosave, comments) is answered 403 here, and the room's
// websocket is closed, so the editor works alone, as a tab whose relay is
// down does. The hub writes the result itself, with its own checks.
//
// --- running it -----------------------------------------------------------------
//
//   node measure/server.mjs                 port 8797 (MEASURE_PORT)
//   MEASURE_ORIGINS=https://a,https://b     hubs it will open (default: the
//                                           production hub; *.staff-updates-
//                                           internal.pages.dev previews too)
//
// On Devin's Mac mini it runs from ~/repos/Cider under a LaunchAgent and is
// reached through a Tailscale Funnel; see measure/README.md.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.MEASURE_PORT || 8797);
const HOST = process.env.MEASURE_HOST || '127.0.0.1';
const CACHE = process.env.MEASURE_CACHE || path.join(os.homedir(), 'Library', 'Caches', 'cider-measure');
const PROD = 'https://staff-updates-internal.pages.dev';
const ORIGINS = (process.env.MEASURE_ORIGINS || PROD).split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
/** A preview or staging deployment of the hub serves its own editor, and
 *  the door it mints opens only that deployment: allowed like production. */
const PREVIEW = /^https:\/\/[a-z0-9-]+\.staff-updates-internal\.pages\.dev$/;
/** From cold: Pyodide boot, the report's render, the job, a second render. */
const JOB_MS = Number(process.env.MEASURE_JOB_MS || 80_000);
/** One editor at a time — each is a whole Pyodide — and one more waiting. */
const MAX_WAITING = 1;
/** The questions an editor answers (collab/src/room.js ASKS, edit.html onAsk). */
export const ASKS = ['inventory', 'preflight', 'audit', 'hyperlinks', 'colours', 'fontsInUse', 'links', 'styles', 'notes', 'overrides', 'stories'];
const ID_RE = /^[A-Za-z0-9._-]{1,100}$/;
const ROOM_RE = /^[A-Za-z0-9._-]+~[A-Za-z0-9._-]+~[A-Za-z0-9._-]+$/;

const log = (...a) => console.log(new Date().toISOString(), ...a);

/** Which origin a job may name: one of ORIGINS, or a hub preview. */
export function originAllowed(o, allowed = ORIGINS) {
  if (typeof o !== 'string') return false;
  const clean = o.replace(/\/+$/, '');
  return allowed.includes(clean) || PREVIEW.test(clean);
}

/** A job, checked; or {error}. */
export function readJob(j, allowed = ORIGINS) {
  if (!j || typeof j !== 'object' || j.v !== 1) return { error: 'a job is {v: 1, origin, door, project, room, mode, …}' };
  if (!originAllowed(j.origin, allowed)) return { error: `not a hub this editor opens: ${j.origin}` };
  if (typeof j.door !== 'string' || j.door.length < 20 || j.door.length > 4000) return { error: 'a door is required' };
  if (!ID_RE.test(j.project || '')) return { error: 'project must be a report id' };
  if (!ROOM_RE.test(j.room || '')) return { error: 'room must be owner~repo~project' };
  if (j.mode === 'pilot') {
    if (!Array.isArray(j.ops) || !j.ops.length || j.ops.length > 40) return { error: 'ops: 1 to 40 of them' };
  } else if (j.mode === 'ask') {
    if (!Array.isArray(j.asks) || !j.asks.length || j.asks.some(a => !ASKS.includes(a))) return { error: `asks: some of ${ASKS.join(', ')}` };
  } else if (j.mode === 'snap') {
    const e = snapError(j.snap);
    if (e) return { error: e };
  } else return { error: "mode is 'pilot', 'ask' or 'snap'" };
  const f = j.files;
  if (f != null && (typeof f !== 'object' || typeof f.content !== 'string' || (f.layout != null && typeof f.layout !== 'string'))) {
    return { error: 'files are {content, layout} or null' };
  }
  return { job: { ...j, origin: j.origin.replace(/\/+$/, '') } };
}

/** A picture job's `snap`: {page, x, y, w, h, scale, ids}. All optional:
 *  the first page, the whole of it, at 96 pixels an inch. */
export const SNAP_MAX_PX = 2000;            // the longest edge of a picture
export const SNAP_MAX_IN = 17;              // of page in one picture (a tabloid's long side)
export function snapError(s) {
  const how = 'snap: {page: a page id, x, y, w, h: a region in page inches, scale: 0.25 to 8 (1 is 96 pixels an inch), ids: [element ids to fit]}';
  if (s == null) return null;
  if (typeof s !== 'object' || Array.isArray(s)) return how;
  for (const k of ['x', 'y', 'w', 'h', 'scale']) {
    if (s[k] != null && !(typeof s[k] === 'number' && isFinite(s[k]) && s[k] >= 0)) return `snap: ${k} is a number, 0 or more — ${how}`;
  }
  if ((s.w != null && !s.w) || (s.h != null && !s.h)) return 'snap: w and h are more than 0';
  if (s.scale != null && (s.scale < 0.25 || s.scale > 8)) return 'snap: scale is 0.25 to 8';
  if (s.page != null && !['string', 'number'].includes(typeof s.page)) return how;
  if (s.ids != null && !(Array.isArray(s.ids) && s.ids.length <= 40 && s.ids.every(i => typeof i === 'string'))) return 'snap: ids is a list of element ids';
  return null;
}

/** The window a picture is taken in, in CSS pixels: the largest region that
 *  scale allows (SNAP_MAX_PX of picture, SNAP_MAX_IN of page) with room for
 *  the editor's bars round it — and no larger, because the browser draws the
 *  whole window at that density (2000 by 2200 at 8x closed it). */
export function snapWindow(scale) {
  const side = Math.ceil(Math.min(SNAP_MAX_IN * 96, SNAP_MAX_PX / scale));
  return { width: Math.max(1000, side + 500), height: Math.max(760, side + 500) };
}

// --- files ----------------------------------------------------------------------

/** Under /primer/, the files that are the same for everyone at one deploy:
 *  the editor and the vendored engines. Kept on disk by the deploy's commit,
 *  so a second job opens without fetching the editor again. Not the
 *  registry, a hub-made report's engine (rewritten per document) or any
 *  image (an upload can replace one under the same name). */
export function cacheable(p) {
  return p.startsWith('/primer/') && p !== '/primer/projects.json' && !p.startsWith('/primer/_hub/')
    && !/\/assets\//.test(p) && !p.endsWith('/');
}
const cdn = /^https:\/\/cdn\.jsdelivr\.net\//;
const keyFile = (...parts) => path.join(CACHE, ...parts.slice(0, -1),
  crypto.createHash('sha1').update(parts[parts.length - 1]).digest('hex'));
function readCached(file) {
  try { return { body: fs.readFileSync(file), meta: JSON.parse(fs.readFileSync(file + '.json', 'utf8')) }; } catch { return null; }
}
function writeCached(file, body, meta) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.part`;
    fs.writeFileSync(tmp, body);
    fs.writeFileSync(file + '.json', JSON.stringify(meta));
    fs.renameSync(tmp, file);
  } catch (e) { log('cache write failed', e.message); }
}
/** Only the last few deploys' files are worth keeping. */
function pruneCache(keep = 3) {
  try {
    const dir = path.join(CACHE, 'hub');
    const all = fs.readdirSync(dir).map(n => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const { n } of all.slice(keep)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  } catch { /* nothing cached yet */ }
}

/** One file from the hub, through the job's door. */
async function throughDoor(job, p) {
  const u = `${job.origin}/api/mcp?door=${encodeURIComponent(job.door)}&path=${encodeURIComponent(p)}`;
  const r = await fetch(u, { signal: AbortSignal.timeout(30_000) });
  const body = Buffer.from(await r.arrayBuffer());
  return { status: r.status, body, type: r.headers.get('content-type') || 'application/octet-stream', commit: r.headers.get('x-hub-commit') || null };
}

// --- one job --------------------------------------------------------------------

let browser = null;
async function theBrowser() {
  if (browser && browser.isConnected()) return browser;
  browser = await chromium.launch({ headless: true });
  return browser;
}

/** The job, run in a fresh context (nothing a previous report left in
 *  storage can reach this one). Resolves to the answer the hub reads. */
export async function runJob(job) {
  const t0 = Date.now();
  // The door first, and the deploy it opens: a door the hub does not honour
  // ends the job here, before a browser is started.
  const probe = await throughDoor(job, '/primer/projects.json');
  if (probe.status !== 200) {
    let why = '';
    try { why = JSON.parse(probe.body.toString()).error || ''; } catch { /* not JSON */ }
    return { ok: false, door: probe.status, error: `the hub refused the door (${probe.status}${why ? ': ' + why : ''})` };
  }
  // Files are kept by the deploy's commit, so only a real one: a local
  // `wrangler pages dev` says 0000000 for every build, which would serve one
  // run's editor to the next.
  const commit = /^[0-9a-f]{7,40}$/.test(probe.commit || '') && !/^0+$/.test(probe.commit) ? probe.commit : null;
  const b = await theBrowser();
  // A picture is taken with the page at 100% and the SCREEN made denser, so
  // the editor lays out exactly what it lays out for everything else; and in
  // a window tall and wide enough to hold the largest region whole.
  const snapping = job.mode === 'snap';
  const ctx = await b.newContext(snapping
    ? { viewport: snapWindow((job.snap && job.snap.scale) || 1), serviceWorkers: 'block', deviceScaleFactor: (job.snap && job.snap.scale) || 1 }
    : { viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', deviceScaleFactor: 1 });
  const errors = [];
  try {
    // The editor's autosave would only be refused here (below), but a
    // refused save is a red bar and a retry loop: off from the start.
    await ctx.addInitScript(() => { try { localStorage.setItem('primer-autosave', 'off'); } catch (e) { /* private mode */ } });
    // The room is the hub's websocket; this editor works alone.
    await ctx.routeWebSocket(/\/api\/collab\//, ws => ws.close({ code: 1000, reason: 'the headless editor works alone' }));
    const docs = `/api/docs/${job.room}`;
    await ctx.route('**/*', async route => {
      const req = route.request();
      const url = new URL(req.url());
      try {
        if (cdn.test(req.url())) return await fromCdn(route, req.url());
        if (url.origin !== job.origin) return await route.continue();
        if (req.method() !== 'GET' && req.method() !== 'HEAD') {
          return await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'the headless editor writes nothing; the hub saves its result' }) });
        }
        const p = url.pathname;
        // What the sleeping room holds, when the hub sent it: the copy the
        // first person in would be handed (the store's can be behind it).
        if (job.files && (p === docs + '/content' || p === docs + '/layout')) {
          const text = p.endsWith('/content') ? job.files.content : job.files.layout;
          if (text == null) return await route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"none"}' });
          return await route.fulfill({ status: 200, contentType: p.endsWith('/content') ? 'text/markdown; charset=utf-8' : 'application/json', body: text });
        }
        const file = commit && cacheable(p) ? keyFile('hub', commit, p) : null;
        const hit = file && readCached(file);
        if (hit) return await route.fulfill({ status: 200, contentType: hit.meta.type, body: hit.body });
        const r = await throughDoor(job, p + url.search);
        if (file && r.status === 200 && r.commit === commit) writeCached(file, r.body, { type: r.type });
        return await route.fulfill({ status: r.status, contentType: r.type, body: r.body });
      } catch (e) {
        errors.push(`${url.pathname}: ${e.message}`);
        try { await route.abort(); } catch { /* the page is gone */ }
      }
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('page: ' + e.message));
    await page.goto(`${job.origin}/primer/edit.html?project=${encodeURIComponent(job.project)}`, { timeout: JOB_MS });
    await page.waitForSelector('#out[data-ds-live]', { state: 'attached', timeout: JOB_MS });
    await page.frameLocator('#out').locator('.page').first().waitFor({ state: 'visible', timeout: JOB_MS });
    await settle(page);
    const role = await page.evaluate('typeof hubRole === "undefined" ? null : hubRole');
    const out = job.mode === 'pilot'
      ? await page.evaluate(pilot, { ops: job.ops, by: job.by || null, what: job.what || '' })
      : snapping ? await snap(page, job.snap || {})
      : await page.evaluate(ask, job.asks);
    log(`${job.mode} ${job.project} for ${job.by || '?'}: ${out.ok ? 'ok' : 'refused: ' + out.error} in ${Date.now() - t0} ms (deploy ${commit ? commit.slice(0, 7) : 'unknown'}, role ${role})`);
    return { ...out, by: 'headless editor', deploy: commit, ms: Date.now() - t0, ...(errors.length ? { warnings: errors.slice(0, 5) } : {}) };
  } finally {
    await ctx.close().catch(() => {});
  }
}

/** The editor's own "nothing is rendering": window.__dsSettled, asked a few
 *  times so a render that starts as the last one ends is waited for too —
 *  and the fonts, which move every measurement when they land late. */
async function settle(page) {
  for (let i = 0; i < 4; i++) {
    await page.waitForFunction(() => !window.__dsSettled || window.__dsSettled(), null, { timeout: JOB_MS, polling: 50 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      const d = document.getElementById('out') && document.getElementById('out').contentDocument;
      if (d && d.fonts) await d.fonts.ready;
    });
    await page.waitForTimeout(60);
    if (await page.evaluate(() => !window.__dsSettled || window.__dsSettled())) return;
  }
}

/** A picture of a page, or of a region of one: what a person looking at the
 *  editor sees there, with nothing selected. snapRegion (in the page) puts
 *  the page at 100%, works out the region and lays a clear marker over it;
 *  the picture is of that marker's rectangle. */
async function snap(page, s) {
  const r = await page.evaluate(snapRegion, { ...s, maxPx: SNAP_MAX_PX, maxIn: SNAP_MAX_IN });
  if (!r.ok) return r;
  await settle(page);
  try {
    const mark = page.frameLocator('#out').locator('#ds-snap-region');
    const png = await mark.screenshot({ type: 'png', scale: 'device', animations: 'disabled', timeout: 20_000 });
    // The size the picture HAS (its header): a region that starts between two
    // screen pixels is drawn a pixel or two wider than its inches times the scale.
    const pixels = png.length > 24 ? { w: png.readUInt32BE(16), h: png.readUInt32BE(20) } : r.pixels;
    return { ...r, pixels, png: png.toString('base64'), bytes: png.length };
  } finally {
    await page.evaluate(() => {
      const d = document.getElementById('out').contentDocument;
      const m = d && d.getElementById('ds-snap-region');
      if (m) m.remove();
    }).catch(() => {});
  }
}

/* The job bodies below run IN the page (page.evaluate serialises them): they
 * may use only the editor's globals. */

async function snapRegion({ page: want, x, y, w, h, scale, ids, maxPx, maxIn }) {
  /* global docsync, setZoom, clearSel, inchBox, shapeBox, shapeOf, pageBottomIn, PAGE_W_IN */
  const d = document.getElementById('out').contentDocument;
  const inv = docsync.api.inventory();
  const sections = [...d.querySelectorAll('section.page')];
  const r3 = v => +(+v).toFixed(3);
  let at = 0, box = null;
  if (Array.isArray(ids) && ids.length) {
    // The region that holds those elements, with a little air round it.
    const found = [];
    for (const id of ids) {
      const i = inv.pages.findIndex(p => p.elements.some(e => e.id === id));
      if (i < 0) return { ok: false, error: `no element '${id}' on any page — read_report lists them` };
      found.push({ i, box: inv.pages[i].elements.find(e => e.id === id).box });
    }
    if (found.some(f => f.i !== found[0].i)) return { ok: false, error: 'those elements are on different pages — one picture is one page' };
    if (found.some(f => !f.box)) return { ok: false, error: 'one of those elements could not be measured' };
    at = found[0].i;
    const pad = 0.15;
    const x0 = Math.min(...found.map(f => f.box.x)) - pad, y0 = Math.min(...found.map(f => f.box.y)) - pad;
    box = { x: x0, y: y0, w: Math.max(...found.map(f => f.box.x + f.box.w)) + pad - x0, h: Math.max(...found.map(f => f.box.y + f.box.h)) + pad - y0 };
  } else if (want != null) {
    at = inv.pages.findIndex(p => String(p.id) === String(want));
    if (at < 0) return { ok: false, error: `no page '${want}' — the pages are ${inv.pages.map(p => p.id).join(', ')}` };
  }
  const pg = sections[at];
  if (!pg) return { ok: false, error: 'that page is not drawn' };
  setZoom('1', false);
  try { clearSel(d); } catch (e) { /* nothing was selected */ }
  const PW = PAGE_W_IN, PH = pageBottomIn(pg);
  if (!box) box = { x: x || 0, y: y || 0, w: w != null ? w : PW - (x || 0), h: h != null ? h : PH - (y || 0) };
  // Inside the page: there is nothing to see past its edge.
  const rx = Math.max(0, Math.min(box.x, PW)), ry = Math.max(0, Math.min(box.y, PH));
  const rw = Math.min(box.w - (rx - box.x), PW - rx), rh = Math.min(box.h - (ry - box.y), PH - ry);
  if (!(rw > 0.01) || !(rh > 0.01)) return { ok: false, error: `that region is off the page, which is ${r3(PW)} by ${r3(PH)} inches` };
  if (rw > maxIn || rh > maxIn) {
    return { ok: false, error: `that region is ${r3(rw)} by ${r3(rh)} inches; one picture holds ${maxIn} inches a side at most — take it in bands with y and h` };
  }
  const k = scale || 1, long = Math.max(rw, rh) * 96;
  if (long * k > maxPx + 1) {
    return { ok: false, error: `at scale ${k} that region is ${Math.round(long * k)} pixels on its long side; ${maxPx} at most — scale ${Math.floor(maxPx / long * 100) / 100} or less, or a smaller region` };
  }
  let m = d.getElementById('ds-snap-region');
  if (m) m.remove();
  m = d.createElement('div');
  m.id = 'ds-snap-region';
  m.style.cssText = `position:absolute;left:${rx}in;top:${ry}in;width:${rw}in;height:${rh}in;margin:0;padding:0;border:0;`
    + 'background:transparent;pointer-events:none;z-index:2147483647';
  pg.appendChild(m);
  m.scrollIntoView({ block: 'center', inline: 'center' });
  return { ok: true, page: inv.pages[at].id, region: { x: r3(rx), y: r3(ry), w: r3(rw), h: r3(rh) },
           scale: k, pixels: { w: Math.round(rw * 96 * k), h: Math.round(rh * 96 * k) }, pageSize: { w: r3(PW), h: r3(PH) } };
}

/** Ops, applied as the room's /pilot has an open tab apply them: hubPilot(),
 *  one undo step, the layout checks before and after. With the files on
 *  either side, as the editor serialises them for a Save. */
async function pilot({ ops, by, what }) {
  /* global hubPilot, fitReport, source, layout */
  const files = () => ({ content: source, layout: JSON.stringify(layout, null, 2) + '\n' });
  const before = files();
  const fitBefore = fitReport();
  const r = await hubPilot({ ops, by, what });
  return { ...r, ok: !!(r && r.ok), fitBefore, before, after: files() };
}

/** Questions, answered as edit.html's onAsk answers the room's /ask. */
async function ask(asks) {
  /* global docsync, fitReport, PAGE_W_IN, PAGE_H_IN, isPageless */
  const answers = {};
  for (const what of asks) {
    try {
      if (what === 'inventory') {
        const inv = docsync.api.inventory();
        answers[what] = { ok: true,
          inventory: { project: inv.project, pageOrder: inv.pageOrder, styles: inv.styles,
                       pages: inv.pages.map(p => ({ id: p.id, index: p.index, slots: p.slots, elements: p.elements })) },
          page: { w: PAGE_W_IN, h: PAGE_H_IN, pageless: isPageless() }, fit: fitReport() };
      } else {
        const r = await docsync.api[what]();
        answers[what] = { ok: !(r && r.ok === false), error: (r && r.error) || null, answer: r };
      }
    } catch (e) { answers[what] = { ok: false, error: String((e && e.message) || e) }; }
  }
  return { ok: true, answers, fit: fitReport() };
}

/** Pyodide and the editor's ES modules, from disk after the first fetch. */
async function fromCdn(route, url) {
  const file = keyFile('cdn', url);
  let hit = readCached(file);
  if (!hit) {
    try {
      const r = await fetch(url);
      if (!r.ok) return route.continue();
      const body = Buffer.from(await r.arrayBuffer());
      writeCached(file, body, { type: r.headers.get('content-type') || 'application/octet-stream' });
      hit = { body, meta: { type: r.headers.get('content-type') } };
    } catch { return route.continue(); }
  }
  return route.fulfill({ status: 200, contentType: hit.meta.type || 'application/octet-stream', body: hit.body,
                         headers: { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' } });
}

// --- the server -------------------------------------------------------------------

let running = 0, waiting = 0, last = null;
const queue = [];
async function inTurn(fn) {
  if (running) {
    if (waiting >= MAX_WAITING) return { busy: true };
    waiting++;
    await new Promise(res => queue.push(res));
    waiting--;
  }
  running++;
  try { return { value: await fn() }; }
  finally { running--; const next = queue.shift(); if (next) next(); }
}

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

export function createServer({ allowed = ORIGINS } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    // Behind the Funnel it is mounted at /cider-measure; that prefix may or
    // may not reach here, so both shapes are the same request.
    url.pathname = url.pathname.replace(/^\/cider-measure(?=\/|$)/, '') || '/';
    if (req.method === 'GET' && url.pathname === '/health') {
      return send(res, 200, { ok: true, busy: running > 0, last });
    }
    if (req.method !== 'POST' || url.pathname !== '/measure') return send(res, 404, { error: 'POST /measure, GET /health' });
    let raw = '';
    for await (const c of req) { raw += c; if (raw.length > 4_000_000) return send(res, 413, { error: 'too big' }); }
    let j;
    try { j = JSON.parse(raw); } catch { return send(res, 400, { error: 'JSON, please' }); }
    const { job, error } = readJob(j, allowed);
    if (error) return send(res, 400, { error });
    const t = await inTurn(() => Promise.race([
      runJob(job),
      new Promise(r => setTimeout(() => r({ ok: false, error: `the headless editor took longer than ${JOB_MS / 1000} seconds` }), JOB_MS)),
    ]).catch(e => ({ ok: false, error: 'the headless editor failed: ' + String((e && e.message) || e).split('\n')[0] })));
    if (t.busy) return send(res, 503, { busy: true, error: 'it is laying out another report' });
    last = { at: new Date().toISOString(), mode: job.mode, project: job.project, ok: !!t.value.ok };
    return send(res, 200, t.value);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  pruneCache();
  const server = createServer();
  server.listen(PORT, HOST, () => log(`headless editor on http://${HOST}:${PORT} for ${ORIGINS.join(', ')} (+ hub previews); cache ${CACHE}`));
  // Warm: the first job should not also pay for starting Chromium.
  theBrowser().catch(e => log('chromium did not start:', e.message));
  const stop = async () => { try { if (browser) await browser.close(); } finally { process.exit(0); } };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
