/**
 * Background removal (pure helpers + compositing). A clip's background removal is a *matte video*:
 * a grey-scale copy of the clip's range made on the device by a segmentation model, where white =
 * keep (the subject) and black = remove. Preview and export decode the matte next to the clip and
 * use it as the clip's alpha, so both draw exactly the same cut-out.
 */
import type { BackgroundRemoval } from '../types/project';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const MATTE_MODEL = {
  name: 'MODNet (portrait matting)',
  id: 'Xenova/modnet',
  sizeMb: 6.6,
  licence: 'Apache-2.0 (MODNet model and transformers.js, ONNX Runtime)',
  source: 'huggingface.co',
};

export const MATTE_QUALITY = {
  /** `model` = the model's input size (shortest side); `long` = the stored matte's long side. */
  fast: { long: 320, model: 256, maxFps: 15, label: 'Fast' },
  best: { long: 512, model: 512, maxFps: 30, label: 'Best' },
} as const;
export type MatteQuality = keyof typeof MATTE_QUALITY;
/** Longest source range (seconds) processed in one go. */
export const MAX_MATTE_SECONDS = 120;

export function bgActive(b: BackgroundRemoval | null | undefined): b is BackgroundRemoval {
  return !!b && b.enabled !== false && !!b.matteAssetId;
}

/** Matte size for a source size: long side = `long`, even numbers, aspect kept. */
export function matteSize(w: number, h: number, long: number) {
  const k = Math.min(1, long / Math.max(w, h));
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return { width: even(w), height: even(h) };
}

/** Matte frame rate: the source rate, capped by the quality setting. */
export function matteFps(sourceFps: number, q: MatteQuality) {
  return Math.max(5, Math.min(MATTE_QUALITY[q].maxFps, Math.round(sourceFps || 30)));
}

/**
 * Edge refinement: maps a matte value 0..255 to alpha 0..255. `shift` (-1..1) grows (−) or shrinks (+)
 * the kept area; `softness` (0..1) is the edge width (0 = hard).
 */
export function refineLut(shift: number, softness: number): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  const c = 0.5 + Math.max(-1, Math.min(1, shift)) * 0.4;
  const w = 0.02 + Math.max(0, Math.min(1, softness)) * 0.98;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    const y = Math.max(0, Math.min(1, (x - c) / w + 0.5));
    lut[i] = Math.round(y * 255);
  }
  return lut;
}

/** Temporal smoothing of consecutive mattes (reduces flicker): out = cur·(1−k) + prev·k. */
export function smoothMatte(cur: Uint8Array | Uint8ClampedArray, prev: Uint8Array | Uint8ClampedArray | null, k = 0.25) {
  if (!prev || prev.length !== cur.length) return;
  for (let i = 0; i < cur.length; i++) cur[i] = Math.round(cur[i] * (1 - k) + prev[i] * k);
}

let alphaCanvas: OffscreenCanvas | null = null;
let readCanvas: OffscreenCanvas | null = null;
let lutCache: { key: string; lut: Uint8ClampedArray } | null = null;

/**
 * Turn a decoded matte frame (grey picture) into an alpha-only canvas of the same size
 * (white → opaque), with edge refinement and optional invert.
 */
export function matteAlpha(img: CanvasImageSource, w: number, h: number, b: BackgroundRemoval): OffscreenCanvas | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  if (!readCanvas) readCanvas = new OffscreenCanvas(w, h);
  if (!alphaCanvas) alphaCanvas = new OffscreenCanvas(w, h);
  if (readCanvas.width !== w || readCanvas.height !== h) { readCanvas.width = w; readCanvas.height = h; }
  if (alphaCanvas.width !== w || alphaCanvas.height !== h) { alphaCanvas.width = w; alphaCanvas.height = h; }
  const rc = readCanvas.getContext('2d', { willReadFrequently: true })!;
  rc.clearRect(0, 0, w, h);
  rc.drawImage(img, 0, 0, w, h);
  const d = rc.getImageData(0, 0, w, h);
  const key = `${b.shift ?? 0}|${b.softness ?? 0.3}`;
  if (lutCache?.key !== key) lutCache = { key, lut: refineLut(b.shift ?? 0, b.softness ?? 0.3) };
  const lut = lutCache.lut;
  const px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    let a = lut[px[i + 1]]; // green ≈ luma for a grey picture
    if (b.invert) a = 255 - a;
    px[i] = px[i + 1] = px[i + 2] = 255; px[i + 3] = a;
  }
  const ac = alphaCanvas.getContext('2d')!;
  ac.putImageData(d, 0, 0);
  return alphaCanvas;
}

/** Keep only the matte's opaque part of what is already drawn in `ctx` (a w×h box at 0,0), cropped like the clip. */
export function applyMatte(ctx: Ctx2D, w: number, h: number, alpha: OffscreenCanvas, crop: { left: number; top: number; right: number; bottom: number }) {
  const sx = alpha.width * crop.left, sy = alpha.height * crop.top;
  const sw = Math.max(1, alpha.width * (1 - crop.left - crop.right)), sh = Math.max(1, alpha.height * (1 - crop.top - crop.bottom));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(alpha, sx, sy, sw, sh, 0, 0, w, h);
  ctx.restore();
}

/** Matte time for a clip at its source time (the matte covers source range b.in..b.out from 0). */
export function matteTime(b: BackgroundRemoval, sourceT: number) {
  return Math.max(0, Math.min(b.out - b.in - 1e-4, sourceT - b.in));
}
