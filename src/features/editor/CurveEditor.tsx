/** Tone-curve editor: three draggable points (25 / 50 / 75 % input) per channel, drawn with the same maths as the GPU pass. */
import { useRef, useState } from 'react';
import type { CurvePoints, Curves } from '../../types/project';
import { curveTable } from '../../engine/color';

const CH: { id: keyof Curves; label: string; color: string }[] = [
  { id: 'master', label: 'Master', color: '#eceef4' }, { id: 'r', label: 'Red', color: '#ff6b6b' },
  { id: 'g', label: 'Green', color: '#4ade80' }, { id: 'b', label: 'Blue', color: '#60a5fa' },
];
const S = 160;

export function CurveEditor({ curves, onChange, onCommit }: { curves: Curves; onChange: (c: Curves) => void; onCommit: () => void }) {
  const [ch, setCh] = useState<keyof Curves>('master');
  const svg = useRef<SVGSVGElement>(null);
  const pts = curves[ch];
  const color = CH.find((c) => c.id === ch)!.color;
  const table = curveTable(pts);
  const path = Array.from({ length: 33 }, (_, i) => { const x = i / 32; return `${i ? 'L' : 'M'}${x * S},${(1 - table[Math.round(x * 255)]) * S}`; }).join('');
  const set = (i: number, v: number) => {
    const next = [...pts] as CurvePoints;
    next[i] = Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    onChange({ ...curves, [ch]: next });
  };
  const drag = (i: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = svg.current!.getBoundingClientRect();
      set(i, 1 - (ev.clientY - r.top) / r.height);
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); onCommit(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-1" role="group" aria-label="Curve channel">
        {CH.map((c) => <button key={c.id} aria-pressed={ch === c.id} onClick={() => setCh(c.id)} className={`chip ${ch === c.id ? 'chip-on' : ''}`}>{c.label}</button>)}
      </div>
      <svg ref={svg} viewBox={`-6 -6 ${S + 12} ${S + 12}`} className="aspect-square w-full touch-none rounded-lg bg-ink-950" role="img" aria-label={`${ch} curve`}>
        {[0.25, 0.5, 0.75].map((g) => <g key={g} stroke="#212634" strokeWidth={1}><line x1={g * S} y1={0} x2={g * S} y2={S} /><line x1={0} y1={g * S} x2={S} y2={g * S} /></g>)}
        <line x1={0} y1={S} x2={S} y2={0} stroke="#2e3445" strokeDasharray="3 3" />
        <path d={path} fill="none" stroke={color} strokeWidth={2} />
        {pts.map((v, i) => (
          <circle key={i} cx={(i + 1) * 0.25 * S} cy={(1 - v) * S} r={6} fill="#0c0e14" stroke={color} strokeWidth={2} className="cursor-ns-resize"
            onPointerDown={drag(i)} tabIndex={0} role="slider" aria-label={`${ch} curve point ${(i + 1) * 25}%`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
            onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); set(i, v + (e.key === 'ArrowUp' ? 0.01 : -0.01)); } }}
            onKeyUp={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') onCommit(); }} />
        ))}
      </svg>
    </div>
  );
}
