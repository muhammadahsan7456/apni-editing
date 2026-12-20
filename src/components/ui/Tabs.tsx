/** Accessible segmented tabs (roving arrow-key focus). */
import { useRef } from 'react';

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    onChange(tabs[n].id);
    refs.current[n]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="flex gap-0.5 rounded-lg border border-ink-800 bg-ink-950/60 p-0.5">
      {tabs.map((t, i) => (
        <button key={t.id} ref={(el) => { refs.current[i] = el; }} role="tab" aria-selected={value === t.id} tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)} onKeyDown={(e) => onKey(e, i)}
          className={`h-7 flex-1 rounded-md text-xs font-medium transition-colors ${value === t.id ? 'bg-ink-700 text-white shadow-sm' : 'text-ink-400 hover:text-ink-100'}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
