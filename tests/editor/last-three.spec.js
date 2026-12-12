// Pattern fills, text wrap to a drawn outline, and linked symbols.
const { sharedTest: test, expect, gotoEditor } = require('./fixtures/editor-test');

const api = (page, expr) => page.evaluate(`docsync.api.${expr}`);
const shape = (page, id) => page.evaluate(i => { const s = shapeOf(i); return s ? JSON.parse(JSON.stringify(s)) : null; }, id);
const J = JSON.stringify;

test.describe('pattern fills', () => {
  test('a shape and a text box wear stripes, dots, a grid and checks; a bad pattern is refused', async ({ page }) => {
    await gotoEditor(page);
    const a = await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'rect', x: 1, y: 1, w: 2, h: 1 }));
    const r = await api(page, `recolor(${J(a.id)}, { type: 'pattern', pattern: 'stripes', color: '#354F52', bg: '#CAD2C5', size: 0.2, weight: 0.4, angle: 30 })`);
    expect(r.ok, r.error).toBe(true);
    const got = await page.evaluate(i => {
      const d = $('out').contentDocument, el = d.querySelector(`[data-shape="${i}"]`);
      const pat = d.getElementById('ds-fill-' + i);
      return { fill: el.getAttribute('fill'), tag: pat && pat.tagName.toLowerCase(), w: pat && pat.getAttribute('width'),
               turn: pat && pat.getAttribute('patternTransform'), kids: pat && pat.children.length };
    }, a.id);
    expect(got).toEqual({ fill: `url(#ds-fill-${a.id})`, tag: 'pattern', w: '0.2', turn: 'rotate(30)', kids: 2 });
    for (const k of ['dots', 'grid', 'checks']) {
      const q = await api(page, `recolor(${J(a.id)}, { type: 'pattern', pattern: ${J(k)}, color: '#354F52' })`);
      expect(q.ok, q.error).toBe(true);
    }
    // The preview twin draws what the engine does for a text box.
    const css = await page.evaluate(() => {
      const v = { type: 'pattern', pattern: 'dots', color: '#354F52', bg: '#CAD2C5' };
      return [cssPattern(v), py.runPython(`from docsync.layout import fill_css\nfill_css({"type":"pattern","pattern":"dots","color":"#354F52","bg":"#CAD2C5"})`)];
    });
    expect(css[0]).toBe(css[1]);
    const bad = await api(page, `recolor(${J(a.id)}, { type: 'pattern', pattern: 'plaid', color: '#354F52' })`);
    expect(bad.ok).toBe(false);
    expect((await shape(page, a.id)).fill.pattern).toBe('checks');
  });
});

