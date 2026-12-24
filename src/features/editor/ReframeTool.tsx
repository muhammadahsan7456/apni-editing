import { useState } from 'react';
import type { Project, VideoClip } from '../../types/project';
import { ASPECT_PRESETS, type AspectPreset } from '../../types/project';
import { useEditor, useProject } from '../../stores/editorStore';
import { applyReframe, clearReframe, findClip } from '../../engine/timeline';
import { reframeBlocker, type ReframeSettings } from '../../engine/reframe';
import { MAX_REFRAME_SECONDS, findSubject } from '../../services/reframe';
import { Slider } from '../../components/ui/Slider';
import { toast } from '../../components/ui/toastStore';
import { useLive } from './useLive';

const aspectOf = (w: number, h: number): AspectPreset | null => (Object.keys(ASPECT_PRESETS) as AspectPreset[]).find((k) => ASPECT_PRESETS[k].width === w && ASPECT_PRESETS[k].height === h) ?? null;

/** Smart reframe: follows the main moving subject and keeps it in a 16:9 / 9:16 / 1:1 / 4:5 frame. */
export function ReframeTool({ clip }: { clip: VideoClip }) {
  const project = useProject();
  const apply = useEditor((s) => s.apply);
  const { live, commit } = useLive();
  const [job, setJob] = useState<{ value: number; cancel: () => void } | null>(null);
  if (!project) return null;
  const r = clip.reframe ?? null;
  const asset = project.assets.find((a) => a.id === clip.assetId);
  const sw = asset?.width ?? 0, sh = asset?.height ?? 0;
  const blocker = reframeBlocker(clip) ?? (!sw || !sh ? 'This clip\u2019s picture size is unknown.' : null);
  const tooLong = clip.out - clip.in > MAX_REFRAME_SECONDS + 0.01;
  const cur = aspectOf(project.settings.width, project.settings.height);
  const stale = !!r && (r.w !== project.settings.width || r.h !== project.settings.height);

  const setAspect = (a: AspectPreset) => {
    const { width, height } = ASPECT_PRESETS[a];
    apply((p: Project) => {
      let np: Project = { ...p, settings: { ...p.settings, width, height } };
      const c = findClip(np, clip.id)?.clip as VideoClip | undefined;
      if (c?.reframe) np = applyReframe(np, clip.id, { ...c.reframe, w: width, h: height }, sw, sh);
      return np;
    });
  };
  const set = (patch: Partial<ReframeSettings>, now = false) => {
    if (!r) return;
    const fn = (p: Project) => applyReframe(p, clip.id, { ...r, ...patch }, sw, sh);
    if (now) apply(fn); else live(fn);
  };
  const run = () => {
    const clipId = clip.id;
    const h = findSubject(project, clip, (v) => setJob((j) => (j ? { ...j, value: v } : j)));
    setJob({ value: 0, cancel: h.cancel });
    h.promise.then((samples) => {
      const st = useEditor.getState();
      const now = st.history?.present;
      const c = now && (findClip(now, clipId)?.clip as VideoClip | undefined);
      if (!now || !c) { toast.info('The clip was removed while the subject was being tracked.'); return; }
      st.apply((p) => applyReframe(p, clipId, {
        enabled: true, in: c.in, out: c.out, w: p.settings.width, h: p.settings.height, samples,
        zoom: c.reframe?.zoom ?? 1, shiftX: c.reframe?.shiftX ?? 0, shiftY: c.reframe?.shiftY ?? 0, follow: c.reframe?.follow ?? 0.5, lost: 0,
      }, sw, sh));
      const after = useEditor.getState().history?.present;
      const rf = after && (findClip(after, clipId)?.clip as VideoClip | undefined)?.reframe;
      if (rf && rf.lost >= 0.999) toast.info('No clear subject was found, so the frame stays centred. You can still move it by hand below.');
      else toast.success(rf && rf.lost > 0.2 ? `Subject tracked. It was out of sight for about ${Math.round(rf.lost * 100)}% of the clip; the frame holds then eases back.` : 'Subject tracked. The frame now follows it.');
    }).catch((e) => {
      if (e instanceof DOMException && e.name === 'AbortError') toast.info('Smart reframe canceled. The clip is unchanged.');
      else toast.error(e instanceof Error ? e.message : 'Could not track the subject.');
    }).finally(() => setJob(null));
  };

  return (
    <div className="space-y-2" aria-label="Smart reframe">
      <p className="text-xs text-ink-300">Frame shape</p>
      <div className="grid grid-cols-4 gap-1" role="group" aria-label="Frame shape">
        {(Object.keys(ASPECT_PRESETS) as AspectPreset[]).map((a) => (
          <button key={a} className={`chip ${cur === a ? 'chip-on' : ''}`} aria-pressed={cur === a} onClick={() => setAspect(a)}>{a}</button>
        ))}
      </div>
      <p className="text-[10px] text-ink-500">Changes the whole project's shape (undo any time).</p>
      {job ? (
        <div className="space-y-2" role="status" aria-label="Subject tracking progress">
          <div className="flex justify-between text-xs text-ink-300"><span>Following the subject…</span><span>{Math.round(job.value * 100)}%</span></div>
          <div className="h-1.5 overflow-hidden rounded bg-ink-800"><div className="h-full bg-ember-500 transition-[width]" style={{ width: `${Math.round(job.value * 100)}%` }} /></div>
          <button className="btn-secondary w-full" onClick={job.cancel}>Cancel tracking</button>
        </div>
      ) : (
        <button className="btn-secondary w-full" disabled={!!blocker || tooLong} onClick={run}>{r ? 'Track subject again' : 'Track subject and reframe'}</button>
      )}
      {blocker && <p className="text-[10px] text-red-300">{blocker}</p>}
      {tooLong && <p className="text-[10px] text-ink-500">Split or trim the clip to {MAX_REFRAME_SECONDS / 60} minutes or less first.</p>}
      {!r && !blocker && <p className="text-[10px] text-ink-500">Finds the most active, eye-catching part of the picture (motion and contrast, not face recognition) and keeps it in frame. If several things move, it follows the strongest. Works on your device.</p>}
      {r && <>
        {stale && <p className="rounded-lg bg-ember-500/10 px-2 py-1.5 text-[11px] text-ember-300">The project shape changed since tracking. <button className="underline" onClick={() => set({ w: project.settings.width, h: project.settings.height }, true)}>Update framing</button></p>}
        <p className="text-[10px] text-ink-500" role="status">{r.lost >= 0.999 ? 'No clear subject found: frame stays centred.' : `Subject visible for ${Math.round((1 - r.lost) * 100)}% of the clip.`}</p>
        <Slider label="Zoom" value={r.zoom} min={1} max={2.5} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => set({ zoom: v })} onCommit={commit} />
        <Slider label="Move frame left ↔ right" value={r.shiftX} min={-0.4} max={0.4} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ shiftX: v })} onCommit={commit} />
        <Slider label="Move frame up ↔ down" value={r.shiftY} min={-0.4} max={0.4} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ shiftY: v })} onCommit={commit} />
        <Slider label="Camera (tight ↔ steady)" value={r.follow} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ follow: v })} onCommit={commit} />
        <button className="btn-secondary w-full" onClick={() => apply((p) => clearReframe(p, clip.id))}>Remove reframe</button>
      </>}
    </div>
  );
}
