import { create } from 'zustand';
import type { Project } from '../types/project';
import { projectDuration } from '../engine/timeline';
import { startExport, type ExportProgress, type ExportResult } from './exporter';
import { ensureSpaceFor, getProject } from './storage';

export type JobStatus = 'waiting' | 'processing' | 'completed' | 'failed' | 'cancelled';
export type JobOptions = Parameters<typeof startExport>[1];

/** What is persisted (metadata only: never media, never the finished file). */
export interface ExportJob {
  id: string;
  projectId: string;
  projectName: string;
  fileName: string;
  /** Human summary, e.g. "1080p · 30 fps · 9:16" */
  summary: string;
  options: JobOptions;
  duration: number;
  status: JobStatus;
  /** 0-100 */
  progress: number;
  phase?: ExportProgress['phase'];
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  error?: string;
  /** Result facts for completed jobs (the file itself stays in memory only). */
  size?: number;
  codecs?: string;
  /** True when the job was cut short by a refresh/tab close. */
  interrupted?: boolean;
}

interface Runtime { project?: Project; url?: string; blob?: Blob; opfsName?: string; cancel?: () => void }

/** Delete a finished export's temporary file from the browser's private storage. */
async function dropFile(name?: string) {
  if (!name) return;
  try { await (await navigator.storage.getDirectory()).removeEntry(name); } catch { /* already gone */ }
}
const keptFiles = () => [...runtime.values()].map((r) => r.opfsName).filter((n): n is string => !!n);
const runtime = new Map<string, Runtime>();
const KEY = 'apni-export-queue-v1';
const MAX_JOBS = 30;

function load(): ExportJob[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return (raw as ExportJob[]).filter((j) => j && typeof j.id === 'string' && j.options).slice(-MAX_JOBS).map((j) =>
      // Anything that was waiting or running died with the old page: say so honestly, never pretend it continues.
      j.status === 'waiting' || j.status === 'processing'
        ? { ...j, status: 'failed' as const, interrupted: true, error: 'Interrupted: the page was refreshed or closed before this export finished. Nothing was lost in your project. Press Retry to render it again.', finishedAt: Date.now() }
        : j);
  } catch { return []; }
}
const persist = (jobs: ExportJob[]) => { try { localStorage.setItem(KEY, JSON.stringify(jobs.slice(-MAX_JOBS))); } catch { /* storage full: queue still works in memory */ } };

interface QueueState {
  jobs: ExportJob[];
  enqueue: (project: Project, options: JobOptions, fileName: string, summary: string) => { ok: true; id: string } | { ok: false; reason: string };
  cancel: (id: string) => void;
  retry: (id: string) => void;
  remove: (id: string) => void;
  clearFinished: () => void;
}

const sameJob = (a: ExportJob, projectId: string, fileName: string, options: JobOptions) =>
  a.projectId === projectId && a.fileName === fileName && JSON.stringify(a.options) === JSON.stringify(options);

