import { describe, it, expect } from 'vitest';
import { valueAt, setKeyframe, removeKeyframe, transitionFx, retimeKeyframes, ease } from '../../src/engine/animation';
import { addAssetClip, addCrossDissolve, audibleTrackIds, clipDuration, splitClip, trimClip, updateTrack, overlayTrack, removeAsset, updateClip } from '../../src/engine/timeline';
import { newProject, migrateProject } from '../../src/services/projects';
import { parseCube } from '../../src/utils/lut';
import { curveTable, needsGrading, curvesTexture } from '../../src/engine/color';
import { defaultAdjustments } from '../../src/engine/timeline';
import type { ImageClip, MediaAsset, Project, VideoClip } from '../../src/types/project';

const video = (id: string, d = 10): MediaAsset => ({ id, name: `${id}.mp4`, kind: 'video', mimeType: 'video/mp4', size: 1, duration: d, hasAudio: true, createdAt: 0 });
const image = (id: string): MediaAsset => ({ id, name: `${id}.png`, kind: 'image', mimeType: 'image/png', size: 1, duration: 0, width: 100, height: 100, createdAt: 0 });
const clipsOf = (p: Project) => p.tracks.flatMap((t) => t.clips);

describe('keyframes', () => {
  it('interpolates linearly and with easing, holds outside the range', () => {
    let k = setKeyframe(undefined, 0, 0, 'linear');
    k = setKeyframe(k, 2, 100, 'linear');
    expect(valueAt(k, -1, 5)).toBe(0);
    expect(valueAt(k, 1, 5)).toBeCloseTo(50);
    expect(valueAt(k, 3, 5)).toBe(100);
    k = setKeyframe(k, 0, 0, 'ease-in');
    expect(valueAt(k, 1, 5)).toBeLessThan(50);
    expect(valueAt(undefined, 1, 7)).toBe(7);
  });
  it('replaces a keyframe at the same time and removes it', () => {
    let k = setKeyframe(undefined, 1, 10);
    k = setKeyframe(k, 1.0004, 20);
    expect(k).toHaveLength(1);
    expect(k[0].v).toBe(20);
    expect(removeKeyframe(k, 1)).toHaveLength(0);
  });
  it('easing curves hit 0 and 1', () => {
    for (const e of ['linear', 'ease-in', 'ease-out', 'ease-in-out'] as const) { expect(ease(e, 0)).toBe(0); expect(ease(e, 1)).toBe(1); }
  });
  it('retime drops keys outside the new range and shifts the rest', () => {
    const r = retimeKeyframes({ x: [{ t: 0, v: 0, ease: 'linear' }, { t: 3, v: 1, ease: 'linear' }, { t: 6, v: 2, ease: 'linear' }] }, 3, 2);
    expect(r.x).toEqual([{ t: 0, v: 1, ease: 'linear' }]);
  });
});

describe('transitions', () => {
  it('fade in/out alpha', () => {
    expect(transitionFx({ type: 'fade', duration: 1 }, null, 0, 5).alpha).toBe(0);
    expect(transitionFx({ type: 'fade', duration: 1 }, null, 1.5, 5).alpha).toBe(1);
    expect(transitionFx(null, { type: 'fade', duration: 1 }, 5, 5).alpha).toBe(0);
  });
  it('slide moves from the edge, wipe reveals', () => {
    expect(transitionFx({ type: 'slide-left', duration: 1 }, null, 0, 5).dx).toBe(1);
    expect(transitionFx({ type: 'wipe', duration: 1 }, null, 0.5, 5).wipe).toEqual([0, 0.5]);
  });
});

