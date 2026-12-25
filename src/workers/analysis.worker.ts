/// <reference lib="webworker" />
/**
 * Local media analysis (no AI model, no network): silence detection from audio loudness and
 * scene-cut detection from frame differences. Runs off the main thread on the user's device.
 */
import { voicePrint } from '../engine/voice';
import { ALL_FORMATS, AudioSampleSink, BlobSource, CanvasSink, Input } from 'mediabunny';

export type AnalysisRequest =
  | { type: 'silence'; blob: Blob; from: number; to: number; thresholdDb: number; minSilence: number; padding: number }
  | { type: 'scenes'; blob: Blob; from: number; to: number; sensitivity: number }
  | { type: 'loudness'; blob: Blob; from: number; to: number }
  | { type: 'subject'; blob: Blob; from: number; to: number }
  | { type: 'voices'; blob: Blob; ranges: [number, number][] };

export type AnalysisMessage =
  | { type: 'progress'; value: number }
  | { type: 'silence'; ranges: [number, number][]; total: number }
  | { type: 'scenes'; cuts: number[] }
  | { type: 'loudness'; activeDb: number; peakDb: number }
  | { type: 'subject'; samples: { t: number; cx: number; cy: number; conf: number }[]; width: number; height: number }
  | { type: 'voices'; prints: (number[] | null)[] }
  | { type: 'error'; message: string };

