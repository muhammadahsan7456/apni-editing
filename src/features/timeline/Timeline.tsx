import { memo, useEffect, useMemo, useRef, type PointerEvent as RPointerEvent } from 'react';
import {
  Scissors, Trash2, Copy, ZoomIn, ZoomOut, Eye, EyeOff, Volume2, VolumeX, Plus, ChevronLeft, ChevronRight, Magnet, Type, Film, Music2, X, Lock, Unlock, Headphones,
} from 'lucide-react';
import type { Clip, MediaAsset, Project, Track } from '../../types/project';
import { useEditor, useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { clipDuration, clipEnd, moveClip, projectDuration, trimClip, addTrack, removeTrack, updateTrack, closeGaps } from '../../engine/timeline';
import { useEngine, usePlayback } from '../editor/context';
import { deleteSelected, duplicateSelected, moveSelected, splitAtPlayhead } from '../editor/actions';
import { formatTime } from '../../utils/format';

const HEADER_W = 156;
const ROW_H: Record<Track['type'], number> = { text: 34, video: 58, audio: 46 };
const SNAP_PX = 8;

export function Timeline() {
  const project = useProject();
  const pxPerSec = useEditor((s) => s.pxPerSec);
  const setZoom = useEditor((s) => s.setZoom);
  const selected = useEditor((s) => s.selectedClipId);
  const mode = useSettings((s) => s.mode);
  const engine = useEngine();
  const scroller = useRef<HTMLDivElement>(null);
  if (!project) return null;
  const duration = projectDuration(project);
  const width = Math.max(duration + 10, 30) * pxPerSec;

  const seekFromEvent = (e: RPointerEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    engine.seek(Math.max(0, (e.clientX - rect.left) / pxPerSec));
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-900 text-ink-200 select-none">
      <div className="flex items-center gap-1 border-b border-ink-800 px-2 py-1.5">
        <TB label="Split at playhead (S)" onClick={() => splitAtPlayhead(engine)}><Scissors size={16} /></TB>
        <TB label="Duplicate (Ctrl+D)" disabled={!selected} onClick={duplicateSelected}><Copy size={16} /></TB>
        <TB label="Delete (Del)" disabled={!selected} onClick={() => deleteSelected(false)}><Trash2 size={16} /></TB>
        <TB label="Move earlier" disabled={!selected} onClick={() => moveSelected(-1)}><ChevronLeft size={16} /></TB>
        <TB label="Move later" disabled={!selected} onClick={() => moveSelected(1)}><ChevronRight size={16} /></TB>
        <TB label="Close gaps on all tracks" onClick={() => useEditor.getState().apply((p) => p.tracks.reduce((acc, t) => (t.type === 'text' || t.locked || t.name === 'Overlay' ? acc : closeGaps(acc, t.id)), p))}><Magnet size={16} /></TB>
        <div className="mx-2 h-5 w-px bg-ink-700" />
        <PlayheadTime />
        <div className="ml-auto flex items-center gap-1">
          {mode === 'advanced' && (
            <>
              <TB label="Add video track" onClick={() => useEditor.getState().apply((p) => addTrack(p, 'video'))}><Plus size={12} /><Film size={14} /></TB>
              <TB label="Add audio track" onClick={() => useEditor.getState().apply((p) => addTrack(p, 'audio'))}><Plus size={12} /><Music2 size={14} /></TB>
              <TB label="Add text track" onClick={() => useEditor.getState().apply((p) => addTrack(p, 'text'))}><Plus size={12} /><Type size={14} /></TB>
              <div className="mx-2 h-5 w-px bg-ink-700" />
            </>
          )}
          <TB label="Zoom out (-)" onClick={() => setZoom(pxPerSec / 1.4)}><ZoomOut size={16} /></TB>
          <input aria-label="Timeline zoom" type="range" min={8} max={400} value={pxPerSec} onChange={(e) => setZoom(Number(e.target.value))} className="w-24" />
          <TB label="Zoom in (+)" onClick={() => setZoom(pxPerSec * 1.4)}><ZoomIn size={16} /></TB>
        </div>
      </div>
      <div ref={scroller} className="scrollbar-thin relative min-h-0 flex-1 overflow-auto" onPointerDown={(e) => { if (e.target === e.currentTarget) useEditor.getState().select(null); }}>
        <div className="relative" style={{ width: width + HEADER_W }}>
          {/* Ruler */}
          <div className="sticky top-0 z-20 flex h-7 border-b border-ink-800 bg-ink-900">
            <div className="sticky left-0 z-30 shrink-0 border-r border-ink-800 bg-ink-900" style={{ width: HEADER_W }} />
            <div className="relative cursor-pointer touch-none" style={{ width }}
              onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); seekFromEvent(e); }}
              onPointerMove={(e) => { if (e.buttons === 1) seekFromEvent(e); }}>
              <Ruler pxPerSec={pxPerSec} width={width} />
            </div>
          </div>
          {project.tracks.map((t) => (
            <TrackRow key={t.id} track={t} project={project} pxPerSec={pxPerSec} selected={selected} canRemove={mode === 'advanced' && project.tracks.filter((x) => x.type === t.type).length > 1} />
          ))}
          {project.tracks.every((t) => !t.clips.length) && (
            <p className="pointer-events-none absolute left-1/2 top-20 -translate-x-1/2 text-sm text-ink-500" style={{ marginLeft: HEADER_W / 2 }}>Import media and it will appear here.</p>
          )}
          <Playhead pxPerSec={pxPerSec} scroller={scroller} />
        </div>
      </div>
    </div>
  );
}

