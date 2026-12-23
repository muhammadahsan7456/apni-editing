/**
 * Keyframe interpolation and transition maths. Pure functions shared by preview and export.
 */
import type { Adjustments, AnimProp, Ease, EffectAnimProp, Keyframe, Keyframes, Transition, TextClip, VisualClip } from '../types/project';

export const ANIM_PROPS: AnimProp[] = ['x', 'y', 'scale', 'angle', 'opacity', 'brightness', 'contrast', 'saturation', 'blur'];
export const EFFECT_PROPS: EffectAnimProp[] = ['brightness', 'contrast', 'saturation', 'blur'];

/** Cubic-bezier control points (x1, y1, x2, y2), as in CSS cubic-bezier(). */
export const BEZIERS: Partial<Record<Ease, [number, number, number, number]>> = {
  snappy: [0.2, 0.9, 0.3, 1],
  smooth: [0.45, 0, 0.55, 1],
  overshoot: [0.34, 1.56, 0.64, 1],
};

/** y of a CSS-style cubic-bezier at progress x (x solved with Newton steps, bisection fallback). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
  const by = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  const dx = (t: number) => 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = bx(t) - x;
    if (Math.abs(err) < 1e-6) return by(t);
    const d = dx(t);
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  let lo = 0, hi = 1;
  t = x;
  for (let i = 0; i < 40; i++) { const v = bx(t); if (Math.abs(v - x) < 1e-6) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
  return by(t);
}

export function ease(e: Ease, p: number): number {
  const x = Math.min(1, Math.max(0, p));
  switch (e) {
    case 'ease-in': return x * x * x;
    case 'ease-out': return 1 - Math.pow(1 - x, 3);
    case 'ease-in-out': return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    default: {
      const bz = BEZIERS[e];
      return bz ? cubicBezier(bz[0], bz[1], bz[2], bz[3], x) : x;
    }
  }
}

/** Value of an animated property at local time `t` (seconds from clip start). Falls back to `base`. */
export function valueAt(kfs: Keyframe[] | undefined, t: number, base: number): number {
  if (!kfs || kfs.length === 0) return base;
  if (t <= kfs[0].t) return kfs[0].v;
  const last = kfs[kfs.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i], b = kfs[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t;
      const p = span > 0 ? (t - a.t) / span : 1;
      // the ease of the keyframe we are leaving shapes the segment
      return a.v + (b.v - a.v) * ease(a.ease, p);
    }
  }
  return base;
}

/** Insert or replace the keyframe at time t (within 1 ms). Returns a new sorted array. */
export function setKeyframe(kfs: Keyframe[] | undefined, t: number, v: number, e: Ease = 'ease-in-out'): Keyframe[] {
  const list = (kfs ?? []).filter((k) => Math.abs(k.t - t) > 0.001);
  list.push({ t: Math.max(0, t), v, ease: e });
  return list.sort((a, b) => a.t - b.t);
}

export function removeKeyframe(kfs: Keyframe[] | undefined, t: number): Keyframe[] {
  return (kfs ?? []).filter((k) => Math.abs(k.t - t) > 0.001);
}

export function keyframeAt(kfs: Keyframe[] | undefined, t: number): Keyframe | undefined {
  return kfs?.find((k) => Math.abs(k.t - t) <= 1 / 120);
}

/** Drop keyframes outside [0, duration] (after trims/splits) and shift by `offset`. */
export function retimeKeyframes(k: Keyframes, offset: number, duration: number): Keyframes {
  const out: Keyframes = {};
  for (const prop of ANIM_PROPS) {
    const list = k[prop];
    if (!list?.length) continue;
    const shifted = list.map((kf) => ({ ...kf, t: kf.t - offset })).filter((kf) => kf.t >= -1e-6 && kf.t <= duration + 1e-6);
    if (shifted.length) out[prop] = shifted;
  }
  return out;
}

export function hasKeyframes(k: Keyframes | undefined): boolean {
  return !!k && ANIM_PROPS.some((p) => (k[p]?.length ?? 0) > 0);
}

/** Resolved visual state of a video/image clip at local time t. */
export function visualState(clip: VisualClip, local: number) {
  const tf = clip.transform;
  const k = clip.keyframes;
  return {
    x: valueAt(k.x, local, tf.x),
    y: valueAt(k.y, local, tf.y),
    scale: valueAt(k.scale, local, tf.scale),
    angle: valueAt(k.angle, local, tf.angle),
    opacity: valueAt(k.opacity, local, tf.opacity),
  };
}

