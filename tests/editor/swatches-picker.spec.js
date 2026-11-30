// The one colour picker and the Swatches panel (parts/swatches.js). Pins:
// every colour menu offers the report's swatches with their 60% and 30%
// tints, and a pick writes the swatch ("@Deep Teal 60%"), not its hex; a
// picked colour comes back under Recent; the text colour picker marks a
// swatch that would be hard to read on what the words sit on; a swatch picked
// for SELECTED words is written as its colour (a run carries `color=#hex`, and
// "@DEEP TEAL" used to land in the report as words); the arrow keys move
// between chips; the Swatches panel makes a Topic swatch, and the scheme
// switch then redefines it, uses following, one undo; Name all leaves a
// chart's colour list alone; rename and delete-with-replacement carry the
// uses; the bar's border button shows its colour; the Frame tab has the
// text colour button. Local mode.
const { test, expect, gotoEditor, settled, afterRender, barField, clickTool } = require('./fixtures/editor-test');

const api = (page, expr) => page.evaluate(`docsync.api.${expr}`);
async function swatchesOn(page) {
  await gotoEditor(page);
  for (const [n, h] of [['Deep Teal', '#52796F'], ['Ash', '#CAD2C5']]) {
    const r = await api(page, `defineSwatch(${JSON.stringify(n)}, '${h}')`);
    expect(r.ok, JSON.stringify(r)).toBe(true);
  }
}
async function addBox(page, md, extra = {}) {
  const r = await page.evaluate(([m, x]) => docsync.api.addTextBox({ page: 3, x: 1, y: 1, w: 3, md: m, ...x }), [md, extra]);
  expect(r.ok, JSON.stringify(r)).toBe(true);
  await page.evaluate(i => setSel($('out').contentDocument, [i]), r.id);
  await settled(page);
  return r.id;
}
/** A text box's Fill button, as a person reaches it: the bar's Frame tab. */
async function openFill(page) {
  await page.click('#cb-mode [data-m="frame"]');
  // A text box's fill sits beside its text colour on the Frame tab.
  await expect(page.locator('#ty-fillbtn')).toBeVisible();
  await (await barField(page, '#ty-fillbtn')).click();
  await expect(page.locator('#side')).toBeVisible();
}
const bg = (page, id) => page.evaluate(i =>
  getComputedStyle($('out').contentDocument.querySelector(`[data-el="${i}"]`)).backgroundColor, id);

test.describe('the one colour picker', () => {
  test('the Fill panel offers swatches with their tints, writes the swatch, and remembers it', async ({ page }) => {
    await swatchesOn(page);
    const id = await addBox(page, 'hello');
    await openFill(page);
    const tint = page.locator('#side-body .swp-chip[data-value="@Deep Teal 60%"]');
    await expect(tint).toBeVisible();
    await expect(tint).toHaveAttribute('aria-label', /Deep Teal 60%/);
    await afterRender(page, () => tint.click());
    expect(await page.evaluate(i => boxOf(i).fill, id)).toBe('@Deep Teal 60%');
    expect(await bg(page, id)).toBe('rgb(151, 175, 169)');       // tint_hex('#52796F', 60)
    // Picked once, offered again under Recent.
    await page.evaluate(i => setSel($('out').contentDocument, [i]), id);
    await settled(page);
    if (await page.locator('#side').isHidden()) await openFill(page);
    const heads = await page.locator('#side-body .swp-h').allTextContents();
    expect(heads).toContain('Recent');
  });

  test('the text colour picker marks a swatch that would be hard to read, and writes the swatch', async ({ page }) => {
    await swatchesOn(page);
    const id = await addBox(page, 'Readable words');
    // The Frame tab carries the text colour beside fill and border.
    await page.click('#cb-mode [data-m="frame"]');
    await expect(page.locator('#ctl')).toHaveAttribute('data-mode', 'frame');
    await (await barField(page, '#ty-colorbtn')).click();
    const pop = page.locator('#ty-colorpop');
    await expect(pop).toBeVisible();
    await expect(pop.locator('.swp-chip[data-value="@Ash"]')).toHaveClass(/\blow\b/);
    await expect(pop.locator('.swp-chip[data-value="@Deep Teal"]')).not.toHaveClass(/\blow\b/);
    await pop.locator('.swp-chip[data-value="@Deep Teal"]').hover();
    await expect(pop.locator('.swp-ratio')).toContainText(/Deep Teal · contrast \d+\.\d:1 reads well/);
    await afterRender(page, () => pop.locator('.swp-chip[data-value="@Deep Teal"]').click());
    expect(await page.evaluate(i => styleOf(i).color, id)).toBe('@Deep Teal');
  });

  test('a swatch picked for selected words is written as its colour, never as "@Name"', async ({ page }) => {
    await swatchesOn(page);
    const r = await page.evaluate(async () => (await docsync.api.addTextBox({ page: 3, x: 1, y: 6, w: 5, md: 'Alpha beta gamma' })).id);
    await page.evaluate(i => setSel($('out').contentDocument, [i]), r);
    await settled(page);
    await page.click('#cb-mode [data-m="char"]');
    await page.frameLocator('#out').locator(`[data-el="${r}"]`).click();
    const host = page.frameLocator('#out').locator('.ds-edit');
    await host.waitFor({ state: 'visible' });
    await page.evaluate(() => {
      const d = document.querySelector('#out').contentDocument;
      const h = d.querySelector('.ds-edit');
      const t = d.createTreeWalker(h, NodeFilter.SHOW_TEXT).nextNode();
      const rg = d.createRange(); rg.setStart(t, 6); rg.setEnd(t, 10);
      h.focus(); const s = d.getSelection(); s.removeAllRanges(); s.addRange(rg);
    });
    await (await barField(page, '#ty-colorbtn')).click();
    await page.locator('#ty-colorpop .swp-chip[data-value="@Deep Teal"]').click();
    const md = await page.evaluate(() =>
      htmlToMd(document.querySelector('#out').contentDocument.querySelector('.ds-edit'), { allowLists: true }));
    expect(md).toBe('Alpha [beta]{color=#52796F} gamma');
  });

  test('the arrow keys move between chips by where they sit', async ({ page }) => {
    await swatchesOn(page);
    await addBox(page, 'x');
    await openFill(page);
    await page.locator('#side-body .swp-chip[data-value="@Deep Teal"]').focus();
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => document.activeElement.dataset.value)).toBe('@Deep Teal 60%');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => document.activeElement.dataset.value)).toBe('@Ash');
  });

  test('the border button shows the stroke it holds', async ({ page }) => {
    await swatchesOn(page);
    const s = await api(page, `addShape({ page: 3, kind: 'rect', x: 1, y: 1, w: 2, h: 1, stroke: '@Deep Teal', sw: 0.03 })`);
    expect(s.ok, JSON.stringify(s)).toBe(true);
    await page.evaluate(i => setSel($('out').contentDocument, [i]), s.id);
    await settled(page);
    expect(await page.evaluate(() => getComputedStyle($('ar-borderbar')).backgroundColor)).toBe('rgb(82, 121, 111)');
  });
});

