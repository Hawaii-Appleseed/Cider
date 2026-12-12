// An SVG file as editable shapes: importSvg reads a logo or icon and gives
// back pen paths, one per drawn element, grouped.
const { sharedTest: test, expect, gotoEditor } = require('./fixtures/editor-test');

const shape = (page, id) => page.evaluate(i => JSON.parse(JSON.stringify(shapeOf(i))), id);
const imp = (page, o) => page.evaluate(a => docsync.api.importSvg(a), o);

const LOGO = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 200 100" width="200" height="100">
  <style>.a{fill:#354F52}.b{fill:none;stroke:#84A98C;stroke-width:4}</style>
  <defs><circle id="dot" r="5"/><linearGradient id="g"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient>
    <path d="M0 0h999v999z"/></defs>
  <script>window.__pwned = 1</script>
  <rect class="a" x="10" y="10" width="80" height="80" rx="8"/>
  <g transform="translate(100 0) scale(2)" opacity="0.5">
    <path fill="#52796F" fill-rule="evenodd" d="M5 5h40v40H5zM15 15v20h20V15z"/>
  </g>
  <circle cx="150" cy="80" r="10" fill="url(#g)"/>
  <path class="b" d="M10 95L40 95M50 95L90 95"/>
  <use xlink:href="#dot" x="195" y="5" fill="rgb(255, 0, 0)"/>
  <rect x="0" y="0" width="5" height="5" style="display:none"/>
  <text x="10" y="50">Hello</text>
  <image href="https://example.com/x.png" width="10" height="10"/>
</svg>`;

test.describe('an SVG file as editable shapes', () => {
  test('each drawn element is a pen path: transforms worked in, holes as rings, colours kept, grouped', async ({ page }) => {
    await gotoEditor(page);
    const r = await imp(page, { svg: LOGO, page: 3, x: 1, y: 1, w: 4 });
    expect(r.ok, r.error).toBe(true);
    expect(r.shapes).toBe(6);                       // rounded rect, ring, gradient dot, two strokes, the used dot
    expect(r.grouped).toBe(true);
    expect(r.box.w).toBeCloseTo(4, 2);
    expect(r.leftOut.join(' ')).toMatch(/1 text/);
    expect(r.leftOut.join(' ')).toMatch(/1 pictures/);
    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
    const [rect, ring, dot, l1, l2, used] = await Promise.all(r.ids.map(i => shape(page, i)));
    // The whole drawing spans x 10..200 (190 units) -> 4in.
    const k = 4 / 190;
    expect(rect.fill).toBe('#354F52');
    expect(rect.points.length).toBe(8);             // a rounded rectangle: four sides, four arcs
    expect(rect.x).toBeCloseTo(1, 2);
    expect(rect.w).toBeCloseTo(80 * k, 2);
    // translate(100 0) scale(2): the 40-unit square is 80 wide and starts at x = 110.
    expect(ring.x).toBeCloseTo(1 + 100 * k, 2);
    expect(ring.w).toBeCloseTo(80 * k, 2);
    expect(ring.rings.length).toBe(1);
    expect(ring.alpha).toBe(0.5);
    expect(ring.fill).toBe('#52796F');
    expect(dot.fill).toBe('#FF0000');               // a gradient's first colour
    expect([l1.closed, l1.fill, l1.stroke, l2.stroke]).toEqual([false, 'none', '#84A98C', '#84A98C']);
    expect(l1.sw).toBeCloseTo(4 * k, 3);
    expect(used.fill).toBe('#FF0000');
    expect(used.x + used.w).toBeCloseTo(1 + 4, 2);  // the used dot's right edge is the drawing's
    // One group, one undo step, and each is drawn.
    expect(await page.evaluate(ids => layout.groups.some(g => ids.every(i => g.includes(i))), r.ids)).toBe(true);
    expect(await page.evaluate(ids => ids.every(i => $('out').contentDocument.querySelector(`[data-shape="${i}"]`)), r.ids)).toBe(true);
    await page.evaluate(() => undo());
    expect(await page.evaluate(i => !!shapeOf(i), r.ids[0])).toBe(false);
  });

  test('its own size at 96 units an inch, shrunk to the page; a point edits after', async ({ page }) => {
    await gotoEditor(page);
    const small = await imp(page, { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>', page: 3 });
    expect(small.ok, small.error).toBe(true);
    expect(small.grouped).toBe(false);
    expect(small.box.w).toBeCloseTo(20 / 96, 2);
    expect((await shape(page, small.ids[0])).fill).toBe('#000000');     // SVG's own default
    const big = await imp(page, { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4000 1000"><path d="M0 0h4000v1000H0z" fill="#abc"/></svg>', page: 3 });
    expect(big.box.w).toBeLessThanOrEqual(7.5);
    const set = await page.evaluate(i => docsync.api.setPath(i, { set: [{ i: 0, x: 0.6, y: 0.9 }] }), big.ids[0]);
    expect(set.ok, set.error).toBe(true);
  });

  test('refused in words: not SVG, nothing to draw, a bad size', async ({ page }) => {
    await gotoEditor(page);
    expect((await imp(page, { svg: 'hello' })).error).toMatch(/SVG file/);
    expect((await imp(page, { svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>only words</text></svg>' })).error).toMatch(/nothing in this SVG draws.*1 text/);
    expect((await imp(page, { svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="5" height="5"/></svg>', w: -1 })).error).toMatch(/above 0/);
    expect((await imp(page, { svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="5"' })).ok).toBe(false);
  });
});
