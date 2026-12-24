/**
 * Frame compositor shared by the live preview (main thread, HTMLCanvasElement)
 * and the exporter (Web Worker, OffscreenCanvas). Keeping one implementation
 * guarantees that what you see in the preview is what gets exported.
 */
import type { Adjustments, Project, TextClip, VisualClip } from '../types/project';
import { clipDuration, defaultAdjustments, isActiveAt } from './timeline';
import { animatedAdjustments, textState, transitionFx, visualState, type TransitionFx } from './animation';
import { needsGrading, type ColorProcessor } from './color';
import { wordTimings } from './subtitles';
import { drawMasked, maskActive } from './mask';
import { chromaActive } from './chroma';
import { applyMatte, bgActive, matteAlpha } from './matte';

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface FrameSource {
  image: CanvasImageSource;
  width: number;
  height: number;
  /** Decoded background-removal matte frame for this clip (grey picture, white = keep). */
  matte?: { image: CanvasImageSource; width: number; height: number } | null;
}

export interface RenderOptions {
  /** GPU colour pass; when missing or unavailable, colour grading is skipped. */
  color?: ColorProcessor | null;
  /** Draw clips without any colour adjustments or effects (before/after compare in the preview). */
  original?: boolean;
  /** Leave the frame transparent instead of filling the project background (transparent export). */
  transparent?: boolean;
}

export const FILTER_PRESETS = ['none', 'mono', 'sepia', 'warm', 'cool', 'vivid', 'fade', 'noir', 'golden', 'teal-orange', 'vintage'] as const;

const PRESET_FILTERS: Record<Adjustments['filter'], string> = {
  none: '',
  mono: 'grayscale(1)',
  sepia: 'sepia(0.85)',
  warm: 'sepia(0.25) saturate(1.2) hue-rotate(-8deg)',
  cool: 'saturate(1.05) hue-rotate(12deg) brightness(1.02)',
  vivid: 'saturate(1.45) contrast(1.1)',
  fade: 'contrast(0.85) brightness(1.08) saturate(0.8)',
  noir: 'grayscale(1) contrast(1.35) brightness(0.95)',
  golden: 'sepia(0.35) saturate(1.35) brightness(1.05) hue-rotate(-12deg)',
  'teal-orange': 'saturate(1.25) contrast(1.08) hue-rotate(-6deg) sepia(0.12)',
  vintage: 'sepia(0.45) contrast(0.9) brightness(1.05) saturate(0.85)',
};

/** Build a CSS/canvas filter string from clip adjustments. */
export function buildFilter(a: Adjustments): string {
  const parts: string[] = [];
  const brightness = 1 + a.brightness / 100 + a.exposure / 200;
  if (brightness !== 1) parts.push(`brightness(${Math.max(0, brightness).toFixed(3)})`);
  if (a.contrast) parts.push(`contrast(${Math.max(0, 1 + a.contrast / 100).toFixed(3)})`);
  if (a.saturation) parts.push(`saturate(${Math.max(0, 1 + a.saturation / 100).toFixed(3)})`);
  if (a.blur > 0) parts.push(`blur(${a.blur.toFixed(1)}px)`);
  if (a.grayscale > 0) parts.push(`grayscale(${Math.min(100, a.grayscale).toFixed(0)}%)`);
  if (a.sepia > 0) parts.push(`sepia(${Math.min(100, a.sepia).toFixed(0)}%)`);
  if (a.hue) parts.push(`hue-rotate(${a.hue.toFixed(0)}deg)`);
  const preset = PRESET_FILTERS[a.filter] ?? '';
  if (preset) parts.push(preset);
  return parts.length ? parts.join(' ') : 'none';
}

/** Video and image clips visible at time t, bottom-most track first (so upper tracks draw on top). */
export function activeVisualClips(p: Project, t: number): VisualClip[] {
  const out: VisualClip[] = [];
  const tracks = p.tracks.filter((tr) => tr.type === 'video' && !tr.hidden);
  for (let i = tracks.length - 1; i >= 0; i--) {
    for (const c of tracks[i].clips) if ((c.type === 'video' || c.type === 'image') && isActiveAt(c, t)) out.push(c);
  }
  return out;
}
/** @deprecated kept for older callers */
export const activeVideoClips = activeVisualClips;

