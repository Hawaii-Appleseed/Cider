// Text on a path (INDESIGN_PARITY.md 74): words set along a path, an ellipse
// or a line, by the engine's SVG <textPath>.
const { sharedTest: test, expect, gotoEditor } = require('./fixtures/editor-test');

const api = (page, expr) => page.evaluate(`docsync.api.${expr}`);
const shape = (page, id) => page.evaluate(i => JSON.parse(JSON.stringify(shapeOf(i))), id);
const add = async (page, kind, extra = {}) => {
  const r = await page.evaluate(a => docsync.api.addShape({ page: 3, x: 1, y: 1, w: 3, h: 3, fill: 'none', stroke: '#333333', ...a }), { kind, ...extra });
  expect(r.ok, JSON.stringify(r)).toBe(true);
  return r.id;
};
const drawn = (page, id) => page.evaluate(i => {
  const g = $('out').contentDocument.querySelector(`[data-shape="${CSS.escape(i)}"]`);
  const tp = g && g.querySelector('textPath');
  if (!tp) return null;
  const t = g.querySelector('text');
  const line = g.ownerSVGElement.querySelector(tp.getAttribute('href').replace(/@/g, '\\@'));
  const b = t.getBBox(), o = g.querySelector('ellipse, path, line').getBBox();
  return { tag: g.tagName, words: tp.textContent, at: tp.getAttribute('startOffset'), anchor: t.getAttribute('text-anchor'),
           size: +t.getAttribute('font-size'), fill: t.getAttribute('fill'), d: line.getAttribute('d'),
           midY: b.y + b.height / 2, shapeMidY: o.y + o.height / 2, chars: t.getNumberOfChars(), w: b.width };
}, id);

test.describe('74 text on a path', () => {
  test('a circle carries words over its top; reversed, along its bottom; null takes them off', async ({ page }) => {
    await gotoEditor(page);
    const id = await add(page, 'ellipse');
    const r = await api(page, `textOnPath(${JSON.stringify(id)}, { text: 'TAX FAIRNESS COALITION', size: 24, color: '#0B5563' })`);
    expect(r.ok, r.error).toBe(true);
    let got = await drawn(page, id);
    expect(got.tag).toBe('g');
    expect(got.words).toBe('TAX FAIRNESS COALITION');
    expect(got.at).toBe('50%');
    expect(got.anchor).toBe('middle');
    expect(got.size).toBeCloseTo(24 / 96, 3);
    expect(got.fill).toBe('#0B5563');
    expect(got.chars).toBe(22);
    expect(got.midY).toBeLessThan(got.shapeMidY);            // over the top
    expect((await shape(page, id)).textPath).toEqual({ text: 'TAX FAIRNESS COALITION', size: 24, color: '#0B5563' });

    // A partial object changes only what it names.
    expect((await api(page, `textOnPath(${JSON.stringify(id)}, { reverse: true })`)).ok).toBe(true);
    got = await drawn(page, id);
    expect(got.words).toBe('TAX FAIRNESS COALITION');
    expect(got.midY).toBeGreaterThan(got.shapeMidY);         // along the bottom
    await page.evaluate(() => undo());
    expect((await shape(page, id)).textPath.reverse).toBeUndefined();

    expect((await api(page, `textOnPath(${JSON.stringify(id)}, null)`)).ok).toBe(true);
    expect(await drawn(page, id)).toBeNull();
    expect((await shape(page, id)).textPath).toBeUndefined();
  });

  test('a pen path and a line take words; the reading lists them', async ({ page }) => {
    await gotoEditor(page);
    const p = await page.evaluate(() => docsync.api.addPath({ page: 3, d: 'M0 100 C 60 0 220 0 288 100', x: 1, y: 1, stroke: '#333333' }));
    expect(p.ok, p.error).toBe(true);
    const id = p.results[0].id;
    expect((await api(page, `textOnPath(${JSON.stringify(id)}, { text: 'Fund our future', size: 20, align: 'start', at: 10, font: 'Lora', weight: 700, italic: true, tracking: 2, shift: 0.05 })`)).ok).toBe(true);
    const got = await drawn(page, id);
    expect(got.at).toBe('10%');
    expect(got.anchor).toBe('start');
    expect(got.w).toBeGreaterThan(1);
    const inv = await page.evaluate(async i => (await docsync.api.inventory()).pages.flatMap(q => q.elements).find(e => e.id === i), id);
    expect(inv.textPath.text).toBe('Fund our future');
    // The face the words ask for is fetched with the page.
    const link = await page.evaluate(() => [...$('out').contentDocument.querySelectorAll('link[href*="fonts.googleapis"]')].map(l => l.href).join(' '));
    expect(link).toContain('Lora');

    const ln = await add(page, 'line', { w: 3, h: 0 });
    expect((await api(page, `textOnPath(${JSON.stringify(ln)}, { text: 'along a rule' })`)).ok).toBe(true);
    expect((await drawn(page, ln)).d).toMatch(/^M1(\.0)? 1(\.0)?L4(\.0)? 1(\.0)?$/);
  });

  test('refused where it cannot be: a rectangle, a picture shape, bad values', async ({ page }) => {
    await gotoEditor(page);
    const rect = await add(page, 'rect');
    const no = await api(page, `textOnPath(${JSON.stringify(rect)}, { text: 'x' })`);
    expect(no.ok).toBe(false);
    expect(no.error).toMatch(/flatten/);
    const el = await add(page, 'ellipse');
    for (const bad of ['{ text: "" }', '{ text: "a", size: 6 }', '{ text: "a", at: 140 }', '{ text: "a", align: "left" }',
                       '{ text: "a", font: "Comic Sans" }', '{ text: "a", colour: "#000000" }', '{ size: 20 }'])
      expect((await api(page, `textOnPath(${JSON.stringify(el)}, ${bad})`)).ok, bad).toBe(false);
    expect((await shape(page, el)).textPath).toBeUndefined();
  });

  test('the shape still drags as one thing, words and all', async ({ page }) => {
    await gotoEditor(page);
    const id = await add(page, 'ellipse');
    await api(page, `textOnPath(${JSON.stringify(id)}, { text: 'ROUND AND ROUND', size: 22 })`);
    const before = await drawn(page, id);
    const m = await page.evaluate(i => docsync.api.batch([{ verb: 'nudge', args: [[i], 0, 1] }]), id);
    expect(m.ok, m.error).toBe(true);
    const after = await drawn(page, id);
    expect(after.midY - before.midY).toBeCloseTo(1, 1);
    // The right-click menu offers the words.
    const has = await page.evaluate(i => {
      const d = $('out').contentDocument;
      const n = d.querySelector(`[data-shape="${CSS.escape(i)}"]`);
      const r = n.getBoundingClientRect();
      n.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + 4, view: d.defaultView }));
      const rows = [...d.querySelectorAll('.ds-menu button, #ds-menu button')].map(b => b.textContent);
      return rows.some(t => /Text on the path/.test(t));
    }, id);
    expect(has).toBe(true);
  });
});
