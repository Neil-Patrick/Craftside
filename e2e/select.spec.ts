import { test, expect, type Page } from '@playwright/test';
import { FOCUS_RING_COLOR, gotoSelect, pickCharacter, smallTouchTargets, trackProblems, WIDTHS } from './helpers';

/** Page-level overflow, plus the select screen itself scrolling sideways. */
async function hasHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const screen = document.querySelector('#select-screen') as HTMLElement;
    return (
      document.documentElement.scrollWidth > window.innerWidth || screen.scrollWidth > screen.clientWidth
    );
  });
}

test.describe('character select', () => {
  test('shows both characters with loaded sprites and no errors', async ({ page }) => {
    const problems = trackProblems(page);
    await gotoSelect(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Choose Your Character' })).toBeVisible();
    const group = page.getByRole('group', { name: 'Characters' });
    await expect(group.getByRole('radio')).toHaveCount(2);
    await expect(group.getByRole('radio', { name: 'Male Builder', exact: true })).toBeAttached();
    await expect(group.getByRole('radio', { name: 'Female Builder', exact: true })).toBeAttached();

    const loaded = await page.$$eval('.char-sprite img', (imgs) =>
      Promise.all(
        (imgs as HTMLImageElement[]).map((img) =>
          img.decode().then(
            () => img.naturalWidth === 96 && img.naturalHeight === 32,
            () => false,
          ),
        ),
      ),
    );
    expect(loaded).toEqual([true, true]);
    // Avatars only: names are there for screen readers, not shown; no descriptions or badges.
    await expect(page.locator('.char-name, .char-desc, .char-badge')).toHaveCount(0);
    const visible = await page.$$eval('.char-card .sr-only', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return r.width <= 1 && r.height <= 1; }));
    expect(visible).toEqual([true, true]);
    await expect(page.getByRole('radio', { name: 'Male Builder', exact: true })).not.toHaveAttribute('aria-describedby');
    await page.evaluate(() => document.fonts.ready);
    expect(problems).toEqual([]);
  });

  test('layout at several widths: no horizontal scroll, 44px targets', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'widths are set explicitly on desktop');
    await gotoSelect(page);
    await page.evaluate(() => document.fonts.ready);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      expect(await hasHorizontalOverflow(page), `h-scroll at ${width}px`).toBe(false);
      expect(await smallTouchTargets(page), `small targets at ${width}px`).toEqual([]);
      await page.screenshot({ path: `test-results/screenshots/select-${width}.png`, fullPage: true });
    }
  });

  test('short landscape screen: the panel scrolls and the button is reachable', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'viewport is set explicitly on desktop');
    await page.setViewportSize({ width: 740, height: 360 });
    await gotoSelect(page);
    expect(await hasHorizontalOverflow(page)).toBe(false);
    const button = page.getByRole('button', { name: 'Enter the World' });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    await page.screenshot({ path: 'test-results/screenshots/select-740x360.png' });
  });

  test('keyboard: choose with arrows, visible focus, enter the world', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await gotoSelect(page);

    await page.keyboard.press('Tab');
    const male = page.getByRole('radio', { name: 'Male Builder', exact: true });
    await expect(male).toBeFocused();
    const ring = await page.locator('label[for="char-builder-m"]').evaluate((el) => getComputedStyle(el).boxShadow);
    expect(ring).toContain(FOCUS_RING_COLOR);

    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Female Builder', exact: true })).toBeChecked();

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Back' })).toBeFocused();
    await page.keyboard.press('Tab');
    const button = page.getByRole('button', { name: 'Enter the World' });
    await expect(button).toBeFocused();
    expect(await button.evaluate((el) => getComputedStyle(el).boxShadow)).toContain(FOCUS_RING_COLOR);

    await page.keyboard.press('Enter');
    await expect(page.locator('#select-screen')).toBeHidden();
    await expect(page.locator('#hud')).toBeVisible({ timeout: 20_000 });
  });

  test('the previously chosen character is preselected', async ({ page }) => {
    await gotoSelect(page);
    await pickCharacter(page, 'Female Builder');
    await page.getByRole('button', { name: 'Enter the World' }).click();
    await expect(page.locator('#hud')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Main Menu' }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Female Builder', exact: true })).toBeChecked();
  });

  test('submitting without a choice shows an error and focuses the options', async ({ page }) => {
    await gotoSelect(page);
    await page.getByRole('button', { name: 'Enter the World' }).click();
    await expect(page.getByRole('alert')).toHaveText('Choose a character to continue.');
    await expect(page.getByRole('radio', { name: 'Male Builder', exact: true })).toBeFocused();
    await expect(page.locator('#select-screen')).toBeVisible();

    await pickCharacter(page, 'Male Builder');
    await expect(page.getByRole('alert')).toHaveText('');
  });

  test('pointer or touch: tap a card, then enter', async ({ page }, testInfo) => {
    await gotoSelect(page);
    const card = page.locator('label[for="char-builder-m"]');
    if (testInfo.project.name === 'mobile') await card.tap();
    else await card.click();
    await expect(page.getByRole('radio', { name: 'Male Builder', exact: true })).toBeChecked();
    // Only avatars show: no visible text in the cards; the chosen card is marked by its border.
    const border = (el: Element) => getComputedStyle(el).borderColor;
    const [chosen, other] = await Promise.all([card.evaluate(border), page.locator('label[for="char-builder-f"]').evaluate(border)]);
    expect(chosen).not.toBe(other);
    await page.screenshot({ path: `test-results/screenshots/select-chosen-${testInfo.project.name}.png`, fullPage: true });

    const button = page.getByRole('button', { name: 'Enter the World' });
    if (testInfo.project.name === 'mobile') await button.tap();
    else await button.click();
    await expect(page.locator('#select-screen')).toBeHidden();
  });

  test('no endless motion: chosen sprite walks briefly, others are still', async ({ page }) => {
    await gotoSelect(page);
    await pickCharacter(page, 'Female Builder');
    const anims = await page.$$eval('.char-sprite img', (imgs) =>
      imgs.map((i) => `${getComputedStyle(i).animationName}/${getComputedStyle(i).animationIterationCount}`),
    );
    expect(anims).toEqual(['none/1', 'char-walk/3']);
  });

  test('reduced motion: sprite previews do not animate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoSelect(page);
    await pickCharacter(page, 'Female Builder');
    const names = await page.$$eval('.char-sprite img', (imgs) => imgs.map((i) => getComputedStyle(i).animationName));
    expect(names).toEqual(['none', 'none']);
    const transition = await page
      .locator('#select-screen .select-submit')
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(transition).toBe('0s');
  });
});
