/** Main-thread side of on-device speech recognition (see workers/transcribe.worker.ts). */
import type { TranscribeMessage, TranscribeRequest } from '../workers/transcribe.worker';
import type { Segment } from '../engine/subtitles';

export const SPEECH_MODEL = {
  name: 'Whisper Base (multilingual)',
  id: 'onnx-community/whisper-base',
  sizeMb: 77,
  licence: 'MIT (model, OpenAI) · Apache-2.0 (transformers.js, ONNX Runtime)',
  source: 'huggingface.co',
};

export const LANGUAGES: { code: string; label: string }[] = [
  { code: 'english', label: 'English' },
  { code: 'urdu', label: 'Urdu' },
  { code: 'hindi', label: 'Hindi' },
  { code: 'arabic', label: 'Arabic' },
  { code: 'punjabi', label: 'Punjabi' },
  { code: 'bengali', label: 'Bengali' },
  { code: 'turkish', label: 'Turkish' },
  { code: 'spanish', label: 'Spanish' },
  { code: 'french', label: 'French' },
  { code: 'german', label: 'German' },
];

/** Requirements: WebAssembly + module workers. (WebGPU is not required.) */
export function speechSupported(): { ok: boolean; reason?: string } {
  if (typeof WebAssembly !== 'object') return { ok: false, reason: 'This browser has no WebAssembly support.' };
  if (typeof Worker === 'undefined') return { ok: false, reason: 'This browser has no Web Worker support.' };
  if (typeof caches === 'undefined') return { ok: false, reason: 'This browser cannot store the speech model (Cache Storage is unavailable, e.g. in a private window).' };
  return { ok: true };
}

/** Is the model already stored in this browser? */
export async function isModelCached(): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    const c = await caches.open('transformers-cache');
    const keys = await c.keys();
    return keys.some((k) => k.url.includes('whisper-base') && k.url.includes('encoder_model_quantized'));
  } catch { return false; }
}

export async function deleteModel(): Promise<void> {
  if (typeof caches === 'undefined') return;
  const c = await caches.open('transformers-cache');
  for (const k of await c.keys()) if (k.url.includes('whisper-base')) await c.delete(k);
}

export interface TranscribeCallbacks {
  onDownload?: (loaded: number, total: number) => void;
  onProgress?: (stage: 'decode' | 'recognise', value: number) => void;
  onSegments?: (s: Segment[]) => void;
}

/** Run the worker. `req` 'load' only downloads/initialises the model. */
export function runSpeech(req: TranscribeRequest, cb: TranscribeCallbacks = {}): { promise: Promise<Segment[]>; cancel: () => void } {
  const worker = new Worker(new URL('../workers/transcribe.worker.ts', import.meta.url), { type: 'module' });
  const all: Segment[] = [];
  let reject: (e: unknown) => void = () => {};
  const promise = new Promise<Segment[]>((res, rej) => {
    reject = rej;
    worker.onmessage = (e: MessageEvent<TranscribeMessage>) => {
      const m = e.data;
      switch (m.type) {
        case 'download': cb.onDownload?.(m.loaded, m.total); break;
        case 'progress': cb.onProgress?.(m.stage, m.value); break;
        case 'segments': all.push(...m.segments); cb.onSegments?.(m.segments); break;
        case 'ready': if (req.type === 'load') { worker.terminate(); res([]); } break;
        case 'done': worker.terminate(); res(all); break;
        case 'error': worker.terminate(); rej(new Error(m.message)); break;
      }
    };
    worker.onerror = (e) => { worker.terminate(); rej(new Error(e.message || 'Speech recognition failed to start.')); };
    worker.postMessage(req);
  });
  return { promise, cancel: () => { worker.terminate(); reject(new DOMException('Canceled', 'AbortError')); } };
}
