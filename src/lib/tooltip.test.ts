import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installTooltips, placeTooltip } from './tooltip';

const win = { width: 1000, height: 720 };
const tip = { width: 120, height: 26 };

describe('placeTooltip', () => {
  it('centres the tip below the target', () => {
    const at = placeTooltip({ left: 400, top: 10, width: 32, height: 32 }, tip, win);
    expect(at).toEqual({ left: 356, top: 48, side: 'below' });
  });

  it('keeps the tip inside the left edge', () => {
    const at = placeTooltip({ left: 8, top: 10, width: 32, height: 32 }, tip, win);
    expect(at.left).toBe(6);
  });

  it('keeps the tip inside the right edge', () => {
    const at = placeTooltip({ left: 960, top: 10, width: 32, height: 32 }, tip, win);
    expect(at.left + tip.width).toBe(win.width - 6);
  });

  it('goes above when there is no room below', () => {
    const at = placeTooltip({ left: 900, top: 690, width: 60, height: 24 }, tip, win);
    expect(at.side).toBe('above');
    expect(at.top + tip.height).toBe(690 - 6);
  });

  it('stays below and inside when it fits on neither side', () => {
    const at = placeTooltip({ left: 10, top: 10, width: 40, height: 40 }, tip, { width: 300, height: 60 });
    expect(at.side).toBe('below');
    expect(at.top + tip.height).toBe(60 - 6);
  });

  it('starts at the margin when the tip is wider than the window', () => {
    const at = placeTooltip({ left: 40, top: 10, width: 32, height: 32 }, { width: 400, height: 26 }, { width: 300, height: 400 });
    expect(at.left).toBe(6);
  });

  it('lands on whole pixels', () => {
    const at = placeTooltip({ left: 100.4, top: 10.3, width: 33, height: 31.5 }, { width: 121, height: 26 }, win);
    expect(Number.isInteger(at.left) && Number.isInteger(at.top)).toBe(true);
  });
});

describe('installTooltips', () => {
  let remove: () => void;
  let button: HTMLButtonElement;

  const shown = () => document.querySelector<HTMLElement>('.tooltip[data-open]');
  const over = (el: Element) => el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<button data-tip="Documents" data-key="Ctrl \\">D</button><p>text</p>';
    button = document.querySelector('button')!;
    remove = installTooltips();
  });

  afterEach(() => {
    remove();
    vi.useRealTimers();
  });

  it('waits before showing on hover and keeps the shortcut apart', () => {
    over(button);
    vi.advanceTimersByTime(400);
    expect(shown()).toBeNull();
    vi.advanceTimersByTime(100);
    expect(shown()?.getAttribute('aria-hidden')).toBe('true');
    expect(shown()?.querySelector('.tooltip-label')?.textContent).toBe('Documents');
    expect(shown()?.querySelector('.tooltip-key')?.textContent).toBe('Ctrl \\');
  });

  it('hides when the pointer moves off, is pressed, or a key goes down', () => {
    for (const leave of [
      () => over(document.querySelector('p')!),
      () => button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })),
      () => button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      () => document.dispatchEvent(new Event('scroll')),
    ]) {
      over(document.body);
      over(button);
      vi.advanceTimersByTime(500);
      expect(shown()).not.toBeNull();
      leave();
      expect(shown()).toBeNull();
    }
  });

  it('does not show once the pointer has been pressed', () => {
    over(button);
    button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    vi.advanceTimersByTime(600);
    expect(shown()).toBeNull();
  });

  it('shows at once on keyboard focus and hides on blur', () => {
    button.focus();
    expect(shown()).not.toBeNull();
    button.blur();
    expect(shown()).toBeNull();
  });

  it('hides when the control leaves the page', async () => {
    button.focus();
    button.remove();
    await vi.advanceTimersByTimeAsync(0);
    expect(shown()).toBeNull();
  });

  it('stays away from a control that has something open', () => {
    button.setAttribute('aria-expanded', 'true');
    button.focus();
    expect(shown()).toBeNull();
  });
});