export const useExportQueue = create<QueueState>((set, get) => {
  const patch = (id: string, p: Partial<ExportJob>) => {
    set((s) => { const jobs = s.jobs.map((j) => (j.id === id ? { ...j, ...p } : j)); persist(jobs); return { jobs }; });
  };

  /** Estimated size of the finished file in bytes (generous; used only for the storage check). */
  const estimateBytes = (j: ExportJob) => {
    const o = j.options;
    const video = o.bitrate ?? ({ low: 2e6, medium: 5e6, high: 10e6, 'very-high': 20e6 }[o.quality] ?? 10e6) * (o.preset === '2160p' ? 3 : o.preset === '1440p' ? 1.8 : o.preset === '720p' ? 0.5 : 1);
    return ((video + (o.audioBitrate ?? 192_000)) * j.duration) / 8;
  };

  let pumping = false;
  const pump = async () => {
    if (pumping) return;
    pumping = true;
    try {
      // one job at a time: browsers have a single hardware encoder budget and memory limit
      while (!get().jobs.some((j) => j.status === 'processing')) {
        const next = get().jobs.find((j) => j.status === 'waiting');
        if (!next) break;
        patch(next.id, { status: 'processing', startedAt: Date.now(), progress: 0, phase: 'preparing' });
        await runJob(next);
      }
    } finally { pumping = false; }
  };

  const runJob = async (job: ExportJob) => {
    const rt = runtime.get(job.id) ?? {};
    try {
      await ensureSpaceFor(estimateBytes(job));
      let project = rt.project;
      if (!project) {
        project = await getProject(job.projectId);
        if (!project) throw new Error('This project no longer exists, so it cannot be exported.');
        runtime.set(job.id, { ...rt, project });
      }
      const h = startExport(project, job.options, (p: ExportProgress) => {
        const pct = p.phase === 'video' ? 5 + p.value * 93 : p.phase === 'audio' ? p.value * 5 : p.phase === 'finalizing' ? 99 : 0;
        patch(job.id, { phase: p.phase, progress: Math.max(get().jobs.find((x) => x.id === job.id)?.progress ?? 0, pct) });
      }, keptFiles());
      runtime.set(job.id, { ...runtime.get(job.id), project, cancel: h.cancel });
      const r: ExportResult = await h.promise;
      const url = URL.createObjectURL(r.blob);
      runtime.set(job.id, { project, url, blob: r.blob, opfsName: r.opfsName });
      patch(job.id, { status: 'completed', progress: 100, phase: undefined, finishedAt: Date.now(), size: r.blob.size, codecs: `${r.videoCodec.toUpperCase()}${r.audioCodec ? ` + ${r.audioCodec.toUpperCase()}` : ' (no audio)'}`, error: undefined });
    } catch (e) {
      const cur = get().jobs.find((x) => x.id === job.id);
      if (e instanceof DOMException && e.name === 'AbortError') patch(job.id, { status: 'cancelled', phase: undefined, finishedAt: Date.now() });
      else if (cur?.status !== 'cancelled') patch(job.id, { status: 'failed', phase: undefined, finishedAt: Date.now(), error: e instanceof Error ? e.message : 'Export failed.' });
    } finally {
      const r = runtime.get(job.id);
      if (r) runtime.set(job.id, { ...r, cancel: undefined });
    }
  };

  return {
    jobs: load(),
    enqueue: (project, options, fileName, summary) => {
      const dup = get().jobs.find((j) => (j.status === 'waiting' || j.status === 'processing') && sameJob(j, project.id, fileName, options));
      if (dup) return { ok: false, reason: 'This exact export is already in the queue.' };
      const id = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const job: ExportJob = { id, projectId: project.id, projectName: project.name, fileName, summary, options, duration: projectDuration(project), status: 'waiting', progress: 0, createdAt: Date.now() };
      // snapshot: later edits to the project never change a queued export
      runtime.set(id, { project: structuredClone(project) });
      set((s) => { const jobs = [...s.jobs, job].slice(-MAX_JOBS); persist(jobs); return { jobs }; });
      void pump();
      return { ok: true, id };
    },
    cancel: (id) => {
      const j = get().jobs.find((x) => x.id === id);
      if (!j) return;
      if (j.status === 'waiting') patch(id, { status: 'cancelled', finishedAt: Date.now() });
      else if (j.status === 'processing') { patch(id, { status: 'cancelled', finishedAt: Date.now() }); runtime.get(id)?.cancel?.(); }
    },
    retry: (id) => {
      const j = get().jobs.find((x) => x.id === id);
      if (!j || (j.status !== 'failed' && j.status !== 'cancelled')) return;
      if (get().jobs.some((x) => x.id !== id && (x.status === 'waiting' || x.status === 'processing') && sameJob(x, j.projectId, j.fileName, j.options))) return;
      patch(id, { status: 'waiting', progress: 0, error: undefined, interrupted: false, startedAt: undefined, finishedAt: undefined, phase: undefined });
      void pump();
    },
    remove: (id) => {
      const j = get().jobs.find((x) => x.id === id);
      if (!j || j.status === 'processing' || j.status === 'waiting') return;
      const r = runtime.get(id);
      if (r?.url) URL.revokeObjectURL(r.url);
      void dropFile(r?.opfsName);
      runtime.delete(id);
      set((s) => { const jobs = s.jobs.filter((x) => x.id !== id); persist(jobs); return { jobs }; });
    },
    clearFinished: () => {
      for (const j of get().jobs) if (j.status !== 'processing' && j.status !== 'waiting') { const r = runtime.get(j.id); if (r?.url) URL.revokeObjectURL(r.url); void dropFile(r?.opfsName); runtime.delete(j.id); }
      set((s) => { const jobs = s.jobs.filter((x) => x.status === 'processing' || x.status === 'waiting'); persist(jobs); return { jobs }; });
    },
  };
});

/** The finished file of a completed job (only while this page is open). */
export const jobFile = (id: string): { url: string; blob: Blob } | null => {
  const r = runtime.get(id);
  return r?.url && r.blob ? { url: r.url, blob: r.blob } : null;
};

/** Remaining-time estimate in seconds, or null when it would be a guess. */
export function jobEta(j: ExportJob, now = Date.now()): number | null {
  if (j.status !== 'processing' || !j.startedAt || j.progress < 8) return null;
  const elapsed = (now - j.startedAt) / 1000;
  if (elapsed < 3) return null;
  return Math.max(0, Math.round((elapsed / j.progress) * (100 - j.progress)));
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (useExportQueue.getState().jobs.some((j) => j.status === 'processing' || j.status === 'waiting')) { e.preventDefault(); e.returnValue = ''; }
  });
}
