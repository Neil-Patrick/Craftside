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
    test.setTimeout(240_000); // loads the 3D island (twice for the ambience); slow when the whole suite runs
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
      // The tabs stand above the pages (the selected one meets them); the arrows lie under the pages, never over them.
      const tab = (await dialog(page).getByRole('tab', { name: 'Enchanting Table' }).boundingBox())!;
      const pagesBox = (await dialog(page).locator('.book-pages').boundingBox())!;
      expect(Math.round(tab.y + tab.height), `tab meets the page at ${width}px`).toBeGreaterThanOrEqual(Math.round(pagesBox.y));
      expect(tab.y, `tab above the page at ${width}px`).toBeLessThan(pagesBox.y);
      const next = (await dialog(page).getByRole('button', { name: 'Next Page' }).boundingBox())!;
      expect(next.y, `arrows under the pages at ${width}px`).toBeGreaterThanOrEqual(pagesBox.y + pagesBox.height);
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
    // Measure after the open animation (it scales the book up from 96%).
    await dialog(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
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

// Pages 3 and 4: the anvil order, behind the bookmark tab or the page-turn arrow.
test.describe('anvil order', () => {
  test.setTimeout(120_000);
  test.skip(({ isMobile }) => isMobile, 'covered on desktop; the layout test checks phone widths');

  const anvilSpread = (page: Page) => dialog(page).locator('#book-spread-anvil');
  const choice = (page: Page, name: string) => anvilSpread(page).locator('.anvil-choice').filter({ hasText: name });
  const stepCosts = async (page: Page) =>
    (await anvilSpread(page).locator('.anvil-step-cost').allTextContents()).map((t) => Number.parseInt(t, 10));
  const total = async (page: Page, term: string) =>
    Number(await anvilSpread(page).locator('.anvil-totals dt', { hasText: term }).locator('xpath=following-sibling::dd[1]').textContent());

  test('the arrows and tabs turn between the table and the anvil, with a page turn', async ({ page }) => {
    const problems = trackProblems(page);
    await enterWorld(page);
    await page.keyboard.press('q');
    await expect(dialog(page)).toBeVisible();
    const turns = () => page.evaluate(() => (window as unknown as { __craftsideUiSound: { played: { pageTurn: number } } }).__craftsideUiSound.played.pageTurn);
    const before = await turns();

    await dialog(page).getByRole('button', { name: 'Next Page' }).click();
    await expect(anvilSpread(page)).toBeVisible();
    await expect(dialog(page).locator('#book-spread-table')).toBeHidden();
    await expect(dialog(page).getByRole('tab', { name: 'Anvil Order' })).toHaveAttribute('aria-selected', 'true');
    await expect(anvilSpread(page)).toContainText('Page 3 of 4');
    await expect(anvilSpread(page)).toContainText('Page 4 of 4');
    await expect(dialog(page).getByRole('button', { name: 'Previous Page' })).toBeFocused();
    expect(await turns()).toBeGreaterThan(before);

    await dialog(page).getByRole('button', { name: 'Previous Page' }).click();
    await expect(dialog(page).locator('#book-spread-table')).toBeVisible();

    // Keyboard: the tabs move with the arrow keys.
    await dialog(page).getByRole('tab', { name: 'Enchanting Table' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(anvilSpread(page)).toBeVisible();
    await expect(dialog(page).getByRole('tab', { name: 'Anvil Order' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(dialog(page).getByRole('tab', { name: 'Enchanting Table' })).toBeFocused();
    await expect(dialog(page).locator('#book-spread-table')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(anvilSpread(page)).toBeVisible();

    // Creative-style tabs: a block icon (CSS boxes, textured) and no visible text; the name is the aria-label.
    for (const tab of await dialog(page).getByRole('tab').all()) {
      await expect(tab.locator('.block-icon .block-face').first()).toBeVisible();
      expect((await tab.innerText()).trim()).toBe('');
      expect(await tab.getAttribute('data-tip')).toBe(await tab.getAttribute('aria-label'));
    }
    const face = await dialog(page).locator('.block-icon.is-anvil .block-face').first().evaluate((e) => getComputedStyle(e).backgroundImage);
    expect(face).toContain('/assets/mc/block/anvil.png');
    expect(face).not.toContain('/assets/assets/');

    // It reopens on the spread used last.
    await page.keyboard.press('Escape');
    await page.keyboard.press('q');
    await expect(anvilSpread(page)).toBeVisible();
    await expect(page.locator('#anvil-title')).toBeFocused();
    await page.screenshot({ path: 'test-results/screenshots/anvil-empty.png' });
    expect(problems).toEqual([]);
  });

  test('a sword with Sharpness V, Unbreaking III and Mending: the steps and totals', async ({ page }) => {
    await enterWorld(page);
    await page.keyboard.press('q');
    await choose(page, 'Sword');
    await dialog(page).getByRole('tab', { name: 'Anvil Order' }).click();
    await expect(anvilSpread(page).locator('.anvil-item-name')).toHaveText('Diamond Sword');
    await expect(anvilSpread(page).locator('.anvil-item-label img')).toHaveAttribute('src', /diamond_sword.png$/);
    await expect(choice(page, 'Sharpness').locator('img')).toHaveAttribute('src', /enchanted_book.png$/);

    await choice(page, 'Sharpness').locator('.anvil-check').click();
    // Smite and Bane of Arthropods cannot go with Sharpness.
    await expect(choice(page, 'Smite').getByRole('checkbox')).toBeDisabled();
    await expect(choice(page, 'Smite')).toContainText("Can't go with Sharpness");
    await choice(page, 'Unbreaking').locator('.anvil-check').click();
    await choice(page, 'Mending').locator('.anvil-check').click();
    await expect(choice(page, 'Sharpness').getByRole('combobox', { name: 'Sharpness Level' })).toHaveValue('5');

    const steps = anvilSpread(page).locator('.anvil-step');
    await expect(steps).toHaveCount(3); // three books: three anvil steps
    // Each side of a step has its icon: the sword, or an enchanted book.
    await expect(steps.first().locator('.anvil-step-part img')).toHaveCount(2);
    await expect(steps.last().locator('.anvil-step-part').first().locator('img')).toHaveAttribute('src', /diamond_sword.png$/);
    const costs = await stepCosts(page);
    expect(await total(page, 'Levels')).toBe(costs.reduce((a, b) => a + b, 0));
    await expect(anvilSpread(page).locator('.anvil-step.is-expensive')).toHaveCount(0);
    await anvilSpread(page).locator('.anvil-results').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/screenshots/anvil-sword.png' });

    // Fewest Levels never needs more levels than Least XP.
    const xpLevels = await total(page, 'Levels');
    await anvilSpread(page).getByLabel('Fewest Levels').check();
    expect(await total(page, 'Levels')).toBeLessThanOrEqual(xpLevels);

    // An item that has been on the anvil six times already: too expensive.
    await page.getByLabel('Prior Work on the Item').fill('6');
    await expect(anvilSpread(page).locator('.anvil-step.is-expensive').first()).toBeVisible();
    await expect(anvilSpread(page).locator('.anvil-summary')).toContainText('Too Expensive');
  });

  test('layout of the anvil pages: no horizontal scroll and 44px targets', async ({ page }) => {
    await enterWorld(page);
    await page.keyboard.press('q');
    await dialog(page).getByRole('tab', { name: 'Anvil Order' }).click();
    await choice(page, 'Efficiency').locator('.anvil-check').click();
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(anvilSpread(page)).toBeVisible();
      expect(await hasHorizontalOverflow(page), `h-scroll at ${width}px`).toBe(false);
      expect(await smallTouchTargets(page, '#enchanting'), `small targets at ${width}px`).toEqual([]);
      await page.screenshot({ path: `test-results/screenshots/anvil-${width}.png` });
    }
  });
});
