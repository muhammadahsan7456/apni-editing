/**
 * Reverse playback maths (pure, unit-tested). A reversed clip is a real reversed copy of the
 * source range: output frame k shows the source frame at `out - (k + 0.5) / fps`, and the audio
 * samples are played last-to-first. The copy is a normal media asset, so preview, trimming,
 * seeking, speed and export all work on it exactly like on any other clip.
 */

/** Longest source range (seconds) that can be reversed in one go. */
export const MAX_REVERSE_SECONDS = 180;

/** Number of output frames for a range at a frame rate (at least 1). */
export function reverseFrameCount(start: number, end: number, fps: number): number {
  return Math.max(1, Math.round((end - start) * fps));
}

/** Source timestamp shown by output frame k (frame centre, clamped inside the range). */
export function reverseSourceTime(k: number, start: number, end: number, fps: number): number {
  const t = end - (k + 0.5) / fps;
  return Math.min(end - 1e-4, Math.max(start, t));
}

/**
 * Split output frames into windows processed back to front of the source.
 * Each window lists its output frame indices and the source times sorted ascending
 * (decoders read forward fastest), so a window is decoded forward once and written reversed.
 */
export function reverseWindows(start: number, end: number, fps: number, windowFrames: number): { frames: number[]; times: number[] }[] {
  const n = reverseFrameCount(start, end, fps);
  const out: { frames: number[]; times: number[] }[] = [];
  for (let k0 = 0; k0 < n; k0 += windowFrames) {
    const frames: number[] = [];
    for (let k = k0; k < Math.min(n, k0 + windowFrames); k++) frames.push(k);
    // later output frames = earlier source times, so reverse for ascending source order
    const times = frames.map((k) => reverseSourceTime(k, start, end, fps)).reverse();
    out.push({ frames, times });
  }
  return out;
}

/** Reverse PCM channels in place-safe copies. */
export function reversePcm(channels: Float32Array[]): Float32Array[] {
  return channels.map((ch) => {
    const r = new Float32Array(ch.length);
    for (let i = 0, n = ch.length; i < n; i++) r[i] = ch[n - 1 - i];
    return r;
  });
}

/** Pick an output frame rate from the source's average packet rate (24..60, default 30). */
export function pickFps(rate: number | undefined): number {
  if (!rate || !Number.isFinite(rate)) return 30;
  return Math.min(60, Math.max(12, Math.round(rate)));
}

/** Output size: keep the source, but limit the long side to 1920 px (even numbers). */
export function reverseSize(w: number, h: number, maxLong = 1920): { width: number; height: number } {
  const k = Math.min(1, maxLong / Math.max(w, h));
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return { width: even(w), height: even(h) };
}