test.describe('linked symbols', () => {
  test('define, place, and an edit to one instance reaches the others; moving and sizing stay its own', async ({ page }) => {
    await gotoEditor(page);
    const ids = await page.evaluate(async () => {
      const a = await docsync.api.addShape({ page: 3, kind: 'ellipse', x: 1, y: 1, w: 1, h: 1, fill: '#52796F' });
      const b = await docsync.api.addShape({ page: 3, kind: 'rect', x: 1.25, y: 1.25, w: 0.5, h: 0.5, fill: '#FFFFFF' });
      return [a.id, b.id];
    });
    const def = await api(page, `defineSymbol('Badge', ${J(ids)})`);
    expect(def.ok, def.error).toBe(true);
    expect(def.parts).toBe(2);
    const two = await api(page, `placeSymbol('Badge', { page: 3, x: 4, y: 2, w: 2 })`);
    expect(two.ok, two.error).toBe(true);
    expect(two.box).toEqual({ x: 4, y: 2, w: 2, h: 2 });
    const inner = await shape(page, two.ids[1]);
    expect([inner.x, inner.y, inner.w, inner.h, inner.fill]).toEqual([4.5, 2.5, 1, 1, '#FFFFFF']);
    // Recolour a part of the SECOND instance: the first follows.
    await api(page, `recolor(${J(two.ids[1])}, '#E8A33D')`);
    expect((await shape(page, ids[1])).fill).toBe('#E8A33D');
    // Move a part inside the FIRST: the second follows, at its own scale.
    await page.evaluate(i => docsync.api.place(i, { x: 1.5, y: 1.25 }), ids[1]);
    const moved = await shape(page, two.ids[1]);
    expect([moved.x, moved.y]).toEqual([5, 2.5]);
    // Moving a whole instance changes nothing elsewhere.
    await page.evaluate(i => docsync.api.nudge(i, 0.5, 0.25), two.ids);
    expect([(await shape(page, ids[0])).x, (await shape(page, two.ids[0])).x]).toEqual([1, 4.5]);
    // It is one undo step, both instances at once.
    await page.evaluate(() => undo());
    await page.evaluate(() => undo());
    expect([(await shape(page, ids[1])).x, (await shape(page, two.ids[1])).x]).toEqual([1.25, 4.5]);
    // The reading names the symbol; a third instance; detach one and it stops following.
    const inv = await page.evaluate(async i => (await docsync.api.inventory()).pages.flatMap(q => q.elements).find(e => e.id === i).symbol, ids[0]);
    expect(inv).toBe('Badge');
    const three = await api(page, `placeSymbol('Badge', { page: 3, x: 1, y: 5 })`);
    expect(three.instances).toBe(3);
    expect((await api(page, `detachSymbol(${J(three.ids[0])})`)).instances).toBe(2);
    await api(page, `recolor(${J(ids[0])}, '#C8553D')`);
    expect([(await shape(page, two.ids[0])).fill, (await shape(page, three.ids[0])).fill]).toEqual(['#C8553D', '#52796F']);
    // Deleting a part of an instance unlinks that instance and leaves the rest alone.
    await page.evaluate(i => docsync.api.remove(i), two.ids[1]);
    expect(await page.evaluate(() => layout.symbols.Badge.uses.length)).toBe(1);
    expect(await shape(page, ids[1])).not.toBeNull();
    // Refusals, and forgetting the symbol.
    expect((await api(page, `defineSymbol('Badge', ${J([three.ids[0]])})`)).ok).toBe(false);
    expect((await api(page, `defineSymbol('Other', ${J(ids)})`)).error).toMatch(/already part/);
    expect((await api(page, `placeSymbol('Nope', { page: 3, x: 1, y: 1 })`)).ok).toBe(false);
    expect((await api(page, `defineSymbol('Badge', null)`)).removed).toBe(true);
    expect(await page.evaluate(() => layout.symbols)).toBeUndefined();
  });
});