export function activeTextClips(p: Project, t: number): TextClip[] {
  const out: TextClip[] = [];
  const tracks = p.tracks.filter((tr) => tr.type === 'text' && !tr.hidden);
  for (let i = tracks.length - 1; i >= 0; i--) {
    for (const c of tracks[i].clips) if (c.type === 'text' && isActiveAt(c, t)) out.push(c);
  }
  return out;
}

function applyWipe(ctx: Ctx2D, W: number, H: number, fx: TransitionFx) {
  if (!fx.wipe) return;
  ctx.beginPath();
  ctx.rect(fx.wipe[0] * W, 0, Math.max(0, (fx.wipe[1] - fx.wipe[0]) * W), H);
  ctx.clip();
}

/**
 * Draw one video or image clip. `k` converts project-resolution pixels (transform x/y) to output pixels.
 */
export function drawVisualClip(ctx: Ctx2D, W: number, H: number, clip: VisualClip, src: FrameSource, t: number, k: number, opts: RenderOptions = {}) {
  const local = t - clip.start;
  const vs = visualState(clip, local);
  const fx = transitionFx(clip.transitionIn, clip.transitionOut, local, clipDuration(clip));
  const alpha = Math.max(0, Math.min(1, vs.opacity)) * fx.alpha;
  if (alpha <= 0.001) return;
  const { crop, rotation, flipH } = clip.transform;
  const sx = src.width * crop.left;
  const sy = src.height * crop.top;
  const sw = Math.max(1, src.width * (1 - crop.left - crop.right));
  const sh = Math.max(1, src.height * (1 - crop.top - crop.bottom));
  const rotated = rotation === 90 || rotation === 270;
  const bw = rotated ? sh : sw;
  const bh = rotated ? sw : sh;
  const fit = Math.min(W / bw, H / bh) * vs.scale * fx.scale; // "contain" then user scale
  const dw = sw * fit;
  const dh = sh * fit;
  ctx.save();
  applyWipe(ctx, W, H, fx);
  ctx.globalAlpha = alpha;
  ctx.translate(W / 2 + vs.x * k + fx.dx * W, H / 2 + vs.y * k + fx.dy * H);
  ctx.rotate(((rotation + vs.angle) * Math.PI) / 180);
  if (flipH) ctx.scale(-1, 1);
  const base = opts.original ? ORIGINAL : animatedAdjustments(clip, local);
  const adj = fx.blur > 0 ? { ...base, blur: base.blur + fx.blur * (H / 1080) } : base;
  const chroma = !opts.original && chromaActive(clip.chroma) ? clip.chroma : null;
  const graded = opts.color && (needsGrading(adj) || chroma)
    ? opts.color.process(src.image as TexImageSource, src.width, src.height, sx, sy, sw, sh, Math.min(dw, sw * 2), Math.min(dh, sh * 2), adj, chroma)
    : null;
  // paint the (graded) picture into a dw×dh box whose top-left is (x, y)
  const paint = (c: Ctx2D, x: number, y: number) => {
    c.filter = buildFilter(adj);
    if (graded) c.drawImage(graded, 0, 0, graded.width, graded.height, x, y, dw, dh);
    else c.drawImage(src.image, sx, sy, sw, sh, x, y, dw, dh);
    if (adj.glow > 0) {
      // glow: a blurred, brightened copy added on top with "screen" (radius scales with output size)
      const r = (6 + adj.glow * 0.18) * (H / 1080);
      const op = c.globalCompositeOperation, ga = c.globalAlpha;
      c.globalCompositeOperation = 'screen';
      c.globalAlpha = ga * Math.min(1, adj.glow / 100) * 0.85;
      c.filter = `${buildFilter({ ...adj, blur: 0 })} blur(${r.toFixed(1)}px) brightness(1.15)`.replace(/^none /, '');
      if (graded) c.drawImage(graded, 0, 0, graded.width, graded.height, x, y, dw, dh);
      else c.drawImage(src.image, sx, sy, sw, sh, x, y, dw, dh);
      c.globalCompositeOperation = op; c.globalAlpha = ga;
    }
    c.filter = 'none';
  };
  const bg = !opts.original && clip.type === 'video' && bgActive(clip.bgRemoval) && src.matte ? clip.bgRemoval : null;
  const alphaC = bg && src.matte ? matteAlpha(src.matte.image, src.matte.width, src.matte.height, bg) : null;
  const shape = !opts.original && maskActive(clip.mask) ? clip.mask : null;
  if (shape || alphaC) {
    ctx.filter = 'none';
    drawMasked(ctx, dw, dh, shape, (c) => paint(c, 0, 0), alphaC ? (c, w, h) => applyMatte(c, w, h, alphaC, crop) : undefined);
  } else paint(ctx, -dw / 2, -dh / 2);
  ctx.restore();
}

