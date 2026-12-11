// Complicated shapes and very small changes: an SVG path as a pen path, a
// path's points changed where it stands (setPath), moves by an amount
// (nudge), and positions and sizes that hold a thousandth of an inch.
const { sharedTest: test, expect, gotoEditor } = require('./fixtures/editor-test');

const pid = r => r.results[0].id;
const shape = (page, id) => page.evaluate(i => JSON.parse(JSON.stringify(shapeOf(i))), id);
const listed = (page, id) => page.evaluate(async i => {
  const inv = await docsync.api.inventory();
  return inv.pages.flatMap(p => p.elements).find(e => e.id === i);
}, id);

test.describe('paths from SVG, and redrawn in place', () => {
  test('an SVG d becomes a pen path: lines, relative commands, a closing Z', async ({ page }) => {
    await gotoEditor(page);
    const r = await page.evaluate(() => docsync.api.addPath({ page: 3, d: 'M0 0 h96 v48 H0 z', x: 1, y: 1 }));
    expect(r.ok).toBe(true);
    const sh = await shape(page, pid(r));
    expect(sh.kind).toBe('path');
    expect(sh.closed).toBe(true);
    expect(sh.points.length).toBe(4);
    expect([sh.x, sh.y, sh.w, sh.h]).toEqual([1, 1, 1, 0.5]);     // 96 units an inch
  });

  test('arcs draw as curves and w fits the outline to a width', async ({ page }) => {
    await gotoEditor(page);
    const r = await page.evaluate(() => docsync.api.addPath({ page: 3,
      d: 'M0 50 A50 50 0 1 1 100 50 A50 50 0 1 1 0 50 Z', x: 2, y: 3, w: 2 }));
    expect(r.ok).toBe(true);
    const sh = await shape(page, pid(r));
    expect(sh.points.length).toBe(4);                              // a quarter turn each
    expect(sh.points.every(p => p.in && p.out)).toBe(true);
    expect([sh.x, sh.y, sh.w, sh.h]).toEqual([2, 3, 2, 2]);
    // A circle, to the eye: the drawn outline is as tall as it is wide and
    // passes through the point halfway round an arc.
    const drawn = await page.evaluate(i => {
      const n = $('out').contentDocument.querySelector(`[data-shape="${i}"]`);
      const b = n.getBBox();
      const at = n.getPointAtLength(n.getTotalLength() / 8);
      return { w: b.width, h: b.height, r: Math.hypot(at.x - (b.x + b.width / 2), at.y - (b.y + b.height / 2)) };
    }, pid(r));
    expect(drawn.w).toBeCloseTo(2, 2);
    expect(drawn.h).toBeCloseTo(2, 2);
    expect(drawn.r).toBeCloseTo(1, 2);
  });

  test('w fits what is drawn: a curve that rises past its points stays inside x, y, w', async ({ page }) => {
    await gotoEditor(page);
    const r = await page.evaluate(() => docsync.api.addPath({ page: 3, d: 'M0 100 Q50 0 100 100 Z', x: 1, y: 2, w: 2 }));
    expect(r.ok).toBe(true);
    const b = await page.evaluate(i => {
      const n = $('out').contentDocument.querySelector(`[data-shape="${i}"]`), bb = n.getBBox();
      return { x: bb.x, y: bb.y, w: bb.width };
    }, pid(r));
    expect(b.x).toBeCloseTo(1, 2);
    expect(b.y).toBeCloseTo(2, 2);            // the crest, not the points under it
    expect(b.w).toBeCloseTo(2, 2);
  });

  test('a d with several outlines, or one that is not a path, is refused in words', async ({ page }) => {
    await gotoEditor(page);
    const two = await page.evaluate(() => docsync.api.addPath({ page: 3, d: 'M0 0 L10 0 L10 10 Z M20 20 L30 20 L30 30 Z' }));
    expect(two.ok).toBe(false);
    expect(JSON.stringify(two)).toContain('one outline per path');
    const junk = await page.evaluate(() => docsync.api.addPath({ page: 3, d: 'M0 0 L10' }));
    expect(junk.ok).toBe(false);
    expect(JSON.stringify(junk)).toContain('a number was expected');
  });

  test('the page read lists a path\'s points, and setPath moves one by a hair', async ({ page }) => {
    await gotoEditor(page);
    const r = await page.evaluate(() => docsync.api.addPath({ page: 3, closed: true, fill: '#1F2A44', z: 7,
      points: [{ x: 1, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 2 }, { x: 1, y: 2 }] }));
    const seen = await listed(page, pid(r));
    expect(seen.path.closed).toBe(true);
    expect(seen.path.points.map(p => [p.x, p.y])).toEqual([[1, 1], [3, 1], [3, 2], [1, 2]]);

    const s = await page.evaluate(i => docsync.api.setPath(i, { set: [{ i: 2, x: 3.004, y: 2.25, in: [0.2, 0] }] }), pid(r));
    expect(s.ok).toBe(true);
    const after = await listed(page, pid(r));
    expect(after.path.points[2].x).toBeCloseTo(3.004, 3);
    expect(after.path.points[2].y).toBeCloseTo(2.25, 3);
    expect(after.path.points[2].in[0]).toBeCloseTo(0.2, 2);
    expect(after.path.points[0]).toEqual({ x: 1, y: 1 });          // the others stayed
    const sh = await shape(page, pid(r));
    expect([sh.fill, sh.z]).toEqual(['#1F2A44', 7]);               // the same shape, not a new one
  });

  test('setPath redraws from a d inside the box the path had, and refuses what is not a path', async ({ page }) => {
    await gotoEditor(page);
    const r = await page.evaluate(() => docsync.api.addPath({ page: 3, closed: true,
      points: [{ x: 1, y: 4 }, { x: 3, y: 4 }, { x: 2, y: 5 }] }));
    const s = await page.evaluate(i => docsync.api.setPath(i, { d: 'M0 0 L10 0 L10 10 L0 10 Z' }), pid(r));
    expect(s.ok).toBe(true);
    const sh = await shape(page, pid(r));
    expect(sh.points.length).toBe(4);
    expect([sh.x, sh.y, sh.w, sh.h]).toEqual([1, 4, 2, 2]);        // same place and width; a square now
    const rect = (await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'rect', x: 5, y: 5, w: 1, h: 1 }))).id;
    const no = await page.evaluate(i => docsync.api.setPath(i, { closed: false }), rect);
    expect(no.ok).toBe(false);
    expect(JSON.stringify(no)).toContain('not a pen path');
  });
});

