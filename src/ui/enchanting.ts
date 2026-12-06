// The enchanting table's guide on the island: an Enchant button over the table while the character is near
// (E does the same; the table can also be clicked), opening a modal dialog (the island blurs behind it).
// Pick an item and its material, the bookshelves around the table and your level; the dialog shows the
// table's three offers and which enchantments are possible now, later, from an anvil only, or never.
// Data: src/data/enchanting.ts; rules: src/enchanting.ts. Everything is written as text (no HTML strings).
import { EXCLUSIVE_LABELS, ITEMS, MAX_BOOKSHELVES, type ItemDef, type Material } from '../data/enchanting';
import { enchantingReport, offers, roman, type Needs, type Result } from '../enchanting';
import { asset, must } from './dom';
import { mountAnvil } from './anvil';
import { playUiSound } from './ui-sound';

/** Undyed leather armor's color (the game tints the gray leather icon with it). */
const LEATHER = '#a06540';
const DEFAULT_MATERIAL = 'diamond';
type Spread = 'table' | 'anvil';
const SPREADS: readonly Spread[] = ['table', 'anvil'];

export interface Enchanting {
  /** The character came near the table or left it: shows or hides the Enchant button. */
  setNear(near: boolean, view: TableView | null): void;
  open(by?: HTMLElement | null): void;
  /** Closes the dialog (false when it was not open). */
  close(): boolean;
  readonly isOpen: boolean;
  readonly near: boolean;
}

