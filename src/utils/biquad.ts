/**
 * Biquad filters (RBJ Audio EQ Cookbook, the same formulas Web Audio's BiquadFilterNode uses
 * with Q = 1/√2 / shelf slope 1). Used by the exporter so the exported audio matches what the
 * preview's BiquadFilterNodes play.
 */
import type { AudioFx } from '../types/project';

export type BiquadType = 'lowshelf' | 'highshelf' | 'peaking' | 'highpass' | 'lowpass';
export interface BiquadSpec { type: BiquadType; freq: number; gain: number; q: number }
export interface Coeffs { b0: number; b1: number; b2: number; a1: number; a2: number }

export function coeffs({ type, freq, gain, q }: BiquadSpec, sr: number): Coeffs {
  const w = (2 * Math.PI * freq) / sr, cw = Math.cos(w), sw = Math.sin(w);
  const A = Math.pow(10, gain / 40);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === 'peaking') {
    const al = sw / (2 * q);
    b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A;
  } else if (type === 'lowshelf' || type === 'highshelf') {
    const al = (sw / 2) * Math.sqrt(2); // shelf slope S = 1
    const k = 2 * Math.sqrt(A) * al;
    if (type === 'lowshelf') {
      b0 = A * (A + 1 - (A - 1) * cw + k); b1 = 2 * A * (A - 1 - (A + 1) * cw); b2 = A * (A + 1 - (A - 1) * cw - k);
      a0 = A + 1 + (A - 1) * cw + k; a1 = -2 * (A - 1 + (A + 1) * cw); a2 = A + 1 + (A - 1) * cw - k;
    } else {
      b0 = A * (A + 1 + (A - 1) * cw + k); b1 = -2 * A * (A - 1 + (A + 1) * cw); b2 = A * (A + 1 + (A - 1) * cw - k);
      a0 = A + 1 - (A - 1) * cw + k; a1 = 2 * (A - 1 - (A + 1) * cw); a2 = A + 1 - (A - 1) * cw - k;
    }
  } else {
    const al = sw / (2 * q);
    if (type === 'highpass') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; }
    else { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; }
    a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

export const Q = Math.SQRT1_2;

/** The filter chain an AudioFx describes (empty when neutral). */
export function fxChain(fx: AudioFx | undefined): BiquadSpec[] {
  if (!fx) return [];
  const out: BiquadSpec[] = [];
  if (fx.cleanup) out.push({ type: 'highpass', freq: 80, gain: 0, q: Q });
  if (fx.eq.low) out.push({ type: 'lowshelf', freq: 120, gain: fx.eq.low, q: Q });
  if (fx.eq.mid) out.push({ type: 'peaking', freq: 1000, gain: fx.eq.mid, q: 1 });
  if (fx.eq.high) out.push({ type: 'highshelf', freq: 8000, gain: fx.eq.high, q: Q });
  if (fx.cleanup) out.push({ type: 'lowpass', freq: 12000, gain: 0, q: Q });
  return out;
}

/** Stateful stereo filter chain: process consecutive blocks with continuous filter state. */
export class FilterChain {
  private c: Coeffs[];
  private z: Float64Array[]; // per filter, per channel: x1, x2, y1, y2
  constructor(specs: BiquadSpec[], sr: number) {
    this.c = specs.map((s) => coeffs(s, sr));
    this.z = specs.map(() => new Float64Array(8));
  }
  get empty() { return this.c.length === 0; }
  process(ch: Float32Array, channel: 0 | 1) {
    for (let f = 0; f < this.c.length; f++) {
      const { b0, b1, b2, a1, a2 } = this.c[f];
      const z = this.z[f], o = channel * 4;
      let x1 = z[o], x2 = z[o + 1], y1 = z[o + 2], y2 = z[o + 3];
      for (let i = 0; i < ch.length; i++) {
        const x = ch[i];
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        ch[i] = y;
      }
      z[o] = x1; z[o + 1] = x2; z[o + 2] = y1; z[o + 3] = y2;
    }
  }
}
