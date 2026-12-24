import { describe, expect, it } from 'vitest';
import { pickFps, reverseFrameCount, reversePcm, reverseSize, reverseSourceTime, reverseWindows } from '../../src/engine/reverse';
import { applyReverse, playForward, removeAsset, findClip } from '../../src/engine/timeline';
import type { MediaAsset, Project, VideoClip } from '../../src/types/project';
import { newProject } from '../../src/services/projects';
import { placeAsset } from '../../src/engine/timeline';

describe('reverse maths', () => {
  it('maps output frames to source times back to front', () => {
    expect(reverseFrameCount(1, 3, 30)).toBe(60);
    expect(reverseSourceTime(0, 1, 3, 30)).toBeCloseTo(3 - 0.5 / 30, 6);
    expect(reverseSourceTime(59, 1, 3, 30)).toBeCloseTo(1 + 0.5 / 30, 6);
  });
  it('covers every frame exactly once, ascending inside a window', () => {
    const ws = reverseWindows(0, 2, 30, 15);
    expect(ws.flatMap((w) => w.frames)).toEqual(Array.from({ length: 60 }, (_, i) => i));
    for (const w of ws) for (let i = 1; i < w.times.length; i++) expect(w.times[i]).toBeGreaterThan(w.times[i - 1]);
    // window 0 holds the end of the source
    expect(Math.max(...ws[0].times)).toBeGreaterThan(1.9);
  });
  it('reverses PCM and keeps the input', () => {
    const a = new Float32Array([1, 2, 3, 4]);
    expect(Array.from(reversePcm([a])[0])).toEqual([4, 3, 2, 1]);
    expect(Array.from(a)).toEqual([1, 2, 3, 4]);
  });
  it('picks a sane frame rate and size', () => {
    expect(pickFps(29.97)).toBe(30);
    expect(pickFps(undefined)).toBe(30);
    expect(pickFps(240)).toBe(60);
    expect(reverseSize(3840, 2160)).toEqual({ width: 1920, height: 1080 });
    expect(reverseSize(641, 361)).toEqual({ width: 642, height: 362 });
  });
});

describe('reverse on the timeline', () => {
  const src: MediaAsset = { id: 'a1', name: 'x.mp4', kind: 'video', mimeType: 'video/mp4', size: 1, duration: 10, width: 320, height: 180, hasAudio: true, createdAt: 0 };
  const setup = () => {
    let p: Project = newProject('t');
    p = placeAsset({ ...p, assets: [src] }, src);
    const c = p.tracks.flatMap((t) => t.clips)[0] as VideoClip;
    return { p: { ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.map((x) => (x.id === c.id ? { ...x, in: 2, out: 6 } : x)) })) }, id: c.id };
  };
  const copy: MediaAsset = { ...src, id: 'r1', duration: 4, derived: { op: 'reverse', from: 'a1', in: 2, out: 6 } };
  it('switches to the copy and back, keeping trims', () => {
    const { p, id } = setup();
    const r = applyReverse(p, id, copy);
    const c = findClip(r, id)!.clip as VideoClip;
    expect(c.assetId).toBe('r1');
    expect([c.in, c.out]).toEqual([0, 4]);
    expect(c.reversed).toEqual({ assetId: 'a1', in: 2, out: 6 });
    expect(r.assets.map((a) => a.id)).toEqual(['a1', 'r1']);
    // trim the reversed clip to copy 1..3 => original 3..5
    const trimmed = { ...r, tracks: r.tracks.map((t) => ({ ...t, clips: t.clips.map((x) => (x.id === id ? { ...x, in: 1, out: 3 } : x)) })) };
    const f = findClip(playForward(trimmed, id), id)!.clip as VideoClip;
    expect(f.assetId).toBe('a1');
    expect(f.in).toBeCloseTo(3); expect(f.out).toBeCloseTo(5);
    expect(f.reversed).toBeNull();
  });
  it('drops the forward link when the original file is removed', () => {
    const { p, id } = setup();
    const r = removeAsset(applyReverse(p, id, copy), 'a1');
    expect((findClip(r, id)!.clip as VideoClip).reversed).toBeNull();
  });
});
