// Anchored objects — InDesign's, for a figure or a note that belongs to a
// paragraph. A placed object is pinned by inch; once text reflows every one
// of them has to be dragged back. An anchored one names the paragraph it
// follows and its distance from it, and the engine's runtime puts it there
// after the browser sets the type — the same string in the published page and
// here. The engine half (attributes, host stamp, validation) is in
// docsync/test_docsync.py; this is the editor's promise: anchoring never moves
// the thing, moving the text does, dragging keeps the paragraph and changes
// the distance, and releasing leaves it where it stands.
const { test, expect, gotoEditor, settled, barField } = require('./fixtures/editor-test');

const frame = page => page.frameLocator('#out');

/** The first real paragraph of prose in the document (the cover has none),
 *  where it sits in page inches, and the page number the renderer files
 *  boxes under — read off the engine's mount marker, not guessed. */
async function hostOn(page) {
  return page.evaluate(() => {
    const d = document.getElementById('out').contentDocument;
    const el = [...d.querySelectorAll('section.page p[data-slot]')]
      .find(p => p.textContent.trim().length > 60);
    const pg = el.closest('section.page');
    const mount = pg.querySelector('[data-ds-mount]');
    const num = mount ? +mount.dataset.dsMount
      : [...d.querySelectorAll('section.page')].indexOf(pg) + 1;
    // The slot's whole box: a slot of several paragraphs is several <p>s.
    const b = anchorHostBox(d, pg, el.dataset.slot);
    return { key: el.dataset.slot, top: b.y, bottom: b.y + b.h, page: num };
  });
}
const boxTop = (page, id) => page.evaluate(id => {
  const d = document.getElementById('out').contentDocument;
  const el = d.querySelector(`[data-el="${id}"]`);
  return inchBox(el, el.closest('section.page')).y;
}, id);

test('an anchored box follows its paragraph when the text above it grows, and a drag keeps the anchor',
  async ({ page }) => {
    await gotoEditor(page);
    const host = await hostOn(page);
    // A note under the paragraph, half an inch below its bottom edge.
    const y0 = +(host.bottom + 0.5).toFixed(2);
    const id = await page.evaluate(async ({ y, pg }) => {
      const got = await docsync.api.addTextBox({ page: pg, x: 5.5, y, w: 2.3, md: 'A note that belongs to this paragraph.' });
      return got.id;
    }, { y: y0, pg: host.page });
    await settled(page);

    // Anchoring moves NOTHING: the box stays where it was put.
    const r = await page.evaluate(({ id, key }) => docsync.api.anchor(id, key, { edge: 'bottom' }), { id, key: host.key });
    expect(r.ok).toBe(true);
    await settled(page);
    const st = await page.evaluate(id => layout.boxes.find(b => 'text.' + b.id === id).anchor, id);
    expect(st.to).toBe(host.key);
    expect(st.edge).toBe('bottom');
    expect(Math.abs(st.dy - 0.5)).toBeLessThan(0.03);
    expect(Math.abs((await boxTop(page, id)) - y0)).toBeLessThan(0.03);

    // Make the paragraph longer. Its bottom moves; the note moves with it,
    // by the same amount, without anyone dragging.
    await page.evaluate(async key => {
      const cur = docsync.api.getSlot(key).md;
      await docsync.api.setSlot(key, cur + '\n\nAnd another paragraph, added later, that pushes everything below it down the page by a line or three.');
    }, host.key);
    await page.waitForTimeout(1500);
    const host2 = await hostOn(page);
    expect(host2.key).toBe(host.key);
    const grew = host2.bottom - host.bottom;
    expect(grew).toBeGreaterThan(0.2);
    const top2 = await boxTop(page, id);
    expect(Math.abs((top2 - y0) - grew)).toBeLessThan(0.03);

    // A drag (place) keeps the paragraph and changes the DISTANCE.
    await page.evaluate(({ id, y }) => docsync.api.place(id, { y }), { id, y: +(top2 + 1).toFixed(2) });
    await settled(page);
    const st2 = await page.evaluate(id => layout.boxes.find(b => 'text.' + b.id === id).anchor, id);
    expect(st2.to).toBe(host.key);
    expect(Math.abs(st2.dy - 1.5)).toBeLessThan(0.04);
    expect(Math.abs((await boxTop(page, id)) - (top2 + 1))).toBeLessThan(0.03);

    // ⌘Z undoes the drag as one step: back to half an inch under the paragraph.
    await page.keyboard.press('Meta+z');
    await settled(page);
    expect(Math.abs((await boxTop(page, id)) - top2)).toBeLessThan(0.03);
  });

