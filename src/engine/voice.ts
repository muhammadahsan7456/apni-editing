/**
 * Local, model-free speaker separation. Each subtitle's audio is reduced to a small "voice print"
 * (average MFCC timbre + median pitch) and the prints are grouped with k-means. This is a heuristic:
 * it separates clearly different voices well, but similar voices, overlapping speech, music or noise
 * can be grouped wrongly, so every label stays editable.
 */
import type { Project, TextClip } from '../types/project';
import { subtitleClips, subtitleTrack, withSpeaker, speakerOf } from './subtitles';

const MIN_GAP = 3;
const N = 512, HOP = 256, MELS = 24, NCEP = 13;

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

const mel = (f: number) => 2595 * Math.log10(1 + f / 700);
const unmel = (m: number) => 700 * (10 ** (m / 2595) - 1);

function melBank(sr: number): Float64Array[] {
  const lo = mel(80), hi = mel(Math.min(7500, sr / 2 - 1));
  const pts = Array.from({ length: MELS + 2 }, (_, i) => Math.floor(((N + 1) * unmel(lo + ((hi - lo) * i) / (MELS + 1))) / sr));
  return Array.from({ length: MELS }, (_, m) => {
    const f = new Float64Array(N / 2 + 1);
    for (let k = pts[m]; k < pts[m + 1]; k++) f[k] = (k - pts[m]) / Math.max(1, pts[m + 1] - pts[m]);
    for (let k = pts[m + 1]; k < pts[m + 2]; k++) f[k] = (pts[m + 2] - k) / Math.max(1, pts[m + 2] - pts[m + 1]);
    return f;
  });
}

const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));

/** Dimensions of a voice print: MFCC 1–12 then log pitch. */
export const VOICE_DIMS = NCEP - 1 + 1;

/**
 * Voice print of a mono signal (any sample rate ≥ 8 kHz, ideally ~16 kHz), or null when there is less
 * than ~0.4 s of voiced speech to measure.
 */
export function voicePrint(x: Float32Array, sr: number): number[] | null {
  if (x.length < N * 2) return null;
  const bank = melBank(sr);
  const frames: { c: Float64Array; e: number; f0: number }[] = [];
  const re = new Float64Array(N), im = new Float64Array(N);
  let maxE = 1e-12;
  const minLag = Math.floor(sr / 400), maxLag = Math.min(N - 1, Math.floor(sr / 70));
  for (let s = 0; s + N <= x.length; s += HOP) {
    let e = 0;
    for (let i = 0; i < N; i++) { const v = x[s + i]; re[i] = v * HANN[i]; im[i] = 0; e += v * v; }
    e /= N;
    maxE = Math.max(maxE, e);
    fft(re, im);
    const pow = new Float64Array(N / 2 + 1);
    for (let k = 0; k <= N / 2; k++) pow[k] = re[k] * re[k] + im[k] * im[k];
    const logm = bank.map((f) => { let a = 0; for (let k = 0; k < f.length; k++) if (f[k]) a += f[k] * pow[k]; return Math.log(a + 1e-10); });
    const c = new Float64Array(NCEP);
    for (let i = 0; i < NCEP; i++) { let a = 0; for (let m = 0; m < MELS; m++) a += logm[m] * Math.cos((Math.PI * i * (m + 0.5)) / MELS); c[i] = a; }
    // pitch by normalised autocorrelation
    let r0 = 0; for (let i = 0; i < N; i++) r0 += x[s + i] * x[s + i];
    let best = 0, bl = 0;
    if (r0 > 1e-9) {
      const rs = new Float64Array(maxLag + 1);
      for (let l = minLag; l <= maxLag; l++) {
        let r = 0; for (let i = 0; i + l < N; i++) r += x[s + i] * x[s + i + l];
        rs[l] = r / (r0 * (1 - l / N));
        if (rs[l] > best) best = rs[l];
      }
      // shortest lag that is a local peak close to the best one (avoids octave-down errors)
      for (let l = minLag + 1; l < maxLag; l++) if (rs[l] >= 0.88 * best && rs[l] >= rs[l - 1] && rs[l] >= rs[l + 1]) { bl = l; break; }
    }
    frames.push({ c, e, f0: best > 0.5 && bl ? sr / bl : 0 });
  }
  const voiced = frames.filter((f) => f.e > maxE * 10 ** -3.5 && f.e > 1e-7);
  if (voiced.length * HOP / sr < 0.4) return null;
  const out: number[] = [];
  for (let i = 1; i < NCEP; i++) out.push(voiced.reduce((a, f) => a + f.c[i], 0) / voiced.length);
  const f0s = voiced.map((f) => f.f0).filter((v) => v > 0).sort((a, b) => a - b);
  out.push(f0s.length >= 3 ? Math.log(f0s[Math.floor(f0s.length / 2)]) : NaN);
  return out;
}

