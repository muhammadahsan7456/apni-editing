import { FONTS } from './fonts';
import { useRef, useState } from 'react';
import { RotateCw, FlipHorizontal, RotateCcw, VolumeX, Volume2, Diamond, ChevronLeft, ChevronRight, Lock, Upload, X, Layers } from 'lucide-react';
import type {
  AnimProp, AudioClip, ChromaKey, Clip, ClipMask, Ease, ImageClip, Keyframe, Project, TextClip, TextAnimation, Transition, TransitionType, VideoClip, VisualClip,
} from '../../types/project';
import { useEditor, useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { addCrossDissolve, clipDuration, defaultAdjustments, defaultAudioFx, defaultTransform, applyReverse, detachAudio, findClip, playForward, addBackgroundLayer, removeAsset, identityCurves, setSpeed, speedRamp, updateClip } from '../../engine/timeline';
import { ease, keyframeAt, removeKeyframe, setKeyframe, valueAt } from '../../engine/animation';
import { Slider } from '../../components/ui/Slider';
import { Tabs } from '../../components/ui/Tabs';
import { sanitizeText, formatTime } from '../../utils/format';
import { usePlayback, useEngine } from './context';
import { useLive } from './useLive';
import { CurveEditor } from './CurveEditor';
import { ColorWheel } from './ColorWheel';
import { importFontFile, importLutFile } from '../media/importMedia';
import { toast } from '../../components/ui/toastStore';
import { MAX_REVERSE_SECONDS, reverseClip, type ProcessProgress } from '../../services/process';
import { MATTE_MODEL, MAX_MATTE_SECONDS, isVisionModelCached, removeBackground, visionSupported, type VisionProgress } from '../../services/vision';
import { MATTE_QUALITY, type MatteQuality } from '../../engine/matte';
import { putMedia } from '../../services/storage';
import { uid } from '../../utils/id';
import { ReframeTool } from './ReframeTool';
import { Dialog } from '../../components/ui/Dialog';

/** Live edits (slider drags) update without undo steps; releasing creates ONE undo step. */
export function Inspector() {
  const project = useProject();
  const id = useEditor((s) => s.selectedClipId);
  const found = project && id ? findClip(project, id) : null;
  if (!project) return null;
  return (
    <div className="scrollbar-thin h-full overflow-y-auto text-ink-200">
      {!found ? <div className="p-4"><ProjectProps project={project} /></div> : <ClipProps key={found.clip.id} clip={found.clip} project={project} locked={found.track.locked} />}
    </div>
  );
}

export function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="space-y-3 border-b border-ink-800/80 px-4 py-4 last:border-0">
      <div className="flex items-center justify-between"><h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-400">{title}</h3>{action}</div>
      {children}
    </section>
  );
}

function ProjectProps({ project }: { project: Project }) {
  const { live, commit } = useLive();
  return (
    <>
      <h2 className="mb-4 text-sm font-semibold text-ink-100">Project</h2>
      <div className="space-y-4">
        <div className="rounded-lg border border-ink-800 bg-ink-850/60 p-3">
          <p className="text-sm text-ink-100">{project.settings.width} × {project.settings.height} · {project.settings.fps} fps</p>
          <p className="mt-1 text-xs text-ink-500">{project.assets.filter((a) => a.kind !== 'lut' && a.kind !== 'font').length} media files · {project.tracks.reduce((n, t) => n + t.clips.length, 0)} clips · {project.tracks.length} tracks</p>
        </div>
        <label className="flex items-center justify-between text-xs text-ink-300">Background colour
          <input type="color" aria-label="Background colour" value={project.settings.background} onChange={(e) => live((p) => ({ ...p, settings: { ...p.settings, background: e.target.value } }))} onBlur={commit} className="h-8 w-12 cursor-pointer rounded border-0 bg-transparent" />
        </label>
        <p className="rounded-lg bg-ink-850 p-3 text-xs leading-relaxed text-ink-400">Select a clip on the timeline to edit it. Press <kbd className="kbd">S</kbd> to split at the playhead, <kbd className="kbd">Space</kbd> to play.</p>
      </div>
    </>
  );
}

type ClipTab = 'edit' | 'color' | 'animate' | 'audio' | 'style';

function ClipProps({ clip, project, locked }: { clip: Clip; project: Project; locked: boolean }) {
  const label = { text: 'Text', video: 'Video clip', audio: 'Audio clip', image: 'Image' }[clip.type];
  const asset = clip.type !== 'text' ? project.assets.find((a) => a.id === clip.assetId) : undefined;
  const tabs: { id: ClipTab; label: string }[] = clip.type === 'audio'
    ? [{ id: 'audio', label: 'Audio' }]
    : clip.type === 'text'
      ? [{ id: 'style', label: 'Text' }, { id: 'animate', label: 'Animate' }]
      : clip.type === 'image'
        ? [{ id: 'edit', label: 'Edit' }, { id: 'color', label: 'Color' }, { id: 'animate', label: 'Animate' }]
        : [{ id: 'edit', label: 'Edit' }, { id: 'color', label: 'Color' }, { id: 'animate', label: 'Animate' }, { id: 'audio', label: 'Audio' }];
  const [tab, setTab] = useState<ClipTab>(tabs[0].id);
  const active = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;
  return (
    <>
      <div className="px-4 pt-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-100">{label}{locked && <span className="inline-flex items-center gap-1 rounded-md bg-ink-800 px-1.5 py-0.5 text-[10px] font-medium text-ink-300"><Lock size={10} /> Locked track</span>}</h2>
        <p className="mb-3 truncate text-xs text-ink-500">{asset?.name ?? ''}{asset ? ' · ' : ''}{formatTime(clipDuration(clip), true, project.settings.fps)} long</p>
        {tabs.length > 1 && <Tabs label="Clip properties" tabs={tabs} value={active} onChange={setTab} />}
      </div>
      <fieldset disabled={locked} className="min-w-0 disabled:opacity-50">
        {clip.type === 'text' && active === 'style' && <TextProps clip={clip} />}
        {(clip.type === 'video' || clip.type === 'image') && active === 'edit' && <VisualEdit clip={clip} />}
        {(clip.type === 'video' || clip.type === 'image') && active === 'color' && <ColorProps clip={clip} project={project} />}
        {clip.type !== 'audio' && active === 'animate' && <AnimateProps clip={clip} />}
        {(clip.type === 'video' || clip.type === 'audio') && active === 'audio' && <AudioProps clip={clip} hasAudio={!!asset?.hasAudio} />}
      </fieldset>
    </>
  );
}

/* ---------------------------------------------------------------- edit (video + image) */

