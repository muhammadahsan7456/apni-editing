/**
 * Smart reframe (remaining feature 3). Pure maths shared by the editor UI and unit tests.
 * The subject track comes from a local motion/contrast heuristic (workers/analysis.worker.ts "subject"),
 * not from a trained model. The result is written to the clip's ordinary Scale / X / Y keyframes, so the
 * preview and the exported file are drawn by the same code and always match.
 */
import type { Keyframe, VideoClip } from '../types/project';

/** One analysed moment. cx/cy = subject centre as a fraction (0..1) of the source picture; conf 0..1. */
export interface SubjectSample { t: number; cx: number; cy: number; conf: number }

export interface ReframeSettings {
  enabled: boolean;
  /** Source range the samples cover (s). */
  in: number;
  out: number;
  /** Project size the keyframes were made for. */
  w: number;
  h: number;
  samples: SubjectSample[];
  /** 1 = fill the frame exactly; larger zooms in further. */
  zoom: number;
  /** Manual nudge as a fraction of the frame (-0.5..0.5). */
  shiftX: number;
  shiftY: number;
  /** 0 = tight (follows quickly) .. 1 = steady (calm camera). */
  follow: number;
  /** Share of the clip where the subject could not be found (0..1). */
  lost: number;
}

export const LOST_BELOW = 0.25;
export const HOLD_SECONDS = 1.0;

export interface CamPoint { t: number; cx: number; cy: number }

/** Turn raw detections into a calm camera path. Missing detections hold, then drift back to the usual position. */
export function cameraPath(samples: SubjectSample[], follow: number): { path: CamPoint[]; lost: number; found: boolean } {
  const s = [...samples].sort((a, b) => a.t - b.t);
  if (!s.length) return { path: [], lost: 1, found: false };
  const good = s.filter((x) => x.conf >= LOST_BELOW);
  if (!good.length) return { path: s.map((x) => ({ t: x.t, cx: 0.5, cy: 0.5 })), lost: 1, found: false };
  const med = (v: number[]) => { const a = [...v].sort((p, q) => p - q); return a[Math.floor(a.length / 2)]; };
  const home = { cx: med(good.map((x) => x.cx)), cy: med(good.map((x) => x.cy)) };
  const filled: CamPoint[] = [];
  let last = { t: good[0].t, cx: good[0].cx, cy: good[0].cy };
  let lostCount = 0;
  for (const x of s) {
    if (x.conf >= LOST_BELOW) { last = { t: x.t, cx: x.cx, cy: x.cy }; filled.push({ t: x.t, cx: x.cx, cy: x.cy }); continue; }
    lostCount++;
    const gap = x.t - last.t;
    if (x.t < good[0].t) { filled.push({ t: x.t, cx: good[0].cx, cy: good[0].cy }); continue; }
    const drift = Math.min(1, Math.max(0, (gap - HOLD_SECONDS) / 1.5)); // hold 1 s, then ease home over 1.5 s
    const e = drift * drift * (3 - 2 * drift);
    filled.push({ t: x.t, cx: last.cx + (home.cx - last.cx) * e, cy: last.cy + (home.cy - last.cy) * e });
  }
  // dead-zone: the camera only moves once the subject leaves the middle of the shot
  const dead = 0.005 + 0.04 * follow;
  const cam: CamPoint[] = [];
  let cx = filled[0].cx, cy = filled[0].cy;
  for (const f of filled) {
    if (Math.abs(f.cx - cx) > dead) cx = f.cx - Math.sign(f.cx - cx) * dead;
    if (Math.abs(f.cy - cy) > dead) cy = f.cy - Math.sign(f.cy - cy) * dead;
    cam.push({ t: f.t, cx, cy });
  }
  // zero-phase smoothing (forward + backward exponential), stronger when "steady"
  const a = 0.75 - 0.55 * follow;
  const pass = (arr: CamPoint[]) => { const o = arr.map((p) => ({ ...p })); for (let i = 1; i < o.length; i++) { o[i].cx = o[i - 1].cx + a * (o[i].cx - o[i - 1].cx); o[i].cy = o[i - 1].cy + a * (o[i].cy - o[i - 1].cy); } return o; };
  const fwd = pass(cam);
  const back = pass([...fwd].reverse()).reverse();
  const path = fwd.map((p, i) => ({ t: p.t, cx: (p.cx + back[i].cx) / 2, cy: (p.cy + back[i].cy) / 2 }));
  return { path, lost: lostCount / s.length, found: true };
}

