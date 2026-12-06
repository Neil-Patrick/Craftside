import { test, expect, type Page } from '@playwright/test';
import { enterWorld, gotoSelect, gotoTitle, hasHorizontalOverflow, smallTouchTargets, state, trackProblems, waitForIsland } from './helpers';

// The title screen (the page's start), the shared panels, and the ways in and out of the world.

const PANELS = [
  { button: 'How to Play', panel: '#guide' },
  { button: 'Settings', panel: '#settings' },
  { button: 'About', panel: '#about' },
] as const;

const title = (page: Page) => page.locator('#title-screen');

test.describe('title screen', () => {
  test('shows over the running world without a player, and no errors', async ({ page }) => {
    const problems = trackProblems(page);
    await gotoTitle(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Craftside' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lapis and Lore' })).toBeVisible();
    for (const { button } of PANELS) await expect(page.getByRole('button', { name: button })).toBeVisible();
    await expect(page.locator('#select-screen')).toBeHidden();
    await expect(page.locator('#hud')).toBeHidden();
    await expect(page.locator('#ui')).toHaveAttribute('data-place', 'title');
    await expect(page.locator('#game canvas')).toHaveCount(1);
    await expect.poll(async () => (await state(page)).backdrop.every((b) => b.loaded), { timeout: 20_000 }).toBe(true);
    const s = await state(page);
    expect(s.character).toBeNull();
    expect(s.playerX).toBeNull();
    expect(s.missingTextures).toEqual([]);
    await page.evaluate(() => document.fonts.ready);
    expect(problems).toEqual([]);
  });

  test('Play opens character select; Back and Esc return to the title screen', async ({ page }) => {
    await gotoSelect(page);
    await expect(title(page)).toBeHidden();
    await expect(page.locator('#select-title')).toBeFocused();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(title(page)).toBeVisible();
    await expect(page.locator('#select-screen')).toBeHidden();
    await expect(page.locator('#title-logo')).toBeFocused();

    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.locator('#select-screen')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(title(page)).toBeVisible();
    await expect(page.locator('#select-screen')).toBeHidden();
    expect((await state(page)).character).toBeNull();
  });

  test('About shows the disclaimer and the creator placeholder', async ({ page }) => {
    await gotoTitle(page);
    await page.getByRole('button', { name: 'About' }).click();
    const about = page.locator('#about');
    await expect(about).toBeVisible();
    await expect(about.getByRole('heading', { name: 'About' })).toBeVisible();
    await expect(about).toContainText('Not an official Minecraft product');
    await expect(about.locator('.placeholder')).toContainText('Placeholder');
    await expect(title(page)).toContainText('Not an official Minecraft product'); // also on the title screen itself
  });

  test('How to Play on the title screen shows both sections', async ({ page }, testInfo) => {
    await gotoTitle(page);
    await page.getByRole('button', { name: 'How to Play' }).click();
    const guide = page.locator('#guide');
    await expect(guide).toBeVisible();
    await expect(guide.getByRole('heading', { name: 'Outside' })).toBeVisible();
    await expect(guide.getByRole('heading', { name: 'Lapis and Lore' })).toBeVisible();
    const rows = guide.locator(testInfo.project.name === 'mobile' ? '.guide-touch' : '.guide-keys');
    await expect(rows.first()).toBeVisible();
    await expect(rows).toHaveCount(2);
    await page.screenshot({ path: `test-results/screenshots/title-guide-${testInfo.project.name}.png` });
  });

  for (const { button, panel } of PANELS) {
    test(`${button}: Close button and Esc close it and focus returns to the opener`, async ({ page }) => {
      await gotoTitle(page);
      const opener = page.getByRole('button', { name: button, exact: true });
      await expect(opener).toHaveAttribute('aria-expanded', 'false');
      await opener.click();
      await expect(page.locator(panel)).toBeVisible();
      await expect(opener).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator(`${panel} .panel-title`)).toBeFocused();

      await page.locator(panel).getByRole('button', { name: 'Close' }).click();
      await expect(page.locator(panel)).toBeHidden();
      await expect(opener).toHaveAttribute('aria-expanded', 'false');
      await expect(opener).toBeFocused();

      await opener.click();
      await expect(page.locator(`${panel} .panel-title`)).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.locator(panel)).toBeHidden();
      await expect(opener).toBeFocused();
      await expect(title(page)).toBeVisible(); // Esc closed only the panel
    });
  }

  // In the 2D world the icon bar stays clear of the panels (on the title screen a centered panel covers the
  // other buttons: a click there lands on the panel, so it is closed first, by Esc, Close or a click outside).
  test('only one panel is open at a time; the opener toggles it', async ({ page }) => {
    await enterWorld(page);
    const help = page.locator('#hud').getByRole('button', { name: 'How to Play' });
    const settings = page.locator('#hud').getByRole('button', { name: 'Settings' });
    await help.click();
    await expect(page.locator('#guide')).toBeVisible();
    await settings.click();
    await expect(page.locator('#settings')).toBeVisible();
    await expect(page.locator('#guide')).toBeHidden();
    await expect(help).toHaveAttribute('aria-expanded', 'false');
    await settings.click();
    await expect(page.locator('#settings')).toBeHidden();
    await expect(settings).toHaveAttribute('aria-expanded', 'false');
  });

  test('Main Menu from the 2D world returns to the title screen without a player', async ({ page }) => {
    await enterWorld(page);
    expect((await state(page)).playerX).not.toBeNull();
    await page.getByRole('button', { name: 'Main Menu' }).click();
    await expect(title(page)).toBeVisible();
    await expect(page.locator('#hud')).toBeHidden();
    await expect(page.locator('#title-logo')).toBeFocused();
    await expect(page.locator('#ui')).toHaveAttribute('data-place', 'title');
    await expect.poll(async () => (await state(page)).playerX).toBeNull();
    expect((await state(page)).character).toBeNull();

    // Play again: the last character is preselected and the world gets a player again.
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Female Builder', exact: true })).toBeChecked();
    await page.getByRole('button', { name: 'Enter the World' }).click();
    await expect(page.locator('#hud')).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await state(page)).playerX).not.toBeNull();
  });

  test.describe('Lapis and Lore', () => {
    test.setTimeout(120_000); // loads the 3D island (software WebGL in tests)

    test('with a remembered character it opens the island; its Main Menu returns to the title', async ({ page }, testInfo) => {
      test.skip(testInfo.project.name === 'mobile', 'covered on desktop');
      const problems = trackProblems(page);
      await page.addInitScript(() => localStorage.setItem('craftside:character', 'builder-m'));
      await gotoTitle(page);
      await page.getByRole('button', { name: 'Lapis and Lore' }).click();
      await expect(page.locator('#select-screen')).toBeHidden();
      await waitForIsland(page);
      await expect(page.locator('#portal-screen')).toBeVisible();
      await expect(page.locator('#hud')).toBeHidden();
      expect((await state(page)).character).toBe('builder-m');

      await page.getByRole('button', { name: 'Main Menu' }).click();
      await expect(title(page)).toBeVisible();
      await expect(page.locator('#portal-screen')).toBeHidden();
      await expect(page.locator('#title-logo')).toBeFocused();
      await expect.poll(async () => (await state(page)).playerX).toBeNull();
      expect(problems).toEqual([]);
    });

    test('with nothing remembered it asks for a character first, then opens the island', async ({ page }, testInfo) => {
      test.skip(testInfo.project.name === 'mobile', 'covered on desktop');
      await gotoTitle(page);
      await page.getByRole('button', { name: 'Lapis and Lore' }).click();
      await expect(page.locator('#select-screen')).toBeVisible();
      await expect(page.locator('#portal-screen')).toBeHidden();
      await page.getByText('Male Builder', { exact: true }).click();
      await page.getByRole('button', { name: 'Enter the World' }).click();
      await waitForIsland(page);
      await expect(page.locator('#hud')).toBeHidden();
      await expect(page.locator('#select-screen')).toBeHidden();
    });
  });

  test('layout at several widths: no horizontal scroll, 44px targets', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'widths are set explicitly on desktop');
    await gotoTitle(page);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await hasHorizontalOverflow(page), `h-scroll at ${width}px`).toBe(false);
      expect(await smallTouchTargets(page), `small targets at ${width}px`).toEqual([]);
      await page.screenshot({ path: `test-results/screenshots/title-${width}.png` });
      for (const { button, panel } of PANELS) {
        await page.getByRole('button', { name: button, exact: true }).click();
        await expect(page.locator(panel)).toBeVisible();
        expect(await hasHorizontalOverflow(page), `h-scroll with ${button} at ${width}px`).toBe(false);
        // Settings: its own test below. About: only inline text links (exempt from the 44px rule).
        if (panel === '#guide') expect(await smallTouchTargets(page, panel), `small targets in ${button} at ${width}px`).toEqual([]);
        await page.keyboard.press('Escape');
      }
    }
  });

  test('Settings: every control row is a 44px target', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'widths are set explicitly on desktop');
    await gotoTitle(page);
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.getByRole('button', { name: 'Settings' }).click();
      // Measured after the rows' pop-in (they grow from 96 %); the border's endless sheen is not waited for.
      await page.locator('#settings').evaluate((el) =>
        Promise.all(el.getAnimations({ subtree: true }).filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished)),
      );
      expect(await smallTouchTargets(page, '#settings'), `small targets at ${width}px`).toEqual([]);
      await page.keyboard.press('Escape');
    }
  });

  test('layout on a phone: no horizontal scroll, 44px targets', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await gotoTitle(page);
    expect(await hasHorizontalOverflow(page)).toBe(false);
    expect(await smallTouchTargets(page)).toEqual([]);
    await page.screenshot({ path: 'test-results/screenshots/title-mobile.png' });
  });
});
