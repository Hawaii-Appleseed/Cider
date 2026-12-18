// Hand this to Claude (2026-12-11): "Ask Claude…" on the object menu, the text
// menu and the Insert palette writes a prompt naming the report, the page and
// the element id or slot key, and opens claude.ai with it (and copies it).
// The prompt travels in a URL, so it must carry ids and the request ONLY —
// never the report's words. docsync/editor/parts/ask-claude.js.
const { test, expect, gotoEditor, settled } = require('./fixtures/editor-test');

const frame = page => page.frameLocator('#out');

// window.open and the clipboard are the two ways out; catch both.
const catchHandOff = page => page.evaluate(() => {
  window.__opened = []; window.__clip = null;
  window.open = (u) => { window.__opened.push(String(u)); return null; };
  window.__realAskOpen = window.__realAskOpen || askOpen;
  window.askOpen = (u) => { window.__opened.push(String(u)); };
  try {
    Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: async t => { window.__clip = t; } } });
  } catch (e) { navigator.clipboard.writeText = async t => { window.__clip = t; }; }
});

/** Every run of the report's own words (slots and text boxes), at least 12
 *  characters, for the leak check. */
const reportWords = page => page.evaluate(() => {
  const d = document.getElementById('out').contentDocument;
  const out = new Set();
  d.querySelectorAll('[data-slot], [data-el^="text."]').forEach(n => {
    const t = (n.textContent || '').replace(/\s+/g, ' ').trim();
    if (t.length >= 12) out.add(t);
    t.split(/(?<=[.!?])\s+/).forEach(s => { if (s.length >= 12) out.add(s); });
  });
  return [...out];
});

/** Send the popover with a starter (or typed words) and return what left.
 *  `via`: which button — the Claude app (the default, first time) or claude.ai. */
async function send(page, { starter, typed, via = 'app' }) {
  const dlg = page.locator('dialog.ask-claude');
  await expect(dlg).toBeVisible();
  if (starter) await dlg.locator('.ask-starters button', { hasText: starter }).click();
  if (typed) await dlg.locator('.ask-q').fill(typed);
  await dlg.locator(`button.ask-go[data-via="${via}"]`).click();
  await expect(dlg).toHaveCount(0);
  const got = await page.evaluate(() => ({ opened: window.__opened, clip: window.__clip }));
  expect(got.opened).toHaveLength(1);
  const u = new URL(got.opened[0]);
  expect(u.protocol + '//' + u.host + u.pathname).toBe(via === 'app' ? 'claude://claude.ai/new' : 'https://claude.ai/new');
  // claude.ai sends a `?q=` message as it loads, so the web route carries
  // nothing: the person pastes the request from the clipboard.
  if (via === 'web') { expect(u.search).toBe(''); return got.clip; }
  const prompt = u.searchParams.get('q');
  expect(prompt.length).toBeLessThan(14000);   // the app truncates past about this
  expect(got.clip).toBe(prompt);           // the clipboard holds the same request
  return prompt;
}

/** Every label a drawn element shows (a chart's categories, series, axis
 *  figures), however short: the 12-character runs above never see them. */
const drawnLabels = (page, id) => page.evaluate(id => {
  const d = document.getElementById('out').contentDocument;
  const n = d.querySelector(`[data-shape="${id}"], [data-el="${id}"]`);
  return [...new Set([...n.querySelectorAll('text')].map(t => t.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean))];
}, id);

/** None of the report's words may ride along. The report's NAME is in the
 *  prompt on purpose, so it is taken out before looking. `labels` are matched
 *  as whole words, so a short one (`9.8`) is not found by chance inside an id
 *  or the link. */
async function expectNoLeak(page, prompt, extra = [], labels = []) {
  const name = await page.evaluate(() => askReport().name);
  const p = prompt.split(name).join('');
  for (const w of [...await reportWords(page), ...extra]) expect(p, `leaked: ${w.slice(0, 60)}`).not.toContain(w);
  const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const w of labels) expect(p, `leaked a label: ${w}`).not.toMatch(new RegExp(`(^|[^\\w.])${esc(w)}(?![\\w.])`));
}