describe('image clips, layers and tracks', () => {
  it('adds an image on the overlay track above video with a 5 s duration', () => {
    let p = newProject('t');
    p = { ...p, assets: [video('v'), image('i')] };
    p = addAssetClip(p, p.assets[0]).project;
    const o = overlayTrack(p);
    p = addAssetClip(o.project, p.assets[1], { trackId: o.trackId, start: 2 }).project;
    const videoTracks = p.tracks.filter((t) => t.type === 'video');
    expect(videoTracks[0].name).toBe('Overlay');
    const img = clipsOf(p).find((c) => c.type === 'image') as ImageClip;
    expect(img.start).toBe(2);
    expect(clipDuration(img)).toBe(5);
    // split and trim behave like duration clips
    const s = splitClip(p, img.id, 4);
    expect(clipsOf(s.project).filter((c) => c.type === 'image').map(clipDuration)).toEqual([2, 3]);
    const t = trimClip(p, img.id, 'end', 3);
    expect(clipDuration(clipsOf(t).find((c) => c.id === img.id)!)).toBeCloseTo(1);
  });
  it('removing a LUT asset clears it from clips but keeps the clips', () => {
    let p = newProject('t');
    p = { ...p, assets: [video('v'), { ...image('lut'), kind: 'lut' }] };
    p = addAssetClip(p, p.assets[0]).project;
    const id = clipsOf(p)[0].id;
    p = updateClip<VideoClip>(p, id, { adjustments: { ...defaultAdjustments(), lutAssetId: 'lut' } });
    p = removeAsset(p, 'lut');
    expect((clipsOf(p)[0] as VideoClip).adjustments.lutAssetId).toBeNull();
  });
  it('solo makes only soloed tracks audible', () => {
    let p = newProject('t');
    const [, v, a] = p.tracks;
    expect(audibleTrackIds(p)).toEqual(new Set([v.id, a.id]));
    p = updateTrack(p, a.id, { solo: true });
    expect(audibleTrackIds(p)).toEqual(new Set([a.id]));
  });
  it('cross dissolve overlaps the two clips and fades the second in', () => {
    let p = newProject('t');
    p = { ...p, assets: [video('a', 4), video('b', 4)] };
    p = addAssetClip(p, p.assets[0]).project;
    p = addAssetClip(p, p.assets[1]).project;
    const second = clipsOf(p).find((c) => c.type === 'video' && c.assetId === 'b')!;
    const r = addCrossDissolve(p, second.id, 1)!;
    const b = clipsOf(r).find((c) => c.id === second.id) as VideoClip;
    expect(b.start).toBeCloseTo(3);
    expect(b.transitionIn).toEqual({ type: 'dissolve', duration: 1 });
    expect(addCrossDissolve(p, clipsOf(p)[0].id, 1)).toBeNull(); // first clip has no neighbour
  });
});

describe('migration from v1 projects', () => {
  it('fills new fields without losing data', () => {
    const v1 = {
      id: 'p', name: 'old', createdAt: 0, updatedAt: 0, version: 1, settings: { width: 1920, height: 1080, fps: 30, background: '#000' }, assets: [],
      tracks: [{ id: 't', type: 'video', name: 'Video 1', muted: false, hidden: false, clips: [{ id: 'c', type: 'video', start: 1, assetId: 'a', in: 0, out: 2, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, adjustments: { brightness: 20, contrast: 0, saturation: 0, exposure: 0, blur: 0, filter: 'none' }, transform: { scale: 1, x: 5, y: 0, rotation: 0, flipH: false, crop: { left: 0, top: 0, right: 0, bottom: 0 } } }] }],
    } as unknown as Project;
    const m = migrateProject(v1);
    const c = m.tracks[0].clips[0] as VideoClip;
    expect(m.version).toBe(2);
    expect(m.tracks[0].locked).toBe(false);
    expect(c.adjustments.brightness).toBe(20);
    expect(c.adjustments.temperature).toBe(0);
    expect(c.adjustments.curves.master).toEqual([0.25, 0.5, 0.75]);
    expect(c.transform.x).toBe(5);
    expect(c.transform.opacity).toBe(1);
    expect(c.keyframes).toEqual({});
    expect(c.preservePitch).toBe(true);
  });
});

