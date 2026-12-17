export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Placement {
  left: number;
  top: number;
  side: 'below' | 'above';
}

const GAP = 6;
const MARGIN = 6;
const HOVER_DELAY = 500;
// Moving straight to another control skips the wait.
const WARM_FOR = 300;

/** Centres the tip below the target, puts it above when there is no room, and keeps it inside the window. */
export function placeTooltip(target: Box, tip: Size, win: Size, gap = GAP, margin = MARGIN): Placement {
  const clamp = (value: number, size: number, limit: number) =>
    Math.round(Math.max(margin, Math.min(value, limit - size - margin)));

  const below = target.top + target.height + gap;
  const above = target.top - gap - tip.height;
  const fitsBelow = below + tip.height <= win.height - margin;
  const side = fitsBelow || above < margin ? 'below' : 'above';

  return {
    left: clamp(target.left + target.width / 2 - tip.width / 2, tip.width, win.width),
    top: clamp(side === 'below' ? below : above, tip.height, win.height),
    side,
  };
}

function tipTarget(node: EventTarget | null): HTMLElement | null {
  return node instanceof Element ? node.closest<HTMLElement>('[data-tip]') : null;
}

function focusIsVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

/** Shows the `data-tip` and `data-key` of whatever control is hovered or focused by keyboard. Returns a function that removes it. */
export function installTooltips(doc: Document = document): () => void {
  const win = doc.defaultView!;
  const tip = doc.createElement('div');
  const label = doc.createElement('span');
  const key = doc.createElement('span');
  tip.className = 'tooltip';
  tip.setAttribute('aria-hidden', 'true');
  label.className = 'tooltip-label';
  key.className = 'tooltip-key';
  tip.append(label, key);

  let current: HTMLElement | null = null;
  let hovered: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warmUntil = 0;

  // Follows the control while the tip is up: gone, disabled or open hides it, a new label redraws it.
  const watcher = new MutationObserver(() => {
    if (!current) return;
    if (!usable(current)) hide();
    else if (current.dataset.tip !== label.textContent) show(current);
  });

  function usable(el: HTMLElement): boolean {
    return (
      el.isConnected &&
      !!el.dataset.tip &&
      el.getAttribute('aria-expanded') !== 'true' &&
      !el.matches(':disabled')
    );
  }

  function position(el: HTMLElement) {
    const at = placeTooltip(
      el.getBoundingClientRect(),
      { width: tip.offsetWidth, height: tip.offsetHeight },
      { width: doc.documentElement.clientWidth, height: doc.documentElement.clientHeight },
    );
    tip.style.left = `${at.left}px`;
    tip.style.top = `${at.top}px`;
    tip.dataset.side = at.side;
  }

  function show(el: HTMLElement) {
    clearTimeout(timer);
    if (!usable(el)) return;
    current = el;
    label.textContent = el.dataset.tip ?? '';
    key.textContent = el.dataset.key ?? '';
    key.hidden = !el.dataset.key;
    if (!tip.isConnected) doc.body.append(tip);
    position(el);
    tip.dataset.open = '';
    watcher.observe(doc.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-tip', 'aria-expanded', 'disabled'],
    });
  }

  function hide() {
    clearTimeout(timer);
    if (!current) return;
    current = null;
    warmUntil = Date.now() + WARM_FOR;
    delete tip.dataset.open;
    watcher.disconnect();
  }

  function onPointerOver(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    const next = tipTarget(event.target);
    if (next === hovered) return;
    hovered = next;
    hide();
    if (next) timer = setTimeout(() => show(next), Date.now() < warmUntil ? 0 : HOVER_DELAY);
  }

  function onPointerOut(event: PointerEvent) {
    if (event.relatedTarget) return;
    hovered = null;
    hide();
  }

  function onFocusIn(event: FocusEvent) {
    const el = tipTarget(event.target);
    if (el && el === event.target && focusIsVisible(el)) show(el);
  }

  function onFocusOut(event: FocusEvent) {
    if (event.target === current) hide();
  }

  // A control that was still sliding into place takes its tip along once it stops.
  function onTransitionEnd(event: Event) {
    if (current && event.target instanceof Node && event.target.contains(current)) position(current);
  }

  function onWindowBlur(event: Event) {
    if (event.target === win) hide();
  }

  const listeners: [EventTarget, string, EventListener][] = [
    [doc, 'pointerover', onPointerOver as EventListener],
    [doc, 'pointerout', onPointerOut as EventListener],
    [doc, 'focusin', onFocusIn as EventListener],
    [doc, 'focusout', onFocusOut as EventListener],
    [doc, 'pointerdown', hide],
    [doc, 'keydown', hide],
    [doc, 'scroll', hide],
    [doc, 'transitionend', onTransitionEnd],
    [win, 'resize', hide],
    [win, 'blur', onWindowBlur],
  ];
  for (const [target, type, fn] of listeners) target.addEventListener(type, fn, { capture: true, passive: true });

  return () => {
    hide();
    for (const [target, type, fn] of listeners) target.removeEventListener(type, fn, { capture: true });
    tip.remove();
  };
}
