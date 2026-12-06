import { test, expect } from '@playwright/test';
import { enterWorld, hasHorizontalOverflow, state, trackProblems, WIDTHS } from './helpers';

const WORLD_HEIGHT_PX = 144; // 9 tiles x 16px, see src/data/world.json

test.describe('world', () => {
  test('loads with textures, no errors, focus moves to the world', async ({ page }) => {
    const problems = trackProblems(page);
    await enterWorld(page);
    const s = await state(page);
    expect(s.missingTextures).toEqual([]);
    expect(s.backdrop.map((b) => b.id)).toEqual(['clouds', 'mountains-far', 'mountain', 'hills']);
    expect(s.backdrop.every((b) => b.loaded)).toBe(true);
    expect(s.soundsMissing).toBe(0);
    expect(s.anim).toBe('builder-f-idle');
    await expect(page.locator('#hud-title')).toBeFocused();
    await expect(page.locator('#game canvas')).toHaveCount(1);
    await expect(page.locator('#game-status')).toHaveText('');
    expect(problems).toEqual([]);
  });

  test('parallax: backdrop layers slower than the ground', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    const s = await state(page);
    const scroll = Object.fromEntries(s.layers.map((l) => [l.id, l.scroll]));
    expect(scroll).toEqual({ clouds: 0.1, 'mountains-far': 0.2, mountain: 0.35, hills: 0.6, deco: 1, main: 1 });
    await page.keyboard.down('d');
    await expect.poll(async () => (await state(page)).scrollX, { timeout: 5_000 }).toBeGreaterThan(40);
    await page.keyboard.up('d');
    await page.screenshot({ path: 'test-results/screenshots/world-parallax.png' });
  });

  test('crisp pixels: whole-number zoom, pixelated canvas, world fits the height', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'widths are set explicitly on desktop');
    await enterWorld(page);
    for (const [width, height] of [...WIDTHS.map((w) => [w, 800]), [740, 360], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      const s = await state(page);
      expect(Number.isInteger(s.zoom), `zoom at ${width}x${height}`).toBe(true);
      if (width === 740) expect(s.zoom, 'short landscape phones still get 2x pixels').toBe(2);
      // Whole world fits, or at least 80% of it on short screens (see fitZoom in src/game/start.ts)
      expect(s.zoom * WORLD_HEIGHT_PX * 0.8).toBeLessThanOrEqual(height);
      const css = await page.locator('#game canvas').evaluate((c) => ({
        rendering: getComputedStyle(c).imageRendering,
        w: c.getBoundingClientRect().width,
        canvasW: (c as HTMLCanvasElement).width,
      }));
      expect(css.rendering).toBe('pixelated');
      expect(css.w).toBe(css.canvasW * s.zoom);
      expect(await hasHorizontalOverflow(page), `h-scroll at ${width}px`).toBe(false);
      await page.screenshot({ path: `test-results/screenshots/world-${width}x${height}.png` });
    }
  });

  test('keyboard: D/A and arrow keys walk, facing flips, idle on release', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    const start = (await state(page)).playerX!;

    await page.keyboard.down('d');
    await page.waitForTimeout(500);
    let s = await state(page);
    expect(s.anim).toBe('builder-f-walk');
    expect(s.soundsPlayed).toContain('step');
    await page.keyboard.up('d');
    s = await state(page);
    expect(s.playerX!).toBeGreaterThan(start + 10);
    expect(s.facingLeft).toBe(false);
    await expect.poll(async () => (await state(page)).anim).toBe('builder-f-idle');

    const mid = s.playerX!;
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(400);
    await page.keyboard.up('ArrowLeft');
    s = await state(page);
    expect(s.playerX!).toBeLessThan(mid - 10);
    expect(s.facingLeft).toBe(true);
    await page.screenshot({ path: 'test-results/screenshots/world-walk-left.png' });
  });

  test('the player stops at the edges of the world', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await page.keyboard.down('a');
    await page.waitForTimeout(2500);
    await page.keyboard.up('a');
    expect((await state(page)).playerX).toBe(8); // half the 16px sprite from the left edge

    // On the right the world fades into black; the player stops a little way into the fade (see e2e/sky.spec.ts).
    await page.keyboard.down('d');
    await expect.poll(async () => (await state(page)).playerX, { timeout: 15_000 }).toBe((await state(page)).walkLimitX);
    await page.waitForTimeout(300);
    await page.keyboard.up('d');
    const s = await state(page);
    expect(s.playerX).toBe(s.walkLimitX);
  });

  test('the help button opens the Outside guide; desktop shows no touch buttons', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'desktop only');
    await enterWorld(page);
    await expect(page.getByRole('button', { name: 'Walk Left' })).toBeHidden();
    const help = page.getByRole('button', { name: 'How to Play' });
    await help.click();
    await expect(help).toHaveAttribute('aria-expanded', 'true');
    const guide = page.locator('#guide');
    await expect(guide).toBeVisible();
    // Outside only (its section heading is shown only where both sections are, on the title screen).
    await expect(guide.locator('.guide-section[data-for="world"]')).toBeVisible();
    await expect(guide.locator('.guide-section[data-for="island"]')).toBeHidden();
    await expect(guide.locator('.guide-section[data-for="world"] .guide-keys')).toBeVisible();
    await expect(guide.locator('.guide-section[data-for="world"] .guide-touch')).toBeHidden();
    await expect(guide).toContainText('Sprint');
    await page.keyboard.press('Escape');
    await expect(guide).toBeHidden();
    await expect(help).toBeFocused();
  });

  test('touch: hold the arrow buttons to walk', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await enterWorld(page, 'Male Builder');
    const right = page.getByRole('button', { name: 'Walk Right' });
    await expect(right).toBeVisible();
        for (const b of await page.locator('#hud .touch-button').all()) {
      const box = await b.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    const start = (await state(page)).playerX!;
    await right.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    await page.waitForTimeout(500);
    expect((await state(page)).anim).toBe('builder-m-walk');
    await right.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    const s = await state(page);
    expect(s.playerX!).toBeGreaterThan(start + 10);
    await expect.poll(async () => (await state(page)).anim).toBe('builder-m-idle');
    await page.screenshot({ path: 'test-results/screenshots/world-mobile.png' });
  });

  test('screen reader activation of a walk button takes a short step', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'buttons are shown on touch devices');
    await enterWorld(page);
    const start = (await state(page)).playerX!;
    // A click with detail 0 is what keyboard / assistive-tech activation produces.
    await page.getByRole('button', { name: 'Walk Right' }).dispatchEvent('click', { detail: 0 });
    await page.waitForTimeout(400);
    const moved = (await state(page)).playerX! - start;
    expect(moved).toBeGreaterThan(5);
    expect(moved).toBeLessThan(30);
  });

  test('reduced motion: no idle animation, camera does not ease', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enterWorld(page);
    const s = await state(page);
    expect(s.anim).toBeNull();
    expect(s.cameraLerp).toBe(1);
    // Parallax is motion too: every layer moves with the player.
    expect(s.layers.every((l) => l.scroll === 1 && l.offset === 0)).toBe(true);
    // The clouds hold still.
    const clouds = () => state(page).then((st) => st.backdrop.find((b) => b.id === 'clouds')!.tileX);
    const before = await clouds();
    await page.waitForTimeout(1_000);
    expect(await clouds()).toBe(before);
  });

  test('the clouds drift slowly', async ({ page }) => {
    await enterWorld(page);
    const clouds = () => state(page).then((st) => st.backdrop.find((b) => b.id === 'clouds')!.tileX!);
    const before = await clouds();
    await page.waitForTimeout(1_500);
    const drift = (await clouds()) - before;
    expect(drift).toBeGreaterThan(1); // about 4 px per second
    expect(drift).toBeLessThan(15);
  });
});
