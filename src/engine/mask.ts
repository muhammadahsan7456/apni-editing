/**
 * Shape masks for video/image clips: rectangle or ellipse, with feather and invert. Applied on a
 * scratch canvas (draw the clip, then keep only the mask with 'destination-in'), so preview and
 * export share the exact same code path.
 */
import type { ClipMask } from '../types/project';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

let scratch: OffscreenCanvas | null = null;
let maskCanvas: OffscreenCanvas | null = null;

export function maskActive(m: ClipMask | null | undefined): m is ClipMask {
  return !!m && m.enabled !== false && m.w > 0 && m.h > 0;
}

/** Paint the mask's alpha (white = keep) into a context of size w×h. */
export function paintMask(ctx: Ctx2D, m: ClipMask, w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  const f = Math.max(0, Math.min(0.5, m.feather)) * Math.min(w, h);
  ctx.save();
  if (m.invert) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'destination-out'; }
  ctx.fillStyle = '#fff';
  if (f > 0.5) ctx.filter = `blur(${(f / 2).toFixed(1)}px)`;
  const x = m.x * w, y = m.y * h, mw = m.w * w, mh = m.h * h;
  ctx.beginPath();
  if (m.shape === 'ellipse') ctx.ellipse(x + mw / 2, y + mh / 2, Math.max(0.5, mw / 2 - f / 2), Math.max(0.5, mh / 2 - f / 2), 0, 0, Math.PI * 2);
  else if (f > 0.5) ctx.rect(x + f / 2, y + f / 2, Math.max(1, mw - f), Math.max(1, mh - f));
  else ctx.rect(x, y, mw, mh);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw `draw` (which paints the clip into a w×h box at 0,0) through the mask, then copy the result
 * into `out` at (-w/2, -h/2) in the current transform.
 */
export function drawMasked(out: Ctx2D, w: number, h: number, m: ClipMask | null, draw: (ctx: Ctx2D) => void, before?: (ctx: Ctx2D, w: number, h: number) => void) {
  const W = Math.max(1, Math.ceil(w)), H = Math.max(1, Math.ceil(h));
  if (typeof OffscreenCanvas === 'undefined') { draw(out); return; }
  if (!scratch) scratch = new OffscreenCanvas(W, H);
  if (!maskCanvas) maskCanvas = new OffscreenCanvas(W, H);
  if (scratch.width !== W || scratch.height !== H) { scratch.width = W; scratch.height = H; }
  if (maskCanvas.width !== W || maskCanvas.height !== H) { maskCanvas.width = W; maskCanvas.height = H; }
  const sc = scratch.getContext('2d')!;
  const mc = maskCanvas.getContext('2d')!;
  sc.save();
  sc.setTransform(1, 0, 0, 1, 0, 0);
  sc.globalCompositeOperation = 'source-over';
  sc.globalAlpha = 1;
  sc.filter = 'none';
  sc.clearRect(0, 0, W, H);
  draw(sc);
  sc.restore();
  // extra alpha (background-removal matte) first, then the shape mask
  if (before) before(sc, W, H);
  if (m) {
    paintMask(mc, m, W, H);
    sc.save();
    sc.globalCompositeOperation = 'destination-in';
    sc.drawImage(maskCanvas, 0, 0);
    sc.restore();
  }
  out.drawImage(scratch, 0, 0, W, H, -w / 2, -h / 2, w, h);
}
