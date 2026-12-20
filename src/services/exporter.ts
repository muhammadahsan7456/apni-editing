/**
 * Main-thread side of export: collects media blobs from IndexedDB and drives the export worker.
 */
import type { Project } from '../types/project';
import type { ExportMessage, ExportRequest } from '../workers/export.worker';
import { getMedia } from './storage';

export const EXPORT_PRESETS = {
  '720p': { short: 720, label: '720p HD' },
  '1080p': { short: 1080, label: '1080p Full HD' },
} as const;
export type ExportPreset = keyof typeof EXPORT_PRESETS;

/** Output size for a preset keeping the project's aspect ratio (short side = preset). */
export function presetSize(project: Project, preset: ExportPreset) {
  const { width, height } = project.settings;
  const short = EXPORT_PRESETS[preset].short;
  const k = short / Math.min(width, height);
  const even = (n: number) => Math.round(n / 2) * 2;
  return { width: even(width * k), height: even(height * k) };
}

export interface ExportProgress { phase: 'preparing' | 'audio' | 'video' | 'finalizing'; value: number }
export interface ExportResult { blob: Blob; videoCodec: string; audioCodec: string | null; storage: 'opfs' | 'memory' }

export function startExport(
  project: Project,
  opts: { preset: ExportPreset; fps: number; quality: 'high' | 'medium' },
  onProgress: (p: ExportProgress) => void,
): { promise: Promise<ExportResult>; cancel: () => void } {
  const worker = new Worker(new URL('../workers/export.worker.ts', import.meta.url), { type: 'module' });
  let settled = false;
  let rejectFn: (e: unknown) => void = () => {};
  const promise = new Promise<ExportResult>((resolve, reject) => {
    rejectFn = reject;
    const finish = () => { settled = true; worker.terminate(); };
    worker.onmessage = (e: MessageEvent<ExportMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress({ phase: m.phase, value: m.value });
      else if (m.type === 'done') { finish(); resolve({ blob: m.file.type ? m.file : new Blob([m.file], { type: 'video/mp4' }), videoCodec: m.videoCodec, audioCodec: m.audioCodec, storage: m.storage }); }
      else if (m.type === 'error') { finish(); reject(new Error(m.message)); }
      else if (m.type === 'canceled') { finish(); reject(new DOMException('Export canceled', 'AbortError')); }
    };
    worker.onerror = (e) => { finish(); reject(new Error(e.message || 'The export worker crashed.')); };
    (async () => {
      onProgress({ phase: 'preparing', value: 0 });
      const used = new Set<string>();
      for (const t of project.tracks) for (const c of t.clips) if (c.type !== 'text') used.add(c.assetId);
      const media: Record<string, Blob> = {};
      for (const id of used) {
        const b = await getMedia(id);
        if (b) media[id] = b;
      }
      const size = presetSize(project, opts.preset);
      const req: ExportRequest = { type: 'start', project, media, width: size.width, height: size.height, fps: opts.fps, quality: opts.quality };
      worker.postMessage(req);
    })().catch((err) => { finish(); reject(err); });
  });
  return {
    promise,
    cancel: () => {
      if (settled) return;
      worker.postMessage({ type: 'cancel' });
      // hard stop if the worker doesn't respond quickly
      setTimeout(() => {
        if (!settled) { settled = true; worker.terminate(); rejectFn(new DOMException('Export canceled', 'AbortError')); }
      }, 3000);
    },
  };
}
