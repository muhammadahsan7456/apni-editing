import { describe, expect, it } from 'vitest';
import { needsGrading, proGradePixel, proParams } from '../../src/engine/color';
import { defaultAdjustments } from '../../src/engine/timeline';
import type { Adjustments } from '../../src/types/project';

const run = (a: Partial<Adjustments>, rgb: [number, number, number]) => {
  const px: [number, number, number] = [...rgb];
  proGradePixel(px, proParams({ ...defaultAdjustments(), ...a }));
  return px;
};
const sat = (c: number[]) => Math.max(...c) - Math.min(...c);

describe('colour workspace maths (CPU twin of the shader)', () => {
  it('is neutral by default and does not trigger grading', () => {
    expect(proParams(defaultAdjustments()).active).toBe(false);
    expect(needsGrading(defaultAdjustments())).toBe(false);
    expect(run({}, [0.2, 0.5, 0.8]).map((v) => +v.toFixed(6))).toEqual([0.2, 0.5, 0.8]);
  });
  it('whites and blacks move the white and black points', () => {
    expect(run({ whites: 100 }, [0.8, 0.8, 0.8])[0]).toBeCloseTo(0.8 / 0.85, 4);
    expect(run({ blacks: -100 }, [0.1, 0.1, 0.1])[0]).toBe(0); // crushed
    expect(run({ blacks: 100 }, [0, 0, 0])[0]).toBeGreaterThan(0.1); // lifted
    expect(needsGrading({ ...defaultAdjustments(), whites: 10 })).toBe(true);
  });
  it('vibrance boosts muted colours more than saturated ones', () => {
    const muted: [number, number, number] = [0.5, 0.45, 0.4], vivid: [number, number, number] = [0.9, 0.1, 0.1];
    const gm = sat(run({ vibrance: 100 }, muted)) / sat(muted);
    const gv = sat(run({ vibrance: 100 }, vivid)) / sat(vivid);
    expect(gm).toBeGreaterThan(1.8);
    expect(gv).toBeLessThan(gm);
  });
  it('HSL changes only the chosen colour band and leaves greys alone', () => {
    const hsl = { h: [0, 0, 0, 0, 0, 0], s: [-100, 0, 0, 0, 0, 0], l: [0, 0, 0, 0, 0, 0] };
    const red = run({ hsl }, [0.9, 0.1, 0.1]);
    const blue = run({ hsl }, [0.1, 0.1, 0.9]);
    expect(sat(red)).toBeLessThan(0.05); // red desaturated
    expect(sat(blue)).toBeCloseTo(0.8, 3); // blue untouched
    expect(run({ hsl }, [0.5, 0.5, 0.5])).toEqual([0.5, 0.5, 0.5]);
    const shifted = run({ hsl: { h: [30, 0, 0, 0, 0, 0], s: [0, 0, 0, 0, 0, 0], l: [0, 0, 0, 0, 0, 0] } }, [0.9, 0.1, 0.1]);
    expect(shifted[1]).toBeGreaterThan(0.3); // red moved towards orange/yellow
  });
  it('colour wheels tint shadows and highlights separately', () => {
    const w = { shadows: [240, 100] as [number, number], midtones: [0, 0] as [number, number], highlights: [0, 0] as [number, number] };
    const dark = run({ wheels: w }, [0.1, 0.1, 0.1]);
    const light = run({ wheels: w }, [0.95, 0.95, 0.95]);
    expect(dark[2] - dark[0]).toBeGreaterThan(0.15); // shadows turn blue
    expect(Math.abs(light[2] - light[0])).toBeLessThan(0.02); // highlights barely change
  });
});
