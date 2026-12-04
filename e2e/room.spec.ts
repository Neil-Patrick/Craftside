import { test, expect } from '@playwright/test';
import { enterRoom, hasHorizontalOverflow, state, trackProblems, WIDTHS } from './helpers';

const ROOM_HEIGHT_PX = 128; // 8 tiles x 16px, see src/data/room.json

test.describe('room', () => {
  test('loads with textures, no errors, focus moves to the room', async ({ page }) => {
    const problems = trackProblems(page);
    await enterRoom(page);
    const s = await state(page);
    expect(s.missingTextures).toEqual([]);
    expect(s.soundsMissing).toBe(0);
    expect(s.decorCount).toBeGreaterThan(0);
    expect(s.anim).toBe('builder-f-idle');
    await expect(page.locator('#hud-title')).toBeFocused();
    await expect(page.locator('#game canvas')).toHaveCount(1);
    await expect(page.locator('#game-status')).toHaveText('');
    expect(problems).toEqual([]);
  });

  test('the player enters through the door, which shuts behind them', async ({ page }) => {
    await enterRoom(page);
    const s = await state(page);
    expect(s.playerX).toBe(s.doorX);
    await expect.poll(async () => (await state(page)).doorFrame).toBe(0); // closed
    expect((await state(page)).soundsPlayed).toContain('door-close');
    // The player starts at the door, but "Press E to leave" waits until they have walked away.
    expect(s.doorNear).toBe(false);
    await expect(page.locator('#interact-prompt')).toBeHidden();
    await page.screenshot({ path: 'test-results/screenshots/room-spawn.png' });
  });

  test('parallax: far layer slower, near layer faster than the player', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterRoom(page);
    const s = await state(page);
    const scroll = Object.fromEntries(s.layers.map((l) => [l.id, l.scroll]));
    expect(scroll).toEqual({ back: 0.85, main: 1, front: 1.2 });
    await page.keyboard.down('d');
    await expect.poll(async () => (await state(page)).scrollX, { timeout: 5_000 }).toBeGreaterThan(40);
    await page.keyboard.up('d');
    await page.screenshot({ path: 'test-results/screenshots/room-parallax.png' });
  });

  test('crisp pixels: whole-number zoom, pixelated canvas, room fits the height', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'widths are set explicitly on desktop');
    await enterRoom(page);
    for (const [width, height] of [...WIDTHS.map((w) => [w, 800]), [740, 360], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      const s = await state(page);
      expect(Number.isInteger(s.zoom), `zoom at ${width}x${height}`).toBe(true);
      if (width === 740) expect(s.zoom, 'short landscape phones still get 2x pixels').toBe(2);
      // Whole room fits, or at least 80% of it on short screens (see fitZoom in src/game/start.ts)
      expect(s.zoom * ROOM_HEIGHT_PX * 0.8).toBeLessThanOrEqual(height);
      const css = await page.locator('#game canvas').evaluate((c) => ({
        rendering: getComputedStyle(c).imageRendering,
        w: c.getBoundingClientRect().width,
        canvasW: (c as HTMLCanvasElement).width,
      }));
      expect(css.rendering).toBe('pixelated');
      expect(css.w).toBe(css.canvasW * s.zoom);
      expect(await hasHorizontalOverflow(page), `h-scroll at ${width}px`).toBe(false);
      await page.screenshot({ path: `test-results/screenshots/room-${width}x${height}.png` });
    }
  });

  test('keyboard: D/A and arrow keys walk, facing flips, idle on release', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterRoom(page);
    const start = (await state(page)).playerX;

    await page.keyboard.down('d');
    await page.waitForTimeout(500);
    let s = await state(page);
    expect(s.anim).toBe('builder-f-walk');
    expect(s.soundsPlayed).toContain('step');
    await page.keyboard.up('d');
    s = await state(page);
    expect(s.playerX).toBeGreaterThan(start + 10);
    expect(s.facingLeft).toBe(false);
    await expect.poll(async () => (await state(page)).anim).toBe('builder-f-idle');

    const mid = s.playerX;
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(400);
    await page.keyboard.up('ArrowLeft');
    s = await state(page);
    expect(s.playerX).toBeLessThan(mid - 10);
    expect(s.facingLeft).toBe(true);
    await page.screenshot({ path: 'test-results/screenshots/room-walk-left.png' });
  });

  test('the player cannot walk through the side walls', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterRoom(page);
    await page.keyboard.down('a');
    await page.waitForTimeout(2500);
    await page.keyboard.up('a');
    expect((await state(page)).playerX).toBe(24); // first column is wall: 16px + half the sprite
  });

  test('desktop shows the key hint, not touch buttons', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'desktop only');
    await enterRoom(page);
    await expect(page.locator('.hint-keys')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Walk left' })).toBeHidden();
  });

  test('touch: hold the arrow buttons to walk', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await enterRoom(page, 'Male builder');
    const right = page.getByRole('button', { name: 'Walk right' });
    await expect(right).toBeVisible();
    await expect(page.locator('.hint-touch')).toBeVisible();
    for (const b of await page.locator('.touch-button').all()) {
      const box = await b.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    const start = (await state(page)).playerX;
    await right.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    await page.waitForTimeout(500);
    expect((await state(page)).anim).toBe('builder-m-walk');
    await right.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    const s = await state(page);
    expect(s.playerX).toBeGreaterThan(start + 10);
    await expect.poll(async () => (await state(page)).anim).toBe('builder-m-idle');
    await page.screenshot({ path: 'test-results/screenshots/room-mobile.png' });
  });

  test('screen reader activation of a walk button takes a short step', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'buttons are shown on touch devices');
    await enterRoom(page);
    const start = (await state(page)).playerX;
    // A click with detail 0 is what keyboard / assistive-tech activation produces.
    await page.getByRole('button', { name: 'Walk right' }).dispatchEvent('click', { detail: 0 });
    await page.waitForTimeout(400);
    const moved = (await state(page)).playerX - start;
    expect(moved).toBeGreaterThan(5);
    expect(moved).toBeLessThan(30);
  });

  test('reduced motion: no idle animation, camera does not ease', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enterRoom(page);
    const s = await state(page);
    expect(s.anim).toBeNull();
    expect(s.cameraLerp).toBe(1);
    // Parallax is motion too: every layer moves with the player.
    expect(s.layers.every((l) => l.scroll === 1 && l.offset === 0)).toBe(true);
  });
});