function VisualEdit({ clip }: { clip: VisualClip }) {
  const { live, commit } = useLive();
  const mode = useSettings((s) => s.mode);
  const apply = useEditor((s) => s.apply);
  const tf = (patch: Partial<VideoClip['transform']>) => live((p) => updateClip<VisualClip>(p, clip.id, { transform: { ...clip.transform, ...patch } }));
  const crop = (patch: Partial<VideoClip['transform']['crop']>) => tf({ crop: { ...clip.transform.crop, ...patch } });
  const adv = mode === 'advanced';
  return (
    <>
      {clip.type === 'video' && (
        <Section title="Speed">
          <Slider label="Playback speed" value={clip.speed} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => live((p) => setSpeed(p, clip.id, v))} onCommit={commit} />
          <label className="flex items-center justify-between text-xs text-ink-300">Keep audio pitch
            <input type="checkbox" checked={clip.preservePitch !== false} onChange={(e) => apply((p) => updateClip<VideoClip>(p, clip.id, { preservePitch: e.target.checked }))} />
          </label>
          <SpeedRampTool clip={clip} />
          <ReverseTool clip={clip} />
        </Section>
      )}
      {clip.type === 'image' && (
        <Section title="Duration">
          <Slider label="Duration" value={clip.duration} min={0.2} max={60} step={0.1} unit="s" onChange={(v) => live((p) => updateClip<ImageClip>(p, clip.id, { duration: v }))} onCommit={commit} />
        </Section>
      )}
      <Section title="Transform" action={<button className="text-[11px] text-ink-400 hover:text-white" onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { transform: defaultTransform(), keyframes: {} }))}>Reset</button>}>
        <Slider label="Scale" value={clip.transform.scale} min={0.05} max={4} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => tf({ scale: v })} onCommit={commit} />
        <Slider label="Position X" value={clip.transform.x} min={-2000} max={2000} onChange={(v) => tf({ x: v })} onCommit={commit} unit="px" />
        <Slider label="Position Y" value={clip.transform.y} min={-2000} max={2000} onChange={(v) => tf({ y: v })} onCommit={commit} unit="px" />
        <Slider label="Rotation" value={clip.transform.angle} min={-180} max={180} step={0.5} unit="°" onChange={(v) => tf({ angle: v })} onCommit={commit} />
        <Slider label="Opacity" value={clip.transform.opacity} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => tf({ opacity: v })} onCommit={commit} />
        <div className="flex gap-2">
          <IconBtn label="Rotate left" onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { transform: { ...clip.transform, rotation: (((clip.transform.rotation + 270) % 360) as VideoClip['transform']['rotation']) } }))}><RotateCcw size={16} /></IconBtn>
          <IconBtn label="Rotate right" onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { transform: { ...clip.transform, rotation: (((clip.transform.rotation + 90) % 360) as VideoClip['transform']['rotation']) } }))}><RotateCw size={16} /></IconBtn>
          <IconBtn label="Flip horizontally" active={clip.transform.flipH} onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { transform: { ...clip.transform, flipH: !clip.transform.flipH } }))}><FlipHorizontal size={16} /></IconBtn>
        </div>
        {Object.keys(clip.keyframes).length > 0 && <p className="rounded-lg bg-ember-500/10 px-2 py-1.5 text-[11px] text-ember-300">This clip has keyframes; animated values are edited in the Animate tab.</p>}
      </Section>
      <Section title="Crop">
        <Slider label="Left" value={clip.transform.crop.left} min={0} max={0.45} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => crop({ left: v })} onCommit={commit} />
        <Slider label="Right" value={clip.transform.crop.right} min={0} max={0.45} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => crop({ right: v })} onCommit={commit} />
        {adv && <>
          <Slider label="Top" value={clip.transform.crop.top} min={0} max={0.45} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => crop({ top: v })} onCommit={commit} />
          <Slider label="Bottom" value={clip.transform.crop.bottom} min={0} max={0.45} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => crop({ bottom: v })} onCommit={commit} />
        </>}
      </Section>
      {clip.type === 'video' && <Section title="Smart reframe"><ReframeTool clip={clip} /></Section>}
      {clip.type === 'video' && <BackgroundProps clip={clip} />}
      <MaskProps clip={clip} />
      <ChromaProps clip={clip} />
    </>
  );
}

const fmtEta = (s: number | null) => (s == null ? '' : s < 60 ? ` · about ${Math.max(1, Math.round(s))} s left` : ` · about ${Math.round(s / 60)} min left`);

/** A solid-colour PNG (stored like any image) used as a replacement background. */
async function colourAsset(projectId: string, color: string, w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w / 8)); c.height = Math.max(2, Math.round(h / 8));
  const g = c.getContext('2d')!;
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not make the colour image.'))), 'image/png'));
  const id = uid('asset');
  await putMedia(id, projectId, blob);
  return { id, name: `Colour ${color}`, kind: 'image' as const, mimeType: 'image/png', size: blob.size, duration: 0, width: c.width, height: c.height, hasAudio: false, thumbnail: c.toDataURL('image/png'), createdAt: Date.now() };
}

/** AI background removal (on-device MODNet) + replacement background. */
function BackgroundProps({ clip }: { clip: VideoClip }) {
  const project = useProject();
  const apply = useEditor((s) => s.apply);
  const { live, commit } = useLive();
  const [quality, setQuality] = useState<MatteQuality>('fast');
  const [job, setJob] = useState<{ p: VisionProgress; cancel: () => void } | null>(null);
  const [consent, setConsent] = useState(false);
  const [color, setColor] = useState('#1f6feb');
  const [bgAsset, setBgAsset] = useState('');
  const b = clip.bgRemoval ?? null;
  const tooLong = clip.out - clip.in > MAX_MATTE_SECONDS + 0.01;
  const support = visionSupported();
  const stale = !!b && (Math.abs(b.in - clip.in) > 0.05 || Math.abs(b.out - clip.out) > 0.05) && (clip.in < b.in - 0.05 || clip.out > b.out + 0.05);
  const choices = (project?.assets ?? []).filter((a) => (a.kind === 'image' || a.kind === 'video') && !a.derived && a.id !== clip.assetId);
  const run = () => {
    if (!project) return;
    const clipId = clip.id;
    const old = b?.matteAssetId;
    const h = removeBackground(project, clip, quality, (p) => setJob((j) => (j ? { ...j, p } : j)));
    setJob({ p: { stage: 'process', value: 0, eta: null }, cancel: h.cancel });
    h.promise.then((asset) => {
      const st = useEditor.getState();
      if (!st.history?.present.tracks.some((t) => t.clips.some((c) => c.id === clipId))) { toast.info('The clip was removed while its background was being removed.'); return; }
      st.apply((p) => {
        let np = { ...p, assets: [...p.assets, asset] };
        if (old) np = removeAsset(np, old);
        const cur = findClip(np, clipId)?.clip as VideoClip | undefined;
        return updateClip<VideoClip>(np, clipId, { bgRemoval: { enabled: true, matteAssetId: asset.id, in: cur?.in ?? clip.in, out: cur?.out ?? clip.out, shift: b?.shift ?? 0, softness: b?.softness ?? 0.3, invert: b?.invert ?? false, quality } });
      });
      toast.success('Background removed. Add a colour, image or video below to replace it.');
    }).catch((e) => {
      if (e instanceof DOMException && e.name === 'AbortError') toast.info('Background removal canceled. The clip is unchanged.');
      else toast.error(e instanceof Error ? e.message : 'Could not remove the background.');
    }).finally(() => setJob(null));
  };
  const start = async () => { if (await isVisionModelCached(MATTE_MODEL.id)) run(); else setConsent(true); };
  const set = (patch: Partial<NonNullable<VideoClip['bgRemoval']>>, now = false) => {
    if (!b) return;
    const fn = (p: Project) => updateClip<VideoClip>(p, clip.id, { bgRemoval: { ...b, ...patch } });
    if (now) apply(fn); else live(fn);
  };
  const addBg = async (kind: 'colour' | 'asset') => {
    if (!project) return;
    try {
      const asset = kind === 'colour' ? await colourAsset(project.id, color, project.settings.width, project.settings.height) : project.assets.find((a) => a.id === bgAsset);
      if (!asset) { toast.info('Choose an image or video from your media first.'); return; }
      let ok = false;
      apply((p) => { const r = addBackgroundLayer(p, clip.id, asset); ok = !!r.clipId; return r.project; });
      if (ok) toast.success('Background added on a new track below the clip.'); else toast.error('Could not add the background.');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add the background.'); }
  };
  return (
    <Section title="Remove background (AI)" action={b ? <button className="text-[11px] text-ink-400 hover:text-white" onClick={() => apply((p) => removeAsset(p, b.matteAssetId))}>Remove</button> : undefined}>
      {job ? (
        <div className="space-y-2" role="status" aria-label="Background removal progress">
          <div className="flex justify-between gap-2 text-xs text-ink-300">
            <span>{job.p.stage === 'download' ? `Downloading AI model… ${Math.round(job.p.loadedMb ?? 0)} of ${Math.max(1, Math.round(job.p.totalMb ?? MATTE_MODEL.sizeMb))} MB` : job.p.stage === 'saving' ? 'Saving…' : `Finding the subject in each frame${fmtEta(job.p.eta)}`}</span>
            <span>{Math.round(job.p.value * 100)}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded bg-ink-800"><div className="h-full bg-ember-500 transition-[width]" style={{ width: `${Math.round(job.p.value * 100)}%` }} /></div>
          <button className="btn-secondary w-full" onClick={job.cancel}>Cancel background removal</button>
        </div>
      ) : (
        <>
          {!b && <p className="text-[10px] text-ink-500">Finds the person in every frame on your device ({MATTE_MODEL.name}, best for people). Works on clips up to {MAX_MATTE_SECONDS / 60} minutes.</p>}
          <div className="grid grid-cols-2 gap-1" role="group" aria-label="Background removal quality">
            {(Object.keys(MATTE_QUALITY) as MatteQuality[]).map((q) => (
              <button key={q} className={`chip ${quality === q ? 'chip-on' : ''}`} aria-pressed={quality === q} onClick={() => setQuality(q)}>{MATTE_QUALITY[q].label} ({MATTE_QUALITY[q].long}px, ≤{MATTE_QUALITY[q].maxFps} fps)</button>
            ))}
          </div>
          <button className="btn-secondary w-full" disabled={tooLong || !support.ok} onClick={() => void start()}>{b ? 'Remove background again' : 'Remove background'}</button>
          {tooLong && <p className="text-[10px] text-ink-500">Split or trim the clip to {MAX_MATTE_SECONDS / 60} minutes or less first.</p>}
          {!support.ok && <p className="text-[10px] text-red-300">{support.reason}</p>}
          {stale && <p className="rounded-lg bg-ember-500/10 px-2 py-1.5 text-[11px] text-ember-300">The clip was extended after the background was removed. Run it again to cover the new part.</p>}
        </>
      )}
      {b && <>
        <label className="flex items-center justify-between text-xs text-ink-300">Background removed
          <input type="checkbox" aria-label="Background removal on" checked={b.enabled !== false} onChange={(e) => set({ enabled: e.target.checked }, true)} />
        </label>
        <Slider label="Edge (grow ↔ shrink)" value={b.shift ?? 0} min={-1} max={1} step={0.05} format={(v) => (v === 0 ? '0' : v > 0 ? `shrink ${Math.round(v * 100)}` : `grow ${Math.round(-v * 100)}`)} onChange={(v) => set({ shift: v })} onCommit={commit} />
        <Slider label="Edge softness" value={b.softness ?? 0.3} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ softness: v })} onCommit={commit} />
        <label className="flex items-center justify-between text-xs text-ink-300">Invert (keep background, remove person)
          <input type="checkbox" aria-label="Invert background removal" checked={!!b.invert} onChange={(e) => set({ invert: e.target.checked }, true)} />
        </label>
        <div className="space-y-1.5 rounded-lg border border-ink-800 p-2">
          <p className="text-xs text-ink-300">Replace background</p>
          <div className="flex items-center gap-2">
            <input type="color" aria-label="Background colour" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-10 rounded bg-transparent" />
            <button className="btn-secondary flex-1" onClick={() => void addBg('colour')}>Add colour background</button>
          </div>
          <div className="flex items-center gap-2">
            <select aria-label="Background image or video" className="field min-w-0 flex-1" value={bgAsset} onChange={(e) => setBgAsset(e.target.value)}>
              <option value="">Image or video from media…</option>
              {choices.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <button className="btn-secondary" disabled={!bgAsset} onClick={() => void addBg('asset')}>Add</button>
          </div>
          <p className="text-[10px] text-ink-500">Without a background the cut-out shows the project background colour; export as transparent WebM keeps it see-through.</p>
        </div>
      </>}
      <Dialog open={consent} onClose={() => setConsent(false)} title="Download the background-removal model?">
        <div className="space-y-3 text-sm text-ink-500 dark:text-ink-300">
          <p>Background removal uses <strong>{MATTE_MODEL.name}</strong>, which runs entirely in your browser.</p>
          <ul className="list-disc space-y-1 pl-5 text-xs">
            <li>One-time download of about {MATTE_MODEL.sizeMb} MB from {MATTE_MODEL.source}, then stored in this browser.</li>
            <li>Your video never leaves this device.</li>
            <li>Free and open source: {MATTE_MODEL.licence}.</li>
            <li>Uses the processor (WebAssembly): roughly 0.1–0.5 s per frame on a normal laptop, so a 10 s clip takes about 0.5–2 minutes.</li>
          </ul>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button className="h-9 rounded-lg px-4 text-sm hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => setConsent(false)}>Not now</button>
          <button className="btn-primary h-9 px-4 text-sm" onClick={() => { setConsent(false); run(); }}>Download & remove background</button>
        </div>
      </Dialog>
    </Section>
  );
}

