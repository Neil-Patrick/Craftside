import { test, expect, type Page } from '@playwright/test';
import { enterWorld, gotoSelect, gotoTitle, hasHorizontalOverflow, smallTouchTargets, state, trackProblems } from './helpers';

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
    await expect(page.getByRole('button', { name: 'Lapis and Lore' })).toHaveCount(0); // the portal's sign is in the world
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

  test('About says what the site is, shows the disclaimer, and links the creator\'s portfolio', async ({ page }) => {
    await gotoTitle(page);
    await page.getByRole('button', { name: 'About' }).click();
    const about = page.locator('#about');
    await expect(about).toBeVisible();
    await expect(about.getByRole('heading', { name: 'About' })).toBeVisible();
    await expect(about).toContainText('NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.');
    await expect(about).toContainText('Craftside is a guide to Minecraft features.');
    await expect(about.getByRole('heading', { name: 'Guides' })).toBeVisible();
    await expect(about).toContainText('Enchanting:');
    await expect(about).toContainText('Brewing: coming soon.');
    await expect(about.getByRole('heading', { name: 'Credits' })).toHaveCount(0);
    await expect(about.getByRole('link', { name: 'Neil Patrick Pajadan' })).toHaveAttribute('href', 'https://pajadan.is-a.dev');
    await expect(page.locator('#title-screen footer')).toContainText('NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.'); // also on the title screen itself, in its footer
  });

  test('How to Play on the title screen shows both sections', async ({ page }, testInfo) => {
    await gotoTitle(page);
    await page.getByRole('button', { name: 'How to Play' }).click();
    const guide = page.locator('#guide');
    await expect(guide).toBeVisible();
    await expect(guide.getByRole('heading', { name: 'Outside' })).toBeVisible();
    const mobile = testInfo.project.name === 'mobile';
    // Phones and tablets have no 3D island: only the Outside section.
    await expect(guide.getByRole('heading', { name: 'Lapis and Lore' })).toBeVisible({ visible: !mobile });
    const rows = guide.locator(mobile ? '.guide-touch' : '.guide-keys');
    await expect(rows.first()).toBeVisible();
    await expect(rows).toHaveCount(mobile ? 1 : 2);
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

  test('no subtext, and the menu buttons carry decorative icons', async ({ page }) => {
    await gotoTitle(page);
    await expect(page.locator('.title-intro')).toHaveCount(0);
    await expect(title(page).locator('main > p, .title-menu > p')).toHaveCount(0);
    const buttons = title(page).locator('.title-actions button');
    await expect(buttons).toHaveCount(4);
    for (const name of ['Play', 'How to Play', 'Settings', 'About']) {
      const button = page.getByRole('button', { name, exact: true });
      await expect(button.locator('svg')).toHaveCount(1);
      await expect(button.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    }
  });

  for (const [width, height] of [[320, 568], [1280, 720]]) {
    test(`the footer sits under the menu without overlapping it at ${width}x${height}`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name === 'mobile', 'viewport is set explicitly on desktop');
      await page.setViewportSize({ width, height });
      await gotoTitle(page);
      await page.evaluate(() => document.fonts.ready);
      const footer = title(page).locator('footer');
      await expect(footer).toBeVisible();
      await expect(footer).toContainText('NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.');
      const f = (await footer.boundingBox())!;
      const buttons = title(page).locator('.title-actions button');
      for (let i = 0; i < 4; i++) {
        const b = (await buttons.nth(i).boundingBox())!;
        expect(b.y + b.height, `button ${i} ends above the footer`).toBeLessThanOrEqual(f.y + 0.5);
      }
      const logo = (await page.locator('#title-logo').boundingBox())!;
      expect(logo.y + logo.height).toBeLessThanOrEqual(f.y + 0.5);
      expect(await hasHorizontalOverflow(page)).toBe(false);
    });
  }

  // The row buttons (How to Play, Settings, About) and the footer note keep to one line each, with room to spare.
  for (const width of [320, 360, 768, 1280]) {
    test(`menu row labels and the footer are one line, nothing overflows at ${width}px`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name === 'mobile', 'widths are set explicitly on desktop');
      await page.setViewportSize({ width, height: 800 });
      await gotoTitle(page);
      await page.evaluate(() => document.fonts.ready);
      const lines = await title(page).evaluate((root) => {
        const oneLine = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents([...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) ?? el); // the label's text, not its icon
          const rows = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
          return rows.size;
        };
        const labels = [...root.querySelectorAll('.title-row .title-button')].map((b) => ({ name: b.textContent, lines: oneLine(b), height: b.getBoundingClientRect().height, scroll: b.scrollWidth - b.clientWidth }));
        const play = root.querySelector('.title-primary')!.getBoundingClientRect().height;
        const note = root.querySelector('.title-note')!;
        return { labels, play, noteLines: oneLine(note), noteOverflow: note.scrollWidth - note.clientWidth };
      });
      expect(lines.labels).toHaveLength(3);
      for (const l of lines.labels) {
        expect(l.lines, `${l.name} is one line`).toBe(1);
        expect(l.height, `${l.name} is not taller than Play`).toBeLessThanOrEqual(lines.play);
        expect(l.scroll, `${l.name} fits`).toBeLessThanOrEqual(0);
      }
      expect(new Set(lines.labels.map((l) => Math.round(l.height))).size, 'the three buttons are equally tall').toBe(1);
      expect(lines.noteOverflow).toBeLessThanOrEqual(0);
      if (width >= 768) expect(lines.noteLines, 'the footer is one line').toBe(1);
      // The required disclaimer is all capitals: two lines on phones, three on the narrowest (320px).
      else expect(lines.noteLines, 'the footer wraps to a few lines at most').toBeLessThanOrEqual(width <= 320 ? 3 : 2);
      const note = (await title(page).locator('.title-note').boundingBox())!;
      expect(note.x).toBeGreaterThanOrEqual(0);
      expect(note.x + note.width).toBeLessThanOrEqual(width);
      expect(await hasHorizontalOverflow(page)).toBe(false);
      expect(await smallTouchTargets(page)).toEqual([]);
      await page.screenshot({ path: `test-results/screenshots/title-menu-${width}.png` });
    });
  }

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

  // A phone with a large text size (Chrome enlarges the text, not the layout): the menu must still fit.
  test('large system text at 411px: the menu wraps and stays on screen', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'viewport is set explicitly on desktop');
    await page.setViewportSize({ width: 411, height: 860 });
    await gotoTitle(page);
    await page.addStyleTag({ content: 'html { font-size: 130% !important; }' });
    for (const el of await title(page).locator('.title-actions button').all()) {
      const box = (await el.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${await el.textContent()} fits`).toBeLessThanOrEqual(411);
    }
    await page.screenshot({ path: 'test-results/screenshots/title-large-text.png' });
  });
});

// The welcome screen: the required disclaimer, once, on the first visit (?e2e skips it unless &welcome).
test.describe('welcome', () => {
  test('shows once after loading with the disclaimer; Continue closes it and it does not come back', async ({ page }) => {
    await gotoTitle(page, 'welcome');
    const welcome = page.getByRole('dialog', { name: 'Welcome to Craftside' });
    await expect(welcome).toBeVisible();
    await expect(welcome).toContainText('NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.');
    const go = welcome.getByRole('button', { name: 'Continue' });
    await expect(go).toBeFocused();
    expect(await smallTouchTargets(page, '#welcome')).toEqual([]);
    expect(await hasHorizontalOverflow(page)).toBe(false);
    await page.screenshot({ path: 'test-results/screenshots/welcome.png' });
    await go.click();
    await expect(welcome).toBeHidden();
    await expect(page.locator('#title-logo')).toBeFocused();
    await page.reload();
    await expect(page.locator('#title-screen')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(welcome).toBeHidden();
  });

  test('Esc closes it too, and it is remembered', async ({ page }) => {
    await gotoTitle(page, 'welcome');
    const welcome = page.getByRole('dialog', { name: 'Welcome to Craftside' });
    await expect(welcome).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(welcome).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('craftside:welcomed'))).toBe('true');
  });
});
