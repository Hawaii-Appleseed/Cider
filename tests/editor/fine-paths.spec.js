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
  test('a page given as text ("3") is the same page: the path is listed on it', async ({ page }) => {
    await gotoEditor(page);
    const r = await page.evaluate(() => docsync.api.addPath({ page: '3', d: 'M0 0 h96 v48 H0 z', x: 1, y: 1 }));
    expect(r.ok, r.error).toBe(true);
    expect((await shape(page, pid(r))).page).toBe(3);
    expect(await listed(page, pid(r))).toBeTruthy();
  });
  test('a place by thousandths is answered in thousandths', async ({ page }) => {
    await gotoEditor(page);
    const r = await page.evaluate(() => docsync.api.addPath({ page: 3, d: 'M0 0 h96 v48 H0 z', x: 1, y: 1 }));
    const m = await page.evaluate(i => docsync.api.batch([{ verb: 'place', args: [i, { x: 1.253 }] }]), pid(r));
    expect(m.ok, m.error).toBe(true);
    expect(JSON.stringify(m)).toContain('1.253');
  });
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

  test('a d with several outlines is one path; one that is not a path is refused in words', async ({ page }) => {
    await gotoEditor(page);
    const two = await page.evaluate(() => docsync.api.addPath({ page: 3, d: 'M0 0 L10 0 L10 10 Z M20 20 L30 20 L30 30 Z' }));
    expect(two.ok).toBe(true);                                  // two outlines: one path, the second a ring
    expect((await shape(page, pid(two))).rings.length).toBe(1);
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

// The pen's points, edited by hand: what a double-click on a path opens.
test.describe('a path\'s points, edited in place', () => {
  const open = async (page, opts = {}) => {
    await gotoEditor(page);
    const r = await page.evaluate(o => docsync.api.addPath({ page: 3, closed: true, fill: '#1F2A44', z: 30,
      points: [{ x: 2, y: 2 }, { x: 4, y: 2 }, { x: 4, y: 4 }, { x: 2, y: 4 }], ...o }), opts);
    const id = pid(r);
    await page.evaluate(i => {
      const d = $('out').contentDocument;
      pathPointEdit(d, shapeOf(i), d.querySelector(`[data-shape="${i}"]`));
    }, id);
    return id;
  };
  const inches = (page, id) => page.evaluate(i => pathToInches(shapeOf(i)), id);
  const frame = page => page.frameLocator('#out');
  // Page inches -> a point on the screen, from where two of the dots are drawn.
  const screen = async (page, x, y) => {
    const pts = await page.evaluate(() => ptEdit.pts.map(p => ({ x: p.x, y: p.y })));
    const c = async i => { const b = await frame(page).locator(`.ds-pathedit .ds-pathdot[data-i="${i}"]`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const a = await c(0), b = await c(2), k = (b.y - a.y) / (pts[2].y - pts[0].y);
    return { x: a.x + (x - pts[0].x) * k, y: a.y + (y - pts[0].y) * k };
  };
  const done = page => page.evaluate(() => ptEdit && ptEdit.done());

  test('a click on the outline adds a point without changing the shape, and Delete takes it away', async ({ page }) => {
    const id = await open(page);
    await page.evaluate(() => $('out').contentDocument.querySelectorAll('section.page')[2].scrollIntoView({ block: 'start' }));
    const at = await screen(page, 3, 2);                    // halfway along the top edge
    await page.mouse.click(at.x, at.y);
    let pts = await inches(page, id);
    expect(pts.length).toBe(5);
    expect(pts[1].x).toBeCloseTo(3, 1);
    expect(pts[1].y).toBeCloseTo(2, 2);
    expect(await page.evaluate(() => ptEdit.sel)).toBe(1);  // and it is the chosen one
    await page.evaluate(() => $('out').contentDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true })));
    expect((await inches(page, id)).length).toBe(4);
    await done(page);
  });

  test('arrows nudge the chosen point: a hundredth, Alt a thousandth; Tab goes to the next', async ({ page }) => {
    const id = await open(page);
    const key = (k, m = {}) => page.evaluate(([k, m]) =>
      $('out').contentDocument.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...m })), [k, m]);
    await page.evaluate(() => ptEdit.select(1));
    await key('ArrowRight'); await key('ArrowDown', { altKey: true });
    let pts = await inches(page, id);
    expect([pts[1].x, pts[1].y]).toEqual([4.01, 2.001]);
    await key('Tab');
    expect(await page.evaluate(() => ptEdit.sel)).toBe(2);
    await key('Escape');
    expect(await page.evaluate(() => ptEdit)).toBe(null);
    // The box followed the points, and it is one undo step.
    const sh = await shape(page, id);
    expect(sh.w).toBeCloseTo(2.01, 3);
    await page.evaluate(() => undo());
    await expect.poll(async () => (await inches(page, id))[1].x).toBe(4);
  });

  test('double-click turns a corner into a smooth point and back; a handle drags its twin unless Alt is held', async ({ page }) => {
    const id = await open(page);
    await page.evaluate(() => $('out').contentDocument.querySelectorAll('section.page')[2].scrollIntoView({ block: 'start' }));
    const dot = frame(page).locator('.ds-pathedit .ds-pathdot[data-i="1"]');
    await dot.dblclick();
    let p = (await inches(page, id))[1];
    expect(p.in && p.out).toBeTruthy();
    expect(p.in[0] * p.out[1] - p.in[1] * p.out[0]).toBeCloseTo(0, 3);       // in line: smooth
    // Drag the out handle: the in handle turns to stay opposite it.
    const knob = frame(page).locator('.ds-pathknob[data-h="out"]');
    const kb = await knob.boundingBox();
    await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2);
    await page.mouse.down();
    await page.mouse.move(kb.x + 60, kb.y - 50, { steps: 5 });
    await page.mouse.up();
    p = (await inches(page, id))[1];
    expect(Math.abs(p.in[0] * p.out[1] - p.in[1] * p.out[0])).toBeLessThan(0.02);
    expect(p.in[0] * p.out[0] + p.in[1] * p.out[1]).toBeLessThan(0);
    // With Alt, this handle alone: a cusp.
    const inWas = p.in;
    const kb2 = await frame(page).locator('.ds-pathknob[data-h="out"]').boundingBox();
    await page.mouse.move(kb2.x + kb2.width / 2, kb2.y + kb2.height / 2);
    await page.keyboard.down('Alt');
    await page.mouse.down();
    await page.mouse.move(kb2.x - 40, kb2.y + 70, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up('Alt');
    p = (await inches(page, id))[1];
    expect(p.in).toEqual(inWas);
    // And back to a corner.
    await frame(page).locator('.ds-pathedit .ds-pathdot[data-i="1"]').dblclick();
    p = (await inches(page, id))[1];
    expect(p.in || p.out).toBeFalsy();
    await done(page);
  });

  test('a dragged point snaps to the path\'s other points, and Ctrl lets it go free', async ({ page }) => {
    const id = await open(page, { points: [{ x: 2, y: 2 }, { x: 4, y: 2.3 }, { x: 4.4, y: 4 }, { x: 2, y: 4 }] });
    await page.evaluate(() => $('out').contentDocument.querySelectorAll('section.page')[2].scrollIntoView({ block: 'start' }));
    const from = await screen(page, 4, 2.3), to = await screen(page, 4.38, 2.02);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
    let p = (await inches(page, id))[1];
    expect([p.x, p.y]).toEqual([4.4, 2]);                   // onto point 3's x and point 1's y
    const a = await screen(page, 4.4, 2), b = await screen(page, 4.37, 2.03);
    await page.mouse.move(a.x, a.y);
    await page.keyboard.down('Control');
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Control');
    p = (await inches(page, id))[1];
    expect(p.x).not.toBe(4.4);
    expect(p.y).not.toBe(2);
    await done(page);
  });
});

