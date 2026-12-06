// The anvil's enchantment rules (Java Edition 26.3) and an optimizer for the order to combine enchanted books
// onto an item. Pure functions over src/data/enchanting.ts, no DOM.
// Rules from the game's anvil (AnvilMenu.createResult) as described on https://minecraft.wiki/w/Anvil_mechanics:
// - cost = penalty(left) + penalty(right) + for each enchantment on the right (the sacrifice):
//   - applicable (the target is a book, or the item supports it) and no conflict with the target's enchantments:
//     new level = same level on both ? that + 1 (capped at max) : the higher one; cost += new level * multiplier
//     (the enchantment's anvil_cost, or max(1, floor(anvil_cost / 2)) when the sacrifice is a book);
//   - conflicting: + 1 per conflicting enchantment on the target, not transferred;
//   - not supported by the item: free, not transferred (and nothing applicable at all: the anvil refuses).
// - penalty(prior work n) = 2^n - 1; the result's prior work is max(left, right) + 1.
// - A step costing 40 levels or more is "Too Expensive!" in survival.
// Not modeled: repairs, renaming, item + item of the same kind, items with enchantments already on them.
import { ENCHANTMENTS, type EnchantmentDef, type ItemKind } from './data/enchanting';
import { roman } from './enchanting';

/** A step at this cost or more is refused in survival ("Too Expensive!"). */
export const TOO_EXPENSIVE = 40;
/** More books than this would make the optimizer slow (no item takes this many compatible enchantments). */
export const MAX_BOOKS = 12;

const BY_ID = new Map(ENCHANTMENTS.map((en) => [en.id, en]));

/** An enchantment by id (throws for an unknown id: the ids come from our own data). */
export function enchantmentById(id: string): EnchantmentDef {
  const en = BY_ID.get(id);
  if (!en) throw new RangeError(`Unknown enchantment: ${id}`);
  return en;
}

/** Levels per enchantment level when it comes from an item (the game's anvil_cost). */
export const anvilCost = (en: EnchantmentDef): number => en.anvilCost;
/** Levels per enchantment level when it comes from an enchanted book: half the item cost, at least 1. */
export const bookMultiplier = (en: EnchantmentDef): number => Math.max(1, Math.floor(en.anvilCost / 2));
/** The prior work penalty: 0, 1, 3, 7, 15, 31, 63 levels for 0 to 6 earlier anvil uses. */
export const penalty = (priorWork: number): number => 2 ** priorWork - 1;

/**
 * Experience points needed to go from level 0 to `levels` (the game's formula).
 * 0-16: L^2 + 6L; 17-31: 2.5L^2 - 40.5L + 360; 32+: 4.5L^2 - 162.5L + 2220.
 */
export function xpForLevels(levels: number): number {
  const l = levels;
  if (l <= 16) return l * l + 6 * l;
  if (l <= 31) return 2.5 * l * l - 40.5 * l + 360;
  return 4.5 * l * l - 162.5 * l + 2220;
}

/**
 * Whether two enchantments cannot be on one item. The game checks both ways: a conflicts with b when a's
 * exclusive set holds b or b's holds a. Every set in the game is shared by all its members, except Riptide's:
 * Riptide's set is {Loyalty, Channeling}, and those two have none, so Loyalty and Channeling go together.
 */
export function conflicts(a: EnchantmentDef, b: EnchantmentDef): boolean {
  if (a.id === b.id || !a.exclusive || a.exclusive !== b.exclusive) return false;
  if (a.exclusive === 'riptide') return a.id === 'riptide' || b.id === 'riptide';
  return true;
}

/** Whether an item kind can hold this enchantment (anvil rules: the game's supported items). */
export const canApply = (kind: ItemKind, en: EnchantmentDef): boolean => en.supported.includes(kind);

export interface PieceEnchantment {
  id: string;
  level: number;
}

