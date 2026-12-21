import { describe, expect, it } from 'vitest';
import { newProject } from '../../src/services/projects';
import { addTextClip, addTrack, deleteClips, moveClips, moveTrack, resolveOverlap, updateTrack } from '../../src/engine/timeline';
import { formatTime } from '../../src/utils/format';
import type { Project } from '../../src/types/project';

function withTexts(starts: number[]): { p: Project; ids: string[] } {
  let p = newProject('t');
  const ids: string[] = [];
  for (const s of starts) { const r = addTextClip(p, s); p = r.project; ids.push(r.clipId); }
  return { p, ids };
}

describe('v0.3 timeline operations', () => {
  it('moves a group by the same offset and never before 0', () => {
    const { p, ids } = withTexts([1, 5]);
    const m = moveClips(p, ids, -3);
    const starts = m.tracks[0].clips.map((c) => c.start).sort((a, b) => a - b);
    expect(starts).toEqual([0, 4]);
  });

  it('skips locked tracks for group move and delete', () => {
    const { p, ids } = withTexts([1, 5]);
    const locked = updateTrack(p, p.tracks[0].id, { locked: true });
    expect(moveClips(locked, ids, 2)).toBe(locked);
    expect(deleteClips(locked, ids)).toBe(locked);
    expect(deleteClips(p, ids).tracks[0].clips).toHaveLength(0);
  });

  it('resolves heavy overlaps to the nearest free gap and keeps small ones', () => {
    const { p, ids } = withTexts([0, 10]); // 3 s text clips
    const heavy = moveClips(p, [ids[1]], -9.5); // 0.5–3.5 over 0–3
    const r = resolveOverlap(heavy, ids[1]);
    expect(r.tracks[0].clips.find((c) => c.id === ids[1])!.start).toBeCloseTo(3, 5);
    const small = moveClips(p, [ids[1]], -7.5); // 2.5–5.5: 0.5 s overlap (dissolve-like)
    expect(resolveOverlap(small, ids[1])).toBe(small);
  });

  it('reorders tracks only within the same type', () => {
    let p = newProject('t');
    p = addTrack(p, 'video');
    const vids = p.tracks.filter((t) => t.type === 'video').map((t) => t.id);
    const moved = moveTrack(p, vids[1], -1);
    expect(moved.tracks.filter((t) => t.type === 'video').map((t) => t.id)).toEqual([vids[1], vids[0]]);
    const textId = p.tracks.find((t) => t.type === 'text')!.id;
    expect(moveTrack(p, textId, 1)).toBe(p); // next track is video
  });

  it('formats frame-accurate timecode', () => {
    expect(formatTime(2 / 30, true, 30)).toBe('00:00:02');
    expect(formatTime(61.5, true, 30)).toBe('01:01:15');
    expect(formatTime(59.999, false)).toBe('00:59');
  });
});