const DEFAULT_MASK: ClipMask = { shape: 'ellipse', x: 0.2, y: 0.1, w: 0.6, h: 0.8, feather: 0.05, invert: false };

function MaskProps({ clip }: { clip: VisualClip }) {
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const m = clip.mask ?? null;
  const set = (patch: Partial<ClipMask>) => live((p) => updateClip<VisualClip>(p, clip.id, { mask: { ...(m ?? DEFAULT_MASK), ...patch } }));
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <Section title="Mask" action={m ? <button className="text-[11px] text-ink-400 hover:text-white" onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { mask: null }))}>Remove</button> : undefined}>
      <div className="grid grid-cols-3 gap-1" role="group" aria-label="Mask shape">
        {([['none', 'None'], ['rect', 'Rectangle'], ['ellipse', 'Ellipse']] as const).map(([k, label]) => {
          const on = k === 'none' ? !m : m?.shape === k;
          return <button key={k} className={`chip ${on ? 'chip-on' : ''}`} aria-pressed={on}
            onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { mask: k === 'none' ? null : { ...(m ?? DEFAULT_MASK), shape: k } }))}>{label}</button>;
        })}
      </div>
      {m && <>
        <Slider label="Mask X" value={m.x} min={0} max={1} step={0.01} format={pct} onChange={(v) => set({ x: v })} onCommit={commit} />
        <Slider label="Mask Y" value={m.y} min={0} max={1} step={0.01} format={pct} onChange={(v) => set({ y: v })} onCommit={commit} />
        <Slider label="Mask width" value={m.w} min={0.02} max={1} step={0.01} format={pct} onChange={(v) => set({ w: v })} onCommit={commit} />
        <Slider label="Mask height" value={m.h} min={0.02} max={1} step={0.01} format={pct} onChange={(v) => set({ h: v })} onCommit={commit} />
        <Slider label="Feather" value={m.feather} min={0} max={0.5} step={0.01} format={pct} onChange={(v) => set({ feather: v })} onCommit={commit} />
        <label className="flex items-center justify-between text-xs text-ink-300">Invert (hide inside)
          <input type="checkbox" aria-label="Invert mask" checked={m.invert} onChange={(e) => apply((p) => updateClip<VisualClip>(p, clip.id, { mask: { ...m, invert: e.target.checked } }))} />
        </label>
        <p className="text-[10px] text-ink-500">Positions are a share of the clip's picture. Use the Overlay track and Scale/Position for picture-in-picture.</p>
      </>}
    </Section>
  );
}

const DEFAULT_CHROMA: ChromaKey = { color: '#00ff00', similarity: 0.4, smoothness: 0.08, spill: 0.4 };

function ChromaProps({ clip }: { clip: VisualClip }) {
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const engine = useEngine();
  const k = clip.chroma ?? null;
  const set = (patch: Partial<ChromaKey>) => live((p) => updateClip<VisualClip>(p, clip.id, { chroma: { ...(k ?? DEFAULT_CHROMA), ...patch } }));
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <Section title="Chroma key (green screen)">
      <label className="flex items-center justify-between text-xs text-ink-300">Remove a background colour
        <input type="checkbox" aria-label="Chroma key" checked={!!k} onChange={(e) => apply((p) => updateClip<VisualClip>(p, clip.id, { chroma: e.target.checked ? { ...DEFAULT_CHROMA } : null }))} />
      </label>
      {k && <>
        <div className="flex items-center gap-2 text-xs text-ink-300">
          Key colour <input type="color" aria-label="Key colour" value={k.color} onChange={(e) => set({ color: e.target.value })} onBlur={commit} className="h-7 w-10 rounded bg-transparent" />
          <button className={`chip ${k.color.toLowerCase() === '#00ff00' ? 'chip-on' : ''}`} onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { chroma: { ...k, color: '#00ff00' } }))}>Green</button>
          <button className={`chip ${k.color.toLowerCase() === '#0000ff' ? 'chip-on' : ''}`} onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { chroma: { ...k, color: '#0000ff' } }))}>Blue</button>
        </div>
        <Slider label="Similarity" value={k.similarity} min={0.01} max={1} step={0.01} format={pct} onChange={(v) => set({ similarity: v })} onCommit={commit} />
        <Slider label="Smoothness" value={k.smoothness} min={0.01} max={0.5} step={0.01} format={pct} onChange={(v) => set({ smoothness: v })} onCommit={commit} />
        <Slider label="Spill removal" value={k.spill} min={0} max={1} step={0.01} format={pct} onChange={(v) => set({ spill: v })} onCommit={commit} />
        <p className="text-[10px] text-ink-500">{engine.gradingMode === 'cpu' ? 'Runs on the processor in this browser (slower preview).' : 'Runs on the graphics card.'} Put the keyed clip on the Overlay track above a background.</p>
      </>}
    </Section>
  );
}