/** Something in an anvil slot: the item (with what it has got so far) or an enchanted book. */
export interface Piece {
  kind: 'item' | 'book';
  /** The item's name, or the book's enchantments ("Sharpness V + Mending"). */
  label: string;
  /** For kind 'item': which item, for the supported-items check. */
  item?: ItemKind;
  enchantments: PieceEnchantment[];
  /** Earlier anvil uses (the game stores the penalty, 2^n - 1). */
  priorWork: number;
}

/** "Sharpness V", or just "Mending" for an enchantment with one level (as the game shows it). */
export function enchantmentLabel(e: PieceEnchantment): string {
  const en = enchantmentById(e.id);
  return en.maxLevel === 1 ? en.name : `${en.name} ${roman(e.level)}`;
}

const bookLabel = (enchantments: readonly PieceEnchantment[]) => enchantments.map(enchantmentLabel).join(' + ');

export interface Combined {
  /** Levels the anvil asks for. */
  cost: number;
  /** cost >= 40: refused in survival. */
  tooExpensive: boolean;
  result: Piece;
}

/**
 * Puts `right` (the sacrifice) onto `left` (the target) in an anvil. Null when the anvil refuses: nothing on
 * the sacrifice can go onto the target. The sacrifice must be an enchanted book (item + item is not modeled).
 */
export function combine(left: Piece, right: Piece): Combined | null {
  if (right.kind !== 'book') throw new RangeError('The sacrifice must be an enchanted book');
  const levels = new Map(left.enchantments.map((e) => [e.id, e.level]));
  let cost = penalty(left.priorWork) + penalty(right.priorWork);
  let applied = false;
  for (const { id, level } of right.enchantments) {
    const en = enchantmentById(id);
    const had = levels.get(id) ?? 0;
    const next = Math.min(en.maxLevel, had === level ? level + 1 : Math.max(level, had));
    let ok = left.kind === 'book' || (left.item !== undefined && canApply(left.item, en));
    for (const other of levels.keys()) {
      if (conflicts(en, enchantmentById(other))) {
        ok = false;
        cost += 1;
      }
    }
    if (!ok) continue;
    applied = true;
    levels.set(id, next);
    cost += next * bookMultiplier(en);
  }
  if (!applied) return null;
  const enchantments = [...levels].map(([id, level]) => ({ id, level }));
  return {
    cost,
    tooExpensive: cost >= TOO_EXPENSIVE,
    result: {
      ...left,
      label: left.kind === 'item' ? left.label : bookLabel(enchantments),
      enchantments,
      priorWork: Math.max(left.priorWork, right.priorWork) + 1,
    },
  };
}

/** A fresh enchanted book (from the table, a trade or loot: prior work 0). */
export function bookPiece(id: string, level: number): Piece {
  const enchantments = [{ id, level }];
  return { kind: 'book', label: bookLabel(enchantments), enchantments, priorWork: 0 };
}

export interface BookRequest {
  enchantment: string;
  level: number;
}

export interface AnvilInput {
  /** The item, without enchantments; priorWork = earlier anvil uses (0 to 6). */
  item: { name: string; kind: ItemKind; priorWork: number };
  /** One fresh book per wanted enchantment. */
  books: readonly BookRequest[];
}

/** 'levels': fewest levels in total. 'xp': least experience in total. */
export type AnvilMode = 'levels' | 'xp';

export interface Step {
  left: Piece;
  right: Piece;
  cost: number;
  /** Experience points for `cost` levels, counted from level 0. */
  xp: number;
  tooExpensive: boolean;
  result: Piece;
}

export interface Plan {
  /** In the order to do them: book merges first, then onto the item. */
  steps: Step[];
  totals: { levels: number; xp: number; maxStep: number; finalPriorWork: number };
  /** No step is Too Expensive. */
  possible: boolean;
  /** The finished item. */
  result: Piece;
}