test.describe('wrap to a drawn outline', () => {
  test('the lines beside a wrapping box follow a shape drawn over it, kept with the box; box goes back', async ({ page }) => {
    await gotoEditor(page);
    const host = await page.evaluate(() => {
      const d = document.getElementById('out').contentDocument;
      const el = [...d.querySelectorAll('section.page p[data-slot]')].find(p => p.textContent.trim().length > 60);
      const pg = el.closest('section.page');
      const mount = pg.querySelector('[data-ds-mount]');
      const num = mount ? +mount.dataset.dsMount : [...d.querySelectorAll('section.page')].indexOf(pg) + 1;
      return { key: el.dataset.slot, top: anchorHostBox(d, pg, el.dataset.slot).y, page: num };
    });
    const id = (await page.evaluate(({ y, pg }) => docsync.api.addTextBox(
      { page: pg, x: 5.5, y, w: 1.6, md: '![logo](assets/appleseed-logo.svg)' }),
      { y: +(host.top + 0.2).toFixed(2), pg: host.page })).id;
    await page.evaluate(({ id, key }) => docsync.api.anchor(id, key), { id, key: host.key });
    // Not wrapping yet: refused, and it says what to do first.
    const tri0 = await page.evaluate(pg => docsync.api.addShape({ page: pg, kind: 'triangle', x: 1, y: 1, w: 1, h: 1 }), host.page);
    expect((await api(page, `wrapToShape(${J(id)}, ${J(tri0.id)})`)).error).toMatch(/wrap\(id/);
    expect((await page.evaluate(i => docsync.api.wrap(i, 'right'), id)).ok).toBe(true);
    // A triangle drawn exactly over the floated box.
    const at = await page.evaluate(i => {
      const d = $('out').contentDocument, n = [...d.querySelectorAll('[data-el]')].find(x => x.dataset.el === i);
      const pr = n.closest('section.page').getBoundingClientRect(), r = n.getBoundingClientRect(), ppi = pr.width / PAGE_W_IN;
      return { x: (r.left - pr.left) / ppi, y: (r.top - pr.top) / ppi, w: r.width / ppi, h: r.height / ppi };
    }, id);
    await page.evaluate(([i, o]) => docsync.api.place(i, o), [tri0.id, at]);
    const r = await api(page, `wrapToShape(${J(id)}, ${J(tri0.id)}, { remove: true })`);
    expect(r.ok, r.error).toBe(true);
    expect(r.removed).toBe(tri0.id);
    expect(await shape(page, tri0.id)).toBeNull();
    const st = await page.evaluate(i => JSON.parse(JSON.stringify(boxOf(i))), id);
    expect(st.wrapShape).toBe('path');
    expect(st.wrapPath.length).toBeGreaterThanOrEqual(12);
    const xs = st.wrapPath.map(q => q[0]), ys = st.wrapPath.map(q => q[1]);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(v => +v.toFixed(1))).toEqual([0, 1, 0, 1]);
    const so = () => page.evaluate(i => getComputedStyle([...$('out').contentDocument.querySelectorAll('[data-el]')].find(x => x.dataset.el === i)).shapeOutside, id);
    await expect.poll(so).toMatch(/^polygon\(/);
    // A shape somewhere else on the page is not over it.
    const far = await page.evaluate(pg => docsync.api.addShape({ page: pg, kind: 'ellipse', x: 0.2, y: 0.2, w: 0.3, h: 0.3 }), host.page);
    expect((await api(page, `wrapToShape(${J(id)}, ${J(far.id)})`)).ok).toBe(false);
    expect(await page.evaluate(i => boxOf(i).wrapPath.length, id)).toBe(st.wrapPath.length);
    // Back to the rectangle: the outline goes with it.
    await page.evaluate(i => docsync.api.wrap(i, 'right', 'box'), id);
    expect(await page.evaluate(i => ['wrapShape' in boxOf(i), 'wrapPath' in boxOf(i)], id)).toEqual([false, false]);
  });
});

test.describe('symbols: text, copies, and one call', () => {
  test('a symbol holds a text box; copies of an instance are instances; define and place in one call', async ({ page }) => {
    await gotoEditor(page);
    const r = await page.evaluate(() => docsync.api.batch([
      { verb: 'addShape', args: [{ page: 3, kind: 'rect', x: 1, y: 1, w: 2, h: 0.8, fill: '#52796F' }], as: 'bg' },
      { verb: 'addTextBox', args: [{ page: 3, x: 1.2, y: 1.2, w: 1.6, md: '**NEW**' }], as: 'word' },
      { verb: 'defineSymbol', args: ['Tag', ['@bg', '@word']] },
      { verb: 'placeSymbol', args: ['Tag', { page: 3, x: 4, y: 1 }] },
    ]));
    expect(r.ok, r.error).toBe(true);
    const [bg, word] = r.results[2].ids;
    const second = r.results[3].ids;
    expect(second[1]).toMatch(/^text\./);
    const md = id => page.evaluate(i => boxOf(i).md, id);
    expect(await md(second[1])).toBe('**NEW**');
    expect(await page.evaluate(i => [boxOf(i).x, boxOf(i).y, boxOf(i).w], second[1])).toEqual([4.2, 1.2, 1.6]);
    // The words changed in one instance change in the other.
    expect((await page.evaluate(i => docsync.api.setBoxText(i, '**SALE**'), word)).ok).toBe(true);
    expect(await md(second[1])).toBe('**SALE**');
    // Step and repeat an instance: each copy is an instance, and follows.
    const rep = await page.evaluate(ids => docsync.api.stepRepeat(ids, 2, 0, 1.2), [bg, word]);
    expect(rep.ok, rep.error).toBe(true);
    expect(await page.evaluate(() => layout.symbols.Tag.uses.length)).toBe(4);
    await page.evaluate(i => docsync.api.recolor(i, '#C8553D'), second[0]);
    const fills = await page.evaluate(() => layout.symbols.Tag.uses.map(u => shapeOf(u[0]).fill));
    expect(fills).toEqual(['#C8553D', '#C8553D', '#C8553D', '#C8553D']);
    // A copy of only PART of an instance is a plain shape.
    const lone = await page.evaluate(i => docsync.api.stepRepeat([i], 1, 3, 3), bg);
    expect(await page.evaluate(i => symbolOf(i), lone.copies[0])).toBeNull();
    expect(await page.evaluate(() => layout.symbols.Tag.uses.length)).toBe(4);
    // A ring turns its copies: they are plain copies, and no instance turns with them.
    const ring = await page.evaluate(ids => docsync.api.repeatAround(ids, 3, 4.25, 4.5), second);
    expect(ring.ok, ring.error).toBe(true);
    expect(await page.evaluate(() => layout.symbols.Tag.uses.length)).toBe(4);
    expect(await page.evaluate(() => layout.symbols.Tag.uses.every(u => !shapeOf(u[0]).rot))).toBe(true);
    await page.evaluate(() => undo());      // the ring
    // Undo takes the repeat and its instances back together.
    await page.evaluate(() => undo());      // the lone copy
    await page.evaluate(() => undo());      // the recolour
    await page.evaluate(() => undo());      // the repeat
    expect(await page.evaluate(() => layout.symbols.Tag.uses.length)).toBe(2);
  });
});

test.describe('gradient handles on the canvas', () => {
  test('a selected gradient shows its line; dragging the end turns it, dragging a stop moves it, one undo each', async ({ page }) => {
    await gotoEditor(page);
    const a = await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'rect', x: 2, y: 2, w: 3, h: 2 }));
    const g0 = { type: 'linear', angle: 0, stops: [{ color: '#354F52', at: 0 }, { color: '#E8A33D', at: 1 }] };
    expect((await page.evaluate(([i, g]) => docsync.api.recolor(i, g), [a.id, g0])).ok).toBe(true);
    const handles = () => page.evaluate(() => {
      const d = $('out').contentDocument, f = $('out').getBoundingClientRect();
      const k = f.width / $('out').offsetWidth;                    // the editor's zoom
      return [...d.querySelectorAll('.ds-gradh [data-gh]')].map(n => { const r = n.getBoundingClientRect();
        return { what: n.dataset.gh, i: n.dataset.i, x: f.left + (r.left + r.width / 2) * k, y: f.top + (r.top + r.height / 2) * k }; });
    });
    const box = () => page.evaluate(i => { const d = $('out').contentDocument, f = $('out').getBoundingClientRect();
      const k = f.width / $('out').offsetWidth;
      const r = d.querySelector(`[data-shape="${i}"]`).getBoundingClientRect(); return { x: f.left + r.left * k, y: f.top + r.top * k, w: r.width * k, h: r.height * k }; }, a.id);
    // Nothing selected: no handles. Selected: an angle handle and two stops.
    await page.evaluate(() => setSel($('out').contentDocument, []));
    expect((await handles()).length).toBe(0);
    await page.evaluate(i => { $('out').contentDocument.querySelector(`[data-shape="${i}"]`).scrollIntoView({ block: 'center' }); setSel($('out').contentDocument, [i]); }, a.id);
    let hs = await handles();
    expect(hs.map(h => h.what).sort()).toEqual(['angle', 'stop', 'stop']);
    // Turn it: drag the end handle to the middle of the right edge.
    const b = await box();
    const end = hs.find(h => h.what === 'angle');
    await page.mouse.move(end.x, end.y);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w * 0.8, b.y + b.h * 0.3, { steps: 4 });
    await page.mouse.move(b.x + b.w, b.y + b.h / 2, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => page.evaluate(i => shapeOf(i).fill.angle, a.id)).toBe(90);
    expect(await page.evaluate(i => [shapeOf(i).x, shapeOf(i).y], a.id)).toEqual([2, 2]);        // the shape did not move
    // Move the first stop a quarter of the way along (the line now runs left to right).
    hs = await handles();
    const s0 = hs.find(h => h.what === 'stop' && h.i === '0');
    const b2 = await box();
    await page.mouse.move(s0.x, s0.y);
    await page.mouse.down();
    await page.mouse.move(b2.x + b2.w * (0.5 - 0.25 * 0.7), b2.y + b2.h / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => page.evaluate(i => shapeOf(i).fill.stops[0].at, a.id)).toBeCloseTo(0.25, 1);
    // The engine drew it: the shape's gradient runs across, its first stop a quarter in.
    const def = await page.evaluate(i => { const n = $('out').contentDocument.getElementById('ds-fill-' + i);
      return [n.getAttribute('x1'), n.getAttribute('x2'), n.querySelector('stop').getAttribute('offset')]; }, a.id);
    expect(+def[0]).toBe(0); expect(+def[1]).toBe(1); expect(parseFloat(def[2])).toBeCloseTo(25, 0);
    // One undo step each.
    await page.evaluate(() => undo());
    expect(await page.evaluate(i => [shapeOf(i).fill.angle, shapeOf(i).fill.stops[0].at], a.id)).toEqual([90, 0]);
    await page.evaluate(() => undo());
    expect(await page.evaluate(i => shapeOf(i).fill.angle, a.id)).toBe(0);
    // A solid fill has no handles.
    await page.evaluate(i => docsync.api.recolor(i, '#52796F'), a.id);
    await page.evaluate(i => setSel($('out').contentDocument, [i]), a.id);
    expect((await handles()).length).toBe(0);
  });
});
