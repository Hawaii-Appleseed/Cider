// Motion that joins one state to the next (editor.css, "Motion that joins…"): the pressed chip of a
// row of choices slides (pillTrack), a dock panel arrives from the rail's side, Save wears a spinner
// and then a tick, and the Control bar's cards arrive one after another when the mode changes.
// Pinned here: the pill lies exactly on the pressed button once it has settled; the settled look of
// a pressed tab is the filled chip it always was; the swap class comes and goes; and Save's two faces
// are drawn only while it wears their class.
const { test, expect, gotoEditor, settled } = require('./fixtures/editor-test');

const pill = (page, id) => page.evaluate(i => {
  const box = $(i), on = box.querySelector(':scope > button.on'), st = getComputedStyle(box, '::before');
  const m = new DOMMatrix(st.transform), b = box.getBoundingClientRect(), o = on.getBoundingClientRect();
  return { dx: Math.abs(b.left + m.e - o.left), dy: Math.abs(b.top + m.f - o.top),
           dw: Math.abs(parseFloat(st.width) - o.width), dh: Math.abs(parseFloat(st.height) - o.height),
           opacity: st.opacity, fill: getComputedStyle(on).backgroundColor, pillFill: st.backgroundColor };
}, id);

test('the pressed chip slides: the pill settles exactly on the pressed tab, which keeps its fill', async ({ page }) => {
  await gotoEditor(page);
  await page.click('#dock-icons [data-group="styles"]');
  for (const key of ['para', 'fx', 'objstyles']) {
    await page.click(`#dock-tabs [data-dock="${key}"]`);
    await expect.poll(async () => { const p = await pill(page, 'dock-tabs'); return Math.max(p.dx, p.dy, p.dw, p.dh); }).toBeLessThan(1);
    const p = await pill(page, 'dock-tabs');
    expect(p.opacity).toBe('1');
    await expect.poll(async () => (await pill(page, 'dock-tabs')).fill).toBe(p.pillFill);   // the button's own fill has arrived
  }
});

test('the Control bar marks a change of mode for a moment, and not after', async ({ page }) => {
  await gotoEditor(page);
  const id = await page.evaluate(async () => (await docsync.api.addTextBox({ page: 3, x: 1, y: 6, w: 4, md: 'Words.' })).id);
  await page.evaluate(i => setSel($('out').contentDocument, [i]), id);
  await settled(page);
  await expect(page.locator('#ctl-cols')).not.toHaveClass(/ctl-swap/);
  await page.click('#cb-mode [data-m="para"]');
  await expect(page.locator('#ctl-cols')).toHaveClass(/ctl-swap/);
  await expect(page.locator('#ctl-cols')).not.toHaveClass(/ctl-swap/);
  await expect.poll(async () => { const p = await pill(page, 'cb-mode'); return Math.max(p.dx, p.dy, p.dw, p.dh); }).toBeLessThan(1);
});

test('Save wears a spinner while it is out and a tick when it is back', async ({ page }) => {
  await gotoEditor(page);
  const face = cls => page.evaluate(c => { const b = $('save'); b.classList.add(c);
    const st = getComputedStyle(b, '::before'), r = { content: st.content, anim: st.animationName, w: parseFloat(st.width) };
    b.classList.remove(c); return r; }, cls);
  expect(await face('saving')).toMatchObject({ content: '""', anim: 'save-spin' });
  expect(await face('saved')).toMatchObject({ content: '""', anim: 'save-tick' });
  expect(await page.evaluate(() => getComputedStyle($('save'), '::before').content)).toBe('none');
});
