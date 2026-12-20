/// <reference lib="webworker" />
/**
 * Export worker: decodes source media, composites every frame on an OffscreenCanvas,
 * mixes audio, and encodes to MP4 with WebCodecs (via mediabunny, MPL-2.0).
 * Runs entirely off the main thread and entirely on the user's device.
 */
import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, CanvasSink,
  CanvasSource, Input, Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_MEDIUM,
  getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, type WrappedCanvas,
} from 'mediabunny';
import type { AudioClip, Project, VideoClip } from '../types/project';
import { drawFrame, type FrameSource } from '../engine/render';
import { clipDuration, clipEnd, clipGainAt, projectDuration } from '../engine/timeline';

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
  | { type: 'done'; buffer: ArrayBuffer; mimeType: string; videoCodec: string; audioCodec: string | null }
  | { type: 'error'; message: string }
  | { type: 'canceled' };

const SAMPLE_RATE = 48000;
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

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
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
    const total = Math.ceil(duration * SAMPLE_RATE);
    const L = new Float32Array(total);
    const R = new Float32Array(total);
    for (let ci = 0; ci < audible.length; ci++) {
      checkCancel();
      await mixClip(audible[ci], inputFor(audible[ci].assetId), L, R);
      post({ type: 'progress', phase: 'audio', value: (ci + 1) / audible.length });
    }
    // feed in 1-second planar chunks
    const chunk = SAMPLE_RATE;
    for (let s = 0; s < total; s += chunk) {
      checkCancel();
      const n = Math.min(chunk, total - s);
      const planar = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        planar[i] = Math.max(-1, Math.min(1, L[s + i]));
        planar[n + i] = Math.max(-1, Math.min(1, R[s + i]));
      }
      const sample = new AudioSample({ data: planar, format: 'f32-planar', numberOfChannels: 2, sampleRate: SAMPLE_RATE, timestamp: s / SAMPLE_RATE });
      await audioSource.add(sample);
      sample.close();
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
  const buffer = output.target.buffer!;
  post({ type: 'done', buffer, mimeType: await output.getMimeType(), videoCodec, audioCodec }, [buffer]);
}

/** Decode one clip's audio and add it (with speed, volume and fades) into the stereo mix. */
async function mixClip(c: VideoClip | AudioClip, input: Input, L: Float32Array, R: Float32Array) {
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) return;
  const sink = new AudioSampleSink(track);
  const total = L.length;
  const clipStart = c.start;
  const clipStop = c.start + clipDuration(c);
  for await (const sample of sink.samples(c.in, c.out)) {
    if (canceled) { sample.close(); throw new Error('canceled'); }
    const sr = sample.sampleRate;
    const nf = sample.numberOfFrames;
    const ch = sample.numberOfChannels;
    const planes: Float32Array[] = [];
    for (let p = 0; p < Math.min(ch, 2); p++) {
      const buf = new Float32Array(nf);
      sample.copyTo(buf, { planeIndex: p, format: 'f32-planar' });
      planes.push(buf);
    }
    const left = planes[0];
    const right = planes[1] ?? planes[0];
    const sStart = sample.timestamp;
    const sEnd = sStart + nf / sr;
    // output time range covered by this chunk
    const tA = Math.max(clipStart, clipStart + (sStart - c.in) / c.speed);
    const tB = Math.min(clipStop, clipStart + (sEnd - c.in) / c.speed);
    const oA = Math.max(0, Math.floor(tA * SAMPLE_RATE));
    const oB = Math.min(total, Math.ceil(tB * SAMPLE_RATE));
    for (let o = oA; o < oB; o++) {
      const t = o / SAMPLE_RATE;
      const srcT = c.in + (t - clipStart) * c.speed;
      const pos = (srcT - sStart) * sr;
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
