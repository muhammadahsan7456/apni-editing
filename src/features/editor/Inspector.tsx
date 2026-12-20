import { useRef } from 'react';
import { RotateCw, FlipHorizontal, RotateCcw, VolumeX, Volume2 } from 'lucide-react';
import type { AudioClip, Clip, Project, TextClip, TextAnimation, VideoClip } from '../../types/project';
import { useEditor, useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { clipDuration, defaultAdjustments, defaultTransform, findClip, setSpeed, updateClip } from '../../engine/timeline';
import { Slider } from '../../components/ui/Slider';
import { sanitizeText, formatTime } from '../../utils/format';

/** Live edits (slider drags) update without undo steps; releasing creates ONE undo step. */
function useLive() {
  const before = useRef<Project | null>(null);
  const live = (fn: (p: Project) => Project) => {
    const st = useEditor.getState();
    if (!before.current) before.current = st.history!.present;
    st.apply(fn, false);
  };
  const commit = () => {
    if (before.current) useEditor.getState().commitFrom(before.current);
    before.current = null;
  };
  return { live, commit };
}

export function Inspector() {
  const project = useProject();
  const id = useEditor((s) => s.selectedClipId);
  const found = project && id ? findClip(project, id) : null;
  if (!project) return null;
  return (
    <div className="scrollbar-thin h-full overflow-y-auto p-4 text-ink-200">
      {!found ? <ProjectProps project={project} /> : <ClipProps clip={found.clip} project={project} />}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mb-5 space-y-3 border-b border-ink-800 pb-5 last:border-0"><h3 className="text-xs font-semibold uppercase tracking-wider text-ink-400">{title}</h3>{children}</section>;
}

function ProjectProps({ project }: { project: Project }) {
  const { live, commit } = useLive();
  return (
    <>
      <h2 className="mb-4 text-sm font-semibold text-ink-100">Project</h2>
      <Section title="Format">
        <p className="text-sm">{project.settings.width} × {project.settings.height} · {project.settings.fps} fps</p>
        <p className="text-xs text-ink-500">{project.assets.length} media files · {project.tracks.reduce((n, t) => n + t.clips.length, 0)} clips</p>
      </Section>
      <Section title="Background">
        <label className="flex items-center justify-between text-xs">Background colour
          <input type="color" value={project.settings.background} onChange={(e) => live((p) => ({ ...p, settings: { ...p.settings, background: e.target.value } }))} onBlur={commit} className="h-8 w-12 cursor-pointer rounded border-0 bg-transparent" />
        </label>
      </Section>
      <p className="rounded-lg bg-ink-850 p-3 text-xs text-ink-400">Select a clip on the timeline to edit it. Tip: press S to split at the playhead.</p>
    </>
  );
}

function ClipProps({ clip, project }: { clip: Clip; project: Project }) {
  const label = clip.type === 'text' ? 'Text' : clip.type === 'video' ? 'Video clip' : 'Audio clip';
  const asset = clip.type !== 'text' ? project.assets.find((a) => a.id === clip.assetId) : undefined;
  return (
    <>
      <h2 className="text-sm font-semibold text-ink-100">{label}</h2>
      <p className="mb-4 truncate text-xs text-ink-500">{asset?.name ?? ''} · {formatTime(clipDuration(clip), true, project.settings.fps)} long</p>
      {clip.type === 'text' && <TextProps clip={clip} />}
      {clip.type === 'video' && <VideoProps clip={clip} />}
      {clip.type !== 'text' && <AudioProps clip={clip} hasAudio={!!asset?.hasAudio} />}
    </>
  );
}

function VideoProps({ clip }: { clip: VideoClip }) {
  const { live, commit } = useLive();
  const mode = useSettings((s) => s.mode);
  const apply = useEditor((s) => s.apply);
  const adj = (patch: Partial<VideoClip['adjustments']>) => live((p) => updateClip<VideoClip>(p, clip.id, { adjustments: { ...clip.adjustments, ...patch } }));
  const tf = (patch: Partial<VideoClip['transform']>) => live((p) => updateClip<VideoClip>(p, clip.id, { transform: { ...clip.transform, ...patch } }));
  const crop = (patch: Partial<VideoClip['transform']['crop']>) => tf({ crop: { ...clip.transform.crop, ...patch } });
  const adv = mode === 'advanced';
  return (
    <>
      <Section title="Speed">
        <Slider label="Playback speed" value={clip.speed} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => live((p) => setSpeed(p, clip.id, v))} onCommit={commit} />
      </Section>
      <Section title="Transform">
        <Slider label="Scale" value={clip.transform.scale} min={0.1} max={4} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => tf({ scale: v })} onCommit={commit} />
        <Slider label="Position X" value={clip.transform.x} min={-2000} max={2000} onChange={(v) => tf({ x: v })} onCommit={commit} unit="px" />
        <Slider label="Position Y" value={clip.transform.y} min={-2000} max={2000} onChange={(v) => tf({ y: v })} onCommit={commit} unit="px" />
        <div className="flex gap-2">
          <IconBtn label="Rotate left" onClick={() => apply((p) => updateClip<VideoClip>(p, clip.id, { transform: { ...clip.transform, rotation: (((clip.transform.rotation + 270) % 360) as VideoClip['transform']['rotation']) } }))}><RotateCcw size={16} /></IconBtn>
          <IconBtn label="Rotate right" onClick={() => apply((p) => updateClip<VideoClip>(p, clip.id, { transform: { ...clip.transform, rotation: (((clip.transform.rotation + 90) % 360) as VideoClip['transform']['rotation']) } }))}><RotateCw size={16} /></IconBtn>
          <IconBtn label="Flip horizontally" active={clip.transform.flipH} onClick={() => apply((p) => updateClip<VideoClip>(p, clip.id, { transform: { ...clip.transform, flipH: !clip.transform.flipH } }))}><FlipHorizontal size={16} /></IconBtn>
          <button className="ml-auto text-xs text-ink-400 hover:text-white" onClick={() => apply((p) => updateClip<VideoClip>(p, clip.id, { transform: defaultTransform() }))}>Reset</button>
        </div>
      </Section>
      <Section title="Crop">
        <Slider label="Left" value={clip.transform.crop.left} min={0} max={0.45} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => crop({ left: v })} onCommit={commit} />
        <Slider label="Right" value={clip.transform.crop.right} min={0} max={0.45} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => crop({ right: v })} onCommit={commit} />
        {adv && <>
          <Slider label="Top" value={clip.transform.crop.top} min={0} max={0.45} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => crop({ top: v })} onCommit={commit} />
          <Slider label="Bottom" value={clip.transform.crop.bottom} min={0} max={0.45} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => crop({ bottom: v })} onCommit={commit} />
        </>}
      </Section>
      <Section title="Adjust">
        <Slider label="Brightness" value={clip.adjustments.brightness} min={-100} max={100} onChange={(v) => adj({ brightness: v })} onCommit={commit} />
        <Slider label="Contrast" value={clip.adjustments.contrast} min={-100} max={100} onChange={(v) => adj({ contrast: v })} onCommit={commit} />
        <Slider label="Saturation" value={clip.adjustments.saturation} min={-100} max={100} onChange={(v) => adj({ saturation: v })} onCommit={commit} />
        {adv && <>
          <Slider label="Exposure" value={clip.adjustments.exposure} min={-100} max={100} onChange={(v) => adj({ exposure: v })} onCommit={commit} />
          <Slider label="Blur" value={clip.adjustments.blur} min={0} max={20} step={0.5} unit="px" onChange={(v) => adj({ blur: v })} onCommit={commit} />
        </>}
        <button className="text-xs text-ink-400 hover:text-white" onClick={() => apply((p) => updateClip<VideoClip>(p, clip.id, { adjustments: { ...defaultAdjustments(), filter: clip.adjustments.filter } }))}>Reset adjustments</button>
      </Section>
    </>
  );
}

