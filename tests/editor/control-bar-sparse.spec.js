// The Control bar with a group selected (2026-12-08): four small cards — undo and flips, Position,
// align, the selection's actions — used to be strewn across the whole bar, and a card whose
// controls all sat in ONE of its two rows left them hugging the card's top or foot ("Position" at
// the bottom, the align buttons at the top). Pinned: such a card holds its controls across both
// rows, centred; a bar that few small cards fill gathers them in the middle (ctlSparse); a bar its
// cards do fill still spreads them (control-bar-two-rows.spec.js pins that side).
const { test, expect, gotoEditor, settled } = require('./fixtures/editor-test');

for (const w of [1000, 1600]) {
  test(`a group's cards sit centred in their rows and gather in the middle at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 800 });
    await gotoEditor(page);
    await page.evaluate(async () => {
      const ids = [];
      for (const [y, md] of [[1, 'one'], [2, 'two'], [3, 'three']])
        ids.push((await docsync.api.addTextBox({ page: 3, x: 1, y, w: 2, md })).id);
      await docsync.api.batch([{ verb: 'group', args: [ids] }]);
      docsync.api.select(ids);
    });
    await settled(page);
    const r = await page.evaluate(() => {
      const cols = $('ctl-cols'), bar = cols.getBoundingClientRect();
      const cards = [...cols.children].map(c => {
        const b = c.getBoundingClientRect();
        const kids = [...c.querySelectorAll(':scope > .ctl-cell:not([hidden]) > *')]
          .filter(k => k.getClientRects().length).map(k => k.getBoundingClientRect());
        const one = kids.length && [...c.children].filter(x => !x.hidden && x.children.length).length === 1;
        const mid = kids.length ? (Math.min(...kids.map(k => k.top)) + Math.max(...kids.map(k => k.bottom))) / 2 : null;
        return { one, off: one ? Math.abs(mid - (b.top + b.height / 2)) : 0, l: b.left, r: b.right };
      });
      return { sparse: cols.classList.contains('ctl-sparse'), cards,
               left: cards[0].l - bar.left, right: bar.right - cards[cards.length - 1].r };
    });
    expect(r.sparse).toBe(true);
    expect(r.cards.length).toBeGreaterThanOrEqual(3);
    for (const c of r.cards) expect(c.off).toBeLessThan(3);     // a one-row card is centred top to bottom
    expect(r.cards.some(c => c.one)).toBe(true);
    expect(Math.abs(r.left - r.right)).toBeLessThan(8);        // the cluster is centred in the bar
    for (let i = 1; i < r.cards.length; i++)                    // and the cards are close, not islands
      expect(r.cards[i].l - r.cards[i - 1].r).toBeLessThan(20);
  });
}
