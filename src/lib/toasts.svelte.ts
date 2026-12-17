export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastOptions {
  ms?: number;
  action?: ToastAction;
}

export interface Toast {
  id: number;
  text: string;
  error: boolean;
  action?: ToastAction;
  leaving: boolean;
}

const SHOW_MS = 4000;
const ACTION_MS = 8000;
const LEAVE_MS = 220;
const MAX_SHOWN = 4;

class Toasts {
  items = $state<Toast[]>([]);
  private counter = 0;
  private lifetimes = new Map<number, number>();
  private timers = new Map<number, ReturnType<typeof setTimeout>>();

  /** Shows a message that leaves by itself. A number is its time on screen in milliseconds. */
  show(text: string, opts?: number | ToastOptions): void {
    const { ms, action }: ToastOptions = typeof opts === 'number' ? { ms: opts } : (opts ?? {});
    const id = this.add({ text, error: false, action });
    this.lifetimes.set(id, ms ?? (action ? ACTION_MS : SHOW_MS));
    this.release(id);
  }

  /** Shows a message that stays until it is dismissed. */
  error(text: string, opts?: { action?: ToastAction }): void {
    if (this.items.some((t) => t.error && !t.leaving && t.text === text)) return;
    this.add({ text, error: true, action: opts?.action });
  }

  dismiss(id: number): void {
    this.hold(id);
    this.lifetimes.delete(id);
    const toast = this.items.find((t) => t.id === id);
    if (!toast || toast.leaving) return;
    toast.leaving = true;
    setTimeout(() => {
      this.items = this.items.filter((t) => t.id !== id);
    }, LEAVE_MS);
  }

  /** Runs the toast's action and dismisses it. */
  act(id: number): void {
    const toast = this.items.find((t) => t.id === id);
    if (!toast || toast.leaving) return;
    this.dismiss(id);
    toast.action?.run();
  }

  /** Stops the clock while the toast is hovered or focused. */
  hold(id: number): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }

  /** Starts the clock again. */
  release(id: number): void {
    const ms = this.lifetimes.get(id);
    if (ms === undefined) return;
    this.hold(id);
    this.timers.set(
      id,
      setTimeout(() => this.dismiss(id), ms),
    );
  }

  private add(toast: Omit<Toast, 'id' | 'leaving'>): number {
    const id = ++this.counter;
    this.items.push({ ...toast, id, leaving: false });
    const shown = this.items.filter((t) => !t.leaving);
    if (shown.length > MAX_SHOWN) this.dismiss((shown.find((t) => !t.error) ?? shown[0]).id);
    return id;
  }
}

export const toasts = new Toasts();
