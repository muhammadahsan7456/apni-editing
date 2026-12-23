import { create } from 'zustand';

type Kind = 'success' | 'error' | 'info';
export interface ToastAction { label: string; run: () => void }
interface Toast { id: number; kind: Kind; text: string; action?: ToastAction }
interface ToastState { toasts: Toast[]; push: (kind: Kind, text: string, action?: ToastAction) => void; dismiss: (id: number) => void }

let n = 0;
export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (kind, text, action) => {
    const id = ++n;
    set({ toasts: [...get().toasts, { id, kind, text, action }].slice(-4) });
    setTimeout(() => get().dismiss(id), action ? 15000 : kind === 'error' ? 7000 : 3500);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = {
  success: (t: string) => useToasts.getState().push('success', t),
  error: (t: string, action?: ToastAction) => useToasts.getState().push('error', t, action),
  info: (t: string) => useToasts.getState().push('info', t),
};

