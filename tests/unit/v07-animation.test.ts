import { describe, expect, it } from 'vitest';
import { animatedAdjustments, cubicBezier, ease, retimeKeyframes, valueAt } from '../../src/engine/animation';
import { newProject } from '../../src/services/projects';
import { clipDuration, defaultAdjustments, defaultTransform, speedRamp } from '../../src/engine/timeline';
import type { Project, VideoClip } from '../../src/types/project';

const video = (over: Partial<VideoClip> = {}): VideoClip => ({
  id: 'v1', type: 'video', assetId: 'a', start: 0, in: 0, out: 6, speed: 1, volume: 1, muted: false, fadeIn: 0.5, fadeOut: 0.5, preservePitch: true,
  adjustments: defaultAdjustments(), transform: defaultTransform(), keyframes: { x: [{ t: 0, v: 0, ease: 'linear' }] }, transitionIn: null, transitionOut: null, ...over,
});
function withVideo(extra: VideoClip[] = []): Project {
  const p = newProject('t');
  const vt = p.tracks.find((t) => t.type === 'video')!;
  vt.clips = [video(), ...extra];
  return p;
}

describe('bezier easing', () => {
  it('matches CSS cubic-bezier endpoints and shape', () => {
    expect(cubicBezier(0.45, 0, 0.55, 1, 0)).toBe(0);
    expect(cubicBezier(0.45, 0, 0.55, 1, 1)).toBe(1);
    expect(cubicBezier(0.45, 0, 0.55, 1, 0.5)).toBeCloseTo(0.5, 3); // symmetric curve
    expect(ease('snappy', 0.25)).toBeGreaterThan(0.5); // fast start
    const peak = Math.max(...Array.from({ length: 50 }, (_, i) => ease('overshoot', i / 49)));
    expect(peak).toBeGreaterThan(1.05); // overshoots before settling
    expect(ease('overshoot', 1)).toBe(1);
  });
  it('drives keyframe interpolation', () => {
    const kfs = [{ t: 0, v: 0, ease: 'smooth' as const }, { t: 2, v: 100, ease: 'linear' as const }];
    expect(valueAt(kfs, 1, 0)).toBeCloseTo(50, 1);
    expect(valueAt(kfs, 0.4, 0)).toBeLessThan(20); // slow start
  });
});

describe('effect keyframes', () => {
  it('animates brightness/contrast/saturation/blur and keeps static clips untouched', () => {
    const c = video({ keyframes: { brightness: [{ t: 0, v: -50, ease: 'linear' }, { t: 2, v: 50, ease: 'linear' }], blur: [{ t: 0, v: 10, ease: 'linear' }, { t: 1, v: 0, ease: 'linear' }] } });
    expect(animatedAdjustments(c, 1).brightness).toBeCloseTo(0);
    expect(animatedAdjustments(c, 2).brightness).toBeCloseTo(50);
    expect(animatedAdjustments(c, 0.5).blur).toBeCloseTo(5);
    const plain = video({ keyframes: {} });
    expect(animatedAdjustments(plain, 1)).toBe(plain.adjustments);
  });
  it('survives trims (retime keeps effect keys inside the clip)', () => {
    const r = retimeKeyframes({ saturation: [{ t: 0, v: 0, ease: 'linear' }, { t: 3, v: 50, ease: 'linear' }] }, 1, 4);
    expect(r.saturation).toEqual([{ t: 2, v: 50, ease: 'linear' }]);
  });
});

describe('speed ramp', () => {
  it('splits into grouped segments with stepped speeds and keeps the source range', () => {
    const p = withVideo([video({ id: 'next', start: 6, keyframes: {} })]);
    const r = speedRamp(p, 'v1', 1, 0.5, 4);
    const segs = r.project.tracks.find((t) => t.type === 'video')!.clips.filter((c) => r.ids.includes(c.id)) as VideoClip[];
    expect(segs.map((s) => s.speed)).toEqual([1, 0.83, 0.67, 0.5]);
    expect(segs[0].in).toBe(0);
    expect(segs[3].out).toBeCloseTo(6);
    expect(new Set(segs.map((s) => s.groupId)).size).toBe(1);
    for (let i = 1; i < 4; i++) expect(segs[i].start).toBeCloseTo(segs[i - 1].start + clipDuration(segs[i - 1]), 6);
    expect(segs[0].fadeIn).toBe(0.5); expect(segs[3].fadeOut).toBe(0.5); expect(segs[1].fadeIn).toBe(0);
    expect(segs[0].keyframes).toEqual({});
    const total = segs.reduce((a, s) => a + clipDuration(s), 0);
    const next = r.project.tracks.find((t) => t.type === 'video')!.clips.find((c) => c.id === 'next')!;
    expect(next.start).toBeCloseTo(total, 6); // later clip shifted, no overlap
  });
  it('refuses tiny clips', () => {
    const p = withVideo();
    p.tracks.find((t) => t.type === 'video')!.clips[0] = video({ out: 0.2 });
    expect(speedRamp(p, 'v1', 1, 2, 6).ids).toEqual([]);
  });
});
