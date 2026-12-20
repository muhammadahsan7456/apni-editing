/** Main-thread side of local analysis (silence / scene detection). */
import type { AnalysisMessage, AnalysisRequest } from '../workers/analysis.worker';

export function analyse<T extends AnalysisMessage['type']>(req: AnalysisRequest, onProgress?: (v: number) => void): { promise: Promise<Extract<AnalysisMessage, { type: T }>>; cancel: () => void } {
  const worker = new Worker(new URL('../workers/analysis.worker.ts', import.meta.url), { type: 'module' });
  let reject: (e: unknown) => void = () => {};
  const promise = new Promise<Extract<AnalysisMessage, { type: T }>>((res, rej) => {
    reject = rej;
    worker.onmessage = (e: MessageEvent<AnalysisMessage>) => {
      const m = e.data;
      if (m.type === 'progress') { onProgress?.(m.value); return; }
      worker.terminate();
      if (m.type === 'error') rej(new Error(m.message));
      else res(m as Extract<AnalysisMessage, { type: T }>);
    };
    worker.onerror = (e) => { worker.terminate(); rej(new Error(e.message || 'Analysis failed.')); };
    worker.postMessage(req);
  });
  return { promise, cancel: () => { worker.terminate(); reject(new DOMException('Canceled', 'AbortError')); } };
}