/** Why these books cannot all go onto this item (empty: fine). Labels for the UI's messages. */
export function requestProblems(input: AnvilInput): string[] {
  const problems: string[] = [];
  const seen: EnchantmentDef[] = [];
  if (input.books.length > MAX_BOOKS) problems.push(`At most ${MAX_BOOKS} books.`);
  for (const book of input.books) {
    const en = BY_ID.get(book.enchantment);
    if (!en) {
      problems.push(`Unknown enchantment: ${book.enchantment}.`);
      continue;
    }
    if (!Number.isInteger(book.level) || book.level < 1 || book.level > en.maxLevel) problems.push(`${en.name}: no level ${book.level}.`);
    if (!canApply(input.item.kind, en)) problems.push(`${en.name} cannot go on this item.`);
    for (const other of seen) {
      if (other.id === en.id) problems.push(`${en.name} is listed twice.`);
      else if (conflicts(en, other)) problems.push(`${en.name} and ${other.name} cannot be together.`);
    }
    seen.push(en);
  }
  return problems;
}

/**
 * The best order to put these books onto the item, by `mode`. Order of preference: no Too Expensive step
 * (fewest such steps if none avoids them), then the fewest levels or least experience, then the lowest prior
 * work on the finished item. "Least experience" counts each step's levels as if gathered from level 0 (a
 * level costs more experience the higher you are, so this favors many small steps over one big one; the real
 * cost depends on the player's level at each step). Throws a RangeError for input with requestProblems.
 *
 * How: every enchantment is wanted once and none conflict, so a merged piece is fully described by which
 * books are in it and whether the item is (the left side of every merge that has it). Its cost so far and
 * the cost of later merges depend only on that set and its prior work. So, for each set of books (bitmask)
 * and each prior work, keep the cheapest way to build it: book-only pieces from two smaller book-only
 * pieces, item pieces from a smaller item piece (left) and a book-only piece (right). Prior work states that
 * are no better than one with lower prior work are dropped (lower prior work is never worse later).
 * About 3^n splits: 9 books (the most one item takes) run in about 5 to 20 ms.
 */