test.describe('very small moves', () => {
  test('nudge moves by a thousandth, and place keeps a size to the thousandth', async ({ page }) => {
    await gotoEditor(page);
    const id = (await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'rect', x: 2, y: 2, w: 1, h: 1 }))).id;
    expect((await page.evaluate(i => docsync.api.nudge([i], 0.003, -0.001), id)).ok).toBe(true);
    let sh = await shape(page, id);
    expect([sh.x, sh.y]).toEqual([2.003, 1.999]);
    expect((await page.evaluate(i => docsync.api.place(i, { w: 1.125, h: 0.333 }), id)).ok).toBe(true);
    sh = await shape(page, id);
    expect([sh.w, sh.h]).toEqual([1.125, 0.333]);
    expect((await listed(page, id)).box).toEqual({ x: 2.003, y: 1.999, w: 1.125, h: 0.333 });

    const box = (await page.evaluate(() => docsync.api.addTextBox({ page: 3, x: 1, y: 6, w: 2, md: 'A box' }))).id;
    expect((await page.evaluate(i => docsync.api.nudge(i, 0.004, 0), box)).ok).toBe(true);
    expect((await listed(page, box)).box.x).toBeCloseTo(1.004, 3);
    const none = await page.evaluate(i => docsync.api.nudge([i], 0, 0), id);
    expect(none.ok).toBe(false);
  });

  test('arrow keys: a hundredth, Alt a thousandth, Shift a quarter inch', async ({ page }) => {
    await gotoEditor(page);
    const id = (await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'rect', x: 2, y: 2, w: 1, h: 1 }))).id;
    const key = (k, mods = {}) => page.evaluate(([i, kk, m]) => {
      const d = $('out').contentDocument;
      setSel(d, [i]);
      d.dispatchEvent(new KeyboardEvent('keydown', { key: kk, bubbles: true, cancelable: true, ...m }));
    }, [id, k, mods]);
    await key('ArrowRight');
    expect((await shape(page, id)).x).toBeCloseTo(2.01, 4);
    await key('ArrowRight', { altKey: true });
    expect((await shape(page, id)).x).toBeCloseTo(2.011, 4);
    await key('ArrowDown', { shiftKey: true });
    expect((await shape(page, id)).y).toBeCloseTo(2.25, 4);
  });

  test('zoom goes to 800%', async ({ page }) => {
    await gotoEditor(page);
    await page.evaluate(() => setZoom('8', false));
    expect(await page.evaluate(() => curScale)).toBe(8);
    await page.keyboard.press('Control+Equal');
    await expect(page.locator('#stat')).toContainText('as far in as it goes');
    await page.evaluate(() => setZoom('', false));
  });
});
