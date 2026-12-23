import { memo, useEffect, useMemo, useRef, type PointerEvent as RPointerEvent } from 'react';
import {
  Scissors, Trash2, Copy, ZoomIn, ZoomOut, Eye, EyeOff, Volume2, VolumeX, Plus, ChevronLeft, ChevronRight, Magnet, Type, Film, Music2, X, Lock, Unlock, Headphones, ChevronUp, ChevronDown, ArrowLeftToLine, Captions, Maximize, MoveHorizontal, Link2, Unlink2, MoreVertical, Pencil,
} from 'lucide-react';
import { toast } from '../../components/ui/toastStore';
import type { Clip, MediaAsset, Project, Track } from '../../types/project';
import { useEditor, useProject } from '../../stores/editorStore';
import { useSettings } from '../../stores/settingsStore';
import { create } from 'zustand';
import { clipDuration, clipEnd, moveClip, moveClips, projectDuration, trimClip, rippleTrim, detachAudio, addTrack, removeTrack, updateTrack, closeGaps, moveTrack, resolveOverlap, updateClip } from '../../engine/timeline';
import { useEngine, usePlayback } from '../editor/context';
import { useMinWidth } from '../../hooks/useBreakpoint';
import { MenuPopup, type MenuEntry } from '../../components/ui/Menu';
import { deleteSelected, duplicateSelected, groupSelected, moveSelected, selectAll, splitAtPlayhead, ungroupSelected } from '../editor/actions';
import { formatTime } from '../../utils/format';

/** Track header width: narrower on phones so clips keep room. */
function useHeaderW() { return useMinWidth(768) ? 176 : 116; }

/** Time of the edge a drag is currently snapped to (drawn as a guide line). */
const useSnapGuide = create<{ t: number | null }>(() => ({ t: null }));
/** Open right-click / long-press menu for a clip. */
const useClipMenu = create<{ at: { x: number; y: number; id: string } | null }>(() => ({ at: null }));
/** Open track menu, and the track whose name is being edited. */
const useTrackMenu = create<{ at: { x: number; y: number; id: string } | null; renaming: string | null }>(() => ({ at: null, renaming: null }));
const ROW_H: Record<Track['type'], number> = { text: 34, video: 58, audio: 46 };
const SNAP_PX = 8;

