import { test, expect } from '@playwright/test';
import { ENCHANTMENTS } from '../src/data/enchanting';
import { enchantingReport, modifiedRange, offerLevels, offers } from '../src/enchanting';

// The enchanting table's rules (src/enchanting.ts) against known results from the Minecraft Wiki. Pure
// functions: no page, so they run once (desktop project).

test.describe('enchanting rules', () => {
  test.skip(() => test.info().project.name !== 'desktop', 'no browser needed');

  const range = (values: number[]) => [values[0], values.at(-1)];
  const levelOf = (report: ReturnType<typeof enchantingReport>, id: string) => report.table.find((r) => r.enchantment.id === id);

  test('offer levels by bookshelves: 15 shelves always make the bottom offer 30', () => {
    const at15 = offerLevels(15);
    expect(range(at15[0])).toEqual([2, 10]);
    expect(range(at15[1])).toEqual([6, 21]);
    expect(at15[2]).toEqual([30]);
    // With none, offers below their slot number stay empty (a middle offer needs 2, the bottom 3).
    const at0 = offerLevels(0);
    expect(range(at0[0])).toEqual([1, 2]);
    expect(range(at0[1])).toEqual([2, 6]);
    expect(range(at0[2])).toEqual([3, 8]);
    expect(range(offerLevels(10)[2])).toEqual([20, 23]);
    expect(offerLevels(99)).toEqual(at15); // more than 15 count as 15
  });

  test('the player level limits which offers can be taken', () => {
    const [top, middle, bottom] = offers(15, 20);
    expect(top.usable.at(-1)).toBe(10);
    expect(middle.usable.at(-1)).toBe(20);
    expect(bottom.usable).toEqual([]);
    expect(offers(15, 30)[2].usable).toEqual([30]);
    expect(offers(15, 1)[1].usable).toEqual([]); // the middle offer costs 2 levels
  });

  test('modified level: +-15 % around the offer plus the enchantability bonus', () => {
    expect(modifiedRange(30, 10)).toEqual([26, 40]); // diamond: (31 + 4) * 1.15 = 40.25
    expect(modifiedRange(30, 22)).toEqual([26, 47]); // gold tools
    expect(modifiedRange(30, 1)).toEqual([26, 36]);
  });

  test('best levels at 15 bookshelves and level 30 match the known limits', () => {
    const best = (kind: Parameters<typeof enchantingReport>[0], ench: number, id: string) => levelOf(enchantingReport(kind, ench, 15, 30), id)?.level;
    expect(best('pickaxe', 10, 'efficiency')).toBe(4); // diamond: no Efficiency V from the table
    expect(best('pickaxe', 14, 'efficiency')).toBe(5); // iron can
    expect(best('pickaxe', 22, 'efficiency')).toBe(5);
    expect(best('sword', 10, 'sharpness')).toBe(4);
    expect(best('sword', 14, 'sharpness')).toBe(4); // iron: at most 43, Sharpness V needs 45
    expect(best('sword', 22, 'sharpness')).toBe(5); // gold only
    expect(best('chestplate', 10, 'protection')).toBe(4);
    expect(best('pickaxe', 10, 'fortune')).toBe(3);
    expect(best('pickaxe', 10, 'unbreaking')).toBe(3);
    expect(best('helmet', 10, 'aqua_affinity')).toBe(1);
  });

  test('what an item gets from the table, from an anvil only, and never', () => {
    const axe = enchantingReport('axe', 10, 15, 30);
    expect(axe.table.map((r) => r.enchantment.id).sort()).toEqual(['efficiency', 'fortune', 'silk_touch', 'unbreaking']);
    expect(axe.anvil.map((e) => e.id)).toEqual(expect.arrayContaining(['sharpness', 'smite', 'bane_of_arthropods']));
    expect(axe.treasure.map((e) => e.id)).toEqual(['mending', 'vanishing_curse']);

    const spear = enchantingReport('spear', 14, 15, 30).table.map((r) => r.enchantment.id).sort();
    expect(spear).toEqual(['bane_of_arthropods', 'fire_aspect', 'knockback', 'looting', 'lunge', 'sharpness', 'smite', 'unbreaking']);
    const mace = enchantingReport('mace', 15, 15, 30);
    expect(mace.table.map((r) => r.enchantment.id).sort()).toEqual(['breach', 'density', 'unbreaking']);
    expect(mace.treasure.map((e) => e.id)).toContain('wind_burst');
    expect(enchantingReport('helmet', 10, 15, 30).anvil.map((e) => e.id)).toEqual(['thorns']);

    const book = enchantingReport('book', 1, 15, 30);
    expect(book.table).toHaveLength(ENCHANTMENTS.filter((e) => !e.treasure).length);
    expect(book.treasure).toHaveLength(7);
    expect(book.anvil).toEqual([]);
  });

  test('says what it takes when the level is not reachable yet', () => {
    const none = levelOf(enchantingReport('pickaxe', 10, 0, 0), 'efficiency')!;
    expect(none.level).toBe(0);
    // The requirement is for the best level (Efficiency IV on diamond): exactly enough, and no fewer shelves do.
    const { bookshelves, level } = none.needs!;
    expect(levelOf(enchantingReport('pickaxe', 10, bookshelves, level), 'efficiency')!.level).toBe(4);
    expect(levelOf(enchantingReport('pickaxe', 10, bookshelves, level - 1), 'efficiency')!.level).toBeLessThan(4);
    expect(levelOf(enchantingReport('pickaxe', 10, bookshelves - 1, 30), 'efficiency')!.level).toBeLessThan(4);

    const low = levelOf(enchantingReport('pickaxe', 10, 0, 30), 'efficiency')!;
    expect(low.level).toBeLessThan(4);
    expect(low.needs!.bookshelves).toBeGreaterThan(0);

    // Starting from the shelves there are: with 15, only a level is needed (never fewer shelves).
    const withShelves = levelOf(enchantingReport('pickaxe', 10, 15, 0), 'unbreaking')!;
    expect(withShelves.firstNeeds).toEqual({ bookshelves: 15, level: 2 });

    const top = levelOf(enchantingReport('pickaxe', 10, 15, 30), 'efficiency')!;
    expect(top.needs).toBeNull();
    expect(top.anvilAbove).toBe(true); // Efficiency V on diamond: anvil only
    expect(levelOf(enchantingReport('pickaxe', 22, 15, 30), 'efficiency')!.anvilAbove).toBe(false);
  });
});
