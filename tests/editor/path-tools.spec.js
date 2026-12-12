// Path tools: live corners, simplify, offset, outline stroke, and repeats
// around a centre and as a grid.
const { sharedTest: test, expect, gotoEditor, settled } = require('./fixtures/editor-test');

const api = (page, expr) => page.evaluate(`docsync.api.${expr}`);
const shape = (page, id) => page.evaluate(i => { const s = shapeOf(i); return s ? JSON.parse(JSON.stringify(s)) : null; }, id);
const dOf = (page, id) => page.evaluate(i => $('out').contentDocument.querySelector(`[data-shape="${CSS.escape(i)}"]`).getAttribute('d'), id);
const bbox = (page, id) => page.evaluate(i => { const b = $('out').contentDocument.querySelector(`[data-shape="${CSS.escape(i)}"]`).getBBox(); return [b.x, b.y, b.width, b.height]; }, id);
const addPath = async (page, d, extra = {}) => {
  const r = await page.evaluate(o => docsync.api.addPath({ page: 3, x: 1, y: 1, ...o }), { d, ...extra });
  expect(r.ok, r.error).toBe(true);
  return r.results[0].id;
};
const J = JSON.stringify;

test.describe('live corners', () => {
  test('a radius on every corner of a path, drawn as arcs; changed, limited to some, and taken off', async ({ page }) => {
    await gotoEditor(page);
    const id = await addPath(page, 'M0 0h192v96H0z');                       // 2in x 1in
    const r = await api(page, `roundCorners(${J(id)}, 0.25)`);
    expect(r.ok, r.error).toBe(true);
    expect(r.corners).toBe(4);
    const sh = await shape(page, id);
    expect(sh.points.every(p => p.r === 0.25)).toBe(true);
    expect(sh.points.length).toBe(4);                                         // the points stay: the radius is a look
    const d = await dOf(page, id);
    expect((d.match(/A0\.25 0\.25 0 0 1/g) || []).length).toBe(4);
    expect(d).toMatch(/^M1\.25 1/);
    // A radius too big for the side gives way at half the side.
    await api(page, `roundCorners(${J(id)}, 3)`);
    expect(await dOf(page, id)).toContain('A0.5 0.5 0 0 1');
    // Only the points named; the reading lists the radius; setPath sets one.
    await api(page, `roundCorners(${J(id)}, 0)`);
    await api(page, `roundCorners(${J(id)}, 0.2, [0, 2])`);
    expect((await shape(page, id)).points.map(p => p.r || 0)).toEqual([0.2, 0, 0.2, 0]);
    const inv = await page.evaluate(async i => (await docsync.api.inventory()).pages.flatMap(q => q.elements).find(e => e.id === i), id);
    expect(inv.path.points[0].r).toBe(0.2);
    expect((await api(page, `setPath(${J(id)}, { set: [{ i: 1, r: 0.1 }, { i: 0, r: 0 }] })`)).ok).toBe(true);
    expect((await shape(page, id)).points.map(p => p.r || 0)).toEqual([0, 0.1, 0.2, 0]);
    // Resizing the path leaves the radius what it was, in inches.
    await page.evaluate(i => docsync.api.place(i, { w: 4 }), id);
    expect((await shape(page, id)).points[2].r).toBe(0.2);
  });

  test('a star becomes a path with rounded tips; an ellipse and a bad radius are refused', async ({ page }) => {
    await gotoEditor(page);
    const st = await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'star', x: 1, y: 1, w: 2, h: 2 }));
    const r = await api(page, `roundCorners(${J(st.id)}, 0.08)`);
    expect(r.ok, r.error).toBe(true);
    expect(r.was).toBe('star');
    expect(r.corners).toBe(10);
    expect((await shape(page, st.id)).kind).toBe('path');
    const el = await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'ellipse', x: 4, y: 1, w: 1, h: 1 }));
    expect((await api(page, `roundCorners(${J(el.id)}, 0.1)`)).ok).toBe(false);
    expect((await api(page, `roundCorners(${J(st.id)}, -1)`)).ok).toBe(false);
  });
});

