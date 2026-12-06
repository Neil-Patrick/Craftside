// The enchanting table and anvil, Java Edition 26.3: what it can offer, for which items, at which levels. Values from the
// game's own data (data/minecraft/enchantment/*.json and the enchantable item tags in the 26.3 jar) and, for
// enchantability (set in the game's code), https://minecraft.wiki/w/Enchanting_mechanics and /w/Spear.
// Data only; the formulas are in src/enchanting.ts (table) and src/anvil.ts (anvil).

/** Item kinds the table can enchant. Shears, shields, elytra, brushes and the like have no enchantability: never. */
export type ItemKind =
  | 'helmet'
  | 'chestplate'
  | 'leggings'
  | 'boots'
  | 'sword'
  | 'spear'
  | 'axe'
  | 'pickaxe'
  | 'shovel'
  | 'hoe'
  | 'mace'
  | 'bow'
  | 'crossbow'
  | 'trident'
  | 'fishing_rod'
  | 'book';

export interface Material {
  id: string;
  label: string;
  enchantability: number;
  /** Icon file prefix (item/<prefix>_<kind>.png); the name differs from the id for wood and gold. */
  icon: string;
}

export interface ItemDef {
  kind: ItemKind;
  label: string;
  /** Materials to choose from, or one fixed enchantability (bow, book, ...). */
  materials?: readonly Material[];
  enchantability?: number;
  /** Icon in public/assets/mc/item/ for items without materials. */
  icon?: string;
}

const ARMOR: readonly Material[] = [
  { id: 'leather', label: 'Leather', enchantability: 15, icon: 'leather' },
  { id: 'copper', label: 'Copper', enchantability: 8, icon: 'copper' },
  { id: 'chainmail', label: 'Chainmail', enchantability: 12, icon: 'chainmail' },
  { id: 'iron', label: 'Iron', enchantability: 9, icon: 'iron' },
  { id: 'gold', label: 'Gold', enchantability: 25, icon: 'golden' },
  { id: 'diamond', label: 'Diamond', enchantability: 10, icon: 'diamond' },
  { id: 'netherite', label: 'Netherite', enchantability: 15, icon: 'netherite' },
];
/** The turtle shell is a helmet only. */
export const TURTLE: Material = { id: 'turtle', label: 'Turtle Shell', enchantability: 9, icon: 'turtle' };

const TOOLS: readonly Material[] = [
  { id: 'wood', label: 'Wood', enchantability: 15, icon: 'wooden' },
  { id: 'stone', label: 'Stone', enchantability: 5, icon: 'stone' },
  { id: 'copper', label: 'Copper', enchantability: 13, icon: 'copper' },
  { id: 'iron', label: 'Iron', enchantability: 14, icon: 'iron' },
  { id: 'gold', label: 'Gold', enchantability: 22, icon: 'golden' },
  { id: 'diamond', label: 'Diamond', enchantability: 10, icon: 'diamond' },
  { id: 'netherite', label: 'Netherite', enchantability: 15, icon: 'netherite' },
];

export const ITEMS: readonly ItemDef[] = [
  { kind: 'helmet', label: 'Helmet', materials: [...ARMOR, TURTLE] },
  { kind: 'chestplate', label: 'Chestplate', materials: ARMOR },
  { kind: 'leggings', label: 'Leggings', materials: ARMOR },
  { kind: 'boots', label: 'Boots', materials: ARMOR },
  { kind: 'sword', label: 'Sword', materials: TOOLS },
  { kind: 'spear', label: 'Spear', materials: TOOLS },
  { kind: 'axe', label: 'Axe', materials: TOOLS },
  { kind: 'pickaxe', label: 'Pickaxe', materials: TOOLS },
  { kind: 'shovel', label: 'Shovel', materials: TOOLS },
  { kind: 'hoe', label: 'Hoe', materials: TOOLS },
  { kind: 'mace', label: 'Mace', enchantability: 15, icon: 'mace' },
  { kind: 'bow', label: 'Bow', enchantability: 1, icon: 'bow' },
  { kind: 'crossbow', label: 'Crossbow', enchantability: 1, icon: 'crossbow_standby' },
  { kind: 'trident', label: 'Trident', enchantability: 1, icon: 'trident' },
  { kind: 'fishing_rod', label: 'Fishing Rod', enchantability: 1, icon: 'fishing_rod' },
  { kind: 'book', label: 'Book', enchantability: 1, icon: 'book' },
];

