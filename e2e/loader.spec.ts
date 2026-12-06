import { test, expect } from '@playwright/test';
import { trackProblems } from './helpers';

// The loading screen: on every page load, built from the logo's blocks; leaves after its minimum time once the
// world is ready (?e2e: no minimum; ?e2e&loader: the full minimum), or at once on a key press.

test.describe('loading screen', () => {
  test.skip(({ isMobile }) => isMobile, 'covered on desktop');

  test('shows the logo being built, then hides after the minimum and focuses the title logo', async ({ page }) => {
    const problems = trackProblems(page);
    const start = Date.now();
    await page.goto('/?e2e&loader');
    await page.waitForTimeout(500); // mid-build
    await page.screenshot({ path: 'test-results/screenshots/loader.png' });
    const loader = page.locator('#loader');
    await expect(loader).toBeVisible();
    await expect(loader).toHaveAttribute('role', 'status');
    await expect(loader).toHaveAccessibleName('Loading Craftside');
    // 31 blocks plus 3 twinkling stars (the logo's own rects, without its dark background square).
    await expect(loader.locator('svg rect')).toHaveCount(34);
    await expect(loader.locator('svg rect.loader-star')).toHaveCount(3);
    await expect(loader.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    await expect(loader.locator('.loader-word')).toHaveCount(0); // the logo only, no wordmark
    await expect(loader.getByRole('progressbar')).toHaveCount(0); // no progress bar

    await expect(loader).toBeHidden({ timeout: 10_000 });
    expect(Date.now() - start).toBeGreaterThanOrEqual(1900);
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#title-logo')).toBeFocused();
    expect(problems).toEqual([]);
  });

  test('a key press skips the wait', async ({ page }) => {
    await page.goto('/?e2e&loader');
    await expect(page.locator('#loader')).toBeVisible();
    const start = Date.now();
    await page.keyboard.press('Shift');
    await expect(page.locator('#loader')).toBeHidden({ timeout: 1500 });
    expect(Date.now() - start).toBeLessThan(1500);
    await expect(page.locator('#title-logo')).toBeFocused();
  });

  test('a click skips the wait', async ({ page }) => {
    await page.goto('/?e2e&loader');
    await page.locator('#loader').click();
    await expect(page.locator('#loader')).toBeHidden({ timeout: 1500 });
  });

  test('without ?loader the e2e pages do not wait for the minimum', async ({ page }) => {
    await page.goto('/?e2e');
    await expect(page.locator('#loader')).toBeHidden({ timeout: 20_000 });
    await expect(page.locator('#title-screen')).toBeVisible();
  });

  test('reduced motion: the logo is shown whole, nothing animates, and it hides', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?e2e&loader');
    const loader = page.locator('#loader');
    await expect(loader).toBeVisible();
    const names = await loader.locator('svg rect, svg path, .loader-glow').evaluateAll((els) => els.map((e) => getComputedStyle(e).animationName));
    expect(new Set(names)).toEqual(new Set(['none']));
    const opacity = await loader.locator('svg rect').first().evaluate((e) => getComputedStyle(e).opacity);
    expect(opacity).toBe('1');
    await expect(loader).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#title-logo')).toBeFocused();
  });

  test('the first paint (no script) has the logo at its loader size on the dark background', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 720 } });
    try {
      const page = await context.newPage();
      await page.goto('/');
      const logo = page.locator('#loader .loader-logo');
      await expect(logo).toBeVisible();
      const box = (await logo.boundingBox())!;
      expect(box.height).toBeLessThanOrEqual(720 * 0.4 + 1);
      expect(box.width).toBeLessThanOrEqual(720 * 0.4 + 1);
      const rgb = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const [r, g, b] = rgb.match(/\d+/g)!.map(Number);
      expect(Math.max(r, g, b), `body background ${rgb} is dark`).toBeLessThan(60);
    } finally {
      await context.close();
    }
  });
});
