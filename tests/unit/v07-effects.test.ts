import { describe, expect, it } from 'vitest';
import { buildFilter } from '../../src/engine/render';
import { animatedAdjustments, transitionFx, withoutDisabled } from '../../src/engine/animation';
import { defaultAdjustments, defaultTransform } from '../../src/engine/timeline';
import { migrateProject } from '../../src/services/projects';
import type { VideoClip } from '../../src/types/project';

const clip = (adj: Partial<ReturnType<typeof defaultAdjustments>>, keyframes = {}): VideoClip => ({
  id: 'c', type: 'video', assetId: 'a', start: 0, in: 0, out: 4, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, preservePitch: true,
  adjustments: { ...defaultAdjustments(), ...adj }, transform: defaultTransform(), keyframes, transitionIn: null, transitionOut: null,
});

describe('effects stack', () => {
  it('builds filters for grayscale, sepia and hue shift', () => {
    const f = buildFilter({ ...defaultAdjustments(), grayscale: 100, sepia: 40, hue: -30 });
    expect(f).toContain('grayscale(100%)');
    expect(f).toContain('sepia(40%)');
    expect(f).toContain('hue-rotate(-30deg)');
    expect(buildFilter(defaultAdjustments())).toBe('none');
  });
  it('disabled effects render neutral but keep their settings', () => {
    const a = { ...defaultAdjustments(), blur: 6, grayscale: 100, glow: 40, disabled: ['grayscale', 'glow'] as const };
    const w = withoutDisabled({ ...a, disabled: [...a.disabled] });
    expect(w.grayscale).toBe(0);
    expect(w.glow).toBe(0);
    expect(w.blur).toBe(6);
    const c = clip({ grayscale: 100, disabled: ['grayscale'] });
    expect(animatedAdjustments(c, 1).grayscale).toBe(0);
    expect(c.adjustments.grayscale).toBe(100); // the stored value is untouched
  });
  it('a disabled keyframed effect stays off', () => {
    const c = clip({ disabled: ['brightness'] }, { brightness: [{ t: 0, v: 80, ease: 'linear' }] });
    expect(animatedAdjustments(c, 0.5).brightness).toBe(0);
  });
  it('blur transition blurs and fades in, then clears', () => {
    const tr = { type: 'blur' as const, duration: 1 };
    expect(transitionFx(tr, null, 0, 4).blur).toBeCloseTo(24);
    expect(transitionFx(tr, null, 0.5, 4).blur).toBeGreaterThan(0);
    expect(transitionFx(tr, null, 1.2, 4).blur).toBe(0);
    expect(transitionFx(null, tr, 3.99, 4).blur).toBeGreaterThan(20);
  });
  it('older projects get the new effect fields at 0 when opened', () => {
    const old = clip({});
    // simulate a project saved before glow/grayscale/sepia/hue existed
    const a = old.adjustments as unknown as Record<string, unknown>;
    delete a.glow; delete a.grayscale; delete a.sepia; delete a.hue;
    const p = migrateProject({ id: 'p', name: 'old', createdAt: 0, updatedAt: 0, version: 2, settings: { width: 1920, height: 1080, fps: 30, background: '#000' }, assets: [], tracks: [{ id: 't', type: 'video', name: 'Video 1', muted: false, hidden: false, locked: false, solo: false, clips: [old] }] });
    const m = p.tracks[0].clips[0] as VideoClip;
    expect([m.adjustments.glow, m.adjustments.grayscale, m.adjustments.sepia, m.adjustments.hue]).toEqual([0, 0, 0, 0]);
  });
});

import { chromaParams, chromaPixel } from '../../src/engine/chroma';
describe('chroma key', () => {
  const p = chromaParams({ color: '#00ff00', similarity: 0.4, smoothness: 0.08, spill: 0.4 });
  it('keys out the screen colour and keeps other colours', () => {
    expect(chromaPixel([0, 1, 0], p)).toBe(0);
    expect(chromaPixel([0.1, 0.85, 0.15], p)).toBe(0); // slightly uneven green screen
    expect(chromaPixel([1, 0, 0], p)).toBe(1);
    expect(chromaPixel([0.9, 0.7, 0.6], p)).toBe(1); // skin tone
    expect(chromaPixel([0.5, 0.5, 0.5], p)).toBe(1); // grey
  });
  it('spill removal pulls green out of soft edges', () => {
    const c: [number, number, number] = [0.2, 0.8, 0.25]; // green-tinted edge pixel
    const a = chromaPixel(c, chromaParams({ color: '#00ff00', similarity: 0.2, smoothness: 0.5, spill: 1 }));
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(1);
    expect(c[1] - c[0]).toBeLessThan(0.45); // was 0.6 before spill removal
  });
});

import { clampRatio, presetSize } from '../../src/services/exporter';
import { newProject as np } from '../../src/services/projects';
describe('export studio sizes', () => {
  it('custom ratios are clamped and produce even sizes on the preset short side', () => {
    expect(clampRatio({ w: 21, h: 9 })).toEqual({ w: 21, h: 9 });
    expect(clampRatio({ w: 10, h: 1 })).toEqual({ w: 4, h: 1 });
    expect(clampRatio({ w: 0, h: 0 })).toEqual({ w: 1, h: 1 });
    const p = np('t');
    expect(presetSize(p, '1080p', 'custom', { w: 21, h: 9 })).toEqual({ width: 2520, height: 1080 });
    expect(presetSize(p, '720p', 'custom', { w: 4, h: 5 })).toEqual({ width: 720, height: 900 });
    expect(presetSize(p, '1080p', '9:16')).toEqual({ width: 1080, height: 1920 });
  });
});