export function Timeline() {
  const project = useProject();
  const pxPerSec = useEditor((s) => s.pxPerSec);
  const setZoom = useEditor((s) => s.setZoom);
  const selected = useEditor((s) => s.selectedClipId);
  const mode = useSettings((s) => s.mode);
  const selectedIds = useEditor((s) => s.selectedIds);
  const snapping = useEditor((s) => s.snapping);
  const setSnapping = useEditor((s) => s.setSnapping);
  const ripple = useEditor((s) => s.ripple);
  const setRipple = useEditor((s) => s.setRipple);
  const groupedSel = useEditor((s) => { const p = s.history?.present; return !!p && s.selectedIds.some((id) => p.tracks.some((t) => t.clips.some((c) => c.id === id && c.groupId))); });
  const engine = useEngine();
  const scroller = useRef<HTMLDivElement>(null);
  const selectedCount = selectedIds.length;
  const HEADER_W = useHeaderW();
  if (!project) return null;
  const duration = projectDuration(project);
  const width = Math.max(duration + 10, 30) * pxPerSec;

  const seekFromEvent = (e: RPointerEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    engine.seek(Math.max(0, (e.clientX - rect.left) / pxPerSec));
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-900 text-ink-200 select-none">
      <div className="scrollbar-none flex shrink-0 items-center gap-1 overflow-x-auto border-b border-ink-800 px-1.5 py-1 [&>*]:shrink-0">
        <TB label="Split at playhead (S)" onClick={() => splitAtPlayhead(engine)}><Scissors size={16} /></TB>
        <TB label="Duplicate (Ctrl+D)" disabled={!selected} onClick={duplicateSelected}><Copy size={16} /></TB>
        <TB label={ripple ? 'Ripple delete (Del)' : 'Delete (Del)'} disabled={!selected} onClick={() => deleteSelected(ripple)}><Trash2 size={16} /></TB>
        <TB label="Move earlier" disabled={!selected} onClick={() => moveSelected(-1)}><ChevronLeft size={16} /></TB>
        <TB label="Move later" disabled={!selected} onClick={() => moveSelected(1)}><ChevronRight size={16} /></TB>
        <TB label="Close gaps on all tracks" onClick={() => useEditor.getState().apply((p) => p.tracks.reduce((acc, t) => (t.type === 'text' || t.locked || t.name === 'Overlay' ? acc : closeGaps(acc, t.id)), p))}><ArrowLeftToLine size={16} /></TB>
        <div className="mx-1.5 h-5 w-px bg-ink-800" />
        <TB label="Snapping (N)" pressed={snapping} onClick={() => setSnapping(!snapping)}><Magnet size={16} /></TB>
        <TB label="Ripple editing (R)" pressed={ripple} onClick={() => setRipple(!ripple)}><MoveHorizontal size={16} /></TB>
        <TB label="Group clips (Ctrl+G)" disabled={selectedCount < 2} onClick={groupSelected}><Link2 size={16} /></TB>
        <TB label="Ungroup (Ctrl+Shift+G)" disabled={!groupedSel} onClick={ungroupSelected}><Unlink2 size={16} /></TB>
        <div className="mx-1.5 h-5 w-px bg-ink-800" />
        <PlayheadTime />
        {selectedCount > 1 && <span className="ml-2 rounded-full bg-ember-500/15 px-2 py-0.5 text-[11px] font-medium text-ember-300" aria-live="polite">{selectedCount} selected</span>}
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
          <TB label="Zoom to fit" onClick={() => { const w = (scroller.current?.clientWidth ?? 800) - HEADER_W - 40; setZoom(w / Math.max(1, duration)); scroller.current?.scrollTo({ left: 0 }); }}><Maximize size={15} /></TB>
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
            <TrackRow key={t.id} track={t} project={project} pxPerSec={pxPerSec} selectedIds={selectedIds} primary={selected} canRemove={mode === 'advanced' && t.role !== 'subtitles' && project.tracks.filter((x) => x.type === t.type).length > 1} />
          ))}
          {project.tracks.every((t) => !t.clips.length) && (
            <p className="pointer-events-none absolute left-1/2 top-20 -translate-x-1/2 text-sm text-ink-500" style={{ marginLeft: HEADER_W / 2 }}>Import media and it will appear here.</p>
          )}
          <SnapGuide pxPerSec={pxPerSec} />
          <ClipMenu />
          <TrackMenu />
          <Playhead pxPerSec={pxPerSec} scroller={scroller} />
        </div>
      </div>
    </div>
  );
}

