/// <reference lib="webworker" />
/**
 * Export worker: decodes source media, composites every frame on an OffscreenCanvas,
 * mixes audio, and encodes to MP4 with WebCodecs (via mediabunny, MPL-2.0).
 * Runs entirely off the main thread and entirely on the user's device.
 */
import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, CanvasSink,
  CanvasSource, Input, Mp4OutputFormat, WebMOutputFormat, Output, QUALITY_HIGH, QUALITY_LOW, QUALITY_MEDIUM, QUALITY_VERY_HIGH, StreamTarget,
  getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, type InputAudioTrack, type Quality, type StreamTargetChunk, type Target, type WrappedCanvas,
} from 'mediabunny';
import type { AudioClip, Project, VideoClip, VisualClip } from '../types/project';
import { drawFrame, type FrameSource } from '../engine/render';
import { audibleTrackIds, clipEnd, clipGainAt, duckFactor, projectDuration } from '../engine/timeline';
import { FilterChain, fxChain } from '../utils/biquad';
import { ColorProcessor } from '../engine/color';
import { parseCube } from '../utils/lut';
import { timeStretch } from '../utils/timestretch';
import { bgActive, matteTime } from '../engine/matte';

export type VideoCodecChoice = 'auto' | 'avc' | 'hevc' | 'vp9' | 'av1';
export type AudioCodecChoice = 'auto' | 'aac' | 'opus';
export type QualityChoice = 'low' | 'medium' | 'high' | 'very-high';

export interface ExportRequest {
  type: 'start';
  project: Project;
  media: Record<string, Blob>;
  width: number;
  height: number;
  fps: number;
  quality: QualityChoice;
  /** explicit video bitrate in bits/s; overrides `quality` when set */
  bitrate?: number;
  videoCodec?: VideoCodecChoice;
  audioCodec?: AudioCodecChoice;
  /** audio bitrate in bits/s (default: high quality preset) */
  audioBitrate?: number;
  /** When the output shape differs from the project: letterbox ('fit') or crop ('fill'). */
  reframe?: 'fit' | 'fill';
  /** Transparent background: WebM + VP9 with alpha (needs VP9 encoding). */
  transparent?: boolean;
  /** finished export files (OPFS names) that must not be deleted */
  keepFiles?: string[];
}

const QUALITY: Record<QualityChoice, Quality> = { low: QUALITY_LOW, medium: QUALITY_MEDIUM, high: QUALITY_HIGH, 'very-high': QUALITY_VERY_HIGH };
/** Longest clip (source seconds) whose audio is pitch-preserved in memory; longer clips are resampled. */
const MAX_STRETCH_SECONDS = 600;

export type ExportMessage =
  | { type: 'progress'; phase: 'audio' | 'video' | 'finalizing'; value: number }
  | { type: 'done'; file: Blob; opfsName?: string; storage: 'opfs' | 'memory'; mimeType: string; videoCodec: string; audioCodec: string | null }
  | { type: 'error'; message: string }
  | { type: 'canceled' };

const SAMPLE_RATE = 48000;
const AUDIO_WINDOW = 10; // seconds mixed at a time (keeps memory flat for long projects)
const EXPORT_PREFIX = 'apni-export-';
let canceled = false;
let activeOutput: Output | null = null;

