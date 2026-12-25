import { useRef, useState } from 'react';
import { Film, Music2, Upload, Plus, Trash2, Loader2, Sparkles, Image as ImageIcon, AudioWaveform, ScanLine, Search, Eye, EyeOff, X, RotateCcw } from 'lucide-react';
import type { MediaAsset, VideoClip, FilterPreset, TextClip, VisualClip, AudioClip, EffectKey, Adjustments } from '../../types/project';
import { useEditor, useProject } from '../../stores/editorStore';
import { defaultAudioFx, findClip, normalizeGain, placeAsset, removeAsset, removeSourceRanges, setSpeed, splitAtTimes, updateClip, LOUDNESS_TARGET_DB } from '../../engine/timeline';
import { analyse } from '../../services/analysis';
import { getMedia } from '../../services/storage';
import { Slider } from '../../components/ui/Slider';
import { buildFilter, FILTER_PRESETS } from '../../engine/render';
import { ACCEPT_AUDIO, ACCEPT_IMAGE, ACCEPT_VIDEO } from '../../services/media';
import { STICKERS, stickerDataUrl, stickerToPng } from '../stickers/stickers';
import { SHAPES, shapeToPng, type ShapeKind } from '../stickers/shapes';
import { importIntoProject } from '../media/importMedia';
import { formatBytes, formatTime } from '../../utils/format';
import { toast } from '../../components/ui/toastStore';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { useEngine } from './context';
import { ClipSuggestions } from './ClipSuggestions';
import { useLive } from './useLive';
import { addText } from './actions';
import { useImport } from '../media/useImport';
import { SubtitlesPanel } from '../subtitles/SubtitlesPanel';
import { useWorkspace, type ToolTab } from '../../stores/workspaceStore';
import { TOOL_TABS } from './toolTabs';

type Tab = ToolTab;

/** Vertical tool rail (desktop / tablet). `onPick` lets the tablet layout toggle its drawer. */
export function ToolRail({ active, onPick }: { active: Tab | null; onPick: (t: Tab) => void }) {
  return (
    <nav className="scrollbar-none flex w-[60px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-ink-800 bg-ink-950 py-1.5" aria-label="Editor tools">
      {TOOL_TABS.map(({ id, label, icon: Icon }) => (
        <button key={id} onClick={() => onPick(id)} aria-pressed={active === id}
          className={`relative mx-1 flex flex-col items-center gap-1 rounded-md py-2 text-[10px] font-medium transition-colors ${active === id ? 'bg-ink-800 text-white' : 'text-ink-400 hover:bg-ink-850 hover:text-ink-100'}`}>
          {active === id && <span className="absolute inset-y-2 -left-1 w-[2px] rounded-full bg-ember-500" aria-hidden />}
          <Icon size={18} className={active === id ? 'text-ember-400' : ''} strokeWidth={1.75} />{label}
        </button>
      ))}
    </nav>
  );
}

/** The content of one tool tab (Media, Audio, Text, …). */
export function ToolContent({ tab }: { tab: Tab }) {
  return (
    <div className="scrollbar-thin h-full min-w-0 overflow-y-auto p-3">
      {tab === 'media' && <MediaTab kind="video" />}
      {tab === 'audio' && <MediaTab kind="audio" />}
      {tab === 'text' && <TextTab />}
      {tab === 'captions' && <SubtitlesPanel />}
      {tab === 'stickers' && <StickersTab />}
      {tab === 'filters' && <FiltersTab />}
      {tab === 'effects' && <EffectsTab />}
      {tab === 'smart' && <SmartTab />}
    </div>
  );
}

/** Desktop: rail + docked panel. */
export function LeftPanel() {
  const tab = useWorkspace((s) => s.tool);
  const setTool = useWorkspace((s) => s.setTool);
  return (
    <div className="flex h-full min-h-0">
      <ToolRail active={tab} onPick={setTool} />
      <div className="min-w-0 flex-1"><ToolContent tab={tab} /></div>
    </div>
  );
}

