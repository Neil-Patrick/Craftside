import { test, expect, type Page } from '@playwright/test';
import { enterWorld, hasHorizontalOverflow, islandState, openIsland, smallTouchTargets, state, teleport, trackProblems } from './helpers';

// The enchanting table's guide on the island: the Enchant button near the table (and E), the modal dialog
// over the blurred island, and results that follow the item, the bookshelves and the level.

/** A spot by the enchanting table (see island.spec.ts). */
const BY_THE_TABLE = [0.83, 4, -3.63] as const;
const GAME_TIME = { timeout: 30_000 };

const dialog = (page: Page) => page.locator('#enchanting');
const enchant = (page: Page) => page.locator('#enchant-open');
const scrollArrow = (page: Page) => dialog(page).locator('.book-scroll');
/** Picks an item or material: its card (the radio itself is invisible; the card shows it). */
const choose = (page: Page, name: string) =>
  dialog(page).locator('.enchant-choice').filter({ has: page.getByRole('radio', { name, exact: true }) }).click();

async function toTheTable(page: Page): Promise<void> {
  await enterWorld(page);
  await openIsland(page);
  await expect(enchant(page)).toBeHidden(); // arrives at the portal, away from the table
  await teleport(page, ...BY_THE_TABLE);
  await expect(enchant(page)).toBeVisible(GAME_TIME);
}

