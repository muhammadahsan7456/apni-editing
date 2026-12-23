/**
 * Chroma key (green / blue screen): distance in the CbCr colour plane from the key colour, like
 * common broadcast keyers. Pixels close to the key become transparent; a soft edge and spill
 * suppression (pull the key colour out of edges) keep hair and outlines natural.
 * The same maths runs in the WebGL shader (engine/color.ts) and here on the CPU.
 */
import type { ChromaKey } from '../types/project';

export function hexToRgb01(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const cb = (r: number, g: number, b: number) => -0.168736 * r - 0.331264 * g + 0.5 * b;
const cr = (r: number, g: number, b: number) => 0.5 * r - 0.418688 * g - 0.081312 * b;

export function chromaActive(k: ChromaKey | null | undefined): k is ChromaKey {
  return !!k && k.enabled !== false;
}

/** Shader-ready numbers: key Cb/Cr, similarity, smoothness, spill. */
export function chromaParams(k: ChromaKey) {
  const [r, g, b] = hexToRgb01(k.color);
  return { kcb: cb(r, g, b), kcr: cr(r, g, b), sim: Math.max(0.001, k.similarity), smooth: Math.max(0.001, k.smoothness), spill: Math.max(0, Math.min(1, k.spill)), key: [r, g, b] as const };
}

/** Alpha (0..1) and spill-corrected colour for one pixel (in place). */
export function chromaPixel(c: [number, number, number], p: ReturnType<typeof chromaParams>): number {
  const [r, g, b] = c;
  const d = Math.hypot(cb(r, g, b) - p.kcb, cr(r, g, b) - p.kcr);
  const a = Math.min(1, Math.max(0, (d - p.sim * 0.5) / (p.smooth * 0.5)));
  if (p.spill > 0 && a < 1) {
    // desaturate towards luma where the key colour leaks into the edge
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const k = p.spill * (1 - a);
    c[0] = r + (l - r) * k; c[1] = g + (l - g) * k; c[2] = b + (l - b) * k;
  }
  return a;
}

export const CHROMA_GLSL = `
uniform float u_ckOn; uniform vec2 u_ckKey; uniform vec3 u_ckP; // sim, smooth, spill
float chromaKey(inout vec3 c) {
  if (u_ckOn < 0.5) return 1.0;
  float cbv = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float crv = 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  float d = distance(vec2(cbv, crv), u_ckKey);
  float a = clamp((d - u_ckP.x * 0.5) / (u_ckP.y * 0.5), 0.0, 1.0);
  if (u_ckP.z > 0.0 && a < 1.0) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, vec3(l), u_ckP.z * (1.0 - a)); }
  return a;
}`;
