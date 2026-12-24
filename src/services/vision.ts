/** Main-thread side of on-device vision tools (see workers/vision.worker.ts). */
import type { MediaAsset, Project, VideoClip } from '../types/project';
import type { VisionMessage, VisionRequest } from '../workers/vision.worker';
import { MATTE_MODEL, MAX_MATTE_SECONDS, type MatteQuality } from '../engine/matte';
import { ensureSpaceFor, getMedia, putMedia } from './storage';
import { uid } from '../utils/id';

export { MATTE_MODEL, MAX_MATTE_SECONDS };
export interface VisionProgress { stage: 'download' | 'process' | 'saving'; value: number; eta: number | null; loadedMb?: number; totalMb?: number }

/** Requirements: WebAssembly, module workers, Cache Storage (to keep the model). */
export function visionSupported(): { ok: boolean; reason?: string } {
  if (typeof WebAssembly !== 'object') return { ok: false, reason: 'This browser has no WebAssembly support.' };
  if (typeof Worker === 'undefined') return { ok: false, reason: 'This browser has no Web Worker support.' };
  if (typeof caches === 'undefined') return { ok: false, reason: 'This browser cannot store the AI model (Cache Storage is unavailable, e.g. in a private window).' };
  return { ok: true };
}

export async function isVisionModelCached(modelId: string): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    const keys = await (await caches.open('transformers-cache')).keys();
    return keys.some((k) => k.url.includes(modelId) && k.url.includes('.onnx'));
  } catch { return false; }
}

/** Run a vision job in a fresh worker; resolves with the worker's final message. */
function runVision<T extends VisionMessage['type']>(req: VisionRequest, doneType: T, onProgress: (p: VisionProgress) => void) {
  const worker = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), { type: 'module' });
  let settled = false;
  let rejectFn: (e: unknown) => void = () => {};
  const promise = new Promise<Extract<VisionMessage, { type: T }>>((resolve, reject) => {
    rejectFn = reject;
    worker.onmessage = (e: MessageEvent<VisionMessage>) => {
      const m = e.data;
      if (m.type === 'download') onProgress({ stage: 'download', value: m.total ? m.loaded / m.total : 0, eta: null, loadedMb: m.loaded / 1e6, totalMb: m.total / 1e6 });
      else if (m.type === 'progress') onProgress({ stage: 'process', value: m.value, eta: m.eta });
      else if (m.type === doneType) resolve(m as Extract<VisionMessage, { type: T }>);
      else if (m.type === 'error') reject(new Error(m.message));
      else if (m.type === 'canceled') reject(new DOMException('Canceled', 'AbortError'));
    };
    worker.onerror = (e) => reject(new Error(e.message || 'The AI worker crashed (this device may not have enough memory).'));
    worker.postMessage(req);
  }).finally(() => { settled = true; worker.terminate(); });
  return {
    promise,
    cancel: () => {
      if (settled) return;
      worker.postMessage({ type: 'cancel' });
      setTimeout(() => { if (!settled) { settled = true; worker.terminate(); rejectFn(new DOMException('Canceled', 'AbortError')); } }, 2500);
    },
  };
}

/** Make a background-removal matte for the clip's source range and store it as a hidden asset. */
export function removeBackground(project: Project, clip: VideoClip, quality: MatteQuality, onProgress: (p: VisionProgress) => void) {
  let inner: { cancel: () => void } | null = null;
  let canceled = false;
  const promise = (async (): Promise<MediaAsset> => {
    if (clip.out - clip.in > MAX_MATTE_SECONDS + 0.01) throw new Error(`Background removal works on up to ${MAX_MATTE_SECONDS / 60} minutes of a clip at a time. Split or trim the clip first.`);
    const s = visionSupported();
    if (!s.ok) throw new Error(s.reason);
    const blob = await getMedia(clip.assetId);
    if (!blob) throw new Error('The clip\u2019s media file is missing from storage. Re-import it.');
    await ensureSpaceFor(Math.max(2e6, (clip.out - clip.in) * 3e5));
    if (canceled) throw new DOMException('Canceled', 'AbortError');
    const job = runVision({ type: 'matte', file: blob, start: clip.in, end: clip.out, quality }, 'matte-done', onProgress);
    inner = job;
    const r = await job.promise;
    onProgress({ stage: 'saving', value: 1, eta: null });
    const asset: MediaAsset = {
      id: uid('asset'), name: 'Background matte.mp4', kind: 'video', mimeType: 'video/mp4', size: r.file.size,
      duration: r.duration, width: r.width, height: r.height, hasAudio: false,
      derived: { op: 'matte', from: clip.assetId, in: clip.in, out: clip.out }, createdAt: Date.now(),
    };
    await putMedia(asset.id, project.id, r.file);
    return asset;
  })();
  return { promise, cancel: () => { canceled = true; inner?.cancel(); } };
}
