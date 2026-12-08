// What made a routine card edit on the hub go wrong (2026-12-08, the
// conveyance-tax background card): setBoxText(id, '$8,000') wiped the box's
// '**[$2,000]{size=24 color=#1F2A44}**' look and said nothing; there was no
// way to change words INSIDE the runs; place() on a picture box ignored the
// asked height (the picture keeps its shape) without saying so, and audit()
// judged the box by that asked height, so the picture over the heading below
// it was no overlap; and setStyle's px sat beside setType's points unlabelled.
// Each test fails on the editor before the change. Local mode.
const { sharedTest: test, expect, gotoEditor } = require('./fixtures/editor-test');

const PIC = 'assets/signing.jpg';

test.describe('text box words keep their look', () => {
  test.beforeEach(async ({ page }) => { await gotoEditor(page); });

  test('plain new words keep a one-run style; keepStyle:false and mixed markup say what was dropped', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const big = '**[$2,000]{size=24 color=#1F2A44}**';
      const t = await docsync.api.addTextBox({ page: 3, x: 1, y: 1, w: 3, md: big });
      const kept = await docsync.api.setBoxText(t.id, '$8,000');
      const keptMd = boxOf(t.id).md;
      const plain = await docsync.api.setBoxText(t.id, '$9,000', { keepStyle: false });
      const plainMd = boxOf(t.id).md;
      // two runs: not one style end to end, so nothing is carried — but said
      await docsync.api.setBoxText(t.id, '[▲ 4%]{color=#2E7D32} [of homes]{size=9 color=#666666}');
      const mixed = await docsync.api.setBoxText(t.id, 'up 4% of homes');
      // a heading wrapper is carried too
      const h = await docsync.api.addTextBox({ page: 3, x: 1, y: 3, w: 3, md: '## Who pays' });
      await docsync.api.setBoxText(h.id, 'Who really pays');
      // words that carry their own markup are taken as written
      await docsync.api.setBoxText(t.id, big);
      const own = await docsync.api.setBoxText(t.id, '*$7,000*');
      return { kept, keptMd, plain, plainMd, mixed, head: boxOf(h.id).md, own, ownMd: boxOf(t.id).md };
    });
    expect(r.kept.ok).toBe(true);
    expect(r.keptMd).toBe('**[$8,000]{size=24 color=#1F2A44}**');
    expect(r.kept.style).toBe('kept');
    expect(r.plainMd).toBe('$9,000');
    expect(r.plain.style).toBe('dropped');
    expect(r.plain.style_dropped).toEqual(expect.arrayContaining(['{size=24 color=#1F2A44}', 'bold']));
    expect(r.plain.was).toBe('**[$8,000]{size=24 color=#1F2A44}**');
    expect(r.mixed.style).toBe('dropped');
    expect(r.mixed.style_dropped).toEqual(['{color=#2E7D32}', '{size=9 color=#666666}']);
    expect(r.head).toBe('## Who really pays');
    expect(r.ownMd).toBe('*$7,000*');
    expect(r.own.style).toBe('dropped');
  });

  test('replaceText changes words inside the runs, refuses a miss or an ambiguous find', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const t = await docsync.api.addTextBox({ page: 3, x: 1, y: 1, w: 3,
        md: '**[$2,000]{size=24 color=#1F2A44}** [up from $2,000 in 2020]{size=9}' });
      const twice = await docsync.api.replaceText(t.id, '$2,000', '$8,000');
      const one = await docsync.api.replaceText(t.id, '**[$2,000]', '**[$8,000]');
      const miss = await docsync.api.replaceText(t.id, '$5,000', 'x');
      const u = await docsync.api.addTextBox({ page: 3, x: 1, y: 3, w: 3, md: 'a [b]{size=9} a' });
      const all = await docsync.api.replaceText(u.id, 'a', 'c', { all: true });
      const allMd = boxOf(u.id).md;
      const slot = await docsync.api.replaceText('whopays.p1', 'a', 'b');
      // in a batch, as the hub's arrange_report sends it
      const b = await docsync.api.batch([{ verb: 'replaceText', args: [t.id, '$8,000', '$9,000'] }]);
      return { twice, one, miss, all, allMd, slot, b, md: boxOf(t.id).md };
    });
    expect(r.twice.ok).toBe(false);
    expect(r.twice.error).toMatch(/2 times/);
    expect(r.one.ok).toBe(true);
    expect(r.one.md).toBe('**[$8,000]{size=24 color=#1F2A44}** [up from $2,000 in 2020]{size=9}');
    expect(r.miss.ok).toBe(false);
    expect(r.miss.error).toContain('its markdown is: **[$8,000]');
    expect(r.all.ok).toBe(true);
    expect(r.all.replaced).toBe(2);
    expect(r.allMd).toBe('c [b]{size=9} c');
    expect(r.slot.ok).toBe(false);
    expect(r.b.ok).toBe(true);
    expect(r.b.results[0].replaced).toBe(1);
    expect(r.md).toBe('**[$9,000]{size=24 color=#1F2A44}** [up from $2,000 in 2020]{size=9}');
  });
});

test.describe('a picture box placed at a height it cannot take', () => {
  test.beforeEach(async ({ page }) => { await gotoEditor(page); });

  test('place() says the size was adjusted, and audit() sees the picture over the text below', async ({ page }) => {
    const pic = (await page.evaluate(src => docsync.api.addTextBox(
      { page: 3, x: 1, y: 1, w: 3, md: `![The bill signing](${src})` }), PIC)).id;
    await page.waitForFunction(i => {
      const im = $('out').contentDocument.querySelector(`[data-el="${i}"] img`);
      return im && im.complete && im.naturalWidth > 0;
    }, pic);
    const r = await page.evaluate(async i => {
      const p = await docsync.api.place(i, { w: 2.72, h: 0.77 });
      const head = await docsync.api.addTextBox({ page: 3, x: 1, y: 1.0 + 0.77 + 0.05, w: 3, md: '## A heading below' });
      const issues = docsync.api.audit().issues.filter(x => x.kind === 'overlap'
        && x.ids.includes(i) && x.ids.includes(head.id));
      return { p, issues };
    }, pic);
    expect(r.p.ok).toBe(true);
    expect(r.p.box.h).toBeGreaterThan(0.9);                 // the picture kept its shape
    expect(r.p.size_adjusted).toBeTruthy();
    expect(r.p.size_adjusted.asked).toEqual({ w: 2.72, h: 0.77 });
    expect(r.p.size_adjusted.w_for_asked_h).toBeLessThan(2.72);
    expect(r.p.size_adjusted.note).toMatch(/keeps its shape/);
    expect(r.issues.length).toBe(1);
  });

  test('a size the page gives exactly carries no note', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const t = await docsync.api.addTextBox({ page: 3, x: 1, y: 1, w: 3, md: 'short' });
      return docsync.api.place(t.id, { w: 2.5, h: 1.5 });
    });
    expect(r.ok).toBe(true);
    expect(r.size_adjusted).toBeUndefined();
  });
});

test.describe('units in the answer', () => {
  test.beforeEach(async ({ page }) => { await gotoEditor(page); });

  test('setStyle with a size says px and the points it makes', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const t = await docsync.api.addTextBox({ page: 3, x: 1, y: 1, w: 3, md: 'hello' });
      const a = await docsync.api.setStyle(t.id, { size: 24 });
      const b = await docsync.api.setStyle(t.id, { color: '#222222' });
      return { a, b };
    });
    expect(r.a.units).toMatch(/size 24px = 18pt/);
    expect(r.b.units).toBeUndefined();
  });
});