/** Clip adjustments with keyframed effect properties resolved at local time t. */
export function animatedAdjustments(clip: VisualClip, local: number): Adjustments {
  const k = clip.keyframes;
  const off = clip.adjustments.disabled;
  if ((!k || !EFFECT_PROPS.some((p) => k[p]?.length)) && !off?.length) return clip.adjustments;
  const a = off?.length ? withoutDisabled(clip.adjustments) : clip.adjustments;
  if (!k || !EFFECT_PROPS.some((p) => k[p]?.length)) return a;
  const isOff = (p: EffectAnimProp) => !!off?.includes(p);
  return {
    ...a,
    brightness: isOff('brightness') ? 0 : valueAt(k.brightness, local, a.brightness),
    contrast: isOff('contrast') ? 0 : valueAt(k.contrast, local, a.contrast),
    saturation: isOff('saturation') ? 0 : valueAt(k.saturation, local, a.saturation),
    blur: isOff('blur') ? 0 : Math.max(0, valueAt(k.blur, local, a.blur)),
  };
}

/** Adjustments with every switched-off effect set to its neutral value. */
export function withoutDisabled(a: Adjustments): Adjustments {
  if (!a.disabled?.length) return a;
  const out = { ...a };
  for (const key of a.disabled) out[key] = 0;
  return out;
}

export function textState(clip: TextClip, local: number) {
  const k = clip.keyframes;
  return {
    x: valueAt(k.x, local, clip.x),
    y: valueAt(k.y, local, clip.y),
    scale: valueAt(k.scale, local, clip.scale),
    angle: valueAt(k.angle, local, clip.angle),
    opacity: valueAt(k.opacity, local, clip.opacity),
  };
}

export interface TransitionFx {
  alpha: number;
  dx: number; // fraction of output width
  dy: number; // fraction of output height
  scale: number;
  /** extra blur in px at 1080p reference (blur transition) */
  blur: number;
  /** visible part for wipes: [from, to] as fractions of output width, or null for full frame */
  wipe: [number, number] | null;
}

/** Effect of the clip's in/out transitions at local time t for a clip of length `duration`. */
export function transitionFx(tIn: Transition | null, tOut: Transition | null, local: number, duration: number): TransitionFx {
  const fx: TransitionFx = { alpha: 1, dx: 0, dy: 0, scale: 1, blur: 0, wipe: null };
  const apply = (tr: Transition, p: number, entering: boolean) => {
    const q = ease('ease-in-out', p); // 0 = hidden, 1 = fully shown
    const dir = entering ? 1 : -1;
    switch (tr.type) {
      case 'fade':
      case 'dissolve': fx.alpha *= q; break;
      case 'slide-left': fx.dx += dir * (1 - q); break; // enters from the right, leaves to the left
      case 'slide-right': fx.dx -= dir * (1 - q); break;
      case 'slide-up': fx.dy += dir * (1 - q); break;
      case 'slide-down': fx.dy -= dir * (1 - q); break;
      case 'wipe': fx.wipe = entering ? [0, q] : [1 - q, 1]; break;
      case 'zoom': fx.scale *= 0.6 + 0.4 * q; fx.alpha *= q; break;
      case 'blur': fx.blur = Math.max(fx.blur, (1 - q) * 24); fx.alpha *= 0.35 + 0.65 * q; break;
    }
  };
  if (tIn && tIn.duration > 0 && local < tIn.duration) apply(tIn, local / tIn.duration, true);
  if (tOut && tOut.duration > 0 && local > duration - tOut.duration) apply(tOut, (duration - local) / tOut.duration, false);
  return fx;
}

/**
 * Re-base a single keyframe list onto [offset, offset + duration] of the old clip time, adding
 * keys at both edges with the interpolated value so the curve is unchanged (used for volume
 * automation when a clip is split or trimmed).
 */
export function retimeList(list: Keyframe[] | undefined, offset: number, duration: number): Keyframe[] | undefined {
  if (!list?.length) return list;
  const a = valueAt(list, offset, list[0].v), b = valueAt(list, offset + duration, list[list.length - 1].v);
  const inner = list.filter((k) => k.t > offset + 1e-6 && k.t < offset + duration - 1e-6).map((k) => ({ ...k, t: k.t - offset }));
  return [{ t: 0, v: a, ease: 'linear' }, ...inner, { t: duration, v: b, ease: 'linear' }];
}
