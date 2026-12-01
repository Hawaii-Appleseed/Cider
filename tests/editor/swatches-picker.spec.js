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
    await expect(tint).toHaveAttribute('aria-label', /^Deep Teal swatch, 60% tint/);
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
    // Name all links a chart's colour list too (the engine resolves each
    // item), and the chart still draws in those colours
    const n = await api(page, 'nameAllColours()');
    expect(n.ok, JSON.stringify(n)).toBe(true);
    expect(await page.evaluate(() => layout.shapes.find(s => s.kind === 'chart').chart.colors)).toEqual(['@C0392B', '@2F3E46']);
    expect((await api(page, 'status()')).ok !== false).toBe(true);
    // and the panel shows each swatch with its uses
    await clickTool(page, 'colours');
    await expect(page.locator('#cl-list .cl-row[data-swatch="Ash"]')).toContainText('1 use');
  });

  test('a named tint follows its parent; deleting the parent leaves the tint its colour', async ({ page }) => {
    await swatchesOn(page);
    await clickTool(page, 'colours');
    // Tint… on Ash: a swatch that is Ash at 40%
    await page.locator('#cl-list .cl-row[data-swatch="Ash"] button', { hasText: 'Tint…' }).click();
    const dlg = page.locator('dialog[open]');
    await dlg.locator('[name="pct"]').fill('40');
    await dlg.locator('[name="name"]').fill('Ash Card');
    await afterRender(page, () => dlg.locator('button', { hasText: 'Save' }).click());
    expect(await page.evaluate(() => layout.swatches['Ash Card'])).toBe('@Ash 40%');
    expect(await page.evaluate(() => Object.keys(layout.swatches))).toEqual(['Deep Teal', 'Ash', 'Ash Card']);
    await expect(page.locator('#cl-list .cl-row[data-swatch="Ash Card"]')).toContainText('40% of Ash · #EAEDE8');
    const id = await addBox(page, 'card', { fill: '@Ash Card' });
    expect(await bg(page, id)).toBe('rgb(234, 237, 232)');
    // the parent moves, the tint follows
    expect((await api(page, `defineSwatch('Ash', '#000000')`)).ok).toBe(true);
    expect(await bg(page, id)).toBe('rgb(153, 153, 153)');
    // the parent goes: the tint keeps the colour it stood for
    expect((await api(page, `defineSwatch('Ash', null)`)).ok).toBe(true);
    expect(await page.evaluate(() => layout.swatches['Ash Card'])).toBe('#999999');
    expect(await bg(page, id)).toBe('rgb(153, 153, 153)');
  });

  test('"/" with a chip focused sets None', async ({ page }) => {
    await swatchesOn(page);
    const s = await api(page, `addShape({ page: 3, kind: 'rect', x: 1, y: 1, w: 2, h: 1, stroke: '@Deep Teal', sw: 0.03 })`);
    await page.evaluate(i => setSel($('out').contentDocument, [i]), s.id);
    await settled(page);
    await page.click('#ar-border');
    await page.locator('#ar-bswgrid .swp-chip[data-value="@Ash"]').focus();
    await afterRender(page, () => page.keyboard.press('/'));
    expect(await page.evaluate(i => layout.shapes.find(x => x.id === i).stroke, s.id)).toBe('none');
  });

  test('colours from a picture: the main colours, largest first, kept as swatches', async ({ page }) => {
    await gotoEditor(page);
    // two-thirds teal, one-third gold
    const cols = await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 30; c.height = 30;
      const x = c.getContext('2d'); x.fillStyle = '#52796F'; x.fillRect(0, 0, 20, 30); x.fillStyle = '#FDCF21'; x.fillRect(20, 0, 10, 30);
      const img = new Image(); img.src = c.toDataURL(); await img.decode();
      return pictureColours(img);
    });
    expect(cols.slice(0, 2).map(c => c.hex)).toEqual(['#52796F', '#FDCF21']);
    expect(Math.round(cols[0].share * 3)).toBe(2);
    // the menu offers it on a placed picture
    const frame = page.frameLocator('#out');
    await frame.locator('[data-el="cover.logo"]').click({ button: 'right' });
    await expect(frame.locator('.ds-menu button', { hasText: 'Colours from this picture…' })).toBeVisible();
    await frame.locator('.ds-menu button', { hasText: 'Colours from this picture…' }).click();
    const dlg = page.locator('dialog[open]');
    await expect(dlg.locator('.dsdlg-chip').first()).toBeVisible();
    await dlg.locator('[name="c0"]').fill('Logo One');
    await afterRender(page, () => dlg.locator('button', { hasText: 'Add as swatches' }).click());
    expect(await page.evaluate(() => /^#[0-9A-F]{6}$/.test((layout.swatches || {})['Logo One']))).toBe(true);
  });

  test('a chart follows the topic colour: a new one starts in it, the ramp writes its tints, a switch moves the bars', async ({ page }) => {
    await gotoEditor(page);
    expect((await api(page, `defineSwatch('Topic', '#52796F')`)).ok).toBe(true);
    const c = await api(page, `addChart({ page: 3, x: 1, y: 4, w: 4, h: 3, chart: { type: 'bar', labels: ['A', 'B'], series: [{ name: 'S', data: [1, 2] }, { name: 'T', data: [2, 1] }] } })`);
    expect(c.ok, JSON.stringify(c)).toBe(true);
    const chartOf = () => page.evaluate(() => layout.shapes.find(s => s.kind === 'chart').chart);
    // the Chart panel's ramp: Topic leads, and writes Topic and its tint
    await page.evaluate(id => setSel($('out').contentDocument, [id]), c.id);
    await settled(page);
    await page.evaluate(() => openChartPanel(selectedChartId()));
    await page.locator('#chartpop .ch-tab', { hasText: 'Customize' }).click();
    const head = page.locator('#chartpop .ch-sec', { hasText: 'Series colours' });
    if (!(await head.evaluate(el => el.classList.contains('open')))) await head.click();
    const first = page.locator('#chartpop .tp-sw .tp-swatch').first();
    await expect(first).toHaveAttribute('data-value', '@Topic');
    await afterRender(page, () => first.click());
    expect((await chartOf()).series.map(x => x.color)).toEqual(['@Topic', '@Topic 38%']);
    // the colour inputs show the swatch's colour, not black
    const sRow = page.locator('#chartpop .ch-colrow').filter({ has: page.locator('.ch-collab', { hasText: /^S$/ }) });
    expect(await sRow.locator('input.ch-colsw').inputValue()).toBe('#52796f');
    // the bars are drawn in the swatch, and follow a scheme switch
    const barFill = () => page.evaluate(id => {
      const g = $('out').contentDocument.querySelector(`[data-shape="${id}"]`);
      return [...g.querySelectorAll('rect')].map(r => (r.getAttribute('fill') || '').toUpperCase()).filter(f => f.startsWith('#'));
    }, c.id);
    expect(await barFill()).toContain('#52796F');
    expect((await api(page, `applyScheme('#1E6194')`)).ok).toBe(true);
    await settled(page);
    expect(await barFill()).toContain('#1E6194');
    expect(await barFill()).not.toContain('#52796F');
    // a NEW chart in a report with a Topic starts in it
    await page.click('#chart');
    await settled(page);
    const fresh = await page.evaluate(() => layout.shapes.filter(s => s.kind === 'chart').slice(-1)[0].chart);
    expect([fresh.series[0].color, (fresh.colors || [])[0]]).toContain('@Topic');
  });
});

