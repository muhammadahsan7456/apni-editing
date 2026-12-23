import { describe, expect, it } from 'vitest';
import { FilterChain, coeffs, fxChain } from '../../src/utils/biquad';
import { newProject } from '../../src/services/projects';
import { detachAudio, duckFactor, defaultAudioFx, defaultAdjustments, defaultTransform } from '../../src/engine/timeline';
import type { AudioClip, Project, VideoClip } from '../../src/types/project';

const SR = 48000;
/** Steady-state gain of a filter chain for a sine at f. */
function gainAt(chain: FilterChain, f: number) {
  const n = SR; // 1 s
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * f * i) / SR);
  chain.process(x, 0);
  let peak = 0;
  for (let i = n / 2; i < n; i++) peak = Math.max(peak, Math.abs(x[i]));
  return peak;
}
const db = (g: number) => 20 * Math.log10(g);

describe('biquad EQ (export side, matches Web Audio formulas)', () => {
  it('low shelf, peak and high shelf hit their gains', () => {
    expect(db(gainAt(new FilterChain([{ type: 'lowshelf', freq: 120, gain: 6, q: Math.SQRT1_2 }], SR), 30))).toBeCloseTo(6, 0);
    expect(db(gainAt(new FilterChain([{ type: 'lowshelf', freq: 120, gain: 6, q: Math.SQRT1_2 }], SR), 5000))).toBeCloseTo(0, 0);
    expect(db(gainAt(new FilterChain([{ type: 'peaking', freq: 1000, gain: -12, q: 1 }], SR), 1000))).toBeCloseTo(-12, 0);
    expect(db(gainAt(new FilterChain([{ type: 'highshelf', freq: 8000, gain: 5, q: Math.SQRT1_2 }], SR), 18000))).toBeCloseTo(5, 0);
  });
  it('clean-up removes rumble and hiss but keeps the voice band', () => {
    const chain = () => new FilterChain(fxChain({ ...defaultAudioFx(), cleanup: true }), SR);
    expect(db(gainAt(chain(), 30))).toBeLessThan(-15);
    expect(db(gainAt(chain(), 1000))).toBeGreaterThan(-0.5);
    expect(db(gainAt(chain(), 20000))).toBeLessThan(-6);
  });
  it('neutral settings add no filters; coefficients are normalised', () => {
    expect(fxChain(undefined)).toEqual([]);
    expect(fxChain(defaultAudioFx())).toEqual([]);
    const c = coeffs({ type: 'peaking', freq: 1000, gain: 0, q: 1 }, SR);
    expect(c.b0).toBeCloseTo(1); expect(c.b1).toBeCloseTo(c.a1); expect(c.b2).toBeCloseTo(c.a2);
  });
  it('keeps filter state across blocks (no clicks at window edges)', () => {
    const whole = new FilterChain([{ type: 'lowshelf', freq: 120, gain: 6, q: Math.SQRT1_2 }], SR);
    const split = new FilterChain([{ type: 'lowshelf', freq: 120, gain: 6, q: Math.SQRT1_2 }], SR);
    const a = new Float32Array(1000).map((_, i) => Math.sin(i / 7));
    const b = a.slice();
    whole.process(a, 0);
    split.process(b.subarray(0, 400), 0); split.process(b.subarray(400), 0);
    for (let i = 0; i < 1000; i++) expect(b[i]).toBeCloseTo(a[i], 6);
  });
});

function project(): Project {
  const p = newProject('t');
  p.assets = [
    { id: 'va', name: 'v.webm', kind: 'video', mimeType: 'video/webm', size: 1, duration: 4, width: 640, height: 360, hasAudio: true },
    { id: 'ma', name: 'm.ogg', kind: 'audio', mimeType: 'audio/ogg', size: 1, duration: 6, hasAudio: true },
  ] as Project['assets'];
  const v: VideoClip = { id: 'v', type: 'video', assetId: 'va', start: 0, in: 0, out: 4, speed: 1, volume: 0.8, muted: false, fadeIn: 0.2, fadeOut: 0, preservePitch: true,
    adjustments: defaultAdjustments(), transform: defaultTransform(), keyframes: {}, transitionIn: null, transitionOut: null };
  const m: AudioClip = { id: 'm', type: 'audio', assetId: 'ma', start: 0, in: 0, out: 6, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, preservePitch: true, audioFx: { ...defaultAudioFx(), duck: 12 } };
  p.tracks.find((t) => t.type === 'video')!.clips = [v];
  p.tracks.find((t) => t.type === 'audio')!.clips = [m];
  return p;
}

describe('ducking', () => {
  it('lowers the ducking clip while other audio plays, with ramps', () => {
    const p = project();
    const m = p.tracks.find((t) => t.type === 'audio')!.clips[0] as AudioClip;
    expect(duckFactor(p, m, 2)).toBeCloseTo(Math.pow(10, -12 / 20), 5);
    expect(duckFactor(p, m, 5)).toBe(1); // video ended at 4 s (+0.3 s ramp)
    expect(duckFactor(p, m, 4.15)).toBeGreaterThan(0.25);
    expect(duckFactor(p, m, 4.15)).toBeLessThan(1);
    const v = p.tracks.find((t) => t.type === 'video')!.clips[0] as VideoClip;
    expect(duckFactor(p, v, 2)).toBe(1); // clips without duck are untouched
  });
});

describe('detach audio', () => {
  it('copies timing to an audio clip, mutes the video clip and groups them', () => {
    const p = project();
    p.tracks.find((t) => t.type === 'audio')!.clips = [];
    const r = detachAudio(p, 'v');
    const v = r.project.tracks.find((t) => t.type === 'video')!.clips[0] as VideoClip;
    const a = r.project.tracks.flatMap((t) => t.clips).find((c) => c.id === r.audioId) as AudioClip;
    expect(v.muted).toBe(true);
    expect(a).toMatchObject({ type: 'audio', assetId: 'va', start: 0, in: 0, out: 4, volume: 0.8, fadeIn: 0.2 });
    expect(a.groupId).toBe(v.groupId);
    expect(detachAudio(r.project, 'v').audioId).toBeNull(); // already muted
  });
  it('adds an audio track when the existing one is busy', () => {
    const r = detachAudio(project(), 'v');
    expect(r.project.tracks.filter((t) => t.type === 'audio')).toHaveLength(2);
  });
});

import { normalizeGain, LOUDNESS_TARGET_DB } from '../../src/engine/timeline';
describe('loudness normalisation', () => {
  it('raises quiet clips, lowers loud ones, and protects the peak', () => {
    expect(LOUDNESS_TARGET_DB).toBe(-18);
    expect(normalizeGain(-24, -10)).toBeCloseTo(2, 1); // +6 dB → 2.0 (cap)
    expect(normalizeGain(-12, -1.5)).toBeCloseTo(0.5, 1); // −6 dB
    expect(normalizeGain(-21, -2)).toBeCloseTo(1.12, 2); // peak room limits +3 dB to +1 dB
    expect(normalizeGain(-60, -50)).toBe(2);
  });
});