export interface ReframeGeometry {
  /** Cropped source size (px) and project size. */
  bw: number; bh: number; W: number; H: number;
}

/** Scale (relative to "contain") that makes the picture cover the whole project frame. */
export function coverScale(g: ReframeGeometry, zoom: number): number {
  const a = g.W / g.bw, b = g.H / g.bh;
  return (Math.max(a, b) / Math.min(a, b)) * Math.max(1, zoom);
}

/** Offset (project px) that puts the picture point (cx, cy) in the middle of the frame, never showing empty edges. */
export function offsetFor(g: ReframeGeometry, scale: number, cx: number, cy: number, shiftX: number, shiftY: number, flipH: boolean) {
  const fit = Math.min(g.W / g.bw, g.H / g.bh) * scale;
  const dw = g.bw * fit, dh = g.bh * fit;
  const px = flipH ? 1 - cx : cx;
  const lim = (d: number, f: number) => Math.max(0, (d - f) / 2);
  const cl = (v: number, l: number) => Math.max(-l, Math.min(l, v));
  return {
    x: cl(-(px - 0.5) * dw + shiftX * g.W, lim(dw, g.W)),
    y: cl(-(cy - 0.5) * dh + shiftY * g.H, lim(dh, g.H)),
  };
}

export const MAX_REFRAME_KEYS = 400;

/** Scale + X/Y keyframes (t = seconds from the clip start on the timeline) for a clip. */
export function buildReframe(clip: Pick<VideoClip, 'in' | 'out' | 'speed' | 'transform'>, r: ReframeSettings, srcW: number, srcH: number) {
  const c = clip.transform.crop;
  const g: ReframeGeometry = { bw: Math.max(1, srcW * (1 - c.left - c.right)), bh: Math.max(1, srcH * (1 - c.top - c.bottom)), W: r.w, H: r.h };
  const scale = coverScale(g, r.zoom);
  const inRange = r.samples.filter((x) => x.t >= clip.in - 0.3 && x.t <= clip.out + 0.3);
  const { path, lost, found } = cameraPath(inRange.length ? inRange : r.samples, r.follow);
  const dur = (clip.out - clip.in) / clip.speed;
  const xs: Keyframe[] = [], ys: Keyframe[] = [];
  let lastT = -1;
  const stride = Math.max(1, Math.ceil(path.length / MAX_REFRAME_KEYS));
  path.forEach((p, i) => {
    if (i % stride && i !== path.length - 1) return;
    // crop-relative subject position (the analysed picture is the uncropped frame)
    const cxr = (p.cx - c.left) / Math.max(1e-6, 1 - c.left - c.right);
    const cyr = (p.cy - c.top) / Math.max(1e-6, 1 - c.top - c.bottom);
    const t = Math.min(dur, Math.max(0, (p.t - clip.in) / clip.speed));
    if (t <= lastT + 1e-3) return;
    lastT = t;
    const o = offsetFor(g, scale, Math.min(1, Math.max(0, cxr)), Math.min(1, Math.max(0, cyr)), r.shiftX, r.shiftY, clip.transform.flipH);
    xs.push({ t, v: Math.round(o.x * 10) / 10, ease: 'linear' });
    ys.push({ t, v: Math.round(o.y * 10) / 10, ease: 'linear' });
  });
  return { scale, x: xs, y: ys, lost, found };
}

/** Why a clip cannot be reframed (or null). */
export function reframeBlocker(clip: Pick<VideoClip, 'transform'>): string | null {
  if (clip.transform.rotation !== 0 || Math.abs(clip.transform.angle) > 0.01) return 'Set the clip\u2019s rotation to 0 first. Smart reframe works on upright clips.';
  return null;
}