/** The game's enchantable item tags, as item kinds (books take every table enchantment: hardcoded in the game). */
const ARMOR_KINDS: readonly ItemKind[] = ['helmet', 'chestplate', 'leggings', 'boots'];
const MINING: readonly ItemKind[] = ['axe', 'pickaxe', 'shovel', 'hoe'];
const MELEE: readonly ItemKind[] = ['sword', 'spear'];
const DURABILITY: readonly ItemKind[] = [...ARMOR_KINDS, ...MELEE, ...MINING, 'mace', 'bow', 'crossbow', 'trident', 'fishing_rod'];

/** Enchantments that cannot be together on one item (the game's exclusive sets). */
export type ExclusiveSet = 'armor' | 'damage' | 'mining' | 'boots' | 'bow' | 'crossbow' | 'riptide';
export const EXCLUSIVE_LABELS: Record<ExclusiveSet, string> = {
  armor: 'Protection Types',
  damage: 'Damage Types',
  mining: 'Fortune or Silk Touch',
  boots: 'Depth Strider or Frost Walker',
  bow: 'Infinity or Mending',
  crossbow: 'Multishot or Piercing',
  riptide: 'Riptide, Loyalty or Channeling',
};

/** Level n's cost: base + perLevel * (n - 1). */
export interface Cost {
  base: number;
  perLevel: number;
}

export interface EnchantmentDef {
  id: string;
  name: string;
  maxLevel: number;
  /** Chance to be picked among the candidates (relative). */
  weight: number;
  /** The game's anvil_cost: levels per enchantment level when added from an item (half, at least 1, from a book). */
  anvilCost: number;
  /** The range of the modified level (see src/enchanting.ts) that gives each level. */
  minCost: Cost;
  maxCost: Cost;
  /** Items the table offers it for (the game's primary items). */
  table: readonly ItemKind[];
  /** Items it can be on at all (the game's supported items): the rest of these get it from an anvil only. */
  supported: readonly ItemKind[];
  /** Never from the table: found in loot, trades and fishing only. */
  treasure?: boolean;
  exclusive?: ExclusiveSet;
}

const e = (
  id: string,
  name: string,
  maxLevel: number,
  weight: number,
  anvilCost: number,
  min: [number, number],
  max: [number, number],
  table: readonly ItemKind[],
  more: { supported?: readonly ItemKind[]; treasure?: boolean; exclusive?: ExclusiveSet } = {},
): EnchantmentDef => ({
  id,
  name,
  maxLevel,
  weight,
  anvilCost,
  minCost: { base: min[0], perLevel: min[1] },
  maxCost: { base: max[0], perLevel: max[1] },
  table: more.treasure ? [] : table,
  supported: more.supported ?? table,
  treasure: more.treasure,
  exclusive: more.exclusive,
});

