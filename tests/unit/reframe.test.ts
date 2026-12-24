import { describe, it, expect } from 'vitest';
import { buildReframe, cameraPath, coverScale, offsetFor, reframeBlocker, type ReframeSettings, type SubjectSample } from '../../src/engine/reframe';
import { defaultTransform } from '../../src/engine/timeline';

const clip = { in: 0, out: 4, speed: 1, transform: defaultTransform() };
const base = (samples: SubjectSample[], over: Partial<ReframeSettings> = {}): ReframeSettings => ({ enabled: true, in: 0, out: 4, w: 1080, h: 1920, samples, zoom: 1, shiftX: 0, shiftY: 0, follow: 0.5, lost: 0, ...over });
const line = (n = 20): SubjectSample[] => Array.from({ length: n }, (_, i) => ({ t: i * 0.2, cx: 0.1 + (0.8 * i) / (n - 1), cy: 0.5, conf: 1 }));

describe('smart reframe maths', () => {
  it('cover scale fills 9:16 from 16:9 and is 1 when shapes match', () => {
    expect(coverScale({ bw: 1920, bh: 1080, W: 1080, H: 1920 }, 1)).toBeCloseTo((1920 / 1080) * (1920 / 1080), 3);
    expect(coverScale({ bw: 1920, bh: 1080, W: 1920, H: 1080 }, 1)).toBeCloseTo(1, 5);
    expect(coverScale({ bw: 1920, bh: 1080, W: 1920, H: 1080 }, 1.5)).toBeCloseTo(1.5, 5);
  });
  it('never shows empty edges (offset clamped) and centres the subject', () => {
    const g = { bw: 1920, bh: 1080, W: 1080, H: 1920 };
    const s = coverScale(g, 1);
    const dw = 1920 * Math.min(1080 / 1920, 1920 / 1080) * s; // picture width in project px
    const left = offsetFor(g, s, 0, 0.5, 0, 0, false);
    expect(left.x).toBeCloseTo((dw - 1080) / 2, 3);
    const mid = offsetFor(g, s, 0.5, 0.5, 0, 0, false);
    expect(mid.x).toBeCloseTo(0, 5);
    const flipped = offsetFor(g, s, 0, 0.5, 0, 0, true);
    expect(flipped.x).toBeCloseTo(-(dw - 1080) / 2, 3);
  });
  it('follows a moving subject left to right', () => {
    const r = buildReframe(clip, base(line()), 1280, 720);
    expect(r.found).toBe(true);
    expect(r.x.length).toBeGreaterThan(5);
    expect(r.x[0].v).toBeGreaterThan(0); // subject on the left: picture shifted right
    expect(r.x[r.x.length - 1].v).toBeLessThan(0);
    for (let i = 1; i < r.x.length; i++) expect(r.x[i].t).toBeGreaterThan(r.x[i - 1].t);
  });
  it('holds through a short loss, then eases home, and reports the lost share', () => {
    const s = line(25).map((x, i) => (i >= 8 && i < 20 ? { ...x, conf: 0 } : x));
    const { path, lost } = cameraPath(s, 0.5);
    expect(lost).toBeCloseTo(12 / 25, 3);
    const at = (t: number) => path.find((p) => Math.abs(p.t - t) < 1e-6)!;
    expect(Math.abs(at(2.0).cx - at(1.6).cx)).toBeLessThan(0.1); // holding
    expect(path.every((p) => Number.isFinite(p.cx) && p.cx >= 0 && p.cx <= 1)).toBe(true);
  });
  it('stays centred when nothing was found', () => {
    const r = buildReframe(clip, base(line(10).map((x) => ({ ...x, conf: 0 }))), 1280, 720);
    expect(r.found).toBe(false);
    expect(r.lost).toBe(1);
    r.x.forEach((k) => expect(k.v).toBe(0));
  });
  it('maps source time to clip time with speed, and manual shift moves the frame', () => {
    const fast = buildReframe({ ...clip, speed: 2 }, base(line()), 1280, 720);
    expect(fast.x[fast.x.length - 1].t).toBeLessThanOrEqual(2.0001);
    const a = buildReframe(clip, base(line(), { zoom: 2 }), 1280, 720);
    const b = buildReframe(clip, base(line(), { zoom: 2, shiftX: 0.1 }), 1280, 720);
    const mid = Math.floor(a.x.length / 2);
    expect(b.x[mid].v).toBeGreaterThan(a.x[mid].v);
  });
  it('refuses rotated clips', () => {
    expect(reframeBlocker({ transform: { ...defaultTransform(), rotation: 90 } })).toMatch(/rotation/);
    expect(reframeBlocker(clip)).toBeNull();
  });
});
