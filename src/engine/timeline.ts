/**
 * Pure, UI-independent timeline operations. Every function returns a NEW project
 * (immutable updates) so undo/redo can keep snapshots cheaply.
 */
import type {
  Adjustments, AudioClip, Clip, MediaAsset, Project, TextClip, Track, TrackType, Transform, VideoClip,
} from '../types/project';
import { uid } from '../utils/id';

export const MIN_CLIP = 0.1; // seconds

export const defaultAdjustments = (): Adjustments => ({
  brightness: 0, contrast: 0, saturation: 0, exposure: 0, blur: 0, filter: 'none',
});

export const defaultTransform = (): Transform => ({
  scale: 1, x: 0, y: 0, rotation: 0, flipH: false, crop: { left: 0, top: 0, right: 0, bottom: 0 },
});

export function clipDuration(clip: Clip): number {
  if (clip.type === 'text') return clip.duration;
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
  return { id: uid('trk'), type, name: `${names[type]} ${index}`, muted: false, hidden: false, clips: [] };
}

export function addTrack(p: Project, type: TrackType): Project {
  const count = p.tracks.filter((t) => t.type === type).length + 1;
  const track = createTrack(type, count);
  // keep order: text tracks on top, then video, then audio
  const order: TrackType[] = ['text', 'video', 'audio'];
  const tracks = [...p.tracks, track].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  return touch({ ...p, tracks });
}

export function removeTrack(p: Project, trackId: string): Project {
  return touch({ ...p, tracks: p.tracks.filter((t) => t.id !== trackId) });
}

export function updateTrack(p: Project, trackId: string, patch: Partial<Pick<Track, 'muted' | 'hidden' | 'name'>>): Project {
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
  const type: TrackType = asset.kind === 'video' ? 'video' : 'audio';
  let project = p;
  let track = opts.trackId ? p.tracks.find((t) => t.id === opts.trackId && t.type === type) : undefined;
  if (!track) ({ p: project, track } = firstTrackOf(p, type));
  const start = opts.start ?? trackEnd(track);
  const id = uid('clip');
  const base = { id, start, assetId: asset.id, in: 0, out: asset.duration, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0 };
  const clip: Clip = type === 'video'
    ? ({ ...base, type: 'video', adjustments: defaultAdjustments(), transform: defaultTransform() } satisfies VideoClip)
    : ({ ...base, type: 'audio' } satisfies AudioClip);
  const tid = track.id;
  project = touch({
    ...project,
    tracks: project.tracks.map((t) => (t.id === tid ? sortClips({ ...t, clips: [...t.clips, clip] }) : t)),
  });
  return { project, clipId: id };
}

export function addTextClip(p: Project, start: number, text = 'Your text'): { project: Project; clipId: string } {
  const { p: project, track } = firstTrackOf(p, 'text');
  const id = uid('clip');
  const clip: TextClip = {
    id, type: 'text', start, duration: 3, text, fontFamily: 'Inter', fontSize: 72, color: '#ffffff',
    background: '', bold: true, align: 'center', x: 0.5, y: 0.82, animation: 'fade',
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
  if (clip.type === 'text') {
    left = { ...clip, duration: t - start, };
    right = { ...clip, id: newId, start: t, duration: end - t };
  } else {
    const cut = sourceTime(clip, t);
    left = { ...clip, out: cut, fadeOut: 0 };
    right = { ...clip, id: newId, start: t, in: cut, fadeIn: 0 };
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
    if (c.type === 'text') {
      if (edge === 'start') {
        const ns = Math.min(Math.max(0, t), end - MIN_CLIP);
        return { ...c, start: ns, duration: end - ns };
      }
      return { ...c, duration: Math.max(MIN_CLIP, t - c.start) };
    }
    const maxOut = assetDuration ?? c.out;
    if (edge === 'start') {
      // new in-point; cannot go below 0 or past out-MIN
      let newIn = c.in + (t - c.start) * c.speed;
      newIn = Math.min(Math.max(0, newIn), c.out - MIN_CLIP * c.speed);
      const ns = c.start + (newIn - c.in) / c.speed;
      if (ns < 0) return c;
      return { ...c, in: newIn, start: ns };
    }
    let newOut = c.in + (t - c.start) * c.speed;
    newOut = Math.max(c.in + MIN_CLIP * c.speed, Math.min(maxOut, newOut));
    return { ...c, out: newOut };
  });
}

/** Change speed while keeping the start fixed. */
export function setSpeed(p: Project, clipId: string, speed: number): Project {
  const s = Math.min(4, Math.max(0.25, speed));
  return mapClip(p, clipId, (c) => (c.type === 'text' ? c : { ...c, speed: s }));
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
  let g = c.volume;
  if (c.fadeIn > 0 && local < c.fadeIn) g *= Math.max(0, local / c.fadeIn);
  if (c.fadeOut > 0 && local > d - c.fadeOut) g *= Math.max(0, (d - local) / c.fadeOut);
  return g;
}

/** Remove an asset and every clip that uses it. */
export function removeAsset(p: Project, assetId: string): Project {
  return touch({
    ...p,
    assets: p.assets.filter((a) => a.id !== assetId),
    tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.type === 'text' || c.assetId !== assetId) })),
  });
}
