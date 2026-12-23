/**
 * Accessible popup menu used for dropdowns (project cards, top bar) and right-click context
 * menus (timeline clips). Positioned in the viewport (flips/clamps so it never overflows),
 * closes on Escape, outside click, scroll or selection; arrow keys move between items.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}
export type MenuEntry = MenuItem | 'separator';

export function MenuPopup({ x, y, items, onClose, label }: { x: number; y: number; items: MenuEntry[]; onClose: () => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y, ready: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const left = Math.max(8, Math.min(x, vw - r.width - 8));
    const top = y + r.height > vh - 8 ? Math.max(8, y - r.height) : y;
    setPos({ left, top, ready: true });
    el.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
  }, [x, y]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (ref.current?.contains(t) || t.closest?.('[aria-haspopup="menu"][aria-expanded="true"]')) return; // the trigger toggles itself
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const els = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
      const i = els.indexOf(document.activeElement as HTMLElement);
      els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus();
    };
    const close = () => onClose();
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [onClose]);
  return createPortal(
    <div ref={ref} role="menu" aria-label={label}
      className="fixed z-[55] min-w-48 rounded-lg border border-ink-200 bg-white p-1 text-[13px] text-ink-900 dark:border-ink-700 dark:bg-ink-850 dark:text-ink-100 shadow-[0_16px_40px_-8px_rgba(0,0,0,0.75)]"
      style={{ left: pos.left, top: pos.top, visibility: pos.ready ? 'visible' : 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) => it === 'separator'
        ? <div key={`s${i}`} role="separator" className="my-1 h-px bg-ink-200 dark:bg-ink-700" />
        : (
          <button key={it.label} role="menuitem" disabled={it.disabled}
            onClick={() => { onClose(); it.onSelect(); }}
            className={`flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left outline-none transition-colors disabled:opacity-35 sm:h-8 ${it.danger ? 'text-red-600 dark:text-red-300 hover:bg-red-500/15 focus:bg-red-500/15' : 'hover:bg-ink-100 focus:bg-ink-100 dark:hover:bg-ink-700 dark:focus:bg-ink-700'}`}>
            <span className="grid w-4 place-items-center text-ink-400">{it.icon}</span>
            <span className="flex-1">{it.label}</span>
            {it.shortcut && <span className="font-mono text-[10px] text-ink-500">{it.shortcut}</span>}
          </button>
        ))}
    </div>,
    document.body,
  );
}

/** A button that opens a dropdown menu below itself. */
export function DropdownMenu({ label, items, children, className = '' }: { label: string; items: MenuEntry[]; children: ReactNode; className?: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button ref={btn} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={!!at} className={className}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (at) { setAt(null); return; } const r = btn.current!.getBoundingClientRect(); setAt({ x: r.right - 192, y: r.bottom + 4 }); }}>
        {children}
      </button>
      {at && <MenuPopup x={at.x} y={at.y} items={items} label={label} onClose={() => { setAt(null); btn.current?.focus(); }} />}
    </>
  );
}
