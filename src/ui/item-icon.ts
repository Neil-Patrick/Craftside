// Minecraft item icons for the guide (enchanting table and anvil pages): images from public/assets/mc/item/
// (extracted from the game; see scripts/textures.json). Missing images are hidden (class is-missing).
import type { ItemDef, Material } from '../data/enchanting';
import { asset } from './dom';

/** Undyed leather armor's color (the game tints the gray leather icon with it). */
const LEATHER = '#a06540';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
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

/** Shows the item's icon (in the material chosen) in an image made by icon(). */
export function setIcon(img: HTMLImageElement, item: ItemDef, material: Material | null): void {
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

/** An empty item icon (decorative: its label says what it is); hidden while its image is missing. */
export function icon(className = 'enchant-icon'): HTMLImageElement {
  const img = el('img', className);
  img.alt = '';
  img.width = 32;
  img.height = 32;
  img.decoding = 'async';
  img.addEventListener('error', () => img.classList.add('is-missing'));
  img.addEventListener('load', () => img.classList.remove('is-missing'));
  return img;
}
