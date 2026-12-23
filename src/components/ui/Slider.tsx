import { useState } from 'react';

/**
 * Labelled range slider with an editable numeric value (type a number + Enter) and
 * double-click to reset. The typed number is in the same units the value is shown in.
 */
export function Slider({ label, value, min, max, step = 1, onChange, onCommit, unit = '', format, resetTo }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string;
  onChange: (v: number) => void; onCommit?: () => void; format?: (v: number) => string; resetTo?: number;
}) {
  const id = `s-${label.replace(/\s+/g, '-').toLowerCase()}`;
  const shown = format ? format(value) : `${Math.round(value * 100) / 100}${unit}`;
  const factor = format ? (parseFloat(format(1)) || 1) : 1;
  const [draft, setDraft] = useState<string | null>(null);
  const reset = resetTo ?? (min < 0 ? 0 : min);
  const pct = ((value - min) / (max - min || 1)) * 100;
  const commitDraft = () => {
    if (draft === null) return;
    const n = parseFloat(draft.replace(',', '.'));
    setDraft(null);
    if (!Number.isFinite(n)) return;
    onChange(Math.min(max, Math.max(min, n / factor)));
    onCommit?.();
  };
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id} className="truncate text-ink-300" title="Double-click the slider to reset">{label}</label>
        <input
          aria-label={`${label} value`}
          className="h-6 w-16 rounded border border-transparent bg-transparent px-1 text-right font-mono text-[11px] tabular-nums text-ink-300 outline-none hover:border-ink-700 focus:border-ember-500 focus:bg-ink-950"
          value={draft ?? shown}
          onFocus={(e) => { setDraft(String(Math.round(value * factor * 100) / 100)); requestAnimationFrame(() => e.target.select()); }}
          onChange={(e) => setDraft(e.target.value.slice(0, 10))}
          onBlur={commitDraft}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); } }}
        />
      </div>
      <input
        id={id} type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit} onKeyUp={onCommit}
        onDoubleClick={() => { onChange(reset); onCommit?.(); }}
        className="apni-range w-full"
        style={{ '--fill': `${pct}%` } as React.CSSProperties}
      />
    </div>
  );
}
