/// <reference lib="webworker" />
/**
 * On-device speech recognition with Whisper (OpenAI, MIT licence) running in ONNX Runtime Web
 * through transformers.js (Apache-2.0). Audio never leaves the device. The only network request is
 * the one-time model download from huggingface.co (cached by the browser afterwards), and only
 * after the user agreed to it in the UI.
 */
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from 'mediabunny';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';

export const MODEL_ID = 'onnx-community/whisper-base';
const SR = 16000;
const BLOCK = 60; // seconds of audio per recognition call (progress + memory granularity)

export type TranscribeRequest =
  | { type: 'transcribe'; blob: Blob; from: number; to: number; language: string | null }
  | { type: 'load' };

export type TranscribeMessage =
  | { type: 'download'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'progress'; value: number; stage: 'decode' | 'recognise' }
  | { type: 'segments'; segments: { start: number; end: number; text: string }[] }
  | { type: 'done' }
  | { type: 'error'; message: string };

const post = (m: TranscribeMessage) => (self as unknown as Worker).postMessage(m);

env.allowLocalModels = false;
env.useBrowserCache = true;
// Serve ONNX Runtime's WebAssembly from our own origin (no CDN).
const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown; numThreads?: number; proxy?: boolean } };
if (onnx.wasm) {
  onnx.wasm.wasmPaths = { wasm: new URL(ortWasm, self.location.href).href, mjs: new URL(ortMjs, self.location.href).href };
  onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
}
(env as { useWasmCache?: boolean }).useWasmCache = false;

let asr: AutomaticSpeechRecognitionPipeline | null = null;

async function load() {
  if (asr) return asr;
  const files = new Map<string, { loaded: number; total: number }>();
  asr = (await pipeline('automatic-speech-recognition', MODEL_ID, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status === 'progress' && p.file) {
        files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
        let loaded = 0, total = 0;
        files.forEach((f) => { loaded += f.loaded; total += f.total; });
        post({ type: 'download', loaded, total });
      }
    },
  })) as AutomaticSpeechRecognitionPipeline;
  post({ type: 'ready' });
  return asr;
}

/** Decode [from, to) of the blob's audio as 16 kHz mono. */
async function decode(blob: Blob, from: number, to: number): Promise<Float32Array> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('This clip has no audio to transcribe.');
    if (!(await track.canDecode())) throw new Error("This browser can't decode this clip's audio.");
    const n = Math.max(1, Math.ceil((to - from) * SR));
    const out = new Float32Array(n);
    const sink = new AudioSampleSink(track);
    const span = Math.max(0.001, to - from);
    for await (const s of sink.samples(from, to)) {
      const ch = s.numberOfChannels, frames = s.numberOfFrames, sr = s.sampleRate;
      const mono = new Float32Array(frames);
      const tmp = new Float32Array(frames);
      for (let c = 0; c < ch; c++) {
        s.copyTo(tmp, { planeIndex: c, format: 'f32-planar' });
        for (let i = 0; i < frames; i++) mono[i] += tmp[i] / ch;
      }
      // linear resample into the output buffer
      const t0 = s.timestamp;
      const first = Math.max(0, Math.ceil((t0 - from) * SR));
      const last = Math.min(n - 1, Math.floor((t0 + frames / sr - from) * SR));
      for (let j = first; j <= last; j++) {
        const pos = (from + j / SR - t0) * sr;
        const i = Math.floor(pos), f = pos - i;
        const a = mono[Math.min(frames - 1, Math.max(0, i))], b = mono[Math.min(frames - 1, Math.max(0, i + 1))];
        out[j] = a + (b - a) * f;
      }
      s.close();
      post({ type: 'progress', stage: 'decode', value: Math.min(1, (t0 - from) / span) });
    }
    return out;
  } finally {
    input.dispose?.();
  }
}

/** Index of the quietest 20 ms window in [lo, hi) — a good place to cut between blocks. */
function quietCut(a: Float32Array, lo: number, hi: number): number {
  const W = SR / 50;
  let best = hi, bestE = Infinity;
  for (let i = Math.max(0, lo); i + W <= Math.min(a.length, hi); i += W) {
    let e = 0;
    for (let k = i; k < i + W; k++) e += a[k] * a[k];
    if (e < bestE) { bestE = e; best = i + W / 2; }
  }
  return best;
}

async function transcribe(r: Extract<TranscribeRequest, { type: 'transcribe' }>) {
  const model = await load();
  const audio = await decode(r.blob, r.from, r.to);
  let pos = 0;
  while (pos < audio.length) {
    let end = Math.min(audio.length, pos + BLOCK * SR);
    if (end < audio.length) end = quietCut(audio, end - 5 * SR, end);
    const chunk = audio.subarray(pos, end);
    const offset = r.from + pos / SR;
    const res = (await model(chunk, {
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
      language: r.language ?? undefined,
      task: 'transcribe',
    } as never)) as { text: string; chunks?: { timestamp: [number, number | null]; text: string }[] };
    const blockEnd = (end - pos) / SR;
    const segs = (res.chunks ?? [{ timestamp: [0, blockEnd] as [number, number], text: res.text }])
      .map((c) => ({ start: offset + c.timestamp[0], end: offset + Math.min(blockEnd, c.timestamp[1] ?? blockEnd), text: c.text.trim() }))
      .filter((s) => s.text && s.end > s.start);
    post({ type: 'segments', segments: segs });
    pos = end;
    post({ type: 'progress', stage: 'recognise', value: pos / audio.length });
  }
  post({ type: 'done' });
}

self.onmessage = async (e: MessageEvent<TranscribeRequest>) => {
  try {
    if (e.data.type === 'load') await load();
    else await transcribe(e.data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    post({ type: 'error', message: /fetch|network|Failed to load/i.test(msg) ? `Couldn't download the speech model. Check your internet connection and try again. (${msg})` : msg });
  }
};
