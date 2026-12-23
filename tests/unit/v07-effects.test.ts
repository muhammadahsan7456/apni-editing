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