/* ---------------------------------------------------------------- color */

function ColorProps({ clip, project }: { clip: VisualClip; project: Project }) {
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const engine = useEngine();
  const mode = useSettings((s) => s.mode);
  const lutInput = useRef<HTMLInputElement>(null);
  const a = clip.adjustments;
  const adj = (patch: Partial<VideoClip['adjustments']>) => live((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...clip.adjustments, ...patch } }));
  const luts = project.assets.filter((x) => x.kind === 'lut');
  const gpu = engine.gradingAvailable;
  const onLut = async (f: File | undefined) => {
    if (!f) return;
    try {
      const asset = await importLutFile(project.id, f);
      apply((p) => updateClip<VisualClip>({ ...p, assets: [...p.assets, asset] }, clip.id, { adjustments: { ...clip.adjustments, lutAssetId: asset.id, lutIntensity: 1 } }));
      toast.success(`LUT "${asset.name}" applied`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not read this LUT.'); }
  };
  return (
    <>
      <Section title="Basic" action={<button className="text-[11px] text-ink-400 hover:text-white" onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...defaultAdjustments(), filter: a.filter } }))}>Reset all</button>}>
        <Slider label="Exposure" value={a.exposure} min={-100} max={100} onChange={(v) => adj({ exposure: v })} onCommit={commit} />
        <Slider label="Brightness" value={a.brightness} min={-100} max={100} onChange={(v) => adj({ brightness: v })} onCommit={commit} />
        <Slider label="Contrast" value={a.contrast} min={-100} max={100} onChange={(v) => adj({ contrast: v })} onCommit={commit} />
        <Slider label="Saturation" value={a.saturation} min={-100} max={100} onChange={(v) => adj({ saturation: v })} onCommit={commit} />
        {mode === 'advanced' && <Slider label="Blur" value={a.blur} min={0} max={20} step={0.5} unit="px" onChange={(v) => adj({ blur: v })} onCommit={commit} />}
        {gpu && <Slider label="Sharpen" value={a.sharpen ?? 0} min={0} max={100} onChange={(v) => adj({ sharpen: v })} onCommit={commit} />}
      </Section>
      <LooksSection clip={clip} />
      {!gpu ? (
        <Section title="Grading"><p className="text-xs text-ink-500">Temperature, curves and LUTs need WebGL2, which this browser does not provide.</p></Section>
      ) : (
        <>
          <Section title="White balance & tone">
            {engine.gradingMode === 'cpu' && <p className="text-[11px] text-ink-500">WebGL2 isn't available here, so grading runs on the processor. Preview may be slower.</p>}
            <Slider label="Temperature" value={a.temperature} min={-100} max={100} onChange={(v) => adj({ temperature: v })} onCommit={commit} />
            <Slider label="Tint" value={a.tint} min={-100} max={100} onChange={(v) => adj({ tint: v })} onCommit={commit} />
            <Slider label="Highlights" value={a.highlights} min={-100} max={100} onChange={(v) => adj({ highlights: v })} onCommit={commit} />
            <Slider label="Shadows" value={a.shadows} min={-100} max={100} onChange={(v) => adj({ shadows: v })} onCommit={commit} />
            <Slider label="Whites" value={a.whites ?? 0} min={-100} max={100} onChange={(v) => adj({ whites: v })} onCommit={commit} />
            <Slider label="Blacks" value={a.blacks ?? 0} min={-100} max={100} onChange={(v) => adj({ blacks: v })} onCommit={commit} />
            <Slider label="Vibrance" value={a.vibrance ?? 0} min={-100} max={100} onChange={(v) => adj({ vibrance: v })} onCommit={commit} />
            <Slider label="Vignette" value={a.vignette} min={0} max={100} onChange={(v) => adj({ vignette: v })} onCommit={commit} />
          </Section>
          <Section title="Colour wheels" action={<button className="text-[11px] text-ink-400 hover:text-white" onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...clip.adjustments, wheels: defaultAdjustments().wheels } }))}>Reset</button>}>
            <div className="grid grid-cols-3 gap-2">
              {(['shadows', 'midtones', 'highlights'] as const).map((k) => (
                <ColorWheel key={k} label={k[0].toUpperCase() + k.slice(1)} value={(a.wheels ?? defaultAdjustments().wheels)[k]}
                  onChange={(v) => adj({ wheels: { ...(a.wheels ?? defaultAdjustments().wheels), [k]: v } })} onCommit={commit} />
              ))}
            </div>
            <p className="text-[10px] text-ink-500">Drag towards a colour to tint that range. Arrow keys nudge, double-click resets.</p>
          </Section>
          <HslSection clip={clip} />
          <Section title="RGB channels">
            <Slider label="Red" value={a.red} min={-100} max={100} onChange={(v) => adj({ red: v })} onCommit={commit} />
            <Slider label="Green" value={a.green} min={-100} max={100} onChange={(v) => adj({ green: v })} onCommit={commit} />
            <Slider label="Blue" value={a.blue} min={-100} max={100} onChange={(v) => adj({ blue: v })} onCommit={commit} />
          </Section>
          <Section title="Curves" action={<button className="text-[11px] text-ink-400 hover:text-white" onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...clip.adjustments, curves: identityCurves() } }))}>Reset</button>}>
            <CurveEditor curves={a.curves} onChange={(c) => adj({ curves: c })} onCommit={commit} />
          </Section>
          <Section title="LUT (.cube)">
            <div className="flex gap-2">
              <select aria-label="LUT" className="field min-w-0 flex-1" value={a.lutAssetId ?? ''} onChange={(e) => apply((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...clip.adjustments, lutAssetId: e.target.value || null } }))}>
                <option value="">None</option>
                {luts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <button className="btn-icon" title="Import a .cube LUT" aria-label="Import LUT" onClick={() => lutInput.current?.click()}><Upload size={15} /></button>
              <input ref={lutInput} type="file" accept=".cube" hidden onChange={(e) => { void onLut(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
            {a.lutAssetId && <Slider label="LUT intensity" value={a.lutIntensity} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => adj({ lutIntensity: v })} onCommit={commit} />}
          </Section>
        </>
      )}
    </>
  );
}

const HSL_BANDS = [
  { name: 'Red', color: '#ef4444' }, { name: 'Yellow', color: '#eab308' }, { name: 'Green', color: '#22c55e' },
  { name: 'Cyan', color: '#06b6d4' }, { name: 'Blue', color: '#3b82f6' }, { name: 'Magenta', color: '#d946ef' },
];

function HslSection({ clip }: { clip: VisualClip }) {
  const [band, setBand] = useState(0);
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const hsl = clip.adjustments.hsl ?? defaultAdjustments().hsl;
  const set = (ch: 'h' | 's' | 'l', v: number) => {
    const next = { ...hsl, [ch]: hsl[ch].map((x, i) => (i === band ? v : x)) };
    live((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...clip.adjustments, hsl: next } }));
  };
  const changed = (i: number) => hsl.h[i] || hsl.s[i] || hsl.l[i];
  return (
    <Section title="HSL" action={<button className="text-[11px] text-ink-400 hover:text-white" onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...clip.adjustments, hsl: defaultAdjustments().hsl } }))}>Reset</button>}>
      <div className="grid grid-cols-6 gap-1" role="group" aria-label="Colour band">
        {HSL_BANDS.map((b, i) => (
          <button key={b.name} aria-label={b.name} aria-pressed={band === i} title={b.name} onClick={() => setBand(i)}
            className={`relative h-7 rounded-md border ${band === i ? 'border-white' : 'border-transparent'}`} style={{ background: b.color }}>
            {changed(i) ? <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-white" aria-hidden /> : null}
          </button>
        ))}
      </div>
      <Slider label={`${HSL_BANDS[band].name} hue`} value={hsl.h[band]} min={-30} max={30} step={1} unit="°" onChange={(v) => set('h', v)} onCommit={commit} />
      <Slider label={`${HSL_BANDS[band].name} saturation`} value={hsl.s[band]} min={-100} max={100} onChange={(v) => set('s', v)} onCommit={commit} />
      <Slider label={`${HSL_BANDS[band].name} luminance`} value={hsl.l[band]} min={-100} max={100} onChange={(v) => set('l', v)} onCommit={commit} />
    </Section>
  );
}

