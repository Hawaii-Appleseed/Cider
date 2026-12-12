// The drawing features' menu rows and pickers, worked with a real mouse:
// right-click rows, their dialogs, the fill menu's Pattern mode, the page
// menu's Place a symbol, and the SVG file picker.
const { sharedTest: test, expect, gotoEditor, fillDialog, submitDialog } = require('./fixtures/editor-test');

const shape = (page, id) => page.evaluate(i => { const s = shapeOf(i); return s ? JSON.parse(JSON.stringify(s)) : null; }, id);
const frameOf = page => page.frameLocator('#out');
async function rightClick(page, id) {
  const frame = frameOf(page);
  await page.evaluate(i => { const d = $('out').contentDocument; closeMenu(d); setSel(d, [i]);
    d.querySelector(`[data-shape="${i}"]`).scrollIntoView({ block: 'center' }); }, id);
  await frame.locator(`[data-shape="${id}"]`).click({ button: 'right', force: true });
  await frame.locator('.ds-menu').first().waitFor();
  return frame;
}
const row = (frame, text) => frame.locator('.ds-menu button', { hasText: text }).first();

test('right-click a shape: Path ▸ rows, text on the path, a ring of copies, a pattern fill', async ({ page }) => {
  await gotoEditor(page);
  const st = await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'star', x: 3, y: 3, w: 1.6, h: 1.6, fill: '#E8A33D', stroke: '#354F52', sw: 0.04 }));
  // Path ▸ Round the corners…
  let frame = await rightClick(page, st.id);
  await row(frame, 'Path ▸').hover();
  await frame.locator('.ds-submenu button', { hasText: 'Round the corners' }).click();
  await fillDialog(page, { v: '0.1' });
  await submitDialog(page);
  await expect.poll(async () => (await shape(page, st.id)).kind).toBe('path');
  expect((await shape(page, st.id)).points.filter(p => p.r === 0.1).length).toBe(10);
  // Path ▸ Offset… puts a bigger copy behind, selected.
  frame = await rightClick(page, st.id);
  await row(frame, 'Path ▸').hover();
  await frame.locator('.ds-submenu button', { hasText: 'Offset' }).click();
  await fillDialog(page, { v: '0.15' });
  await submitDialog(page);
  await expect.poll(() => page.evaluate(i => { const s = [...selIds]; const me = shapeOf(i), c = s.length === 1 && s[0] !== i && shapeOf(s[0]);
    return !!c && c.w > me.w && layout.shapes.indexOf(c) < layout.shapes.indexOf(me); }, st.id)).toBe(true);
  // Path ▸ Simplify… says so when there is nothing to take out.
  frame = await rightClick(page, st.id);
  await row(frame, 'Path ▸').hover();
  await frame.locator('.ds-submenu button', { hasText: 'Simplify' }).click();
  await submitDialog(page);
  await expect(page.locator('#stat')).toContainText(/points/);
  // Add text on the path…
  frame = await rightClick(page, st.id);
  await row(frame, 'Add text on the path').click();
  await fillDialog(page, { text: 'ROUND AND ROUND' });
  await submitDialog(page);
  await expect.poll(async () => ((await shape(page, st.id)).textPath || {}).text).toBe('ROUND AND ROUND');
  // Repeat around a circle…
  const dot = await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'ellipse', x: 6, y: 2, w: 0.3, h: 0.3, fill: '#52796F' }));
  const before = await page.evaluate(() => layout.shapes.length);
  frame = await rightClick(page, dot.id);
  await row(frame, 'Repeat around a circle').click();
  await fillDialog(page, { count: '6', cx: '6', cy: '3' });
  await submitDialog(page);
  await expect.poll(() => page.evaluate(() => layout.shapes.length)).toBe(before + 5);
  // The fill menu's Pattern mode.
  frame = await rightClick(page, dot.id);
  await frame.locator('.ds-menu .ds-modebtn', { hasText: 'Pattern' }).click();
  await frame.locator('.ds-menu .ds-modebtn', { hasText: 'Dots' }).click();
  await frame.locator('.ds-menu button.ds-apply', { hasText: 'Apply pattern' }).click();
  await expect.poll(async () => ((await shape(page, dot.id)).fill || {}).pattern).toBe('dots');
});

test('make a symbol from the menu, place it from the page menu, and it stays linked', async ({ page }) => {
  await gotoEditor(page);
  const a = await page.evaluate(() => docsync.api.addShape({ page: 3, kind: 'rect', x: 3, y: 3, w: 1, h: 1, fill: '#52796F' }));
  let frame = await rightClick(page, a.id);
  await row(frame, 'Make a symbol').click();
  await fillDialog(page, { name: 'Tile' });
  await submitDialog(page);
  await expect.poll(() => page.evaluate(() => !!(layout.symbols && layout.symbols.Tile))).toBe(true);
  // The page's own menu, opened on an empty spot, offers it.
  await page.evaluate(() => { const d = $('out').contentDocument; closeMenu(d); setSel(d, []); });
  const where = await page.evaluate(i => { const d = $('out').contentDocument, f = $('out').getBoundingClientRect(), k = f.width / $('out').offsetWidth;
    const pg = d.querySelector(`[data-shape="${i}"]`).closest('section.page'), r = pg.getBoundingClientRect();
    const sr = d.querySelector(`[data-shape="${i}"]`).getBoundingClientRect();
    return { x: f.left + (r.left + 30) * k, y: f.top + (sr.top + sr.height / 2) * k }; }, a.id);
  await page.mouse.click(where.x, where.y, { button: 'right' });
  frame = frameOf(page);
  await frame.locator('.ds-menu').first().waitFor();
  await row(frame, 'Place the symbol').click();
  await expect.poll(() => page.evaluate(() => layout.symbols.Tile.uses.length)).toBe(2);
  // Unlink from its menu row.
  const second = await page.evaluate(() => layout.symbols.Tile.uses[1][0]);
  frame = await rightClick(page, second);
  await row(frame, 'Unlink from the symbol').click();
  await expect.poll(() => page.evaluate(() => layout.symbols.Tile.uses.length)).toBe(1);
});

test('Insert ▸ SVG as shapes: the file picker brings a file in as grouped paths', async ({ page }) => {
  await gotoEditor(page);
  const before = await page.evaluate(() => layout.shapes.length);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#52796F"/><rect x="35" y="35" width="30" height="30" fill="#fff"/></svg>';
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.evaluate(() => palRows().find(r => r.id === 'shape-svg').run()),
  ]);
  await chooser.setFiles({ name: 'mark.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await expect.poll(() => page.evaluate(() => layout.shapes.length)).toBe(before + 2);
  await expect(page.locator('#stat')).toContainText('2 shapes from mark.svg');
  expect(await page.evaluate(() => selIds.size)).toBe(2);
});