const post = (m: ExportMessage, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = async (e: MessageEvent<ExportRequest | { type: 'cancel' }>) => {
  if (e.data.type === 'cancel') {
    canceled = true;
    try { await activeOutput?.cancel(); } catch { /* ignore */ }
    return;
  }
  canceled = false;
  stretched.clear();
  chains.clear();
  try {
    await runExport(e.data);
  } catch (err) {
    if (canceled) post({ type: 'canceled' });
    else post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  } finally {
    stretched.clear();
  }
};

function checkCancel() {
  if (canceled) throw new Error('canceled');
}

async function runExport(req: ExportRequest) {
  const { project, media, fps } = req;
  const W = req.width - (req.width % 2);
  const H = req.height - (req.height % 2);
  const duration = projectDuration(project);
  if (duration <= 0) throw new Error('The timeline is empty. Add a clip before exporting.');

  // uploaded fonts: register them in the worker so text renders exactly like the preview
  for (const a of project.assets) {
    if (a.kind !== 'font' || !a.fontFamily || !media[a.id]) continue;
    try {
      const face = new FontFace(a.fontFamily, await media[a.id].arrayBuffer());
      await face.load();
      (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
    } catch { /* falls back to the system font, as in the preview */ }
  }

  const inputs = new Map<string, Input>();
  const inputFor = (assetId: string) => {
    let inp = inputs.get(assetId);
    if (!inp) {
      const blob = media[assetId];
      if (!blob) throw new Error('A media file used in this project is missing from storage. Re-import it.');
      inp = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
      inputs.set(assetId, inp);
    }
    return inp;
  };

  const wantV = req.transparent ? ['vp9'] as const : req.videoCodec && req.videoCodec !== 'auto' ? [req.videoCodec] : ['avc', 'vp9', 'av1', 'hevc'] as const;
  const videoCodec = await getFirstEncodableVideoCodec([...wantV], { width: W, height: H });
  if (!videoCodec && req.transparent) throw new Error(`This browser can't encode VP9 at ${W}x${H}, which transparent video needs. Turn off "Transparent background" or try a lower resolution.`);
  if (!videoCodec) {
    throw new Error(req.videoCodec && req.videoCodec !== 'auto'
      ? `This browser can't encode ${req.videoCodec.toUpperCase()} at ${W}x${H}. Choose "Auto" or a lower resolution.`
      : `This browser can't encode ${W}x${H} video. Try a lower resolution or a Chromium-based browser.`);
  }
  const quality: Quality | number = req.bitrate && req.bitrate > 0 ? req.bitrate : QUALITY[req.quality] ?? QUALITY_HIGH;

  const sink = await createTarget(req.transparent ? 'webm' : 'mp4', req.keepFiles ?? []);
  const output = new Output({ format: req.transparent ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: sink.kind === 'opfs' ? false : 'in-memory' }), target: sink.target });
  activeOutput = output;

  const canvas = new OffscreenCanvas(W, H);
  const outCtx = canvas.getContext('2d', { alpha: !!req.transparent })!;
  // Output shape differs from the project (e.g. 16:9 project exported as 9:16): render the project
  // frame on its own canvas, then fit (letterbox) or fill (centre crop) it into the output.
  const pw = project.settings.width, ph = project.settings.height;
  const sameShape = Math.abs(W / H - pw / ph) < 0.01;
  const rs = sameShape ? 1 : req.reframe === 'fill' ? Math.max(W / pw, H / ph) : Math.min(W / pw, H / ph);
  const innerW = sameShape ? W : Math.max(2, Math.round(pw * rs)), innerH = sameShape ? H : Math.max(2, Math.round(ph * rs));
  const inner = sameShape ? null : new OffscreenCanvas(innerW, innerH);
  const ctx = inner ? inner.getContext('2d', { alpha: !!req.transparent })! : outCtx;
  const videoSource = new CanvasSource(canvas, {
    codec: videoCodec,
    alpha: req.transparent ? 'keep' : 'discard',
    bitrate: quality,
    keyFrameInterval: 2,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });

  // ---------- AUDIO MIX ----------
  const assetsById = new Map(project.assets.map((a) => [a.id, a]));
  const audible: (VideoClip | AudioClip)[] = [];
  const audibleTracks = audibleTrackIds(project);
  for (const tr of project.tracks) {
    if (!audibleTracks.has(tr.id)) continue;
    for (const c of tr.clips) {
      if ((c.type !== 'video' && c.type !== 'audio') || c.muted || c.volume <= 0) continue;
      const a = assetsById.get(c.assetId);
      if (a?.hasAudio) audible.push(c);
    }
  }
  let audioCodec: string | null = null;
  let audioSource: AudioSampleSource | null = null;
  if (audible.length) {
    const wantA = req.audioCodec && req.audioCodec !== 'auto' ? [req.audioCodec] : ['aac', 'opus'] as const;
    audioCodec = await getFirstEncodableAudioCodec(req.transparent ? ['opus'] : [...wantA], { numberOfChannels: 2, sampleRate: SAMPLE_RATE });
    if (!audioCodec && req.audioCodec && req.audioCodec !== 'auto') throw new Error(`This browser can't encode ${req.audioCodec.toUpperCase()} audio. Choose "Auto".`);
    if (audioCodec) {
      audioSource = new AudioSampleSource({ codec: audioCodec as 'aac' | 'opus', bitrate: req.audioBitrate && req.audioBitrate > 0 ? req.audioBitrate : QUALITY_HIGH });
      output.addAudioTrack(audioSource);
    }
  }

  await output.start();

  if (audioSource) {
    const windows = Math.ceil(duration / AUDIO_WINDOW);
    for (let w = 0; w < windows; w++) {
      checkCancel();
      const wStart = w * AUDIO_WINDOW;
      const wEnd = Math.min(duration, wStart + AUDIO_WINDOW);
      const n = Math.round((wEnd - wStart) * SAMPLE_RATE);
      if (n <= 0) continue;
      const L = new Float32Array(n);
      const R = new Float32Array(n);
      for (const c of audible) {
        if (clipEnd(c) <= wStart || c.start >= wEnd) continue;
        const chain = filtersFor(c);
        if (!chain && !(c.audioFx?.duck)) { await mixClipWindow(c, inputFor(c.assetId), L, R, wStart, wEnd); continue; }
        // EQ / clean-up / ducking: mix this clip alone, process it, then add it to the window
        const cL = new Float32Array(n), cR = new Float32Array(n);
        await mixClipWindow(c, inputFor(c.assetId), cL, cR, wStart, wEnd);
        if (chain) { chain.process(cL, 0); chain.process(cR, 1); }
        const ducks = (c.audioFx?.duck ?? 0) > 0;
        for (let i = 0; i < n; i++) {
          const d = ducks ? duckFactor(project, c, wStart + i / SAMPLE_RATE) : 1;
          L[i] += cL[i] * d; R[i] += cR[i] * d;
        }
      }
      const planar = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        planar[i] = Math.max(-1, Math.min(1, L[i]));
        planar[n + i] = Math.max(-1, Math.min(1, R[i]));
      }
      const sample = new AudioSample({ data: planar, format: 'f32-planar', numberOfChannels: 2, sampleRate: SAMPLE_RATE, timestamp: wStart });
      await audioSource.add(sample);
      sample.close();
      post({ type: 'progress', phase: 'audio', value: (w + 1) / windows });
    }
    audioSource.close();
  }

  // ---------- VIDEO ----------
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const iterators = new Map<string, AsyncGenerator<WrappedCanvas | null, void, unknown>>();
  const current = new Map<string, FrameSource | null>();
  const videoClips: VideoClip[] = [];
  const imageClips: VisualClip[] = [];
  for (const tr of project.tracks) if (tr.type === 'video' && !tr.hidden) for (const c of tr.clips) {
    if (c.type === 'video') videoClips.push(c);
    else if (c.type === 'image') imageClips.push(c);
  }
  // still images: decode each once
  const bitmaps = new Map<string, ImageBitmap>();
  for (const c of imageClips) {
    if (c.type !== 'image' || bitmaps.has(c.assetId)) continue;
    const blob = media[c.assetId];
    if (!blob) throw new Error('An image used in this project is missing from storage. Re-import it.');
    bitmaps.set(c.assetId, await createImageBitmap(blob));
  }
  // colour grading (GPU) + LUTs
  const color = new ColorProcessor();
  const gpu = color.available ? color : null;
  if (gpu) {
    for (const tr of project.tracks) for (const c of tr.clips) {
      if ((c.type === 'video' || c.type === 'image') && c.adjustments.lutAssetId && !gpu.hasLut(c.adjustments.lutAssetId)) {
        const blob = media[c.adjustments.lutAssetId];
        if (blob) gpu.setLut(c.adjustments.lutAssetId, parseCube(await blob.text()));
      }
    }
  }

  const frameTimes = (c: VideoClip) => {
    const ts: number[] = [];
    const first = Math.ceil(c.start * fps - 1e-6);
    const last = Math.ceil(clipEnd(c) * fps - 1e-6) - 1;
    for (let i = first; i <= last; i++) {
      const src = c.in + (i / fps - c.start) * c.speed;
      ts.push(Math.min(src, c.out - 1e-4));
    }
    return ts;
  };

  const getIterator = async (c: VideoClip) => {
    let it = iterators.get(c.id);
    if (!it) {
      const track = await inputFor(c.assetId).getPrimaryVideoTrack();
      if (!track) throw new Error('A video clip has no video track.');
      const sink = new CanvasSink(track, { poolSize: 2 });
      it = sink.canvasesAtTimestamps(frameTimes(c));
      iterators.set(c.id, it);
    }
    return it;
  };

  // background-removal mattes: decoded next to their clip at the same source times
  const matteIts = new Map<string, AsyncGenerator<WrappedCanvas | null, void, unknown>>();
  const matteCur = new Map<string, FrameSource | null>();
  const getMatteIterator = async (c: VideoClip) => {
    let it = matteIts.get(c.id);
    if (!it && bgActive(c.bgRemoval)) {
      const bg = c.bgRemoval;
      const track = await inputFor(bg.matteAssetId).getPrimaryVideoTrack();
      if (!track) throw new Error('A background-removal matte is damaged. Remove the background again.');
      const sink = new CanvasSink(track, { poolSize: 2 });
      it = sink.canvasesAtTimestamps(frameTimes(c).map((t) => matteTime(bg, t)));
      matteIts.set(c.id, it);
    }
    return it ?? null;
  };

  const frameDur = 1 / fps;
  for (let i = 0; i < totalFrames; i++) {
    checkCancel();
    const t = i / fps;
    for (const c of videoClips) {
      const firstFrame = Math.ceil(c.start * fps - 1e-6);
      const lastFrame = Math.ceil(clipEnd(c) * fps - 1e-6) - 1;
      if (i < firstFrame || i > lastFrame) continue;
      const it = await getIterator(c);
      const r = await it.next();
      const wc = r.done ? null : r.value;
      if (wc) current.set(c.id, { image: wc.canvas, width: wc.canvas.width, height: wc.canvas.height });
      const mit = await getMatteIterator(c);
      if (mit) {
        const mr = await mit.next();
        const mc = mr.done ? null : mr.value;
        if (mc) matteCur.set(c.id, { image: mc.canvas, width: mc.canvas.width, height: mc.canvas.height });
      }
    }
    drawFrame(ctx, innerW, innerH, project, t, (c) => {
      if (c.type === 'image') { const b = bitmaps.get(c.assetId); return b ? { image: b, width: b.width, height: b.height } : null; }
      const f = current.get(c.id) ?? null;
      return f ? { ...f, matte: matteCur.get(c.id) ?? null } : null;
    }, { color: gpu, transparent: req.transparent });
    if (inner) {
      if (req.transparent) outCtx.clearRect(0, 0, W, H);
      else { outCtx.fillStyle = project.settings.background || '#000'; outCtx.fillRect(0, 0, W, H); }
      outCtx.drawImage(inner, Math.round((W - innerW) / 2), Math.round((H - innerH) / 2));
    }
    await videoSource.add(t, frameDur);
    for (const c of videoClips) {
      if (i === Math.ceil(clipEnd(c) * fps - 1e-6) - 1) {
        current.delete(c.id);
        await iterators.get(c.id)?.return(undefined);
        iterators.delete(c.id);
        matteCur.delete(c.id);
        await matteIts.get(c.id)?.return(undefined);
        matteIts.delete(c.id);
      }
    }
    if (i % 5 === 0) post({ type: 'progress', phase: 'video', value: i / totalFrames });
  }
  videoSource.close();
  for (const b of bitmaps.values()) b.close();

  post({ type: 'progress', phase: 'finalizing', value: 1 });
  await output.finalize();
  for (const inp of inputs.values()) inp.dispose?.();
  const file = await sink.finish();
  post({ type: 'done', file, opfsName: sink.name, storage: sink.kind, mimeType: await output.getMimeType(), videoCodec, audioCodec });
}

