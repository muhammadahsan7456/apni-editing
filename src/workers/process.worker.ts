/// <reference lib="webworker" />
/**
 * Clip processing worker: makes a new media file from part of a source file, entirely on the device.
 * - 'reverse': a reversed copy (video frames last-to-first, audio samples last-to-first).
 * The result is an ordinary MP4/WebM, so preview, trimming, seeking, speed and export treat it like any clip.
 */
import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input,
  Mp4OutputFormat, Output, QUALITY_HIGH, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from 'mediabunny';
import { MAX_REVERSE_SECONDS, pickFps, reverseFrameCount, reversePcm, reverseSize, reverseWindows } from '../engine/reverse';

export interface ProcessRequest {
  type: 'start';
  op: 'reverse';
  file: Blob;
  /** source range in seconds */
  start: number;
  end: number;
  /** include the audio track (when the source has decodable audio) */
  audio: boolean;
}
export type ProcessMessage =
  | { type: 'progress'; phase: 'audio' | 'video' | 'finalizing'; value: number }
  | { type: 'done'; file: Blob; width: number; height: number; duration: number; fps: number; hasAudio: boolean; videoCodec: string; audioCodec: string | null }
  | { type: 'error'; message: string }
  | { type: 'canceled' };

const WINDOW_FRAMES = 15;
const SAMPLE_RATE = 48000;
let canceled = false;
let active: Output | null = null;
const post = (m: ProcessMessage) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (e: MessageEvent<ProcessRequest | { type: 'cancel' }>) => {
  if (e.data.type === 'cancel') { canceled = true; try { await active?.cancel(); } catch { /* ignore */ } return; }
  canceled = false;
  try {
    await reverse(e.data);
  } catch (err) {
    if (canceled) post({ type: 'canceled' });
    else post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
const check = () => { if (canceled) throw new Error('canceled'); };

async function reverse(req: ProcessRequest) {
  const start = Math.max(0, req.start), end = Math.max(start, req.end);
  if (end - start < 0.05) throw new Error('This clip is too short to reverse.');
  if (end - start > MAX_REVERSE_SECONDS + 0.01) throw new Error(`Reverse works on up to ${MAX_REVERSE_SECONDS / 60} minutes at a time. Trim or split the clip first.`);
  const input = new Input({ source: new BlobSource(req.file), formats: ALL_FORMATS });
  const vTrack = await input.getPrimaryVideoTrack();
  if (!vTrack || !(await vTrack.canDecode())) throw new Error("This browser can't decode the clip's video.");
  const stats = await vTrack.computePacketStats(120).catch(() => null);
  const fps = pickFps(stats?.averagePacketRate);
  const { width, height } = reverseSize(vTrack.displayWidth, vTrack.displayHeight);
  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height });
  if (!videoCodec) throw new Error(`This browser can't encode ${width}x${height} video.`);

  const aTrack = req.audio ? await input.getPrimaryAudioTrack() : null;
  const audioOk = !!aTrack && (await aTrack.canDecode());
  const audioCodec = audioOk ? await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: SAMPLE_RATE }) : null;

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  active = output;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  // high bitrate: the copy is an intermediate that gets re-encoded on export
  const video = new CanvasSource(canvas, { codec: videoCodec, bitrate: QUALITY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(video, { frameRate: fps });
  let audio: AudioSampleSource | null = null;
  if (audioCodec) { audio = new AudioSampleSource({ codec: audioCodec as 'aac' | 'opus', bitrate: 192_000 }); output.addAudioTrack(audio); }
  await output.start();

  // ---- audio: decode the range, resample to 48 kHz stereo, reverse ----
  if (audio && aTrack) {
    const n = Math.max(1, Math.round((end - start) * SAMPLE_RATE));
    const L = new Float32Array(n), R = new Float32Array(n);
    const sink = new AudioSampleSink(aTrack);
    for await (const s of sink.samples(start, end)) {
      if (canceled) { s.close(); check(); }
      const sr = s.sampleRate, nf = s.numberOfFrames;
      const pl: Float32Array[] = [];
      for (let p = 0; p < Math.min(2, s.numberOfChannels); p++) { const b = new Float32Array(nf); s.copyTo(b, { planeIndex: p, format: 'f32-planar' }); pl.push(b); }
      const l = pl[0], r = pl[1] ?? pl[0];
      const oA = Math.max(0, Math.floor((s.timestamp - start) * SAMPLE_RATE));
      const oB = Math.min(n, Math.ceil((s.timestamp + nf / sr - start) * SAMPLE_RATE));
      for (let o = oA; o < oB; o++) {
        const pos = (start + o / SAMPLE_RATE - s.timestamp) * sr;
        const i0 = Math.floor(pos);
        if (i0 < 0 || i0 >= nf) continue;
        const i1 = Math.min(nf - 1, i0 + 1), f = pos - i0;
        L[o] = l[i0] + (l[i1] - l[i0]) * f; R[o] = r[i0] + (r[i1] - r[i0]) * f;
      }
      s.close();
    }
    const [rl, rr] = reversePcm([L, R]);
    const CH = SAMPLE_RATE * 5;
    for (let o = 0; o < n; o += CH) {
      check();
      const m = Math.min(CH, n - o);
      const planar = new Float32Array(m * 2);
      planar.set(rl.subarray(o, o + m), 0); planar.set(rr.subarray(o, o + m), m);
      const sample = new AudioSample({ data: planar, format: 'f32-planar', numberOfChannels: 2, sampleRate: SAMPLE_RATE, timestamp: o / SAMPLE_RATE });
      await audio.add(sample); sample.close();
      post({ type: 'progress', phase: 'audio', value: Math.min(1, (o + m) / n) });
    }
    audio.close();
  }

  // ---- video: decode windows forward, write them back-to-front ----
  const total = reverseFrameCount(start, end, fps);
  const sinkV = new CanvasSink(vTrack, { width, height, fit: 'fill', poolSize: 0 });
  let written = 0;
  let last: ImageBitmap | null = null;
  for (const win of reverseWindows(start, end, fps, WINDOW_FRAMES)) {
    check();
    const frames: (ImageBitmap | null)[] = [];
    for await (const wc of sinkV.canvasesAtTimestamps(win.times)) {
      if (canceled) break;
      frames.push(wc ? await createImageBitmap(wc.canvas) : null);
    }
    check();
    // win.times is ascending source time = descending output index
    for (let j = frames.length - 1; j >= 0; j--) {
      const k = win.frames[frames.length - 1 - j];
      const bmp = frames[j] ?? last;
      if (bmp) ctx.drawImage(bmp, 0, 0, width, height);
      else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height); }
      await video.add(k / fps, 1 / fps);
      if (frames[j]) { last?.close(); last = frames[j]; frames[j] = null; }
      written++;
    }
    for (const f of frames) f?.close();
    post({ type: 'progress', phase: 'video', value: written / total });
  }
  last?.close();
  video.close();
  post({ type: 'progress', phase: 'finalizing', value: 1 });
  await output.finalize();
  input.dispose?.();
  const file = new Blob([target.buffer!], { type: 'video/mp4' });
  post({ type: 'done', file, width, height, duration: total / fps, fps, hasAudio: !!audioCodec, videoCodec, audioCodec });
}
