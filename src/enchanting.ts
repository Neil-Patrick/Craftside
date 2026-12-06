// The enchanting table's rules (Java Edition), as pure functions over src/data/enchanting.ts: which levels the
// three offers can show for a bookshelf count, which of them a player level can take, and which enchantments
// (up to which level) an item can get from them. "Can" means possible on some roll, not how likely.
// Source: https://minecraft.wiki/w/Enchanting_mechanics (and the game's EnchantmentMenu rules).
import { ENCHANTMENTS, MAX_BOOKSHELVES, SLOTS, type EnchantmentDef, type ItemKind } from './data/enchanting';

/**
 * Every level each offer can show with this many bookshelves (top, middle, bottom), ascending.
 * base = 1 + rand(0..7) + floor(b/2) + rand(0..b); top max(1, base/3), middle base*2/3 + 1, bottom max(base, 2b).
 * An offer below its slot number (e.g. a middle offer of 1) is left empty by the game.
 */
export function offerLevels(bookshelves: number): number[][] {
  const b = Math.max(0, Math.min(MAX_BOOKSHELVES, Math.floor(bookshelves)));
  const sets = [new Set<number>(), new Set<number>(), new Set<number>()];
  for (let r = 0; r <= 7; r++) {
    for (let s = 0; s <= b; s++) {
      const base = 1 + r + Math.floor(b / 2) + s;
      sets[0].add(Math.max(1, Math.floor(base / 3)));
      sets[1].add(Math.floor((base * 2) / 3) + 1);
      sets[2].add(Math.max(base, b * 2));
    }
  }
  return sets.map((set, i) => [...set].filter((level) => level >= i + 1).sort((x, y) => x - y));
}

export interface Offer {
  label: string;
  lapis: number;
  levels: number;
  /** The levels this offer can show (the level required to take it). */
  shown: number[];
  /** Of those, the ones this player level can take: at least the shown level (and the levels paid). */
  usable: number[];
}

export function offers(bookshelves: number, playerLevel: number): Offer[] {
  return offerLevels(bookshelves).map((shown, i) => {
    const slot = SLOTS[i];
    return {
      ...slot,
      shown,
      usable: playerLevel >= slot.levels ? shown.filter((level) => level <= playerLevel) : [],
    };
  });
}

/**
 * The modified levels an offer of `level` can roll for an item: (level + 1 + rand(0..f) + rand(0..f)) times
 * 1 +- up to 0.15 (exclusive), rounded, at least 1; f = floor(enchantability / 4).
 */
export function modifiedRange(level: number, enchantability: number): [number, number] {
  const f = Math.floor(enchantability / 4);
  const low = level + 1;
  const high = level + 1 + 2 * f;
  return [Math.max(1, Math.round(low * 0.85)), Math.max(1, Math.round(high * 1.15 - 1e-9))];
}

const costAt = (c: EnchantmentDef['minCost'], level: number) => c.base + c.perLevel * (level - 1);

/** The level a modified level gives (the highest whose range holds it), or 0 for none. */
export function levelFor(enchantment: EnchantmentDef, modified: number): number {
  for (let level = enchantment.maxLevel; level >= 1; level--) {
    if (modified >= costAt(enchantment.minCost, level) && modified <= costAt(enchantment.maxCost, level)) return level;
  }
  return 0;
}

/** Every modified level reachable from these offer levels. */
function reachable(levels: readonly number[], enchantability: number): Set<number> {
  const out = new Set<number>();
  for (const level of levels) {
    const [lo, hi] = modifiedRange(level, enchantability);
    for (let m = lo; m <= hi; m++) out.add(m);
  }
  return out;
}

/** The highest level of this enchantment some roll gives (0: none). */
function bestLevel(enchantment: EnchantmentDef, modified: Set<number>): number {
  let best = 0;
  for (const m of modified) best = Math.max(best, levelFor(enchantment, m));
  return best;
}

const usableLevels = (bookshelves: number, playerLevel: number) => offers(bookshelves, playerLevel).flatMap((o) => o.usable);

export interface Needs {
  bookshelves: number;
  level: number;
}

export interface Result {
  enchantment: EnchantmentDef;
  /** Highest level possible now (0: not now). */
  level: number;
  /** Highest level the table can give this item at all (15 bookshelves, enough levels). */
  tableMax: number;
  /** When `level` is below `tableMax`: the bookshelves (the current ones if enough, else the fewest more) and the lowest player level that reach it. */
  needs: Needs | null;
  /** When not possible now (`level` 0): what level I takes. */
  firstNeeds: Needs | null;
  /** Levels above `tableMax` come from an anvil only (or a material with better enchantability). */
  anvilAbove: boolean;
}

export interface Report {
  /** Offered by the table for this item (possible now, or with more bookshelves or levels). */
  table: Result[];
  /** On this item from an anvil only. */
  anvil: EnchantmentDef[];
  /** Never from the table (loot, trades, fishing). */
  treasure: EnchantmentDef[];
}

/** What the table can give this item with these bookshelves at this player level. */
export function enchantingReport(kind: ItemKind, enchantability: number, bookshelves: number, playerLevel: number): Report {
  const isBook = kind === 'book';
  const now = reachable(usableLevels(bookshelves, playerLevel), enchantability);
  const best = reachable(offerLevels(MAX_BOOKSHELVES).flat(), enchantability);

  const report: Report = { table: [], anvil: [], treasure: [] };
  for (const enchantment of ENCHANTMENTS) {
    const onTable = !enchantment.treasure && (isBook || enchantment.table.includes(kind));
    if (!onTable) {
      if (isBook || enchantment.supported.includes(kind)) (enchantment.treasure ? report.treasure : report.anvil).push(enchantment);
      continue;
    }
    const level = bestLevel(enchantment, now);
    const tableMax = bestLevel(enchantment, best);
    const needs = level < tableMax ? requirements(enchantment, enchantability, tableMax, bookshelves) : null;
    const firstNeeds = level === 0 && tableMax > 0 ? requirements(enchantment, enchantability, 1, bookshelves) : null;
    report.table.push({ enchantment, level, tableMax, needs, firstNeeds, anvilAbove: tableMax < enchantment.maxLevel });
  }
  return report;
}

/**
 * What it takes to get this level, starting from the bookshelves there are: the lowest player level with them,
 * or else the fewest bookshelves more (and the lowest level there). Fewer shelves are never suggested. Worked
 * out once per case (dragging the slider redraws the report every step).
 */
const needsCache = new Map<string, Needs>();
function requirements(enchantment: EnchantmentDef, enchantability: number, target: number, from: number): Needs {
  const key = `${enchantment.id}:${enchantability}:${target}:${from}`;
  let needs = needsCache.get(key);
  if (!needs) needsCache.set(key, (needs = findRequirements(enchantment, enchantability, target, from)));
  return needs;
}

function findRequirements(enchantment: EnchantmentDef, enchantability: number, target: number, from: number): Needs {
  for (let b = Math.max(0, Math.min(MAX_BOOKSHELVES, Math.floor(from))); b <= MAX_BOOKSHELVES; b++) {
    const levels = offerLevels(b).flat().sort((x, y) => x - y);
    for (const level of levels) {
      if (bestLevel(enchantment, reachable(usableLevels(b, level), enchantability)) >= target) return { bookshelves: b, level };
    }
  }
  return { bookshelves: MAX_BOOKSHELVES, level: 30 };
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
/** Enchantment levels as the game shows them (I to V). */
export const roman = (level: number): string => ROMAN[level] ?? String(level);