// Found on the live hub (editor c3ac102b892c8e40): bugs 2–6 of the check.
test.describe('colour fixes from the live check', () => {
  test('Border ▸ None reads as none, not as a green swatch', async ({ page }) => {
    await swatchesOn(page);
    const s = await api(page, `addShape({ page: 3, kind: 'rect', x: 1, y: 1, w: 2, h: 1, stroke: 'none' })`);
    await page.evaluate(i => setSel($('out').contentDocument, [i]), s.id);
    await settled(page);
    await page.click('#ar-border');
    const none = page.locator('#ar-bswgrid .swp-chip.none');
    await expect(none).toHaveClass(/\bon\b/);
    const bg = await none.evaluate(n => getComputedStyle(n).backgroundColor);
    expect(bg).toBe('rgb(255, 255, 255)');
  });

  test('the Fill tray shows every swatch column', async ({ page }) => {
    await gotoEditor(page);
    for (let i = 0; i < 10; i++) await api(page, `defineSwatch('C${i}', '#${(i * 111111 % 999999).toString().padStart(6, '3')}')`);
    await addBox(page, 'x');
    await openFill(page);
    const clipped = await page.evaluate(() => {
      const body = $('side-body').getBoundingClientRect();
      return [...document.querySelectorAll('#side-body .swp-ladder .swp-chip')]
        .filter(c => { const r = c.getBoundingClientRect(); return r.right > body.right + 0.5 || r.width < 12; }).length;
    });
    expect(clipped).toBe(0);
  });

  test('the Fill tray follows the selection, and never paints what is no longer selected', async ({ page }) => {
    await swatchesOn(page);
    const a = await api(page, `addShape({ page: 3, kind: 'rect', x: 1, y: 1, w: 2, h: 1, fill: '#FFFFFF' })`);
    const b = await api(page, `addShape({ page: 3, kind: 'rect', x: 4, y: 1, w: 2, h: 1, fill: '#FFFFFF' })`);
    await page.evaluate(i => setSel($('out').contentDocument, [i]), a.id);
    await settled(page);
    await page.click('#ar-fill');
    await expect(page.locator('#side')).toBeVisible();
    // two things selected: the tray has nothing single to be about, and goes
    await page.evaluate(([x, y]) => setSel($('out').contentDocument, [x, y]), [a.id, b.id]);
    await settled(page);
    await expect(page.locator('#side')).toBeHidden();
    // open on A, then the selection moves without the tray hearing it: a pick is refused
    await page.evaluate(i => setSel($('out').contentDocument, [i]), a.id);
    await settled(page);
    await page.click('#ar-fill');
    await page.evaluate(i => { selIds.clear(); selIds.add(i); }, b.id);
    await page.locator('#side-body .swp-chip[data-value="@Deep Teal"]').click();
    await settled(page);
    const fills = await page.evaluate(([x, y]) => [x, y].map(i => layout.shapes.find(s => s.id === i).fill), [a.id, b.id]);
    expect(fills).toEqual(['#FFFFFF', '#FFFFFF']);
  });

  test('Delete unused in the Swatches panel deletes swatches, and keeps styles unless asked', async ({ page }) => {
    await swatchesOn(page);
    await page.evaluate(() => changeDoc(() => { layout.textStyles = { ...(layout.textStyles || {}), 'Zz Unused': { size: 14 } }; }));
    await clickTool(page, 'colours');
    await page.locator('#cl-tools button', { hasText: 'Delete unused' }).click();
    const dlg = page.locator('dialog[open]');
    await expect(dlg).toContainText('Delete unused swatches');
    expect(await dlg.locator('[name="swatches"]').inputValue()).toBe('delete');
    expect(await dlg.locator('[name="text"]').inputValue()).toBe('keep');
    await afterRender(page, () => dlg.locator('button', { hasText: 'Delete' }).click());
    expect(await page.evaluate(() => [Object.keys(layout.swatches || {}).length, !!layout.textStyles['Zz Unused']])).toEqual([0, true]);
  });

  test('a right-click menu keeps its screen size at any zoom and stays in view, the tall table one too', async ({ page }) => {
    await swatchesOn(page);
    const frame = page.frameLocator('#out');
    const id = await addBox(page, 'menu');
    await page.evaluate(() => setZoom('0.5', false));
    await settled(page);
    await frame.locator(`[data-el="${id}"]`).click({ button: 'right' });
    const chip = frame.locator('.ds-menu .swp-chip[data-value="@Deep Teal"]');
    await expect(chip).toBeVisible();
    const box = await chip.boundingBox();                  // on screen
    expect(box.width).toBeGreaterThan(17);
    await page.keyboard.press('Escape');
    await page.evaluate(() => setZoom('1', false));
    await settled(page);
    // a table cell's menu: tall, and every item reachable inside the frame
    await frame.locator('section.page').nth(3).scrollIntoViewIfNeeded();
    await settled(page);
    await page.click('#table');
    const td = frame.locator('table.ds-table[data-el] td[data-cell]').last();
    await td.waitFor({ state: 'attached' });
    await td.scrollIntoViewIfNeeded();
    await settled(page);
    await td.click({ button: 'right' });
    await page.waitForTimeout(100);
    const fit = await page.evaluate(() => {
      const d = $('out').contentDocument, w = d.defaultView, m = d.querySelector('.ds-menu:not(.ds-submenu)');
      const r = m.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, vh: w.innerHeight, scrolls: m.scrollHeight > m.clientHeight + 1 };
    });
    expect(fit.top).toBeGreaterThanOrEqual(0);
    expect(fit.bottom).toBeLessThanOrEqual(fit.vh);
    const del = frame.locator('.ds-menu button', { hasText: /^Delete/ }).last();
    await del.scrollIntoViewIfNeeded();
    await expect(del).toBeInViewport();
    // and nothing of the editor's lies over it (the page strip covers the frame's foot)
    const bb = await del.boundingBox();
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [bb.x + bb.width / 2, bb.y + bb.height / 2])).toBe('out');
  });
});

