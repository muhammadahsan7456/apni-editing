/**
 * Main-thread side of clip processing (reversed copies). Runs the process worker, stores the
 * new file in this browser's storage and returns its media asset. Nothing leaves the device.
 */
import type { MediaAsset, Project, VideoClip } from '../types/project';
import type { ProcessMessage, ProcessRequest } from '../workers/process.worker';
import { MAX_REVERSE_SECONDS } from '../engine/reverse';
import { ensureSpaceFor, getMedia, putMedia } from './storage';
import { makeThumbnail } from './media';
import { uid } from '../utils/id';

export interface ProcessProgress { phase: 'preparing' | 'audio' | 'video' | 'finalizing' | 'saving'; value: number }
export { MAX_REVERSE_SECONDS };

/** An existing reversed copy of exactly this source range, if one was made before. */
export function findReversedCopy(p: Project, assetId: string, a: number, b: number): MediaAsset | undefined {
  return p.assets.find((x) => x.derived?.op === 'reverse' && x.derived.from === assetId && Math.abs(x.derived.in - a) < 1e-3 && Math.abs(x.derived.out - b) < 1e-3);
}

export function reverseClip(project: Project, clip: VideoClip, onProgress: (p: ProcessProgress) => void): { promise: Promise<MediaAsset>; cancel: () => void } {
  let worker: Worker | null = null;
  let settled = false;
  let rejectFn: (e: unknown) => void = () => {};
  const promise = (async () => {
    const existing = findReversedCopy(project, clip.assetId, clip.in, clip.out);
    if (existing && (await getMedia(existing.id))) return existing;
    if (clip.out - clip.in > MAX_REVERSE_SECONDS + 0.01) throw new Error(`Reverse works on up to ${MAX_REVERSE_SECONDS / 60} minutes of a clip at a time. Split or trim the clip first.`);
    const src = project.assets.find((a) => a.id === clip.assetId);
    const blob = await getMedia(clip.assetId);
    if (!src || !blob) throw new Error('The clip\u2019s media file is missing from storage. Re-import it.');
    // reversed copies are roughly 8 Mbit/s at 1080p; ask for that much free space up front
    const est = Math.max(5e6, (clip.out - clip.in) * 1.2e6);
    await ensureSpaceFor(est);
    onProgress({ phase: 'preparing', value: 0 });
    const result = await new Promise<Extract<ProcessMessage, { type: 'done' }>>((resolve, reject) => {
      rejectFn = reject;
      worker = new Worker(new URL('../workers/process.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<ProcessMessage>) => {
        const m = e.data;
        if (m.type === 'progress') onProgress({ phase: m.phase, value: m.value });
        else if (m.type === 'done') resolve(m);
        else if (m.type === 'error') reject(new Error(m.message));
        else if (m.type === 'canceled') reject(new DOMException('Reverse canceled', 'AbortError'));
      };
      worker.onerror = (e) => reject(new Error(e.message || 'The processing worker crashed (the clip may be too large for this device).'));
      const req: ProcessRequest = { type: 'start', op: 'reverse', file: blob, start: clip.in, end: clip.out, audio: !!src.hasAudio };
      worker.postMessage(req);
    }).finally(() => { settled = true; worker?.terminate(); });
    onProgress({ phase: 'saving', value: 1 });
    await ensureSpaceFor(result.file.size);
    const asset: MediaAsset = {
      id: uid('asset'), name: `${src.name.replace(/\.[^.]+$/, '')} (reversed).mp4`.slice(0, 120), kind: 'video', mimeType: 'video/mp4',
      size: result.file.size, duration: result.duration, width: result.width, height: result.height, hasAudio: result.hasAudio,
      derived: { op: 'reverse', from: clip.assetId, in: clip.in, out: clip.out }, createdAt: Date.now(),
    };
    await putMedia(asset.id, project.id, result.file);
    asset.thumbnail = await makeThumbnail(result.file, 0.2);
    return asset;
  })();
  return {
    promise,
    cancel: () => {
      if (settled || !worker) { rejectFn(new DOMException('Reverse canceled', 'AbortError')); return; }
      worker.postMessage({ type: 'cancel' });
      setTimeout(() => { if (!settled) { settled = true; worker?.terminate(); rejectFn(new DOMException('Reverse canceled', 'AbortError')); } }, 2000);
    },
  };
}
