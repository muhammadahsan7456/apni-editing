import { useRef, useState } from 'react';
import { Film, Music2, Type, Palette, Wand2, Upload, Plus, Trash2, Loader2, Sparkles } from 'lucide-react';
import type { MediaAsset, Project, VideoClip, FilterPreset, TextClip } from '../../types/project';
import { useEditor, useProject } from '../../stores/editorStore';
import { addAssetClip, findClip, removeAsset, updateClip } from '../../engine/timeline';
import { buildFilter } from '../../engine/render';
import { ACCEPT } from '../../services/media';
import { deleteMedia } from '../../services/storage';
import { importIntoProject } from '../media/importMedia';
import { formatBytes, formatTime } from '../../utils/format';
import { toast } from '../../components/ui/toastStore';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ComingSoonBadge } from '../../components/ui/ComingSoon';
import { useEngine } from './context';
import { addText } from './actions';

type Tab = 'media' | 'audio' | 'text' | 'filters' | 'effects';
const TABS: { id: Tab; label: string; icon: typeof Film }[] = [
  { id: 'media', label: 'Media', icon: Film },
  { id: 'audio', label: 'Audio', icon: Music2 },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'filters', label: 'Filters', icon: Palette },
  { id: 'effects', label: 'Effects', icon: Wand2 },
];

export function LeftPanel() {
  const [tab, setTab] = useState<Tab>('media');
  return (
    <div className="flex h-full min-h-0">
      <nav className="flex w-16 shrink-0 flex-col gap-1 border-r border-ink-800 py-2" aria-label="Editor tools">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id}
            className={`mx-1.5 flex flex-col items-center gap-1 rounded-lg py-2 text-[10px] ${tab === id ? 'bg-ink-800 text-ember-400' : 'text-ink-400 hover:text-white'}`}>
            <Icon size={18} />{label}
          </button>
        ))}
      </nav>
      <div className="scrollbar-thin min-w-0 flex-1 overflow-y-auto p-3">
        {tab === 'media' && <MediaTab kind="video" />}
        {tab === 'audio' && <MediaTab kind="audio" />}
        {tab === 'text' && <TextTab />}
        {tab === 'filters' && <FiltersTab />}
        {tab === 'effects' && <EffectsTab />}
      </div>
    </div>
  );
}