test.describe('enchanting table', () => {
  test.setTimeout(120_000); // loads the 3D island (software WebGL in tests)

  test('E opens the guide; it shows what an item can get; Esc closes only the guide', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    test.setTimeout(240_000); // the island, then many steps; slow when other WebGL tests run alongside
    const problems = trackProblems(page);
    await toTheTable(page);
    await page.screenshot({ path: 'test-results/screenshots/enchanting-button.png' });

    await page.keyboard.press('e');
    await expect(dialog(page)).toBeVisible();
    await expect(page.locator('#enchanting-title')).toBeFocused();
    // Defaults: a diamond pickaxe, 15 bookshelves, level 30.
    await expect(page.getByRole('radio', { name: 'Pickaxe' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Diamond' })).toBeChecked();
    const available = dialog(page).locator('.enchant-available');
    await expect(available).toContainText('Efficiency IV');
    await expect(available).toContainText('V by Anvil only');
    await page.screenshot({ path: `test-results/screenshots/enchanting-${testInfo.project.name}.png` });

    // A gold sword can get Sharpness V from the table; a diamond one cannot.
    await choose(page, 'Sword');
    await expect(available).toContainText('Sharpness IV');
    await choose(page, 'Gold');
    await expect(available).toContainText('Sharpness V');
    await expect(available).toContainText('Sweeping Edge III');

    // A low level: the bottom offer needs level 30; at 0 shelves and level 0 nothing is possible.
    await page.getByLabel('Your Level').fill('20');
    await expect(dialog(page).locator('.enchant-offer').nth(2)).toContainText('Needs Level 30');
    await page.getByLabel('Your Level').fill('0');
    await expect(available).toContainText('Nothing yet');
    await expect(dialog(page).locator('.enchant-unavailable')).toContainText('Needs');

    // Things never from the table, and anvil-only ones, are listed with why.
    await choose(page, 'Axe');
    const unavailable = dialog(page).locator('.enchant-unavailable');
    await expect(unavailable).toContainText('Sharpness');
    await expect(unavailable).toContainText('Anvil only on Gold Axe');
    await expect(unavailable).toContainText('Mending');
    await unavailable.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/screenshots/enchanting-unavailable.png' });

    // The character does not walk while the guide is open.
    await page.keyboard.down('d');
    await page.waitForTimeout(500);
    await page.keyboard.up('d');
    expect((await islandState(page))!.character.animation).toBe('Idle');

    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator('#portal-screen')).toBeVisible(); // still on the island
    expect(problems).toEqual([]);
  });

  test('the Enchant button opens it; Close and a click outside close it, focus returns', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'covered by the touch test');
    await toTheTable(page);
    await enchant(page).click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(enchant(page)).toBeFocused();

    await enchant(page).click();
    await page.mouse.click(5, 5); // on the blurred backdrop
    await expect(dialog(page)).toBeHidden();
  });

  test('layout: no horizontal scroll and 44px targets at several widths', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'widths are set explicitly on desktop');
    await toTheTable(page);
    await enchant(page).click();
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(dialog(page)).toBeVisible();
      expect(await hasHorizontalOverflow(page), `h-scroll at ${width}px`).toBe(false);
      const box = (await dialog(page).boundingBox())!;
      expect(box.x, `dialog inside the view at ${width}px`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(await smallTouchTargets(page, '#enchanting'), `small targets at ${width}px`).toEqual([]);
      // The book stays inside the view (nothing cut off at the bottom); its pages scroll without a scrollbar.
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `dialog inside the view at ${width}px`).toBeLessThanOrEqual(800);
      const pages = dialog(page).locator('.book-pages');
      expect(await pages.evaluate((el) => (el as HTMLElement).offsetWidth - el.clientWidth), `no scrollbar at ${width}px`).toBe(0);
      await page.screenshot({ path: `test-results/screenshots/enchanting-${width}.png` });
    }
  });

  test('the arrow scrolls the pages down, then back to the top', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'covered on desktop');
    await enterWorld(page);
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.keyboard.press('q');
    await expect(dialog(page)).toBeVisible();
    const pages = dialog(page).locator('.book-pages');
    await expect(scrollArrow(page)).toHaveAccessibleName('Scroll Down');
    for (let i = 0; i < 10; i++) {
      if ((await scrollArrow(page).getAttribute('aria-label')) === 'Back to Top') break;
      await scrollArrow(page).click();
      await page.waitForTimeout(400); // smooth scrolling
    }
    await expect(scrollArrow(page)).toHaveAccessibleName('Back to Top');
    await expect(dialog(page).locator('.enchant-unavailable')).toBeInViewport();
    await page.screenshot({ path: 'test-results/screenshots/enchanting-end.png' });
    await scrollArrow(page).click();
    await expect.poll(() => pages.evaluate((el) => el.scrollTop)).toBe(0);
    await expect(scrollArrow(page)).toHaveAccessibleName('Scroll Down');
  });

  test('Q opens the guide in the 2D world and closes it; the book button too; no walking behind it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    const problems = trackProblems(page);
    await enterWorld(page);
    await page.keyboard.press('q');
    await expect(dialog(page)).toBeVisible();
    await expect(page.locator('#enchanting-title')).toBeFocused();
    const x = (await state(page)).playerX;
    await page.keyboard.down('d');
    await page.waitForTimeout(500);
    await page.keyboard.up('d');
    expect((await state(page)).playerX).toBe(x);
    await page.keyboard.press('q');
    await expect(dialog(page)).toBeHidden();

    const book = page.locator('#hud').getByRole('button', { name: 'Enchanting Guide' });
    await book.click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(book).toBeFocused();
    await expect(page.locator('#ui')).toHaveAttribute('data-place', 'world');
    expect(problems).toEqual([]);
  });

  test('Q opens the guide on the island, away from the table', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await openIsland(page);
    await expect(enchant(page)).toBeHidden(); // not near the table
    await page.keyboard.press('q');
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('q');
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator('#portal-screen')).toBeVisible();
  });

  test('touch: the book button opens the guide in the world', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await enterWorld(page);
    await page.locator('#hud').getByRole('button', { name: 'Enchanting Guide' }).tap();
    await expect(dialog(page)).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
    expect(await smallTouchTargets(page, '#enchanting')).toEqual([]);
  });

  test('touch: tap Enchant near the table', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await toTheTable(page);
    await enchant(page).tap();
    await expect(dialog(page)).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
    expect(await smallTouchTargets(page, '#enchanting')).toEqual([]);
    await page.screenshot({ path: 'test-results/screenshots/enchanting-mobile.png' });
  });
});
