/// <reference lib="webworker" />
/**
 * Export worker: decodes source media, composites every frame on an OffscreenCanvas,
 * mixes audio, and encodes to MP4 with WebCodecs (via mediabunny, MPL-2.0).
 * Runs entirely off the main thread and entirely on the user's device.
 */
import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, CanvasSink,
  CanvasSource, Input, Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_MEDIUM, StreamTarget,
  getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, type StreamTargetChunk, type Target, type WrappedCanvas,
} from 'mediabunny';
import type { AudioClip, Project, VideoClip } from '../types/project';
import { drawFrame, type FrameSource } from '../engine/render';
import { clipEnd, clipGainAt, projectDuration } from '../engine/timeline';

export interface ExportRequest {
  type: 'start';
  project: Project;
  media: Record<string, Blob>;
  width: number;
  height: number;
  fps: number;
  quality: 'high' | 'medium';
}

export type ExportMessage =
  | { type: 'progress'; phase: 'audio' | 'video' | 'finalizing'; value: number }
  | { type: 'done'; file: Blob; storage: 'opfs' | 'memory'; mimeType: string; videoCodec: string; audioCodec: string | null }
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
  try {
    await runExport(e.data);
  } catch (err) {
    if (canceled) post({ type: 'canceled' });
    else post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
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

  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1', 'hevc'], { width: W, height: H });
  if (!videoCodec) throw new Error(`This browser can't encode ${W}x${H} video. Try 720p or a Chromium-based browser.`);

  const sink = await createTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: sink.kind === 'opfs' ? false : 'in-memory' }), target: sink.target });
  activeOutput = output;

  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const videoSource = new CanvasSource(canvas, {
    codec: videoCodec,
    bitrate: req.quality === 'high' ? QUALITY_HIGH : QUALITY_MEDIUM,
    keyFrameInterval: 2,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });

  // ---------- AUDIO MIX ----------
  const assetsById = new Map(project.assets.map((a) => [a.id, a]));
  const audible: (VideoClip | AudioClip)[] = [];
  for (const tr of project.tracks) {
    if (tr.muted || tr.type === 'text' || (tr.type === 'video' && tr.hidden)) continue;
    for (const c of tr.clips) {
      if (c.type === 'text' || c.muted || c.volume <= 0) continue;
      const a = assetsById.get(c.assetId);
      if (a?.hasAudio) audible.push(c);
    }
  }
  let audioCodec: string | null = null;
  let audioSource: AudioSampleSource | null = null;
  if (audible.length) {
    audioCodec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: SAMPLE_RATE });
    if (audioCodec) {
      audioSource = new AudioSampleSource({ codec: audioCodec as 'aac' | 'opus', bitrate: QUALITY_HIGH });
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
        await mixClipWindow(c, inputFor(c.assetId), L, R, wStart, wEnd);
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
  for (const tr of project.tracks) if (tr.type === 'video' && !tr.hidden) for (const c of tr.clips) if (c.type === 'video') videoClips.push(c);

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
    }
    drawFrame(ctx, W, H, project, t, (c) => current.get(c.id) ?? null);
    await videoSource.add(t, frameDur);
    for (const c of videoClips) {
      if (i === Math.ceil(clipEnd(c) * fps - 1e-6) - 1) {
        current.delete(c.id);
        await iterators.get(c.id)?.return(undefined);
        iterators.delete(c.id);
      }
    }
    if (i % 5 === 0) post({ type: 'progress', phase: 'video', value: i / totalFrames });
  }
  videoSource.close();

  post({ type: 'progress', phase: 'finalizing', value: 1 });
  await output.finalize();
  for (const inp of inputs.values()) inp.dispose?.();
  const file = await sink.finish();
  post({ type: 'done', file, storage: sink.kind, mimeType: await output.getMimeType(), videoCodec, audioCodec });
}

/**
 * Prefer streaming the MP4 straight to disk (Origin Private File System) so long exports
 * don't have to fit in memory. Falls back to an in-memory buffer where OPFS sync access
 * handles are unavailable.
 */
async function createTarget(): Promise<{ kind: 'opfs' | 'memory'; target: Target; finish: () => Promise<Blob> }> {
  try {
    const root = await navigator.storage.getDirectory();
    // remove files from previous exports (their download URLs are no longer in use)
    for await (const [name] of (root as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      if (name.startsWith(EXPORT_PREFIX)) await root.removeEntry(name).catch(() => {});
    }
    const fh = await root.getFileHandle(`${EXPORT_PREFIX}${Date.now()}.mp4`, { create: true });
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
      target: new StreamTarget(writable, { chunked: true, chunkSize: 8 * 1024 * 1024 }),
      finish: async () => { close(); return fh.getFile(); },
    };
  } catch {
    const target = new BufferTarget();
    return { kind: 'memory', target, finish: async () => new Blob([target.buffer!], { type: 'video/mp4' }) };
  }
}

/** Decode the part of a clip that falls inside [wStart, wEnd) and add it (speed, volume, fades) into the window buffers. */
async function mixClipWindow(c: VideoClip | AudioClip, input: Input, L: Float32Array, R: Float32Array, wStart: number, wEnd: number) {
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) return;
  const a = Math.max(wStart, c.start);
  const b = Math.min(wEnd, clipEnd(c));
  if (b <= a) return;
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
