// Words in a group take as few clicks as words anywhere else (Devin,
// 2026-12-10, on the conveyance tax game's Background card: "there's friction
// trying to edit some of the text boxes ... i have to click a lot"). Each
// "Each round" step there is a number badge grouped with its words, and the
// headings sit in groups with their band. A click selected the group, a
// second only drilled in to the piece, a third typed; a double-click stopped
// at the drill-in too. And from words being typed in one box, a click on a
// grouped box only selected its group. Local mode.
const { sharedTest: test, expect, gotoEditor } = require('./fixtures/editor-test');

const BADGE = 'demo.step.badge';
const STEP = 'text.demo.step';
const OTHER = 'text.demo.other';

async function seed(page) {
  await page.evaluate(async () => {
    layout.shapes = layout.shapes || [];
    layout.boxes = layout.boxes || [];
    layout.shapes.push({ id: 'demo.step.badge', page: 8, kind: 'ellipse',
      x: 1.0, y: 7.2, w: 0.45, h: 0.45, fill: '#1F2A44', z: 60 });
    layout.boxes.push({ id: 'demo.step', page: 8, x: 1.6, y: 7.2, w: 2.6,
      md: 'Huddles, picks the card that answers.', style: { size: 12 } });
    layout.boxes.push({ id: 'demo.other', page: 8, x: 4.6, y: 7.2, w: 2.6,
      md: 'Chooses a card and makes the argument.', style: { size: 12 } });
    layout.groups = [['demo.step.badge', 'text.demo.step']];
    await render();
  });
  // render() has a trailing rerun that can clear a selection made right
  // after it (see groups.spec.js): wait it out.
  await page.waitForFunction(() => {
    const d = document.getElementById('out').contentDocument;
    return d && d.querySelector('[data-el="text.demo.other"]')
      && !document.getElementById('stat').textContent.includes('rendering');
  });
  await page.waitForTimeout(700);
  await page.frameLocator('#out').locator(`[data-el="${STEP}"]`).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
}

// A point on the words, not the box's padding.
async function wordsAt(page, id) {
  const b = await page.frameLocator('#out').locator(`[data-el="${id}"]`).boundingBox();
  return { x: b.x + Math.min(40, b.width / 3), y: b.y + Math.min(10, b.height / 2) };
}

const state = page => page.evaluate(() => ({
  editing: !!editing,
  sel: [...selIds].sort(),
}));

test.describe('words in a group', () => {
  test.beforeEach(async ({ page }) => {
    await gotoEditor(page);
    await seed(page);
  });

  test('the second click types, and the piece keeps its resize handles', async ({ page }) => {
    const p = await wordsAt(page, STEP);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(300);
    // the first click is still the group's: it moves as one
    expect(await state(page)).toEqual({ editing: false, sel: [BADGE, STEP].sort() });
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(300);
    expect(await state(page)).toEqual({ editing: true, sel: [STEP] });
    const frame = page.frameLocator('#out');
    await expect(frame.locator('.ds-handles')).toHaveCount(1);
    await expect(frame.locator('.ds-handles .ds-h-e')).toHaveCount(1);
  });

  test('a double-click types straight away', async ({ page }) => {
    const p = await wordsAt(page, STEP);
    await page.mouse.dblclick(p.x, p.y);
    await page.waitForTimeout(400);
    expect(await state(page)).toEqual({ editing: true, sel: [STEP] });
  });

  test('from open words, one click on a grouped box types in it', async ({ page }) => {
    const o = await wordsAt(page, OTHER);
    await page.mouse.click(o.x, o.y);
    await page.waitForTimeout(400);
    expect(await state(page)).toEqual({ editing: true, sel: [OTHER] });
    const p = await wordsAt(page, STEP);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(900);
    expect(await state(page)).toEqual({ editing: true, sel: [STEP] });
  });

  test('from open words, a click on the badge still takes the whole group', async ({ page }) => {
    const o = await wordsAt(page, OTHER);
    await page.mouse.click(o.x, o.y);
    await page.waitForTimeout(400);
    const b = await page.frameLocator('#out').locator(`[data-shape="${BADGE}"], [data-el="${BADGE}"]`)
      .first().boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(900);
    expect(await state(page)).toEqual({ editing: false, sel: [BADGE, STEP].sort() });
  });

  test('a drag on grouped words, from open words, moves the whole group', async ({ page }) => {
    const o = await wordsAt(page, OTHER);
    await page.mouse.click(o.x, o.y);
    await page.waitForTimeout(400);
    const p = await wordsAt(page, STEP);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.waitForTimeout(500);              // the press waits out the commit's render
    await page.mouse.move(p.x + 50, p.y + 35, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const moved = await page.evaluate(() => ({
      badge: layout.shapes.find(s => s.id === 'demo.step.badge').x,
      step: layout.boxes.find(b => b.id === 'demo.step').x,
    }));
    expect(moved.badge).toBeGreaterThan(1.0);
    expect(moved.step).toBeGreaterThan(1.6);
  });
});
