import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, CheckCircle2, AlertTriangle, Film } from 'lucide-react';
import { Dialog } from '../../components/ui/Dialog';
import { Button } from '../../components/ui/Button';
import { useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { AUDIO_BITRATES, AUDIO_CODECS, EXPORT_PRESETS, clampRatio, type CustomRatio, FPS_CHOICES, VIDEO_CODECS, presetSize, probeEncoders, startExport, type OutputShape, type Reframe, type AudioCodecChoice, type EncoderSupport, type ExportPreset, type ExportProgress, type QualityChoice, type VideoCodecChoice } from '../../services/exporter';
import { checkCompatibility } from '../../services/compat';
import { projectDuration } from '../../engine/timeline';
import { formatBytes, formatTime, safeFileName } from '../../utils/format';

type State = { kind: 'idle' } | { kind: 'running'; p: ExportProgress; started: number } | { kind: 'done'; url: string; size: number; codecs: string; secs: number } | { kind: 'error'; message: string };

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const project = useProject();
  const defaultPreset = useSettings((s) => s.defaultExport);
  const [preset, setPreset] = useState<ExportPreset>(defaultPreset);
  const [quality, setQuality] = useState<QualityChoice>('high');
  const [fps, setFps] = useState<number | null>(null);
  const [mbps, setMbps] = useState<string>('');
  const [vCodec, setVCodec] = useState<VideoCodecChoice>('auto');
  const [aCodec, setACodec] = useState<AudioCodecChoice>('auto');
  const [outShape, setOutShape] = useState<OutputShape>('project');
  const [reframe, setReframe] = useState<Reframe>('fit');
  const [custom, setCustom] = useState<CustomRatio>({ w: 21, h: 9 });
  const [abr, setAbr] = useState<number>(192);
  const [fileName, setFileName] = useState('');
  const [transparent, setTransparent] = useState(false);
  const [support, setSupport] = useState<EncoderSupport | null>(null);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const cancelRef = useRef<(() => void) | null>(null);
  const compat = checkCompatibility();

  useEffect(() => () => { if (state.kind === 'done') URL.revokeObjectURL(state.url); }, [state]);
  const pid = project?.id;
  const shape = project ? `${project.settings.width}x${project.settings.height}` : '';
  useEffect(() => {
    if (!open || !project || !compat.canExport) return;
    let alive = true;
    probeEncoders(project, outShape, custom).then((s) => { if (alive) setSupport(s); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pid, shape, outShape, custom.w, custom.h]);
  if (!project) return null;
  const outFps = fps ?? project.settings.fps;
  const bitrate = Number(mbps) > 0 ? Math.min(200, Number(mbps)) * 1e6 : undefined;
  const dur = projectDuration(project);
  const size = presetSize(project, preset, outShape, custom);
  const ext = transparent ? 'webm' : 'mp4';
  const outName = safeFileName(fileName.trim().replace(/\.(mp4|webm)$/i, '') || project.name, ext);
  const shapes: { id: OutputShape; label: string; w: number; h: number }[] = [
    { id: 'project', label: 'Project', w: project.settings.width, h: project.settings.height },
    ...(['16:9', '9:16', '1:1', '4:5'] as const).map((id) => { const [w, h] = id.split(':').map(Number); return { id, label: id, w, h }; })
      .filter((s) => Math.abs(s.w / s.h - project.settings.width / project.settings.height) > 0.01),
    { id: 'custom', label: 'Custom', w: custom.w, h: custom.h },
  ];

  const run = async () => {
    const started = performance.now();
    setState({ kind: 'running', p: { phase: 'preparing', value: 0 }, started });
    const job = startExport(project, { preset, fps: outFps, quality, bitrate, videoCodec: vCodec, audioCodec: aCodec, shape: outShape, reframe, custom, audioBitrate: abr * 1000, transparent }, (p) => setState({ kind: 'running', p, started }));
    cancelRef.current = job.cancel;
    try {
      const r = await job.promise;
      setState({ kind: 'done', url: URL.createObjectURL(r.blob), size: r.blob.size, codecs: `${r.videoCodec.toUpperCase()}${r.audioCodec ? ` + ${r.audioCodec.toUpperCase()}` : ' (no audio)'}`, secs: (performance.now() - started) / 1000 });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setState({ kind: 'idle' });
      else setState({ kind: 'error', message: e instanceof Error ? e.message : 'Export failed.' });
    } finally { cancelRef.current = null; }
  };

  const reset = () => { if (state.kind === 'done') URL.revokeObjectURL(state.url); setState({ kind: 'idle' }); };
  const close = () => { if (state.kind === 'running') return; reset(); onClose(); };
  const phaseLabel = state.kind === 'running' ? { preparing: 'Preparing media…', audio: 'Mixing audio…', video: 'Rendering video…', finalizing: 'Finishing file…' }[state.p.phase] : '';
  const pct = state.kind === 'running' ? (state.p.phase === 'video' ? 5 + state.p.value * 93 : state.p.phase === 'audio' ? state.p.value * 5 : state.p.phase === 'finalizing' ? 99 : 0) : 0;

  return (
    <Dialog open={open} onClose={close} title="Export video" footer={compat.canExport && dur > 0 && state.kind === 'idle' ? (
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 truncate text-[11px] text-ink-500"><Film size={12} className="mr-1 inline" />MP4 · {size.width}×{size.height} · {outFps} fps · {formatTime(dur)}{bitrate ? ` · ${Number(mbps)} Mbps` : ''}</p>
        <Button variant="primary" onClick={run}><Download size={16} /> Export {transparent ? 'WebM' : 'MP4'}</Button>
      </div>
    ) : undefined}>
      {!compat.canExport ? (
        <p className="text-sm text-red-400">This browser can't export video (WebCodecs is missing). Please use the latest Chrome or Edge.</p>
      ) : dur <= 0 ? (
        <p className="text-sm text-ink-400">Your timeline is empty. Add some media first.</p>
      ) : state.kind === 'idle' ? (
        <div className="space-y-5">
          <div>
            <p className="section-title mb-2">Frame</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Output frame">
              {shapes.map((s) => {
                const r = s.w / s.h;
                return (
                  <button key={s.id} onClick={() => setOutShape(s.id)} aria-pressed={outShape === s.id} aria-label={s.id === 'project' ? 'Frame: project' : `Frame ${s.label}`}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${outShape === s.id ? 'border-ember-500 bg-ember-500/5 text-ink-100' : 'border-ink-700 text-ink-300 hover:border-ink-500'}`}>
                    <span className="inline-block rounded-[2px] border border-current" style={{ width: r >= 1 ? 16 : 16 * r, height: r >= 1 ? 16 / r : 16 }} />
                    {s.label}
                  </button>
                );
              })}
            </div>
            {outShape !== 'project' && (
              <div className="mt-2 flex items-center gap-2 text-xs text-ink-400" role="group" aria-label="Reframe">
                <button onClick={() => setReframe('fit')} aria-pressed={reframe === 'fit'} className={`chip ${reframe === 'fit' ? 'chip-on' : ''}`}>Fit (bars)</button>
                <button onClick={() => setReframe('fill')} aria-pressed={reframe === 'fill'} className={`chip ${reframe === 'fill' ? 'chip-on' : ''}`}>Fill (crop centre)</button>
                <span>For a custom framing, create a project in that shape instead.</span>
              </div>
            )}
            {outShape === 'custom' && (
              <div className="mt-2 flex items-center gap-2 text-xs text-ink-300" role="group" aria-label="Custom aspect ratio">
                Ratio
                <input aria-label="Ratio width" inputMode="numeric" className="field w-14 text-center" value={custom.w} onChange={(e) => setCustom((c) => ({ ...c, w: Number(e.target.value.replace(/\D/g, '')) || 0 }))} onBlur={() => setCustom((c) => clampRatio(c))} />
                :
                <input aria-label="Ratio height" inputMode="numeric" className="field w-14 text-center" value={custom.h} onChange={(e) => setCustom((c) => ({ ...c, h: Number(e.target.value.replace(/\D/g, '')) || 0 }))} onBlur={() => setCustom((c) => clampRatio(c))} />
                <span className="text-ink-500">between 1:4 and 4:1</span>
              </div>
            )}
          </div>
          <div>
            <p className="section-title mb-2">Resolution</p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(EXPORT_PRESETS) as ExportPreset[]).map((k) => {
                const s = presetSize(project, k, outShape, custom);
                const ok = support ? support.presets[k] : k === '720p' || k === '1080p';
                return (
                  <button key={k} onClick={() => setPreset(k)} aria-pressed={preset === k} disabled={!ok}
                    title={ok ? undefined : 'Your browser cannot encode this size'}
                    className={`rounded-lg border px-3 py-2.5 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${preset === k ? 'border-ember-500 bg-ember-500/5' : 'border-ink-700 hover:border-ink-500'}`}>
                    <span className="block font-semibold">{EXPORT_PRESETS[k].label}</span>
                    <span className="text-xs text-ink-400">{s.width} × {s.height}{!ok ? ' · not supported here' : ''}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <label className="block text-xs">
            <span className="section-title mb-2 block">File name</span>
            <span className="flex items-center gap-2"><input aria-label="File name" className="field min-w-0 flex-1" placeholder={project.name} maxLength={80} value={fileName} onChange={(e) => setFileName(e.target.value)} /><span className="text-ink-500">.{ext}</span></span>
          </label>
          <div>
            <p className="section-title mb-2">Quality</p>
            <div className="grid grid-cols-4 gap-2">
              {(['low', 'medium', 'high', 'very-high'] as const).map((q) => <button key={q} onClick={() => { setQuality(q); setMbps(''); }} aria-pressed={quality === q && !bitrate} className={`rounded-lg border p-2 text-xs capitalize ${quality === q && !bitrate ? 'border-ember-500 bg-ember-500/5' : 'border-ink-700 hover:border-ink-500'}`}>{q.replace('-', ' ')}</button>)}
            </div>
          </div>
          <details className="rounded-lg border border-ink-800 p-3">
            <summary className="cursor-pointer text-sm text-ink-200">Advanced settings</summary>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1"><span className="text-ink-400">Frame rate</span>
                <select aria-label="Frame rate" className="field w-full" value={outFps} onChange={(e) => setFps(Number(e.target.value))}>
                  {[...new Set([...FPS_CHOICES, project.settings.fps])].sort((a, b) => a - b).map((f) => <option key={f} value={f}>{f} fps</option>)}
                </select>
              </label>
              <label className="space-y-1"><span className="text-ink-400">Bitrate (Mbps, optional)</span>
                <input aria-label="Bitrate in Mbps" className="field w-full" inputMode="decimal" placeholder="Auto" value={mbps} onChange={(e) => setMbps(e.target.value.replace(/[^0-9.]/g, '').slice(0, 5))} />
              </label>
              <label className="space-y-1"><span className="text-ink-400">Video codec</span>
                <select aria-label="Video codec" className="field w-full" value={vCodec} onChange={(e) => setVCodec(e.target.value as VideoCodecChoice)}>
                  <option value="auto">Auto (best supported)</option>
                  {VIDEO_CODECS.map((c) => <option key={c.id} value={c.id} disabled={support ? !support.video[c.id] : false}>{c.label}{support && !support.video[c.id] ? ' — not supported' : ''}</option>)}
                </select>
              </label>
              <label className="space-y-1"><span className="text-ink-400">Audio quality</span>
                <select aria-label="Audio quality" className="field w-full" value={abr} onChange={(e) => setAbr(Number(e.target.value))}>
                  {AUDIO_BITRATES.map((b) => <option key={b} value={b}>{b} kbps{b === 192 ? ' (default)' : ''}</option>)}
                </select>
              </label>
              <label className="space-y-1"><span className="text-ink-400">Audio codec</span>
                <select aria-label="Audio codec" className="field w-full" value={aCodec} onChange={(e) => setACodec(e.target.value as AudioCodecChoice)}>
                  <option value="auto">Auto (AAC if available)</option>
                  {AUDIO_CODECS.map((c) => <option key={c.id} value={c.id} disabled={support ? !support.audio[c.id] : false}>{c.label}{support && !support.audio[c.id] ? ' — not supported' : ''}</option>)}
                </select>
              </label>
            </div>
            <label className="mt-3 flex items-start justify-between gap-3 text-xs text-ink-300">
              <span>Transparent background (WebM, VP9 with alpha)<span className="block text-[10px] text-ink-500">Areas with no picture (e.g. after background removal) stay see-through. Audio is Opus. Plays in Chrome, Edge, Firefox and editors that read WebM alpha.</span></span>
              <input type="checkbox" aria-label="Transparent background" checked={transparent} disabled={support ? !support.video.vp9 : false} onChange={(e) => setTransparent(e.target.checked)} />
            </label>
          </details>
          <p className="text-[11px] leading-relaxed text-ink-500">Rendering happens on this device. Options your browser can't encode are disabled.</p>
        </div>
      ) : state.kind === 'running' ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin text-ember-500" /> {phaseLabel}</div>
          <div className="h-2 overflow-hidden rounded-full bg-ink-800" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-2 bg-ember-500 transition-[width]" style={{ width: `${pct}%` }} />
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
          <a href={state.url} download={outName} className="btn-primary h-10 w-full text-sm"><Download size={16} /> Download {transparent ? 'WebM' : 'MP4'}</a>
          <button className="text-xs text-ink-400 hover:text-white" onClick={reset}>Export again</button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm"><AlertTriangle size={16} className="mt-0.5 shrink-0 text-red-400" /> {state.message}</div>
          <p className="text-xs text-ink-400">Your project is not affected. Try again, or pick a lower resolution, the other video codec, or close other tabs to free memory.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => setState({ kind: 'idle' })}>Change settings</Button>
            <Button variant="primary" onClick={run}>Try again</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
