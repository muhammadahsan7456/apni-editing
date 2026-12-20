import { describe, expect, it } from 'vitest';
import {
  addAssetClip, addTextClip, clipDuration, clipEnd, clipGainAt, closeGaps, deleteClip, duplicateClip, findClip,
  moveClip, projectDuration, reorderClip, setSpeed, splitClip, trimClip,
} from '../../src/engine/timeline';
import { newProject } from '../../src/services/projects';
import type { MediaAsset, VideoClip } from '../../src/types/project';

const asset = (d = 10, kind: 'video' | 'audio' = 'video'): MediaAsset => ({
  id: `a${d}${kind}`, name: 'x.mp4', kind, mimeType: 'video/mp4', size: 1, duration: d, createdAt: 0,
});

function setup() {
  const p0 = newProject('Test');
  const r = addAssetClip(p0, asset(10));
  return { p: r.project, id: r.clipId };
}

describe('timeline engine', () => {
  it('adds clips back-to-back on the video track', () => {
    let { p } = setup();
    p = addAssetClip(p, asset(5)).project;
    const vt = p.tracks.find((t) => t.type === 'video')!;
    expect(vt.clips.map((c) => c.start)).toEqual([0, 10]);
    expect(projectDuration(p)).toBe(15);
  });

  it('splits a clip into two that cover the same media', () => {
    const { p, id } = setup();
    const { project, newClipId } = splitClip(p, id, 4);
    const a = findClip(project, id)!.clip as VideoClip;
    const b = findClip(project, newClipId!)!.clip as VideoClip;
    expect(a.out).toBeCloseTo(4);
    expect(b.in).toBeCloseTo(4);
    expect(b.start).toBeCloseTo(4);
    expect(clipEnd(b)).toBeCloseTo(10);
  });

  it('refuses to split at the very edge', () => {
    const { p, id } = setup();
    expect(splitClip(p, id, 0.01).newClipId).toBeNull();
  });

  it('respects speed when splitting', () => {
    let { p, id } = setup();
    p = setSpeed(p, id, 2); // 10s source -> 5s on timeline
    expect(clipDuration(findClip(p, id)!.clip)).toBeCloseTo(5);
    const { project, newClipId } = splitClip(p, id, 2);
    expect((findClip(project, newClipId!)!.clip as VideoClip).in).toBeCloseTo(4);
  });

  it('trims start and end within media bounds', () => {
    let { p, id } = setup();
    p = trimClip(p, id, 'start', 2, 10);
    let c = findClip(p, id)!.clip as VideoClip;
    expect(c.in).toBeCloseTo(2);
    expect(c.start).toBeCloseTo(2);
    p = trimClip(p, id, 'end', 50, 10);
    c = findClip(p, id)!.clip as VideoClip;
    expect(c.out).toBe(10); // clamped
    p = trimClip(p, id, 'end', 5, 10);
    expect((findClip(p, id)!.clip as VideoClip).out).toBeCloseTo(5);
  });

  it('deletes with and without ripple', () => {
    let { p, id } = setup();
    const r2 = addAssetClip(p, asset(5));
    p = r2.project;
    const rippled = deleteClip(p, id, true);
    expect(findClip(rippled, r2.clipId)!.clip.start).toBe(0);
    const plain = deleteClip(p, id, false);
    expect(findClip(plain, r2.clipId)!.clip.start).toBe(10);
  });

  it('duplicates to the end of the track', () => {
    const { p, id } = setup();
    const { project, newClipId } = duplicateClip(p, id);
    expect(findClip(project, newClipId!)!.clip.start).toBe(10);
  });

  it('moves, reorders and closes gaps', () => {
    let { p, id } = setup();
    const r2 = addAssetClip(p, asset(5));
    p = moveClip(r2.project, r2.clipId, 20);
    expect(findClip(p, r2.clipId)!.clip.start).toBe(20);
    p = closeGaps(p, findClip(p, id)!.track.id);
    expect(findClip(p, r2.clipId)!.clip.start).toBe(10);
    p = reorderClip(p, r2.clipId, -1);
    expect(findClip(p, r2.clipId)!.clip.start).toBe(0);
    expect(findClip(p, id)!.clip.start).toBe(5);
  });

  it('computes fades', () => {
    let { p, id } = setup();
    p = { ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === id ? { ...c, fadeIn: 2, fadeOut: 2 } : c)) })) };
    const c = findClip(p, id)!.clip as VideoClip;
    expect(clipGainAt(c, 1)).toBeCloseTo(0.5);
    expect(clipGainAt(c, 5)).toBeCloseTo(1);
    expect(clipGainAt(c, 9)).toBeCloseTo(0.5);
  });

  it('adds text clips on the text track', () => {
    const { p } = setup();
    const { project, clipId } = addTextClip(p, 2);
    const f = findClip(project, clipId)!;
    expect(f.track.type).toBe('text');
    expect(clipEnd(f.clip)).toBe(5);
  });
});