function TB({ label, children, onClick, disabled, pressed }: { label: string; children: React.ReactNode; onClick: () => void; disabled?: boolean; pressed?: boolean }) {
  return (
    <button data-tip={label} data-tip-pos="bottom" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}
      className={`inline-flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-md px-1.5 transition-colors disabled:opacity-30 ${pressed ? 'bg-ember-500/15 text-ember-300' : 'text-ink-300 hover:bg-ink-800 hover:text-white'}`}>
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

function ClipMenu() {
  const at = useClipMenu((s) => s.at);
  const engine = useEngine();
  const close = () => useClipMenu.setState({ at: null });
  if (!at) return null;
  const st = useEditor.getState();
  const p = st.history?.present;
  const found = p?.tracks.flatMap((t) => t.clips.map((c) => ({ c, t }))).find((x) => x.c.id === at.id);
  if (!found) return null;
  const { c, t } = found;
  const n = st.selectedIds.length;
  const many = n > 1;
  const canMute = c.type === 'video' || c.type === 'audio';
  const items: MenuEntry[] = [
    { label: 'Split at playhead', shortcut: 'S', icon: <Scissors size={14} />, disabled: t.locked, onSelect: () => splitAtPlayhead(engine) },
    { label: many ? `Duplicate ${n} clips` : 'Duplicate', shortcut: 'Ctrl+D', icon: <Copy size={14} />, disabled: t.locked, onSelect: duplicateSelected },
    ...(canMute && !many ? [{ label: c.muted ? 'Unmute clip' : 'Mute clip', icon: c.muted ? <Volume2 size={14} /> : <VolumeX size={14} />, disabled: t.locked, onSelect: () => useEditor.getState().apply((pr) => updateClip(pr, c.id, { muted: !c.muted })) }] : []),
    ...(c.type === 'video' && !c.muted && !t.locked && useEditor.getState().history?.present.assets.find((x) => x.id === c.assetId)?.hasAudio
      ? [{ label: 'Detach audio', icon: <Music2 size={14} />, onSelect: () => {
        const st = useEditor.getState();
        let id: string | null = null;
        st.apply((pr) => { const r = detachAudio(pr, c.id); id = r.audioId; return r.project; });
        if (id) { st.select(id); toast.success('Audio detached to its own clip. The video clip is muted and both are grouped.'); }
      } } as MenuEntry] : []),
    ...(many ? [{ label: `Group ${n} clips`, shortcut: 'Ctrl+G', icon: <Link2 size={14} />, onSelect: groupSelected } as MenuEntry] : []),
    ...(c.groupId ? [{ label: 'Ungroup', shortcut: 'Ctrl+Shift+G', icon: <Unlink2 size={14} />, onSelect: ungroupSelected } as MenuEntry] : []),
    { label: 'Select all clips', shortcut: 'Ctrl+A', onSelect: selectAll },
    'separator',
    { label: many ? `Delete ${n} clips` : 'Delete', shortcut: 'Del', icon: <Trash2 size={14} />, danger: true, disabled: t.locked && !many, onSelect: () => deleteSelected(false) },
    { label: many ? `Ripple delete ${n} clips` : 'Ripple delete', shortcut: 'Shift+Del', danger: true, disabled: t.locked && !many, onSelect: () => deleteSelected(true) },
  ];
  return <MenuPopup x={at.x} y={at.y} items={items} label="Clip actions" onClose={close} />;
}

function TrackMenu() {
  const at = useTrackMenu((s) => s.at);
  const mode = useSettings((s) => s.mode);
  const close = () => useTrackMenu.setState({ at: null });
  if (!at) return null;
  const st = useEditor.getState();
  const p = st.history?.present;
  const t = p?.tracks.find((x) => x.id === at.id);
  if (!p || !t) return null;
  const idx = p.tracks.indexOf(t);
  const canUp = idx > 0 && p.tracks[idx - 1].type === t.type;
  const canDown = idx < p.tracks.length - 1 && p.tracks[idx + 1].type === t.type;
  const canRemove = t.role !== 'subtitles' && p.tracks.filter((x) => x.type === t.type).length > 1;
  const up = (patch: Parameters<typeof updateTrack>[2]) => st.apply((pr) => updateTrack(pr, t.id, patch));
  const items: MenuEntry[] = [
    { label: 'Rename track', icon: <Pencil size={14} />, onSelect: () => useTrackMenu.setState({ renaming: t.id }) },
    { label: t.locked ? 'Unlock track' : 'Lock track', icon: t.locked ? <Unlock size={14} /> : <Lock size={14} />, onSelect: () => up({ locked: !t.locked }) },
    ...(t.type !== 'audio' ? [{ label: t.hidden ? 'Show track' : 'Hide track', icon: t.hidden ? <Eye size={14} /> : <EyeOff size={14} />, onSelect: () => up({ hidden: !t.hidden }) } as MenuEntry] : []),
    ...(t.type !== 'text' ? [
      { label: t.muted ? 'Unmute track' : 'Mute track', icon: t.muted ? <Volume2 size={14} /> : <VolumeX size={14} />, onSelect: () => up({ muted: !t.muted }) } as MenuEntry,
      { label: t.solo ? 'Unsolo track' : 'Solo track', icon: <Headphones size={14} />, onSelect: () => up({ solo: !t.solo }) } as MenuEntry,
    ] : []),
    'separator',
    { label: 'Move track up', icon: <ChevronUp size={14} />, disabled: !canUp, onSelect: () => st.apply((pr) => moveTrack(pr, t.id, -1)) },
    { label: 'Move track down', icon: <ChevronDown size={14} />, disabled: !canDown, onSelect: () => st.apply((pr) => moveTrack(pr, t.id, 1)) },
    { label: 'Select clips on track', disabled: !t.clips.length, onSelect: () => st.selectMany(t.clips.map((c) => c.id)) },
    { label: 'Close gaps on track', icon: <ArrowLeftToLine size={14} />, disabled: t.locked || !t.clips.length, onSelect: () => st.apply((pr) => closeGaps(pr, t.id)) },
    ...(mode === 'advanced' ? ['separator' as const, { label: `Add ${t.type} track`, icon: <Plus size={14} />, onSelect: () => st.apply((pr) => addTrack(pr, t.type)) } as MenuEntry] : []),
    ...(canRemove ? ['separator' as const, { label: 'Remove track', icon: <X size={14} />, danger: true, onSelect: () => st.apply((pr) => removeTrack(pr, t.id)) } as MenuEntry] : []),
  ];
  return <MenuPopup x={at.x} y={at.y} items={items} label={`${t.name} track actions`} onClose={close} />;
}

function TrackName({ track }: { track: Track }) {
  const renaming = useTrackMenu((s) => s.renaming === track.id);
  const done = (v: string | null) => {
    useTrackMenu.setState({ renaming: null });
    const name = v?.trim();
    if (name && name !== track.name) useEditor.getState().apply((p) => updateTrack(p, track.id, { name: name.slice(0, 40) }));
  };
  if (renaming) return (
    <input autoFocus aria-label="Track name" defaultValue={track.name} maxLength={40}
      className="min-w-0 flex-1 rounded border border-ember-500 bg-ink-950 px-1 text-xs text-ink-100 outline-none"
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => done(e.currentTarget.value)}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') done(null); }} />
  );
  return <span className="min-w-0 flex-1 cursor-text truncate font-medium text-ink-200" title={`${track.name} (double-click to rename)`} onDoubleClick={() => useTrackMenu.setState({ renaming: track.id })}>{track.name}</span>;
}