function TB({ label, children, onClick, disabled }: { label: string; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button data-tip={label} data-tip-pos="bottom" aria-label={label} disabled={disabled} onClick={onClick}
      className="inline-flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-md px-1.5 text-ink-300 transition-colors hover:bg-ink-800 hover:text-white disabled:opacity-30">
      {children}
    </button>
  );
}

function PlayheadTime() {
  const { time } = usePlayback();
  const fps = useProject()?.settings.fps ?? 30;
  return <span className="font-mono text-xs tabular-nums text-ink-300">{formatTime(time, true, fps)}</span>;
}

const Ruler = memo(function Ruler({ pxPerSec, width }: { pxPerSec: number; width: number }) {
  const step = pxPerSec >= 120 ? 0.5 : pxPerSec >= 50 ? 1 : pxPerSec >= 20 ? 5 : 10;
  const marks = [];
  for (let s = 0; s * pxPerSec < width; s += step) {
    const major = Math.abs(s % (step * 2)) < 1e-6 || step >= 5;
    marks.push(
      <div key={s} className="absolute bottom-0 border-l border-ink-600" style={{ left: s * pxPerSec, height: major ? 10 : 5 }}>
        {major && <span className="absolute -top-4 left-1 text-[10px] text-ink-500">{formatTime(s)}</span>}
      </div>,
    );
  }
  return <>{marks}</>;
});

function Playhead({ pxPerSec, scroller }: { pxPerSec: number; scroller: React.RefObject<HTMLDivElement | null> }) {
  const { time, playing } = usePlayback();
  const x = HEADER_W + time * pxPerSec;
  useEffect(() => {
    const el = scroller.current;
    if (playing && el && (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft + HEADER_W)) {
      el.scrollTo({ left: x - HEADER_W - 40 });
    }
  }, [x, playing, scroller]);
  return (
    <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-px bg-ember-500" style={{ left: x }}>
      <div className="absolute -left-[5px] top-0 h-3 w-[11px] rounded-b-sm bg-ember-500" />
    </div>
  );
}