/* ---------------------------------------------------------------- looks */

let gradeClipboard: Omit<VideoClip['adjustments'], 'lutAssetId'> & { lutAssetId?: string | null } | null = null;

function LooksSection({ clip }: { clip: VisualClip }) {
  const apply = useEditor((s) => s.apply);
  const { looks, addLook, removeLook } = useSettings();
  const [name, setName] = useState('');
  const [, force] = useState(0);
  const strip = (a: VideoClip['adjustments']) => { const { lutAssetId: _omit, ...rest } = a; void _omit; return structuredClone(rest); };
  const applyAdj = (a: Omit<VideoClip['adjustments'], 'lutAssetId'>) => apply((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...defaultAdjustments(), ...structuredClone(a), lutAssetId: clip.adjustments.lutAssetId } }));
  return (
    <Section title="Looks">
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-secondary" onClick={() => { gradeClipboard = { ...strip(clip.adjustments), lutAssetId: clip.adjustments.lutAssetId }; force((n) => n + 1); toast.success('Grade copied'); }}>Copy grade</button>
        <button className="btn-secondary" disabled={!gradeClipboard} onClick={() => { const g = gradeClipboard!; apply((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...defaultAdjustments(), ...structuredClone(g), lutAssetId: p.assets.some((x) => x.id === g.lutAssetId) ? g.lutAssetId ?? null : null } })); }}>Paste grade</button>
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = name.trim().slice(0, 30); if (!n) return; addLook({ id: `look_${Date.now().toString(36)}`, name: n, adjustments: strip(clip.adjustments) }); setName(''); toast.success(`Look "${n}" saved`); }}>
        <input aria-label="Look name" className="field h-9 min-w-0 flex-1 py-1 text-xs" placeholder="Name this look" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} />
        <button type="submit" className="btn-secondary" disabled={!name.trim()}>Save look</button>
      </form>
      {looks.length > 0 && (
        <ul className="space-y-1">
          {looks.map((l) => (
            <li key={l.id} className="flex items-center gap-1">
              <button className="chip flex-1 justify-start truncate" aria-label={`Apply look ${l.name}`} onClick={() => applyAdj(l.adjustments)}>{l.name}</button>
              <button className="btn-icon h-8 w-8" aria-label={`Delete look ${l.name}`} onClick={() => removeLook(l.id)}><X size={13} /></button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[10px] text-ink-500">Looks are saved in this browser and can be used in every project (LUTs stay per project).</p>
    </Section>
  );
}

/* ---------------------------------------------------------------- animate */

const EASES: Ease[] = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'smooth', 'snappy', 'overshoot'];
const EASE_LABEL: Record<Ease, string> = { linear: 'Linear', 'ease-in': 'Ease in', 'ease-out': 'Ease out', 'ease-in-out': 'Ease in-out', smooth: 'Smooth (bezier)', snappy: 'Snappy (bezier)', overshoot: 'Overshoot (bezier)' };
const TRANSITIONS: { id: TransitionType; label: string }[] = [
  { id: 'fade', label: 'Fade' }, { id: 'dissolve', label: 'Dissolve' }, { id: 'slide-left', label: 'Slide ←' }, { id: 'slide-right', label: 'Slide →' },
  { id: 'slide-up', label: 'Slide ↑' }, { id: 'slide-down', label: 'Slide ↓' }, { id: 'wipe', label: 'Wipe' }, { id: 'zoom', label: 'Zoom' }, { id: 'blur', label: 'Blur' },
];

interface PropSpec { prop: AnimProp; label: string; min: number; max: number; step: number; base: number; fmt: (v: number) => string }

function propSpecs(clip: VisualClip | TextClip): PropSpec[] {
  if (clip.type === 'text') return [
    { prop: 'x', label: 'Position X', min: 0, max: 1, step: 0.005, base: clip.x, fmt: (v) => `${Math.round(v * 100)}%` },
    { prop: 'y', label: 'Position Y', min: 0, max: 1, step: 0.005, base: clip.y, fmt: (v) => `${Math.round(v * 100)}%` },
    { prop: 'scale', label: 'Scale', min: 0.1, max: 4, step: 0.01, base: clip.scale, fmt: (v) => `${Math.round(v * 100)}%` },
    { prop: 'angle', label: 'Rotation', min: -180, max: 180, step: 0.5, base: clip.angle, fmt: (v) => `${Math.round(v)}°` },
    { prop: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.01, base: clip.opacity, fmt: (v) => `${Math.round(v * 100)}%` },
  ];
  const t = clip.transform;
  return [
    { prop: 'x', label: 'Position X', min: -2000, max: 2000, step: 1, base: t.x, fmt: (v) => `${Math.round(v)}px` },
    { prop: 'y', label: 'Position Y', min: -2000, max: 2000, step: 1, base: t.y, fmt: (v) => `${Math.round(v)}px` },
    { prop: 'scale', label: 'Scale', min: 0.05, max: 4, step: 0.01, base: t.scale, fmt: (v) => `${Math.round(v * 100)}%` },
    { prop: 'angle', label: 'Rotation', min: -180, max: 180, step: 0.5, base: t.angle, fmt: (v) => `${Math.round(v)}°` },
    { prop: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.01, base: t.opacity, fmt: (v) => `${Math.round(v * 100)}%` },
    { prop: 'brightness', label: 'Brightness', min: -100, max: 100, step: 1, base: clip.adjustments.brightness, fmt: (v) => `${Math.round(v)}` },
    { prop: 'contrast', label: 'Contrast', min: -100, max: 100, step: 1, base: clip.adjustments.contrast, fmt: (v) => `${Math.round(v)}` },
    { prop: 'saturation', label: 'Saturation', min: -100, max: 100, step: 1, base: clip.adjustments.saturation, fmt: (v) => `${Math.round(v)}` },
    { prop: 'blur', label: 'Blur', min: 0, max: 20, step: 0.5, base: clip.adjustments.blur, fmt: (v) => `${v.toFixed(1)}px` },
  ];
}

/** Write a static (non-keyframed) value back to the clip's own property. */
function baseUpdate(clip: VisualClip | TextClip, prop: AnimProp, v: number): Partial<Clip> {
  if (clip.type === 'text') return { [prop]: v } as Partial<TextClip>;
  if (prop === 'brightness' || prop === 'contrast' || prop === 'saturation' || prop === 'blur') return { adjustments: { ...clip.adjustments, [prop]: v } } as Partial<VisualClip>;
  return { transform: { ...clip.transform, [prop]: v } } as Partial<VisualClip>;
}

function AnimateProps({ clip }: { clip: VisualClip | TextClip }) {
  const { time } = usePlayback();
  const engine = useEngine();
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const dur = clipDuration(clip);
  const local = Math.max(0, Math.min(dur, time - clip.start));
  const inside = time >= clip.start && time <= clip.start + dur;
  const allTimes = [...new Set(Object.values(clip.keyframes).flatMap((l) => (l ?? []).map((k) => +k.t.toFixed(3))))].sort((a, b) => a - b);
  const go = (dir: -1 | 1) => {
    const target = dir < 0 ? [...allTimes].reverse().find((t) => t < local - 0.01) : allTimes.find((t) => t > local + 0.01);
    if (target !== undefined) engine.seek(clip.start + target);
  };
  const setKfs = (prop: AnimProp, list: Keyframe[]): Partial<Clip> => ({ keyframes: { ...clip.keyframes, [prop]: list.length ? list : undefined } } as Partial<Clip>);

  return (
    <>
      <Section title="Keyframes" action={
        <div className="flex items-center gap-1">
          <button className="btn-icon h-7 w-7" aria-label="Previous keyframe" title="Previous keyframe" onClick={() => go(-1)} disabled={!allTimes.length}><ChevronLeft size={14} /></button>
          <span className="font-mono text-[11px] tabular-nums text-ink-400">{local.toFixed(2)}s</span>
          <button className="btn-icon h-7 w-7" aria-label="Next keyframe" title="Next keyframe" onClick={() => go(1)} disabled={!allTimes.length}><ChevronRight size={14} /></button>
        </div>}>
        {!inside && <p className="rounded-lg bg-ink-850 p-2 text-[11px] text-ink-400">Move the playhead over this clip to add keyframes.</p>}
        {propSpecs(clip).map((s) => {
          const list = clip.keyframes[s.prop];
          const animated = !!list?.length;
          const value = valueAt(list, local, s.base);
          const kf = keyframeAt(list, local);
          const change = (v: number) => live((p) => updateClip<Clip>(p, clip.id, animated ? setKfs(s.prop, setKeyframe(list, local, v, kf?.ease)) : baseUpdate(clip, s.prop, v)));
          return (
            <div key={s.prop} className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1"><Slider label={s.label} value={value} min={s.min} max={s.max} step={s.step} format={s.fmt} onChange={change} onCommit={commit} /></div>
                <button
                  disabled={!inside}
                  aria-label={kf ? `Remove ${s.label} keyframe` : `Add ${s.label} keyframe`}
                  title={kf ? 'Remove keyframe at playhead' : 'Add keyframe at playhead'}
                  aria-pressed={!!kf}
                  onClick={() => apply((p) => updateClip<Clip>(p, clip.id, setKfs(s.prop, kf ? removeKeyframe(list, local) : setKeyframe(list, local, value))))}
                  className={`mt-4 grid h-7 w-7 place-items-center rounded-md transition-colors ${kf ? 'text-ember-400' : animated ? 'text-ember-400/60 hover:text-ember-300' : 'text-ink-500 hover:text-ink-200'} disabled:opacity-30`}>
                  <Diamond size={14} fill={kf ? 'currentColor' : 'none'} />
                </button>
              </div>
              {kf && (
                <div className="flex items-center gap-1 pl-1">
                  <span className="text-[10px] text-ink-500">Ease out of this key</span>
                  <select aria-label={`${s.label} keyframe easing`} className="field h-7 flex-1 py-0 text-[11px]" value={kf.ease}
                    onChange={(e) => apply((p) => updateClip<Clip>(p, clip.id, setKfs(s.prop, setKeyframe(list, local, kf.v, e.target.value as Ease))))}>
                    {EASES.map((e) => <option key={e} value={e}>{EASE_LABEL[e]}</option>)}
                  </select>
                </div>
              )}
              {animated && !kf && <p className="pl-1 text-[10px] text-ink-500">{list!.length} keyframe{list!.length > 1 ? 's' : ''} · changing the value adds one here</p>}
            </div>
          );
        })}
        {allTimes.length > 0 && <button className="text-[11px] text-ink-400 hover:text-red-300" onClick={() => apply((p) => updateClip<Clip>(p, clip.id, { keyframes: {} } as Partial<Clip>))}>Remove all keyframes</button>}
      </Section>
      <TransitionProps clip={clip} />
    </>
  );
}

function TransitionProps({ clip }: { clip: VisualClip | TextClip }) {
  const apply = useEditor((s) => s.apply);
  const { live, commit } = useLive();
  const maxD = Math.max(0.1, Math.min(3, clipDuration(clip) / 2));
  const edit = (which: 'transitionIn' | 'transitionOut', tr: Transition | null) => apply((p) => updateClip(p, clip.id, { [which]: tr } as Partial<Clip>));
  const row = (which: 'transitionIn' | 'transitionOut', title: string) => {
    const tr = clip[which];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-ink-300"><span>{title}</span>
          {tr && <button className="text-ink-500 hover:text-white" aria-label={`Remove ${title.toLowerCase()}`} onClick={() => edit(which, null)}><X size={13} /></button>}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {TRANSITIONS.map((t) => (
            <button key={t.id} aria-pressed={tr?.type === t.id} onClick={() => edit(which, { type: t.id, duration: tr?.duration ?? Math.min(0.6, maxD) })}
              className={`chip ${tr?.type === t.id ? 'chip-on' : ''}`}>{t.label}</button>
          ))}
        </div>
        {tr && <Slider label={`${title} duration`} value={Math.min(tr.duration, maxD)} min={0.1} max={maxD} step={0.05} unit="s"
          onChange={(v) => live((p) => updateClip(p, clip.id, { [which]: { ...tr, duration: v } } as Partial<Clip>))} onCommit={commit} />}
      </div>
    );
  };
  return (
    <Section title="Transitions">
      {row('transitionIn', 'In')}
      {row('transitionOut', 'Out')}
      {clip.type !== 'text' && (
        <button className="btn-secondary w-full" onClick={() => {
          let ok = false;
          apply((p) => { const r = addCrossDissolve(p, clip.id, 0.75); ok = !!r; return r ?? p; });
          if (ok) toast.success('Cross dissolve added with the previous clip'); else toast.info('Place this clip right after another clip on the same track (both longer than 1 s).');
        }}><Layers size={14} /> Cross dissolve with previous clip</button>
      )}
    </Section>
  );
}

const PHASE_LABEL: Record<ProcessProgress['phase'], string> = { preparing: 'Preparing', audio: 'Reversing audio', video: 'Reversing video', finalizing: 'Finishing', saving: 'Saving copy' };

/** Reverse playback: makes a real reversed copy of the clip's range on this device (preview and export use it). */
function ReverseTool({ clip }: { clip: VideoClip }) {
  const [job, setJob] = useState<{ p: ProcessProgress; cancel: () => void } | null>(null);
  const project = useProject();
  const tooLong = clip.out - clip.in > MAX_REVERSE_SECONDS + 0.01;
  const run = () => {
    if (!project) return;
    const clipId = clip.id;
    const h = reverseClip(project, clip, (p) => setJob((j) => (j ? { ...j, p } : j)));
    setJob({ p: { phase: 'preparing', value: 0 }, cancel: h.cancel });
    h.promise.then((asset) => {
      const st = useEditor.getState();
      if (!st.history?.present.tracks.some((t) => t.clips.some((c) => c.id === clipId))) { toast.info('The clip was removed while it was being reversed.'); return; }
      st.apply((p) => applyReverse(p, clipId, asset));
      toast.success('Clip reversed. It now plays backwards in the preview and in the export.');
    }).catch((e) => {
      if (e instanceof DOMException && e.name === 'AbortError') toast.info('Reverse canceled. The clip is unchanged.');
      else toast.error(e instanceof Error ? e.message : 'Could not reverse this clip.');
    }).finally(() => setJob(null));
  };
  if (job) return (
    <div className="space-y-2 rounded-md border border-ink-700 p-2" role="status" aria-label="Reverse progress">
      <div className="flex justify-between text-xs text-ink-300"><span>{PHASE_LABEL[job.p.phase]}…</span><span>{Math.round(job.p.value * 100)}%</span></div>
      <div className="h-1.5 overflow-hidden rounded bg-ink-800"><div className="h-full bg-ember-500 transition-[width]" style={{ width: `${Math.round(job.p.value * 100)}%` }} /></div>
      <button className="btn-secondary w-full" onClick={job.cancel}>Cancel reverse</button>
    </div>
  );
  if (clip.reversed) return (
    <div className="space-y-1.5">
      <p className="rounded-lg bg-ember-500/10 px-2 py-1.5 text-[11px] text-ember-300">Playing in reverse (a reversed copy made on this device).</p>
      <button className="btn-secondary w-full" onClick={() => useEditor.getState().apply((p) => playForward(p, clip.id))}>Play forward</button>
    </div>
  );
  return (
    <div className="space-y-1">
      <button className="btn-secondary w-full" disabled={tooLong} onClick={run}>Reverse clip</button>
      <p className="text-[10px] text-ink-500">{tooLong ? `Reverse works on up to ${MAX_REVERSE_SECONDS / 60} minutes. Split or trim the clip first.` : 'Makes a reversed copy of this clip (video and sound) on your device. Takes a little while for long clips.'}</p>
    </div>
  );
}

function SpeedRampTool({ clip }: { clip: VideoClip | AudioClip }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(0.5);
  const [steps, setSteps] = useState(6);
  const [curve, setCurve] = useState<'linear' | 'smooth'>('smooth');
  const run = () => {
    const st = useEditor.getState();
    let ids: string[] = [];
    st.apply((p) => { const r = speedRamp(p, clip.id, from, to, steps, curve === 'smooth' ? (x) => ease('ease-in-out', x) : (x) => x); ids = r.ids; return r.project; });
    if (ids.length) { st.selectMany(ids); toast.success(`Speed ramp: ${ids.length} grouped segments from ${from}x to ${to}x.`); }
    else toast.info('This clip is too short or on a locked track.');
    setOpen(false);
  };
  if (!open) return <button className="btn-secondary w-full" onClick={() => setOpen(true)}>Speed ramp…</button>;
  return (
    <div className="space-y-2 rounded-md border border-ink-700 p-2" role="group" aria-label="Speed ramp">
      <Slider label="Ramp from" value={from} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={setFrom} />
      <Slider label="Ramp to" value={to} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={setTo} />
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="space-y-1"><span className="text-ink-400">Steps</span>
          <select aria-label="Ramp steps" className="field w-full" value={steps} onChange={(e) => setSteps(Number(e.target.value))}>{[3, 4, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="space-y-1"><span className="text-ink-400">Curve</span>
          <select aria-label="Ramp curve" className="field w-full" value={curve} onChange={(e) => setCurve(e.target.value as 'linear' | 'smooth')}><option value="smooth">Smooth</option><option value="linear">Linear</option></select></label>
      </div>
      <p className="text-[10px] text-ink-500">Splits the clip into grouped segments with stepped speeds. Keyframes on this clip are removed.</p>
      <div className="grid grid-cols-2 gap-2"><button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button><button className="btn-primary h-9 text-xs" onClick={run}>Apply ramp</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- audio */

function AudioProps({ clip, hasAudio }: { clip: VideoClip | AudioClip; hasAudio: boolean }) {
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const max = clipDuration(clip) / 2;
  if (clip.type === 'video' && !hasAudio) return <Section title="Audio"><p className="text-xs text-ink-500">This clip has no audio track.</p></Section>;
  return (
    <>
    <Section title="Audio">
      {clip.type === 'audio' && <>
        <Slider label="Speed" value={clip.speed} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => live((p) => setSpeed(p, clip.id, v))} onCommit={commit} />
        <SpeedRampTool clip={clip} />
        <label className="flex items-center justify-between text-xs text-ink-300">Keep pitch when speed changes
          <input type="checkbox" checked={clip.preservePitch !== false} onChange={(e) => apply((p) => updateClip<AudioClip>(p, clip.id, { preservePitch: e.target.checked }))} />
        </label>
      </>}
      <div className="flex items-end gap-2">
        <div className="flex-1"><Slider label="Volume" value={clip.volume} min={0} max={2} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => live((p) => updateClip(p, clip.id, { volume: v }))} onCommit={commit} /></div>
        <IconBtn label={clip.muted ? 'Unmute clip' : 'Mute clip'} active={clip.muted} onClick={() => apply((p) => updateClip(p, clip.id, { muted: !clip.muted }))}>{clip.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</IconBtn>
      </div>
      <Slider label="Fade in" value={Math.min(clip.fadeIn, max)} min={0} max={Math.max(0.1, Math.min(5, max))} step={0.1} unit="s" onChange={(v) => live((p) => updateClip(p, clip.id, { fadeIn: v }))} onCommit={commit} />
      <Slider label="Fade out" value={Math.min(clip.fadeOut, max)} min={0} max={Math.max(0.1, Math.min(5, max))} step={0.1} unit="s" onChange={(v) => live((p) => updateClip(p, clip.id, { fadeOut: v }))} onCommit={commit} />
      <VolumeAutomation clip={clip} />
    </Section>
    <AudioStudio clip={clip} />
    </>
  );
}

const EQ_PRESETS: { name: string; eq: { low: number; mid: number; high: number } }[] = [
  { name: 'Flat', eq: { low: 0, mid: 0, high: 0 } },
  { name: 'Voice boost', eq: { low: -4, mid: 3, high: 2 } },
  { name: 'Bass boost', eq: { low: 6, mid: 0, high: 0 } },
  { name: 'Bright', eq: { low: 0, mid: 0, high: 5 } },
];

function AudioStudio({ clip }: { clip: VideoClip | AudioClip }) {
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const fx = clip.audioFx ?? defaultAudioFx();
  const set = (patch: Partial<typeof fx>, now = false) => {
    const fn = (p: Project) => updateClip(p, clip.id, { audioFx: { ...fx, ...patch } } as Partial<Clip>);
    if (now) apply(fn); else live(fn);
  };
  const eq = (k: 'low' | 'mid' | 'high', v: number) => set({ eq: { ...fx.eq, [k]: v } });
  const detach = () => {
    const st = useEditor.getState();
    let id: string | null = null;
    st.apply((p) => { const r = detachAudio(p, clip.id); id = r.audioId; return r.project; });
    if (id) { st.select(id); toast.success('Audio detached to its own clip. The video clip is muted and both are grouped.'); }
    else toast.info('This clip has no audio to detach (or it is muted or locked).');
  };
  return (
    <>
      <Section title="Equalizer" action={<button className="text-[11px] text-ink-400 hover:text-white" onClick={() => set({ eq: { low: 0, mid: 0, high: 0 } }, true)}>Reset</button>}>
        <div className="flex flex-wrap gap-1" role="group" aria-label="EQ presets">
          {EQ_PRESETS.map((p) => {
            const on = p.eq.low === fx.eq.low && p.eq.mid === fx.eq.mid && p.eq.high === fx.eq.high;
            return <button key={p.name} className={`chip ${on ? 'chip-on' : ''}`} aria-pressed={on} onClick={() => set({ eq: p.eq }, true)}>{p.name}</button>;
          })}
        </div>
        <Slider label="Low (120 Hz)" value={fx.eq.low} min={-12} max={12} step={0.5} unit=" dB" onChange={(v) => eq('low', v)} onCommit={commit} />
        <Slider label="Mid (1 kHz)" value={fx.eq.mid} min={-12} max={12} step={0.5} unit=" dB" onChange={(v) => eq('mid', v)} onCommit={commit} />
        <Slider label="High (8 kHz)" value={fx.eq.high} min={-12} max={12} step={0.5} unit=" dB" onChange={(v) => eq('high', v)} onCommit={commit} />
      </Section>
      <Section title="Clean-up & ducking">
        <label className="flex items-center justify-between gap-2 text-xs text-ink-300">
          <span>Reduce rumble and hiss<span className="block text-[10px] text-ink-500">Basic filter (80 Hz high-pass, 12 kHz low-pass). Not AI noise removal.</span></span>
          <input type="checkbox" aria-label="Reduce rumble and hiss" checked={fx.cleanup} onChange={(e) => set({ cleanup: e.target.checked }, true)} />
        </label>
        <Slider label="Duck under other audio" value={fx.duck} min={0} max={24} step={1} format={(v) => (v ? `−${v} dB` : 'Off')} onChange={(v) => set({ duck: v })} onCommit={commit} />
        <p className="text-[10px] text-ink-500">Lowers this clip whenever another audible clip plays (for music under a voice-over). Based on clip timing, not speech detection.</p>
        {clip.type === 'video' && <button className="btn-secondary w-full" onClick={detach}>Detach audio</button>}
      </Section>
    </>
  );
}

function VolumeAutomation({ clip }: { clip: VideoClip | AudioClip }) {
  const { time } = usePlayback();
  const engine = useEngine();
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const dur = clipDuration(clip);
  const local = Math.max(0, Math.min(dur, time - clip.start));
  const inside = time >= clip.start && time <= clip.start + dur;
  const list = clip.volumeKeys ?? [];
  const kf = keyframeAt(list, local);
  const value = valueAt(list, local, clip.volume);
  const set = (l: Keyframe[]) => ({ volumeKeys: l.length ? l : undefined } as Partial<Clip>);
  return (
    <div className="space-y-2 rounded-lg border border-ink-800 p-2">
      <div className="flex items-center justify-between text-xs text-ink-300">
        <span>Volume automation</span>
        <span className="flex items-center gap-1">
          <button className="btn-icon h-7 w-7" aria-label="Previous volume keyframe" disabled={!list.some((k) => k.t < local - 0.01)} onClick={() => { const k = [...list].reverse().find((x) => x.t < local - 0.01); if (k) engine.seek(clip.start + k.t); }}><ChevronLeft size={13} /></button>
          <button className="btn-icon h-7 w-7" aria-label="Next volume keyframe" disabled={!list.some((k) => k.t > local + 0.01)} onClick={() => { const k = list.find((x) => x.t > local + 0.01); if (k) engine.seek(clip.start + k.t); }}><ChevronRight size={13} /></button>
        </span>
      </div>
      {!inside ? <p className="text-[11px] text-ink-500">Move the playhead over this clip to add volume keyframes.</p> : (
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1"><Slider label="Volume here" value={value} min={0} max={2} step={0.01} format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => live((p) => updateClip<Clip>(p, clip.id, list.length ? set(setKeyframe(list, local, v, 'linear')) : { volume: v } as Partial<Clip>))} onCommit={commit} /></div>
          <button aria-label={kf ? 'Remove volume keyframe' : 'Add volume keyframe'} aria-pressed={!!kf} title={kf ? 'Remove keyframe at playhead' : 'Add keyframe at playhead'}
            onClick={() => apply((p) => updateClip<Clip>(p, clip.id, set(kf ? removeKeyframe(list, local) : setKeyframe(list, local, value, 'linear'))))}
            className={`grid h-7 w-7 place-items-center rounded-md ${kf ? 'text-ember-400' : list.length ? 'text-ember-400/60' : 'text-ink-500 hover:text-ink-200'}`}><Diamond size={14} fill={kf ? 'currentColor' : 'none'} /></button>
        </div>
      )}
      {list.length > 0 && <div className="flex items-center justify-between text-[10px] text-ink-500"><span>{list.length} keyframe{list.length > 1 ? 's' : ''} (linear)</span><button className="hover:text-red-300" onClick={() => apply((p) => updateClip<Clip>(p, clip.id, set([])))}>Clear</button></div>}
    </div>
  );
}

/* ---------------------------------------------------------------- text */

const ANIMS: TextAnimation[] = ['none', 'fade', 'slide-up', 'pop', 'typewriter'];

function TextProps({ clip }: { clip: TextClip }) {
  const { live, commit } = useLive();
  const project = useProject();
  const apply = useEditor((s) => s.apply);
  const fontInput = useRef<HTMLInputElement>(null);
  const custom = (project?.assets ?? []).filter((a) => a.kind === 'font' && a.fontFamily).map((a) => a.fontFamily!);
  const onFont = async (f: File | undefined) => {
    if (!f || !project) return;
    try {
      const asset = await importFontFile(project.id, f);
      apply((p) => updateClip<TextClip>({ ...p, assets: [...p.assets, asset] }, clip.id, { fontFamily: asset.fontFamily! }));
      toast.success(`Font "${asset.fontFamily}" added and applied`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not read this font.'); }
  };
  const set = (patch: Partial<TextClip>) => live((p) => updateClip<TextClip>(p, clip.id, patch));
  const once = (patch: Partial<TextClip>) => { set(patch); commit(); };
  return (
    <>
      <Section title="Content">
        <textarea aria-label="Text" value={clip.text} maxLength={500} rows={3} onChange={(e) => set({ text: sanitizeText(e.target.value) })} onBlur={commit}
          className="field w-full resize-y" />
        <Slider label="Duration" value={clip.duration} min={0.2} max={60} step={0.1} unit="s" onChange={(v) => set({ duration: v })} onCommit={commit} />
      </Section>
      <Section title="Font">
        <div className="flex gap-2">
          <select aria-label="Font" className="field min-w-0 flex-1" value={clip.fontFamily} onChange={(e) => once({ fontFamily: e.target.value })}>
            {custom.length > 0 && <optgroup label="Your fonts">{custom.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}</optgroup>}
            <optgroup label="Built-in">{FONTS.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}</optgroup>
          </select>
          <button className="btn-icon" title="Upload a font (.ttf, .otf, .woff, .woff2)" aria-label="Upload typeface file" onClick={() => fontInput.current?.click()}><Upload size={15} /></button>
          <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2" hidden data-testid="font-input" onChange={(e) => { void onFont(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        <Slider label="Size" value={clip.fontSize} min={12} max={300} onChange={(v) => set({ fontSize: v })} onCommit={commit} unit="px" />
        <Slider label="Weight" value={clip.weight} min={100} max={900} step={100} onChange={(v) => set({ weight: v, bold: v >= 600 })} onCommit={commit} />
        <div className="flex items-center gap-3 text-xs text-ink-300">
          <label className="flex items-center gap-2">Colour <input type="color" aria-label="Text colour" value={clip.color} onChange={(e) => set({ color: e.target.value })} onBlur={commit} className="h-7 w-10 rounded bg-transparent" /></label>
          <label className="flex items-center gap-2">Italic <input type="checkbox" checked={clip.italic} onChange={(e) => once({ italic: e.target.checked })} /></label>
        </div>
        <Slider label="Letter spacing" value={clip.letterSpacing ?? 0} min={-10} max={40} step={0.5} unit="px" onChange={(v) => set({ letterSpacing: v })} onCommit={commit} />
        <Slider label="Line spacing" value={clip.lineHeight ?? 1.25} min={0.8} max={2.5} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => set({ lineHeight: v })} onCommit={commit} />
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Alignment">
          {(['left', 'center', 'right'] as const).map((a) => <button key={a} onClick={() => once({ align: a })} aria-pressed={clip.align === a} className={`chip capitalize ${clip.align === a ? 'chip-on' : ''}`}>{a}</button>)}
        </div>
      </Section>
      <Section title="Outline, shadow & background">
        <div className="flex items-center gap-3 text-xs text-ink-300">
          <label className="flex items-center gap-2">Outline <input type="color" aria-label="Outline colour" value={clip.outlineColor} onChange={(e) => set({ outlineColor: e.target.value })} onBlur={commit} className="h-7 w-10 rounded bg-transparent" /></label>
          <label className="flex items-center gap-2">Shadow <input type="checkbox" checked={clip.shadow} onChange={(e) => once({ shadow: e.target.checked })} /></label>
          <label className="flex items-center gap-2">Box <input type="checkbox" checked={!!clip.background} onChange={(e) => once({ background: e.target.checked ? 'rgba(0,0,0,0.6)' : '' })} /></label>
        </div>
        <Slider label="Outline width" value={clip.outlineWidth} min={0} max={20} step={0.5} unit="px" onChange={(v) => set({ outlineWidth: v })} onCommit={commit} />
        {clip.background && (
          <label className="flex items-center justify-between text-xs text-ink-300">Box colour
            <input type="color" aria-label="Box colour" value={rgbaToHex(clip.background)} onChange={(e) => set({ background: hexToRgba(e.target.value, 0.75) })} onBlur={commit} className="h-7 w-10 rounded bg-transparent" />
          </label>
        )}
      </Section>
      <Section title="Built-in animation">
        <div className="grid grid-cols-3 gap-1">
          {ANIMS.map((a) => <button key={a} onClick={() => once({ animation: a })} aria-pressed={clip.animation === a} className={`chip capitalize ${clip.animation === a ? 'chip-on' : ''}`}>{a.replace('-', ' ')}</button>)}
        </div>
        <p className="text-[11px] text-ink-500">Position, rotation and opacity (also keyframes) are in the Animate tab.</p>
      </Section>
    </>
  );
}

function rgbaToHex(c: string) {
  const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return c.startsWith('#') ? c.slice(0, 7) : '#000000';
  return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')}`;
}
function hexToRgba(h: string, a: number) {
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function IconBtn({ label, onClick, children, active = false }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return <button title={label} aria-label={label} aria-pressed={active} onClick={onClick} className={`grid h-9 w-9 place-items-center rounded-lg transition-colors ${active ? 'bg-ember-500 text-ink-950' : 'bg-ink-850 text-ink-200 hover:bg-ink-800'}`}>{children}</button>;
}