function SnapGuide({ pxPerSec }: { pxPerSec: number }) {
  const t = useSnapGuide((s) => s.t);
  const HEADER_W = useHeaderW();
  if (t === null) return null;
  return <div className="pointer-events-none absolute bottom-0 top-7 z-20 w-px bg-saffron-400/90 shadow-[0_0_6px_rgba(255,181,71,0.8)]" style={{ left: HEADER_W + t * pxPerSec }} aria-hidden />;
}

function Playhead({ pxPerSec, scroller }: { pxPerSec: number; scroller: React.RefObject<HTMLDivElement | null> }) {
  const { time, playing } = usePlayback();
  const HEADER_W = useHeaderW();
  const x = HEADER_W + time * pxPerSec;
  useEffect(() => {
    const el = scroller.current;
    if (playing && el && (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft + HEADER_W)) {
      el.scrollTo({ left: x - HEADER_W - 40 });
    }
  }, [x, playing, scroller, HEADER_W]);
  return (
    <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-px bg-ember-500" style={{ left: x }}>
      <div className="absolute -left-[5px] top-0 h-3 w-[11px] rounded-b-sm bg-ember-500" />
    </div>
  );
}

function TrackRow({ track, project, pxPerSec, selectedIds, primary, canRemove }: { track: Track; project: Project; pxPerSec: number; selectedIds: string[]; primary: string | null; canRemove: boolean }) {
  const apply = useEditor((s) => s.apply);
  const h = ROW_H[track.type];
  const Icon = track.role === 'subtitles' ? Captions : track.type === 'video' ? Film : track.type === 'audio' ? Music2 : Type;
  const accent = track.role === 'subtitles' ? 'bg-ember-400' : track.type === 'video' ? (track.name === 'Overlay' ? 'bg-sky-400' : 'bg-violet-clip') : track.type === 'audio' ? 'bg-lagoon-400' : 'bg-saffron-400';
  const assets = useMemo(() => new Map(project.assets.map((a) => [a.id, a])), [project.assets]);
  const idx = project.tracks.indexOf(track);
  const canUp = idx > 0 && project.tracks[idx - 1].type === track.type;
  const canDown = idx < project.tracks.length - 1 && project.tracks[idx + 1].type === track.type;
  const ib = 'grid h-6 w-6 place-items-center rounded hover:bg-ink-800';
  const HEADER_W = useHeaderW();
  return (
    <div className="flex border-b border-ink-800/70" style={{ height: h + 8 }}>
      <div className="group/th sticky left-0 z-10 flex shrink-0 border-r border-ink-800 bg-ink-900 text-xs" style={{ width: HEADER_W }}
        onContextMenu={(e) => { if ((e.target as HTMLElement).closest('input')) return; e.preventDefault(); useTrackMenu.setState({ at: { x: e.clientX, y: e.clientY, id: track.id } }); }}>
        <span className={`h-full w-[3px] shrink-0 ${accent} opacity-80`} aria-hidden />
        <div className={`flex min-w-0 flex-1 ${h >= 46 ? 'flex-col justify-center gap-0.5' : 'items-center'} px-1.5`}>
          <div className="flex min-w-0 items-center gap-1.5">
            <Icon size={13} className="shrink-0 text-ink-400" />
            <TrackName track={track} />
            {(canUp || canDown) && (
              <span className="flex opacity-0 transition group-hover/th:opacity-100 focus-within:opacity-100">
                <button aria-label="Move track up" title="Move track up (draws on top)" disabled={!canUp} className="grid h-5 w-5 place-items-center rounded text-ink-400 hover:bg-ink-800 hover:text-white disabled:opacity-20" onClick={() => apply((p) => moveTrack(p, track.id, -1))}><ChevronUp size={12} /></button>
                <button aria-label="Move track down" title="Move track down" disabled={!canDown} className="grid h-5 w-5 place-items-center rounded text-ink-400 hover:bg-ink-800 hover:text-white disabled:opacity-20" onClick={() => apply((p) => moveTrack(p, track.id, 1))}><ChevronDown size={12} /></button>
              </span>
            )}
            <button aria-label={`Track options: ${track.name}`} title="Track options" className="grid h-6 w-6 shrink-0 place-items-center rounded text-ink-500 hover:bg-ink-800 hover:text-white"
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); useTrackMenu.setState({ at: { x: r.left, y: r.bottom + 2, id: track.id } }); }}><MoreVertical size={13} /></button>
          </div>
          <div className={`flex items-center ${h >= 46 ? '-ml-1' : ''}`}>
        <button aria-label={track.locked ? 'Unlock track' : 'Lock track'} aria-pressed={track.locked} title={track.locked ? 'Unlock' : 'Lock'} className={ib} onClick={() => apply((p) => updateTrack(p, track.id, { locked: !track.locked }))}>
          {track.locked ? <Lock size={12} className="text-saffron-400" /> : <Unlock size={12} className="text-ink-500" />}
        </button>
        {track.type !== 'text' && (
          <button aria-label={track.solo ? 'Unsolo track' : 'Solo track'} aria-pressed={track.solo} title={track.solo ? 'Unsolo' : 'Solo (hear only this)'} className={ib} onClick={() => apply((p) => updateTrack(p, track.id, { solo: !track.solo }))}>
            <Headphones size={12} className={track.solo ? 'text-lagoon-400' : 'text-ink-500'} />
          </button>
        )}
        {track.type !== 'text' && (
          <button aria-label={track.muted ? 'Unmute track' : 'Mute track'} title={track.muted ? 'Unmute' : 'Mute'} className={ib} onClick={() => apply((p) => updateTrack(p, track.id, { muted: !track.muted }))}>
            {track.muted ? <VolumeX size={13} className="text-red-400" /> : <Volume2 size={13} className="text-ink-400" />}
          </button>
        )}
        {track.type !== 'audio' && (
          <button aria-label={track.hidden ? 'Show track' : 'Hide track'} title={track.hidden ? 'Show' : 'Hide'} className={ib} onClick={() => apply((p) => updateTrack(p, track.id, { hidden: !track.hidden }))}>
            {track.hidden ? <EyeOff size={13} className="text-red-400" /> : <Eye size={13} className="text-ink-400" />}
          </button>
        )}
        {canRemove && <button aria-label="Remove track" title="Remove track" className={ib} onClick={() => apply((p) => removeTrack(p, track.id))}><X size={13} /></button>}
          </div>
        </div>
      </div>
      <div className={`relative flex-1 ${track.hidden ? 'opacity-40' : ''} ${track.locked ? 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(255,255,255,0.025)_6px_12px)]' : ''}`} data-track-id={track.id} data-track-type={track.type}>
        {track.clips.map((c) => (
          <ClipView key={c.id} clip={c} asset={c.type !== 'text' ? assets.get(c.assetId) : undefined} pxPerSec={pxPerSec} height={h} selected={selectedIds.includes(c.id)} primary={primary === c.id} locked={track.locked} />
        ))}
      </div>
    </div>
  );
}

