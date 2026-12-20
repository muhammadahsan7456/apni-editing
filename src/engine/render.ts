/**
 * Frame compositor shared by the live preview (main thread, HTMLCanvasElement)
 * and the exporter (Web Worker, OffscreenCanvas). Keeping one implementation
 * guarantees that what you see in the preview is what gets exported.
 */
import type { Adjustments, Project, TextClip, VideoClip } from '../types/project';
import { clipDuration, isActiveAt } from './timeline';

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface FrameSource {
  image: CanvasImageSource;
  width: number;
  height: number;
}

const PRESET_FILTERS: Record<Adjustments['filter'], string> = {
  none: '',
  mono: 'grayscale(1)',
  sepia: 'sepia(0.85)',
  warm: 'sepia(0.25) saturate(1.2) hue-rotate(-8deg)',
  cool: 'saturate(1.05) hue-rotate(12deg) brightness(1.02)',
  vivid: 'saturate(1.45) contrast(1.1)',
  fade: 'contrast(0.85) brightness(1.08) saturate(0.8)',
};

/** Build a CSS/canvas filter string from clip adjustments. */
export function buildFilter(a: Adjustments): string {
  const parts: string[] = [];
  const brightness = 1 + a.brightness / 100 + a.exposure / 200;
  if (brightness !== 1) parts.push(`brightness(${Math.max(0, brightness).toFixed(3)})`);
  if (a.contrast) parts.push(`contrast(${Math.max(0, 1 + a.contrast / 100).toFixed(3)})`);
  if (a.saturation) parts.push(`saturate(${Math.max(0, 1 + a.saturation / 100).toFixed(3)})`);
  if (a.blur > 0) parts.push(`blur(${a.blur.toFixed(1)}px)`);
  const preset = PRESET_FILTERS[a.filter];
  if (preset) parts.push(preset);
  return parts.length ? parts.join(' ') : 'none';
}

/** Video clips visible at time t, bottom-most track first (so upper tracks draw on top). */
export function activeVideoClips(p: Project, t: number): VideoClip[] {
  const out: VideoClip[] = [];
  const tracks = p.tracks.filter((tr) => tr.type === 'video' && !tr.hidden);
  for (let i = tracks.length - 1; i >= 0; i--) {
    for (const c of tracks[i].clips) if (c.type === 'video' && isActiveAt(c, t)) out.push(c);
  }
  return out;
}

export function activeTextClips(p: Project, t: number): TextClip[] {
  const out: TextClip[] = [];
  for (const tr of p.tracks) {
    if (tr.type !== 'text' || tr.hidden) continue;
    for (const c of tr.clips) if (c.type === 'text' && isActiveAt(c, t)) out.push(c);
  }
  return out;
}

export function drawVideoClip(ctx: Ctx2D, W: number, H: number, clip: VideoClip, src: FrameSource) {
  const { crop, rotation, flipH, scale, x, y } = clip.transform;
  const sx = src.width * crop.left;
  const sy = src.height * crop.top;
  const sw = Math.max(1, src.width * (1 - crop.left - crop.right));
  const sh = Math.max(1, src.height * (1 - crop.top - crop.bottom));
  const rotated = rotation === 90 || rotation === 270;
  const bw = rotated ? sh : sw;
  const bh = rotated ? sw : sh;
  const fit = Math.min(W / bw, H / bh) * scale; // "contain" then user scale
  const dw = sw * fit;
  const dh = sh * fit;
  ctx.save();
  ctx.translate(W / 2 + x, H / 2 + y);
  ctx.rotate((rotation * Math.PI) / 180);
  if (flipH) ctx.scale(-1, 1);
  ctx.filter = buildFilter(clip.adjustments);
  ctx.drawImage(src.image, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

/** Opacity / offset / visible characters for a text clip's animation at local time. */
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

export function drawTextClip(ctx: Ctx2D, W: number, H: number, clip: TextClip, t: number) {
  const st = textAnimationState(clip, t);
  if (st.alpha <= 0) return;
  const unit = Math.min(W, H) / 1080;
  const size = clip.fontSize * unit;
  const lines = clip.text.slice(0, st.chars).split('\n');
  ctx.save();
  ctx.globalAlpha = st.alpha;
  ctx.font = `${clip.bold ? '700' : '400'} ${size}px ${JSON.stringify(clip.fontFamily)}, system-ui, sans-serif`;
  ctx.textAlign = clip.align;
  ctx.textBaseline = 'middle';
  const lh = size * 1.25;
  const ax = clip.x * W;
  const ay = clip.y * H + st.dy * unit;
  ctx.translate(ax, ay);
  ctx.scale(st.scale, st.scale);
  const top = -((lines.length - 1) * lh) / 2;
  if (clip.background) {
    const widths = lines.map((l) => ctx.measureText(l).width);
    const w = Math.max(...widths, 1) + size * 0.6;
    const h = lines.length * lh + size * 0.3;
    const left = clip.align === 'center' ? -w / 2 : clip.align === 'left' ? -size * 0.3 : -w + size * 0.3;
    ctx.fillStyle = clip.background;
    roundRect(ctx, left, top - lh / 2 - size * 0.15, w, h, size * 0.2);
    ctx.fill();
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = size * 0.12;
    ctx.shadowOffsetY = size * 0.04;
  }
  ctx.fillStyle = clip.color;
  lines.forEach((l, i) => ctx.fillText(l, 0, top + i * lh));
  ctx.restore();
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
 * @param getSource returns the decoded frame for a video clip at time t, or null if not ready.
 */
export function drawFrame(
  ctx: Ctx2D, W: number, H: number, p: Project, t: number,
  getSource: (clip: VideoClip) => FrameSource | null,
) {
  ctx.save();
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.settings.background || '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  for (const clip of activeVideoClips(p, t)) {
    const src = getSource(clip);
    if (src && src.width > 0 && src.height > 0) drawVideoClip(ctx, W, H, clip, src);
  }
  for (const clip of activeTextClips(p, t)) drawTextClip(ctx, W, H, clip, t);
}