function standardise(vs: number[][]): number[][] {
  const d = vs[0].length;
  const mean: number[] = [], sd: number[] = [];
  for (let j = 0; j < d; j++) {
    const col = vs.map((v) => v[j]).filter(Number.isFinite);
    const m = col.reduce((a, b) => a + b, 0) / Math.max(1, col.length);
    // floors keep identical voices from being stretched apart by measurement noise
    const floor = j === d - 1 ? 0.15 : 8;
    mean.push(m); sd.push(Math.max(floor, Math.sqrt(col.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, col.length))));
  }
  return vs.map((v) => v.map((x, j) => {
    const z = Number.isFinite(x) ? (x - mean[j]) / sd[j] : 0;
    return j === d - 1 ? z * 3 : z; // pitch is the strongest single cue between speakers
  }));
}

const dist = (a: number[], b: number[]) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));

function kmeans(pts: number[][], k: number): { labels: number[]; cost: number; gap: number } {
  const cents: number[][] = [pts[0]];
  while (cents.length < k) { // farthest-point start (deterministic)
    let bi = 0, bd = -1;
    pts.forEach((p, i) => { const d = Math.min(...cents.map((c) => dist(p, c))); if (d > bd) { bd = d; bi = i; } });
    cents.push(pts[bi]);
  }
  let labels = new Array<number>(pts.length).fill(0);
  for (let it = 0; it < 50; it++) {
    const next = pts.map((p) => { let bi = 0, bd = Infinity; cents.forEach((c, i) => { const d = dist(p, c); if (d < bd) { bd = d; bi = i; } }); return bi; });
    const same = next.every((l, i) => l === labels[i]);
    labels = next;
    for (let c = 0; c < k; c++) {
      const m = pts.filter((_, i) => labels[i] === c);
      if (m.length) cents[c] = m[0].map((_, j) => m.reduce((a, p) => a + p[j], 0) / m.length);
    }
    if (same) break;
  }
  let gap = Infinity;
  for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) gap = Math.min(gap, dist(cents[a], cents[b]));
  return { labels, cost: pts.reduce((a, p, i) => a + dist(p, cents[labels[i]]) ** 2, 0), gap };
}

function silhouette(pts: number[][], labels: number[], k: number): number {
  let total = 0;
  pts.forEach((p, i) => {
    const mean = (c: number) => { const m = pts.filter((_, j) => labels[j] === c && j !== i); return m.length ? m.reduce((a, q) => a + dist(p, q), 0) / m.length : 0; };
    const a = mean(labels[i]);
    let b = Infinity;
    for (let c = 0; c < k; c++) if (c !== labels[i] && labels.includes(c)) b = Math.min(b, mean(c));
    total += Math.max(a, b) > 0 ? (b - a) / Math.max(a, b) : 0;
  });
  return total / pts.length;
}

export interface Grouping { labels: number[]; speakers: number; score: number }

/**
 * Group voice prints (null = could not be measured) into speakers. `speakers` 'auto' tries 1–4 and
 * keeps more than one only when the groups are clearly separated. Labels are numbered in order of
 * first appearance, so "Speaker 1" is whoever speaks first.
 */