const ORIGINAL = defaultAdjustments();

/** Opacity / offset / visible characters for a text clip's built-in animation at local time. */
export function textAnimationState(clip: TextClip, t: number) {
  const local = t - clip.start;
  const d = clipDuration(clip);
  const inDur = Math.min(0.4, d / 3);
  const pIn = inDur > 0 ? Math.min(1, local / inDur) : 1;
  const pOut = inDur > 0 ? Math.min(1, (d - local) / inDur) : 1;
  let alpha = 1, dy = 0, scale = 1, chars = clip.text.length;
  switch (clip.animation) {
    case 'fade': alpha = Math.max(0, Math.min(pIn, pOut)); break;
    case 'slide-up': alpha = Math.max(0, Math.min(pIn, pOut)); dy = (1 - pIn) * 40; break;
    case 'pop': scale = 0.6 + 0.4 * easeOutBack(pIn); alpha = Math.max(0, pOut); break;
    case 'typewriter': chars = Math.floor(clip.text.length * Math.min(1, local / Math.max(0.3, d * 0.6))); break;
  }
  return { alpha, dy, scale, chars };
}

function easeOutBack(x: number) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function fontString(clip: TextClip, size: number) {
  const weight = clip.weight ?? (clip.bold ? 700 : 400);
  return `${clip.italic ? 'italic ' : ''}${weight} ${size}px ${JSON.stringify(clip.fontFamily)}, system-ui, sans-serif`;
}

/** Width of a line with extra letter spacing `sp` (px). */
function lineWidth(ctx: Ctx2D, s: string, sp: number) {
  return ctx.measureText(s).width + (sp && s.length > 1 ? sp * (s.length - 1) : 0);
}

/** Draw (fill or stroke) a line honouring alignment and letter spacing. */
function drawLine(ctx: Ctx2D, s: string, y: number, sp: number, align: TextClip['align'], mode: 'fill' | 'stroke') {
  if (!sp) { if (mode === 'fill') ctx.fillText(s, 0, y); else ctx.strokeText(s, 0, y); return; }
  const w = lineWidth(ctx, s, sp);
  let x = align === 'center' ? -w / 2 : align === 'right' ? -w : 0;
  const prev = ctx.textAlign;
  ctx.textAlign = 'left';
  for (const ch of s) {
    if (mode === 'fill') ctx.fillText(ch, x, y); else ctx.strokeText(ch, x, y);
    x += ctx.measureText(ch).width + sp;
  }
  ctx.textAlign = prev;
}