export const ENCHANTMENTS: readonly EnchantmentDef[] = [
  // Armor
  e('protection', 'Protection', 4, 10, 1, [1, 11], [12, 11], ARMOR_KINDS, { exclusive: 'armor' }),
  e('fire_protection', 'Fire Protection', 4, 5, 2, [10, 8], [18, 8], ARMOR_KINDS, { exclusive: 'armor' }),
  e('blast_protection', 'Blast Protection', 4, 2, 4, [5, 8], [13, 8], ARMOR_KINDS, { exclusive: 'armor' }),
  e('projectile_protection', 'Projectile Protection', 4, 5, 2, [3, 6], [9, 6], ARMOR_KINDS, { exclusive: 'armor' }),
  e('thorns', 'Thorns', 3, 1, 8, [10, 20], [60, 20], ['chestplate'], { supported: ARMOR_KINDS }),
  e('respiration', 'Respiration', 3, 2, 4, [10, 10], [40, 10], ['helmet']),
  e('aqua_affinity', 'Aqua Affinity', 1, 2, 4, [1, 0], [41, 0], ['helmet']),
  e('feather_falling', 'Feather Falling', 4, 5, 2, [5, 6], [11, 6], ['boots']),
  e('depth_strider', 'Depth Strider', 3, 2, 4, [10, 10], [25, 10], ['boots'], { exclusive: 'boots' }),
  e('frost_walker', 'Frost Walker', 2, 2, 4, [10, 10], [25, 10], ['boots'], { treasure: true, supported: ['boots'], exclusive: 'boots' }),
  e('soul_speed', 'Soul Speed', 3, 1, 8, [10, 10], [25, 10], [], { treasure: true, supported: ['boots'] }),
  e('swift_sneak', 'Swift Sneak', 3, 1, 8, [25, 25], [75, 25], [], { treasure: true, supported: ['leggings'] }),
  // Melee
  e('sharpness', 'Sharpness', 5, 10, 1, [1, 11], [21, 11], MELEE, { supported: [...MELEE, 'axe'], exclusive: 'damage' }),
  e('smite', 'Smite', 5, 5, 2, [5, 8], [25, 8], MELEE, { supported: [...MELEE, 'axe', 'mace'], exclusive: 'damage' }),
  e('bane_of_arthropods', 'Bane of Arthropods', 5, 5, 2, [5, 8], [25, 8], MELEE, { supported: [...MELEE, 'axe', 'mace'], exclusive: 'damage' }),
  e('knockback', 'Knockback', 2, 5, 2, [5, 20], [55, 20], MELEE),
  e('fire_aspect', 'Fire Aspect', 2, 2, 4, [10, 20], [60, 20], MELEE, { supported: [...MELEE, 'mace'] }),
  e('looting', 'Looting', 3, 2, 4, [15, 9], [65, 9], MELEE),
  e('sweeping_edge', 'Sweeping Edge', 3, 2, 4, [5, 9], [20, 9], ['sword']),
  e('lunge', 'Lunge', 3, 5, 2, [5, 8], [25, 8], ['spear']),
  // Mace
  e('density', 'Density', 5, 5, 2, [5, 8], [25, 8], ['mace'], { exclusive: 'damage' }),
  e('breach', 'Breach', 4, 2, 4, [15, 9], [65, 9], ['mace'], { exclusive: 'damage' }),
  e('wind_burst', 'Wind Burst', 3, 2, 4, [15, 9], [65, 9], [], { treasure: true, supported: ['mace'] }),
  // Tools
  e('efficiency', 'Efficiency', 5, 10, 1, [1, 10], [51, 10], MINING),
  e('fortune', 'Fortune', 3, 2, 4, [15, 9], [65, 9], MINING, { exclusive: 'mining' }),
  e('silk_touch', 'Silk Touch', 1, 1, 8, [15, 0], [65, 0], MINING, { exclusive: 'mining' }),
  // Bow, crossbow, trident, fishing rod
  e('power', 'Power', 5, 10, 1, [1, 10], [16, 10], ['bow']),
  e('punch', 'Punch', 2, 2, 4, [12, 20], [37, 20], ['bow']),
  e('flame', 'Flame', 1, 2, 4, [20, 0], [50, 0], ['bow']),
  e('infinity', 'Infinity', 1, 1, 8, [20, 0], [50, 0], ['bow'], { exclusive: 'bow' }),
  e('multishot', 'Multishot', 1, 2, 4, [20, 0], [50, 0], ['crossbow'], { exclusive: 'crossbow' }),
  e('piercing', 'Piercing', 4, 10, 1, [1, 10], [50, 0], ['crossbow'], { exclusive: 'crossbow' }),
  e('quick_charge', 'Quick Charge', 3, 5, 2, [12, 20], [50, 0], ['crossbow']),
  e('impaling', 'Impaling', 5, 2, 4, [1, 8], [21, 8], ['trident'], { exclusive: 'damage' }),
  e('riptide', 'Riptide', 3, 2, 4, [17, 7], [50, 0], ['trident'], { exclusive: 'riptide' }),
  e('loyalty', 'Loyalty', 3, 5, 2, [12, 7], [50, 0], ['trident'], { exclusive: 'riptide' }),
  e('channeling', 'Channeling', 1, 1, 8, [25, 0], [50, 0], ['trident'], { exclusive: 'riptide' }),
  e('luck_of_the_sea', 'Luck of the Sea', 3, 2, 4, [15, 9], [65, 9], ['fishing_rod']),
  e('lure', 'Lure', 3, 2, 4, [15, 9], [65, 9], ['fishing_rod']),
  // Any durable item
  e('unbreaking', 'Unbreaking', 3, 5, 2, [5, 8], [55, 8], DURABILITY),
  e('mending', 'Mending', 1, 2, 4, [25, 25], [75, 25], [], { treasure: true, supported: DURABILITY, exclusive: 'bow' }),
  e('binding_curse', 'Curse of Binding', 1, 1, 8, [25, 0], [50, 0], [], { treasure: true, supported: ARMOR_KINDS }),
  e('vanishing_curse', 'Curse of Vanishing', 1, 1, 8, [25, 0], [50, 0], [], { treasure: true, supported: DURABILITY }),
];

/** The table's three offers: lapis and levels paid (the shown level is only required). */
export const SLOTS = [
  { label: 'Top', lapis: 1, levels: 1 },
  { label: 'Middle', lapis: 2, levels: 2 },
  { label: 'Bottom', lapis: 3, levels: 3 },
] as const;

/** Bookshelves that count (more are ignored); 15 make the bottom offer level 30. */
export const MAX_BOOKSHELVES = 15;
