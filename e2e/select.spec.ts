import { test, expect, type Page } from '@playwright/test';

const WIDTHS = [320, 375, 768, 1024, 1440];
const FOCUS_RING_COLOR = 'rgb(255, 222, 59)'; // --focus-outer

/** Collects console errors, page errors, and requests that leave the page origin. */
function trackProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1') problems.push(`external request: ${r.url()}`);
  });
  return problems;
}

/** Visible interactive elements smaller than 44x44, by accessible text. */
async function smallTouchTargets(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a[href], summary, [role="button"], label')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return el.checkVisibility() && r.width > 1 && r.height > 1 && (r.width < 44 || r.height < 44);
      })
      .map((el) => `${(el.textContent ?? '').trim().slice(0, 40)} (${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)})`),
  );
}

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
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Craftside' })).toBeVisible();
    const group = page.getByRole('group', { name: 'Choose your character' });
    await expect(group.getByRole('radio')).toHaveCount(2);
    await expect(group.getByRole('radio', { name: 'Male builder', exact: true })).toBeAttached();
    await expect(group.getByRole('radio', { name: 'Female builder', exact: true })).toBeAttached();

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
    await page.evaluate(() => document.fonts.ready);
    expect(problems).toEqual([]);
  });

  test('layout at several widths: no horizontal scroll, 44px targets', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'widths are set explicitly on desktop');
    await page.goto('/');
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
    await page.goto('/');
    expect(await hasHorizontalOverflow(page)).toBe(false);
    const button = page.getByRole('button', { name: 'Enter the room' });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    await page.screenshot({ path: 'test-results/screenshots/select-740x360.png' });
  });

  test('keyboard: choose with arrows, visible focus, enter the room', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await page.goto('/');

    await page.keyboard.press('Tab');
    const male = page.getByRole('radio', { name: 'Male builder', exact: true });
    await expect(male).toBeFocused();
    const ring = await page.locator('label[for="char-builder-m"]').evaluate((el) => getComputedStyle(el).boxShadow);
    expect(ring).toContain(FOCUS_RING_COLOR);

    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Female builder', exact: true })).toBeChecked();

    await page.keyboard.press('Tab');
    const button = page.getByRole('button', { name: 'Enter the room' });
    await expect(button).toBeFocused();
    expect(await button.evaluate((el) => getComputedStyle(el).boxShadow)).toContain(FOCUS_RING_COLOR);

    await page.keyboard.press('Enter');
    await expect(page.locator('#select-screen')).toBeHidden();
    await expect(page.getByRole('status')).toContainText('Female builder selected');
  });

  test('submitting without a choice shows an error and focuses the options', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Enter the room' }).click();
    await expect(page.getByRole('alert')).toHaveText('Choose a character to continue.');
    await expect(page.getByRole('radio', { name: 'Male builder', exact: true })).toBeFocused();
    await expect(page.locator('#select-screen')).toBeVisible();

    await page.getByText('Male builder', { exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('');
  });

  test('pointer or touch: tap a card, then enter', async ({ page }, testInfo) => {
    await page.goto('/');
    const card = page.locator('label[for="char-builder-m"]');
    if (testInfo.project.name === 'mobile') await card.tap();
    else await card.click();
    await expect(page.getByRole('radio', { name: 'Male builder', exact: true })).toBeChecked();
    await expect(card.locator('.char-badge')).toBeVisible();
    await page.screenshot({ path: `test-results/screenshots/select-chosen-${testInfo.project.name}.png`, fullPage: true });

    const button = page.getByRole('button', { name: 'Enter the room' });
    if (testInfo.project.name === 'mobile') await button.tap();
    else await button.click();
    await expect(page.locator('#select-screen')).toBeHidden();
  });

  test('no endless motion: chosen sprite walks briefly, others are still', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Female builder', { exact: true }).click();
    const anims = await page.$$eval('.char-sprite img', (imgs) =>
      imgs.map((i) => `${getComputedStyle(i).animationName}/${getComputedStyle(i).animationIterationCount}`),
    );
    expect(anims).toEqual(['none/1', 'char-walk/3']);
  });

  test('reduced motion: sprite previews do not animate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByText('Female builder', { exact: true }).click();
    const names = await page.$$eval('.char-sprite img', (imgs) => imgs.map((i) => getComputedStyle(i).animationName));
    expect(names).toEqual(['none', 'none']);
    const transition = await page
      .locator('.select-submit')
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(transition).toBe('0s');
  });
});
