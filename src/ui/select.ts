import { CHARACTERS, SPRITE, type CharacterDef } from '../data/characters';
import { asset, must } from './dom';

const ERROR_TEXT = 'Choose a character to continue.';

function optionElement(c: CharacterDef): HTMLLIElement {
  const inputId = `char-${c.id}`;
  const nameId = `${inputId}-name`;
  const descId = `${inputId}-desc`;

  const li = document.createElement('li');
  li.className = 'char-option';

  const input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: 'character', id: inputId, value: c.id, className: 'char-input' });
  // Name = the visible label only; the description is announced separately.
  input.setAttribute('aria-labelledby', nameId);
  input.setAttribute('aria-describedby', descId);

  const label = document.createElement('label');
  label.htmlFor = inputId;
  label.className = 'char-card';

  const stage = document.createElement('span');
  stage.className = 'char-stage';
  stage.setAttribute('aria-hidden', 'true');
  const sprite = document.createElement('span');
  sprite.className = 'char-sprite';
  const img = document.createElement('img');
  Object.assign(img, {
    src: asset(c.sheet),
    alt: '',
    width: SPRITE.frameWidth * SPRITE.frameCount,
    height: SPRITE.frameHeight,
    decoding: 'async',
  });
  sprite.append(img);
  stage.append(sprite);

  const name = document.createElement('span');
  name.className = 'char-name';
  name.id = nameId;
  name.textContent = c.label;

  const desc = document.createElement('span');
  desc.className = 'char-desc';
  desc.id = descId;
  desc.textContent = c.description;

  const badge = document.createElement('span');
  badge.className = 'char-badge';
  badge.setAttribute('aria-hidden', 'true');
  badge.textContent = 'Selected';

  label.append(stage, name, desc, badge);
  li.append(input, label);
  return li;
}

/** Renders the character options and calls onSelect once a character is chosen and confirmed. */
export function mountCharacterSelect(screen: HTMLElement, onSelect: (c: CharacterDef) => void): void {
  const form = must<HTMLFormElement>('#select-form', screen);
  const list = must('.char-options', form);
  const error = must('#char-error', form);

  list.replaceChildren(...CHARACTERS.map(optionElement));

  form.addEventListener('change', () => {
    error.textContent = '';
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const id = new FormData(form).get('character');
    const chosen = CHARACTERS.find((c) => c.id === id);
    if (!chosen) {
      error.textContent = ERROR_TEXT;
      must<HTMLInputElement>('.char-input', form).focus();
      return;
    }
    screen.hidden = true;
    onSelect(chosen);
  });
}
