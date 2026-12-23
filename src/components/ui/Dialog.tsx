import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Modal dialog. Desktop: centred panel. Phones: bottom sheet that never exceeds the viewport
 * (header stays visible, body scrolls). Escape / backdrop close, focus trapped and restored.
 */
export function Dialog({ open, onClose, title, children, wide = false, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const els = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!els.length) return;
      const first = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    const body = ref.current?.querySelector<HTMLElement>('[data-dialog-body]');
    (body?.querySelector<HTMLElement>(FOCUSABLE) ?? ref.current?.querySelector<HTMLElement>(FOCUSABLE))?.focus();
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={`animate-rise flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl border border-ink-200 bg-white text-ink-900 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.7)] sm:max-h-[min(88dvh,820px)] sm:rounded-lg dark:border-ink-700 dark:bg-ink-900 dark:text-ink-100 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-ink-200 px-5 py-3 dark:border-ink-800">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          <button onClick={onClose} className="-mr-2 grid h-9 w-9 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-900 dark:hover:bg-ink-800 dark:hover:text-white" aria-label="Close"><X size={18} /></button>
        </div>
        <div data-dialog-body className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="pb-safe shrink-0 border-t border-ink-200 px-5 py-3 dark:border-ink-800">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', onConfirm, onClose }: { open: boolean; title: string; message: string; confirmLabel?: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p className="mb-5 text-sm leading-relaxed text-ink-500 dark:text-ink-300">{message}</p>
      <div className="flex justify-end gap-2">
        <button className="h-9 rounded-md px-4 text-sm text-ink-600 hover:bg-ink-100 dark:text-ink-200 dark:hover:bg-ink-800" onClick={onClose}>Cancel</button>
        <button className="h-9 rounded-md bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-500" onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button>
      </div>
    </Dialog>
  );
}
