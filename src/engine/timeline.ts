/**
 * Pure, UI-independent timeline operations. Every function returns a NEW project
 * (immutable updates) so undo/redo can keep snapshots cheaply.
 */
import type {
  Adjustments, AudioClip, Clip, Curves, ImageClip, MediaAsset, Project, TextClip, Track, TrackType, Transform, Transition, VideoClip,
} from '../types/project';
import { uid } from '../utils/id';
import { buildReframe, type ReframeSettings } from './reframe';
import { retimeKeyframes, retimeList, valueAt } from './animation';

export const MIN_CLIP = 0.1; // seconds

export const IMAGE_DEFAULT_DURATION = 5;

export const identityCurves = (): Curves => ({ master: [0.25, 0.5, 0.75], r: [0.25, 0.5, 0.75], g: [0.25, 0.5, 0.75], b: [0.25, 0.5, 0.75] });

export const defaultAdjustments = (): Adjustments => ({
  brightness: 0, contrast: 0, saturation: 0, exposure: 0, blur: 0, filter: 'none',
  temperature: 0, tint: 0, highlights: 0, shadows: 0, red: 0, green: 0, blue: 0,
  curves: identityCurves(), lutAssetId: null, lutIntensity: 1, vignette: 0, sharpen: 0,
  glow: 0, grayscale: 0, sepia: 0, hue: 0,
  whites: 0, blacks: 0, vibrance: 0,
  hsl: { h: [0, 0, 0, 0, 0, 0], s: [0, 0, 0, 0, 0, 0], l: [0, 0, 0, 0, 0, 0] },
  wheels: { shadows: [0, 0], midtones: [0, 0], highlights: [0, 0] },
});

export const defaultTransform = (): Transform => ({
  scale: 1, x: 0, y: 0, rotation: 0, angle: 0, opacity: 1, flipH: false, crop: { left: 0, top: 0, right: 0, bottom: 0 },
});

/** Clips whose length is a plain duration (no source media timing). */
export const isDurationClip = (c: Clip): c is TextClip | ImageClip => c.type === 'text' || c.type === 'image';

export function clipDuration(clip: Clip): number {
  if (clip.type === 'text' || clip.type === 'image') return clip.duration;
  return (clip.out - clip.in) / clip.speed;
}

export const clipEnd = (clip: Clip) => clip.start + clipDuration(clip);

export function projectDuration(p: Project): number {
  let d = 0;
  for (const t of p.tracks) for (const c of t.clips) d = Math.max(d, clipEnd(c));
  return d;
}

/** Convert a timeline time into the clip's source time (seconds). */
export function sourceTime(clip: VideoClip | AudioClip, t: number): number {
  return clip.in + (t - clip.start) * clip.speed;
}

export function isActiveAt(clip: Clip, t: number): boolean {
  return t >= clip.start && t < clipEnd(clip);
}

export function findClip(p: Project, clipId: string): { track: Track; clip: Clip } | null {
  for (const track of p.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}

const touch = (p: Project): Project => ({ ...p, updatedAt: Date.now() });

function mapClip(p: Project, clipId: string, fn: (c: Clip) => Clip): Project {
  return touch({
    ...p,
    tracks: p.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => (c.id === clipId ? fn(c) : c)),
    })),
  });
}

function sortClips(track: Track): Track {
  return { ...track, clips: [...track.clips].sort((a, b) => a.start - b.start) };
}

export function createTrack(type: TrackType, index: number): Track {
  const names = { video: 'Video', audio: 'Audio', text: 'Text' } as const;
  return { id: uid('trk'), type, name: `${names[type]} ${index}`, muted: false, hidden: false, locked: false, solo: false, clips: [] };
}

export function addTrack(p: Project, type: TrackType, position: 'top' | 'bottom' = 'bottom', name?: string): Project {
  const count = p.tracks.filter((t) => t.type === type).length + 1;
  const track = { ...createTrack(type, count), ...(name ? { name } : {}) };
  // keep order: text tracks on top, then video, then audio (stable sort keeps insertion order inside a group)
  const order: TrackType[] = ['text', 'video', 'audio'];
  const list = position === 'top' ? [track, ...p.tracks] : [...p.tracks, track];
  const tracks = list.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  return touch({ ...p, tracks });
}

/** The top-most video track named "Overlay", created above all other video tracks when missing. */
export function overlayTrack(p: Project): { project: Project; trackId: string } {
  const existing = p.tracks.find((t) => t.type === 'video' && t.name === 'Overlay');
  if (existing) return { project: p, trackId: existing.id };
  const np = addTrack(p, 'video', 'top', 'Overlay');
  return { project: np, trackId: np.tracks.find((t) => t.type === 'video' && t.name === 'Overlay')!.id };
}

/** Is the clip on a locked track? */
export function isClipLocked(p: Project, clipId: string): boolean {
  return !!findClip(p, clipId)?.track.locked;
}

export function removeTrack(p: Project, trackId: string): Project {
  return touch({ ...p, tracks: p.tracks.filter((t) => t.id !== trackId) });
}

export function updateTrack(p: Project, trackId: string, patch: Partial<Pick<Track, 'muted' | 'hidden' | 'name' | 'locked' | 'solo'>>): Project {
  return touch({ ...p, tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)) });
}