export function bestOrder(input: AnvilInput, mode: AnvilMode): Plan {
  const problems = requestProblems(input);
  if (problems.length > 0) throw new RangeError(problems.join(' '));
  const { item, books } = input;
  const n = books.length;
  const full = (1 << n) - 1;
  const p0 = Math.max(0, Math.floor(item.priorWork));
  const P = p0 + n + 1; // prior work never exceeds the item's plus one per merge

  // Levels the books in each set add when they are the sacrifice (always a book: book multiplier).
  const weight = new Int32Array(1 << n);
  for (let m = 1; m <= full; m++) {
    const i = 31 - Math.clz32(m & -m);
    const b = books[i];
    weight[m] = weight[m & (m - 1)] + b.level * bookMultiplier(enchantmentById(b.enchantment));
  }

  // States per side (0: book-only, 1: with the item), index mask * P + priorWork. Score: (too expensive steps, cost).
  const size = (1 << n) * P;
  const bad = [new Int32Array(size).fill(-1), new Int32Array(size).fill(-1)]; // -1: no state
  const score = [new Float64Array(size), new Float64Array(size)];
  const from = [new Int32Array(size), new Int32Array(size)]; // left mask
  const pws = [new Int32Array(size), new Int32Array(size)]; // left prior work * P + right prior work
  // The range of prior work with states, per side and mask (empty: lo > hi), to skip empty states quickly.
  const lo = [new Int32Array(1 << n).fill(P), new Int32Array(1 << n).fill(P)];
  const hi = [new Int32Array(1 << n).fill(-1), new Int32Array(1 << n).fill(-1)];

  for (let i = 0; i < n; i++) {
    bad[0][(1 << i) * P] = 0;
    lo[0][1 << i] = hi[0][1 << i] = 0;
  }
  bad[1][p0] = 0;
  lo[1][0] = hi[1][0] = p0;

  const better = (b1: number, s1: number, b2: number, s2: number) => b1 < b2 || (b1 === b2 && s1 < s2);

  /** Tries left (side, mask a) + right (book-only, mask r) into (side, a | r). */
  const merge = (side: 0 | 1, a: number, r: number) => {
    const target = (a | r) * P;
    const wr = weight[r];
    for (let pa = lo[side][a]; pa <= hi[side][a]; pa++) {
      const ia = a * P + pa;
      const ba = bad[side][ia];
      if (ba < 0) continue;
      for (let pb = lo[0][r]; pb <= hi[0][r]; pb++) {
        const ib = r * P + pb;
        const bb = bad[0][ib];
        if (bb < 0) continue;
        const cost = penalty(pa) + penalty(pb) + wr;
        const pw = Math.max(pa, pb) + 1;
        if (pw >= P) continue;
        const nb = ba + bb + (cost >= TOO_EXPENSIVE ? 1 : 0);
        const ns = score[side][ia] + score[0][ib] + (mode === 'xp' ? xpForLevels(cost) : cost);
        const t = target + pw;
        if (bad[side][t] < 0 || better(nb, ns, bad[side][t], score[side][t])) {
          bad[side][t] = nb;
          score[side][t] = ns;
          from[side][t] = a;
          pws[side][t] = pa * P + pb;
        }
      }
    }
  };

  /** Drops states no better than one with lower prior work, and notes the range of those left. */
  const prune = (side: 0 | 1, m: number) => {
    let bestB = -1;
    let bestS = 0;
    for (let pw = 0; pw < P; pw++) {
      const t = m * P + pw;
      if (bad[side][t] < 0) continue;
      if (bestB >= 0 && !better(bad[side][t], score[side][t], bestB, bestS)) bad[side][t] = -1;
      else {
        bestB = bad[side][t];
        bestS = score[side][t];
        lo[side][m] = Math.min(lo[side][m], pw);
        hi[side][m] = pw;
      }
    }
  };

  // Submasks are smaller numbers, so increasing order has every part ready before the whole.
  for (let m = 1; m <= full; m++) {
    if (m & (m - 1)) {
      // Book-only: every ordered split into two non-empty parts.
      for (let a = (m - 1) & m; a > 0; a = (a - 1) & m) merge(0, a, m ^ a);
      prune(0, m);
    }
    // With the item: the item piece (books a, maybe none) on the left, the other books on the right.
    for (let a = (m - 1) & m; ; a = (a - 1) & m) {
      merge(1, a, m ^ a);
      if (a === 0) break;
    }
    prune(1, m);
  }

  // The best finished item: fewest Too Expensive steps, then score, then prior work.
  let best = -1;
  for (let pw = 0; pw < P; pw++) {
    const t = full * P + pw;
    if (bad[1][t] < 0) continue;
    if (best < 0 || better(bad[1][t], score[1][t], bad[1][best], score[1][best])) best = t;
  }

  // Rebuild the merge tree with the real rules, right part (books) first so book merges come before the item.
  const steps: Step[] = [];
  const build = (side: 0 | 1, m: number, pw: number): Piece => {
    if (side === 1 && m === 0) return { kind: 'item', label: item.name, item: item.kind, enchantments: [], priorWork: p0 };
    if (side === 0 && (m & (m - 1)) === 0) {
      const b = books[31 - Math.clz32(m)];
      return bookPiece(b.enchantment, b.level);
    }
    const t = m * P + pw;
    const a = from[side][t];
    const right = build(0, m ^ a, pws[side][t] % P);
    const left = build(side, a, Math.floor(pws[side][t] / P));
    const done = combine(left, right);
    if (!done) throw new Error('Anvil plan: a merge was refused'); // cannot happen with requestProblems empty
    steps.push({ left, right, cost: done.cost, xp: xpForLevels(done.cost), tooExpensive: done.tooExpensive, result: done.result });
    return done.result;
  };
  const result = build(1, full, best - full * P);

  const totals = { levels: 0, xp: 0, maxStep: 0, finalPriorWork: result.priorWork };
  for (const s of steps) {
    totals.levels += s.cost;
    totals.xp += s.xp;
    totals.maxStep = Math.max(totals.maxStep, s.cost);
  }
  return { steps, totals, possible: steps.every((s) => !s.tooExpensive), result };
}