function AudioProps({ clip, hasAudio }: { clip: VideoClip | AudioClip; hasAudio: boolean }) {
  const { live, commit } = useLive();
  const apply = useEditor((s) => s.apply);
  const max = clipDuration(clip) / 2;
  if (clip.type === 'video' && !hasAudio) return <Section title="Audio"><p className="text-xs text-ink-500">This clip has no audio track.</p></Section>;
  return (
    <Section title="Audio">
      {clip.type === 'audio' && <Slider label="Speed" value={clip.speed} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => live((p) => setSpeed(p, clip.id, v))} onCommit={commit} />}
      <div className="flex items-end gap-2">
        <div className="flex-1"><Slider label="Volume" value={clip.volume} min={0} max={2} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => live((p) => updateClip(p, clip.id, { volume: v }))} onCommit={commit} /></div>
        <IconBtn label={clip.muted ? 'Unmute clip' : 'Mute clip'} active={clip.muted} onClick={() => apply((p) => updateClip(p, clip.id, { muted: !clip.muted }))}>{clip.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</IconBtn>
      </div>
      <Slider label="Fade in" value={Math.min(clip.fadeIn, max)} min={0} max={Math.max(0.1, Math.min(5, max))} step={0.1} unit="s" onChange={(v) => live((p) => updateClip(p, clip.id, { fadeIn: v }))} onCommit={commit} />
      <Slider label="Fade out" value={Math.min(clip.fadeOut, max)} min={0} max={Math.max(0.1, Math.min(5, max))} step={0.1} unit="s" onChange={(v) => live((p) => updateClip(p, clip.id, { fadeOut: v }))} onCommit={commit} />
    </Section>
  );
}