function TrackRow({ track, project, pxPerSec, selected, canRemove }: { track: Track; project: Project; pxPerSec: number; selected: string | null; canRemove: boolean }) {
  const apply = useEditor((s) => s.apply);
  const h = ROW_H[track.type];
  const Icon = track.type === 'video' ? Film : track.type === 'audio' ? Music2 : Type;
  const assets = useMemo(() => new Map(project.assets.map((a) => [a.id, a])), [project.assets]);
  return (
    <div className="flex border-b border-ink-800/70" style={{ height: h + 8 }}>
      <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-ink-800 bg-ink-900 px-2 text-xs" style={{ width: HEADER_W }}>
        <Icon size={13} className="shrink-0 text-ink-400" />
        <span className="flex-1 truncate text-ink-300">{track.name}</span>
        <button aria-label={track.locked ? 'Unlock track' : 'Lock track'} aria-pressed={track.locked} title={track.locked ? 'Unlock' : 'Lock'} className="rounded p-1 hover:bg-ink-800" onClick={() => apply((p) => updateTrack(p, track.id, { locked: !track.locked }))}>
          {track.locked ? <Lock size={12} className="text-saffron-400" /> : <Unlock size={12} className="text-ink-500" />}
        </button>
        {track.type !== 'text' && (
          <button aria-label={track.solo ? 'Unsolo track' : 'Solo track'} aria-pressed={track.solo} title={track.solo ? 'Unsolo' : 'Solo (hear only this)'} className="rounded p-1 hover:bg-ink-800" onClick={() => apply((p) => updateTrack(p, track.id, { solo: !track.solo }))}>
            <Headphones size={12} className={track.solo ? 'text-lagoon-400' : 'text-ink-500'} />
          </button>
        )}
        {track.type !== 'text' && (
          <button aria-label={track.muted ? 'Unmute track' : 'Mute track'} title={track.muted ? 'Unmute' : 'Mute'} className="rounded p-1 hover:bg-ink-800" onClick={() => apply((p) => updateTrack(p, track.id, { muted: !track.muted }))}>
            {track.muted ? <VolumeX size={13} className="text-red-400" /> : <Volume2 size={13} />}
          </button>
        )}
        {track.type !== 'audio' && (
          <button aria-label={track.hidden ? 'Show track' : 'Hide track'} title={track.hidden ? 'Show' : 'Hide'} className="rounded p-1 hover:bg-ink-800" onClick={() => apply((p) => updateTrack(p, track.id, { hidden: !track.hidden }))}>
            {track.hidden ? <EyeOff size={13} className="text-red-400" /> : <Eye size={13} />}
          </button>
        )}
        {canRemove && <button aria-label="Remove track" title="Remove track" className="rounded p-1 hover:bg-ink-800" onClick={() => apply((p) => removeTrack(p, track.id))}><X size={13} /></button>}
      </div>
      <div className={`relative flex-1 ${track.hidden ? 'opacity-40' : ''} ${track.locked ? 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(255,255,255,0.025)_6px_12px)]' : ''}`} data-track-id={track.id} data-track-type={track.type}>
        {track.clips.map((c) => (
          <ClipView key={c.id} clip={c} asset={c.type !== 'text' ? assets.get(c.assetId) : undefined} pxPerSec={pxPerSec} height={h} selected={selected === c.id} locked={track.locked} />
        ))}
      </div>
    </div>
  );
}

function snapCandidates(p: Project, exclude: string, playhead: number) {
  const s = [0, playhead];
  for (const t of p.tracks) for (const c of t.clips) if (c.id !== exclude) s.push(c.start, clipEnd(c));
  return s;
}
function snap(t: number, cands: number[], pxPerSec: number) {
  let best = t, bestD = SNAP_PX / pxPerSec;
  for (const c of cands) { const d = Math.abs(c - t); if (d < bestD) { best = c; bestD = d; } }
  return best;
}

