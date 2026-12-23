import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Maximize2, ChevronFirst, ChevronLast, Frame, Upload, Loader2, SplitSquareHorizontal } from 'lucide-react';
import { useProject } from '../../stores/editorStore';
import { projectDuration } from '../../engine/timeline';
import { formatTime } from '../../utils/format';
import { usePlayback } from './context';
import { useImport } from '../media/useImport';
import { ACCEPT } from '../../services/media';

/** Preview canvas renders at a reduced internal resolution for speed; export uses full resolution. */
const PREVIEW_MAX = 960;

export function Preview() {
  const project = useProject();
  const { time, playing, engine } = usePlayback();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [safe, setSafe] = useState(false);
  const [compare, setCompare] = useState(false);
  useEffect(() => () => engine.setCompare(false), [engine]);
  const [drag, setDrag] = useState(false);
  const { busy, run: importFiles } = useImport(() => engine.currentTime);

  const W = project?.settings.width ?? 1920;
  const H = project?.settings.height ?? 1080;
  const k = Math.min(1, PREVIEW_MAX / Math.max(W, H));

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const s = Math.min((r.width - 24) / W, (r.height - 24) / H);
      setBox({ w: Math.max(0, Math.floor(W * s)), h: Math.max(0, Math.floor(H * s)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H]);

  useEffect(() => { engine.attach(canvas.current); return () => engine.attach(null); }, [engine]);
  useEffect(() => { engine.render(); }, [engine, W, H]);

  const dur = project ? projectDuration(project) : 0;
  const fps = project?.settings.fps ?? 30;
  const empty = !!project && project.tracks.every((t) => !t.clips.length);
  const frame = 1 / fps;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.025),transparent_70%)]">
      <div ref={wrap} className="relative flex min-h-0 flex-1 items-center justify-center"
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true); } }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void importFiles(Array.from(e.dataTransfer.files)); }}>
        <div className="relative" style={{ width: box.w, height: box.h }}>
          <canvas ref={canvas} width={Math.round(W * k)} height={Math.round(H * k)} style={{ width: box.w, height: box.h }}
            className="block rounded-sm bg-black shadow-[0_24px_70px_-24px_rgba(0,0,0,0.95)] ring-1 ring-white/5" aria-label="Video preview" onClick={() => engine.toggle()} />
          {safe && (
            <div className="pointer-events-none absolute inset-0" aria-hidden>
              <div className="absolute inset-[5%] rounded-sm border border-dashed border-white/35" />
              <div className="absolute inset-[10%] rounded-sm border border-dashed border-saffron-400/50" />
              <div className="absolute left-1/2 top-1/2 h-4 w-px -translate-x-1/2 -translate-y-1/2 bg-white/40" />
              <div className="absolute left-1/2 top-1/2 h-px w-4 -translate-x-1/2 -translate-y-1/2 bg-white/40" />
            </div>
          )}
          {empty && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
              <span className="grid h-11 w-11 place-items-center rounded-lg bg-white/5 text-ink-300 ring-1 ring-white/10">{busy ? <Loader2 size={20} className="animate-spin" /> : <Upload size={20} />}</span>
              <p className="text-sm font-medium text-ink-200">{busy ?? 'Drop video, audio or images here'}</p>
              {!busy && <button className="btn-secondary" onClick={() => fileInput.current?.click()}>Choose files</button>}
              <input ref={fileInput} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { void importFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
            </div>
          )}
          {drag && <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-sm bg-ember-500/10 text-sm font-medium text-ember-200 ring-2 ring-inset ring-ember-500">Drop to add at the playhead</div>}
        </div>
      </div>
      <div className="@container border-t border-ink-800 bg-ink-900/60">
        <div className="flex flex-wrap items-center gap-x-2 px-2 py-1 @lg:grid @lg:grid-cols-[1fr_auto_1fr] @lg:px-3">
          <div className="order-1 font-mono text-xs tabular-nums">
            <span className="text-ink-100" aria-label="Current time">{formatTime(time, true, fps)}</span>
            <span className="text-ink-600"> / </span>
            <span className="text-ink-500">{formatTime(dur, true, fps)}</span>
          </div>
          <div className="order-3 flex w-full items-center justify-center gap-0.5 @lg:order-2 @lg:w-auto">
            <TBtn label="Go to start (Home)" onClick={() => engine.seek(0)}><ChevronFirst size={17} /></TBtn>
            <TBtn label="Back 1 second" onClick={() => engine.seek(engine.currentTime - 1)} className="hidden @xs:grid"><SkipBack size={16} /></TBtn>
            <TBtn label="Previous frame (←)" onClick={() => engine.seek(engine.currentTime - frame)}><span className="font-mono text-[10px]">−1f</span></TBtn>
            <button aria-label={playing ? 'Pause' : 'Play'} data-tip={playing ? 'Pause (Space)' : 'Play (Space)'} className="btn-primary mx-1.5 h-10 w-10 rounded-full" onClick={() => engine.toggle()}>
              {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
            </button>
            <TBtn label="Next frame (→)" onClick={() => engine.seek(engine.currentTime + frame)}><span className="font-mono text-[10px]">+1f</span></TBtn>
            <TBtn label="Forward 1 second" onClick={() => engine.seek(engine.currentTime + 1)} className="hidden @xs:grid"><SkipForward size={16} /></TBtn>
            <TBtn label="Go to end" onClick={() => engine.seek(dur)}><ChevronLast size={17} /></TBtn>
          </div>
          <div className="order-2 ml-auto flex items-center justify-end gap-0.5 @lg:order-3">
            <span className="mr-1 hidden font-mono text-[10px] text-ink-500 @md:inline">{W}×{H}</span>
            <TBtn label="Safe zones" pressed={safe} onClick={() => setSafe((v) => !v)}><Frame size={15} /></TBtn>
            <TBtn label="Before / after" pressed={compare} onClick={() => { const on = !compare; setCompare(on); engine.setCompare(on); }}><SplitSquareHorizontal size={15} /></TBtn>
            <TBtn label="Fullscreen preview" onClick={() => canvas.current?.requestFullscreen?.()}><Maximize2 size={15} /></TBtn>
          </div>
        </div>
      </div>
    </div>
  );
}

function TBtn({ label, onClick, children, pressed, className = 'grid' }: { label: string; onClick: () => void; children: React.ReactNode; pressed?: boolean; className?: string }) {
  return (
    <button aria-label={label.replace(/ \(.+\)$/, '')} data-tip={label} aria-pressed={pressed} onClick={onClick}
      className={`${className} h-9 min-w-9 place-items-center rounded-md px-1 transition-colors ${pressed ? 'bg-ember-500/15 text-ember-300' : 'text-ink-400 hover:bg-ink-800 hover:text-white'}`}>
      {children}
    </button>
  );
}
