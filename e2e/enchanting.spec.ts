import { test, expect, type Page } from '@playwright/test';
import { enterRoom, hasHorizontalOverflow, smallTouchTargets, state, trackProblems, WIDTHS } from './helpers';

const panel = (page: Page) => page.locator('#guide-panel');

async function expectPanelOpen(page: Page) {
  await expect(panel(page)).toHaveAttribute('data-state', 'open', { timeout: 5_000 });
  await expect(page.getByRole('dialog', { name: 'Enchanting guide' })).toBeVisible();
  await expect(page.locator('#guide-title')).toBeFocused();
  await expect(page.locator('#open-guide')).toHaveAttribute('aria-expanded', 'true');
}

async function expectPanelClosed(page: Page) {
  await expect(panel(page)).toHaveAttribute('data-state', 'closed');
  await expect(page.getByRole('dialog', { name: 'Enchanting guide' })).toBeHidden();
  expect(await panel(page).evaluate((el) => (el as HTMLElement).inert)).toBe(true);
  await expect(page.locator('#open-guide')).toHaveAttribute('aria-expanded', 'false');
}

/** Holds a key until the player is next to the table. */
async function walkToTable(page: Page) {
  await page.keyboard.down('d');
  await expect.poll(async () => (await state(page)).near, { timeout: 12_000, intervals: [100] }).toBe(true);
  await page.keyboard.up('d');
}

test.describe('enchanting table', () => {
  test('near the table: prompt, glow, announcement; E opens the guide with book and glyphs; Esc closes', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    const problems = trackProblems(page);
    await enterRoom(page);
    expect((await state(page)).glyphTextures).toBe(26);

    await walkToTable(page);
    const prompt = page.locator('#interact-prompt');
    await expect(prompt).toBeVisible();
    await expect(prompt.locator('.prompt-keys')).toHaveText('Press E to use');
    await expect(page.getByRole('button', { name: 'Press E to use' })).toBeVisible(); // visible text = name
    await expect(page.locator('#announcer')).toContainText('Enchanting table nearby');
    let s = await state(page);
    expect(s.glowAlpha).toBeGreaterThan(0);
    expect(s.glowPulsing).toBe(true);
    await page.screenshot({ path: 'test-results/screenshots/table-near.png' });

    await page.keyboard.press('e');
    await expect.poll(async () => (await state(page)).glyphsEmitted).toBeGreaterThan(0);
    await page.screenshot({ path: 'test-results/screenshots/table-opening.png' });
    await expectPanelOpen(page);
    s = await state(page);
    expect(s.tableState).toBe('open');
    expect(s.soundsPlayed).toEqual(expect.arrayContaining(['enchant', 'book-open']));
    expect(s.bookFrame).toBe(2);
    await expect(prompt).toBeHidden();
    await expect(panel(page).getByRole('heading', { level: 3 })).toHaveCount(4);
    await expect(panel(page)).toContainText('Placeholder.');
    await page.screenshot({ path: 'test-results/screenshots/table-open.png' });

    await page.keyboard.press('Escape');
    await expectPanelClosed(page);
    await expect(page.locator('#hud-title')).toBeFocused();
    await expect.poll(async () => (await state(page)).bookFrame).toBe(0);
    expect((await state(page)).tableState).toBe('idle');
    expect((await state(page)).soundsPlayed.at(-1)).toBe('book-close');
    expect(problems).toEqual([]);
  });

  test('keyboard only: Tab to the guide button, open from anywhere, focus returns on close', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterRoom(page);
    await page.keyboard.press('Tab');
    const button = page.getByRole('button', { name: 'Enchanting guide' });
    await expect(button).toBeFocused();
    expect((await state(page)).near).toBe(false);

    await page.keyboard.press('Enter');
    await expectPanelOpen(page);

    // Focus is inside the panel: walking keys must not move the player.
    const x = (await state(page)).playerX;
    await page.keyboard.down('d');
    await page.waitForTimeout(300);
    await page.keyboard.up('d');
    expect((await state(page)).playerX).toBe(x);

    // Tab reaches the close button, Enter closes, focus goes back to the guide button.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Close the enchanting guide' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expectPanelClosed(page);
    await expect(button).toBeFocused();
  });

  test('walking away closes the guide', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterRoom(page);
    await page.getByRole('button', { name: 'Enchanting guide' }).click();
    await expectPanelOpen(page);

    await page.locator('#hud-title').focus(); // focus back in the room
    await page.keyboard.down('a');
    await expectPanelClosed(page);
    await page.keyboard.up('a');
    expect((await state(page)).tableState).toBe('idle');
  });

  test('reduced motion: no glyphs, no pulse, panel appears without sliding', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enterRoom(page);
    await page.getByRole('button', { name: 'Enchanting guide' }).click();
    await expectPanelOpen(page);
    const s = await state(page);
    expect(s.glyphsEmitted).toBe(0);
    expect(s.glowPulsing).toBe(false);
    expect(s.bookFrame).toBe(2);
    const durations = await panel(page).evaluate((el) => getComputedStyle(el).transitionDuration.split(', '));
    expect(durations.every((d) => d === '0s')).toBe(true);
  });

  test('panel layout at several widths', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'widths are set explicitly on desktop');
    await enterRoom(page);
    await page.getByRole('button', { name: 'Enchanting guide' }).click();
    await expectPanelOpen(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(400);
      expect(await hasHorizontalOverflow(page), `h-scroll at ${width}px`).toBe(false);
      const box = (await panel(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(await smallTouchTargets(page, '#guide-panel'), `small targets at ${width}px`).toEqual([]);
      await page.screenshot({ path: `test-results/screenshots/guide-${width}.png` });
    }
  });

  test('touch: walk to the table, tap the prompt, panel stays above the walk buttons', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await enterRoom(page);
    const right = page.getByRole('button', { name: 'Walk right' });
    await right.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    await expect.poll(async () => (await state(page)).near, { timeout: 12_000, intervals: [100] }).toBe(true);
    await right.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true });

    const prompt = page.locator('#interact-prompt');
    await expect(prompt).toContainText('Tap to use');
    const promptBox = (await prompt.boundingBox())!;
    expect(promptBox.width).toBeGreaterThanOrEqual(44);
    expect(promptBox.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: 'test-results/screenshots/table-near-mobile.png' });

    await prompt.tap();
    await expect(panel(page)).toHaveAttribute('data-state', 'open', { timeout: 5_000 });
    await page.waitForTimeout(400);
    const panelBox = (await panel(page).boundingBox())!;
    const buttonBox = (await right.boundingBox())!;
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(buttonBox.y);
    await page.screenshot({ path: 'test-results/screenshots/guide-mobile.png' });

    // Walking away with the touch buttons closes the guide.
    const left = page.getByRole('button', { name: 'Walk left' });
    await left.dispatchEvent('pointerdown', { pointerId: 2, pointerType: 'touch', isPrimary: true });
    await expect(panel(page)).toHaveAttribute('data-state', 'closed', { timeout: 5_000 });
    await left.dispatchEvent('pointerup', { pointerId: 2, pointerType: 'touch', isPrimary: true });
  });
});
