import { useRef, type PointerEvent as RPointerEvent } from 'react';

/**
 * Colour wheel: drag the dot to tint a tonal range. Angle = hue, distance from the centre = amount.
 * Arrow keys nudge it (←/→ hue, ↑/↓ amount) and double-click resets.
 */
export function ColorWheel({ label, value, onChange, onCommit }: {
  label: string; value: [number, number]; onChange: (v: [number, number]) => void; onCommit: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [hue, amt] = value;
  const rad = ((hue - 90) * Math.PI) / 180; // 0° (red) at the top
  const r = (amt / 100) * 50;
  const fromPointer = (e: PointerEvent | RPointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    const dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2);
    const a = Math.min(100, (Math.hypot(dx, dy) / (b.width / 2)) * 100);
    const h = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
    onChange([Math.round(h), Math.round(a)]);
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    fromPointer(e);
    const move = (ev: PointerEvent) => fromPointer(ev);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); onCommit(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    let next: [number, number] | null = null;
    if (e.key === 'ArrowLeft') next = [(hue - step + 360) % 360, amt];
    if (e.key === 'ArrowRight') next = [(hue + step) % 360, amt];
    if (e.key === 'ArrowUp') next = [hue, Math.min(100, amt + step)];
    if (e.key === 'ArrowDown') next = [hue, Math.max(0, amt - step)];
    if (next) { e.preventDefault(); onChange(next); onCommit(); }
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        ref={ref} role="slider" tabIndex={0} aria-label={`${label} colour wheel`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={amt}
        aria-valuetext={amt ? `hue ${hue}°, amount ${amt}` : 'neutral'}
        onPointerDown={down} onKeyDown={key} onDoubleClick={() => { onChange([0, 0]); onCommit(); }}
        className="relative aspect-square w-full max-w-[84px] touch-none cursor-crosshair rounded-full border border-ink-700 outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
        style={{ background: 'radial-gradient(circle, #8a8a8a 0%, rgba(138,138,138,0) 70%), conic-gradient(from 0deg, #f44, #ff4, #4f4, #4ff, #44f, #f4f, #f44)' }}
      >
        <span className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-black/40 shadow"
          style={{ left: `${50 + Math.cos(rad) * r}%`, top: `${50 + Math.sin(rad) * r}%` }} />
      </div>
      <span className="text-[10px] text-ink-400">{label}{amt ? ` · ${amt}` : ''}</span>
    </div>
  );
}