/** End time of the last clip on a track (used to append). */
export function trackEnd(track: Track): number {
  return track.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
}

function firstTrackOf(p: Project, type: TrackType): { p: Project; track: Track } {
  const existing = p.tracks.find((t) => t.type === type);
  if (existing) return { p, track: existing };
  const np = addTrack(p, type);
  return { p: np, track: np.tracks.find((t) => t.type === type)! };
}

export function addAssetClip(p: Project, asset: MediaAsset, opts: { trackId?: string; start?: number } = {}): { project: Project; clipId: string } {
  const type: TrackType = asset.kind === 'audio' ? 'audio' : 'video';
  let project = p;
  let track = opts.trackId ? p.tracks.find((t) => t.id === opts.trackId && t.type === type) : undefined;
  if (!track) ({ p: project, track } = firstTrackOf(p, type));
  const start = opts.start ?? trackEnd(track);
  const id = uid('clip');
  const visual = { keyframes: {}, transitionIn: null, transitionOut: null };
  let clip: Clip;
  if (asset.kind === 'image') {
    clip = { id, start, type: 'image', assetId: asset.id, duration: IMAGE_DEFAULT_DURATION, adjustments: defaultAdjustments(), transform: defaultTransform(), ...visual } satisfies ImageClip;
  } else {
    const base = { id, start, assetId: asset.id, in: 0, out: asset.duration, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, preservePitch: true };
    clip = type === 'video'
      ? ({ ...base, type: 'video', adjustments: defaultAdjustments(), transform: defaultTransform(), ...visual } satisfies VideoClip)
      : ({ ...base, type: 'audio' } satisfies AudioClip);
  }
  const tid = track.id;
  project = touch({
    ...project,
    tracks: project.tracks.map((t) => (t.id === tid ? sortClips({ ...t, clips: [...t.clips, clip] }) : t)),
  });
  return { project, clipId: id };
}

export const textDefaults = () => ({
  weight: 700, italic: false, outlineColor: '#000000', outlineWidth: 0, shadow: true, angle: 0, scale: 1, opacity: 1,
  keyframes: {}, transitionIn: null as Transition | null, transitionOut: null as Transition | null,
});

export function addTextClip(p: Project, start: number, text = 'Your text'): { project: Project; clipId: string } {
  const { p: project, track } = firstTrackOf(p, 'text');
  const id = uid('clip');
  const clip: TextClip = {
    id, type: 'text', start, duration: 3, text, fontFamily: 'Inter', fontSize: 72, color: '#ffffff',
    background: '', bold: true, align: 'center', x: 0.5, y: 0.82, animation: 'fade', ...textDefaults(),
  };
  return {
    project: touch({
      ...project,
      tracks: project.tracks.map((t) => (t.id === track.id ? sortClips({ ...t, clips: [...t.clips, clip] }) : t)),
    }),
    clipId: id,
  };
}

export function updateClip<T extends Clip>(p: Project, clipId: string, patch: Partial<T>): Project {
  return mapClip(p, clipId, (c) => ({ ...c, ...patch } as Clip));
}

/** Split the clip at timeline time t. Returns the project and the id of the new right-hand clip. */
export function splitClip(p: Project, clipId: string, t: number): { project: Project; newClipId: string | null } {
  const found = findClip(p, clipId);
  if (!found) return { project: p, newClipId: null };
  const { clip, track } = found;
  const start = clip.start;
  const end = clipEnd(clip);
  if (t <= start + MIN_CLIP || t >= end - MIN_CLIP) return { project: p, newClipId: null };
  const newId = uid('clip');
  let left: Clip;
  let right: Clip;
  const at = t - start;
  if (clip.type === 'text' || clip.type === 'image') {
    left = { ...clip, duration: at, transitionOut: null, keyframes: retimeKeyframes(clip.keyframes, 0, at) };
    right = { ...clip, id: newId, start: t, duration: end - t, transitionIn: null, keyframes: retimeKeyframes(clip.keyframes, at, end - t) };
  } else {
    const cut = sourceTime(clip, t);
    left = { ...clip, out: cut, fadeOut: 0, volumeKeys: retimeList(clip.volumeKeys, 0, at) };
    right = { ...clip, id: newId, start: t, in: cut, fadeIn: 0, volumeKeys: retimeList(clip.volumeKeys, at, end - t) };
    if (clip.type === 'video') {
      left = { ...(left as VideoClip), transitionOut: null, keyframes: retimeKeyframes(clip.keyframes, 0, at) };
      right = { ...(right as VideoClip), transitionIn: null, keyframes: retimeKeyframes(clip.keyframes, at, end - t) };
    }
  }
  const project = touch({
    ...p,
    tracks: p.tracks.map((tr) =>
      tr.id === track.id
        ? sortClips({ ...tr, clips: tr.clips.flatMap((c) => (c.id === clipId ? [left, right] : [c])) })
        : tr,
    ),
  });
  return { project, newClipId: newId };
}

export function deleteClip(p: Project, clipId: string, ripple = false): Project {
  const found = findClip(p, clipId);
  if (!found) return p;
  const dur = clipDuration(found.clip);
  const removedStart = found.clip.start;
  return touch({
    ...p,
    tracks: p.tracks.map((t) => {
      if (t.id !== found.track.id) return t;
      const clips = t.clips.filter((c) => c.id !== clipId)
        .map((c) => (ripple && c.start >= removedStart ? { ...c, start: Math.max(0, c.start - dur) } : c));
      return { ...t, clips };
    }),
  });
}