/** What the dialog needs from the 3D island: where the table is on the view. */
export interface TableView {
  tableOnView(out: { x: number; y: number }): boolean;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** The item's icon in public/assets/mc/item/ (extracted from the game; see scripts/textures.json). */
function iconName(item: ItemDef, material: Material | null): string {
  if (!material) return item.icon ?? 'book';
  return material.id === 'turtle' ? 'turtle_helmet' : `${material.icon}_${item.kind}`;
}

/** Leather armor's icon is gray in the game files and tinted when drawn; done once per piece on a canvas. */
const tinted = new Map<string, Promise<string>>();
function leatherIcon(kind: string): Promise<string> {
  let url = tinted.get(kind);
  if (!url) {
    const load = (name: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = asset(`assets/mc/item/${name}.png`);
      });
    url = Promise.all([load(`leather_${kind}`), load(`leather_${kind}_overlay`)]).then(([base, overlay]) => {
      const canvas = document.createElement('canvas');
      canvas.width = base.width;
      canvas.height = base.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(base, 0, 0);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = LEATHER;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'destination-in'; // keep the icon's shape
      ctx.drawImage(base, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(overlay, 0, 0);
      return canvas.toDataURL();
    });
    tinted.set(kind, url);
  }
  return url;
}

function setIcon(img: HTMLImageElement, item: ItemDef, material: Material | null): void {
  if (material?.id === 'leather') {
    img.dataset.icon = `leather_${item.kind}`;
    void leatherIcon(item.kind)
      .then((url) => {
        if (img.dataset.icon === `leather_${item.kind}`) img.src = url;
      })
      .catch(() => undefined); // textures not extracted: the label still says it
    return;
  }
  const name = iconName(item, material);
  img.dataset.icon = name;
  img.src = asset(`assets/mc/item/${name}.png`);
}

function icon(className = 'enchant-icon'): HTMLImageElement {
  const img = el('img', className);
  img.alt = '';
  img.width = 32;
  img.height = 32;
  img.decoding = 'async';
  img.addEventListener('error', () => img.classList.add('is-missing'));
  img.addEventListener('load', () => img.classList.remove('is-missing'));
  return img;
}

function choice(name: string, value: string, label: string): { root: HTMLLabelElement; input: HTMLInputElement; img: HTMLImageElement } {
  const root = el('label', 'enchant-choice');
  const input = el('input', 'enchant-input');
  Object.assign(input, { type: 'radio', name, value });
  const card = el('span', 'enchant-card');
  const img = icon();
  card.append(img, el('span', 'enchant-choice-name', label));
  root.append(input, card);
  return { root, input, img };
}

/** "Level 21", or with more bookshelves than there are: "12 Bookshelves and Level 24". */
const needsText = (n: Needs, shelves: number) =>
  n.bookshelves > shelves ? `${n.bookshelves} ${n.bookshelves === 1 ? 'Bookshelf' : 'Bookshelves'} and Level ${n.level}` : `Level ${n.level}`;

export function mountEnchanting(dialog: HTMLDialogElement, openButton: HTMLButtonElement): Enchanting {
  const form = must<HTMLFormElement>('.enchant-form', dialog);
  const itemsBox = must('.enchant-items', dialog);
  const materialGroup = must<HTMLFieldSetElement>('.enchant-material-group', dialog);
  const materialsBox = must('.enchant-materials', dialog);
  const shelves = must<HTMLInputElement>('#enchant-shelves', dialog);
  const shelvesValue = must<HTMLOutputElement>('#enchant-shelves-value', dialog);
  const level = must<HTMLInputElement>('#enchant-level', dialog);
  const summary = must('.enchant-summary', dialog);
  const offersList = must('.enchant-offers', dialog);
  const available = must('.enchant-available', dialog);
  const unavailable = must('.enchant-unavailable', dialog);
  const notes = must('.enchant-note-list', dialog);
  const pages = must('.book-pages', dialog);
  const scrollButton = must<HTMLButtonElement>('.book-scroll', dialog);
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const spreads = [...dialog.querySelectorAll<HTMLElement>('.book-spread')];
  const prevButton = must<HTMLButtonElement>('.book-turn.is-prev', dialog);
  const nextButton = must<HTMLButtonElement>('.book-turn.is-next', dialog);

  let item: ItemDef = ITEMS.find((i) => i.kind === 'pickaxe') ?? ITEMS[0];
  let material: Material | null = item.materials?.find((m) => m.id === DEFAULT_MATERIAL) ?? null;

  // Item choices: their icons show the chosen material where it has one.
  const itemChoices = ITEMS.map((def) => {
    const c = choice('enchant-item', def.kind, def.label);
    c.input.checked = def === item;
    itemsBox.append(c.root);
    return { def, ...c };
  });

  function refreshItemIcons(): void {
    for (const c of itemChoices) {
      const own = c.def.materials;
      const shown = own ? (own.find((m) => m.id === material?.id) ?? own.find((m) => m.id === DEFAULT_MATERIAL) ?? own[0]) : null;
      setIcon(c.img, c.def, shown);
    }
  }

  function buildMaterials(): void {
    materialsBox.replaceChildren();
    const list = item.materials;
    materialGroup.hidden = !list;
    if (!list) {
      material = null;
      return;
    }
    if (!material || !list.some((m) => m.id === material!.id)) material = list.find((m) => m.id === DEFAULT_MATERIAL) ?? list[0];
    for (const m of list) {
      const c = choice('enchant-material', m.id, m.label);
      c.input.checked = m.id === material.id;
      setIcon(c.img, item, m);
      materialsBox.append(c.root);
    }
  }

  const enchantability = () => material?.enchantability ?? item.enchantability ?? 0;
  const playerLevel = () => {
    const n = Math.floor(Number(level.value));
    return Number.isFinite(n) ? Math.max(0, Math.min(999, n)) : 0;
  };
  const itemName = () => (material ? (material.id === 'turtle' ? 'Turtle Shell' : `${material.label} ${item.label}`) : item.label);

  function row(r: Result | null, name: string, detail: string, state: 'ok' | 'later' | 'anvil' | 'never'): HTMLLIElement {
    const li = el('li', `enchant-row is-${state}`);
    const book = icon('enchant-row-icon');
    book.src = asset(`assets/mc/item/${state === 'ok' ? 'enchanted_book' : 'book'}.png`);
    const text = el('span', 'enchant-row-text');
    text.append(el('span', 'enchant-row-name', r && r.level > 0 ? `${name} ${roman(r.level)}` : name), el('span', 'enchant-row-detail', detail));
    li.append(book, text);
    return li;
  }

  function render(): void {
    const b = Number(shelves.value);
    const lvl = playerLevel();
    shelvesValue.value = String(b);
    shelves.style.setProperty('--fill', `${(b / MAX_BOOKSHELVES) * 100}%`);

    // The three offers.
    offersList.replaceChildren(
      ...offers(b, lvl).map((o) => {
        const li = el('li', 'enchant-offer');
        const shown = o.shown.length ? (o.shown.length > 1 ? `Level ${o.shown[0]}–${o.shown.at(-1)}` : `Level ${o.shown[0]}`) : 'Empty';
        const status = !o.shown.length
          ? 'Never shown with these bookshelves'
          : o.usable.length === o.shown.length
            ? 'You can take it'
            : o.usable.length
              ? `You can take it when it shows Level ${o.usable.at(-1)} or less`
              : `Needs Level ${Math.max(o.shown[0], o.levels)}`;
        li.classList.toggle('is-usable', o.usable.length > 0);
        const cost = el('span', 'enchant-offer-cost');
        const lapis = icon('enchant-cost-icon');
        lapis.src = asset('assets/mc/item/lapis_lazuli.png');
        const xp = icon('enchant-cost-icon');
        xp.src = asset('assets/mc/item/experience_bottle.png');
        cost.append(lapis, `${o.lapis} Lapis`, xp, `${o.levels} ${o.levels === 1 ? 'Level' : 'Levels'}`);
        li.append(el('span', 'enchant-offer-name', o.label), el('span', 'enchant-offer-shown', shown), cost, el('span', 'enchant-offer-status', status));
        return li;
      }),
    );

    // Enchantments.
    const report = enchantingReport(item.kind, enchantability(), b, lvl);
    const now = report.table.filter((r) => r.level > 0);
    const later = report.table.filter((r) => r.level === 0);
    available.replaceChildren(
      ...now.map((r) => {
        const max = r.enchantment.maxLevel;
        const detail = r.needs
          ? `Up to ${roman(r.tableMax)} with ${needsText(r.needs, b)}`
          : r.anvilAbove
            ? `${roman(r.tableMax + 1)}${max > r.tableMax + 1 ? `–${roman(max)}` : ''} by Anvil only on ${itemName()}`
            : r.tableMax > 1 || max > 1
              ? 'Highest Level'
              : '';
        return row(r, r.enchantment.name, detail, 'ok');
      }),
    );
    if (!now.length) available.append(el('li', 'enchant-empty', 'Nothing yet: add bookshelves or levels.'));

    unavailable.replaceChildren(
      ...later.map((r) => row(r, r.enchantment.name, r.firstNeeds ? `Needs ${needsText(r.firstNeeds, b)}` : 'Not from this table', 'later')),
      ...report.anvil.map((e) => row(null, e.name, `Anvil only on ${itemName()}`, 'anvil')),
      ...report.treasure.map((e) => row(null, e.name, 'Never from the table: loot, trading or fishing', 'never')),
    );
    if (!unavailable.children.length) unavailable.append(el('li', 'enchant-empty', 'Everything this item can get is available.'));

    // Good to know: conflicts among this item's table enchantments, books, costs.
    const notesItems: string[] = [];
    const groups = new Map<string, string[]>();
    for (const r of report.table) {
      const set = r.enchantment.exclusive;
      if (set) groups.set(set, [...(groups.get(set) ?? []), r.enchantment.name]);
    }
    for (const [set, names] of groups) {
      if (names.length < 2) continue;
      // Riptide's set is one-sided in the game: Riptide excludes Loyalty and Channeling, but those two go together.
      if (set === 'riptide') {
        if (names.includes('Riptide')) notesItems.push(`Riptide can't go with ${names.filter((n) => n !== 'Riptide').join(' or ')}.`);
        continue;
      }
      notesItems.push(`Only one of ${EXCLUSIVE_LABELS[set as keyof typeof EXCLUSIVE_LABELS]} at a time: ${names.join(', ')}.`);
    }
    if (item.kind === 'book') notesItems.push('A book keeps only one enchantment: if it rolls more, one is removed at random.');
    notesItems.push('Each offer costs its Lapis Lazuli and only 1, 2 or 3 levels; the level shown is just the level you need.');
    notesItems.push('Bookshelves count two blocks from the table, at its height or one above, with air between.');
    notesItems.push('The offers change after every enchant, and when the bookshelves or the item change.');
    notes.replaceChildren(...notesItems.map((t) => el('li', undefined, t)));

    summary.textContent = `${itemName()}: ${now.length} available now, ${later.length + report.anvil.length + report.treasure.length} not.`;
  }

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement;
    if (target.name === 'enchant-item') {
      item = ITEMS.find((i) => i.kind === target.value) ?? item;
      buildMaterials();
      refreshItemIcons();
    } else if (target.name === 'enchant-material') {
      material = item.materials?.find((m) => m.id === target.value) ?? material;
      refreshItemIcons();
    }
    render();
  });
  shelves.addEventListener('input', render);
  level.addEventListener('input', render);
  level.addEventListener('blur', () => {
    level.value = String(playerLevel());
  });

  buildMaterials();
  refreshItemIcons();

  // The dialog: modal (focus stays inside, the rest of the page is inert), closed by its button, Esc
  // (main.ts) or a click on the blurred backdrop.
  let opener: HTMLElement | null = null;
  must('[data-enchant-close]', dialog).addEventListener('click', () => api.close());
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) api.close();
  });
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault(); // Esc is handled in main.ts, so it never also leaves the island
    api.close();
  });

  // The pages scroll without a scrollbar: the arrow at the bottom shows while there is more to see, scrolls most
  // of a view down, and at the end goes back to the top.
  let atEnd = false;
  const updateScroll = () => {
    scrollButton.hidden = pages.scrollHeight - pages.clientHeight <= 1;
    const end = pages.scrollTop + pages.clientHeight >= pages.scrollHeight - 2;
    if (end === atEnd) return;
    atEnd = end;
    scrollButton.classList.toggle('is-top', end);
    scrollButton.setAttribute('aria-label', end ? 'Back to Top' : 'Scroll Down');
  };
  pages.addEventListener('scroll', updateScroll, { passive: true });
  const resized = new ResizeObserver(updateScroll);
  resized.observe(pages);
  for (const page of pages.querySelectorAll('.book-page')) resized.observe(page);
  scrollButton.addEventListener('click', () => {
    if (atEnd) pages.scrollTo({ top: 0 });
    else pages.scrollBy({ top: pages.clientHeight * 0.8 });
  });

  // Two spreads: the enchanting table (pages 1-2) and the anvil order (pages 3-4). Bookmark tabs jump to one;
  // the arrows at the bottom corners turn the page. The guide reopens on the spread used last.
  let spread: Spread = 'table';
  const spreadTitle = (name: Spread) => must(name === 'table' ? '#enchanting-title' : '#anvil-title', dialog);
  function showSpread(name: Spread, sound = true): void {
    spread = name;
    for (const s of spreads) s.hidden = s.dataset.spread !== name;
    for (const tab of tabs) {
      const on = tab.getAttribute('aria-controls') === `book-spread-${name}`;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    const i = SPREADS.indexOf(name);
    prevButton.hidden = i === 0;
    nextButton.hidden = i === SPREADS.length - 1;
    pages.scrollTop = 0;
    if (name === 'anvil') anvil.render(itemName(), item, material);
    updateScroll();
    if (sound) playUiSound('pageTurn');
  }
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const name = tab.getAttribute('aria-controls')?.replace('book-spread-', '') as Spread;
      if (name !== spread) showSpread(name);
    });
    // Arrow keys, Home and End move between the tabs (and open their spread).
    tab.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(tab);
      const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const next = tabs[(to + tabs.length) % tabs.length];
      next.click();
      next.focus();
    });
  }
  for (const button of [prevButton, nextButton]) {
    button.addEventListener('click', () => {
      const i = SPREADS.indexOf(spread) + Number(button.dataset.turn);
      if (!SPREADS[i]) return;
      showSpread(SPREADS[i]);
      (prevButton.hidden ? nextButton : prevButton).focus(); // the pressed arrow may be gone on the new spread
    });
  }
  for (const link of dialog.querySelectorAll<HTMLButtonElement>('[data-turn-to]')) {
    link.addEventListener('click', () => {
      showSpread(link.dataset.turnTo as Spread);
      spreadTitle(spread).focus({ preventScroll: true });
    });
  }
  const anvil = mountAnvil(must('#book-spread-anvil', dialog));

  // The button follows the table on the view while the character is near.
  let near = false;
  let view: TableView | null = null;
  let frame = 0;
  const at = { x: 0, y: 0 };
  let shownX = NaN;
  let shownY = NaN;
  const follow = () => {
    frame = requestAnimationFrame(follow);
    const onView = view?.tableOnView(at) ?? false;
    const x = onView ? Math.round(at.x) : NaN;
    const y = onView ? Math.round(at.y) : NaN;
    if (x === shownX && y === shownY) return; // (NaN never equals: off view is written once below)
    if (!onView && Number.isNaN(shownX)) return;
    shownX = x;
    shownY = y;
    openButton.classList.toggle('is-anchored', onView);
    // Off the view: back to its place in the CSS (bottom center).
    openButton.style.translate = onView ? `${x}px ${y}px` : '';
  };
  openButton.addEventListener('click', () => api.open(openButton));

  const api: Enchanting = {
    get isOpen() {
      return dialog.open;
    },
    get near() {
      return near;
    },
    setNear(value, tableView) {
      near = value;
      view = tableView;
      openButton.hidden = !value;
      cancelAnimationFrame(frame);
      shownX = shownY = NaN;
      openButton.classList.remove('is-anchored');
      openButton.style.translate = '';
      if (value) follow();
    },
    open(by) {
      if (dialog.open) return;
      opener = by ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      render();
      dialog.showModal();
      showSpread(spread, false);
      playUiSound('pageTurn');
      spreadTitle(spread).focus({ preventScroll: true });
    },
    close() {
      if (!dialog.open) return false;
      dialog.close();
      const back = opener;
      opener = null;
      if (back?.isConnected && back.checkVisibility()) back.focus({ preventScroll: true });
      return true;
    },
  };
  return api;
}

