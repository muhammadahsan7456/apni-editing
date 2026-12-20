export function Slider({ label, value, min, max, step = 1, onChange, onCommit, unit = '', format }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string;
  onChange: (v: number) => void; onCommit?: () => void; format?: (v: number) => string;
}) {
  const id = `s-${label.replace(/\s+/g, '-').toLowerCase()}`;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="text-ink-300">{label}</label>
        <span className="tabular-nums text-ink-400">{format ? format(value) : `${Math.round(value * 100) / 100}${unit}`}</span>
      </div>
      <input
        id={id} type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit} onKeyUp={onCommit}
        onDoubleClick={() => { onChange(min < 0 ? 0 : min); onCommit?.(); }}
        className="w-full"
      />
    </div>
  );
}
