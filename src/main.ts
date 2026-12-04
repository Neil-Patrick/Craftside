import './styles/tokens.css';
import './styles/base.css';
import './styles/panel.css';
import './styles/select.css';

import { mountCharacterSelect } from './ui/select';
import { must } from './ui/dom';

mountCharacterSelect(must('#select-screen'), (character) => {
  // Temporary until step 5 starts the Phaser room with the chosen character.
  const status = must('#placeholder-status');
  status.textContent = `${character.label} selected. The room arrives in step 5.`;
  status.hidden = false;
  status.focus();
});