test.describe('Ask Claude', () => {
  test.beforeEach(async ({ page }) => { await gotoEditor(page); await catchHandOff(page); });

  test('a text box: the object menu names its element id, and none of its words', async ({ page }) => {
    const words = 'Seventeen percent of households spent more than half their income on rent.';
    const id = await page.evaluate(async md => (await docsync.api.addTextBox({ page: 3, x: 1, y: 1, w: 4, md })).id, words);
    await settled(page);
    await page.evaluate(() => docsync.api.select(null));
    const box = frame(page).locator(`[data-el="${id}"]`);
    await box.scrollIntoViewIfNeeded();
    await box.click({ button: 'right' });
    const row = frame(page).locator('.ds-menu button', { hasText: 'Ask Claude…' });
    await expect(row).toHaveCount(1);
    await row.click();
    // Starters that fit words, and no raw id on screen.
    const dlg = page.locator('dialog.ask-claude');
    await expect(dlg.locator('.ask-starters button', { hasText: 'Shorten this to fit' })).toHaveCount(1);
    await expect(dlg.locator('.ask-starters button', { hasText: 'Check the numbers against the fact ledger' })).toHaveCount(1);
    expect(await dlg.innerText()).not.toContain(id);
    await expect(dlg).toContainText('staff hub only');       // local mode says so
    const prompt = await send(page, { starter: 'Shorten this to fit' });
    expect(prompt).toContain('`' + id + '`');
    expect(prompt).toContain('Where: page 3, the text box');
    expect(prompt).toContain('My request: Shorten this to fit');
    expect(prompt).toContain('local project id');
    expect(prompt).toMatch(/Open it: http\S+edit\.html\?project=[^&\s]+&el=/);
    await expectNoLeak(page, prompt, [words, 'Seventeen percent']);
  });

  test('a chart: chart starters, and the prompt names the chart', async ({ page }) => {
    const id = await page.evaluate(async () => (await docsync.api.addChart({ page: 3, x: 1, y: 5, w: 6, h: 3,
      chart: { type: 'bar', labels: ['Kūpuna care', 'Keiki meals'], series: [{ name: 'General fund', data: [9.8, 10.5] }] } })).id);
    await settled(page);
    await page.evaluate(() => docsync.api.select(null));
    const el = frame(page).locator(`[data-shape="${id}"], [data-el="${id}"]`).first();
    await el.scrollIntoViewIfNeeded();
    await el.click({ button: 'right' });
    await frame(page).locator('.ds-menu button', { hasText: 'Ask Claude…' }).click();
    const dlg = page.locator('dialog.ask-claude');
    await expect(dlg.locator('.dsdlg-title')).toHaveText('Ask Claude about this chart');
    await expect(dlg.locator('.ask-starters button', { hasText: 'Try a different chart type' })).toHaveCount(1);
    await expect(dlg.locator('.ask-starters button', { hasText: 'Write a description for screen readers' })).toHaveCount(1);
    // four buttons, each label on one line, all in one row (they wrapped at 460px)
    const boxes = await dlg.locator('.dsdlg-btns button').evaluateAll(bs => bs.map(b => {
      const cs = getComputedStyle(b), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25;
      return { top: Math.round(b.getBoundingClientRect().top),
        lines: Math.round((b.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / lh) };
    }));
    expect(boxes).toHaveLength(4);
    expect(new Set(boxes.map(b => b.top)).size).toBe(1);
    expect(boxes.every(b => b.lines <= 1), JSON.stringify(boxes)).toBe(true);
    const prompt = await send(page, { starter: 'Try a different chart type' });
    expect(prompt).toContain('the chart with element id `' + id + '`');
    expect(prompt).toContain('Where: page 3,');
    const labels = await drawnLabels(page, id);
    expect(labels).toEqual(expect.arrayContaining(['Kūpuna care', 'Keiki meals']));   // the check sees the chart
    await expectNoLeak(page, prompt, [], labels);
  });

  test('nothing selected: the palette row asks about the page in view', async ({ page }) => {
    await page.evaluate(() => docsync.api.select(null));
    await page.evaluate(() => openPalette());
    await page.locator('#pal-q').fill('ask claude');
    await expect(page.locator('.pal-row').first()).toContainText('Ask Claude…');
    await page.locator('#pal-q').press('Enter');
    const dlg = page.locator('dialog.ask-claude');
    await expect(dlg.locator('.dsdlg-title')).toHaveText('Ask Claude about this page');
    await expect(dlg.locator('.ask-starters button', { hasText: 'Check this page' })).toHaveCount(1);
    await expect(dlg.locator('.ask-starters button', { hasText: 'Tighten this page' })).toHaveCount(1);
    await expect(page.locator('dialog.ask-claude .ask-how')).toContainText('paste it');
    const prompt = await send(page, { typed: 'Tighten this page', via: 'web' });
    // The route used last comes first next time: Enter now goes to claude.ai.
    await page.evaluate(() => { window.__opened = []; askClaude(); });
    const again = page.locator('dialog.ask-claude');
    await expect(again.locator('button.dsdlg-ok')).toHaveAttribute('data-via', 'web');
    await again.locator('button.dsdlg-cancel').click();
    const pg = await page.evaluate(() => visiblePageId());
    expect(prompt).toContain(`Where: page ${pg}, the page as a whole`);
    expect(prompt).not.toMatch(/[?&](slot|el)=/);
    await expectNoLeak(page, prompt);
  });

  test('words open in a field: the text menu names the slot key', async ({ page }) => {
    const p = frame(page).locator('[data-slot="basics.p1"]').first();
    await p.scrollIntoViewIfNeeded();
    await p.dblclick();
    await expect(frame(page).locator('.ds-edit')).toHaveCount(1);
    await frame(page).locator('.ds-edit').click({ button: 'right' });
    await frame(page).locator('.ds-menu button', { hasText: 'Ask Claude…' }).click();
    const prompt = await send(page, { starter: 'Make this plainer' });
    expect(prompt).toContain('the text with slot key `basics.p1`');
    expect(prompt).toContain('&slot=basics.p1');
    await expectNoLeak(page, prompt);
  });

  // The prompt's "Open it" link is how the person (or Claude) gets back to the
  // thing: opening it must land on that element, selected — for a slot, a
  // chart and a shape the report already has.
  test('the prompt’s link opens the editor with that element selected', async ({ page }) => {
    const cases = await page.evaluate(() => {
      const d = document.getElementById('out').contentDocument;
      const rep = askReport();
      const pick = (kind, t) => ({ kind, t, link: askLink(rep, t), prompt: askPrompt('Check this', t, rep) });
      const out = [pick('slot', askTarget({ host: d.querySelector('[data-slot="basics.p1"]') }))];
      for (const n of d.querySelectorAll('[data-el], [data-shape]')) {
        const id = n.getAttribute('data-shape') || n.getAttribute('data-el');
        const t = askTarget({ id });
        if (!t.slot && ['chart', 'shape'].includes(t.kind) && !out.some(c => c.kind === t.kind)) out.push(pick(t.kind, t));
      }
      return out;
    });
    expect(cases.map(c => c.kind).sort()).toEqual(['chart', 'shape', 'slot']);
    for (const c of cases) {
      expect(c.prompt).toContain('Open it: ' + c.link);
      const u = new URL(c.link);
      await gotoEditor(page, u.search);
      await expect.poll(() => page.evaluate(() => [...selIds]), { message: `${c.kind} ${u.search}` })
        .toEqual([c.t.el || c.t.slot]);
      // and it is in view: the person lands on it, not on the cover
      await expect.poll(() => page.evaluate(id => {
        const out = document.getElementById('out'), d = out.contentDocument;
        const n = d.querySelector(`[data-el="${id}"], [data-shape="${id}"]`);
        const r = n.getBoundingClientRect(), h = d.defaultView.innerHeight;
        return r.bottom > 0 && r.top < h;
      }, c.t.el || c.t.slot), { message: `${c.kind} in view`, timeout: 8000 }).toBe(true);
      await settled(page);   // and still there once the editor has settled
      expect(await page.evaluate(() => { const w = document.getElementById('out').contentWindow; return w.scrollY; })).toBeGreaterThan(0);
      // and the link is used once: a later render does not drag the selection back
      expect(await page.evaluate(() => [hubSlotLink, hubElLink])).toEqual([null, null]);
    }
  });

  // The real claude:// hand-off (no stub): the link goes through an anchor,
  // and the editor must stay where it is, whether or not an app answers.
  test('the Claude app link leaves the editor where it was', async ({ page }) => {
    await page.evaluate(() => { window.askOpen = window.__realAskOpen; window.__clicked = [];
      document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a'); if (a) window.__clicked.push(a.href); }, true); });
    const before = page.url();
    await page.evaluate(() => { askClaude(); });
    const dlg = page.locator('dialog.ask-claude');
    await dlg.locator('.ask-starters button').first().click();
    await dlg.locator('button.ask-go[data-via="app"]').click();
    await expect(dlg).toHaveCount(0);
    const clicked = await page.evaluate(() => window.__clicked);
    expect(clicked).toHaveLength(1);
    expect(clicked[0]).toMatch(/^claude:\/\/claude\.ai\/new\?q=/);
    expect(page.url()).toBe(before);
    expect(await page.evaluate(() => !!document.getElementById('out').contentDocument.querySelector('section.page'))).toBe(true);
    await expect(page.locator('#stat')).toContainText('opening the Claude app');
  });

  test('on the hub: a viewer is told to suggest, an editor to edit', async ({ page }) => {
    const [viewer, editor] = await page.evaluate(() => {
      const t = { kind: 'text', el: 'text.b1', slot: null, page: 2, count: 1 };
      return ['viewer', 'editor'].map(role => askPrompt('Make this plainer', t, { id: 'tax-brief', name: 'Tax brief', hub: true, role }));
    });
    expect(viewer).toContain('hub report id: `tax-brief`');
    // a text box is out of suggest_edit's reach: the viewer comments on it
    expect(viewer).toContain('comment_report (action start, on `text.b1`)');
    expect(viewer).not.toContain('edit_report for the words');
    const slotViewer = await page.evaluate(() => askPrompt('Make this plainer',
      { kind: 'text', el: 'para.s.p1', slot: 's.p1', page: 2, count: 1 }, { id: 'tax-brief', name: 'Tax brief', hub: true, role: 'viewer' }));
    expect(slotViewer).toContain('suggest_edit on `s.p1`');
    expect(editor).toContain('edit_report for the words');
    expect(editor).not.toContain('suggest_edit');
    expect(editor).toContain('read_report on `tax-brief`');
  });
});