test.describe('simplify, offset, outline stroke', () => {
  test('a wave traced as 60 short lines comes back as a few curves, close to where it ran', async ({ page }) => {
    await gotoEditor(page);
    let d = 'M0 100';
    for (let i = 1; i <= 60; i++) d += `L${i * 8} ${100 + 60 * Math.sin(i / 60 * Math.PI * 2)}`;
    const id = await addPath(page, d, { stroke: '#333333' });
    const before = await bbox(page, id);
    const r = await api(page, `simplifyPath(${J(id)}, 0.03)`);
    expect(r.ok, r.error).toBe(true);
    expect(r.was).toBe(61);
    expect(r.points).toBeLessThan(12);
    const after = await bbox(page, id);
    before.forEach((v, i) => expect(Math.abs(after[i] - v)).toBeLessThan(0.08));
    expect((await shape(page, id)).closed).toBe(false);
    // Corners stay corners: a square with a point in the middle of each side loses only those.
    const sq = await addPath(page, 'M0 0h50h50v50v50h-50h-50v-50z');
    const s2 = await api(page, `simplifyPath(${J(sq)})`);
    expect(s2.ok, s2.error).toBe(true);
    expect(s2.points).toBe(4);
    expect((await shape(page, sq)).points.every(p => !p.in && !p.out)).toBe(true);
    expect((await api(page, `simplifyPath(${J(sq)})`)).unchanged).toBe(true);
  });

  test('offset grows a path by the distance, a hole shrinking with it; a copy lands behind', async ({ page }) => {
    await gotoEditor(page);
    const id = await addPath(page, 'M0 0h192v192H0zM48 48v96h96V48z', { fill: '#52796F' });    // 2in square, 1in hole
    const r = await api(page, `offsetPath(${J(id)}, 0.1, { join: 'miter' })`);
    expect(r.ok, r.error).toBe(true);
    const sh = await shape(page, id);
    expect([sh.x, sh.y, sh.w, sh.h].map(v => +v.toFixed(2))).toEqual([0.9, 0.9, 2.2, 2.2]);
    expect(sh.rings.length).toBe(1);
    const ring = sh.rings[0].map(p => p.x * sh.w);
    expect(Math.max(...ring) - Math.min(...ring)).toBeCloseTo(0.8, 1);      // the hole is 0.1 smaller each side
    // Round joins by default, and a copy behind.
    const c = await api(page, `offsetPath(${J(id)}, 0.2, { copy: true })`);
    expect(c.ok, c.error).toBe(true);
    expect(c.from).toBe(id);
    expect(c.box.w).toBeCloseTo(2.6, 1);
    const order = await page.evaluate(([a, b]) => layout.shapes.findIndex(x => x.id === a) < layout.shapes.findIndex(x => x.id === b), [c.id, id]);
    expect(order).toBe(true);
    // Shrunk past nothing is refused, and the path is as it was.
    const gone = await api(page, `offsetPath(${J(id)}, -3)`);
    expect(gone.ok).toBe(false);
    expect((await shape(page, id)).w).toBeCloseTo(2.2, 2);
    const open = await addPath(page, 'M0 0L96 0', { stroke: '#000000' });
    expect((await api(page, `offsetPath(${J(open)}, 0.1)`)).error).toMatch(/outlineStroke/);
  });

  test('a stroke becomes a filled shape: a line, an open curve, and a filled path keeps its fill', async ({ page }) => {
    await gotoEditor(page);
    const ln = await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'line', x: 1, y: 1, w: 2, h: 0, stroke: '#AA3300', sw: 0.2 }));
    const r = await api(page, `outlineStroke(${J(ln.id)})`);
    expect(r.ok, r.error).toBe(true);
    const sh = await shape(page, ln.id);
    expect([sh.kind, sh.fill, sh.stroke, sh.closed]).toEqual(['path', '#AA3300', 'none', true]);
    expect([sh.x, sh.y, sh.w, sh.h].map(v => +v.toFixed(2))).toEqual([1, 0.9, 2, 0.2]);
    const filled = await addPath(page, 'M0 0h96v96H0z', { fill: '#84A98C', stroke: '#354F52', sw: 0.1, y: 3 });
    const f = await api(page, `outlineStroke(${J(filled)})`);
    expect(f.ok, f.error).toBe(true);
    expect(f.from).toBe(filled);
    const band = await shape(page, f.id), body = await shape(page, filled);
    expect([band.fill, band.rings.length, body.fill, body.stroke]).toEqual(['#354F52', 1, '#84A98C', 'none']);
    expect(band.w).toBeCloseTo(1.1, 2);
    // Round caps reach half the width past each end, whichever way the line runs.
    for (const d of ['M0 50 C 40 0 80 100 120 50', 'M120 50 C 80 100 40 0 0 50']) {
      const w = await addPath(page, d, { stroke: '#354F52', sw: 0.2, fill: 'none', x: 4, y: 6, w: 1.25 });
      const c = await api(page, `outlineStroke(${J(w)}, { cap: 'round' })`);
      expect(c.ok, c.error).toBe(true);
      expect(c.box.x).toBeCloseTo(3.9, 1);
      expect(c.box.w).toBeCloseTo(1.45, 1);
      await page.evaluate(i => docsync.api.remove(i), w);
    }
    const bare = await addPath(page, 'M0 0h96v96H0z', { fill: '#84A98C', y: 5 });
    expect((await api(page, `outlineStroke(${J(bare)})`)).error).toMatch(/no stroke/);
  });
});

