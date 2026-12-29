/// <reference lib="webworker" />
/**
 * On-device vision models (transformers.js + ONNX Runtime Web, WebAssembly). Media never leaves the
 * device; the only network request is the one-time model download from huggingface.co after the
 * user agreed to it.
 * - 'matte': background removal with MODNet. Writes a grey-scale matte video (white = subject).
 */
import { env, AutoModelForImageSegmentation, AutoProcessor, RawImage, ImageSegmentationPipeline } from '@huggingface/transformers';
import { ALL_FORMATS, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output, QUALITY_HIGH, getFirstEncodableVideoCodec } from 'mediabunny';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import { MATTE_MODEL, MATTE_QUALITY, matteFps, matteSize, smoothMatte, type MatteQuality } from '../engine/matte';

export type VisionRequest =
  | { type: 'matte'; file: Blob; start: number; end: number; quality: MatteQuality }
  | { type: 'cancel' };

export type VisionMessage =
  | { type: 'download'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'progress'; value: number; eta: number | null }
  | { type: 'matte-done'; file: Blob; width: number; height: number; fps: number; duration: number }
  | { type: 'error'; message: string }
  | { type: 'canceled' };

const post = (m: VisionMessage) => (self as unknown as Worker).postMessage(m);

env.allowLocalModels = false;
env.useBrowserCache = true;
const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown; numThreads?: number } };
if (onnx.wasm) {
  onnx.wasm.wasmPaths = { wasm: new URL(ortWasm, self.location.href).href, mjs: new URL(ortMjs, self.location.href).href };
  onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
}
(env as { useWasmCache?: boolean }).useWasmCache = false;

let canceled = false;
let seg: ImageSegmentationPipeline | null = null;

function progressFn() {
  const files = new Map<string, { loaded: number; total: number }>();
  return (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status === 'progress' && p.file) {
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
      let loaded = 0, total = 0;
      files.forEach((f) => { loaded += f.loaded; total += f.total; });
      post({ type: 'download', loaded, total });
    }
  };
}

async function loadSeg() {
  if (seg) return seg;
  // MODNet is image-only. Generic pipeline discovery probes an absent text
  // tokenizer over the network, even when all three model files are cached.
  const progress_callback = progressFn();
  const [model, processor] = await Promise.all([
    AutoModelForImageSegmentation.from_pretrained(MATTE_MODEL.id, { dtype: 'q8', device: 'wasm', progress_callback }),
    AutoProcessor.from_pretrained(MATTE_MODEL.id, { progress_callback }),
  ]);
  seg = new ImageSegmentationPipeline({ task: 'image-segmentation', model, processor });
  post({ type: 'ready' });
  return seg;
}

const check = () => { if (canceled) throw new Error('canceled'); };

async function matte(r: Extract<VisionRequest, { type: 'matte' }>) {
  const model = await loadSeg();
  // MODNet is fully convolutional: a smaller input is much faster (quality "Fast")
  const ip = (model as unknown as { processor?: { image_processor?: { size?: unknown } } }).processor?.image_processor;
  if (ip) ip.size = { shortest_edge: MATTE_QUALITY[r.quality].model };
  const input = new Input({ source: new BlobSource(r.file), formats: ALL_FORMATS });
  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt || !(await vt.canDecode())) throw new Error("This browser can't decode the clip's video.");
    const stats = await vt.computePacketStats(120).catch(() => null);
    const fps = matteFps(stats?.averagePacketRate ?? 30, r.quality);
    const { width, height } = matteSize(vt.displayWidth, vt.displayHeight, MATTE_QUALITY[r.quality].long);
    const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height });
    if (!codec) throw new Error(`This browser can't encode ${width}x${height} video.`);
    const start = Math.max(0, r.start), end = Math.max(start + 0.04, r.end);
    const n = Math.max(1, Math.round((end - start) * fps));
    const times = Array.from({ length: n }, (_, k) => Math.min(end - 1e-4, start + (k + 0.5) / fps));

    const target = new BufferTarget();
    const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false })!;
    const src = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH, keyFrameInterval: 1 });
    out.addVideoTrack(src, { frameRate: fps });
    await out.start();
    const sink = new CanvasSink(vt, { width, height, fit: 'fill', poolSize: 1 });
    const read = new OffscreenCanvas(width, height);
    const rctx = read.getContext('2d', { willReadFrequently: true })!;
    const outImg = ctx.createImageData(width, height);
    let prev: Uint8ClampedArray | null = null;
    const t0 = performance.now();
    let k = 0;
    for await (const wc of sink.canvasesAtTimestamps(times)) {
      check();
      if (wc) {
        rctx.drawImage(wc.canvas, 0, 0);
        const d = rctx.getImageData(0, 0, width, height);
        const res = (await model(new RawImage(d.data, width, height, 4))) as { mask: RawImage }[];
        const m = res[0]?.mask;
        const cur = new Uint8ClampedArray(width * height);
        if (m) {
          const md = m.data as Uint8Array, ch = m.channels;
          const mw = m.width, mh = m.height;
          for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
            const sx = Math.min(mw - 1, Math.floor((x * mw) / width)), sy = Math.min(mh - 1, Math.floor((y * mh) / height));
            cur[y * width + x] = md[(sy * mw + sx) * ch];
          }
        }
        smoothMatte(cur, prev);
        prev = cur;
      }
      const px = outImg.data;
      const cur = prev ?? new Uint8ClampedArray(width * height);
      for (let i = 0, j = 0; i < cur.length; i++, j += 4) { px[j] = px[j + 1] = px[j + 2] = cur[i]; px[j + 3] = 255; }
      ctx.putImageData(outImg, 0, 0);
      await src.add(k / fps, 1 / fps);
      k++;
      const el = (performance.now() - t0) / 1000;
      post({ type: 'progress', value: k / n, eta: k >= 3 ? (el / k) * (n - k) : null });
    }
    check();
    src.close();
    await out.finalize();
    post({ type: 'matte-done', file: new Blob([target.buffer!], { type: 'video/mp4' }), width, height, fps, duration: n / fps });
  } finally {
    input.dispose?.();
  }
}

self.onmessage = async (e: MessageEvent<VisionRequest>) => {
  if (e.data.type === 'cancel') { canceled = true; return; }
  canceled = false;
  try {
    if (e.data.type === 'matte') await matte(e.data);
  } catch (err) {
    if (canceled) { post({ type: 'canceled' }); return; }
    const msg = err instanceof Error ? err.message : String(err);
    post({ type: 'error', message: /fetch|network|Failed to load/i.test(msg) ? `Couldn't download the AI model. Check your internet connection and try again. (${msg})` : msg });
  }
};