function MediaTab({ kind }: { kind: 'video' | 'audio' }) {
  const project = useProject();
  const apply = useEditor((s) => s.apply);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<MediaAsset | null>(null);
  const [drag, setDrag] = useState(false);
  if (!project) return null;
  const assets = project.assets.filter((a) => a.kind === kind);

  const doImport = async (files: File[]) => {
    if (!files.length) return;
    const cur = useEditor.getState().history!.present;
    const r = await importIntoProject(cur, files, { addToTimeline: true, onStep: (n, i, t) => setBusy(`Importing ${i + 1}/${t}: ${n}`) });
    setBusy(null);
    if (r.added.length) {
      // merge only the new assets + clips into the latest state (user may have edited meanwhile)
      apply((p) => {
        let np: Project = { ...p, assets: [...p.assets, ...r.added], thumbnail: p.thumbnail ?? r.project.thumbnail };
        for (const a of r.added) np = addAssetClip(np, a).project;
        return np;
      });
      toast.success(`Imported ${r.added.length} file${r.added.length > 1 ? 's' : ''}`);
    }
    r.errors.forEach((e) => toast.error(e));
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); doImport(Array.from(e.dataTransfer.files)); }}
      className={`min-h-full rounded-lg ${drag ? 'outline-2 outline-dashed outline-ember-500' : ''}`}
    >
      <h2 className="mb-3 text-sm font-semibold text-ink-100">{kind === 'video' ? 'Media' : 'Audio & music'}</h2>
      <button disabled={!!busy} onClick={() => input.current?.click()}
        className="flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-ink-600 p-4 text-sm text-ink-300 hover:border-ember-500 hover:text-white disabled:opacity-60">
        {busy ? <Loader2 className="animate-spin" size={20} /> : <Upload size={20} />}
        <span className="text-center">{busy ?? (kind === 'video' ? 'Import video' : 'Import audio')}</span>
        {!busy && <span className="text-[11px] text-ink-500">or drop files here</span>}
      </button>
      <input ref={input} type="file" multiple hidden accept={kind === 'video' ? ACCEPT.split(',').filter((x) => /video|mp4|m4v|mov|webm|mkv/.test(x)).join(',') : ACCEPT.split(',').filter((x) => /audio|mp3|wav|ogg|oga|m4a|aac|flac/.test(x)).join(',')}
        onChange={(e) => { doImport(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <ul className="mt-3 space-y-2">
        {assets.map((a) => (
          <li key={a.id} className="group flex items-center gap-2 rounded-lg bg-ink-850 p-2">
            <div className="flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded bg-ink-950">
              {a.thumbnail ? <img src={a.thumbnail} alt="" className="h-full w-full object-cover" /> : <Music2 size={16} className="text-lagoon-400" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs text-ink-100" title={a.name}>{a.name}</p>
              <p className="text-[10px] text-ink-500">{formatTime(a.duration)} · {formatBytes(a.size)}{a.width ? ` · ${a.width}×${a.height}` : ''}</p>
            </div>
            <button title="Add to timeline" aria-label={`Add ${a.name} to timeline`} className="rounded p-1 text-ink-400 hover:bg-ink-700 hover:text-white" onClick={() => apply((p) => addAssetClip(p, a).project)}><Plus size={16} /></button>
            <button title="Remove from project" aria-label={`Remove ${a.name}`} className="rounded p-1 text-ink-500 hover:bg-ink-700 hover:text-red-400" onClick={() => setToDelete(a)}><Trash2 size={14} /></button>
          </li>
        ))}
      </ul>
      {!assets.length && !busy && <p className="mt-4 text-center text-xs text-ink-500">{kind === 'video' ? 'No videos yet.' : 'Add background music or a voice-over.'}</p>}
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} title="Remove media?" confirmLabel="Remove"
        message={`"${toDelete?.name}" and every clip that uses it will be removed from this project. Your original file is not affected.`}
        onConfirm={async () => { if (!toDelete) return; apply((p) => removeAsset(p, toDelete.id)); await deleteMedia(toDelete.id); }} />
    </div>
  );
}

const TEXT_PRESETS: { name: string; preset: Partial<TextClip> }[] = [
  { name: 'Title', preset: { text: 'Big Title', fontSize: 120, bold: true, y: 0.45, animation: 'pop', fontFamily: 'Impact' } },
  { name: 'Subtitle', preset: { text: 'Subtitle text', fontSize: 64, bold: false, y: 0.85, animation: 'fade', background: 'rgba(0,0,0,0.55)' } },
  { name: 'Caption', preset: { text: 'Caption goes here', fontSize: 58, bold: true, y: 0.75, animation: 'typewriter', color: '#ffe14d' } },
  { name: 'Lower third', preset: { text: 'Name Surname\nRole', fontSize: 54, bold: true, x: 0.06, y: 0.82, align: 'left', animation: 'slide-up', background: 'rgba(255,107,61,0.9)' } },
];

function TextTab() {
  const engine = useEngine();
  return (
    <div>
      <h2 className="mb-3 text-sm font-semibold text-ink-100">Text</h2>
      <p className="mb-3 text-xs text-ink-500">Added at the playhead. Edit the words and style on the right.</p>
      <div className="grid grid-cols-2 gap-2">
        {TEXT_PRESETS.map((t) => (
          <button key={t.name} onClick={() => addText(engine, t.preset)} className="flex h-20 flex-col items-center justify-center rounded-lg bg-ink-850 text-ink-100 hover:ring-1 hover:ring-ember-500">
            <span style={{ fontFamily: t.preset.fontFamily, fontWeight: t.preset.bold ? 700 : 400, color: t.preset.color }} className="text-base">{t.name}</span>
            <span className="text-[10px] text-ink-500">{t.preset.animation}</span>
          </button>
        ))}
      </div>
      <div className="mt-6 rounded-lg border border-ink-800 p-3 text-xs text-ink-400">
        <div className="mb-1 flex items-center gap-2 font-medium text-ink-200"><Sparkles size={14} className="text-saffron-400" /> Auto subtitles <ComingSoonBadge /></div>
        On-device speech-to-text is in development.
      </div>
    </div>
  );
}

function useSelectedVideo(): VideoClip | null {
  const project = useProject();
  const id = useEditor((s) => s.selectedClipId);
  if (!project || !id) return null;
  const f = findClip(project, id);
  return f?.clip.type === 'video' ? f.clip : null;
}

const FILTERS: FilterPreset[] = ['none', 'mono', 'sepia', 'warm', 'cool', 'vivid', 'fade'];

function FiltersTab() {
  const clip = useSelectedVideo();
  const project = useProject();
  const apply = useEditor((s) => s.apply);
  const thumb = clip ? project?.assets.find((a) => a.id === clip.assetId)?.thumbnail : undefined;
  if (!clip) return <Hint title="Filters" text="Select a video clip on the timeline to apply a look." />;
  return (
    <div>
      <h2 className="mb-3 text-sm font-semibold text-ink-100">Filters</h2>
      <div className="grid grid-cols-2 gap-2">
        {FILTERS.map((f) => (
          <button key={f} onClick={() => apply((p) => updateClip<VideoClip>(p, clip.id, { adjustments: { ...clip.adjustments, filter: f } }))}
            aria-pressed={clip.adjustments.filter === f}
            className={`overflow-hidden rounded-lg bg-ink-850 text-left ${clip.adjustments.filter === f ? 'ring-2 ring-ember-500' : ''}`}>
            <div className="aspect-video bg-ink-950">{thumb && <img src={thumb} alt="" className="h-full w-full object-cover" style={{ filter: buildFilter({ ...clip.adjustments, blur: 0, brightness: 0, contrast: 0, saturation: 0, exposure: 0, filter: f }) }} />}</div>
            <span className="block px-2 py-1 text-xs capitalize text-ink-200">{f === 'none' ? 'Original' : f}</span>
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
  if (!clip || clip.type === 'text') return <Hint title="Effects" text="Select a video or audio clip to add speed, fade and blur effects." />;
  const set = (patch: Partial<VideoClip>) => apply((p) => updateClip(p, clip.id, patch));
  const btn = (active: boolean) => `rounded-lg px-2 py-2 text-xs ${active ? 'bg-ember-500 text-ink-950' : 'bg-ink-850 text-ink-200 hover:bg-ink-800'}`;
  return (
    <div className="space-y-5">
      <h2 className="text-sm font-semibold text-ink-100">Effects</h2>
      <div>
        <p className="label">Speed</p>
        <div className="grid grid-cols-4 gap-1.5">{[0.25, 0.5, 1, 1.5, 2, 3, 4].map((s) => <button key={s} className={btn(clip.speed === s)} onClick={() => set({ speed: s })}>{s}x</button>)}</div>
      </div>
      <div>
        <p className="label">Fade</p>
        <div className="grid grid-cols-2 gap-1.5">
          <button className={btn(clip.fadeIn > 0)} onClick={() => set({ fadeIn: clip.fadeIn > 0 ? 0 : 1 })}>Fade in audio</button>
          <button className={btn(clip.fadeOut > 0)} onClick={() => set({ fadeOut: clip.fadeOut > 0 ? 0 : 1 })}>Fade out audio</button>
        </div>
      </div>
      {clip.type === 'video' && (
        <div>
          <p className="label">Blur</p>
          <div className="grid grid-cols-4 gap-1.5">{[0, 2, 6, 12].map((b) => <button key={b} className={btn(clip.adjustments.blur === b)} onClick={() => set({ adjustments: { ...clip.adjustments, blur: b } })}>{b === 0 ? 'Off' : `${b}px`}</button>)}</div>
        </div>
      )}
      <div className="rounded-lg border border-ink-800 p-3 text-xs text-ink-400">
        <div className="mb-1 flex items-center gap-2 font-medium text-ink-200">Transitions & keyframes <ComingSoonBadge label="Planned" /></div>
        Cross-dissolves and keyframe animation are on the roadmap.
      </div>
    </div>
  );
}

function Hint({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="mb-3 text-sm font-semibold text-ink-100">{title}</h2>
      <p className="rounded-lg bg-ink-850 p-4 text-center text-xs text-ink-400">{text}</p>
    </div>
  );
}