export function duplicateClip(p: Project, clipId: string): { project: Project; newClipId: string | null } {
  const found = findClip(p, clipId);
  if (!found) return { project: p, newClipId: null };
  const newId = uid('clip');
  const copy = { ...structuredClone(found.clip), id: newId, start: trackEnd(found.track) } as Clip;
  return {
    project: touch({
      ...p,
      tracks: p.tracks.map((t) => (t.id === found.track.id ? sortClips({ ...t, clips: [...t.clips, copy] }) : t)),
    }),
    newClipId: newId,
  };
}

/** Move a clip to a new start time (and optionally another track of the same type). */
export function moveClip(p: Project, clipId: string, start: number, toTrackId?: string): Project {
  const found = findClip(p, clipId);
  if (!found) return p;
  const target = toTrackId ? p.tracks.find((t) => t.id === toTrackId) : found.track;
  if (!target || target.type !== found.track.type) return p;
  const moved = { ...found.clip, start: Math.max(0, start) } as Clip;
  return touch({
    ...p,
    tracks: p.tracks.map((t) => {
      let clips = t.clips.filter((c) => c.id !== clipId);
      if (t.id === target.id) clips = [...clips, moved];
      return t.id === target.id || t.id === found.track.id ? sortClips({ ...t, clips }) : t;
    }),
  });
}

/**
 * Trim a clip edge. `edge='start'` moves the left edge to timeline time t (adjusting the in-point),
 * `edge='end'` moves the right edge. Clamped to source media bounds and a minimum length.
 */
export function trimClip(p: Project, clipId: string, edge: 'start' | 'end', t: number, assetDuration?: number): Project {
  return mapClip(p, clipId, (c) => {
    const end = clipEnd(c);
    if (c.type === 'text' || c.type === 'image') {
      if (edge === 'start') {
        const ns = Math.min(Math.max(0, t), end - MIN_CLIP);
        return { ...c, start: ns, duration: end - ns, keyframes: retimeKeyframes(c.keyframes, ns - c.start, end - ns) };
      }
      const nd = Math.max(MIN_CLIP, t - c.start);
      return { ...c, duration: nd, keyframes: retimeKeyframes(c.keyframes, 0, nd) };
    }
    const maxOut = assetDuration ?? c.out;
    if (edge === 'start') {
      // new in-point; cannot go below 0 or past out-MIN
      let newIn = c.in + (t - c.start) * c.speed;
      newIn = Math.min(Math.max(0, newIn), c.out - MIN_CLIP * c.speed);
      const ns = c.start + (newIn - c.in) / c.speed;
      if (ns < 0) return c;
      const d = ns - c.start;
      const vk = c.volumeKeys && (d > 0 ? retimeList(c.volumeKeys, d, end - ns) : c.volumeKeys.map((k) => ({ ...k, t: k.t - d })));
      const moved = { ...c, in: newIn, start: ns, volumeKeys: vk };
      return c.type === 'video' ? { ...moved, keyframes: retimeKeyframes(c.keyframes, ns - c.start, end - ns) } as VideoClip : moved;
    }
    let newOut = c.in + (t - c.start) * c.speed;
    newOut = Math.max(c.in + MIN_CLIP * c.speed, Math.min(maxOut, newOut));
    return { ...c, out: newOut };
  });
}

/** Change speed while keeping the start fixed. */
export function setSpeed(p: Project, clipId: string, speed: number): Project {
  const s = Math.min(4, Math.max(0.25, speed));
  return mapClip(p, clipId, (c) => (c.type === 'text' || c.type === 'image' ? c : { ...c, speed: s }));
}

/** Reorder a clip within its track: place it before/after neighbours and close gaps (magnetic). */
export function reorderClip(p: Project, clipId: string, direction: -1 | 1): Project {
  const found = findClip(p, clipId);
  if (!found) return p;
  const clips = [...found.track.clips].sort((a, b) => a.start - b.start);
  const i = clips.findIndex((c) => c.id === clipId);
  const j = i + direction;
  if (j < 0 || j >= clips.length) return p;
  [clips[i], clips[j]] = [clips[j], clips[i]];
  // re-pack the two swapped clips starting at the earlier start
  const base = Math.min(clips[Math.min(i, j)].start, clips[Math.max(i, j)].start);
  const a = clips[Math.min(i, j)];
  const b = clips[Math.max(i, j)];
  const na = { ...a, start: base } as Clip;
  const nb = { ...b, start: base + clipDuration(a) } as Clip;
  const map = new Map([[na.id, na], [nb.id, nb]]);
  return touch({
    ...p,
    tracks: p.tracks.map((t) => (t.id === found.track.id ? sortClips({ ...t, clips: t.clips.map((c) => map.get(c.id) ?? c) }) : t)),
  });
}

/** Remove gaps between clips on a track. */
export function closeGaps(p: Project, trackId: string): Project {
  return touch({
    ...p,
    tracks: p.tracks.map((t) => {
      if (t.id !== trackId) return t;
      let cursor = 0;
      const clips = [...t.clips].sort((a, b) => a.start - b.start).map((c) => {
        const nc = { ...c, start: cursor } as Clip;
        cursor += clipDuration(c);
        return nc;
      });
      return { ...t, clips };
    }),
  });
}

