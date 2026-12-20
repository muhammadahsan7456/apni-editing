import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Maximize2 } from 'lucide-react';
import { useProject } from '../../stores/editorStore';
import { projectDuration } from '../../engine/timeline';
import { formatTime } from '../../utils/format';
import { usePlayback } from './context';

/** Preview canvas renders at a reduced internal resolution for speed; export uses full resolution. */
const PREVIEW_MAX = 960;

export function Preview() {
  const project = useProject();
  const { time, playing, engine } = usePlayback();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const W = project?.settings.width ?? 1920;
  const H = project?.settings.height ?? 1080;
  const k = Math.min(1, PREVIEW_MAX / Math.max(W, H));

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H);
      setBox({ w: Math.floor(W * s), h: Math.floor(H * s) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H]);

  useEffect(() => { engine.attach(canvas.current); return () => engine.attach(null); }, [engine]);
  useEffect(() => { engine.render(); }, [engine, W, H]);

  const dur = project ? projectDuration(project) : 0;
  const fps = project?.settings.fps ?? 30;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={wrap} className="relative flex min-h-0 flex-1 items-center justify-center p-3">
        <canvas ref={canvas} width={Math.round(W * k)} height={Math.round(H * k)} style={{ width: box.w, height: box.h }}
          className="rounded-md bg-black shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)]" aria-label="Video preview" onClick={() => engine.toggle()} />
      </div>
      <div className="flex items-center justify-center gap-2 pb-2">
        <span className="w-24 text-right font-mono text-xs tabular-nums text-ink-300">{formatTime(time, true, fps)}</span>
        <button aria-label="Back 1 second" className="rounded-full p-2 text-ink-300 hover:bg-ink-800 hover:text-white" onClick={() => engine.seek(engine.currentTime - 1)}><SkipBack size={18} /></button>
        <button aria-label={playing ? 'Pause' : 'Play'} className="brand-gradient flex h-11 w-11 items-center justify-center rounded-full text-ink-950 shadow-lg" onClick={() => engine.toggle()}>
          {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-0.5" />}
        </button>
        <button aria-label="Forward 1 second" className="rounded-full p-2 text-ink-300 hover:bg-ink-800 hover:text-white" onClick={() => engine.seek(engine.currentTime + 1)}><SkipForward size={18} /></button>
        <span className="w-24 font-mono text-xs tabular-nums text-ink-500">{formatTime(dur, true, fps)}</span>
        <button aria-label="Fullscreen preview" className="ml-2 rounded-full p-2 text-ink-400 hover:bg-ink-800 hover:text-white" onClick={() => canvas.current?.requestFullscreen?.()}><Maximize2 size={16} /></button>
      </div>
    </div>
  );
}