describe('colour', () => {
  it('parses a .cube LUT', () => {
    const cube = ['TITLE "x"', 'LUT_3D_SIZE 2', '0 0 0', '1 0 0', '0 1 0', '1 1 0', '0 0 1', '1 0 1', '0 1 1', '1 1 1'].join('\n');
    const l = parseCube(cube);
    expect(l.size).toBe(2);
    expect(Array.from(l.data.slice(0, 6))).toEqual([0, 0, 0, 255, 0, 0]);
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0')).toThrow(/incomplete/);
    expect(() => parseCube('LUT_1D_SIZE 2')).toThrow(/1D/);
  });
  it('identity curve is a straight line; raised midpoint brightens', () => {
    const id = curveTable([0.25, 0.5, 0.75]);
    expect(id[128]).toBeCloseTo(128 / 255, 2);
    expect(curveTable([0.35, 0.65, 0.85])[128]).toBeGreaterThan(0.6);
    expect(curvesTexture({ master: [0.25, 0.5, 0.75], r: [0.25, 0.5, 0.75], g: [0.25, 0.5, 0.75], b: [0.25, 0.5, 0.75] })[4 * 200]).toBe(200);
  });
  it('grading is only needed when a grading control is used', () => {
    expect(needsGrading(defaultAdjustments())).toBe(false);
    expect(needsGrading({ ...defaultAdjustments(), temperature: 10 })).toBe(true);
    expect(needsGrading({ ...defaultAdjustments(), brightness: 50 })).toBe(false);
  });
});

import { removeSourceRanges, splitAtTimes } from '../../src/engine/timeline';
describe('smart edits', () => {
  it('removes silent ranges and ripples later clips', () => {
    let p = newProject('t');
    p = { ...p, assets: [video('a', 10), video('b', 3)] };
    p = addAssetClip(p, p.assets[0]).project;
    p = addAssetClip(p, p.assets[1]).project;
    const a = clipsOf(p)[0];
    const r = removeSourceRanges(p, a.id, [[2, 4], [7, 8]]);
    expect(r.removed).toBeCloseTo(3);
    expect(r.pieces).toBe(3);
    const v = clipsOf(r.project).filter((c) => c.type === 'video') as VideoClip[];
    expect(v.map((c) => [c.start, c.in, c.out])).toEqual([[0, 0, 2], [2, 4, 7], [5, 8, 10], [7, 0, 3]]);
  });
  it('splits at several times', () => {
    let p = newProject('t');
    p = { ...p, assets: [video('a', 10)] };
    p = addAssetClip(p, p.assets[0]).project;
    const r = splitAtTimes(p, clipsOf(p)[0].id, [6, 3]);
    expect(r.count).toBe(2);
    expect(clipsOf(r.project).map((c) => c.start)).toEqual([0, 3, 6]);
  });
});

import { sampleLut } from '../../src/engine/color';
describe('CPU LUT sampling', () => {
  it('identity and invert LUTs', () => {
    const n = 5, id = new Uint8Array(n * n * n * 3), inv = new Uint8Array(n * n * n * 3);
    for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
      const i = ((b * n + g) * n + r) * 3;
      id[i] = (r / 4) * 255; id[i + 1] = (g / 4) * 255; id[i + 2] = (b / 4) * 255;
      inv[i] = 255 - id[i]; inv[i + 1] = 255 - id[i + 1]; inv[i + 2] = 255 - id[i + 2];
    }
    const a = sampleLut({ size: n, data: id }, 0.3, 0.6, 0.9);
    a.forEach((v, k) => expect(v).toBeCloseTo([0.3, 0.6, 0.9][k], 2));
    const b = sampleLut({ size: n, data: inv }, 0.3, 0.6, 1);
    b.forEach((v, k) => expect(v).toBeCloseTo([0.7, 0.4, 0][k], 2));
  });
});