test.describe('repeat around a centre, and as a grid', () => {
  test('a ring of 12, each turned about the centre; a 3 by 2 grid; one undo step each', async ({ page }) => {
    await gotoEditor(page);
    const a = await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'rect', x: 4, y: 2, w: 0.5, h: 0.2 }));
    const r = await api(page, `repeatAround([${J(a.id)}], 12, 4.25, 5)`);
    expect(r.ok, r.error).toBe(true);
    expect(r.copies.length).toBe(11);
    expect(r.angle).toBe(30);
    const third = await shape(page, r.copies[2]);                             // 90 degrees on: due right of the centre
    expect(third.rot).toBe(90);
    expect(third.x + third.w / 2).toBeCloseTo(4.25 + 2.9, 2);
    expect(third.y + third.h / 2).toBeCloseTo(5, 2);
    await page.evaluate(() => undo());
    expect(await shape(page, r.copies[0])).toBeNull();
    const g = await api(page, `repeatGrid([${J(a.id)}], 3, 2, 0.7, 0.4)`);
    expect(g.ok, g.error).toBe(true);
    expect(g.copies.length).toBe(5);
    const last = await shape(page, g.copies[4]);
    expect([last.x, last.y]).toEqual([5.4, 2.4]);
    expect((await api(page, `repeatAround([${J(a.id)}], 1, 4, 5)`)).ok).toBe(false);
    expect((await api(page, `repeatGrid([${J(a.id)}], 30, 30, 1, 1)`)).ok).toBe(false);
  });
});

test.describe('the pencil', () => {
  test('a freehand line is smoothed into a few curves; one that comes back to its start is closed', async ({ page }) => {
    await gotoEditor(page);
    const origin = async () => page.evaluate(() => {
      const f = $('out').getBoundingClientRect();
      const d = $('out').contentDocument;
      const pg = [...d.querySelectorAll('section.page')].find(p => { const r = p.getBoundingClientRect(); return r.top >= 0 && r.height > 200; }) || d.querySelector('section.page');
      pg.scrollIntoView({ block: 'start' });
      const r = pg.getBoundingClientRect();
      return { x: f.left + r.left, y: f.top + r.top, ppi: r.width / PAGE_W_IN };
    });
    const draw = async pts => {
      const count = await page.evaluate(() => layout.shapes.length);
      await settled(page);
      await page.evaluate(() => document.querySelector('#shapepop [data-pencil]').click());
      const o = await origin();
      const at = p => [o.x + p[0] * o.ppi, o.y + p[1] * o.ppi];
      await page.mouse.move(...at(pts[0]));
      await page.mouse.down();
      for (const p of pts.slice(1)) await page.mouse.move(...at(p));
      await page.mouse.up();
      await expect.poll(() => page.evaluate(() => layout.shapes.length)).toBe(count + 1);
      return page.evaluate(() => JSON.parse(JSON.stringify(layout.shapes[layout.shapes.length - 1])));
    };
    // A wave across 4 inches, with a little tremor in the hand.
    const wave = [];
    for (let i = 0; i <= 120; i++) wave.push([1.5 + i / 30, 2 + 0.5 * Math.sin(i / 120 * Math.PI * 2) + (i % 2 ? 0.004 : -0.004)]);
    const w = await draw(wave);
    expect(w.kind).toBe('path');
    expect(w.closed).toBe(false);
    expect(w.points.length).toBeLessThan(10);
    expect(w.points.some(p => p.in || p.out)).toBe(true);
    expect(w.w).toBeCloseTo(4, 0);
    expect(w.h).toBeCloseTo(1, 0);
    // A loop that ends where it began.
    const loop = [];
    for (let i = 0; i <= 90; i++) loop.push([3 + Math.cos(i / 90 * Math.PI * 2), 2.2 + Math.sin(i / 90 * Math.PI * 2)]);
    const c = await draw(loop);
    expect(c.closed).toBe(true);
    expect(c.points.length).toBeLessThan(10);
    expect(c.w).toBeCloseTo(2, 0);
    // The pencil is put away after a stroke: the page takes ordinary clicks again.
    expect(await page.evaluate(() => $('out').contentDocument.documentElement.classList.contains('ds-pen-arm'))).toBe(false);
  });
});