const post = (m: AnalysisMessage) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (e: MessageEvent<AnalysisRequest>) => {
  try {
    if (e.data.type === 'silence') await silence(e.data);
    else if (e.data.type === 'loudness') await loudness(e.data);
    else if (e.data.type === 'subject') await subject(e.data);
    else if (e.data.type === 'voices') await voices(e.data);
    else await scenes(e.data);
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};

async function silence(r: Extract<AnalysisRequest, { type: 'silence' }>) {
  const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  if (!track) throw new Error('This clip has no audio to analyse.');
  if (!(await track.canDecode())) throw new Error("This browser can't decode this clip's audio.");
  const WIN = 0.02; // 20 ms loudness windows
  const levels: { t: number; db: number }[] = [];
  const sink = new AudioSampleSink(track);
  let acc = 0, n = 0, winStart = r.from;
  const span = Math.max(0.001, r.to - r.from);
  for await (const s of sink.samples(r.from, r.to)) {
    const buf = new Float32Array(s.numberOfFrames);
    s.copyTo(buf, { planeIndex: 0, format: 'f32-planar' });
    const sr = s.sampleRate;
    for (let i = 0; i < buf.length; i++) {
      const t = s.timestamp + i / sr;
      if (t < r.from || t >= r.to) continue;
      if (t - winStart >= WIN) {
        levels.push({ t: winStart, db: n ? 10 * Math.log10(acc / n + 1e-12) : -120 });
        winStart += WIN * Math.floor((t - winStart) / WIN);
        acc = 0; n = 0;
      }
      acc += buf[i] * buf[i]; n++;
    }
    s.close();
    post({ type: 'progress', value: Math.min(1, (s.timestamp - r.from) / span) });
  }
  if (n) levels.push({ t: winStart, db: 10 * Math.log10(acc / n + 1e-12) });
  input.dispose?.();
  const ranges: [number, number][] = [];
  let start: number | null = null;
  for (const l of levels) {
    if (l.db < r.thresholdDb) { if (start === null) start = l.t; }
    else if (start !== null) { ranges.push([start, l.t]); start = null; }
  }
  if (start !== null) ranges.push([start, r.to]);
  const kept = ranges
    .filter(([a, b]) => b - a >= r.minSilence)
    .map(([a, b]) => [a === r.from ? a : a + r.padding, b === r.to ? b : b - r.padding] as [number, number])
    .filter(([a, b]) => b - a > 0.05);
  post({ type: 'silence', ranges: kept, total: kept.reduce((s, [a, b]) => s + b - a, 0) });
}

/**
 * Loudness of the clip: mean power of the 400 ms windows that are not near-silent (gated like
 * EBU R128's relative gate, simplified), and the sample peak. Both in dBFS.
 */
async function loudness(r: Extract<AnalysisRequest, { type: 'loudness' }>) {
  const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  if (!track) throw new Error('This clip has no audio to analyse.');
  if (!(await track.canDecode())) throw new Error("This browser can't decode this clip's audio.");
  const WIN = 0.4;
  const wins: number[] = [];
  let acc = 0, n = 0, need = 0, peak = 0;
  const span = Math.max(0.001, r.to - r.from);
  const sink = new AudioSampleSink(track);
  for await (const s of sink.samples(r.from, r.to)) {
    const sr = s.sampleRate;
    if (!need) need = Math.round(WIN * sr);
    const chans = Math.min(2, s.numberOfChannels);
    const planes: Float32Array[] = [];
    for (let c = 0; c < chans; c++) { const b = new Float32Array(s.numberOfFrames); s.copyTo(b, { planeIndex: c, format: 'f32-planar' }); planes.push(b); }
    for (let i = 0; i < s.numberOfFrames; i++) {
      const t = s.timestamp + i / sr;
      if (t < r.from || t >= r.to) continue;
      let pw = 0;
      for (const b of planes) { const v = b[i]; pw += v * v; const a = Math.abs(v); if (a > peak) peak = a; }
      acc += pw / planes.length; n++;
      if (n >= need) { wins.push(acc / n); acc = 0; n = 0; }
    }
    s.close();
    post({ type: 'progress', value: Math.min(1, (s.timestamp - r.from) / span) });
  }
  if (n > need / 4) wins.push(acc / n);
  input.dispose?.();
  const db = (p: number) => 10 * Math.log10(p + 1e-12);
  const loud = wins.filter((p) => db(p) > -60);
  if (!loud.length) throw new Error('This clip is silent.');
  const mean = loud.reduce((a, b) => a + b, 0) / loud.length;
  const gated = loud.filter((p) => db(p) > db(mean) - 10); // relative gate
  const active = gated.reduce((a, b) => a + b, 0) / Math.max(1, gated.length);
  post({ type: 'loudness', activeDb: db(active), peakDb: 20 * Math.log10(peak + 1e-12) });
}

async function scenes(r: Extract<AnalysisRequest, { type: 'scenes' }>) {
  const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('This clip has no video to analyse.');
  const STEP = 0.2; // 5 frames per second is enough to find cuts
  const times: number[] = [];
  for (let t = r.from; t < r.to; t += STEP) times.push(t);
  const sink = new CanvasSink(track, { width: 64, height: 36, fit: 'fill', poolSize: 1 });
  let prev: Float32Array | null = null;
  const diffs: { t: number; d: number }[] = [];
  let i = 0;
  for await (const wc of sink.canvasesAtTimestamps(times)) {
    const t = times[i++];
    if (!wc) continue;
    const ctx = (wc.canvas as OffscreenCanvas).getContext('2d') as OffscreenCanvasRenderingContext2D;
    const px = ctx.getImageData(0, 0, 64, 36).data;
    const cur = new Float32Array(64 * 36 * 3);
    for (let k = 0, j = 0; k < px.length; k += 4) { cur[j++] = px[k]; cur[j++] = px[k + 1]; cur[j++] = px[k + 2]; }
    if (prev) {
      let s = 0;
      for (let k = 0; k < cur.length; k++) s += Math.abs(cur[k] - prev[k]);
      diffs.push({ t, d: s / cur.length / 255 });
    }
    prev = cur;
    if (i % 10 === 0) post({ type: 'progress', value: i / times.length });
  }
  input.dispose?.();
  const mean = diffs.reduce((s, x) => s + x.d, 0) / Math.max(1, diffs.length);
  const sd = Math.sqrt(diffs.reduce((s, x) => s + (x.d - mean) ** 2, 0) / Math.max(1, diffs.length));
  const threshold = Math.max(0.12 * (1.5 - r.sensitivity), mean + (3 - 2 * r.sensitivity) * sd);
  const cuts: number[] = [];
  for (const x of diffs) {
    if (x.d >= threshold && (!cuts.length || x.t - cuts[cuts.length - 1] > 0.6)) cuts.push(x.t - STEP / 2);
  }
  post({ type: 'scenes', cuts: cuts.filter((c) => c > r.from + 0.2 && c < r.to - 0.2) });
}

/**
 * Subject finder for smart reframe. A heuristic, not a trained model: every 0.2 s the picture is cut into a
 * 24x14 grid and each cell scores "how much it moved since the last sample" plus "how different it looks
 * from the rest of the frame". The strongest blob wins (smaller, far-away movers are ignored), and the
 * confidence says how clear that win was. Nothing leaves the device.
 */
async function subject(r: Extract<AnalysisRequest, { type: 'subject' }>) {
  const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('This clip has no video to analyse.');
  const STEP = 0.2, GW = 24, GH = 14, PW = 96, PH = 56;
  const times: number[] = [];
  for (let t = r.from; t < r.to - 0.01; t += STEP) times.push(t);
  if (!times.length) times.push(r.from);
  const sink = new CanvasSink(track, { width: PW, height: PH, fit: 'fill', poolSize: 1 });
  const out: { t: number; cx: number; cy: number; conf: number }[] = [];
  let prev: Float32Array | null = null;
  let i = 0;
  const cellW = PW / GW, cellH = PH / GH;
  for await (const wc of sink.canvasesAtTimestamps(times)) {
    const t = times[i++];
    if (!wc) continue;
    const ctx = (wc.canvas as OffscreenCanvas).getContext('2d') as OffscreenCanvasRenderingContext2D;
    const px = ctx.getImageData(0, 0, PW, PH).data;
    const cur = new Float32Array(PW * PH * 3);
    for (let k = 0, j = 0; k < px.length; k += 4) { cur[j++] = px[k]; cur[j++] = px[k + 1]; cur[j++] = px[k + 2]; }
    // median colour of the frame = "background"
    const med = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
      const hist = new Uint32Array(256);
      for (let k = ch; k < cur.length; k += 3) hist[cur[k] | 0]++;
      let acc = 0; const half = (PW * PH) / 2;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= half) { med[ch] = v; break; } }
    }
    let total = 0;
    if (prev) { for (let k = 0; k < cur.length; k++) total += Math.abs(cur[k] - prev[k]); total /= cur.length * 255; }
    const cut = total > 0.3; // a scene cut moves every cell: ignore motion for that sample
    const motion = new Float32Array(GW * GH), salient = new Float32Array(GW * GH);
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const gi = Math.min(GH - 1, (y / cellH) | 0) * GW + Math.min(GW - 1, (x / cellW) | 0);
      const o = (y * PW + x) * 3;
      salient[gi] += (Math.abs(cur[o] - med[0]) + Math.abs(cur[o + 1] - med[1]) + Math.abs(cur[o + 2] - med[2])) / 765;
      if (prev && !cut) motion[gi] += (Math.abs(cur[o] - prev[o]) + Math.abs(cur[o + 1] - prev[o + 1]) + Math.abs(cur[o + 2] - prev[o + 2])) / 765;
    }
    const per = cellW * cellH;
    const energy = new Float32Array(GW * GH);
    for (let g = 0; g < energy.length; g++) energy[g] = motion[g] / per + 0.5 * (salient[g] / per);
    // strongest 3x3 neighbourhood
    let best = -1, bx = 0, by = 0;
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = gy + dy, xx = gx + dx; if (yy < 0 || yy >= GH || xx < 0 || xx >= GW) continue; s += energy[yy * GW + xx]; n++; }
      s /= n;
      if (s > best) { best = s; bx = gx; by = gy; }
    }
    let wsum = 0, sx = 0, sy = 0;
    for (let gy = Math.max(0, by - 3); gy <= Math.min(GH - 1, by + 3); gy++) for (let gx = Math.max(0, bx - 3); gx <= Math.min(GW - 1, bx + 3); gx++) {
      const w = energy[gy * GW + gx] ** 2; wsum += w; sx += w * (gx + 0.5); sy += w * (gy + 0.5);
    }
    const conf = Math.min(1, best / 0.08);
    out.push(wsum > 0 ? { t, cx: sx / wsum / GW, cy: sy / wsum / GH, conf } : { t, cx: 0.5, cy: 0.5, conf: 0 });
    prev = cur;
    if (i % 5 === 0) post({ type: 'progress', value: i / times.length });
  }
  input.dispose?.();
  if (!out.length) throw new Error('No frames could be read from this clip.');
  post({ type: 'subject', samples: out, width: 0, height: 0 });
}

