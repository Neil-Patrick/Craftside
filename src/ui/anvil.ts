// The enchanting guide's pages 3 and 4: the anvil order. Page 3 picks the enchantments to put on the item
// chosen on page 1 (and its Prior Work, and what to save: XP or levels); page 4 shows the cheapest order to
// combine their books on an anvil (rules: src/anvil.ts). Everything is written as text (no HTML strings).
// Icons: the item's (as on page 1) and an enchanted book for each enchantment and each book on the anvil.
import { ENCHANTMENTS, type EnchantmentDef, type ItemDef, type ItemKind, type Material } from '../data/enchanting';
import { bestOrder, canApply, conflicts, enchantmentLabel, requestProblems, TOO_EXPENSIVE, type AnvilMode, type Piece } from '../anvil';
import { roman } from '../enchanting';
import { asset, must } from './dom';
import { icon, setIcon } from './item-icon';

export interface AnvilPages {
  /** Shows the pages for this item (called when the spread opens). */
  render(itemName: string, item: ItemDef, material: Material | null): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const MAX_PRIOR_WORK = 6;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What lies on the anvil: the item (with what it has so far) or a book with its enchantments. */
function pieceText(p: Piece): string {
  const list = p.enchantments.map(enchantmentLabel).join(', ');
  if (p.kind === 'item') return list ? `${p.label} (${list})` : p.label;
  return `Book (${list})`;
}

/** An enchanted book's icon. */
function bookIcon(className: string): HTMLImageElement {
  const img = icon(className);
  img.src = asset('assets/mc/item/enchanted_book.png');
  return img;
}

export function mountAnvil(root: HTMLElement): AnvilPages {
  const itemLabel = must('.anvil-item-name', root);
  const itemIcon = icon();
  must('.anvil-item-label', root).prepend(itemIcon);
  const choicesList = must('.anvil-choices', root);
  const prior = must<HTMLInputElement>('#anvil-prior', root);
  const summary = must('.anvil-summary', root);
  const stepsList = must('.anvil-steps', root);
  const totals = must('.anvil-totals', root);

  /** Chosen enchantments and their levels, kept while the item can still have them. */
  const chosen = new Map<string, number>();
  let kind: ItemKind | null = null;
  let name = '';
  let current: { item: ItemDef; material: Material | null } | null = null;
  const rows = new Map<string, { li: HTMLLIElement; box: HTMLInputElement; level: HTMLSelectElement | null; reason: HTMLParagraphElement }>();

  function buildChoices(): void {
    rows.clear();
    const list = kind && kind !== 'book' ? ENCHANTMENTS.filter((en) => canApply(kind as ItemKind, en)) : [];
    for (const id of [...chosen.keys()]) if (!list.some((en) => en.id === id)) chosen.delete(id);
    choicesList.replaceChildren(
      ...list.map((en) => {
        const li = el('li', 'anvil-choice');
        const label = el('label', 'anvil-check');
        const box = el('input');
        box.type = 'checkbox';
        box.value = en.id;
        box.checked = chosen.has(en.id);
        label.append(box, bookIcon('enchant-row-icon'), el('span', undefined, en.name));
        li.append(label);
        let level: HTMLSelectElement | null = null;
        if (en.maxLevel > 1) {
          level = el('select', 'anvil-level');
          level.setAttribute('aria-label', `${en.name} Level`);
          for (let l = 1; l <= en.maxLevel; l++) {
            const option = el('option', undefined, roman(l));
            option.value = String(l);
            level.append(option);
          }
          level.value = String(chosen.get(en.id) ?? en.maxLevel);
          li.append(level);
        }
        const reason = el('p', 'anvil-reason');
        reason.hidden = true;
        li.append(reason);
        rows.set(en.id, { li, box, level, reason });
        return li;
      }),
    );
  }

  /** Blocks what conflicts with a chosen enchantment (and says with which). */
  function updateChoices(): void {
    const picked = [...chosen.keys()].map((id) => ENCHANTMENTS.find((en) => en.id === id) as EnchantmentDef);
    for (const [id, row] of rows) {
      const en = ENCHANTMENTS.find((x) => x.id === id) as EnchantmentDef;
      const on = chosen.has(id);
      const blocker = on ? undefined : picked.find((p) => conflicts(p, en));
      row.box.checked = on;
      row.box.disabled = !!blocker;
      row.li.classList.toggle('is-on', on);
      row.li.classList.toggle('is-blocked', !!blocker);
      row.reason.hidden = !blocker;
      row.reason.textContent = blocker ? `Can't go with ${blocker.name}.` : '';
      if (row.level) row.level.disabled = !!blocker;
    }
  }

  function mode(): AnvilMode {
    return (root.querySelector<HTMLInputElement>('input[name="anvil-mode"]:checked')?.value as AnvilMode) ?? 'xp';
  }

  function priorWork(): number {
    const n = Math.round(Number(prior.value));
    return Number.isFinite(n) ? Math.min(MAX_PRIOR_WORK, Math.max(0, n)) : 0;
  }

  /** One side of a step: its icon (the item's or a book's) and what it is; the right side starts with "+". */
  function part(p: Piece, plus: boolean): HTMLSpanElement {
    const span = el('span', 'anvil-step-part');
    let img: HTMLImageElement;
    if (p.kind === 'item' && current) {
      img = icon('enchant-cost-icon');
      setIcon(img, current.item, current.material);
    } else img = bookIcon('enchant-cost-icon');
    if (plus) span.append(el('span', 'anvil-step-plus', '+'));
    span.append(img, el('span', undefined, pieceText(p)));
    return span;
  }

  function showPlan(): void {
    stepsList.replaceChildren();
    totals.replaceChildren();
    if (kind === 'book') {
      summary.textContent = 'Pick an item on page 1: the order is worked out for putting books onto an item.';
      return;
    }
    if (!chosen.size) {
      summary.textContent = 'Pick the enchantments you want on page 3.';
      return;
    }
    const input = {
      item: { name, kind: kind as ItemKind, priorWork: priorWork() },
      books: [...chosen].map(([enchantment, level]) => ({ enchantment, level })),
    };
    const problems = requestProblems(input);
    if (problems.length) {
      summary.textContent = problems.join(' ');
      return;
    }
    const plan = bestOrder(input, mode());
    summary.textContent = plan.possible
      ? `${plural(plan.steps.length, 'step', 'steps')}, ${plural(plan.totals.levels, 'level', 'levels')} in total.`
      : `Every order has a step of ${TOO_EXPENSIVE} levels or more, which the anvil refuses in Survival ("Too Expensive!"). This is the closest one.`;
    stepsList.append(
      ...plan.steps.map((step) => {
        const li = el('li', `anvil-step${step.tooExpensive ? ' is-expensive' : ''}`);
        const parts = el('div', 'anvil-step-parts');
        parts.append(part(step.left, false), part(step.right, true));
        const cost = plural(step.cost, 'Level', 'Levels');
        li.append(parts, el('span', 'anvil-step-cost', step.tooExpensive ? `${cost}: Too Expensive!` : cost));
        return li;
      }),
    );
    const rowsOut: [string, string][] = [
      ['Levels', String(plan.totals.levels)],
      ['XP Points', String(plan.totals.xp)],
      ['Hardest Step', plural(plan.totals.maxStep, 'Level', 'Levels')],
      ['Prior Work After', String(plan.totals.finalPriorWork)],
    ];
    totals.append(...rowsOut.flatMap(([term, value]) => [el('dt', undefined, term), el('dd', undefined, value)]));
  }

  choicesList.addEventListener('change', (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type === 'checkbox') {
      const row = rows.get(t.value);
      if (t.checked) chosen.set(t.value, Number(row?.level?.value ?? 1));
      else chosen.delete(t.value);
    } else if (t instanceof HTMLSelectElement) {
      const id = [...rows].find(([, r]) => r.level === t)?.[0];
      if (id) chosen.set(id, Number(t.value)); // picking a level also picks the enchantment
    }
    updateChoices();
    showPlan();
  });
  prior.addEventListener('input', showPlan);
  prior.addEventListener('blur', () => {
    prior.value = String(priorWork());
  });
  for (const radio of root.querySelectorAll('input[name="anvil-mode"]')) radio.addEventListener('change', showPlan);

  return {
    render(itemName, item, material) {
      name = itemName;
      current = { item, material };
      itemLabel.textContent = itemName;
      setIcon(itemIcon, item, material);
      if (item.kind !== kind) {
        kind = item.kind;
        buildChoices();
      }
      updateChoices();
      showPlan();
    },
  };
}