/** Gain multiplier for a clip at timeline time t, including fades. */
export function clipGainAt(c: VideoClip | AudioClip, t: number): number {
  if (c.muted) return 0;
  const local = t - c.start;
  const d = clipDuration(c);
  let g = c.volumeKeys?.length ? valueAt(c.volumeKeys, local, c.volume) : c.volume;
  if (c.fadeIn > 0 && local < c.fadeIn) g *= Math.max(0, local / c.fadeIn);
  if (c.fadeOut > 0 && local > d - c.fadeOut) g *= Math.max(0, (d - local) / c.fadeOut);
  return g;
}

/** Remove an asset and every clip that uses it. */
export function removeAsset(p: Project, assetId: string): Project {
  return touch({
    ...p,
    assets: p.assets.filter((a) => a.id !== assetId),
    tracks: p.tracks.map((t) => ({
      ...t,
      clips: t.clips
        .filter((c) => c.type === 'text' || c.assetId !== assetId)
        // clips that used this file as a LUT lose the LUT, not the clip
        .map((c) => ((c.type === 'video' || c.type === 'image') && c.adjustments.lutAssetId === assetId ? { ...c, adjustments: { ...c.adjustments, lutAssetId: null } } : c))
        // a reversed clip whose original file was removed can no longer play forward
        .map((c) => (c.type === 'video' && c.reversed?.assetId === assetId ? { ...c, reversed: null } : c))
        // removing a matte file switches background removal off for its clip
        .map((c) => (c.type === 'video' && c.bgRemoval?.matteAssetId === assetId ? { ...c, bgRemoval: null } : c)),
    })),
  });
}

/**
 * Switch a video clip to its reversed copy (`asset`, made from the clip's whole in..out range).
 * Timeline position, duration, speed, effects and keyframes stay; the original range is kept
 * so the clip can play forward again.
 */
export function applyReverse(p: Project, clipId: string, asset: MediaAsset): Project {
  const c = findClip(p, clipId)?.clip;
  if (!c || c.type !== 'video') return p;
  const withAsset = p.assets.some((a) => a.id === asset.id) ? p : { ...p, assets: [...p.assets, asset] };
  return updateClip<VideoClip>(withAsset, clipId, {
    assetId: asset.id, in: 0, out: Math.min(asset.duration, c.out - c.in),
    reversed: { assetId: c.assetId, in: c.in, out: c.out },
    // a background-removal matte belongs to the forward picture
    bgRemoval: null,
  });
}

/** Play a reversed clip forward again: back to the original file, keeping any trim made since. */
export function playForward(p: Project, clipId: string): Project {
  const c = findClip(p, clipId)?.clip;
  if (!c || c.type !== 'video' || !c.reversed) return p;
  const o = c.reversed;
  const copyDur = p.assets.find((a) => a.id === c.assetId)?.duration || (o.out - o.in);
  const k = (o.out - o.in) / Math.max(1e-6, copyDur);
  // reversed-copy time r maps to original time o.out - r * k
  const inN = Math.max(o.in, o.out - c.out * k), outN = Math.min(o.out, o.out - c.in * k);
  return updateClip<VideoClip>(p, clipId, { assetId: o.assetId, in: inN, out: Math.max(inN + 0.05, outN), reversed: null });
}

/** Tracks whose sound is heard, honouring mute and solo (if any audio-bearing track is soloed, only soloed tracks play). */
export function audibleTrackIds(p: Project): Set<string> {
  const bearing = p.tracks.filter((t) => t.type !== 'text');
  const anySolo = bearing.some((t) => t.solo);
  return new Set(bearing.filter((t) => !t.muted && (!anySolo || t.solo) && !(t.type === 'video' && t.hidden)).map((t) => t.id));
}

/**
 * Cross-dissolve a clip with the clip right before it on the same track: the clip (and everything after
 * it on that track) moves left by `d` so the two overlap, the clip fades in over the previous one and
 * their audio cross-fades. Returns null when it is not possible (no neighbour, clips too short).
 */
export function addCrossDissolve(p: Project, clipId: string, d: number): Project | null {
  const found = findClip(p, clipId);
  if (!found || (found.clip.type !== 'video' && found.clip.type !== 'image')) return null;
  const clips = [...found.track.clips].sort((a, b) => a.start - b.start);
  const i = clips.findIndex((c) => c.id === clipId);
  const prev = clips[i - 1];
  if (!prev || (prev.type !== 'video' && prev.type !== 'image')) return null;
  const cur = found.clip;
  const gapToPrev = cur.start - clipEnd(prev);
  if (gapToPrev > 0.05 || clipDuration(prev) <= d + MIN_CLIP || clipDuration(cur) <= d + MIN_CLIP) return null;
  const shift = d + Math.min(0, gapToPrev); // already-overlapping clips need less shift
  const later = new Set(clips.slice(i).map((c) => c.id));
  return touch({
    ...p,
    tracks: p.tracks.map((t) => (t.id !== found.track.id ? t : sortClips({
      ...t,
      clips: t.clips.map((c) => {
        if (c.id === prev.id && c.type === 'video') return { ...c, fadeOut: Math.max(c.fadeOut, d) };
        if (!later.has(c.id)) return c;
        let n = { ...c, start: Math.max(0, c.start - shift) } as Clip;
        if (c.id === clipId) {
          n = { ...(n as VideoClip | ImageClip), transitionIn: { type: 'dissolve', duration: d } };
          if (n.type === 'video') n = { ...n, fadeIn: Math.max(n.fadeIn, d) };
        }
        return n;
      }),
    }))),
  });
}

