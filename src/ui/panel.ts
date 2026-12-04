/**
 * A non-modal side panel (dialog role). Opening moves focus to its heading;
 * closing returns focus to where it was. Esc and [data-panel-close] close it.
 * Shared by the enchanting guide now and the brewing/anvil panels later.
 */
export interface Panel {
  open(): void;
  close(): void;
  readonly isOpen: boolean;
}

export function createPanel(
  el: HTMLElement,
  opts: { initialFocus: HTMLElement; fallbackFocus: HTMLElement; onOpenChange: (open: boolean) => void },
): Panel {
  let open = false;
  let returnTo: HTMLElement | null = null;

  function show() {
    if (open) return;
    open = true;
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el.inert = false;
    el.dataset.state = 'open';
    opts.initialFocus.focus({ preventScroll: true });
    opts.onOpenChange(true);
  }

  function hide() {
    if (!open) return;
    open = false;
    el.dataset.state = 'closed';
    el.inert = true;
    const target =
      returnTo && returnTo !== document.body && returnTo.isConnected && returnTo.checkVisibility()
        ? returnTo
        : opts.fallbackFocus;
    target.focus({ preventScroll: true });
    opts.onOpenChange(false);
  }

  for (const button of el.querySelectorAll('[data-panel-close]')) button.addEventListener('click', hide);
  document.addEventListener('keydown', (e) => {
    if (open && e.key === 'Escape') {
      e.preventDefault();
      hide();
    }
  });

  return {
    open: show,
    close: hide,
    get isOpen() {
      return open;
    },
  };
}