export function groupVoices(prints: (number[] | null)[], speakers: 'auto' | number = 'auto'): Grouping {
  const idx = prints.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  const labels = new Array<number>(prints.length).fill(0);
  if (idx.length < 2) return { labels, speakers: 1, score: 0 };
  const pts = standardise(idx.map((i) => prints[i]!));
  const maxK = Math.min(4, idx.length);
  let pick = 1, picked: number[] = new Array(pts.length).fill(0), score = 0;
  if (speakers === 'auto') {
    for (let k = 2; k <= maxK; k++) {
      const r = kmeans(pts, k);
      // groups must also be far apart in absolute terms, or one voice would be split by noise
      if (new Set(r.labels).size < k || r.gap < MIN_GAP) continue;
      const s = silhouette(pts, r.labels, k);
      if (s > Math.max(0.35, score)) { pick = k; picked = r.labels; score = s; }
    }
  } else {
    pick = Math.max(1, Math.min(speakers, maxK));
    if (pick > 1) { const r = kmeans(pts, pick); picked = r.labels; score = silhouette(pts, r.labels, pick); }
  }
  idx.forEach((i, j) => { labels[i] = picked[j]; });
  // unmeasured cues take the previous cue's speaker (else the next one's)
  for (let i = 0; i < prints.length; i++) if (!prints[i]) {
    let n = i - 1; while (n >= 0 && !prints[n]) n--;
    if (n < 0) { n = i + 1; while (n < prints.length && !prints[n]) n++; }
    labels[i] = n >= 0 && n < prints.length ? labels[n] : 0;
  }
  const order: number[] = [];
  for (const l of labels) if (!order.includes(l)) order.push(l);
  return { labels: labels.map((l) => order.indexOf(l)), speakers: order.length, score };
}

// ---------- applying to the project ----------

/** Names currently used on the subtitle track, in order of first appearance. */
export function speakerNames(p: Project): string[] {
  const out: string[] = [];
  for (const c of subtitleClips(p)) { const s = speakerOf(c.text); if (s && !out.includes(s)) out.push(s); }
  return out;
}

/** Label the given subtitle clips (by id) with Speaker N. */
export function applySpeakerLabels(p: Project, ids: string[], labels: number[]): Project {
  const tr = subtitleTrack(p);
  if (!tr) return p;
  const map = new Map(ids.map((id, i) => [id, `Speaker ${labels[i] + 1}`]));
  return {
    ...p, updatedAt: Date.now(),
    tracks: p.tracks.map((t) => (t.id === tr.id ? { ...t, clips: t.clips.map((c) => (c.type === 'text' && map.has(c.id) ? ({ ...c, text: withSpeaker(c.text, map.get(c.id)!) } as TextClip) : c)) } : t)),
  };
}

/** Rename a speaker on every cue that has it. Merges into an existing name when they collide. */
export function renameSpeaker(p: Project, from: string, to: string): Project {
  const tr = subtitleTrack(p);
  const name = to.trim().slice(0, 24).replace(/[:\n]/g, '');
  if (!tr || !name || name === from) return p;
  return {
    ...p, updatedAt: Date.now(),
    tracks: p.tracks.map((t) => (t.id === tr.id ? { ...t, clips: t.clips.map((c) => (c.type === 'text' && speakerOf(c.text) === from ? ({ ...c, text: withSpeaker(c.text, name) } as TextClip) : c)) } : t)),
  };
}

/** Remove every speaker label (the caption text stays). */
export function clearSpeakers(p: Project): Project {
  const tr = subtitleTrack(p);
  if (!tr) return p;
  return {
    ...p, updatedAt: Date.now(),
    tracks: p.tracks.map((t) => (t.id === tr.id ? { ...t, clips: t.clips.map((c) => (c.type === 'text' && speakerOf(c.text) ? ({ ...c, text: withSpeaker(c.text, '') } as TextClip) : c)) } : t)),
  };
}