/**
 * Remove source-time ranges (e.g. detected silences) from a video/audio clip. The kept parts are
 * packed back-to-back from the clip's start and later clips on the same track move left by the
 * removed time (ripple), so everything after stays in sync.
 */
export function removeSourceRanges(p: Project, clipId: string, ranges: [number, number][]): { project: Project; removed: number; pieces: number } {
  const found = findClip(p, clipId);
  if (!found || (found.clip.type !== 'video' && found.clip.type !== 'audio')) return { project: p, removed: 0, pieces: 0 };
  const c = found.clip;
  const cut = ranges.map(([a, b]) => [Math.max(c.in, a), Math.min(c.out, b)] as [number, number]).filter(([a, b]) => b - a > 0.01).sort((x, y) => x[0] - y[0]);
  if (!cut.length) return { project: p, removed: 0, pieces: 1 };
  const keep: [number, number][] = [];
  let cur = c.in;
  for (const [a, b] of cut) { if (a - cur >= MIN_CLIP) keep.push([cur, a]); cur = Math.max(cur, b); }
  if (c.out - cur >= MIN_CLIP) keep.push([cur, c.out]);
  if (!keep.length) return { project: p, removed: 0, pieces: 0 };
  let t = c.start;
  const pieces: Clip[] = keep.map(([a, b], i) => {
    const piece = { ...c, id: i === 0 ? c.id : uid('clip'), start: t, in: a, out: b, fadeIn: i === 0 ? c.fadeIn : 0, fadeOut: i === keep.length - 1 ? c.fadeOut : 0 } as Clip;
    t += (b - a) / c.speed;
    return piece;
  });
  const removed = clipDuration(c) - (t - c.start);
  const oldEnd = clipEnd(c);
  return {
    removed,
    pieces: pieces.length,
    project: touch({
      ...p,
      tracks: p.tracks.map((tr) => (tr.id !== found.track.id ? tr : sortClips({
        ...tr,
        clips: tr.clips.flatMap((x) => (x.id === clipId ? pieces : [x.start >= oldEnd - 1e-6 ? { ...x, start: Math.max(0, x.start - removed) } as Clip : x])),
      }))),
    }),
  };
}

/** Split a clip at several timeline times (e.g. detected scene cuts). */
export function splitAtTimes(p: Project, clipId: string, times: number[]): { project: Project; count: number } {
  let project = p;
  let target = clipId;
  let count = 0;
  for (const t of [...times].sort((a, b) => a - b)) {
    const r = splitClip(project, target, t);
    if (r.newClipId) { project = r.project; target = r.newClipId; count++; }
  }
  return { project, count };
}

/**
 * Put a newly imported asset on the timeline. Video and audio append to their main track.
 * Images append to the main video track when it is empty (photo slideshow); otherwise they go on
 * the Overlay track at `at` (the playhead) so they sit on top of the video.
 */
export function placeAsset(p: Project, a: MediaAsset, at = 0): Project {
  if (a.kind !== 'image') return addAssetClip(p, a).project;
  const main = p.tracks.find((t) => t.type === 'video' && t.name !== 'Overlay');
  if (!main || main.clips.length === 0 || main.clips.every((c) => c.type === 'image')) return addAssetClip(p, a).project;
  const o = overlayTrack(p);
  return addAssetClip(o.project, a, { trackId: o.trackId, start: at }).project;
}

/** Move several clips by the same time offset (each stays on its own track). Locked clips are skipped. */
export function moveClips(p: Project, ids: string[], delta: number): Project {
  const set = new Set(ids.filter((id) => !isClipLocked(p, id)));
  if (!set.size || delta === 0) return p;
  let minStart = Infinity;
  for (const t of p.tracks) for (const c of t.clips) if (set.has(c.id)) minStart = Math.min(minStart, c.start);
  const d = Math.max(delta, -minStart);
  if (Math.abs(d) < 1e-9) return p;
  return touch({ ...p, tracks: p.tracks.map((t) => (t.clips.some((c) => set.has(c.id)) ? sortClips({ ...t, clips: t.clips.map((c) => (set.has(c.id) ? { ...c, start: c.start + d } : c)) }) : t)) });
}

/** Delete several clips (locked ones are kept). */
export function deleteClips(p: Project, ids: string[]): Project {
  const set = new Set(ids.filter((id) => !isClipLocked(p, id)));
  if (!set.size) return p;
  return touch({ ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => !set.has(c.id)) })) });
}

/**
 * Overlap management after a move: when the clip covers more than half of a neighbour on its
 * track (or a neighbour covers more than half of it), it is moved to the nearest free gap that fits.
 * Small overlaps are kept on purpose (cross dissolves overlap clips).
 */
