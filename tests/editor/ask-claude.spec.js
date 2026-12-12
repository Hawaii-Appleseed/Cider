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

/** Send the popover with a starter (or typed words) and return what left. */
async function send(page, { starter, typed }) {
  const dlg = page.locator('dialog.ask-claude');
  await expect(dlg).toBeVisible();
  if (starter) await dlg.locator('.ask-starters button', { hasText: starter }).click();
  if (typed) await dlg.locator('.ask-q').fill(typed);
  await dlg.locator('button', { hasText: 'Open in Claude' }).click();
  await expect(dlg).toHaveCount(0);
  const got = await page.evaluate(() => ({ opened: window.__opened, clip: window.__clip }));
  expect(got.opened).toHaveLength(1);
  const u = new URL(got.opened[0]);
  expect(u.origin + u.pathname).toBe('https://claude.ai/new');
  const prompt = u.searchParams.get('q');
  expect(got.clip).toBe(prompt);           // the clipboard holds the same request
  return prompt;
}

/** None of the report's words may ride along. The report's NAME is in the
 *  prompt on purpose, so it is taken out before looking. */
async function expectNoLeak(page, prompt, extra = []) {
  const name = await page.evaluate(() => askReport().name);
  const p = prompt.split(name).join('');
  for (const w of [...await reportWords(page), ...extra]) expect(p, `leaked: ${w.slice(0, 60)}`).not.toContain(w);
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
      chart: { type: 'bar', labels: ['FY25', 'FY26'], series: [{ name: 'General fund', data: [9.8, 10.5] }] } })).id);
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
    const prompt = await send(page, { starter: 'Try a different chart type' });
    expect(prompt).toContain('the chart with element id `' + id + '`');
    expect(prompt).toContain('Where: page 3,');
    await expectNoLeak(page, prompt, ['General fund']);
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
    const prompt = await send(page, { typed: 'Tighten this page' });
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

  test('on the hub: a viewer is told to suggest, an editor to edit', async ({ page }) => {
    const [viewer, editor] = await page.evaluate(() => {
      const t = { kind: 'text', el: 'text.b1', slot: null, page: 2, count: 1 };
      return ['viewer', 'editor'].map(role => askPrompt('Make this plainer', t, { id: 'tax-brief', name: 'Tax brief', hub: true, role }));
    });
    expect(viewer).toContain('hub report id: `tax-brief`');
    expect(viewer).toContain('suggest_edit');
    expect(viewer).not.toContain('edit_report for the words');
    expect(editor).toContain('edit_report for the words');
    expect(editor).not.toContain('suggest_edit');
    expect(editor).toContain('read_report on `tax-brief`');
  });
});
