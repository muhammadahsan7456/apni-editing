import { describe, expect, it } from 'vitest';
import { newProject } from '../../src/services/projects';
import { addTextClip, expandGroups, groupClips, groupMembers, moveClips, rippleTrim, ungroupClips, updateTrack, clipDuration, deleteClip } from '../../src/engine/timeline';
import type { Project, TextClip } from '../../src/types/project';

function withTexts(starts: number[]): { p: Project; ids: string[] } {
  let p = newProject('t');
  const ids: string[] = [];
  for (const s of starts) { const r = addTextClip(p, s); p = r.project; ids.push(r.clipId); }
  return { p, ids };
}
const clip = (p: Project, id: string) => p.tracks.flatMap((t) => t.clips).find((c) => c.id === id) as TextClip;

describe('clip groups', () => {
  it('groups two or more clips and expands a selection to the whole group', () => {
    const { p, ids } = withTexts([0, 4, 8]);
    const g = groupClips(p, [ids[0], ids[2]]);
    expect(clip(g, ids[0]).groupId).toBeTruthy();
    expect(clip(g, ids[0]).groupId).toBe(clip(g, ids[2]).groupId);
    expect(clip(g, ids[1]).groupId).toBeUndefined();
    expect(groupMembers(g, ids[0]).sort()).toEqual([ids[0], ids[2]].sort());
    expect(expandGroups(g, [ids[2]]).sort()).toEqual([ids[0], ids[2]].sort());
    expect(groupClips(p, [ids[0]])).toBe(p); // one clip is not a group
  });
  it('moves together via the expanded selection and ungroups cleanly', () => {
    const { p, ids } = withTexts([0, 4, 8]);
    const g = groupClips(p, [ids[0], ids[1]]);
    const m = moveClips(g, expandGroups(g, [ids[0]]), 2);
    expect([clip(m, ids[0]).start, clip(m, ids[1]).start, clip(m, ids[2]).start]).toEqual([2, 6, 8]);
    const u = ungroupClips(m, [ids[1]]);
    expect(clip(u, ids[0]).groupId).toBeUndefined();
    expect('groupId' in clip(u, ids[1])).toBe(false);
  });
  it('does not group clips on locked tracks', () => {
    const { p, ids } = withTexts([0, 4]);
    const locked = updateTrack(p, p.tracks[0].id, { locked: true });
    expect(groupClips(locked, ids)).toBe(locked);
  });
  it('old projects without groupId load and behave as ungrouped', () => {
    const { p, ids } = withTexts([0]);
    expect(groupMembers(p, ids[0])).toEqual([ids[0]]);
  });
});

describe('ripple trim', () => {
  it('end trim shifts later clips on the same track by the change', () => {
    const { p, ids } = withTexts([0, 3, 6]); // 3 s clips back to back
    const r = rippleTrim(p, ids[0], 'end', 2);
    expect(clipDuration(clip(r, ids[0]))).toBeCloseTo(2);
    expect(clip(r, ids[1]).start).toBeCloseTo(2);
    expect(clip(r, ids[2]).start).toBeCloseTo(5);
    const longer = rippleTrim(p, ids[0], 'end', 4);
    expect(clip(longer, ids[1]).start).toBeCloseTo(4);
    expect(clip(longer, ids[2]).start).toBeCloseTo(7);
  });
  it('start trim keeps the clip in place and pulls the rest of the track', () => {
    const { p, ids } = withTexts([0, 3, 6]);
    const r = rippleTrim(p, ids[1], 'start', 4); // cut 1 s off the head of clip 2
    expect(clip(r, ids[1]).start).toBeCloseTo(3);
    expect(clipDuration(clip(r, ids[1]))).toBeCloseTo(2);
    expect(clip(r, ids[2]).start).toBeCloseTo(5);
    expect(clip(r, ids[0]).start).toBe(0); // earlier clips untouched
  });
  it('is a no-op on locked tracks; normal ripple delete still works', () => {
    const { p, ids } = withTexts([0, 3]);
    const locked = updateTrack(p, p.tracks[0].id, { locked: true });
    expect(rippleTrim(locked, ids[0], 'end', 1)).toBe(locked);
    expect(clip(deleteClip(p, ids[0], true), ids[1]).start).toBe(0);
  });
});