/** Voice print of each source-time range (see engine/voice.ts). Audio is mixed to mono and decimated to ~16 kHz. */
async function voices(r: Extract<AnalysisRequest, { type: 'voices' }>) {
  if (!r.ranges.length) { post({ type: 'voices', prints: [] }); return; }
  const input = new Input({ source: new BlobSource(r.blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  if (!track) throw new Error('This clip has no audio to analyse.');
  if (!(await track.canDecode())) throw new Error("This browser can't decode this clip's audio.");
  const from = Math.min(...r.ranges.map((x) => x[0])), to = Math.max(...r.ranges.map((x) => x[1]));
  const span = Math.max(0.001, to - from);
  let outRate = 0;
  const chunks: Float32Array[] = [];
  const sink = new AudioSampleSink(track);
  for await (const s of sink.samples(from, to)) {
    const sr = s.sampleRate;
    const f = Math.max(1, Math.round(sr / 16000));
    outRate = sr / f;
    const chans = Math.min(2, s.numberOfChannels);
    const planes: Float32Array[] = [];
    for (let c = 0; c < chans; c++) { const b = new Float32Array(s.numberOfFrames); s.copyTo(b, { planeIndex: c, format: 'f32-planar' }); planes.push(b); }
    const n = Math.floor(s.numberOfFrames / f);
    const o = new Float32Array(n + 1);
    o[0] = s.timestamp; // chunk start time rides in slot 0
    for (let i = 0; i < n; i++) { let a = 0; for (let k = 0; k < f; k++) for (const b of planes) a += b[i * f + k]; o[i + 1] = a / (f * chans); }
    chunks.push(o);
    s.close();
    post({ type: 'progress', value: Math.min(1, (s.timestamp - from) / span) });
  }
  input.dispose?.();
  if (!outRate) throw new Error('This clip has no audio to analyse.');
  const total = chunks.reduce((a, c) => a + c.length - 1, 0);
  const all = new Float32Array(total);
  let pos = 0;
  const t0 = chunks[0][0];
  for (const c of chunks) { all.set(c.subarray(1), pos); pos += c.length - 1; }
  const prints = r.ranges.map(([a, b]) => {
    const i0 = Math.max(0, Math.round((a - t0) * outRate)), i1 = Math.min(all.length, Math.round((b - t0) * outRate));
    return i1 - i0 > 1024 ? voicePrint(all.subarray(i0, i1), outRate) : null;
  });
  post({ type: 'voices', prints });
}