export function resolveOverlap(p: Project, clipId: string): Project {
  const f = findClip(p, clipId);
  if (!f) return p;
  const c = f.clip, d = clipDuration(c);
  const others = f.track.clips.filter((x) => x.id !== clipId).sort((a, b) => a.start - b.start);
  const heavy = others.some((o) => {
    const ov = Math.min(clipEnd(o), c.start + d) - Math.max(o.start, c.start);
    return ov > 0 && ov > 0.5 * Math.min(d, clipDuration(o));
  });
  if (!heavy) return p;
  // free gaps on the track
  const gaps: [number, number][] = [];
  let cursor = 0;
  for (const o of others) { if (o.start > cursor) gaps.push([cursor, o.start]); cursor = Math.max(cursor, clipEnd(o)); }
  gaps.push([cursor, Infinity]);
  let best = cursor, bestD = Infinity;
  for (const [a, b] of gaps) {
    if (b - a < d - 1e-6) continue;
    const s = Math.min(Math.max(c.start, a), b - d);
    const dist = Math.abs(s - c.start);
    if (dist < bestD) { bestD = dist; best = s; }
  }
  return moveClip(p, clipId, best);
}

/** Move a track up or down among tracks of the same type (types stay grouped: text, video, audio). */
export function moveTrack(p: Project, trackId: string, dir: -1 | 1): Project {
  const i = p.tracks.findIndex((t) => t.id === trackId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= p.tracks.length || p.tracks[j].type !== p.tracks[i].type) return p;
  const tracks = [...p.tracks];
  [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
  return touch({ ...p, tracks });
}


/** Ids of every clip in the same group as `clipId` (just the clip itself when it is not grouped). */
export function groupMembers(p: Project, clipId: string): string[] {
  const f = findClip(p, clipId);
  const g = f?.clip.groupId;
  if (!f || !g) return f ? [clipId] : [];
  return p.tracks.flatMap((t) => t.clips.filter((c) => c.groupId === g).map((c) => c.id));
}

/** Expand a selection so whole groups are included. */
export function expandGroups(p: Project, ids: string[]): string[] {
  const out = new Set<string>();
  for (const id of ids) for (const m of groupMembers(p, id)) out.add(m);
  return [...out];
}

/** Put two or more clips (not on locked tracks) into one new group. Returns the project unchanged when fewer than two qualify. */
export function groupClips(p: Project, ids: string[]): Project {
  const set = new Set(expandGroups(p, ids).filter((id) => !isClipLocked(p, id)));
  if (set.size < 2) return p;
  const g = uid('grp');
  return touch({ ...p, tracks: p.tracks.map((t) => (t.clips.some((c) => set.has(c.id)) ? { ...t, clips: t.clips.map((c) => (set.has(c.id) ? { ...c, groupId: g } : c)) } : t)) });
}

/** Remove the groups that contain any of `ids`. */
export function ungroupClips(p: Project, ids: string[]): Project {
  const groups = new Set(ids.map((id) => findClip(p, id)?.clip.groupId).filter(Boolean) as string[]);
  if (!groups.size) return p;
  return touch({ ...p, tracks: p.tracks.map((t) => (t.clips.some((c) => c.groupId && groups.has(c.groupId)) ? { ...t, clips: t.clips.map((c) => (c.groupId && groups.has(c.groupId) ? (({ groupId: _g, ...rest }) => rest as Clip)(c) : c)) } : t)) });
}

/**
 * Ripple trim: trim one edge and shift every later clip on the same track by the change in length,
 * so no gap opens and nothing is overlapped. Trimming the start keeps the clip where it begins
 * (the in-point changes) and pulls the rest of the track along.
 */
export function rippleTrim(p: Project, clipId: string, edge: 'start' | 'end', t: number, assetDuration?: number): Project {
  const f = findClip(p, clipId);
  if (!f || f.track.locked) return p;
  const oldStart = f.clip.start, oldEnd = clipEnd(f.clip), oldDur = oldEnd - oldStart;
  let next = trimClip(p, clipId, edge, t, assetDuration);
  const nf = findClip(next, clipId);
  if (!nf) return p;
  const newDur = clipDuration(nf.clip);
  const delta = newDur - oldDur;
  if (Math.abs(delta) < 1e-9) return next;
  if (edge === 'start') next = mapClip(next, clipId, (c) => ({ ...c, start: oldStart }));
  return touch({
    ...next,
    tracks: next.tracks.map((tr) => (tr.id !== f.track.id ? tr : sortClips({ ...tr, clips: tr.clips.map((c) => (c.id !== clipId && c.start >= oldEnd - 1e-6 ? { ...c, start: Math.max(0, c.start + delta) } : c)) }))),
  });
}

/**
 * Speed ramp: replace a video/audio clip with `steps` consecutive segments whose speeds move from
 * `from` to `to` along an ease. Each segment is a normal clip (so preview, audio pitch handling and
 * export all use the existing speed path), and the segments are grouped so they move together.
 * Later clips on the track shift by the change in length. Keyframes are dropped (their timing
 * would no longer match); fades and transitions stay on the outer ends.
 */
export function speedRamp(p: Project, clipId: string, from: number, to: number, steps = 6, curve: (x: number) => number = (x) => x): { project: Project; ids: string[] } {
  const f = findClip(p, clipId);
  if (!f || f.track.locked || (f.clip.type !== 'video' && f.clip.type !== 'audio')) return { project: p, ids: [] };
  const c = f.clip;
  const n = Math.max(2, Math.min(12, Math.round(steps)));
  const clampS = (v: number) => Math.min(4, Math.max(0.25, v));
  const len = (c.out - c.in) / n;
  if (len < MIN_CLIP) return { project: p, ids: [] };
  const oldEnd = clipEnd(c);
  const g = uid('grp');
  const segs: Clip[] = [];
  let cursor = c.start;
  for (let i = 0; i < n; i++) {
    const speed = Math.round(clampS(from + (to - from) * curve(n === 1 ? 1 : i / (n - 1))) * 100) / 100;
    const seg = {
      ...structuredClone(c), id: i === 0 ? c.id : uid('clip'), groupId: g,
      start: cursor, in: c.in + i * len, out: c.in + (i + 1) * len, speed,
      fadeIn: i === 0 ? c.fadeIn : 0, fadeOut: i === n - 1 ? c.fadeOut : 0, volumeKeys: undefined,
    } as VideoClip | AudioClip;
    if (seg.type === 'video') { seg.keyframes = {}; seg.transitionIn = i === 0 ? (c as VideoClip).transitionIn : null; seg.transitionOut = i === n - 1 ? (c as VideoClip).transitionOut : null; }
    segs.push(seg);
    cursor += len / speed;
  }
  const delta = cursor - oldEnd;
  const project = touch({
    ...p,
    tracks: p.tracks.map((t) => (t.id !== f.track.id ? t : sortClips({
      ...t,
      clips: [...t.clips.filter((x) => x.id !== c.id).map((x) => (x.start >= oldEnd - 1e-6 ? { ...x, start: Math.max(0, x.start + delta) } : x)), ...segs],
    }))),
  });
  return { project, ids: segs.map((x) => x.id) };
}

export const defaultAudioFx = () => ({ eq: { low: 0, mid: 0, high: 0 }, cleanup: false, duck: 0 });

const duckCache = new WeakMap<Project, [number, number][]>();
/** Time ranges where some other audible clip (not itself ducking) plays: what ducking listens to. */
export function duckSources(p: Project): [number, number][] {
  const hit = duckCache.get(p);
  if (hit) return hit;
  const audible = audibleTrackIds(p);
  const withAudio = new Set(p.assets.filter((a) => a.hasAudio).map((a) => a.id));
  const out: [number, number][] = [];
  for (const t of p.tracks) {
    if (!audible.has(t.id)) continue;
    for (const c of t.clips) {
      if ((c.type !== 'video' && c.type !== 'audio') || c.muted || c.volume <= 0 || !withAudio.has(c.assetId) || (c.audioFx?.duck ?? 0) > 0) continue;
      out.push([c.start, clipEnd(c)]);
    }
  }
  duckCache.set(p, out);
  return out;
}

const DUCK_RAMP = 0.3;
/** Gain multiplier for a ducking clip at time t: 1 when nothing else plays, down by `duck` dB while it does (0.3 s ramps). */
export function duckFactor(p: Project, c: VideoClip | AudioClip, t: number): number {
  const db = c.audioFx?.duck ?? 0;
  if (db <= 0) return 1;
  let amt = 0;
  for (const [a, b] of duckSources(p)) {
    const d = t < a ? a - t : t > b ? t - b : 0;
    if (d < DUCK_RAMP) amt = Math.max(amt, 1 - d / DUCK_RAMP);
    if (amt >= 1) break;
  }
  return 1 - amt * (1 - Math.pow(10, -db / 20));
}

/**
 * Detach audio: put the video clip's sound on an audio track as its own clip (same timing, speed,
 * volume, fades and automation), mute the video clip, and group the two so they stay in sync.
 */
export function detachAudio(p: Project, clipId: string): { project: Project; audioId: string | null } {
  const f = findClip(p, clipId);
  if (!f || f.clip.type !== 'video' || f.track.locked) return { project: p, audioId: null };
  const v = f.clip;
  const asset = p.assets.find((a) => a.id === v.assetId);
  if (!asset?.hasAudio || v.muted) return { project: p, audioId: null };
  let proj = p;
  let track = proj.tracks.find((t) => t.type === 'audio' && !t.locked && !t.clips.some((c) => c.start < clipEnd(v) - 1e-6 && clipEnd(c) > v.start + 1e-6));
  if (!track) { proj = addTrack(proj, 'audio'); track = proj.tracks.filter((t) => t.type === 'audio').at(-1)!; }
  const g = v.groupId ?? uid('grp');
  const audioId = uid('clip');
  const a: AudioClip = {
    id: audioId, type: 'audio', assetId: v.assetId, start: v.start, in: v.in, out: v.out, speed: v.speed,
    volume: v.volume, muted: false, fadeIn: v.fadeIn, fadeOut: v.fadeOut, preservePitch: v.preservePitch,
    volumeKeys: v.volumeKeys ? structuredClone(v.volumeKeys) : undefined, audioFx: v.audioFx ? structuredClone(v.audioFx) : undefined, groupId: g,
  };
  const tid = track.id;
  return {
    project: touch({
      ...proj,
      tracks: proj.tracks.map((t) => {
        if (t.id === f.track.id) return { ...t, clips: t.clips.map((c) => (c.id === v.id ? { ...v, muted: true, groupId: g } : c)) };
        if (t.id === tid) return sortClips({ ...t, clips: [...t.clips, a] });
        return t;
      }),
    }),
    audioId,
  };
}

/** Target speech/music level for "Normalize loudness" (dBFS RMS of the active parts). */
export const LOUDNESS_TARGET_DB = -18;

/**
 * Volume that brings a clip measured at `activeDb` (with sample peak `peakDb`) to the target,
 * limited so the peak stays below -1 dBFS and within the 0..2 volume range.
 */
export function normalizeGain(activeDb: number, peakDb: number, target = LOUDNESS_TARGET_DB): number {
  const want = Math.pow(10, (target - activeDb) / 20);
  const peakRoom = Math.pow(10, (-1 - peakDb) / 20);
  return Math.round(Math.max(0.05, Math.min(2, want, peakRoom)) * 100) / 100;
}

/**
 * Replacement background for a clip (after background removal): put `asset` (a colour, image or video)
 * on a new video track right below the clip's track, at the same time and length, scaled to fill the frame.
 * The asset must already be in `p.assets` or is added. Returns the new clip id (null when not possible).
 */
export function addBackgroundLayer(p: Project, clipId: string, asset: MediaAsset): { project: Project; clipId: string | null } {
  const found = findClip(p, clipId);
  if (!found || (asset.kind !== 'image' && asset.kind !== 'video')) return { project: p, clipId: null };
  const { track, clip } = found;
  const dur = clipDuration(clip);
  const base = p.assets.some((a) => a.id === asset.id) ? p : { ...p, assets: [...p.assets, asset] };
  const nt: Track = { ...createTrack('video', p.tracks.filter((t) => t.type === 'video').length + 1), name: 'Background' };
  const idx = base.tracks.findIndex((t) => t.id === track.id);
  const tracks = [...base.tracks.slice(0, idx + 1), nt, ...base.tracks.slice(idx + 1)];
  // "cover": scale the contained picture up until it fills the project frame
  const W = p.settings.width, H = p.settings.height;
  const aw = asset.width || W, ah = asset.height || H;
  const scale = Math.max(W / aw, H / ah) / Math.min(W / aw, H / ah);
  const id = uid('clip');
  const visual = { keyframes: {}, transitionIn: null, transitionOut: null };
  const transform = { ...defaultTransform(), scale: Math.min(4, +scale.toFixed(4)) };
  const newClip: Clip = asset.kind === 'image'
    ? { id, start: clip.start, type: 'image', assetId: asset.id, duration: dur, adjustments: defaultAdjustments(), transform, ...visual }
    : { id, start: clip.start, type: 'video', assetId: asset.id, in: 0, out: Math.min(asset.duration, dur), speed: 1, volume: 1, muted: true, fadeIn: 0, fadeOut: 0, preservePitch: true, adjustments: defaultAdjustments(), transform, ...visual };
  nt.clips = [newClip];
  return { project: touch({ ...base, tracks }), clipId: id };
}

/**
 * Smart reframe: (re)build the clip's scale and X/Y keyframes from its subject track and framing choices.
 * Other keyframes (opacity, effects…) are kept. `srcW`/`srcH` = the source picture size.
 */
export function applyReframe(p: Project, clipId: string, r: ReframeSettings, srcW: number, srcH: number): Project {
  const c = findClip(p, clipId)?.clip;
  if (!c || c.type !== 'video') return p;
  const res = buildReframe(c, r, srcW, srcH);
  const keyframes = { ...c.keyframes };
  if (res.x.length) { keyframes.x = res.x; keyframes.y = res.y; } else { delete keyframes.x; delete keyframes.y; }
  delete keyframes.scale;
  return updateClip<VideoClip>(p, clipId, {
    transform: { ...c.transform, scale: res.scale, x: 0, y: 0 },
    keyframes,
    reframe: { ...r, lost: res.lost },
  });
}

/** Undo a smart reframe: back to the normal "fit inside the frame" picture. */
export function clearReframe(p: Project, clipId: string): Project {
  const c = findClip(p, clipId)?.clip;
  if (!c || c.type !== 'video') return p;
  const keyframes = { ...c.keyframes };
  delete keyframes.x; delete keyframes.y; delete keyframes.scale;
  return updateClip<VideoClip>(p, clipId, { transform: { ...c.transform, scale: 1, x: 0, y: 0 }, keyframes, reframe: null });
}

/**
 * Adds the source range [from, to] of a clip's asset as a NEW clip at the end of the matching track.
 * The original clip and everything else stay untouched.
 */
export function addSuggestedClip(p: Project, sourceClipId: string, from: number, to: number, asset: MediaAsset): { project: Project; clipId: string | null } {
  const f = findClip(p, sourceClipId);
  if (!f || (f.clip.type !== 'video' && f.clip.type !== 'audio')) return { project: p, clipId: null };
  const src = f.clip;
  const lo = Math.max(src.in, from), hi = Math.min(src.out, to);
  if (hi - lo < 0.1) return { project: p, clipId: null };
  const added = addAssetClip(p, asset);
  return { project: updateClip(added.project, added.clipId, { in: lo, out: hi } as Partial<VideoClip>), clipId: added.clipId };
}