function snapCandidates(p: Project, exclude: Set<string>, playhead: number) {
  const s = [0, playhead];
  for (const t of p.tracks) for (const c of t.clips) if (!exclude.has(c.id)) s.push(c.start, clipEnd(c));
  return s;
}
function snap(t: number, cands: number[], pxPerSec: number) {
  if (!useEditor.getState().snapping) return t;
  let best = t, bestD = SNAP_PX / pxPerSec;
  for (const c of cands) { const d = Math.abs(c - t); if (d < bestD) { best = c; bestD = d; } }
  return best;
}

const ClipView = memo(function ClipView({ clip, asset, pxPerSec, height, selected, primary, locked }: { clip: Clip; asset?: MediaAsset; pxPerSec: number; height: number; selected: boolean; primary: boolean; locked: boolean }) {
  const engine = useEngine();
  const left = clip.start * pxPerSec;
  const w = Math.max(4, clipDuration(clip) * pxPerSec);

  const startDrag = (e: RPointerEvent<HTMLDivElement>, kind: 'move' | 'start' | 'end') => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const st = useEditor.getState();
    if (kind === 'move' && (e.shiftKey || e.ctrlKey || e.metaKey)) { st.toggleSelect(clip.id); return; }
    const keep = kind === 'move' && st.selectedIds.length > 1 && st.selectedIds.includes(clip.id);
    if (keep) useEditor.setState({ selectedClipId: clip.id }); else st.select(clip.id);
    // a multi-selection (or a clip group) moves together
    const sel = useEditor.getState().selectedIds;
    const group = kind === 'move' && sel.length > 1 ? sel : null;
    if (locked) return; // locked tracks: select only
    const before = st.history!.present;
    const x0 = e.clientX;
    const cands = snapCandidates(before, new Set(group ?? [clip.id]), engine.currentTime);
    const dur = clipDuration(clip);
    const fps = before.settings.fps || 30;
    const toFrame = (t: number) => Math.round(t * fps) / fps; // frame-accurate positions
    let moved = false;
    const guide = (a: number, b: number) => useSnapGuide.setState({ t: Math.abs(a - b) > 1e-9 ? a : null });
    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / pxPerSec;
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      if (kind === 'move') {
        let ns = Math.max(0, clip.start + dx);
        const sStart = snap(ns, cands, pxPerSec);
        const sEnd = snap(ns + dur, cands, pxPerSec) - dur;
        if (sStart !== ns) { guide(sStart, ns); ns = sStart; } else if (sEnd !== ns) { guide(sEnd + dur, ns + dur); ns = sEnd; } else { useSnapGuide.setState({ t: null }); ns = toFrame(ns); }
        if (group) { useEditor.getState().apply(() => moveClips(before, group, ns - clip.start), false); return; }
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-track-id]');
        const wantType = clip.type === 'image' ? 'video' : clip.type;
        const lockedTarget = under ? before.tracks.find((t) => t.id === under.dataset.trackId)?.locked : false;
        const toTrack = under && under.dataset.trackType === wantType && !lockedTarget ? under.dataset.trackId : undefined;
        useEditor.getState().apply(() => moveClip(before, clip.id, ns, toTrack), false);
      } else {
        const edgeT = (kind === 'start' ? clip.start : clipEnd(clip)) + dx;
        let sn = snap(edgeT, cands, pxPerSec);
        guide(sn, edgeT);
        if (sn === edgeT) sn = toFrame(sn);
        const trim = useEditor.getState().ripple ? rippleTrim : trimClip;
        useEditor.getState().apply(() => trim(before, clip.id, kind, sn, asset?.duration), false);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      useSnapGuide.setState({ t: null });
      if (moved) {
        if (kind === 'move' && !group) useEditor.getState().apply((p) => resolveOverlap(p, clip.id), false);
        useEditor.getState().commitFrom(before);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const color = clip.type === 'video' ? 'bg-violet-clip/85 border-violet-clip' : clip.type === 'image' ? 'bg-sky-600/80 border-sky-400' : clip.type === 'audio' ? 'bg-lagoon-500/70 border-lagoon-400' : 'bg-saffron-400/85 border-saffron-400';
  const label = clip.type === 'text' ? clip.text || 'Text' : asset?.name ?? 'Missing media';
  const speed = (clip.type === 'video' || clip.type === 'audio') && clip.speed !== 1 ? ` · ${clip.speed}x` : '';
  const dur = clipDuration(clip);
  const kfTimes = [...new Set([...(clip.type === 'audio' ? [] : Object.values(clip.keyframes ?? {}).flatMap((l) => (l ?? []).map((k) => k.t))), ...((clip.type === 'audio' || clip.type === 'video') ? (clip.volumeKeys ?? []).map((k) => k.t) : [])])];
  const tIn = clip.type !== 'audio' ? clip.transitionIn : null;
  const tOut = clip.type !== 'audio' ? clip.transitionOut : null;

  return (
    <div
      role="button" tabIndex={0} aria-label={`${clip.type} clip ${label}`} aria-pressed={selected}
      onPointerDown={(e) => startDrag(e, 'move')}
      onKeyDown={(e) => { if (e.key === 'Enter') useEditor.getState().select(clip.id); if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); useEditor.getState().select(clip.id); useClipMenu.setState({ at: { x: r.left + 8, y: r.bottom, id: clip.id } }); } }}
      onContextMenu={(e) => {
        e.preventDefault();
        const st = useEditor.getState();
        if (!st.selectedIds.includes(clip.id)) st.select(clip.id);
        useClipMenu.setState({ at: { x: e.clientX, y: e.clientY, id: clip.id } });
      }}
      className={`group absolute top-1 overflow-hidden rounded-md border text-[11px] text-white shadow-sm ${color} ${primary ? 'ring-2 ring-white' : selected ? 'ring-2 ring-white/60 ring-offset-1 ring-offset-ink-900' : ''} cursor-grab touch-none active:cursor-grabbing`}
      style={{ left, width: w, height }}
    >
      {(clip.type === 'video' || clip.type === 'image') && asset?.thumbnail && (
        <div className="absolute inset-0 opacity-50" style={{ backgroundImage: `url(${asset.thumbnail})`, backgroundSize: `auto ${height}px`, backgroundRepeat: clip.type === 'image' ? 'no-repeat' : 'repeat-x', backgroundPosition: 'left center' }} />
      )}
      {tIn && <div className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-black/55 to-transparent" style={{ width: Math.min(w, tIn.duration * pxPerSec) }} title={`${tIn.type} in`} />}
      {tOut && <div className="pointer-events-none absolute inset-y-0 right-0 bg-gradient-to-l from-black/55 to-transparent" style={{ width: Math.min(w, tOut.duration * pxPerSec) }} title={`${tOut.type} out`} />}
      {kfTimes.map((t) => t <= dur + 1e-6 && <span key={t} aria-hidden className="pointer-events-none absolute bottom-1 h-2 w-2 -translate-x-1/2 rotate-45 border border-ink-950 bg-ember-400" style={{ left: t * pxPerSec }} />)}
      {clip.type === 'audio' && asset?.waveform && <Waveform peaks={asset.waveform} clip={clip} duration={asset.duration} />}
      {clip.groupId && <Link2 size={11} aria-label="Grouped" className="absolute right-1.5 top-1 z-[1] text-white/90" />}
      <span className="relative block truncate bg-gradient-to-b from-black/55 to-transparent px-2 pb-1 pt-0.5 font-medium [text-shadow:0_1px_2px_rgba(0,0,0,.8)]">{label}{speed}</span>
      {(clip.type === 'video' || clip.type === 'audio') && clip.muted && <VolumeX size={12} className="absolute bottom-1 left-2" />}
      {!locked && <div onPointerDown={(e) => startDrag(e, 'start')} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize pointer-coarse:w-4 bg-white/0 hover:bg-white/40" aria-hidden />}
      {!locked && <div onPointerDown={(e) => startDrag(e, 'end')} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize pointer-coarse:w-4 bg-white/0 hover:bg-white/40" aria-hidden />}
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
