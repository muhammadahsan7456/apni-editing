import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, CheckCircle2, AlertTriangle, Film } from 'lucide-react';
import { Dialog } from '../../components/ui/Dialog';
import { Button } from '../../components/ui/Button';
import { useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { EXPORT_PRESETS, presetSize, startExport, type ExportPreset, type ExportProgress } from '../../services/exporter';
import { checkCompatibility } from '../../services/compat';
import { projectDuration } from '../../engine/timeline';
import { formatBytes, formatTime, safeFileName } from '../../utils/format';

type State = { kind: 'idle' } | { kind: 'running'; p: ExportProgress; started: number } | { kind: 'done'; url: string; size: number; codecs: string; secs: number } | { kind: 'error'; message: string };

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const project = useProject();
  const defaultPreset = useSettings((s) => s.defaultExport);
  const [preset, setPreset] = useState<ExportPreset>(defaultPreset);
  const [quality, setQuality] = useState<'high' | 'medium'>('high');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const cancelRef = useRef<(() => void) | null>(null);
  const compat = checkCompatibility();

  useEffect(() => () => { if (state.kind === 'done') URL.revokeObjectURL(state.url); }, [state]);
  if (!project) return null;
  const dur = projectDuration(project);
  const size = presetSize(project, preset);

  const run = async () => {
    const started = performance.now();
    setState({ kind: 'running', p: { phase: 'preparing', value: 0 }, started });
    const job = startExport(project, { preset, fps: project.settings.fps, quality }, (p) => setState({ kind: 'running', p, started }));
    cancelRef.current = job.cancel;
    try {
      const r = await job.promise;
      setState({ kind: 'done', url: URL.createObjectURL(r.blob), size: r.blob.size, codecs: `${r.videoCodec.toUpperCase()}${r.audioCodec ? ` + ${r.audioCodec.toUpperCase()}` : ' (no audio)'}`, secs: (performance.now() - started) / 1000 });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setState({ kind: 'idle' });
      else setState({ kind: 'error', message: e instanceof Error ? e.message : 'Export failed.' });
    } finally { cancelRef.current = null; }
  };

  const close = () => { if (state.kind === 'running') return; setState({ kind: 'idle' }); onClose(); };
  const phaseLabel = state.kind === 'running' ? { preparing: 'Preparing media…', audio: 'Mixing audio…', video: 'Rendering video…', finalizing: 'Finishing file…' }[state.p.phase] : '';
  const pct = state.kind === 'running' ? (state.p.phase === 'video' ? 5 + state.p.value * 93 : state.p.phase === 'audio' ? state.p.value * 5 : state.p.phase === 'finalizing' ? 99 : 0) : 0;

  return (
    <Dialog open={open} onClose={close} title="Export video">
      {!compat.canExport ? (
        <p className="text-sm text-red-400">This browser can't export video (WebCodecs is missing). Please use the latest Chrome or Edge.</p>
      ) : dur <= 0 ? (
        <p className="text-sm text-ink-400">Your timeline is empty. Add some media first.</p>
      ) : state.kind === 'idle' ? (
        <div className="space-y-5">
          <div>
            <p className="label">Resolution</p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(EXPORT_PRESETS) as ExportPreset[]).map((k) => {
                const s = presetSize(project, k);
                return (
                  <button key={k} onClick={() => setPreset(k)} aria-pressed={preset === k} className={`rounded-xl border p-3 text-left ${preset === k ? 'border-ember-500 bg-ember-500/5' : 'border-ink-700'}`}>
                    <span className="block font-semibold">{EXPORT_PRESETS[k].label}</span><span className="text-xs text-ink-400">{s.width} × {s.height}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <p className="label">Quality</p>
            <div className="grid grid-cols-2 gap-2">
              {(['high', 'medium'] as const).map((q) => <button key={q} onClick={() => setQuality(q)} aria-pressed={quality === q} className={`rounded-xl border p-2 text-sm capitalize ${quality === q ? 'border-ember-500 bg-ember-500/5' : 'border-ink-700'}`}>{q}{q === 'medium' ? ' (smaller file)' : ''}</button>)}
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-ink-850 p-3 text-xs text-ink-400"><Film size={14} /> MP4 · {project.settings.fps} fps · {formatTime(dur)} long · {size.width}×{size.height}</div>
          <Button variant="primary" className="w-full" onClick={run}><Download size={16} /> Export MP4</Button>
        </div>
      ) : state.kind === 'running' ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin text-ember-500" /> {phaseLabel}</div>
          <div className="h-2 overflow-hidden rounded-full bg-ink-800" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="brand-gradient h-2 transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-ink-400">{Math.round(pct)}% · keep this tab open. Everything is processed on your device.</p>
          <Button className="w-full" onClick={() => cancelRef.current?.()}>Cancel export</Button>
        </div>
      ) : state.kind === 'done' ? (
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto text-lagoon-400" size={36} />
          <p className="font-medium">Your video is ready</p>
          <p className="text-xs text-ink-400">{formatBytes(state.size)} · {state.codecs} · rendered in {state.secs.toFixed(1)}s</p>
          <video src={state.url} controls className="mx-auto max-h-56 rounded-lg bg-black" />
          <a href={state.url} download={safeFileName(project.name, 'mp4')} className="brand-gradient inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold text-ink-950"><Download size={16} /> Download MP4</a>
          <button className="text-xs text-ink-400 hover:text-white" onClick={() => setState({ kind: 'idle' })}>Export again</button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm"><AlertTriangle size={16} className="mt-0.5 shrink-0 text-red-400" /> {state.message}</div>
          <Button className="w-full" onClick={() => setState({ kind: 'idle' })}>Back</Button>
        </div>
      )}
    </Dialog>
  );
}