const ClipView = memo(function ClipView({ clip, asset, pxPerSec, height, selected, locked }: { clip: Clip; asset?: MediaAsset; pxPerSec: number; height: number; selected: boolean; locked: boolean }) {
  const engine = useEngine();
  const left = clip.start * pxPerSec;
  const w = Math.max(4, clipDuration(clip) * pxPerSec);

  const startDrag = (e: RPointerEvent<HTMLDivElement>, kind: 'move' | 'start' | 'end') => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const st = useEditor.getState();
    st.select(clip.id);
    if (locked) return; // locked tracks: select only
    const before = st.history!.present;
    const x0 = e.clientX;
    const cands = snapCandidates(before, clip.id, engine.currentTime);
    const dur = clipDuration(clip);
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / pxPerSec;
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      if (kind === 'move') {
        let ns = Math.max(0, clip.start + dx);
        const sStart = snap(ns, cands, pxPerSec);
        const sEnd = snap(ns + dur, cands, pxPerSec) - dur;
        ns = sStart !== ns ? sStart : sEnd !== ns ? sEnd : ns;
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-track-id]');
        const wantType = clip.type === 'image' ? 'video' : clip.type;
        const lockedTarget = under ? before.tracks.find((t) => t.id === under.dataset.trackId)?.locked : false;
        const toTrack = under && under.dataset.trackType === wantType && !lockedTarget ? under.dataset.trackId : undefined;
        useEditor.getState().apply(() => moveClip(before, clip.id, ns, toTrack), false);
      } else {
        const edgeT = (kind === 'start' ? clip.start : clipEnd(clip)) + dx;
        useEditor.getState().apply(() => trimClip(before, clip.id, kind, snap(edgeT, cands, pxPerSec), asset?.duration), false);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) useEditor.getState().commitFrom(before);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const color = clip.type === 'video' ? 'bg-violet-clip/85 border-violet-clip' : clip.type === 'image' ? 'bg-sky-600/80 border-sky-400' : clip.type === 'audio' ? 'bg-lagoon-500/70 border-lagoon-400' : 'bg-saffron-400/85 border-saffron-400';
  const label = clip.type === 'text' ? clip.text || 'Text' : asset?.name ?? 'Missing media';
  const speed = (clip.type === 'video' || clip.type === 'audio') && clip.speed !== 1 ? ` · ${clip.speed}x` : '';
  const dur = clipDuration(clip);
  const kfTimes = clip.type === 'audio' ? [] : [...new Set(Object.values(clip.keyframes ?? {}).flatMap((l) => (l ?? []).map((k) => k.t)))];
  const tIn = clip.type !== 'audio' ? clip.transitionIn : null;
  const tOut = clip.type !== 'audio' ? clip.transitionOut : null;

  return (
    <div
      role="button" tabIndex={0} aria-label={`${clip.type} clip ${label}`} aria-pressed={selected}
      onPointerDown={(e) => startDrag(e, 'move')}
      onKeyDown={(e) => { if (e.key === 'Enter') useEditor.getState().select(clip.id); }}
      className={`group absolute top-1 overflow-hidden rounded-md border text-[11px] text-white shadow-sm ${color} ${selected ? 'ring-2 ring-white' : ''} cursor-grab touch-none active:cursor-grabbing`}
      style={{ left, width: w, height }}
    >
      {(clip.type === 'video' || clip.type === 'image') && asset?.thumbnail && (
        <div className="absolute inset-0 opacity-50" style={{ backgroundImage: `url(${asset.thumbnail})`, backgroundSize: `auto ${height}px`, backgroundRepeat: clip.type === 'image' ? 'no-repeat' : 'repeat-x', backgroundPosition: 'left center' }} />
      )}
      {tIn && <div className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-black/55 to-transparent" style={{ width: Math.min(w, tIn.duration * pxPerSec) }} title={`${tIn.type} in`} />}
      {tOut && <div className="pointer-events-none absolute inset-y-0 right-0 bg-gradient-to-l from-black/55 to-transparent" style={{ width: Math.min(w, tOut.duration * pxPerSec) }} title={`${tOut.type} out`} />}
      {kfTimes.map((t) => t <= dur + 1e-6 && <span key={t} aria-hidden className="pointer-events-none absolute bottom-1 h-2 w-2 -translate-x-1/2 rotate-45 border border-ink-950 bg-ember-400" style={{ left: t * pxPerSec }} />)}
      {clip.type === 'audio' && asset?.waveform && <Waveform peaks={asset.waveform} clip={clip} duration={asset.duration} />}
      <span className="relative block truncate px-2 pt-1 font-medium drop-shadow">{label}{speed}</span>
      {(clip.type === 'video' || clip.type === 'audio') && clip.muted && <VolumeX size={12} className="absolute bottom-1 left-2" />}
      {!locked && <div onPointerDown={(e) => startDrag(e, 'start')} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-white/0 hover:bg-white/40" aria-hidden />}
      {!locked && <div onPointerDown={(e) => startDrag(e, 'end')} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-white/0 hover:bg-white/40" aria-hidden />}
    </div>
  );
});

function Waveform({ peaks, clip, duration }: { peaks: number[]; clip: Extract<Clip, { type: 'audio' }>; duration: number }) {
  const a = Math.floor((clip.in / duration) * peaks.length);
  const b = Math.max(a + 1, Math.ceil((clip.out / duration) * peaks.length));
  const slice = peaks.slice(a, b);
  const path = slice.map((p, i) => `M${i},${50 - p * 45}V${50 + p * 45}`).join('');
  return <svg className="absolute inset-0 h-full w-full opacity-60" viewBox={`0 0 ${slice.length} 100`} preserveAspectRatio="none" aria-hidden><path d={path} stroke="white" strokeWidth={0.6} vectorEffect="non-scaling-stroke" /></svg>;
}