export function drawTextClip(ctx: Ctx2D, W: number, H: number, clip: TextClip, t: number) {
  const st = textAnimationState(clip, t);
  const local = t - clip.start;
  const ks = textState(clip, local);
  const fx = transitionFx(clip.transitionIn, clip.transitionOut, local, clipDuration(clip));
  const alpha = st.alpha * Math.max(0, Math.min(1, ks.opacity)) * fx.alpha;
  if (alpha <= 0.001) return;
  const unit = Math.min(W, H) / 1080;
  const size = clip.fontSize * unit;
  const sp = (clip.letterSpacing ?? 0) * unit;
  const lines = clip.text.slice(0, st.chars).split('\n');
  ctx.save();
  applyWipe(ctx, W, H, fx);
  ctx.globalAlpha = alpha;
  ctx.font = fontString(clip, size);
  ctx.textAlign = clip.align;
  ctx.textBaseline = 'middle';
  const lh = size * (clip.lineHeight ?? 1.25);
  ctx.translate(ks.x * W + fx.dx * W, ks.y * H + st.dy * unit + fx.dy * H);
  ctx.rotate((ks.angle * Math.PI) / 180);
  const sc = st.scale * ks.scale * fx.scale;
  ctx.scale(sc, sc);
  const top = -((lines.length - 1) * lh) / 2;
  if (clip.background) {
    const widths = lines.map((l) => lineWidth(ctx, l, sp));
    const w = Math.max(...widths, 1) + size * 0.6;
    const h = lines.length * lh + size * 0.3;
    const left = clip.align === 'center' ? -w / 2 : clip.align === 'left' ? -size * 0.3 : -w + size * 0.3;
    ctx.fillStyle = clip.background;
    roundRect(ctx, left, top - lh / 2 - size * 0.15, w, h, size * 0.2);
    ctx.fill();
  } else if (clip.shadow ?? true) {
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = size * 0.12;
    ctx.shadowOffsetY = size * 0.04;
  }
  if (clip.outlineWidth > 0) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeStyle = clip.outlineColor;
    ctx.lineWidth = clip.outlineWidth * unit * 2; // half of the stroke is hidden under the fill
    lines.forEach((l, i) => drawLine(ctx, l, top + i * lh, sp, clip.align, 'stroke'));
    ctx.restore();
    ctx.shadowColor = 'transparent';
  }
  ctx.fillStyle = clip.color;
  lines.forEach((l, i) => drawLine(ctx, l, top + i * lh, sp, clip.align, 'fill'));
  if (clip.highlight && st.chars >= clip.text.length) drawWordHighlight(ctx, clip, lines, top, lh, local, sp);
  ctx.restore();
}

/** Karaoke / current-word highlight: redraw the spoken words in the highlight colour. */
function drawWordHighlight(ctx: Ctx2D, clip: TextClip, lines: string[], top: number, lh: number, local: number, sp: number) {
  const hl = clip.highlight!;
  const words = wordTimings(clip.text, clipDuration(clip));
  const space = ctx.measureText(' ').width + sp;
  ctx.shadowColor = 'transparent';
  ctx.textAlign = 'left';
  ctx.fillStyle = hl.color;
  lines.forEach((line, li) => {
    const lw = lineWidth(ctx, line, sp);
    let x = clip.align === 'center' ? -lw / 2 : clip.align === 'right' ? -lw : 0;
    const lead = line.length - line.trimStart().length;
    if (lead) x += lineWidth(ctx, line.slice(0, lead), sp) + sp;
    for (const w of words.filter((x0) => x0.line === li)) {
      const ww = lineWidth(ctx, w.word, sp);
      const on = hl.mode === 'karaoke' ? local >= w.start : local >= w.start && local < w.end;
      if (on) {
        ctx.save();
        ctx.translate(x, 0);
        drawLine(ctx, w.word, top + li * lh, sp, 'left', 'fill');
        ctx.restore();
      }
      x += ww + sp + space; // letter spacing also sits on both sides of the space
    }
  });
}

function roundRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Composite one output frame.
 * @param getSource returns the decoded frame (video) or bitmap (image) for a clip at time t, or null if not ready.
 */
export function drawFrame(
  ctx: Ctx2D, W: number, H: number, p: Project, t: number,
  getSource: (clip: VisualClip) => FrameSource | null,
  opts: RenderOptions = {},
) {
  ctx.save();
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  if (opts.transparent) ctx.clearRect(0, 0, W, H);
  else { ctx.fillStyle = p.settings.background || '#000'; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
  const k = W / p.settings.width;
  for (const clip of activeVisualClips(p, t)) {
    const src = getSource(clip);
    if (src && src.width > 0 && src.height > 0) drawVisualClip(ctx, W, H, clip, src, t, k, opts);
  }
  for (const clip of activeTextClips(p, t)) drawTextClip(ctx, W, H, clip, t);
}
