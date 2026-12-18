import { create } from 'zustand';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastAction {
  label: string;
  run(): void;
}

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
  /** Milliseconds before it disappears by itself. */
  duration: number;
}

interface ToastState {
  /** One toast at a time: a new one replaces the current one. */
  current: Toast | undefined;
  show(toast: Omit<Toast, 'id'>): number;
  dismiss(id?: number): void;
}

let nextId = 1;

export const useToasts = create<ToastState>()((set, get) => ({
  current: undefined,
  show(toast) {
    const id = nextId++;
    set({ current: { ...toast, id } });
    return id;
  },
  dismiss(id) {
    const current = get().current;
    if (current && (id === undefined || current.id === id)) set({ current: undefined });
  },
}));

export interface ToastOptions {
  tone?: ToastTone;
  action?: ToastAction;
  duration?: number;
}

/** Shows a short message at the bottom of the screen. */
export function toast(message: string, options: ToastOptions = {}): number {
  const tone = options.tone ?? 'info';
  // Messages with an action (Undo) and errors stay a little longer.
  const duration = options.duration ?? (options.action ? 5500 : tone === 'error' ? 5000 : 2600);
  return useToasts.getState().show({ message, tone, action: options.action, duration });
}

export function toastError(message: string): number {
  return toast(message, { tone: 'error' });
}