/**
 * Prefer streaming the MP4 straight to disk (Origin Private File System) so long exports
 * don't have to fit in memory. Falls back to an in-memory buffer where OPFS sync access
 * handles are unavailable.
 */
async function createTarget(ext: 'mp4' | 'webm', keep: string[]): Promise<{ kind: 'opfs' | 'memory'; name?: string; target: Target; finish: () => Promise<Blob> }> {
  try {
    const root = await navigator.storage.getDirectory();
    // Remove leftovers of old exports, but never a finished file the export queue still offers for download,
    // and never a very recent file (another tab may be writing it).
    for await (const [name] of (root as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      const ts = Number(name.slice(EXPORT_PREFIX.length).split('.')[0]);
      if (name.startsWith(EXPORT_PREFIX) && !keep.includes(name) && !(Date.now() - ts < 10 * 60_000)) await root.removeEntry(name).catch(() => {});
    }
    const name = `${EXPORT_PREFIX}${Date.now()}.${ext}`;
    const fh = await root.getFileHandle(name, { create: true });
    const access = await (fh as unknown as { createSyncAccessHandle(): Promise<{ write(d: BufferSource, o: { at: number }): number; flush(): void; close(): void }> }).createSyncAccessHandle();
    let closed = false;
    const close = () => { if (!closed) { closed = true; access.flush(); access.close(); } };
    const writable = new WritableStream<StreamTargetChunk>({
      write(chunk) { access.write(chunk.data, { at: chunk.position }); },
      close,
      abort: close,
    });
    return {
      kind: 'opfs',
      name,
      target: new StreamTarget(writable, { chunked: true, chunkSize: 8 * 1024 * 1024 }),
      finish: async () => { close(); const f = await fh.getFile(); return new Blob([f], { type: `video/${ext}` }); },
    };
  } catch {
    const target = new BufferTarget();
    return { kind: 'memory', target, finish: async () => new Blob([target.buffer!], { type: `video/${ext}` }) };
  }
}

/** Pitch-preserved audio of whole clips (speed != 1), computed once per export. */
const stretched = new Map<string, { sr: number; ch: Float32Array[] } | null>();

async function decodeRange(track: InputAudioTrack, a: number, b: number): Promise<{ sr: number; ch: Float32Array[] }> {
  const sink = new AudioSampleSink(track);
  const parts: { ts: number; ch: Float32Array[] }[] = [];
  let sr = 48000;
  for await (const sample of sink.samples(a, b)) {
    if (canceled) { sample.close(); throw new Error('canceled'); }
    sr = sample.sampleRate;
    const ch: Float32Array[] = [];
    for (let p = 0; p < Math.min(sample.numberOfChannels, 2); p++) {
      const buf = new Float32Array(sample.numberOfFrames);
      sample.copyTo(buf, { planeIndex: p, format: 'f32-planar' });
      ch.push(buf);
    }
    if (ch.length === 1) ch.push(ch[0]);
    parts.push({ ts: sample.timestamp, ch });
    sample.close();
  }
  const n = Math.max(1, Math.round((b - a) * sr));
  const out = [new Float32Array(n), new Float32Array(n)];
  for (const part of parts) {
    const off = Math.round((part.ts - a) * sr);
    for (let c = 0; c < 2; c++) {
      const src = part.ch[c];
      for (let i = 0; i < src.length; i++) { const o = off + i; if (o >= 0 && o < n) out[c][o] = src[i]; }
    }
  }
  return { sr, ch: out };
}

const chains = new Map<string, FilterChain | null>();
/** One continuous filter chain per clip for the whole export (state carries across windows). */
function filtersFor(c: VideoClip | AudioClip): FilterChain | null {
  if (!chains.has(c.id)) { const f = new FilterChain(fxChain(c.audioFx), SAMPLE_RATE); chains.set(c.id, f.empty ? null : f); }
  return chains.get(c.id)!;
}

async function stretchedFor(c: VideoClip | AudioClip, track: InputAudioTrack) {
  if (stretched.has(c.id)) return stretched.get(c.id)!;
  let r: { sr: number; ch: Float32Array[] } | null = null;
  if (c.out - c.in <= MAX_STRETCH_SECONDS) {
    const d = await decodeRange(track, c.in, c.out);
    r = { sr: d.sr, ch: timeStretch(d.ch, c.speed, d.sr) };
  }
  stretched.set(c.id, r);
  return r;
}

/** Decode the part of a clip that falls inside [wStart, wEnd) and add it (speed, volume, fades) into the window buffers. */
async function mixClipWindow(c: VideoClip | AudioClip, input: Input, L: Float32Array, R: Float32Array, wStart: number, wEnd: number) {
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) return;
  const a = Math.max(wStart, c.start);
  const b = Math.min(wEnd, clipEnd(c));
  if (b <= a) return;
  if (c.speed !== 1 && c.preservePitch !== false) {
    const st = await stretchedFor(c, track);
    if (st) {
      const n = L.length;
      const oA = Math.max(0, Math.floor((a - wStart) * SAMPLE_RATE));
      const oB = Math.min(n, Math.ceil((b - wStart) * SAMPLE_RATE));
      const len = st.ch[0].length;
      for (let o = oA; o < oB; o++) {
        const t = wStart + o / SAMPLE_RATE;
        const pos = (t - c.start) * st.sr;
        const i0 = Math.floor(pos);
        if (i0 < 0 || i0 >= len) continue;
        const i1 = Math.min(len - 1, i0 + 1), frac = pos - i0, g = clipGainAt(c, t);
        L[o] += (st.ch[0][i0] + (st.ch[0][i1] - st.ch[0][i0]) * frac) * g;
        R[o] += (st.ch[1][i0] + (st.ch[1][i1] - st.ch[1][i0]) * frac) * g;
      }
      return;
    }
  }
  const srcA = c.in + (a - c.start) * c.speed;
  const srcB = Math.min(c.out, c.in + (b - c.start) * c.speed);
  const sink = new AudioSampleSink(track);
  const n = L.length;
  for await (const sample of sink.samples(srcA, srcB)) {
    if (canceled) { sample.close(); throw new Error('canceled'); }
    const sr = sample.sampleRate;
    const nf = sample.numberOfFrames;
    const planes: Float32Array[] = [];
    for (let p = 0; p < Math.min(sample.numberOfChannels, 2); p++) {
      const buf = new Float32Array(nf);
      sample.copyTo(buf, { planeIndex: p, format: 'f32-planar' });
      planes.push(buf);
    }
    const left = planes[0];
    const right = planes[1] ?? planes[0];
    const sStart = sample.timestamp;
    const sEnd = sStart + nf / sr;
    const tA = Math.max(a, c.start + (sStart - c.in) / c.speed);
    const tB = Math.min(b, c.start + (sEnd - c.in) / c.speed);
    const oA = Math.max(0, Math.floor((tA - wStart) * SAMPLE_RATE));
    const oB = Math.min(n, Math.ceil((tB - wStart) * SAMPLE_RATE));
    for (let o = oA; o < oB; o++) {
      const t = wStart + o / SAMPLE_RATE;
      const pos = (c.in + (t - c.start) * c.speed - sStart) * sr;
      const i0 = Math.floor(pos);
      if (i0 < 0 || i0 >= nf) continue;
      const i1 = Math.min(nf - 1, i0 + 1);
      const frac = pos - i0;
      const g = clipGainAt(c, t);
      L[o] += (left[i0] + (left[i1] - left[i0]) * frac) * g;
      R[o] += (right[i0] + (right[i1] - right[i0]) * frac) * g;
    }
    sample.close();
  }
}