// Pathfinder's result as real points: flatten, holes, and turned shapes.
test.describe('flatten: a compound or a shape as one pen path', () => {
  const add = (page, ops) => page.evaluate(o => docsync.api.batch(o), ops);
  const rect = (x, y, w, h, more = {}) => ({ verb: 'addShape', args: [{ page: 3, kind: 'rect', x, y, w, h, fill: '#1F2A44', z: 30, ...more }] });

  test('a ring: subtract, then flatten, is one path with a hole, under the same id', async ({ page }) => {
    await gotoEditor(page);
    const r = await add(page, [rect(2, 2, 2, 2), { verb: 'addShape', args: [{ page: 3, kind: 'ellipse', x: 2.5, y: 2.5, w: 1, h: 1, z: 31 }] }]);
    const c = await page.evaluate(ids => docsync.api.pathfinder(ids, 'subtract'), r.results.map(x => x.id));
    const id = c.results[0].id;
    const f = await page.evaluate(i => docsync.api.flatten(i), id);
    expect(f.ok, f.error).toBe(true);
    expect(f.results[0]).toMatchObject({ id, was: 'compound', points: 4, rings: 1, box: { x: 2, y: 2, w: 2, h: 2 } });
    const sh = await shape(page, id);
    expect(sh.kind).toBe('path');
    expect(sh.parts).toBeUndefined();
    expect(sh.fill).toBe('#1F2A44');
    expect(sh.rings[0].length).toBe(4);                         // the circle: four curve points
    expect(sh.rings[0].every(p => p.in && p.out)).toBe(true);
    // Drawn as it was: the middle is a hole.
    const node = page.frameLocator('#out').locator(`[data-shape="${id}"]`);
    await expect(node).toHaveAttribute('fill-rule', 'evenodd');
    const inside = await page.evaluate(i => {
      const n = $('out').contentDocument.querySelector(`[data-shape="${i}"]`), pt = n.ownerSVGElement.createSVGPoint();
      const at = (x, y) => { pt.x = x; pt.y = y; return n.isPointInFill(pt); };
      return [at(3, 3), at(2.2, 2.2)];
    }, id);
    expect(inside).toEqual([false, true]);
    // The inventory shows the hole, and setPath reaches a point of it.
    const el = await page.evaluate(i => docsync.api.inventory().pages.flatMap(p => p.elements).find(e => e.id === i), id);
    expect(el.path.rings.length).toBe(1);
    const was = el.path.rings[0][0];
    const s = await page.evaluate(([i, x]) => docsync.api.setPath(i, { set: [{ ring: 1, i: 0, x }] }), [id, was.x + 0.05]);
    expect(s.ok, s.error).toBe(true);
    const now = await page.evaluate(i => pathRingsInches(shapeOf(i))[0][0], id);
    expect(now.x).toBeCloseTo(was.x + 0.05, 2);
    expect((await shape(page, id)).x).toBe(2);                  // the box did not move
  });

  test('union of two overlapping rectangles is their outline; shapes that leave nothing are refused', async ({ page }) => {
    await gotoEditor(page);
    const r = await add(page, [rect(1, 1, 2, 2), rect(2, 2, 2, 2, { z: 31 }), rect(6, 6, 1, 1, { z: 32 }), rect(1, 6, 1, 1, { z: 33 })]);
    const ids = r.results.map(x => x.id);
    const u = await page.evaluate(i => docsync.api.pathfinder(i, 'union'), ids.slice(0, 2));
    const f = await page.evaluate(i => docsync.api.flatten(i), u.results[0].id);
    expect(f.ok, f.error).toBe(true);
    expect(f.results[0]).toMatchObject({ points: 8, box: { x: 1, y: 1, w: 3, h: 3 } });
    expect((await shape(page, u.results[0].id)).rings).toBeUndefined();
    const n = await page.evaluate(i => docsync.api.pathfinder(i, 'intersect'), ids.slice(2));
    const g = await page.evaluate(i => docsync.api.flatten(i), n.results[0].id);
    expect(g.ok).toBe(false);
    expect(g.error).toContain('nothing is left');
    expect((await shape(page, n.results[0].id)).kind).toBe('compound');
  });

  test('a turned star becomes a path with the turn in its points', async ({ page }) => {
    await gotoEditor(page);
    const r = await add(page, [{ verb: 'addShape', args: [{ page: 3, kind: 'star', x: 2, y: 2, w: 2, h: 2, z: 30 }] }, rect(5, 2, 2, 1, { z: 31 })]);
    const [star, box] = r.results.map(x => x.id);
    await page.evaluate(i => docsync.api.batch([{ verb: 'rotate', args: [i, 90] }]), box);
    expect((await shape(page, box)).rot).toBe(90);
    const f = await page.evaluate(i => docsync.api.batch([{ verb: 'flatten', args: [i[0]] }, { verb: 'flatten', args: [i[1]] }]), [star, box]);
    expect(f.ok, f.error).toBe(true);
    expect(f.results[0].points).toBe(10);
    const b = await shape(page, box);
    expect(b.rot).toBeUndefined();
    expect([b.x, b.y, b.w, b.h]).toEqual([5.5, 1.5, 1, 2]);     // 2 x 1 about its centre, a quarter turn
    const plain = await page.evaluate(i => docsync.api.flatten(i), box);
    expect(plain.ok).toBe(false);                                // a path already, nothing to work in
  });

  test('Pathfinder takes a turned shape: it goes in as the path it draws', async ({ page }) => {
    await gotoEditor(page);
    const r = await add(page, [rect(2, 2, 2, 2), rect(2.5, 2.5, 1, 1, { z: 31 })]);
    const ids = r.results.map(x => x.id);
    await page.evaluate(i => docsync.api.batch([{ verb: 'rotate', args: [i, 45] }]), ids[1]);
    const c = await page.evaluate(i => docsync.api.pathfinder(i, 'subtract'), ids);
    expect(c.ok, c.error).toBe(true);
    const sh = await shape(page, c.results[0].id);
    expect(sh.parts.map(p => p.kind)).toEqual(['rect', 'path']);
    const f = await page.evaluate(i => docsync.api.flatten(i), sh.id);
    expect(f.ok, f.error).toBe(true);
    // The hole is the diamond: its points reach half a diagonal from the centre.
    const hole = await page.evaluate(i => pathRingsInches(shapeOf(i))[0], sh.id);
    expect(hole.length).toBe(4);
    expect(Math.min(...hole.map(p => p.x))).toBeCloseTo(3 - Math.SQRT1_2, 2);
  });

  test('an SVG d with several outlines is one path with holes, and its points all edit', async ({ page }) => {
    await gotoEditor(page);
    const r = await page.evaluate(() => docsync.api.addPath({ page: 3, x: 2, y: 2, w: 2, fill: '#1F2A44', z: 30,
      d: 'M0 0H100V100H0Z M30 30V70H70V30Z' }));
    expect(r.ok, r.error).toBe(true);
    const id = pid(r);
    const sh = await shape(page, id);
    expect(sh.points.length).toBe(4);
    expect(sh.rings.map(x => x.length)).toEqual([4]);
    await page.evaluate(i => { const d = $('out').contentDocument; pathPointEdit(d, shapeOf(i), d.querySelector(`[data-shape="${i}"]`)); }, id);
    expect(await page.evaluate(() => ptEdit.pts.length)).toBe(8);
    await page.evaluate(() => ptEdit.select(4));                // the hole's first point
    await page.evaluate(() => $('out').contentDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })));
    await page.evaluate(() => ptEdit.done());
    const ring = await page.evaluate(i => pathRingsInches(shapeOf(i))[0], id);
    expect(ring[0].x).toBeCloseTo(2.61, 3);
    expect((await shape(page, id)).points.length).toBe(4);
  });
});