function MediaTab({ kind }: { kind: 'video' | 'audio' }) {
  const engine = useEngine();
  const project = useProject();
  const apply = useEditor((s) => s.apply);
  const input = useRef<HTMLInputElement>(null);
  const { busy, run: doImport } = useImport(() => engine.currentTime);
  const [toDelete, setToDelete] = useState<MediaAsset | null>(null);
  const [drag, setDrag] = useState(false);
  if (!project) return null;
  const assets = project.assets.filter((a) => a.derived?.op !== 'matte').filter((a) => (kind === 'video' ? a.kind === 'video' || a.kind === 'image' : a.kind === 'audio'));
  const used = new Set(project.tracks.flatMap((t) => t.clips.map((c) => (c.type === 'text' ? '' : c.assetId))));

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); void doImport(Array.from(e.dataTransfer.files)); }}
      className={`min-h-full rounded-lg ${drag ? 'outline-2 outline-dashed outline-ember-500' : ''}`}
    >
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="panel-title text-sm font-semibold text-ink-100">{kind === 'video' ? 'Media' : 'Audio & music'}</h2>
        {!!assets.length && <span className="text-[11px] tabular-nums text-ink-500">{assets.length} item{assets.length > 1 ? 's' : ''}</span>}
      </div>
      <button disabled={!!busy} onClick={() => input.current?.click()}
        className="group flex w-full items-center gap-3 rounded-lg border border-dashed border-ink-700 bg-ink-950/40 p-3 text-left text-sm text-ink-300 transition hover:border-ember-500/70 hover:text-white disabled:opacity-60">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-ink-800 text-ink-200 transition group-hover:bg-ember-500/15 group-hover:text-ember-300">{busy ? <Loader2 className="animate-spin" size={17} /> : <Upload size={17} />}</span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{busy ?? (kind === 'video' ? 'Import video or images' : 'Import audio')}</span>
          {!busy && <span className="block text-[11px] text-ink-500">{kind === 'video' ? 'MP4 · MOV · WebM · PNG · JPG · WebP' : 'MP3 · WAV · M4A · OGG · FLAC'} — or drop here</span>}
        </span>
      </button>
      <input ref={input} type="file" multiple hidden accept={kind === 'video' ? `${ACCEPT_VIDEO},${ACCEPT_IMAGE}` : ACCEPT_AUDIO}
        onChange={(e) => { void doImport(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <ul className="mt-3 space-y-1.5">
        {assets.map((a) => (
          <li key={a.id} className="group flex items-center gap-2 rounded-lg border border-transparent p-1.5 transition hover:border-ink-800 hover:bg-ink-850">
            <div className="relative flex h-11 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-ink-950 ring-1 ring-ink-800">
              {a.thumbnail ? <img src={a.thumbnail} alt="" className={`h-full w-full ${a.kind === 'image' ? 'object-contain' : 'object-cover'}`} /> : <AudioWaveform size={18} className="text-lagoon-400" />}
              {a.kind !== 'image' && <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 font-mono text-[9px] tabular-nums text-white">{formatTime(a.duration)}</span>}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-ink-100" title={a.name}>{a.name}</p>
              <p className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-ink-500">
                {a.kind === 'image' ? <><ImageIcon size={10} /> Image</> : a.kind === 'video' ? <><Film size={10} /> Video</> : <><Music2 size={10} /> Audio</>}
                <span>· {formatBytes(a.size)}</span>{a.width ? <span>· {a.width}×{a.height}</span> : null}
              </p>
              {!used.has(a.id) && <p className="text-[10px] text-saffron-400">Not on the timeline</p>}
            </div>
            <div className="flex flex-col">
              <button title="Add at playhead" aria-label={`Add ${a.name} to timeline`} className="grid h-6 w-6 place-items-center rounded-md text-ink-400 hover:bg-ink-700 hover:text-white" onClick={() => apply((p) => placeAsset(p, a, engine.currentTime))}><Plus size={14} /></button>
              <button title="Remove from project" aria-label={`Remove ${a.name}`} className="grid h-6 w-6 place-items-center rounded-md text-ink-500 hover:bg-ink-700 hover:text-red-400" onClick={() => setToDelete(a)}><Trash2 size={12} /></button>
            </div>
          </li>
        ))}
      </ul>
      {!assets.length && !busy && (
        <div className="mt-6 flex flex-col items-center gap-2 px-4 text-center">
          {kind === 'video' ? <Film size={22} className="text-ink-600" /> : <Music2 size={22} className="text-ink-600" />}
          <p className="text-xs text-ink-400">{kind === 'video' ? 'No media yet' : 'No audio yet'}</p>
          <p className="text-[11px] text-ink-500">{kind === 'video' ? 'Imported files stay on this device.' : 'Add background music or a voice-over.'}</p>
        </div>
      )}
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} title="Remove media?" confirmLabel="Remove"
        message={`"${toDelete?.name}" and every clip that uses it will be removed from this project (you can undo). Your original file is not affected.`}
        onConfirm={() => { if (toDelete) apply((p) => removeAsset(p, toDelete.id)); }} />
    </div>
  );
}

const TEXT_PRESETS: { name: string; preset: Partial<TextClip> }[] = [
  { name: 'Title', preset: { text: 'Big Title', fontSize: 120, bold: true, weight: 900, y: 0.45, animation: 'pop', fontFamily: 'Impact' } },
  { name: 'Clean title', preset: { text: 'Clean Title', fontSize: 96, bold: false, weight: 300, y: 0.5, animation: 'fade', fontFamily: 'Segoe UI', shadow: false } },
  { name: 'Outlined', preset: { text: 'OUTLINED', fontSize: 110, bold: true, weight: 800, y: 0.5, animation: 'pop', outlineWidth: 6, outlineColor: '#0c0e14', color: '#ffb547', shadow: false } },
  { name: 'Subtitle', preset: { text: 'Subtitle text', fontSize: 56, bold: false, weight: 500, y: 0.88, animation: 'none', background: 'rgba(0,0,0,0.6)', shadow: false } },
  { name: 'Caption', preset: { text: 'Caption goes here', fontSize: 64, bold: true, weight: 800, y: 0.75, animation: 'typewriter', color: '#ffe14d', outlineWidth: 4, outlineColor: '#000000' } },
  { name: 'Lower third', preset: { text: 'Name Surname\nRole', fontSize: 52, bold: true, weight: 700, x: 0.06, y: 0.82, align: 'left', animation: 'slide-up', background: 'rgba(255,107,61,0.92)', shadow: false } },
  { name: 'Lower third (dark)', preset: { text: 'Speaker Name\nTitle · Company', fontSize: 46, bold: false, weight: 600, x: 0.06, y: 0.84, align: 'left', animation: 'fade', background: 'rgba(12,14,20,0.85)', shadow: false, transitionIn: { type: 'slide-right', duration: 0.5 }, transitionOut: { type: 'fade', duration: 0.4 } } },
  { name: 'Quote', preset: { text: '“Your quote here”', fontSize: 72, bold: false, weight: 400, italic: true, fontFamily: 'Georgia', y: 0.5, animation: 'fade' } },
];

function TextTab() {
  const engine = useEngine();
  return (
    <div>
      <h2 className="panel-title mb-3 text-sm font-semibold text-ink-100">Text</h2>
      <p className="mb-3 text-xs text-ink-500">Added at the playhead. Edit the words and style on the right.</p>
      <div className="grid grid-cols-2 gap-2">
        {TEXT_PRESETS.map((t) => (
          <button key={t.name} onClick={() => addText(engine, t.preset)} className="flex h-20 flex-col items-center justify-center rounded-lg bg-ink-850 text-ink-100 hover:ring-1 hover:ring-ember-500">
            <span style={{ fontFamily: t.preset.fontFamily, fontWeight: t.preset.weight ?? (t.preset.bold ? 700 : 400), fontStyle: t.preset.italic ? 'italic' : undefined, color: t.preset.color, WebkitTextStroke: t.preset.outlineWidth ? `1px ${t.preset.outlineColor}` : undefined }} className="text-base">{t.name}</span>
            <span className="text-[10px] text-ink-500">{t.preset.animation}</span>
          </button>
        ))}
      </div>
      <ShapesSection />
      <p className="mt-4 text-[11px] text-ink-500">Auto subtitles from speech are in the Subtitles tool. Upload your own fonts from the Font section on the right.</p>
    </div>
  );
}

function ShapesSection() {
  const engine = useEngine();
  const apply = useEditor((s) => s.apply);
  const [color, setColor] = useState('#ff6b3d');
  const [busy, setBusy] = useState<ShapeKind | null>(null);
  const add = async (kind: ShapeKind, name: string) => {
    setBusy(kind);
    try {
      const file = await shapeToPng(kind, color);
      const cur = useEditor.getState().history!.present;
      const r = await importIntoProject(cur, [file]);
      if (r.errors.length) throw new Error(r.errors[0]);
      const asset = { ...r.added[0], name: `${name} (shape)` };
      const at = engine.currentTime;
      apply((p) => placeAsset({ ...p, assets: [...p.assets, asset] }, asset, at));
      toast.success(`${name} added at the playhead`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add the shape.'); }
    setBusy(null);
  };
  return (
    <section className="mt-6" aria-label="Shapes">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-400">Shapes</h3>
        <label className="flex items-center gap-2 text-[11px] text-ink-400">Colour <input type="color" aria-label="Shape colour" value={color} onChange={(e) => setColor(e.target.value)} className="h-6 w-8 rounded bg-transparent" /></label>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {SHAPES.map((s) => (
          <button key={s.kind} disabled={!!busy} aria-label={`Add ${s.name}`} onClick={() => void add(s.kind, s.name)} className="flex h-14 flex-col items-center justify-center gap-1 rounded-lg bg-ink-850 text-[11px] text-ink-200 hover:ring-1 hover:ring-ember-500 disabled:opacity-50">
            {busy === s.kind ? <Loader2 size={14} className="animate-spin" /> : <span aria-hidden className="block h-4 w-6" style={{ background: s.kind === 'frame' ? 'transparent' : color, border: s.kind === 'frame' ? `2px solid ${color}` : undefined, borderRadius: s.kind === 'circle' ? '9999px' : s.kind === 'rounded' ? 4 : 0, height: s.kind === 'line' || s.kind === 'arrow' ? 3 : undefined }} />}
            {s.name}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-ink-500">Shapes go on the overlay track as images: move, resize, rotate, animate and keyframe them like stickers.</p>
    </section>
  );
}

function useSelectedVisual(): VisualClip | null {
  const project = useProject();
  const id = useEditor((s) => s.selectedClipId);
  if (!project || !id) return null;
  const f = findClip(project, id);
  return f?.clip.type === 'video' || f?.clip.type === 'image' ? f.clip : null;
}

const FILTERS: FilterPreset[] = [...FILTER_PRESETS];

function FiltersTab() {
  const clip = useSelectedVisual();
  const project = useProject();
  const apply = useEditor((s) => s.apply);
  const thumb = clip ? project?.assets.find((a) => a.id === clip.assetId)?.thumbnail : undefined;
  if (!clip) return <Hint title="Filters" text="Select a video or image clip on the timeline to apply a look." />;
  return (
    <div>
      <h2 className="panel-title mb-3 text-sm font-semibold text-ink-100">Filters</h2>
      <div className="grid grid-cols-2 gap-2">
        {FILTERS.map((f) => (
          <button key={f} onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...clip.adjustments, filter: f } }))}
            aria-pressed={clip.adjustments.filter === f}
            className={`overflow-hidden rounded-lg bg-ink-850 text-left ${clip.adjustments.filter === f ? 'ring-2 ring-ember-500' : ''}`}>
            <div className="aspect-video bg-ink-950">{thumb && <img src={thumb} alt="" className="h-full w-full object-cover" style={{ filter: buildFilter({ ...clip.adjustments, blur: 0, brightness: 0, contrast: 0, saturation: 0, exposure: 0, filter: f }) }} />}</div>
            <span className="block px-2 py-1 text-xs capitalize text-ink-200">{f === 'none' ? 'Original' : f.replace('-', ' & ')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function EffectsTab() {
  const project = useProject();
  const id = useEditor((s) => s.selectedClipId);
  const apply = useEditor((s) => s.apply);
  const f = project && id ? findClip(project, id) : null;
  const clip = f?.clip;
  if (!clip || clip.type === 'text') return <Hint title="Effects" text="Select a video, image or audio clip for speed, fades and blur. Transitions and keyframes are in the Animate tab on the right." />;
  const btn = (active: boolean) => `chip h-9 ${active ? 'chip-on' : ''}`;
  const timed = clip.type === 'video' || clip.type === 'audio' ? clip as VideoClip | AudioClip : null;
  const visual = clip.type === 'video' || clip.type === 'image' ? clip as VisualClip : null;
  return (
    <div className="space-y-5">
      <h2 className="panel-title text-sm font-semibold text-ink-100">Effects</h2>
      {timed && (
        <div>
          <p className="label">Speed</p>
          <div className="grid grid-cols-4 gap-1.5">{[0.25, 0.5, 1, 1.5, 2, 3, 4].map((s) => <button key={s} className={btn(timed.speed === s)} aria-pressed={timed.speed === s} onClick={() => apply((p) => setSpeed(p, clip.id, s))}>{s}x</button>)}</div>
          <p className="mt-1.5 text-[10px] text-ink-500">Below 1x = slow motion. Audio keeps its pitch (change in the Audio tab).</p>
        </div>
      )}
      {timed && (
        <div>
          <p className="label">Audio fade</p>
          <div className="grid grid-cols-2 gap-1.5">
            <button className={btn(timed.fadeIn > 0)} aria-pressed={timed.fadeIn > 0} onClick={() => apply((p) => updateClip(p, clip.id, { fadeIn: timed.fadeIn > 0 ? 0 : 1 }))}>Fade in audio</button>
            <button className={btn(timed.fadeOut > 0)} aria-pressed={timed.fadeOut > 0} onClick={() => apply((p) => updateClip(p, clip.id, { fadeOut: timed.fadeOut > 0 ? 0 : 1 }))}>Fade out audio</button>
          </div>
        </div>
      )}
      {visual && (
        <div>
          <p className="label">Video fade</p>
          <div className="grid grid-cols-2 gap-1.5">
            <button className={btn(visual.transitionIn?.type === 'fade')} aria-pressed={visual.transitionIn?.type === 'fade'} onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { transitionIn: visual.transitionIn?.type === 'fade' ? null : { type: 'fade', duration: 0.6 } }))}>Fade in picture</button>
            <button className={btn(visual.transitionOut?.type === 'fade')} aria-pressed={visual.transitionOut?.type === 'fade'} onClick={() => apply((p) => updateClip<VisualClip>(p, clip.id, { transitionOut: visual.transitionOut?.type === 'fade' ? null : { type: 'fade', duration: 0.6 } }))}>Fade out picture</button>
          </div>
        </div>
      )}
      {visual && <EffectsStudio clip={visual} />}
    </div>
  );
}

/** Every effect the stack offers, each backed by one Adjustments field. */
const EFFECTS: { key: EffectKey; label: string; group: string; min: number; max: number; step: number; add: number; unit?: string; keywords: string }[] = [
  { key: 'blur', label: 'Blur', group: 'Blur & detail', min: 0, max: 20, step: 0.5, add: 4, unit: 'px', keywords: 'soft gaussian defocus' },
  { key: 'sharpen', label: 'Sharpen', group: 'Blur & detail', min: 0, max: 100, step: 1, add: 40, keywords: 'detail crisp unsharp' },
  { key: 'glow', label: 'Glow', group: 'Light', min: 0, max: 100, step: 1, add: 50, keywords: 'bloom dreamy soft light' },
  { key: 'vignette', label: 'Vignette', group: 'Light', min: 0, max: 100, step: 1, add: 40, keywords: 'dark edges corners' },
  { key: 'brightness', label: 'Brightness', group: 'Light', min: -100, max: 100, step: 1, add: 20, keywords: 'light bright' },
  { key: 'exposure', label: 'Exposure', group: 'Light', min: -100, max: 100, step: 1, add: 15, keywords: 'light stops' },
  { key: 'contrast', label: 'Contrast', group: 'Color', min: -100, max: 100, step: 1, add: 20, keywords: 'punch' },
  { key: 'saturation', label: 'Saturation', group: 'Color', min: -100, max: 100, step: 1, add: 30, keywords: 'color vivid' },
  { key: 'hue', label: 'Hue shift', group: 'Color', min: -180, max: 180, step: 1, add: 30, unit: '°', keywords: 'hue rotate tint color shift' },
  { key: 'grayscale', label: 'Grayscale', group: 'Stylize', min: 0, max: 100, step: 1, add: 100, unit: '%', keywords: 'black white mono bw' },
  { key: 'sepia', label: 'Sepia', group: 'Stylize', min: 0, max: 100, step: 1, add: 80, unit: '%', keywords: 'old vintage brown' },
];

function EffectsStudio({ clip }: { clip: VisualClip }) {
  const [q, setQ] = useState('');
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const a = clip.adjustments;
  const off = a.disabled ?? [];
  const setAdj = (patch: Partial<Adjustments>, commitNow = true) => {
    const fn = (p: Parameters<typeof updateClip>[0]) => updateClip<VisualClip>(p, clip.id, { adjustments: { ...clip.adjustments, ...patch } });
    if (commitNow) apply(fn); else live(fn);
  };
  const active = EFFECTS.filter((e) => (a[e.key] ?? 0) !== 0);
  const needle = q.trim().toLowerCase();
  const found = EFFECTS.filter((e) => !active.includes(e) && (!needle || `${e.label} ${e.group} ${e.keywords}`.toLowerCase().includes(needle)));
  return (
    <>
      <section aria-label="Effects on this clip">
        <div className="mb-1.5 flex items-center justify-between">
          <p className="label mb-0">Effects on this clip</p>
          {active.length > 0 && <button className="text-[11px] text-ink-400 hover:text-white" onClick={() => setAdj(Object.fromEntries([...EFFECTS.map((e) => [e.key, 0]), ['disabled', []]]) as Partial<Adjustments>)}><RotateCcw size={11} className="mr-1 inline" />Reset all</button>}
        </div>
        {!active.length && <p className="rounded-md bg-ink-850 p-2 text-[11px] text-ink-400">No effects yet. Add one below.</p>}
        <ul className="space-y-2">
          {active.map((e) => {
            const disabled = off.includes(e.key);
            return (
              <li key={e.key} className={`rounded-md border border-ink-800 bg-ink-900 p-2 ${disabled ? 'opacity-55' : ''}`}>
                <div className="flex items-center gap-1">
                  <span className="flex-1 text-xs font-medium text-ink-100">{e.label}</span>
                  <button className="btn-icon h-7 w-7" aria-label={`${disabled ? 'Enable' : 'Disable'} ${e.label}`} aria-pressed={!disabled} title={disabled ? 'Enable' : 'Disable'}
                    onClick={() => setAdj({ disabled: disabled ? off.filter((k) => k !== e.key) : [...off, e.key] })}>{disabled ? <EyeOff size={13} /> : <Eye size={13} />}</button>
                  <button className="btn-icon h-7 w-7" aria-label={`Remove ${e.label}`} title="Remove" onClick={() => setAdj({ [e.key]: 0, disabled: off.filter((k) => k !== e.key) } as Partial<Adjustments>)}><X size={13} /></button>
                </div>
                <Slider label={`${e.label} amount`} value={a[e.key] ?? 0} min={e.min} max={e.max} step={e.step} resetTo={e.add}
                  format={(v) => `${e.step < 1 ? v.toFixed(1) : Math.round(v)}${e.unit ?? ''}`}
                  onChange={(v) => setAdj({ [e.key]: v } as Partial<Adjustments>, false)} onCommit={commit} />
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-label="Add an effect">
        <p className="label">Add an effect</p>
        <label className="relative block">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-500" />
          <input type="search" className="field w-full pl-8" placeholder="Search effects" aria-label="Search effects" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <ul className="mt-2 grid grid-cols-2 gap-1.5">
          {found.map((e) => (
            <li key={e.key}>
              <button className="chip h-auto w-full flex-col items-start px-2 py-1.5 text-left" aria-label={`Add ${e.label}`} onClick={() => setAdj({ [e.key]: e.add, disabled: off.filter((k) => k !== e.key) } as Partial<Adjustments>)}>
                <span className="text-xs text-ink-100">{e.label}</span><span className="text-[10px] text-ink-500">{e.group}</span>
              </button>
            </li>
          ))}
        </ul>
        {!found.length && <p className="mt-2 text-[11px] text-ink-500">{needle ? `No effect matches “${q}”.` : 'Every effect is already on this clip.'}</p>}
        <p className="mt-2 text-[10px] text-ink-500">Effects render in a fixed order (light and colour, then blur, glow, grading). Keyframe Brightness, Contrast, Saturation and Blur in the Animate tab.</p>
      </section>
    </>
  );
}

function StickersTab() {
  const engine = useEngine();
  const apply = useEditor((s) => s.apply);
  const [busy, setBusy] = useState<string | null>(null);
  const add = async (id: string) => {
    const st = STICKERS.find((x) => x.id === id)!;
    setBusy(id);
    try {
      const file = await stickerToPng(st);
      const cur = useEditor.getState().history!.present;
      const r = await importIntoProject(cur, [file]);
      if (r.errors.length) throw new Error(r.errors[0]);
      const asset = { ...r.added[0], name: `${st.name} (sticker)` };
      const at = engine.currentTime;
      apply((p) => placeAsset({ ...p, assets: [...p.assets, asset] }, asset, at));
      toast.success(`${st.name} added at the playhead`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add the sticker.'); }
    setBusy(null);
  };
  return (
    <div>
      <h2 className="panel-title mb-1 text-sm font-semibold text-ink-100">Stickers</h2>
      <p className="mb-3 text-xs text-ink-500">Added on the Overlay track at the playhead. Resize, rotate and animate them on the right.</p>
      <div className="grid grid-cols-3 gap-2">
        {STICKERS.map((st) => (
          <button key={st.id} onClick={() => add(st.id)} disabled={!!busy} aria-label={`Add ${st.name} sticker`} data-tip={st.name}
            className="grid aspect-square place-items-center rounded-lg border border-ink-800 bg-ink-850 p-2 transition hover:border-ember-500/60 hover:bg-ink-800 disabled:opacity-50">
            {busy === st.id ? <Loader2 className="animate-spin text-ink-400" size={18} /> : <img src={stickerDataUrl(st)} alt="" className="max-h-full max-w-full" />}
          </button>
        ))}
      </div>
      <p className="mt-4 text-[11px] text-ink-500">Your own PNG or WebP stickers with transparency can be imported in the Media tab.</p>
    </div>
  );
}

function SmartTab() {
  const project = useProject();
  const id = useEditor((s) => s.selectedClipId);
  const apply = useEditor((s) => s.apply);
  const [db, setDb] = useState(-40);
  const [minSil, setMinSil] = useState(0.6);
  const [busy, setBusy] = useState<string | null>(null);
  const [silences, setSilences] = useState<{ clipId: string; ranges: [number, number][]; total: number } | null>(null);
  const [cuts, setCuts] = useState<{ clipId: string; times: number[] } | null>(null);
  const f = project && id ? findClip(project, id) : null;
  const clip = f && (f.clip.type === 'video' || f.clip.type === 'audio') ? f.clip as VideoClip | AudioClip : null;
  const asset = clip ? project?.assets.find((a) => a.id === clip.assetId) : undefined;
  const run = async (kind: 'silence' | 'scenes') => {
    if (!clip) return;
    const blob = await getMedia(clip.assetId);
    if (!blob) { toast.error('The media file for this clip is missing.'); return; }
    setBusy(kind === 'silence' ? 'Listening for silences… 0%' : 'Looking for scene cuts… 0%');
    try {
      if (kind === 'silence') {
        const job = analyse<'silence'>({ type: 'silence', blob, from: clip.in, to: clip.out, thresholdDb: db, minSilence: minSil, padding: 0.1 }, (v) => setBusy(`Listening for silences… ${Math.round(v * 100)}%`));
        const r = await job.promise;
        setSilences({ clipId: clip.id, ranges: r.ranges, total: r.total });
      } else {
        const job = analyse<'scenes'>({ type: 'scenes', blob, from: clip.in, to: clip.out, sensitivity: 0.5 }, (v) => setBusy(`Looking for scene cuts… ${Math.round(v * 100)}%`));
        const r = await job.promise;
        setCuts({ clipId: clip.id, times: r.cuts });
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Analysis failed.'); }
    setBusy(null);
  };
  const normalize = async (voice: boolean) => {
    if (!clip) return;
    const blob = await getMedia(clip.assetId);
    if (!blob) { toast.error('The media file for this clip is missing.'); return; }
    setBusy('Measuring loudness… 0%');
    try {
      const job = analyse<'loudness'>({ type: 'loudness', blob, from: clip.in, to: clip.out }, (v) => setBusy(`Measuring loudness… ${Math.round(v * 100)}%`));
      const r = await job.promise;
      const vol = normalizeGain(r.activeDb, r.peakDb);
      const fx = clip.audioFx ?? defaultAudioFx();
      // keep the shape of any volume automation, scaled to the new level
      const k = vol / (clip.volume || 1);
      const volumeKeys = clip.volumeKeys?.map((x) => ({ ...x, v: Math.min(2, Math.max(0, Math.round(x.v * k * 100) / 100)) }));
      apply((p) => updateClip(p, clip.id, voice
        ? { volume: vol, volumeKeys, audioFx: { ...fx, cleanup: true, eq: { low: -4, mid: 3, high: 2 } } }
        : { volume: vol, volumeKeys }));
      toast.success(`Loudness was ${r.activeDb.toFixed(1)} dB → volume set to ${Math.round(vol * 100)}%${voice ? ' with voice clean-up' : ''}. Ctrl+Z undoes it.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not measure this clip.'); }
    setBusy(null);
  };
  const sil = silences && clip && silences.clipId === clip.id ? silences : null;
  const sc = cuts && clip && cuts.clipId === clip.id ? cuts : null;
  return (
    <div className="space-y-5">
      <div>
        <h2 className="panel-title text-sm font-semibold text-ink-100">Smart tools</h2>
        <p className="mt-1 text-xs text-ink-500">Runs on your device. Nothing is uploaded.</p>
      </div>
      {!clip ? <p className="rounded-lg bg-ink-850 p-4 text-center text-xs text-ink-400">Select a video or audio clip to analyse it.</p> : (
        <>
          <div className="card space-y-3 p-3">
            <div className="flex items-center gap-2 text-sm font-medium text-ink-100"><AudioWaveform size={16} className="text-lagoon-400" /> Remove silences</div>
            {asset && !asset.hasAudio ? <p className="text-xs text-ink-500">This clip has no audio.</p> : <>
              <Slider label="Silence below" value={db} min={-60} max={-20} step={1} unit=" dB" onChange={setDb} />
              <Slider label="Shortest silence" value={minSil} min={0.3} max={3} step={0.1} unit=" s" onChange={setMinSil} />
              <button className="btn-secondary w-full" disabled={!!busy} onClick={() => run('silence')}>{busy?.startsWith('Listening') ? <><Loader2 size={14} className="animate-spin" /> {busy}</> : 'Find silences'}</button>
              {sil && (sil.ranges.length === 0 ? <p className="text-xs text-ink-400">No silences found with these settings.</p> : (
                <div className="space-y-2">
                  <p className="text-xs text-ink-300">Found {sil.ranges.length} silent part{sil.ranges.length > 1 ? 's' : ''} · {sil.total.toFixed(1)} s in total.</p>
                  <button className="btn-secondary w-full border-ember-500/60" onClick={() => {
                    let removed = 0;
                    apply((p) => { const r = removeSourceRanges(p, sil.clipId, sil.ranges); removed = r.removed; return r.project; });
                    setSilences(null);
                    toast.success(`Removed ${removed.toFixed(1)} s of silence. Press Ctrl+Z to undo.`);
                  }}>Remove {sil.ranges.length} silent part{sil.ranges.length > 1 ? 's' : ''}</button>
                </div>
              ))}
            </>}
          </div>
          <ClipSuggestions clip={clip} hasAudio={!!asset?.hasAudio} silenceDb={db} minSilence={minSil} />
          {asset?.hasAudio && (
            <div className="card space-y-3 p-3">
              <div className="flex items-center gap-2 text-sm font-medium text-ink-100"><Sparkles size={16} className="text-ember-400" /> Auto audio clean-up</div>
              <p className="text-[11px] text-ink-500">Measures the clip's loudness on your device and sets its volume to a steady {LOUDNESS_TARGET_DB} dB level (peaks kept below −1 dB). "Clean voice" also adds the rumble/hiss filter and the Voice boost EQ.</p>
              <div className="grid grid-cols-2 gap-2">
                <button className="btn-secondary" disabled={!!busy} onClick={() => void normalize(false)}>Normalize loudness</button>
                <button className="btn-secondary" disabled={!!busy} onClick={() => void normalize(true)}>Clean voice</button>
              </div>
              {busy?.startsWith('Measuring') && <p className="flex items-center gap-2 text-xs text-ink-400"><Loader2 size={13} className="animate-spin" /> {busy}</p>}
            </div>
          )}
          {clip.type === 'video' && (
            <div className="card space-y-3 p-3">
              <div className="flex items-center gap-2 text-sm font-medium text-ink-100"><ScanLine size={16} className="text-violet-clip" /> Scene detection</div>
              <button className="btn-secondary w-full" disabled={!!busy} onClick={() => run('scenes')}>{busy?.startsWith('Looking') ? <><Loader2 size={14} className="animate-spin" /> {busy}</> : 'Find scene cuts'}</button>
              {sc && (sc.times.length === 0 ? <p className="text-xs text-ink-400">No scene changes found.</p> : (
                <div className="space-y-2">
                  <p className="text-xs text-ink-300">Found {sc.times.length} cut{sc.times.length > 1 ? 's' : ''}: {sc.times.map((t) => formatTime(t)).join(', ')}</p>
                  <button className="btn-secondary w-full border-ember-500/60" onClick={() => {
                    let n = 0;
                    apply((p) => {
                      const fc = findClip(p, sc.clipId);
                      if (!fc || fc.clip.type !== 'video') return p;
                      const c = fc.clip;
                      const r = splitAtTimes(p, c.id, sc.times.map((t) => c.start + (t - c.in) / c.speed));
                      n = r.count; return r.project;
                    });
                    setCuts(null);
                    toast.success(`Split into ${n + 1} clips.`);
                  }}>Split at {sc.times.length} cut{sc.times.length > 1 ? 's' : ''}</button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <div className="rounded-lg border border-ink-800 p-3 text-xs text-ink-400">
        <div className="mb-1 font-medium text-ink-200">More on-device tools</div>
        AI background removal (MODNet) and Smart reframe are in the <strong className="text-ink-200">Edit</strong> tab on the right when a video clip is selected. Auto subtitles and speaker labels are in the <strong className="text-ink-200">Subtitles</strong> tab.
      </div>
    </div>
  );
}

function Hint({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="panel-title mb-3 text-sm font-semibold text-ink-100">{title}</h2>
      <p className="rounded-lg bg-ink-850 p-4 text-center text-xs text-ink-400">{text}</p>
    </div>
  );
}