test.describe('the Swatches panel and the topic colour', () => {
  test('makes a Topic swatch from a colour, and the scheme switch then redefines it', async ({ page }) => {
    await gotoEditor(page);
    const a = await addBox(page, 'one', { fill: '#1E6194' });
    const b = await addBox(page, 'two', { y: 3, style: { color: '#1E6194' } });
    await clickTool(page, 'colours');
    await expect(page.locator('#cl-topic')).toContainText('No topic colour yet');
    await afterRender(page, () => page.locator('#cl-topic .cl-chip[data-value="#1E6194"]').click());
    expect(await page.evaluate(() => layout.swatches.Topic)).toBe('#1E6194');
    expect(await page.evaluate(([x, y]) => [boxOf(x).fill, boxOf(y).style.color], [a, b])).toEqual(['@Topic', '@Topic']);
    // The scheme switch is the Topic swatch's value now: exact, one undo.
    const r = await api(page, `applyScheme('#354F52')`);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.topic).toBe(true);
    expect(r.swapped).toBeGreaterThanOrEqual(2);
    expect(await bg(page, a)).toBe('rgb(53, 79, 82)');
    expect((await api(page, 'undo()')).ok).toBe(true);
    expect(await page.evaluate(() => layout.swatches.Topic)).toBe('#1E6194');
    expect(await bg(page, a)).toBe('rgb(30, 97, 148)');
    // The panel lists Topic with its uses, and offers what it can become.
    await expect(page.locator('#cl-topic')).toContainText('uses follow it');
    expect(await page.locator('#cl-topic .cl-choices .cl-chip').count()).toBeGreaterThan(0);
  });

  test('rename and delete carry the uses; Name all leaves a chart colour list alone', async ({ page }) => {
    await swatchesOn(page);
    const a = await addBox(page, 'one', { fill: '@Deep Teal 60%' });
    const c = await api(page, `addChart({ page: 3, x: 1, y: 4, w: 4, h: 3, chart: { type: 'bar', labels: ['A', 'B'], series: [{ name: 'S', data: [1, 2] }] } })`);
    expect(c.ok, JSON.stringify(c)).toBe(true);
    await page.evaluate(async () => {
      const ch = layout.shapes.find(s => s.kind === 'chart').chart;
      await changeDoc(() => { ch.colors = ['#C0392B', '#2F3E46']; });
    });
    // rename: the tint follows the new name
    await page.evaluate(() => changeDoc(() => renameSwatchCore('Deep Teal', 'Accent')));
    expect(await page.evaluate(i => boxOf(i).fill, a)).toBe('@Accent 60%');
    // delete with a replacement: the use takes the other swatch, same tint
    await page.evaluate(() => changeDoc(() => deleteSwatchCore('Accent', 'Ash')));
    expect(await page.evaluate(i => boxOf(i).fill, a)).toBe('@Ash 60%');
    expect(await page.evaluate(() => Object.keys(layout.swatches))).toEqual(['Ash']);
    // Name all: a chart's colour list is read as written by the engine
    const n = await api(page, 'nameAllColours()');
    expect(n.ok, JSON.stringify(n)).toBe(true);
    expect(await page.evaluate(() => layout.shapes.find(s => s.kind === 'chart').chart.colors)).toEqual(['#C0392B', '#2F3E46']);
    // and the panel shows each swatch with its uses
    await clickTool(page, 'colours');
    await expect(page.locator('#cl-list .cl-row[data-swatch="Ash"]')).toContainText('1 use');
  });
});
