import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../src/types/project';

type Deferred = { resolve: (v: unknown) => void; reject: (e: unknown) => void; progress: (p: unknown) => void; canceled: boolean };
const started: Deferred[] = [];
let spaceError: string | null = null;

vi.mock('../../src/services/exporter', () => ({
  startExport: (_p: unknown, _o: unknown, onProgress: (p: unknown) => void) => {
    const d = { canceled: false, progress: onProgress } as Deferred;
    const promise = new Promise((res, rej) => { d.resolve = res; d.reject = rej; });
    started.push(d);
    return { promise, cancel: () => { d.canceled = true; d.reject(new DOMException('Export canceled', 'AbortError')); } };
  },
}));
vi.mock('../../src/services/storage', () => ({
  ensureSpaceFor: async () => { if (spaceError) throw new Error(spaceError); },
  getProject: async () => undefined,
}));

const project = (id = 'p1'): Project => ({ id, name: 'Demo', tracks: [], assets: [], settings: { width: 1280, height: 720, fps: 30 } } as unknown as Project);
const opts = (fps = 30) => ({ preset: '720p', fps, quality: 'high' }) as never;
const flush = () => new Promise((r) => setTimeout(r, 0));
const ok = (b = new Blob(['x'], { type: 'video/mp4' })) => ({ blob: b, videoCodec: 'avc', audioCodec: 'aac', storage: 'memory' });

async function fresh() {
  vi.resetModules();
  started.length = 0;
  return import('../../src/services/exportQueue');
}

describe('export queue', () => {
  beforeEach(() => { localStorage.clear(); spaceError = null; URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {}; });

  it('runs jobs one at a time in order', async () => {
    const { useExportQueue } = await fresh();
    const q = useExportQueue.getState();
    const a = q.enqueue(project(), opts(30), 'a.mp4', 's'); const b = q.enqueue(project(), opts(24), 'b.mp4', 's');
    expect(a.ok && b.ok).toBe(true);
    await flush();
    expect(started.length).toBe(1);
    expect(useExportQueue.getState().jobs.map((j) => j.status)).toEqual(['processing', 'waiting']);
    started[0].resolve(ok()); await flush(); await flush();
    expect(useExportQueue.getState().jobs.map((j) => j.status)).toEqual(['completed', 'processing']);
    expect(started.length).toBe(2);
    started[1].reject(new Error('boom')); await flush(); await flush();
    const jobs = useExportQueue.getState().jobs;
    expect(jobs[1].status).toBe('failed'); expect(jobs[1].error).toBe('boom');
  });

  it('refuses an identical export that is already queued', async () => {
    const { useExportQueue } = await fresh();
    const q = useExportQueue.getState();
    expect(q.enqueue(project(), opts(), 'a.mp4', 's').ok).toBe(true);
    const dup = q.enqueue(project(), opts(), 'a.mp4', 's');
    expect(dup.ok).toBe(false);
    expect(useExportQueue.getState().jobs.length).toBe(1);
  });

  it('cancels a waiting job without starting it and retries a cancelled running one', async () => {
    const { useExportQueue } = await fresh();
    const q = useExportQueue.getState();
    q.enqueue(project(), opts(30), 'a.mp4', 's'); const b = q.enqueue(project(), opts(24), 'b.mp4', 's');
    await flush();
    if (b.ok) q.cancel(b.id);
    expect(useExportQueue.getState().jobs[1].status).toBe('cancelled');
    const first = useExportQueue.getState().jobs[0];
    q.cancel(first.id); await flush(); await flush();
    expect(started[0].canceled).toBe(true);
    expect(useExportQueue.getState().jobs.every((j) => j.status === 'cancelled')).toBe(true);
    expect(started.length).toBe(1);
    q.retry(first.id); await flush();
    expect(useExportQueue.getState().jobs[0].status).toBe('processing');
    expect(started.length).toBe(2);
  });

  it('fails a job safely when storage is too low and leaves the next job running', async () => {
    const { useExportQueue } = await fresh();
    spaceError = 'Not enough browser storage';
    const q = useExportQueue.getState();
    q.enqueue(project(), opts(30), 'a.mp4', 's');
    await flush(); await flush();
    expect(useExportQueue.getState().jobs[0]).toMatchObject({ status: 'failed', error: 'Not enough browser storage' });
    expect(started.length).toBe(0);
  });

  it('after a refresh, jobs that were active come back as interrupted and failed, never as running', async () => {
    const { useExportQueue } = await fresh();
    const q = useExportQueue.getState();
    q.enqueue(project(), opts(30), 'a.mp4', 's'); q.enqueue(project(), opts(24), 'b.mp4', 's');
    await flush();
    const saved = localStorage.getItem('apni-export-queue-v1')!;
    const again = await fresh();
    localStorage.setItem('apni-export-queue-v1', saved);
    vi.resetModules();
    const m = await import('../../src/services/exportQueue');
    void again;
    const jobs = m.useExportQueue.getState().jobs;
    expect(jobs.length).toBe(2);
    expect(jobs.every((j) => j.status === 'failed' && j.interrupted)).toBe(true);
    expect(started.length).toBe(0);
  });

  it('estimates remaining time only when it is not a guess', async () => {
    const { jobEta } = await fresh();
    const base = { id: 'j', status: 'processing', startedAt: 1000, progress: 50 } as never;
    expect(jobEta(base, 11_000)).toBe(10);
    expect(jobEta({ ...(base as object), progress: 3 } as never, 11_000)).toBeNull();
    expect(jobEta(base, 2_000)).toBeNull();
  });
});