test('the Anchor button arms a click on the paragraph, and clicking it again releases where it stands',
  async ({ page }) => {
    await gotoEditor(page);
    const host = await hostOn(page);
    const id = await page.evaluate(async ({ y, pg }) => {
      const got = await docsync.api.addTextBox({ page: pg, x: 5.5, y, w: 2.3, md: 'Follows the text.' });
      await docsync.api.select(got.id);
      return got.id;
    }, { y: +(host.top + 0.3).toFixed(2), pg: host.page });
    await page.waitForTimeout(800);
    // A text box takes the type bar, and its Anchor button is there.
    await expect(await barField(page, '#ty-anchor')).toBeVisible();   // in More in a narrow window
    await (await barField(page, '#ty-anchor')).click();
    await expect(page.locator('#ty-anchor')).toHaveClass(/arming/);
    await expect(page.locator('#stat')).toContainText('click the paragraph');
    // The armed click names the paragraph — and does NOT select it.
    await frame(page).locator(`[data-slot="${host.key}"]`).first().click();
    await page.waitForTimeout(1800);
    const st = await page.evaluate(id => layout.boxes.find(b => 'text.' + b.id === id).anchor, id);
    expect(st.to).toBe(host.key);
    expect(Math.abs(st.dy - 0.3)).toBeLessThan(0.03);
    expect(await page.evaluate(() => [...selIds])).toEqual([id]);
    await expect(page.locator('#ty-anchor')).toHaveClass(/\bon\b/);
    const before = await boxTop(page, id);

    // Release: the box stays exactly where the paragraph last put it.
    await (await barField(page, '#ty-anchor')).click();
    await page.waitForTimeout(1800);
    expect(await page.evaluate(id => layout.boxes.find(b => 'text.' + b.id === id).anchor, id)).toBeUndefined();
    expect(Math.abs((await boxTop(page, id)) - before)).toBeLessThan(0.03);
    await expect(page.locator('#ty-anchor')).not.toHaveClass(/\bon\b/);

    // Esc disarms without anchoring.
    await (await barField(page, '#ty-anchor')).click();
    await expect(page.locator('#ty-anchor')).toHaveClass(/arming/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#ty-anchor')).not.toHaveClass(/arming/);
  });

test('an anchored box can wrap: it floats beside its paragraph, the lines flow around it, and it refuses to be dragged',
  async ({ page }) => {
    await gotoEditor(page);
    const host = await hostOn(page);
    const id = await page.evaluate(async ({ y, pg }) => {
      const got = await docsync.api.addTextBox({ page: pg, x: 5.5, y, w: 2, md: 'A figure the text should flow around.' });
      return got.id;
    }, { y: +(host.top + 0.2).toFixed(2), pg: host.page });
    await settled(page);
    // Wrap needs the anchor, and says so.
    const early = await page.evaluate(id => docsync.api.wrap(id, 'right'), id);
    expect(early.ok).toBe(false);
    expect(early.error).toMatch(/not anchored/);
    await page.evaluate(({ id, key }) => docsync.api.anchor(id, key), { id, key: host.key });
    await settled(page);
    const r = await page.evaluate(id => docsync.api.wrap(id, 'right'), id);
    expect(r.ok).toBe(true);
    await settled(page);
    expect(await page.evaluate(id => layout.boxes.find(b => 'text.' + b.id === id).wrap, id)).toBe('right');
    // The page: a float, sitting just before its paragraph in the same flow —
    // a sibling, never a child, so the paragraph's own markup is untouched.
    const got = await page.evaluate(({ id, key }) => {
      const d = document.getElementById('out').contentDocument;
      const el = d.querySelector(`[data-el="${id}"]`);
      const host = d.querySelector(`[data-slot="${key}"]`);
      const cs = getComputedStyle(el);
      const er = el.getBoundingClientRect(), hr = host.getBoundingClientRect();
      // A line box beside the float is shorter than the paragraph: the
      // paragraph's first text sits left of the float's left edge.
      const range = d.createRange(); range.selectNodeContents(host);
      const first = range.getClientRects()[0];
      return { float: cs.cssFloat, position: cs.position, sibling: el.nextElementSibling === host,
               inside: host.contains(el),
               // On the right half of the paragraph's width — the column's
               // own insets decide the exact edge, not this test.
               onTheRight: er.left > (hr.left + hr.right) / 2,
               firstLineRight: first ? first.right : null, floatLeft: er.left };
    }, { id, key: host.key });
    expect(got.float).toBe('right');
    expect(got.position).toBe('static');
    expect(got.sibling).toBe(true);
    expect(got.inside).toBe(false);
    expect(got.onTheRight).toBe(true);
    // The paragraph's first line stops before the float: the lines flow around it.
    expect(got.firstLineRight).toBeLessThanOrEqual(got.floatLeft + 1);
    // Not dragged: place() refuses and says why.
    const p = await page.evaluate(id => docsync.api.place(id, { y: 8 }), id);
    expect(p.ok).toBe(false);
    expect(p.error).toMatch(/wraps around/);
    // Off again: back on top of the text, absolute, at its anchor distance.
    await page.evaluate(id => docsync.api.wrap(id, null), id);
    await settled(page);
    const back = await page.evaluate(id => {
      const d = document.getElementById('out').contentDocument;
      const el = d.querySelector(`[data-el="${id}"]`);
      return { position: getComputedStyle(el).position, top: inchBox(el, el.closest('section.page')).y };
    }, id);
    expect(back.position).toBe('absolute');
    expect(Math.abs(back.top - (host.top + 0.2))).toBeLessThan(0.05);
  });

test('a shape cannot be anchored, and the verb says why', async ({ page }) => {
  await gotoEditor(page);
  const r = await page.evaluate(async () => {
    const got = await docsync.api.addShape({ page: 1, kind: 'rect', x: 1, y: 1, w: 1, h: 1 });
    await docsync.api.select(got.id);
    const key = docsync.api.inventory().pages.flatMap(p => p.slots)[0].key;
    return { verb: await docsync.api.anchor(got.id, key), button: document.getElementById('ar-anchor').hidden };
  });
  expect(r.verb.ok).toBe(false);
  expect(r.verb.error).toMatch(/cannot be anchored/);
  expect(r.button).toBe(true);
});

test('an anchored piece whose stored y went stale moves from where it stands, not from the stale y',
  async ({ page }) => {
    // The UHERO cover's deck, as the hub had it: anchored to its spacer, the
    // flow above it changed, and the stored y left 1.07in below where the
    // anchor draws it. The drag started from the stored y, so the box leapt
    // down the page when it was picked up - "I can't move it".
    await gotoEditor(page, '?project=uhero-trc-summary');
    await page.evaluate(async () => {
      layout.positions['para.cover.deck'] = { x: 0.72, y: 3.55, w: 7.31, reserve: 1.11, reserveW: 7.3, z: 3,
        anchor: { to: 'spacer:para.cover.deck', dy: -0.02 } };
      await render();
    });
    const pts = await page.evaluate(() => {
      const f = document.getElementById('out');
      const el = f.contentDocument.querySelector('[data-el="para.cover.deck"]');
      el.scrollIntoView({ block: 'center' });
      const pg = el.closest('section.page'), b = inchBox(el, pg);
      const fr = f.getBoundingClientRect(), r = el.getBoundingClientRect();
      const x0 = fr.left + r.left + 3, y0 = fr.top + r.top + r.height / 2;
      return { y: b.y, x0, y0, px: DPI * zoomOf(pg) };
    });
    expect(Math.abs(pts.y - 3.55), 'the anchor draws it away from the stored y').toBeGreaterThan(0.3);
    await page.mouse.move(pts.x0, pts.y0);
    await page.mouse.down();
    await page.mouse.move(pts.x0 + 5, pts.y0 + 10, { steps: 3 });
    await page.mouse.move(pts.x0, pts.y0 + 0.6 * pts.px, { steps: 10 });
    await page.mouse.up();
    const after = async () => page.evaluate(() => {
      const el = document.getElementById('out').contentDocument.querySelector('[data-el="para.cover.deck"]');
      return inchBox(el, el.closest('section.page')).y;
    });
    const y1 = await after();
    expect(Math.abs(y1 - (pts.y + 0.6)), `moved ${pts.y} -> ${y1}`).toBeLessThan(0.06);
    await page.evaluate(() => render());
    await settled(page);
    const y2 = await after();
    expect(Math.abs(y2 - y1), `stays after a render: ${y1} -> ${y2}`).toBeLessThan(0.02);
  });
