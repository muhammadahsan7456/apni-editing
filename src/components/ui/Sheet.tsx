import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * Non-modal panel that slides over part of the workspace: a side drawer on tablets, a bottom
 * sheet on phones. The rest of the editor (preview, timeline) stays usable. Escape closes it.
 */
export function Sheet({ open, side, title, onClose, children, className = '' }: { open: boolean; side: 'left' | 'right' | 'bottom'; title: string; onClose: () => void; children: ReactNode; className?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('[role="dialog"][aria-modal="true"], [role="menu"]')) return;
      onClose();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  const pos = side === 'bottom'
    ? 'inset-x-0 bottom-0 max-h-full rounded-t-xl border-t'
    : side === 'left' ? 'inset-y-0 left-0 w-[min(320px,85%)] border-r' : 'inset-y-0 right-0 w-[min(320px,85%)] border-l';
  return (
    <section role="region" aria-label={title}
      className={`absolute z-40 flex flex-col overflow-hidden border-ink-700 bg-ink-900 shadow-[0_0_48px_-8px_rgba(0,0,0,0.85)] ${pos} ${className}`}>
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-ink-800 pl-3 pr-1">
        {side === 'bottom' && <span className="absolute left-1/2 top-1 h-1 w-9 -translate-x-1/2 rounded-full bg-ink-600" aria-hidden />}
        <h2 className="text-[13px] font-semibold text-ink-100">{title}</h2>
        <button onClick={onClose} aria-label={`Close ${title}`} className="grid h-9 w-9 place-items-center rounded-md text-ink-400 hover:bg-ink-800 hover:text-white"><X size={17} /></button>
      </header>
      <div className="in-sheet min-h-0 flex-1">{children}</div>
    </section>
  );
}