const FONTS = ['Arial', 'Segoe UI', 'Georgia', 'Impact', 'Trebuchet MS', 'Verdana', 'Courier New', 'Times New Roman'];
const ANIMS: TextAnimation[] = ['none', 'fade', 'slide-up', 'pop', 'typewriter'];

function TextProps({ clip }: { clip: TextClip }) {
  const { live, commit } = useLive();
  const set = (patch: Partial<TextClip>) => live((p) => updateClip<TextClip>(p, clip.id, patch));
  return (
    <>
      <Section title="Content">
        <textarea aria-label="Text" value={clip.text} maxLength={500} rows={3} onChange={(e) => set({ text: sanitizeText(e.target.value) })} onBlur={commit}
          className="w-full rounded-lg border border-ink-700 bg-ink-850 p-2 text-sm text-ink-100 outline-none focus:border-ember-500" />
        <Slider label="Duration" value={clip.duration} min={0.2} max={30} step={0.1} unit="s" onChange={(v) => set({ duration: v })} onCommit={commit} />
      </Section>
      <Section title="Style">
        <select aria-label="Font" className="w-full rounded-lg border border-ink-700 bg-ink-850 p-2 text-sm" value={clip.fontFamily} onChange={(e) => { set({ fontFamily: e.target.value }); commit(); }}>
          {FONTS.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
        </select>
        <Slider label="Size" value={clip.fontSize} min={16} max={240} onChange={(v) => set({ fontSize: v })} onCommit={commit} unit="px" />
        <div className="flex items-center gap-3 text-xs">
          <label className="flex items-center gap-2">Colour <input type="color" value={clip.color} onChange={(e) => set({ color: e.target.value })} onBlur={commit} className="h-7 w-10 rounded bg-transparent" /></label>
          <label className="flex items-center gap-2">Box
            <input type="checkbox" checked={!!clip.background} onChange={(e) => { set({ background: e.target.checked ? 'rgba(0,0,0,0.6)' : '' }); commit(); }} />
          </label>
          <label className="flex items-center gap-2">Bold <input type="checkbox" checked={clip.bold} onChange={(e) => { set({ bold: e.target.checked }); commit(); }} /></label>
        </div>
        <div className="flex gap-1" role="group" aria-label="Alignment">
          {(['left', 'center', 'right'] as const).map((a) => <button key={a} onClick={() => { set({ align: a }); commit(); }} aria-pressed={clip.align === a} className={`flex-1 rounded-md py-1 text-xs capitalize ${clip.align === a ? 'bg-ink-700 text-white' : 'bg-ink-850 text-ink-400'}`}>{a}</button>)}
        </div>
      </Section>
      <Section title="Position">
        <Slider label="Horizontal" value={clip.x} min={0} max={1} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ x: v })} onCommit={commit} />
        <Slider label="Vertical" value={clip.y} min={0} max={1} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ y: v })} onCommit={commit} />
      </Section>
      <Section title="Animation">
        <div className="grid grid-cols-3 gap-1">
          {ANIMS.map((a) => <button key={a} onClick={() => { set({ animation: a }); commit(); }} aria-pressed={clip.animation === a} className={`rounded-md py-1.5 text-xs capitalize ${clip.animation === a ? 'bg-ember-500 text-ink-950' : 'bg-ink-850 text-ink-300'}`}>{a.replace('-', ' ')}</button>)}
        </div>
      </Section>
    </>
  );
}

function IconBtn({ label, onClick, children, active = false }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return <button title={label} aria-label={label} aria-pressed={active} onClick={onClick} className={`rounded-lg p-2 ${active ? 'bg-ember-500 text-ink-950' : 'bg-ink-850 text-ink-200 hover:bg-ink-800'}`}>{children}</button>;
}
