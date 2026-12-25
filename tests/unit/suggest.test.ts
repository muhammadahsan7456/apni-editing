import { describe, it, expect } from 'vitest';
import { activityRanges, buildSuggestions, checkRange } from '../../src/engine/suggest';
import { addSuggestedClip, addAssetClip, findClip } from '../../src/engine/timeline';
import { newProject } from '../../src/services/projects';
import type { MediaAsset, VideoClip } from '../../src/types/project';

describe('clip suggestions', () => {
  it('inverts silences into activity', () => {
    expect(activityRanges(0, 10, [[2, 3], [6, 8]])).toEqual([[0, 2], [3, 6], [8, 10]]);
    expect(activityRanges(0, 5, [])).toEqual([[0, 5]]);
  });
  it('suggests sound stretches, drops short ones, labels them as heuristics', () => {
    const s = buildSuggestions({ from: 0, to: 20, silences: [[1, 2], [6, 12]], cuts: [14] });
    expect(s.map((x) => [x.start, x.end])).toEqual([[2, 6], [12, 20]]);
    expect(s.every((x) => /heuristic|not speech recognition/i.test(x.reason))).toBe(true);
  });
  it('without audio it uses scene segments', () => {
    const s = buildSuggestions({ from: 0, to: 10, silences: null, cuts: [4, 4.5] });
    expect(s.map((x) => [x.start, x.end])).toEqual([[0, 4], [4.5, 10]]);
  });
  it('splits very long activity at scene cuts and caps at 30 s', () => {
    const s = buildSuggestions({ from: 0, to: 100, silences: [], cuts: [40] });
    expect(s.map((x) => [x.start, x.end])).toEqual([[0, 30], [40, 70]]);
  });
  it('validates edited ranges', () => {
    expect(checkRange(1, 2, 0, 10)).toBeNull();
    expect(checkRange(-1, 2, 0, 10)).toMatch(/inside/);
    expect(checkRange(3, 3.2, 0, 10)).toMatch(/0.5/);
    expect(checkRange(NaN, 3, 0, 10)).toMatch(/numbers/);
  });
  it('adds an accepted range as a new clip and leaves the original alone', () => {
    const asset = { id: 'a1', kind: 'video', name: 'v', duration: 20, hasAudio: true, width: 1280, height: 720 } as unknown as MediaAsset;
    const base = addAssetClip(newProject('t'), asset);
    const r = addSuggestedClip(base.project, base.clipId, 5, 9, asset);
    expect(r.clipId).toBeTruthy();
    const n = findClip(r.project, r.clipId!)!.clip as VideoClip;
    expect([n.in, n.out, n.start]).toEqual([5, 9, 20]);
    const o = findClip(r.project, base.clipId)!.clip as VideoClip;
    expect([o.in, o.out, o.start]).toEqual([0, 20, 0]);
    expect(addSuggestedClip(base.project, base.clipId, 30, 40, asset).clipId).toBeNull();
  });
});
